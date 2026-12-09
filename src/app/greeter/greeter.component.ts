import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';

import { HomeAnnouncement } from '../announcements/announcement.model';

/** Same-origin, UNAUTHENTICATED feed of the announcements targeted at anonymous visitors
 *  (admin-bff AnnouncementSurfaceController; permitAll in both filter chains, PUBLIC at the
 *  gateway). */
export const PUBLIC_ANNOUNCEMENTS_ENDPOINT = '/bff/public/announcements/login';

/** Indirected so unit tests can stub the network without touching native fetch. */
export const publicAnnouncementsFetcher = {
  fetch: (): Promise<HomeAnnouncement[]> =>
    fetch(PUBLIC_ANNOUNCEMENTS_ENDPOINT, { headers: { Accept: 'application/json' } }).then(
      async (res) => {
        if (!res.ok) throw new Error(`public announcements ${res.status}`);
        const body = (await res.json()) as { announcements?: HomeAnnouncement[] };
        return Array.isArray(body.announcements) ? body.announcements : [];
      },
    ),
};

/**
 * The public greeter: what an anonymous visitor sees first when the domain opts in
 * (shell-options `publicGreeter`). A heading, the public announcement cards, an honest empty
 * state, and a plain link to sign in. The page <h1> is the shell's wordmark; this view's title
 * is an <h2>.
 *
 * The announcement HTML is sanitised server-side and STILL rendered in a sandboxed null-origin
 * srcdoc iframe, never as raw innerHTML (same second line of defence as the home banner).
 */
@Component({
  selector: 'hug-greeter',
  imports: [RouterLink],
  templateUrl: './greeter.component.html',
  styleUrl: './greeter.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class GreeterComponent implements OnInit {
  private readonly sanitizer = inject(DomSanitizer);
  private readonly srcdocCache = new Map<string, SafeHtml>();

  readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  readonly announcements = signal<readonly HomeAnnouncement[]>([]);

  async ngOnInit(): Promise<void> {
    try {
      const list = await publicAnnouncementsFetcher.fetch();
      this.announcements.set([...list].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0)));
      this.state.set('ready');
    } catch {
      // A failed feed is not a failed page: the visitor still gets the greeter and the link.
      this.announcements.set([]);
      this.state.set('error');
    }
  }

  srcdoc(a: HomeAnnouncement): SafeHtml {
    const cached = this.srcdocCache.get(a.id);
    if (cached) return cached;
    const doc = [
      '<!doctype html><html><head><meta charset="utf-8">',
      '<meta name="referrer" content="no-referrer"><base target="_blank"><style>',
      ':root{color-scheme:dark}html,body{margin:0}',
      'body{font:400 1rem/1.5 Arial,Helvetica,sans-serif;color:#e8e8e8;',
      'word-break:break-word;overflow-wrap:anywhere}',
      'a{color:#ffd700}img,video,iframe{max-width:100%;height:auto}',
      '</style></head><body>',
      a.body_html,
      '</body></html>',
    ].join('');
    const safe = this.sanitizer.bypassSecurityTrustHtml(doc);
    this.srcdocCache.set(a.id, safe);
    return safe;
  }
}
