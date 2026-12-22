import { Injectable, signal } from '@angular/core';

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

export interface PublicPage {
  readonly slug: string;
  readonly title: string;
  readonly audience: PageAudience;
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
@Injectable({ providedIn: 'root' })
export class PagesService {
  private readonly all = signal<readonly PublicPage[]>([]);
  readonly pages = this.all.asReadonly();

  private inFlight: Promise<void> | null = null;

  load(): Promise<void> {
    this.inFlight ??= pagesFetcher
      .index()
      .then((raw) => {
        const list = (raw as { pages?: unknown } | null)?.pages;
        const seen = new Set<string>();
        const out: PublicPage[] = [];
        for (const entry of Array.isArray(list) ? list : []) {
          const p = toPage(entry);
          if (p && !seen.has(p.slug)) {
            seen.add(p.slug);
            out.push(p);
          }
          if (out.length >= MAX_PAGES) break;
        }
        this.all.set(out);
      })
      .catch(() => this.all.set([]));
    return this.inFlight;
  }

  find(slug: string): PublicPage | undefined {
    return this.all().find((p) => p.slug === slug);
  }
}
