import { bootFederation } from './federation-boot';
import type { RemotesMap } from './federation-bootstrap';
import { LOGIN_REMOTE_GLOBAL, isOwnRemoteEntry, withLoginRemoteAddress } from './login-remote-address';

const HOST = 'mesh.example';
const MAP: RemotesMap = { login: '/login/remoteEntry.json', wiki: '/wiki/remoteEntry.json' };

describe('the sign-in remote address setting (hugmesh-generator#1823)', () => {
  it('leaves the manifest alone when nothing is set', () => {
    expect(withLoginRemoteAddress(MAP, undefined, HOST)).toBe(MAP);
    expect(withLoginRemoteAddress(MAP, '', HOST)).toBe(MAP);
  });

  for (const ok of [
    '/signin/v2/remoteEntry.json',
    'https://mesh.example/signin/remoteEntry.json',
    'https://login.mesh.example/app/remoteEntry.json',
    'https://login.mesh.example:8443/app/remoteEntry.json',
  ]) {
    it(`puts ${ok} in the login row and changes no other`, () => {
      expect(withLoginRemoteAddress(MAP, ok, HOST)).toEqual({ ...MAP, login: ok });
    });
  }

  for (const bad of [
    'https://evil.example/login/remoteEntry.json',
    'https://mesh.example.evil.example/login/remoteEntry.json',
    'https://evilmesh.example/login/remoteEntry.json',
    'https://user@mesh.example/login/remoteEntry.json',
    'http://mesh.example/login/remoteEntry.json',
    '//evil.example/login/remoteEntry.json',
    '/\\evil.example/login/remoteEntry.json',
    '/login/../evil/remoteEntry.json',
    '/login/remoteEntry.json?x=1',
    '/login/other.js',
    'javascript:alert(1)',
    'data:application/json,{}',
    '',
    7,
    null,
  ]) {
    it(`refuses ${JSON.stringify(bad)}`, () => {
      spyOn(console, 'warn');
      expect(isOwnRemoteEntry(bad, HOST)).toBeFalse();
      expect(withLoginRemoteAddress(MAP, bad, HOST)['login']).toBe('/login/remoteEntry.json');
    });
  }

  it('the boot publishes and parks the configured address', async () => {
    const g = globalThis as Record<string, unknown>;
    g[LOGIN_REMOTE_GLOBAL] = '/signin/remoteEntry.json';
    let published: RemotesMap = {};
    let parked: RemotesMap = {};
    try {
      await bootFederation({
        resolveRemotes: async () => MAP,
        publish: (m) => (published = m),
        setDeferred: (m) => (parked = m),
        init: async () => undefined,
      });
    } finally {
      delete g[LOGIN_REMOTE_GLOBAL];
    }
    expect(published['login']).toBe('/signin/remoteEntry.json');
    expect(parked['login']).toBe('/signin/remoteEntry.json');
  });
});
