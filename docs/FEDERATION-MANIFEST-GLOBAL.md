# The federation manifest global (decision 35, option B)

The shell publishes the manifest it resolved at boot (dynamic-first, static floor) as a
frozen, non-writable `globalThis.__HUG_FEDERATION_MANIFEST__`: a flat `name -> remoteEntry URL`
map of same-origin paths, for example `{ "login": "/login/remoteEntry.json", ... }`.

It is set BEFORE native-federation initialises, so the first remote to load already finds it.
It holds every remote, eager and deferred alike. It carries no more than the manifest the
shell already serves; gating is unchanged (route guards, fe-gateway, BFFs).

## Reading it from a remote

```ts
const map = (globalThis as { __HUG_FEDERATION_MANIFEST__?: Record<string, string> })
  .__HUG_FEDERATION_MANIFEST__;
const remoteEntry = map?.['login'] ?? '/login/remoteEntry.json'; // fall back to the literal
await loadRemoteModule({ remoteEntry, remoteName: 'login', exposedModule: './mfa-step-up' });
```

Always keep the literal as the fallback: a standalone dev shell and the offline e2e harness
have no shell to publish it, and the consumer then degrades exactly as before (the
`?returnTo=` link). The literal for `login` stays pinned by
`federation-manifest-contract.spec.ts`.
