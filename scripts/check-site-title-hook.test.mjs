// Runs docker-entrypoint.d/41-hug-site-title.sh with several HUG_SITE_TITLE values and checks
// the nginx `set $hug_site_title` line, and that nginx.conf and index.html fit it.
//
//   node --test scripts/check-site-title-hook.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

function run(title) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-title-'));
  const env = { PATH: process.env.PATH, HUG_SITE_TITLE_CONF: path.join(dir, 't.conf') };
  if (title !== undefined) env.HUG_SITE_TITLE = title;
  const r = spawnSync('sh', [path.join(ROOT, 'docker-entrypoint.d', '41-hug-site-title.sh')], { env, encoding: 'utf8' });
  const conf = fs.readFileSync(env.HUG_SITE_TITLE_CONF, 'utf8');
  fs.rmSync(dir, { recursive: true, force: true });
  return { rc: r.status, stderr: r.stderr, conf };
}

test('a name is used, & is escaped', () => {
  assert.deepEqual(run('Acme Systems'), { rc: 0, stderr: '', conf: 'set $hug_site_title "Acme Systems";\n' });
  assert.equal(run("Anna & Bob's Café").conf, 'set $hug_site_title "Anna &amp; Bob\'s Café";\n');
});

test('unset and empty keep HugMesh', () => {
  for (const t of [undefined, '']) assert.equal(run(t).conf, 'set $hug_site_title "HugMesh";\n');
});

for (const bad of ['a"; return 200 "x', '</title><script>', '$host', 'a\\', 'a;b', 'a{b}', 'a\nb', 'x'.repeat(121)]) {
  test(`refuses ${JSON.stringify(bad.slice(0, 30))} and keeps HugMesh`, () => {
    const r = run(bad);
    assert.equal(r.rc, 0);
    assert.match(r.stderr, /REFUSED/);
    assert.equal(r.conf, 'set $hug_site_title "HugMesh";\n');
  });
}

test('nginx.conf replaces exactly the title index.html has', () => {
  assert.equal(read('src/index.html').split('<title>HugMesh</title>').length, 2);
  assert.match(read('nginx.conf'), /^\s*include \/tmp\/hug-site-title\.conf;$/m);
  assert.ok(read('nginx.conf').includes("sub_filter '<title>HugMesh</title>' '<title>$hug_site_title</title>';"));
  assert.match(read('Dockerfile'), /^COPY --chmod=0755 docker-entrypoint\.d\/41-hug-site-title\.sh /m);
});
