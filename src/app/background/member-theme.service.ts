import { DestroyRef, Injectable, effect, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { SessionService } from '../session.service';
import { composeTokens, isKnownTheme } from './theme-derive';

/** GET /bff/user/appearance/options (hugmesh-user-bff-api): what this member gets and may pick. */
export interface ThemeOptions {
  theme: string;
  forced: boolean;
  source: string;
  allowedAll: boolean;
  allowed: string[];
}

/**
 * Applies the signed-in member's theme (hugmesh-generator#1583): the one a rule forces or defaults, or
 * their own pick. It is derived in the browser (theme-derive.ts, held to the Studio by digest) and set as
 * `--sd-*` custom properties on `<html>`, which outrank the domain's injected stylesheet without
 * touching it.
 *
 * The domain's own theme stays in charge unless something actually says otherwise: with source
 * `platform-default` (no rule, no pick) nothing is applied. An id the derivation does not know, or any
 * failure, also leaves the domain theme alone. A theme must never be able to blank the page.
 */
@Injectable({ providedIn: 'root' })
export class MemberThemeService {
  static readonly ENDPOINT = '/bff/user/appearance/options';
  /** Dispatched on window by the profile's theme picker (a federated app) after it saves a pick. */
  static readonly CHANGED_EVENT = 'hug:theme-changed';
  /**
   * The theme last applied on this device, for the sign-in page (hugmesh-login-ui). That page is shown signed
   * out, so it cannot ask the options route, and it should not carry a second copy of the derivation and its
   * data just to redraw one theme. So this keeps what was applied: `{ v: 1, theme, tokens }`, the id and
   * the derived `--sd-*` map. Nothing about the member is in it.
   */
  static readonly REMEMBER_KEY = 'hug.memberTheme';
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private applied: string[] = [];

  /** The id currently applied, or null when the domain's own theme is showing. */
  readonly active = signal<string | null>(null);
  /** True when a rule forces the theme, so a picker can say why it is locked. */
  readonly forced = signal(false);

  constructor() {
    effect(() => {
      if (this.session.loggedIn()) void this.refresh();
      else this.clear();
    });
    // The picker lives in another app, so it cannot call this service; it announces the change instead.
    if (typeof window !== 'undefined') {
      const onChanged = (): void => { if (this.session.loggedIn()) void this.refresh(); };
      window.addEventListener(MemberThemeService.CHANGED_EVENT, onChanged);
      inject(DestroyRef).onDestroy(() => window.removeEventListener(MemberThemeService.CHANGED_EVENT, onChanged));
    }
  }

  async refresh(): Promise<void> {
    try {
      const options = await firstValueFrom(this.http.get<ThemeOptions>(MemberThemeService.ENDPOINT));
      this.forced.set(!!options.forced);
      this.apply(options);
    } catch {
      this.clear();
    }
  }

  apply(options: Pick<ThemeOptions, 'theme' | 'source'>): void {
    if (options.source === 'platform-default' || !isKnownTheme(options.theme)) {
      this.clear();
      this.remember(null, null);
      return;
    }
    try {
      const tokens = composeTokens(options.theme, this.mode());
      this.set(tokens);
      this.active.set(options.theme);
      this.remember(options.theme, tokens);
    } catch {
      this.clear();
    }
  }

  /**
   * Keeps the applied theme for the sign-in page. Signing out keeps it too, so the sign-in page still looks
   * like the member's site; only an answer that says "no theme" (or one nobody can draw) forgets it.
   * A failed request says nothing about the member, so it changes nothing here.
   */
  private remember(id: string | null, tokens: Record<string, string> | null): void {
    try {
      if (id && tokens) localStorage.setItem(MemberThemeService.REMEMBER_KEY, JSON.stringify({ v: 1, theme: id, tokens }));
      else localStorage.removeItem(MemberThemeService.REMEMBER_KEY);
    } catch {
      /* storage refused (private mode, quota): the sign-in page just shows the domain theme */
    }
  }

  clear(): void {
    const root = typeof document === 'undefined' ? null : document.documentElement;
    if (root) for (const name of this.applied) root.style.removeProperty(name);
    this.applied = [];
    this.active.set(null);
    this.forced.set(false);
  }

  private set(tokens: Record<string, string>): void {
    const root = document.documentElement;
    for (const name of this.applied) root.style.removeProperty(name);
    this.applied = Object.keys(tokens);
    for (const [name, value] of Object.entries(tokens)) root.style.setProperty(name, value);
  }

  private mode(): string {
    const light = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches;
    return light ? 'light' : 'dark';
  }
}
