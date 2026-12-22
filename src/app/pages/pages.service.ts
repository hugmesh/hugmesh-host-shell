import { Injectable, signal } from '@angular/core';
import { environment } from '../../environments/environment';

/** Where this domain's public pages are listed. This repo copy is per domain, so each domain
 *  ships its own index and the HTML files beside it; the Studio writes them. */
export const PAGES_INDEX_URL = 'assets/pages/index.json';

/** A page slug: lowercase letters, digits and dashes, never empty, never a path. The slug
 *  becomes both the route (/p/<slug>) and the file name (assets/pages/<slug>.html), so it is
 *  checked once, here, and an entry that fails is dropped rather than repaired. */
export const PAGE_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** At most this many entries are read; a menu is not a catalogue. */
export const MAX_PAGES = 12;

/** Who a page is for. `public`: anyone. `guests`: only signed-out visitors. `members`: any
 *  signed-in account. `mod` / `admin` / `superadmin`: that role or above. Missing means `public`.
 *  This decides what the menu lists and whether the route opens; it is NOT access control,
 *  because the page file is a static asset anyone can request, so a page holds nothing secret. */
export const PAGE_AUDIENCES = ['public', 'guests', 'members', 'mod', 'admin', 'superadmin'] as const;
export type PageAudience = (typeof PAGE_AUDIENCES)[number];

export type PageSource = 'static' | 'live';

export interface PublicPage {
  readonly slug: string;
  readonly title: string;
  readonly audience: PageAudience;
  /** Set only on a live page; a page with no source is a static one (the deployed `assets/pages`). */
  readonly source?: PageSource;
  /** A live page's body, when the module supplied one (`html`); static bodies are fetched by slug. */
  readonly html?: string;
  /** The module that contributed a live page. */
  readonly module?: string;
}

/** What the federation API returns for the domain: the live pages and, per address, the copy to show. */
export interface LivePagesResponse {
  readonly pages?: unknown;
  readonly prefer?: unknown;
}

/** The slice of the session an audience rule needs (SessionService satisfies it). */
export interface AudienceSession {
  loggedIn(): boolean;
  isMod(): boolean;
  isAdminTier(): boolean;
  isSuperadmin(): boolean;
}

/** Whether this viewer may open (and be offered) a page of the given audience. */
export function audienceAllows(audience: PageAudience, s: AudienceSession): boolean {
  switch (audience) {
    case 'public': return true;
    case 'guests': return !s.loggedIn();
    case 'members': return s.loggedIn();
    case 'mod': return s.loggedIn() && s.isMod();
    case 'admin': return s.loggedIn() && s.isAdminTier();
    case 'superadmin': return s.loggedIn() && s.isSuperadmin();
  }
}

/** Indirected so unit tests can stub the network without touching native fetch. */
export const pagesFetcher = {
  index: (): Promise<unknown> =>
    fetch(PAGES_INDEX_URL, { cache: 'no-store', headers: { Accept: 'application/json' } }).then(
      (res) => {
        if (!res.ok) throw new Error(`pages index ${res.status}`);
        return res.json();
      },
    ),
  /** The domain's live pages (federation API). Public read; any failure means "no live pages". */
  live: (): Promise<LivePagesResponse | null> =>
    fetch(`${environment.federationApiBase}/api/federation/pages`, {
      cache: 'no-store',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    }).then((res) => (res.ok ? (res.json() as Promise<LivePagesResponse>) : null)),
  body: (slug: string): Promise<string> =>
    fetch(`assets/pages/${slug}.html`, { cache: 'no-store' }).then((res) => {
      if (!res.ok) throw new Error(`page ${slug} ${res.status}`);
      return res.text();
    }),
};

/** Reads one raw index entry; null when it is not a usable page. */
function toPage(raw: unknown): PublicPage | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { slug, title, audience } = raw as { slug?: unknown; title?: unknown; audience?: unknown };
  if (typeof slug !== 'string' || !PAGE_SLUG_RE.test(slug)) return null;
  if (typeof title !== 'string') return null;
  // An audience we do not know is dropped, never widened to public: fail closed.
  const aud = audience === undefined ? 'public' : audience;
  if (typeof aud !== 'string' || !(PAGE_AUDIENCES as readonly string[]).includes(aud)) return null;
  const t = title.trim();
  return t && t.length <= 60 ? { slug, title: t, audience: aud as PageAudience } : null;
}

/**
 * The domain's public static pages, read once at app start (see bootstrap). Fails closed: a
 * missing, unreadable or malformed index means no pages, and a deploy that never added one
 * behaves exactly as before. Entries that are not valid are dropped one by one; a repeated slug
 * keeps its first entry.
 */
/** A live page from the federation API. `entry`-only pages (a module's own component) are not
 *  rendered here yet, so they are skipped rather than shown as empty. */
export function toLivePage(raw: unknown): PublicPage | null {
  const base = toPage(raw);
  if (!base) return null;
  const { html, module } = raw as { html?: unknown; module?: unknown };
  if (typeof html !== 'string' || !html) return null;
  return { ...base, source: 'live', html, module: typeof module === 'string' ? module : undefined };
}

/**
 * Merge a domain's static pages with the live ones.
 *
 * Static wins on an address both define, unless the domain's admin chose `live` for that
 * address (the `prefer` map). A live page keeps the static page's place in the menu when it
 * replaces it. At most {@link MAX_PAGES} in all, statics first.
 */
export function mergePages(
  statics: readonly PublicPage[],
  live: readonly PublicPage[],
  prefer: Readonly<Record<string, string>>,
): PublicPage[] {
  const liveBySlug = new Map(live.map((p) => [p.slug, p] as const));
  const out: PublicPage[] = statics.map((p) => {
    const l = liveBySlug.get(p.slug);
    return l && prefer[p.slug] === 'live' ? l : p;
  });
  const taken = new Set(out.map((p) => p.slug));
  for (const p of live) {
    if (!taken.has(p.slug)) {
      taken.add(p.slug);
      out.push(p);
    }
  }
  return out.slice(0, MAX_PAGES);
}

@Injectable({ providedIn: 'root' })
export class PagesService {
  private readonly all = signal<readonly PublicPage[]>([]);
  readonly pages = this.all.asReadonly();

  private inFlight: Promise<void> | null = null;

  load(): Promise<void> {
    this.inFlight ??= Promise.all([
      pagesFetcher.index().catch(() => null),
      pagesFetcher.live().catch(() => null),
    ]).then(([raw, liveRaw]) => {
      const list = (raw as { pages?: unknown } | null)?.pages;
      const seen = new Set<string>();
      const statics: PublicPage[] = [];
      for (const entry of Array.isArray(list) ? list : []) {
        const p = toPage(entry);
        if (p && !seen.has(p.slug)) {
          seen.add(p.slug);
          statics.push(p);
        }
        if (statics.length >= MAX_PAGES) break;
      }
      const liveList = Array.isArray(liveRaw?.pages) ? (liveRaw?.pages as unknown[]) : [];
      const live = liveList.map(toLivePage).filter((p): p is PublicPage => p !== null);
      const preferRaw = liveRaw?.prefer;
      const prefer: Record<string, string> =
        typeof preferRaw === 'object' && preferRaw !== null ? (preferRaw as Record<string, string>) : {};
      this.all.set(mergePages(statics, live, prefer));
    });
    return this.inFlight;
  }

  find(slug: string): PublicPage | undefined {
    return this.all().find((p) => p.slug === slug);
  }
}
