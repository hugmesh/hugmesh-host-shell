import { TestBed } from '@angular/core/testing';
import { CanActivateFn, Router, UrlSegment, UrlTree } from '@angular/router';
import { provideRouter } from '@angular/router';

import { adminGuard } from './admin.guard';
import { registeredGuard } from './registration.guard';
import { modGuard } from './mod.guard';
import { userGuard } from './user.guard';
import { wikiGuard } from './wiki.guard';
import { tubeGuard } from './tube.guard';
import { superadminGuard } from './superadmin.guard';
import { owncastGuard } from './owncast.guard';
import { gamesGuard } from './games.guard';
import { gamesAdminGuard } from './games-admin.guard';
import { roleHomeGuard } from './role-home.guard';
import { ShellOptionsService, shellOptionsFetcher } from '../shell-options/shell-options.service';
import { AccessStatus, SessionService, ShellRole } from '../session.service';

/** Minimal SessionService double exposing the role/registration signals the
 *  guards read. We drive the boolean flags per-case and assert allow vs the
 *  exact /login redirect (a UrlTree), i.e. real guard behaviour — not creation. */
class SessionStub {
  admin = false;
  mod = false;
  user = false;
  superadmin = false;
  games = false;
  gamesAdmin = false;
  roles: string[] = [];
  registered = false;
  effectiveRole: ShellRole | null = null;
  /** The session's access status (roleHomeGuard's appeal short-circuit input);
   *  'active' default mirrors the real computed's absent-field fail-open. */
  accessStatus: AccessStatus = 'active';
  /** The raw session object. The factory distinguishes NOT-SIGNED-IN (null) from
   *  SIGNED-IN-BUT-UNAUTHORIZED, so the stub must model both. Default: signed in,
   *  which is the case nearly every test below is really about. */
  sessionValue: unknown = { id: 'casdoor:stub' };
  session = () => this.sessionValue;
  isAdmin = () => this.admin;
  isMod = () => this.mod;
  isUser = () => this.user;
  isSuperadmin = () => this.superadmin;
  // MIRRORS SessionService.isAdminTier (admin OR superadmin) — derived, so it
  // cannot drift from the two flags it is built from.
  isAdminTier = () => this.isAdmin() || this.isSuperadmin();
  isGames = () => this.games;
  isGamesAdmin = () => this.gamesAdmin;
  hasRole = (role: string) => this.roles.some((r) => r.toLowerCase() === role.toLowerCase());
  fullyRegistered = () => this.registered;
  role = () => this.effectiveRole;
  status = () => this.accessStatus;
  curtailed = () => this.accessStatus === 'suspended' || this.accessStatus === 'banned';
}

/** The path a denied test pretends to be navigating to. */
const ATTEMPTED = '/attempted';

function run(guard: CanActivateFn, url: string = ATTEMPTED): boolean | UrlTree {
  return TestBed.runInInjectionContext(() =>
    guard({} as never, { url } as never)) as boolean | UrlTree;
}

