import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { PagesService, PublicPage, pagesFetcher } from './pages.service';

/**
 * One of the domain's public static pages (/p/<slug>): its title and its HTML, which the
 * operator wrote and which ships in this repo copy. The HTML is still rendered in a fully
 * sandboxed null-origin srcdoc iframe (no scripts, no same-origin), never as inline HTML, the
 * same second line of defence the announcement cards have. The page <h1> is the shell's
 * wordmark; the title here is an <h2>.
 */
@Component({
  selector: 'hug-static-page',
  imports: [RouterLink],
  templateUrl: './static-page.component.html',
  styleUrl: './static-page.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class StaticPageComponent {
  private readonly pages = inject(PagesService);
  private readonly sanitizer = inject(DomSanitizer);

  private readonly route = inject(ActivatedRoute);

  readonly page = signal<PublicPage | null>(null);
  readonly state = signal<'loading' | 'ready' | 'missing' | 'error'>('loading');
  readonly srcdoc = signal<SafeHtml | null>(null);

  constructor() {
    // /p/a -> /p/b reuses this component, so follow the parameter instead of reading it once.
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((m) => void this.show(m.get('slug') ?? ''));
  }

  private async show(slug: string): Promise<void> {
    this.page.set(null);
    this.srcdoc.set(null);
    this.state.set('loading');
    const found = this.pages.find(slug);
    if (!found) {
      this.state.set('missing');
      return;
    }
    this.page.set(found);
    try {
      const html = found.source === 'live' && found.html !== undefined
        ? found.html
        : await pagesFetcher.body(found.slug);
      this.srcdoc.set(this.sanitizer.bypassSecurityTrustHtml(wrap(html)));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}

/** The document the iframe shows: the shell's dark look, links that open in a new tab. */
function wrap(body: string): string {
  return [
    '<!doctype html><html><head><meta charset="utf-8">',
    '<meta name="referrer" content="no-referrer"><base target="_blank"><style>',
    ':root{color-scheme:dark}html,body{margin:0}',
    'body{font:400 1rem/1.6 Arial,Helvetica,sans-serif;color:#e8e8e8;padding:0.25rem;',
    'word-break:break-word;overflow-wrap:anywhere}',
    'a{color:#ffd700}img,video{max-width:100%;height:auto}',
    'h1,h2,h3{color:#ffd700;line-height:1.25}',
    '</style></head><body>',
    body,
    '</body></html>',
  ].join('');
}
