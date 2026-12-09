import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { PagesService, pagesFetcher } from './pages.service';
import { StaticPageComponent } from './static-page.component';

async function render(slug: string, body: Promise<string> | string = '<p>hello</p>') {
  spyOn(pagesFetcher, 'index').and.resolveTo({ pages: [{ slug: 'about', title: 'About us' }] });
  spyOn(pagesFetcher, 'body').and.callFake(() => Promise.resolve(body));
  const params = new BehaviorSubject(convertToParamMap({ slug }));
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: ActivatedRoute, useValue: { paramMap: params } }],
  });
  await TestBed.inject(PagesService).load();
  const f = TestBed.createComponent(StaticPageComponent);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  return { el: f.nativeElement as HTMLElement, f, params };
}

describe('StaticPageComponent', () => {
  it('shows the title and the body in a fully sandboxed, named iframe', async () => {
    const { el } = await render('about');
    expect(el.querySelector('#static-page-heading')!.textContent!.trim()).toBe('About us');
    const frame = el.querySelector('iframe')!;
    expect(frame.getAttribute('sandbox')).toBe('');
    expect(frame.getAttribute('title')).toBe('About us');
    expect(el.querySelector('section')!.getAttribute('aria-labelledby')).toBe('static-page-heading');
    // never inline: the body's own markup is not in the shell's document
    expect(el.querySelector('p')?.textContent ?? '').not.toContain('hello');
  });

  it('says so, with a way home, for a slug that is not in the index', async () => {
    const { el } = await render('ghost');
    expect(el.querySelector('iframe')).toBeNull();
    expect(el.querySelector('[data-testid="static-page-status"]')!.textContent).toContain('does not exist');
    expect(el.querySelector('[data-testid="static-page-home"]')!.getAttribute('href')).toBe('/');
  });

  it('says so, with a way home, when the page file cannot be loaded', async () => {
    spyOn(pagesFetcher, 'index').and.resolveTo({ pages: [{ slug: 'about', title: 'About us' }] });
    spyOn(pagesFetcher, 'body').and.rejectWith(new Error('page about 404'));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: ActivatedRoute, useValue: { paramMap: new BehaviorSubject(convertToParamMap({ slug: 'about' })) } }],
    });
    await TestBed.inject(PagesService).load();
    const f = TestBed.createComponent(StaticPageComponent);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="static-page-status"]')!.textContent).toContain('could not be loaded');
    expect(el.querySelector('[data-testid="static-page-home"]')).not.toBeNull();
  });

  it('follows the slug when the route changes without a new component', async () => {
    const { el, f, params } = await render('about');
    params.next(convertToParamMap({ slug: 'ghost' }));
    await f.whenStable();
    f.detectChanges();
    expect(el.querySelector('iframe')).toBeNull();
    expect(el.querySelector('[data-testid="static-page-status"]')!.textContent).toContain('does not exist');
  });
});
