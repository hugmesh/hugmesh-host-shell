// Pins the per-domain icon wiring of the shell document (hugmesh-generator
// #1587). The fe-gateway answers /favicon.ico and /apple-touch-icon.png with
// the icon the request's host stored in the admin API (or the platform
// default), so the page only has to ask for those two root paths, and the
// og:image card has to name the host the page was asked for.
//
//   node --test scripts/check-favicon-paths.test.mjs   (npm run check:favicon-paths)
//
// Node built-ins only, so it runs before `npm ci`. Like check-nginx-csp, it
// reads the files themselves: neither `ng serve` nor Karma runs nginx.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');
const conf = fs.readFileSync(path.join(ROOT, 'nginx.conf'), 'utf8');

/** The conf without its comment lines. */
const code = conf
  .split('\n')
  .filter((l) => !/^\s*#/.test(l))
  .join('\n');

/** The page without its HTML comments. */
const markup = html.replace(/<!--[\s\S]*?-->/g, '');

const OG_LITERAL = 'content="https://hugmesh.net/favicon.ico"';

test('the tab icon is the root-absolute, Host-resolved /favicon.ico', () => {
  const links = [...markup.matchAll(/<link\b[^>]*\brel="icon"[^>]*>/g)].map((m) => m[0]);
  assert.equal(links.length, 1, `expected one rel="icon" link, got: ${links.join(' | ')}`);
  assert.match(links[0], /\bhref="\/favicon\.ico"/);
  // A domain's icon can be PNG, ICO, GIF or WebP; a fixed type would lie.
  assert.doesNotMatch(links[0], /\btype=/, 'the icon link must not declare one image type');
});

test('the touch icon is the root-absolute, Host-resolved /apple-touch-icon.png', () => {
  const links = [...markup.matchAll(/<link\b[^>]*\brel="apple-touch-icon"[^>]*>/g)].map((m) => m[0]);
  assert.equal(links.length, 1);
  assert.match(links[0], /\bhref="\/apple-touch-icon\.png"/);
});

test('the saved domain theme is linked after the start-up theme, so it wins', () => {
  const sheets = [...markup.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*>/g)].map((m) => m[0].match(/\bhref="([^"]*)"/)[1]);
  // Root-absolute, and no domain in it: admin-bff picks the domain by the request's host.
  assert.deepEqual(sheets, ['hug-theme.css', '/bff/public/theme.css']);
});

test('og:image names the favicon, and nginx rewrites exactly that literal', () => {
  const og = markup.match(/<meta\s+property="og:image"\s+([^>]*)>/);
  assert.ok(og, 'no og:image meta');
  assert.ok(og[1].includes(OG_LITERAL), `og:image is not ${OG_LITERAL}: ${og[1]}`);
  const sub = code.match(/sub_filter '([^']*)' '([^']*)';/g) || [];
  const ogSub = sub.find((s) => s.includes(OG_LITERAL));
  assert.ok(ogSub, 'no sub_filter for the og:image literal');
  assert.ok(ogSub.includes('content="https://$hug_og_host/favicon.ico"'), ogSub);
});

test('the og:image rewrite sits in the location that serves index.html', () => {
  const root = code.match(/location \/ \{([\s\S]*?)try_files \$uri \$uri\/ \/index\.html/);
  assert.ok(root, 'no SPA catch-all location');
  assert.ok(root[1].includes(OG_LITERAL), 'the og:image sub_filter is not in location /');
  assert.match(root[1], /sub_filter_once off;/);
});

// ── the host map ──────────────────────────────────────────────────────────────
// The value lands inside an HTML attribute, so the map's pattern is the whole
// of the escaping. Its regex is read from nginx.conf and run here. nginx uses
// PCRE; the pattern sticks to syntax JS reads the same way (named group,
// classes, bounded repeats, \s), and `~*` is the `i` flag.
const mapBlock = code.match(/map \$http_x_forwarded_host \$hug_og_host \{([\s\S]*?)\n\}/);

test('nginx.conf maps X-Forwarded-Host to $hug_og_host, defaulting to hugmesh.net', () => {
  assert.ok(mapBlock, 'no map $http_x_forwarded_host $hug_og_host');
  assert.match(mapBlock[1], /default "hugmesh\.net";/);
  assert.ok(code.indexOf('map $http_x_forwarded_host') < code.indexOf('server {'), 'the map must sit at http level');
});

function hostFor(header) {
  const m = mapBlock[1].match(/"~\*([^"]*)" \$hug_fwd_host;/);
  assert.ok(m, 'no ~* pattern mapping to $hug_fwd_host');
  const re = new RegExp(m[1], 'i');
  const hit = header === undefined ? null : header.match(re);
  return hit ? hit.groups.hug_fwd_host : 'hugmesh.net';
}

test('a plain public host, with or without a port, is taken as is', () => {
  assert.equal(hostFor('mesh.example.org'), 'mesh.example.org');
  assert.equal(hostFor('alice.hugmesh.net:8443'), 'alice.hugmesh.net:8443');
  assert.equal(hostFor('  mesh.example.org  '), 'mesh.example.org');
});

test('a comma list gives its first entry', () => {
  assert.equal(hostFor('alice.hugmesh.net, 10.244.1.2'), 'alice.hugmesh.net');
  assert.equal(hostFor('a.example.com,b.example.com'), 'a.example.com');
});

test('anything that is not a dotted DNS name falls back to hugmesh.net', () => {
  for (const bad of [
    undefined,
    '',
    'localhost',
    'hugmesh-host-shell',
    '-bad.example.com',
    'bad-.example.com',
    'x.example.com/evil',
    'x.example.com:8443/evil',
    'evil.example.com"><x',
    "evil.example.com' onload='x",
    'evil.example.com<x',
    'user@evil.example.com',
    'evil.example.com:port',
    'evil.example.com:123456',
    'a..b',
  ]) {
    assert.equal(hostFor(bad), 'hugmesh.net', `took ${JSON.stringify(bad)}`);
  }
});

test('whatever the map yields can only hold host characters', () => {
  for (const h of ['mesh.example.org', 'alice.hugmesh.net:8443, x', 'A-B.C-D.example', 'x"y.example.com']) {
    assert.match(hostFor(h), /^[a-z0-9.-]+(:[0-9]{1,5})?$/i, h);
  }
});

test('the shell itself answers /apple-touch-icon.png with the shipped favicon', () => {
  const m = code.match(/location = \/apple-touch-icon\.png \{([^}]*)\}/);
  assert.ok(m, 'no exact-match location for /apple-touch-icon.png');
  assert.match(m[1], /try_files \/favicon\.ico =404;/);
  // No add_header, so the server-level security headers (nosniff) apply.
  assert.doesNotMatch(m[1], /add_header/);
});
