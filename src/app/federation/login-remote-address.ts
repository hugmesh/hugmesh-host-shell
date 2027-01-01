import type { RemotesMap } from './federation-bootstrap';

/**
 * The sign-in remote's address, when an operator set one (decision 35 of
 * hugmesh-generator#347, issue hugmesh-generator#1823). The container writes
 * HUG_LOGIN_REMOTE_ENTRY into this global at start
 * (docker-entrypoint.d/45-hug-login-remote.sh); with nothing set the global is absent and
 * the manifest is used as it is.
 */
export const LOGIN_REMOTE_GLOBAL = '__HUG_LOGIN_REMOTE_ENTRY__';

const ENTRY_PATH = /^(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)+\/remoteEntry\.json$/;

/**
 * Whether `value` may be loaded as a remote's entry on a page at `host`: a path on this
 * site, or an https address on this page's own host or a name below it. The file it names
 * is code that runs in a signed-in page, so anything else is refused.
 */
export function isOwnRemoteEntry(value: unknown, host: string): value is string {
  if (typeof value !== 'string') return false;
  if (ENTRY_PATH.test(value)) return true;
  if (!value.startsWith('https://')) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.href === value && !url.username && !url.password && !url.search && !url.hash
    && ENTRY_PATH.test(url.pathname)
    && (url.hostname === host || url.hostname.endsWith(`.${host}`));
}

/**
 * The manifest with the configured sign-in address in its `login` row. The setting wins
 * over a row from federation-api, because it was given for this deployment. The shell and
 * every remote that asks the published manifest then load the same address.
 */
export function withLoginRemoteAddress(
  all: RemotesMap,
  configured: unknown = (globalThis as Record<string, unknown>)[LOGIN_REMOTE_GLOBAL],
  host: string = globalThis.location.hostname,
): RemotesMap {
  if (configured === undefined || configured === '') return all;
  if (!isOwnRemoteEntry(configured, host)) {
    console.warn(`[federation] the configured sign-in address is not on ${host}; using the usual one`);
    return all;
  }
  return { ...all, login: configured };
}
