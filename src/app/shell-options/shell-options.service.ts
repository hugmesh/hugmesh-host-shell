import { Injectable, signal } from '@angular/core';

/** Where the per-domain shell options live. This copy of the host repo is per domain, so
 *  each domain sets its own file; the Studio writes it from its "public greeter" option. */
export const SHELL_OPTIONS_URL = 'assets/shell-options.json';

/** Indirected so unit tests can stub the network without touching native fetch. */
export const shellOptionsFetcher = {
  fetch: (): Promise<unknown> =>
    fetch(SHELL_OPTIONS_URL, { cache: 'no-store', headers: { Accept: 'application/json' } }).then(
      (res) => {
        if (!res.ok) throw new Error(`shell-options ${res.status}`);
        return res.json();
      },
    ),
};

/**
 * The domain's shell options, read once at app start (see app.config). Every option FAILS
 * CLOSED: a missing, unreadable or malformed file leaves each at its default, so a deploy
 * that never opted in behaves exactly as before.
 */
@Injectable({ providedIn: 'root' })
export class ShellOptionsService {
  private readonly greeter = signal(false);

  /** True when anonymous visitors land on the public greeter instead of the sign-in page. */
  readonly publicGreeter = this.greeter.asReadonly();

  private inFlight: Promise<void> | null = null;

  load(): Promise<void> {
    this.inFlight ??= shellOptionsFetcher
      .fetch()
      .then((raw) => {
        const o = (raw ?? {}) as { publicGreeter?: unknown };
        this.greeter.set(o.publicGreeter === true);
      })
      .catch(() => this.greeter.set(false));
    return this.inFlight;
  }
}
