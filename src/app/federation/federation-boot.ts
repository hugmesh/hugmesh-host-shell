import { initFederation } from '@angular-architects/native-federation';
import { resolveRemotesMap, type RemotesMap } from './federation-bootstrap';
import { withLoginRemoteAddress } from './login-remote-address';
import { setDeferredRemotes } from './remote-loader';

/**
 * The host's federation boot STEP, extracted from main.ts so it can be asserted
 * directly. main.ts is a side-effecting entry module — importing it boots the app —
 * so the one behaviour that actually matters here (WHAT gets handed to
 * `initFederation`) was previously untestable, which is precisely how the eager
 * 401 storm survived a 40-spec suite.
 *
 * The dependencies are injected with real defaults so production wiring stays a
 * single call and the spec can drive every branch without a network or a live
 * federation runtime.
 */
export interface FederationBootDeps {
  /** Resolve the full { name: remoteEntryUrl } manifest (dynamic-first, static floor). */
  readonly resolveRemotes?: () => Promise<RemotesMap>;
  /** Park the deferred remotes for federationLoader to initialize on demand. */
  readonly setDeferred?: (remotes: RemotesMap) => void;
  /** Initialize native-federation. Receives the EAGER remotes only. */
  readonly init?: (remotes: RemotesMap) => Promise<unknown>;
  /** Publish the FULL resolved manifest for remotes to read (decision 35, option B). */
  readonly publish?: (all: RemotesMap) => void;
}

/**
 * The global a remote reads to learn another remote's `remoteEntry` URL (decision 35,
 * option B; the operator chose the thorough option on 2026-12-18, superseding the
 * 2026-09-17 "each consumer hardcodes it").
 *
 * The shell publishes the manifest it RESOLVED (dynamic-first, static floor), so a remote
 * never has to copy a deployment detail. It is a name -> remoteEntry URL map of public
 * bundle paths, the same data the shell already serves; gating is unchanged (route guards,
 * gateway, BFF). Frozen and non-writable: a remote cannot rewrite what another remote
 * loads. Consumers should still fall back to their own literal when the global is absent
 * (a standalone dev shell, the offline e2e harness) and degrade as they do today.
 */
export const FEDERATION_MANIFEST_GLOBAL = '__HUG_FEDERATION_MANIFEST__';

/** Publish `all` on `globalThis` once per boot; a re-boot (tests) replaces it. */
export function publishFederationManifest(all: RemotesMap): void {
  Object.defineProperty(globalThis, FEDERATION_MANIFEST_GLOBAL, {
    value: Object.freeze({ ...all }),
    writable: false,
    enumerable: false,
    configurable: true,
  });
}

/**
 * Remotes to initialize EAGERLY, before Angular bootstraps.
 *
 * Deliberately EMPTY. Every federated route in this shell is behind a guard and a
 * lazy `loadChildren`, so there is no remote the shell needs resolved before the
 * router has decided where the user is going — and asking early is not free: the
 * gateway gates these paths, so an early ask for a remote the caller has no role
 * for is a guaranteed 401 whose result native-federation then discards
 * (`strictRemoteEntry` is false). Anything added here must justify paying that
 * cost on EVERY boot, including a logged-out one.
 */
export const EAGER_REMOTES: readonly string[] = [];

/**
 * Split a resolved manifest into what to initialize now and what to park.
 * Pure and total: every entry lands in exactly one side, so a remote can never be
 * silently dropped by the split itself.
 */
export function splitEagerRemotes(all: RemotesMap): {
  eager: RemotesMap;
  deferred: RemotesMap;
} {
  const eager: RemotesMap = {};
  const deferred: RemotesMap = {};
  for (const [name, url] of Object.entries(all)) {
    if (EAGER_REMOTES.includes(name)) eager[name] = url;
    else deferred[name] = url;
  }
  return { eager, deferred };
}

/**
 * Resolve the manifest, park the deferred remotes, and initialize federation with
 * only the eager ones. Never rejects on a manifest failure — an empty map boots the
 * shell DARK rather than not at all.
 */
export async function bootFederation(deps: FederationBootDeps = {}): Promise<void> {
  const resolveRemotes = deps.resolveRemotes ?? (() => resolveRemotesMap());
  const setDeferred = deps.setDeferred ?? setDeferredRemotes;
  const init = deps.init ?? ((remotes: RemotesMap) => initFederation(remotes));
  const publish = deps.publish ?? publishFederationManifest;

  const all = withLoginRemoteAddress(await resolveRemotes());
  // Before init: a remote loaded by the very first route must already find the map.
  publish(all);
  const { eager, deferred } = splitEagerRemotes(all);
  setDeferred(deferred);
  await init(eager);
}
