// Runs docker-entrypoint.d/40-hug-games-origin.sh with each kind of
// HUG_GAMES_URL and checks the two files it writes: the runtime global and the
// nginx `set $games_frame_src` line that feeds the CSP frame-src.
//
//   node --test scripts/check-games-origin-hook.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOOK = path.join(ROOT, 'docker-entrypoint.d', '40-hug-games-origin.sh');

function run(url) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'games-origin-'));
  const env = { PATH: process.env.PATH, HUG_RUNTIME_OUT: path.join(dir, 'rt.js'), HUG_GAMES_ORIGIN_CONF: path.join(dir, 'o.conf') };
  if (url !== undefined) env.HUG_GAMES_URL = url;
  const r = spawnSync('sh', [HOOK], { env, encoding: 'utf8' });
  const out = { rc: r.status, stderr: r.stderr, js: fs.readFileSync(env.HUG_RUNTIME_OUT, 'utf8'), conf: fs.readFileSync(env.HUG_GAMES_ORIGIN_CONF, 'utf8') };
  fs.rmSync(dir, { recursive: true, force: true });
  return out;
}

test('a bare https origin sets the global and the frame-src source', () => {
  const r = run('https://games.example.org');
  assert.equal(r.rc, 0);
  assert.match(r.js, /^globalThis\.__HUG_GAMES_URL__ = "https:\/\/games\.example\.org";$/m);
  assert.equal(r.conf, 'set $games_frame_src "https://games.example.org";\n');
});

test('a port is allowed', () => {
  const r = run('https://games.example.org:8443');
  assert.equal(r.conf, 'set $games_frame_src "https://games.example.org:8443";\n');
});

const OWN_ADDRESS = /^globalThis\.__HUG_GAMES_URL__ = globalThis\.location\.origin;$/m;

test('unset points at this site itself, with an empty frame-src source', () => {
  for (const r of [run(undefined), run('')]) {
    assert.equal(r.rc, 0);
    assert.match(r.js, OWN_ADDRESS);
    assert.equal(r.conf, 'set $games_frame_src "";\n');
  }
});

for (const bad of [
  'http://games.example.org',
  'https://games.example.org/path',
  'https://*.example.org',
  'https://Games.Example.org',
  'https://games.example.org"; frame-src *; x "',
  'https://games.example.org; script-src *',
  "https://games.example.org' https:",
  'games.example.org',
  'https://',
]) {
  test(`refuses ${JSON.stringify(bad)} loudly and leaves frame-src at self`, () => {
    const r = run(bad);
    assert.equal(r.rc, 0, 'a refused value must not stop the container');
    assert.match(r.stderr, /REFUSED HUG_GAMES_URL/);
    assert.equal(r.conf, 'set $games_frame_src "";\n');
    assert.match(r.js, OWN_ADDRESS);
  });
}
