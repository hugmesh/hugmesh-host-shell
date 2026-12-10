import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { routes } from '../app.routes';
import { PagesService, pagesFetcher } from './pages.service';

/**
 * The menu pages must open inside the router outlet for everyone, signed in or not, whatever the
 * role. The page route carries NO guard (a domain's public pages are not role-gated), which the
 * first test pins; with no guard there is no per-role branch, so the real route table is driven
 * once through a real outlet (the per-role menu LISTING is covered in menu.component.spec).
 */
describe('public pages through the router outlet (all login states and roles)', () => {
  beforeEach(() => {
    spyOn(pagesFetcher, 'index').and.resolveTo({ pages: [{ slug: 'about', title: 'About us' }] });
    spyOn(pagesFetcher, 'body').and.resolveTo('<p>hello</p>');
    // only the page route: the federated remotes need native federation, which is not under test
    TestBed.configureTestingModule({
      providers: [provideRouter(routes.filter((r) => r.path === 'p/:slug' || r.path === 'welcome'))],
    });
  });

  it('the page route has no guards, so no login state or role can be turned away', () => {
    const r = routes.find((x) => x.path === 'p/:slug')!;
    expect(r.canActivate ?? []).toEqual([]);
    expect(r.canMatch ?? []).toEqual([]);
  });

  it('renders /p/about in the outlet with a sandboxed body', async () => {
    await TestBed.inject(PagesService).load();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/p/about');
    expect(TestBed.inject(Router).url).toBe('/p/about');
    const el = harness.routeNativeElement as HTMLElement;
    expect(el.querySelector('#static-page-heading')!.textContent!.trim()).toBe('About us');
    expect(el.querySelector('iframe')!.getAttribute('sandbox')).toBe('');
  });

  it('an unknown slug still renders (a message with a way home), never a blank outlet', async () => {
    await TestBed.inject(PagesService).load();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/p/nope');
    expect((harness.routeNativeElement as HTMLElement).textContent).toContain('home');
  });
});
