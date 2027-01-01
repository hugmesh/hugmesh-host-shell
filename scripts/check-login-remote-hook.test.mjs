// Runs docker-entrypoint.d/40 and 45 in order, as the container does, and checks the
// runtime file they share.
//
//   node --test scripts/check-login-remote-hook.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOOKS = ['40-hug-games-origin.sh', '45-hug-login-remote.sh'];

function start(entry, times = 1) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'login-remote-'));
  const env = { PATH: process.env.PATH, HUG_RUNTIME_OUT: path.join(dir, 'rt.js'), HUG_GAMES_ORIGIN_CONF: path.join(dir, 'o.conf') };
  if (entry !== undefined) env.HUG_LOGIN_REMOTE_ENTRY = entry;
  let stderr = '';
  for (let i = 0; i < times; i++) {
    for (const h of HOOKS) {
      const r = spawnSync('sh', [path.join(ROOT, 'docker-entrypoint.d', h)], { env, encoding: 'utf8' });
      assert.equal(r.status, 0, `${h} must not stop the container`);
      stderr += r.stderr;
    }
  }
  const js = fs.readFileSync(env.HUG_RUNTIME_OUT, 'utf8');
  fs.rmSync(dir, { recursive: true, force: true });
  const page = vm.createContext({ location: { origin: 'https://mesh.example' } });
  vm.runInContext(js, page);
  return { stderr, js, games: page.__HUG_GAMES_URL__, login: page.__HUG_LOGIN_REMOTE_ENTRY__ };
}

test('nothing set: no global, and the games address is untouched', () => {
  for (const r of [start(undefined), start('')]) {
    assert.equal(r.login, undefined);
    assert.equal(r.games, 'https://mesh.example');
    assert.equal(r.stderr, '');
  }
});

for (const ok of ['/signin/remoteEntry.json', '/a/b-2/remoteEntry.json', 'https://login.mesh.example/app/remoteEntry.json', 'https://login.mesh.example:8443/app/remoteEntry.json']) {
  test(`sets ${ok}, and keeps the games address`, () => {
    const r = start(ok);
    assert.equal(r.login, ok);
    assert.equal(r.games, 'https://mesh.example');
  });
}

test('a restarted container holds the line once', () => {
  assert.equal(start('/signin/remoteEntry.json', 3).js.match(/__HUG_LOGIN_REMOTE_ENTRY__/g).length, 1);
});

for (const bad of [
  'http://login.mesh.example/app/remoteEntry.json',
  '//evil.example/app/remoteEntry.json',
  '/login/../evil/remoteEntry.json',
  '/login/remoteEntry.json"; alert(1); "',
  '/login/remoteEntry.json\nalert(1)',
  'alert(1)\n/login/remoteEntry.json',
  'https://user@mesh.example/app/remoteEntry.json',
  'https://mesh.example/app/other.js',
  'login/remoteEntry.json',
]) {
  test(`refuses ${JSON.stringify(bad)} loudly`, () => {
    const r = start(bad);
    assert.equal(r.login, undefined);
    assert.match(r.stderr, /REFUSED HUG_LOGIN_REMOTE_ENTRY/);
  });
}
