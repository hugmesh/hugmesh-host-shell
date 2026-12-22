import { Injectable, signal } from '@angular/core';

/** Where the per-domain shell options live. This copy of the host repo is per domain, so
 *  each domain sets its own file; the Studio writes it from its "public greeter" option. */
export const SHELL_OPTIONS_URL = 'assets/shell-options.json';

/** Where the main menu sits. `top` is the shipped layout and the default; `left` and `right`
 *  make it a sidebar on wide screens (a narrow screen always keeps the collapsing top bar);
 *  `bottom` pins it under the page like a phone tab bar. */
export type MenuPlacement = 'top' | 'left' | 'right' | 'bottom';
export const MENU_PLACEMENTS: readonly MenuPlacement[] = ['top', 'left', 'right', 'bottom'];

/** Untrusted file value -> a placement, or `top` for anything that is not exactly one. */
export function parseMenuPlacement(raw: unknown): MenuPlacement {
  return MENU_PLACEMENTS.includes(raw as MenuPlacement) ? (raw as MenuPlacement) : 'top';
}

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

  private readonly placement = signal<MenuPlacement>('top');

  /** Where this domain wants its main menu. `top` unless the file says otherwise. */
  readonly menuPlacement = this.placement.asReadonly();

  private inFlight: Promise<void> | null = null;

  load(): Promise<void> {
    this.inFlight ??= shellOptionsFetcher
      .fetch()
      .then((raw) => {
        const o = (raw ?? {}) as { publicGreeter?: unknown; menuPlacement?: unknown };
        this.greeter.set(o.publicGreeter === true);
        this.placement.set(parseMenuPlacement(o.menuPlacement));
      })
      .catch(() => {
        this.greeter.set(false);
        this.placement.set('top');
      });
    return this.inFlight;
  }
}
