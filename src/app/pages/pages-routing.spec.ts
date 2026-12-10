import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { routes } from '../app.routes';
import { pageAudienceGuard } from '../guards/page-audience.guard';
import { SessionService } from '../session.service';
import { PagesService, pagesFetcher } from './pages.service';

/**
 * The menu pages must open inside the router outlet for everyone, signed in or not, whatever the
 * role. The page route carries one guard, the audience rule, and a PUBLIC page (the default)
 * passes it for everyone; the per-audience matrix is page-audience.guard.spec and the per-role
 * menu LISTING is menu.component.spec. Here the real route table is driven through a real outlet.
 */
describe('public pages through the router outlet (all login states and roles)', () => {
  beforeEach(() => {
    spyOn(pagesFetcher, 'index').and.resolveTo({ pages: [{ slug: 'about', title: 'About us' }] });
    spyOn(pagesFetcher, 'body').and.resolveTo('<p>hello</p>');
    // only the page route: the federated remotes need native federation, which is not under test
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes.filter((r) => r.path === 'p/:slug' || r.path === 'welcome')),
        { provide: SessionService, useValue: { session: () => null, pendingHydrate: () => null, loggedIn: () => false, isMod: () => false, isAdminTier: () => false, isSuperadmin: () => false } },
      ],
    });
  });

  it('the page route is guarded only by the audience rule (a public page opens for everyone)', () => {
    const r = routes.find((x) => x.path === 'p/:slug')!;
    expect(r.canActivate).toEqual([pageAudienceGuard]);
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