describe('federation route guards', () => {
  let session: SessionStub;
  let router: Router;

  beforeEach(() => {
    session = new SessionStub();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SessionService, useValue: session },
      ],
    });
    router = TestBed.inject(Router);
  });

  /** What a SIGNED-IN but unauthorized user must now get: kept inside the app, with
   *  the refused path carried, instead of being told to log in again (they are
   *  logged in — that is what made the operator's 2026-08-14 report read as a broken
   *  mesh rather than a permissions boundary). */
  function denied(url: string = ATTEMPTED): UrlTree {
    return router.createUrlTree(['/home'], { queryParams: { denied: url } });
  }

  /** THE DEFECT the operator hit on 2026-08-14 ("moderation menu option just
   *  redirects to login"). The two failures are different and must not share a
   *  destination: being signed out is fixable by signing in, lacking a role is not.
   *  Collapsing them told a signed-in user to sign in, which read as a broken mesh
   *  and actively misdirected the diagnosis toward sessions when the real fault was
   *  stripped Casdoor role membership. */
  describe('authenticated-but-unauthorized vs not-authenticated', () => {
    it('keeps a SIGNED-IN user in the app and names the refused path', () => {
      session.sessionValue = { id: 'casdoor:someone' };
      session.mod = false;
      const result = run(modGuard, '/mod');
      expect(result).toEqual(denied('/mod'));
      expect((result as UrlTree).queryParams['denied']).toBe('/mod');
    });

    it('does NOT send a signed-in user to /login', () => {
      session.sessionValue = { id: 'casdoor:someone' };
      session.mod = false;
      expect(run(modGuard, '/mod')).not.toEqual(router.parseUrl('/login'));
    });

    it('still sends a SIGNED-OUT visitor to /login', () => {
      session.sessionValue = null;
      session.mod = false;
      expect(run(modGuard, '/mod')).toEqual(router.parseUrl('/login'));
    });
  });

  describe('adminGuard', () => {
    it('allows when the session has the admin role', () => {
      session.admin = true;
      expect(run(adminGuard)).toBeTrue();
    });

    it('redirects non-admins to the denied landing', () => {
      session.admin = false;
      const result = run(adminGuard);
      expect(result).toEqual(denied());
    });

    // GUI-01 (retest 2026-11-11): the e2e-superadmin persona — roles EXACTLY
    // ['superadmin'], so isAdmin() is false and isMod() is true — was bounced off
    // all 42 /admin routes, the superadmin-only consoles included, while admin-bff
    // admits it (/bff/admin/** hasAnyRole(ADMIN, SUPERADMIN)).
    it('admits a PURE superadmin (no literal admin role) into /admin', () => {
      session.admin = false;
      session.mod = true;
      session.superadmin = true;
      expect(run(adminGuard, '/admin')).toBeTrue();
      expect(run(adminGuard, '/admin/superadmin/domains')).toBeTrue();
      expect(run(adminGuard, '/admin/docs')).withContext('the API-docs mount shares the guard').toBeTrue();
    });

    it('still refuses a bare moderator (mod is not the admin-console tier)', () => {
      session.admin = false;
      session.mod = true;
      session.superadmin = false;
      expect(run(adminGuard, '/admin')).toEqual(denied('/admin'));
    });
  });

  describe('registeredGuard', () => {
    it('allows a fully-registered user into the character remotes', () => {
      session.registered = true;
      expect(run(registeredGuard)).toBeTrue();
    });

    it('redirects an unregistered user to the denied landing', () => {
      session.registered = false;
      expect(run(registeredGuard)).toEqual(denied());
    });
  });

  describe('modGuard', () => {
    it('allows a moderator into the /mod placeholder', () => {
      session.mod = true;
      expect(run(modGuard)).toBeTrue();
    });

    it('redirects a non-moderator to the denied landing', () => {
      session.mod = false;
      expect(run(modGuard)).toEqual(denied());
    });

    it('does NOT admit an admin who lacks the mod role', () => {
      session.admin = true;
      session.mod = false;
      expect(run(modGuard)).toEqual(denied());
    });
  });

  describe('userGuard', () => {
    it('allows any authenticated identity into the user role-home', () => {
      session.user = true;
      expect(run(userGuard)).toBeTrue();
    });

    it('redirects an anonymous visitor to /login', () => {
      session.sessionValue = null;
      session.user = false;
      expect(run(userGuard)).toEqual(router.parseUrl('/login'));
    });
  });

  describe('wikiGuard (admin | superadmin | mod+ROLE_WIKI)', () => {
    it('ALLOWS an admin', () => {
      session.admin = true;
      expect(run(wikiGuard)).toBeTrue();
    });

    it('ALLOWS a superadmin', () => {
      session.superadmin = true;
      expect(run(wikiGuard)).toBeTrue();
    });

    it('ALLOWS a moderator granted ROLE_WIKI', () => {
      session.mod = true;
      session.roles = ['mod', 'wiki'];
      expect(run(wikiGuard)).toBeTrue();
    });

    it('DENIES a bare moderator WITHOUT ROLE_WIKI (redirect to the denied landing)', () => {
      session.mod = true;
      session.roles = ['mod'];
      expect(run(wikiGuard)).toEqual(denied());
    });

    it('DENIES a plain user (redirect to the denied landing)', () => {
      session.user = true;
      expect(run(wikiGuard)).toEqual(denied());
    });

    it('DENIES an anonymous visitor (redirect to /login)', () => {
      session.sessionValue = null;
      expect(run(wikiGuard)).toEqual(router.parseUrl('/login'));
    });
  });

  describe('superadminGuard (service catalog console at /superadmin/service-catalog)', () => {
    it('ALLOWS a superadmin', () => {
      session.superadmin = true;
      expect(run(superadminGuard)).toBeTrue();
    });

    it('DENIES an administrator (admin is not enough)', () => {
      session.admin = true;
      session.roles = ['admin'];
      expect(run(superadminGuard)).toEqual(denied());
    });

    it('DENIES a plain user (redirect to the denied landing)', () => {
      session.user = true;
      session.roles = ['user'];
      expect(run(superadminGuard)).toEqual(denied());
    });

    it('DENIES an anonymous visitor (redirect to /login)', () => {
      session.sessionValue = null;
      expect(run(superadminGuard)).toEqual(router.parseUrl('/login'));
    });
  });

  describe('tubeGuard (tube management remote at /tube)', () => {
    it('ALLOWS an administrator', () => {
      session.admin = true;
      expect(run(tubeGuard)).toBeTrue();
    });

    it('ALLOWS a superadmin', () => {
      session.superadmin = true;
      expect(run(tubeGuard)).toBeTrue();
    });

    it('ALLOWS a user granted ROLE_TUBE', () => {
      session.user = true;
      session.roles = ['user', 'tube'];
      expect(run(tubeGuard)).toBeTrue();
    });

    it('DENIES a plain user WITHOUT ROLE_TUBE (redirect to the denied landing)', () => {
      session.user = true;
      session.roles = ['user'];
      expect(run(tubeGuard)).toEqual(denied());
    });

    it('DENIES a bare moderator WITHOUT ROLE_TUBE (redirect to the denied landing)', () => {
      session.mod = true;
      session.roles = ['mod'];
      expect(run(tubeGuard)).toEqual(denied());
    });

    it('DENIES an anonymous visitor (redirect to /login)', () => {
      session.sessionValue = null;
      expect(run(tubeGuard)).toEqual(router.parseUrl('/login'));
    });
  });

  describe('owncastGuard (owncast management remote at /owncast)', () => {
    it('ALLOWS an administrator', () => {
      session.admin = true;
      expect(run(owncastGuard)).toBeTrue();
    });

    it('ALLOWS a superadmin', () => {
      session.superadmin = true;
      expect(run(owncastGuard)).toBeTrue();
    });

    it('ALLOWS a user granted ROLE_OWNCAST', () => {
      session.user = true;
      session.roles = ['user', 'owncast'];
      expect(run(owncastGuard)).toBeTrue();
    });

    it('ALLOWS a moderator granted ROLE_OWNCAST', () => {
      session.mod = true;
      session.roles = ['mod', 'owncast'];
      expect(run(owncastGuard)).toBeTrue();
    });

    it('DENIES a plain user WITHOUT ROLE_OWNCAST (redirect to the denied landing)', () => {
      session.user = true;
      session.roles = ['user'];
      expect(run(owncastGuard)).toEqual(denied());
    });

    it('DENIES a bare moderator WITHOUT ROLE_OWNCAST (redirect to the denied landing)', () => {
      session.mod = true;
      session.roles = ['mod'];
      expect(run(owncastGuard)).toEqual(denied());
    });

    it('DENIES an anonymous visitor (redirect to /login)', () => {
      session.sessionValue = null;
      expect(run(owncastGuard)).toEqual(router.parseUrl('/login'));
    });
  });

  describe('gamesGuard (games entry-point remote at /games)', () => {
    it('ALLOWS a games member (e2e-gamesonly)', () => {
      session.games = true;
      expect(run(gamesGuard)).toBeTrue();
    });

    it('ALLOWS an administrator (even without ROLE_GAMES)', () => {
      session.admin = true;
      expect(run(gamesGuard)).toBeTrue();
    });

    it('ALLOWS a superadmin', () => {
      session.superadmin = true;
      expect(run(gamesGuard)).toBeTrue();
    });

    it('DENIES a plain user WITHOUT ROLE_GAMES (redirect to the denied landing)', () => {
      session.user = true;
      expect(run(gamesGuard)).toEqual(denied());
    });

    it('DENIES a bare moderator WITHOUT ROLE_GAMES (redirect to the denied landing)', () => {
      session.mod = true;
      expect(run(gamesGuard)).toEqual(denied());
    });

    it('DENIES an anonymous visitor (redirect to /login)', () => {
      session.sessionValue = null;
      expect(run(gamesGuard)).toEqual(router.parseUrl('/login'));
    });
  });

  describe('gamesAdminGuard (DERIVED ROLE_GAMES_ADMIN mount at /games/admin)', () => {
    it('ALLOWS the derived games-admin (e2e-gamesadmin: games + admin)', () => {
      session.gamesAdmin = true;
      expect(run(gamesAdminGuard)).toBeTrue();
    });

    it('ALLOWS a superadmin', () => {
      session.superadmin = true;
      expect(run(gamesAdminGuard)).toBeTrue();
    });

    it('DENIES a bare games member (e2e-gamesonly: ROLE_GAMES alone) — the denied landing', () => {
      session.games = true;
      expect(run(gamesAdminGuard)).toEqual(denied());
    });

    it('DENIES a bare admin WITHOUT games (e2e-adminonly) — the denied landing', () => {
      session.admin = true;
      expect(run(gamesAdminGuard)).toEqual(denied());
    });

    it('DENIES an anonymous visitor (redirect to /login)', () => {
      session.sessionValue = null;
      expect(run(gamesAdminGuard)).toEqual(router.parseUrl('/login'));
    });
  });

  describe('roleHomeGuard (authgate + member-home redirect)', () => {
    it('redirects an anonymous visitor to /login', () => {
      session.effectiveRole = null;
      expect(run(roleHomeGuard)).toEqual(router.parseUrl('/login'));
    });

    it('sends an anonymous visitor to the public greeter when the domain opted in', async () => {
      session.effectiveRole = null;
      spyOn(shellOptionsFetcher, 'fetch').and.resolveTo({ publicGreeter: true });
      await TestBed.inject(ShellOptionsService).load();
      expect(run(roleHomeGuard)).toEqual(router.parseUrl('/welcome'));
    });

    it('leaves a signed-in member on /user even with the greeter on', async () => {
      session.effectiveRole = 'user';
      spyOn(shellOptionsFetcher, 'fetch').and.resolveTo({ publicGreeter: true });
      await TestBed.inject(ShellOptionsService).load();
      expect(run(roleHomeGuard)).toEqual(router.parseUrl('/user'));
    });

    // ADMIN/MOD ARE NOT THE HOME PAGE (issue #19): the consoles are reachable
    // from the menubar, but the default route lands EVERY signed-in identity on
    // the member home. userGuard admits any authenticated identity, so the
    // shared destination can never bounce a role-holder.
    it('redirects an admin to /user — the admin console is NOT the home page', () => {
      session.effectiveRole = 'admin';
      expect(run(roleHomeGuard)).toEqual(router.parseUrl('/user'));
    });

    it('redirects a moderator to /user — the mod console is NOT the home page', () => {
      session.effectiveRole = 'mod';
      expect(run(roleHomeGuard)).toEqual(router.parseUrl('/user'));
    });

    it('redirects a plain user to /user', () => {
      session.effectiveRole = 'user';
      expect(run(roleHomeGuard)).toEqual(router.parseUrl('/user'));
    });

    it('an ACTIVE status keeps the plain role redirect (no appeal detour)', () => {
      session.effectiveRole = 'user';
      session.accessStatus = 'active';
      expect(run(roleHomeGuard)).toEqual(router.parseUrl('/user'));
    });

    describe('suspended/banned appeal short-circuit (BEFORE the role redirect)', () => {
      it('redirects a SUSPENDED user to /login/appeal, not the role-home', () => {
        session.effectiveRole = 'user';
        session.accessStatus = 'suspended';
        expect(run(roleHomeGuard)).toEqual(router.parseUrl('/login/appeal'));
      });

      it('redirects a BANNED user to /login/appeal, not the role-home', () => {
        session.effectiveRole = 'user';
        session.accessStatus = 'banned';
        expect(run(roleHomeGuard)).toEqual(router.parseUrl('/login/appeal'));
      });

      it('short-circuits BEFORE the role redirect — a suspended ADMIN goes to appeal, not /admin', () => {
        session.effectiveRole = 'admin';
        session.accessStatus = 'suspended';
        expect(run(roleHomeGuard)).toEqual(router.parseUrl('/login/appeal'));
      });

      it('short-circuits a banned MOD to appeal, not /mod', () => {
        session.effectiveRole = 'mod';
        session.accessStatus = 'banned';
        expect(run(roleHomeGuard)).toEqual(router.parseUrl('/login/appeal'));
      });

      it('the AUTHGATE still wins: an anonymous visitor goes to /login even with a stale curtailed flag', () => {
        session.effectiveRole = null;
        session.accessStatus = 'banned';
        expect(run(roleHomeGuard)).toEqual(router.parseUrl('/login'));
      });
    });
  });

  /** The SAME guards are also mounted on canMatch (issue #93): there the router
   *  calls them as (route, UrlSegment[], partialSnapshot), before loadChildren.
   *  Outside a navigation the attempted path comes from the segments. A refusal
   *  must be a UrlTree, never `false` — `false` on canMatch means "try the next
   *  route" and falls through to '**' -> /user without a word. */
  describe('canMatch call shape', () => {
    function match(guard: typeof adminGuard, ...paths: string[]): unknown {
      const segments = paths.map((p) => new UrlSegment(p, {}));
      return TestBed.runInInjectionContext(() =>
        (guard as unknown as (r: unknown, s: UrlSegment[], c: unknown) => unknown)({}, segments, {}));
    }

    it('admits a role-holder', () => {
      session.games = true;
      expect(match(gamesGuard, 'games')).toBeTrue();
    });

    it('denies a signed-in user without the role with a UrlTree carrying the path', () => {
      expect(match(gamesGuard, 'games', 'play')).toEqual(denied('/games/play'));
      expect(match(tubeGuard, 'tube', 'budgets')).toEqual(denied('/tube/budgets'));
    });

    it('sends an anonymous visitor to /login', () => {
      session.sessionValue = null;
      expect(match(adminGuard, 'admin')).toEqual(router.parseUrl('/login'));
    });

    it('admits a pure superadmin on the canMatch side too (before the admin remote loads)', () => {
      session.superadmin = true;
      session.mod = true;
      expect(match(adminGuard, 'admin', 'egress-vpn')).toBeTrue();
    });
  });
});

