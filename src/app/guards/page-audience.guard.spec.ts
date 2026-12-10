import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, convertToParamMap, provideRouter } from '@angular/router';

import { PAGE_AUDIENCES, PageAudience, PagesService, audienceAllows, pagesFetcher } from '../pages/pages.service';
import { SessionService } from '../session.service';
import { pageAudienceGuard } from './page-audience.guard';

type Who = 'anonymous' | 'user' | 'mod' | 'admin' | 'superadmin';
const ROLES: Record<Who, string[] | null> = {
  anonymous: null, user: ['user'], mod: ['mod'], admin: ['admin'], superadmin: ['superadmin'],
};
const WHO = Object.keys(ROLES) as Who[];

/** What each audience must allow, for each viewer: the whole matrix, written out. */
const EXPECT: Record<PageAudience, Who[]> = {
  public: ['anonymous', 'user', 'mod', 'admin', 'superadmin'],
  guests: ['anonymous'],
  members: ['user', 'mod', 'admin', 'superadmin'],
  mod: ['mod', 'admin', 'superadmin'],
  admin: ['admin', 'superadmin'],
  superadmin: ['superadmin'],
};

function sessionFor(who: Who) {
  const roles = ROLES[who];
  const has = (r: string) => (roles ?? []).includes(r);
  return {
    loggedIn: () => roles !== null,
    isMod: () => has('mod') || has('admin') || has('superadmin'),
    isAdminTier: () => has('admin') || has('superadmin'),
    isSuperadmin: () => has('superadmin'),
    session: () => (roles === null ? null : { roles }),
    pendingHydrate: () => null,
    isUser: () => roles !== null,
  };
}

describe('page audiences', () => {
  it('knows exactly the six audiences', () => {
    expect([...PAGE_AUDIENCES]).toEqual(['public', 'guests', 'members', 'mod', 'admin', 'superadmin']);
  });

  for (const aud of PAGE_AUDIENCES) {
    for (const who of WHO) {
      const allowed = EXPECT[aud].includes(who);
      it(`${aud} page: ${who} is ${allowed ? 'let in' : 'kept out'}`, () => {
        expect(audienceAllows(aud, sessionFor(who))).toBe(allowed);
      });
    }
  }

  describe('the route guard', () => {
    async function run(aud: string | undefined, who: Who) {
      spyOn(pagesFetcher, 'index').and.resolveTo({ pages: [{ slug: 'p1', title: 'P', ...(aud ? { audience: aud } : {}) }] });
      TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: SessionService, useValue: sessionFor(who) }] });
      await TestBed.inject(PagesService).load();
      const route = { paramMap: convertToParamMap({ slug: 'p1' }) } as ActivatedRouteSnapshot;
      const state = { url: '/p/p1' } as RouterStateSnapshot;
      return TestBed.runInInjectionContext(() => pageAudienceGuard(route, state));
    }

    it('lets a public page through for a signed-out visitor', async () => {
      expect(await run(undefined, 'anonymous')).toBeTrue();
    });
    it('sends a signed-out visitor to /login for a members page', async () => {
      const r = (await run('members', 'anonymous')) as UrlTree;
      expect(TestBed.inject(Router).serializeUrl(r)).toBe('/login');
    });
    it('sends a signed-in user without the role to /home with the refused path', async () => {
      const r = (await run('admin', 'user')) as UrlTree;
      expect(TestBed.inject(Router).serializeUrl(r)).toContain('/home?denied=');
    });
    it('keeps signed-in users off a guests page', async () => {
      expect(await run('guests', 'admin')).not.toBeTrue();
    });
    it('opens a guests page for a signed-out visitor', async () => {
      expect(await run('guests', 'anonymous')).toBeTrue();
    });
    it('lets the right role in', async () => {
      expect(await run('mod', 'mod')).toBeTrue();
    });
    it('an unknown audience drops the page, so the route says it is missing instead of opening', async () => {
      expect(await run('wizard', 'superadmin')).toBeTrue();                 // no page: the component reports missing
      expect(TestBed.inject(PagesService).find('p1')).toBeUndefined();
    });
  });
});
