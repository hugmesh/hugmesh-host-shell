import { TestBed } from '@angular/core/testing';

import { HomeServicesService } from './home-services.service';
import { CapabilitiesService } from '../capabilities/capabilities.service';
import { CapabilitiesStub } from '../capabilities/capabilities.stub';
import { SessionService, SnapSession } from '../session.service';
import { ServiceCard } from './service-card.model';
import { ShellOptionsService, shellOptionsFetcher } from '../shell-options/shell-options.service';

function session(over: Partial<SnapSession> = {}): SnapSession {
  return {
    id: 'google:alice@example.com',
    label: 'alice',
    provider: 'google',
    roles: ['user'],
    registrationComplete: true,
    ...over,
  };
}

describe('HomeServicesService — card projection', () => {
  let service: HomeServicesService;
  let session$: SessionService;
  let caps: CapabilitiesStub;

  beforeEach(() => {
    localStorage.clear();
    caps = new CapabilitiesStub();
    TestBed.configureTestingModule({
      providers: [{ provide: CapabilitiesService, useValue: caps }],
    });
    session$ = TestBed.inject(SessionService);
    service = TestBed.inject(HomeServicesService);
  });

  afterEach(() => localStorage.clear());

  const card = (id: string): ServiceCard => service.cards().find((c) => c.id === id)!;

  it('always renders the full catalog (matrix/mastodon/forum/games/games-admin/tube/owncast/building/admin/mod)', () => {
    expect(service.cards().map((c) => c.id)).toEqual([
      'matrix', 'mastodon', 'forum', 'games', 'games-admin', 'tube', 'owncast', 'building', 'admin', 'mod',
    ]);
  });

  it('leaves the building card out on a domain whose admin chose "hidden" in Menu & greeter', async () => {
    spyOn(shellOptionsFetcher, 'fetch').and.resolveTo({ homeApp: 'hidden' });
    await TestBed.inject(ShellOptionsService).load();
    expect(service.cards().map((c) => c.id)).not.toContain('building');
    expect(service.cards().map((c) => c.id)).toContain('games');
  });

  for (const value of ['profile', 'menu']) {
    it(`keeps the building card for homeApp ${value}`, async () => {
      spyOn(shellOptionsFetcher, 'fetch').and.resolveTo({ homeApp: value });
      await TestBed.inject(ShellOptionsService).load();
      expect(service.cards().map((c) => c.id)).toContain('building');
    });
  }

  describe('USER-SITUATIONAL — anonymous (signed out)', () => {
    it('every card is disabled (services need sign-in; consoles need a role)', () => {
      expect(service.cards().every((c) => c.state !== 'enabled')).toBeTrue();
    });

    it('an optional-service card prompts to sign in', () => {
      expect(card('matrix').state).toBe('role');
      expect(card('matrix').disabledReason).toContain('Sign in');
    });

    it('the admin card prompts to sign in as an administrator', () => {
      expect(card('admin').state).toBe('role');
      expect(card('admin').disabledReason).toContain('an administrator');
    });
  });

  describe('USER-SITUATIONAL — plain registered user', () => {
    beforeEach(() => session$.set(session({ roles: ['user'], registrationComplete: true })));

    // GUI-07: registration alone no longer unlocks the social services. A plain
    // member (e2e-user: roles [user]) holds none of ROLE_MATRIX / ROLE_MASTODON /
    // ROLE_FORUM, and the backend refuses all three, so the cards say so.
    it('greys Matrix, Mastodon and Forum for a plain member, naming the missing role', () => {
      expect(card('matrix').state).toBe('role');
      expect(card('matrix').disabledReason).toContain('a Matrix member');
      expect(card('mastodon').state).toBe('role');
      expect(card('mastodon').disabledReason).toContain('a Mastodon member');
      expect(card('forum').state).toBe('role');
      expect(card('forum').disabledReason).toContain('a forum member');
    });

    it('enables each social card for the member who holds its role', () => {
      session$.set(session({ roles: ['user', 'matrix', 'mastodon', 'forum'], registrationComplete: true }));
      expect(card('matrix').state).toBe('enabled');
      expect(card('mastodon').state).toBe('enabled');
      expect(card('forum').state).toBe('enabled');
    });

    it('greys the games entry-point without ROLE_GAMES ("sign in as a games member")', () => {
      expect(card('games').state).toBe('role');
      expect(card('games').disabledReason).toContain('a games member');
    });

    it('greys the admin and mod consoles with a "sign in as …" reason', () => {
      expect(card('admin').state).toBe('role');
      expect(card('admin').disabledReason).toContain('an administrator');
      expect(card('mod').state).toBe('role');
      expect(card('mod').disabledReason).toContain('a moderator');
    });
  });

  describe('USER-SITUATIONAL — unregistered user', () => {
    beforeEach(() => session$.set(session({ roles: ['user', 'matrix', 'mastodon', 'forum'], registrationComplete: false })));

    it('greys the social cards with a REGISTRATION reason (not absence) when the role is held', () => {
      expect(card('matrix').state).toBe('registration');
      expect(card('matrix').disabledReason).toContain('registration');
      expect(card('mastodon').state).toBe('registration');
    });

    it('the ROLE reason wins over registration when the role is missing too (registering cannot grant it)', () => {
      session$.set(session({ roles: ['user'], registrationComplete: false }));
      expect(card('matrix').state).toBe('role');
      expect(card('mastodon').state).toBe('role');
    });

    it('opens the building card for each home role with a screen, and for nobody else', () => {
      for (const role of ['home', 'home_manager', 'home_kiosk']) {
        session$.set(session({ roles: ['user', role] }));
        expect(card('building').state).withContext(role).toBe('enabled');
      }
      session$.set(session({ roles: ['user', 'home_camera'] }));
      expect(card('building').state).toBe('role');
    });

    it('the forum needs no registration', () => {
      expect(card('forum').state).toBe('enabled');
    });

    it('opens Tube and Live Stream for their own role and for admins, like their route guards', () => {
      for (const id of ['tube', 'owncast']) {
        for (const role of [id, 'admin', 'superadmin']) {
          session$.set(session({ roles: ['user', role], registrationComplete: false }));
          expect(card(id).state).withContext(`${id} as ${role}`).toBe('enabled');
        }
        session$.set(session({ roles: ['user', 'mod', id === 'tube' ? 'owncast' : 'tube'] }));
        expect(card(id).state).withContext(`${id} without its role`).toBe('role');
        expect(card(id).disabledReason).not.toBe('');
      }
    });

    it('a games member still needs no registration for the games entry-point', () => {
      session$.set(session({ roles: ['user', 'games'], registrationComplete: false }));
      expect(card('games').state).toBe('enabled');
    });
  });

  describe('USER-SITUATIONAL — admin and mod', () => {
    it('admin sees the Admin console enabled', () => {
      session$.set(session({ roles: ['admin'] }));
      expect(card('admin').state).toBe('enabled');
    });

    // GUI-07: the gateway lets admins (own domain) and superadmins through on
    // /social/forum/**, but the user-bff hsproxy grants NO tier ROLE_MATRIX or
    // ROLE_MASTODON (e2e-admin / e2e-superadmin 403 there live).
    it('admin and superadmin get the Forum (gateway bypass) but not Matrix/Mastodon (hsproxy refuses)', () => {
      for (const roles of [['admin', 'user'], ['superadmin']]) {
        session$.set(session({ roles }));
        expect(card('forum').state).withContext(roles.join('+')).toBe('enabled');
        expect(card('matrix').state).withContext(roles.join('+')).toBe('role');
        expect(card('mastodon').state).withContext(roles.join('+')).toBe('role');
      }
    });

    it('a mod gets none of the three (no ROLE_FORUM; the hsproxy refuses MOD)', () => {
      session$.set(session({ roles: ['mod'] }));
      expect(card('forum').state).toBe('role');
      expect(card('matrix').state).toBe('role');
      expect(card('mastodon').state).toBe('role');
    });

    it('mod sees the Moderation console enabled but Admin greyed', () => {
      session$.set(session({ roles: ['mod'] }));
      expect(card('mod').state).toBe('enabled');
      expect(card('admin').state).toBe('role');
    });

    // GUI-01: adminGuard admits a pure superadmin (roles exactly ['superadmin']),
    // so the Admin card must not grey out for them.
    it('a PURE superadmin sees the Admin console enabled (and Moderation)', () => {
      session$.set(session({ roles: ['superadmin'] }));
      expect(card('admin').state).toBe('enabled');
      expect(card('mod').state).toBe('enabled');
    });
  });

  describe('USER-SITUATIONAL — GAMES entry-point + DERIVED games-admin (Phase 8/10)', () => {
    it('a bare games member (e2e-gamesonly) sees the entry-point enabled but games-admin greyed', () => {
      session$.set(session({ roles: ['user', 'games'] }));
      expect(card('games').state).toBe('enabled');
      expect(card('games-admin').state).toBe('role');
      expect(card('games-admin').disabledReason).toContain('a games admin');
    });

    it('a bare admin (e2e-adminonly, no ROLE_GAMES) gets the ENTRY POINT (as gamesGuard admits) but NOT games-admin', () => {
      // The card predicate is aligned with gamesGuard (games | admin | superadmin)
      // — it used to grey a card whose route the guard let the same admin through,
      // which is exactly the dead-link inconsistency the catalog exists to avoid.
      session$.set(session({ roles: ['admin'] }));
      expect(card('games').state).toBe('enabled');
      expect(card('games-admin').state).withContext('derived tier still needs ROLE_GAMES').toBe('role');
    });

    it('a superadmin gets the entry point (superadmin always reaches the console tier)', () => {
      session$.set(session({ roles: ['superadmin', 'admin', 'mod', 'user'] }));
      expect(card('games').state).toBe('enabled');
    });

    it('a bare mod (no ROLE_GAMES) is DENIED the entry point — gamesGuard refuses a bare mod', () => {
      session$.set(session({ roles: ['mod', 'user'] }));
      expect(card('games').state).toBe('role');
      expect(card('games').disabledReason).toContain('a games member');
      expect(card('games-admin').state).toBe('role');
    });

    it('games + admin (e2e-gamesadmin) earns the DERIVED games-admin console', () => {
      session$.set(session({ roles: ['user', 'games', 'admin'] }));
      expect(card('games').state).toBe('enabled');
      expect(card('games-admin').state).toBe('enabled');
    });

    it('games + mod earns the DERIVED games-admin console too (ROLE_ADMIN ∪ ROLE_MOD)', () => {
      session$.set(session({ roles: ['user', 'games', 'mod'] }));
      expect(card('games-admin').state).toBe('enabled');
    });

    it('a plain user (neither games nor admin/mod) is DENIED both games cards', () => {
      session$.set(session({ roles: ['user'] }));
      expect(card('games').state).toBe('role');
      expect(card('games-admin').state).toBe('role');
    });
  });

  describe('ABSENT optional service -> greyed card by install-state', () => {
    beforeEach(() => session$.set(session({ roles: ['admin'], registrationComplete: true })));

    it('a NOT-installed service renders absent with "not available" (even for an admin)', () => {
      caps.setAbsent('games');
      expect(card('games').state).toBe('absent');
      expect(card('games').disabledReason).toContain('not available on this deployment');
    });

    it('tube absent (no GPU node) renders absent for admin', () => {
      caps.setAbsent('tube');
      expect(card('tube').state).toBe('absent');
      expect(card('tube').disabledReason).toContain('not available on this deployment');
    });

    it('owncast absent (no GPU node) renders absent for admin', () => {
      caps.setAbsent('owncast');
      expect(card('owncast').state).toBe('absent');
      expect(card('owncast').disabledReason).toContain('not available on this deployment');
    });

    it('install-state ABSENCE dominates over the registration gate', () => {
      session$.set(session({ roles: ['user', 'matrix'], registrationComplete: false }));
      caps.setAbsent('matrix');
      // Both gates fail; absence is reported (it's unrecoverable on this deploy).
      expect(card('matrix').state).toBe('absent');
    });

    it('a registered-but-disabled service is still absent (installed=false)', () => {
      caps.installedSlugs.set(new Set(['matrix', 'mastodon', 'games'])); // forum dropped
      expect(card('forum').state).toBe('absent');
    });

    it('admin/mod consoles are NEVER absent (core, not federation-registered)', () => {
      caps.installedSlugs.set(new Set()); // nothing installed
      expect(card('admin').state).not.toBe('absent');
      expect(card('mod').state).not.toBe('absent');
    });
  });

  describe('MULTIUSER / CROSS-USER — same install-state, different sessions', () => {
    it('the SAME deployment greys different cards per role (admin vs plain user)', () => {
      session$.set(session({ roles: ['user'] }));
      expect(card('admin').state).toBe('role');

      session$.set(session({ roles: ['admin'] }));
      expect(card('admin').state).toBe('enabled');
    });

    it('a service absent on the deployment is greyed for EVERY role (admin too)', () => {
      caps.setAbsent('forum');
      session$.set(session({ roles: ['admin'] }));
      expect(card('forum').state).toBe('absent');
      session$.set(session({ roles: ['user'] }));
      expect(card('forum').state).toBe('absent');
    });
  });
});