/** adminGuard over the REAL SessionService, seeded the way login-ui seeds it (the
 *  hug.session mirror), so the whole chain — role strings -> isAdminTier -> guard —
 *  is exercised, not a stub's idea of it. The stubbed suite above proves the guard
 *  reads the tier; this proves the tier is computed from the roles the persona
 *  actually carries. */
describe('adminGuard over the real SessionService', () => {
  const originalFetch = globalThis.fetch;
  let router: Router;

  function signIn(roles: string[]): void {
    localStorage.setItem('hug.session', JSON.stringify({
      id: 'casdoor:e2e-persona', label: 'e2e-persona', provider: 'password',
      roles, registrationComplete: true,
    }));
    // No live BFF in the unit env: the constructor's /bff/session hydrate fails
    // and falls back to the mirror above.
    globalThis.fetch = jasmine.createSpy('fetch').and.rejectWith(new Error('no bff')) as unknown as typeof fetch;
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    router = TestBed.inject(Router);
  }

  function run(url: string): boolean | UrlTree {
    return TestBed.runInInjectionContext(() =>
      adminGuard({} as never, { url } as never)) as boolean | UrlTree;
  }

  afterEach(() => {
    globalThis.fetch = originalFetch;
    localStorage.removeItem('hug.session');
  });

  it("admits roles exactly ['superadmin'] (the e2e-superadmin persona)", () => {
    signIn(['superadmin']);
    const session = TestBed.inject(SessionService);
    expect(session.isAdmin()).withContext('the literal admin role is NOT granted').toBeFalse();
    expect(session.role()).withContext('role-home precedence unchanged').toBe('mod');
    expect(run('/admin')).toBeTrue();
    expect(run('/admin/egress-vpn')).toBeTrue();
  });

  it("admits roles ['admin']", () => {
    signIn(['admin']);
    expect(run('/admin')).toBeTrue();
  });

  it("refuses roles ['mod'] and ['user'] with the denied landing", () => {
    signIn(['mod']);
    expect(run('/admin')).toEqual(router.createUrlTree(['/home'], { queryParams: { denied: '/admin' } }));
    TestBed.resetTestingModule();
    signIn(['user']);
    expect(run('/admin/docs')).toEqual(router.createUrlTree(['/home'], { queryParams: { denied: '/admin/docs' } }));
  });
});
