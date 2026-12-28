import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { SessionService } from '../session.service';
import DATA from './theme-data.json';
import { MemberThemeService } from './member-theme.service';

const known = (DATA as { presets: { id: string }[] }).presets[1].id;
const root = () => document.documentElement;

describe('MemberThemeService', () => {
  let svc: MemberThemeService;
  let http: HttpTestingController;
  const loggedIn = signal(false);

  beforeEach(() => {
    loggedIn.set(false);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: SessionService, useValue: { loggedIn } }],
    });
    svc = TestBed.inject(MemberThemeService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { svc.clear(); http.verify(); localStorage.removeItem(MemberThemeService.REMEMBER_KEY); });

  it('applies a forced theme as --sd-* properties on <html>', async () => {
    const done = svc.refresh();
    http.expectOne(MemberThemeService.ENDPOINT).flush({ theme: known, forced: true, source: 'domain-forced', allowedAll: false, allowed: [known] });
    await done;
    expect(svc.active()).toBe(known);
    expect(svc.forced()).toBeTrue();
    expect(root().style.getPropertyValue('--sd-bg-0')).toMatch(/^#[0-9a-f]{6}$/);
    expect(root().style.getPropertyValue('--sd-accent')).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('leaves the domain theme alone when nothing says otherwise', async () => {
    const done = svc.refresh();
    http.expectOne(MemberThemeService.ENDPOINT).flush({ theme: 'dark', forced: false, source: 'platform-default', allowedAll: true, allowed: [] });
    await done;
    expect(svc.active()).toBeNull();
    expect(root().style.getPropertyValue('--sd-bg-0')).toBe('');
  });

  it("applies the member's own pick", async () => {
    const done = svc.refresh();
    http.expectOne(MemberThemeService.ENDPOINT).flush({ theme: known, forced: false, source: 'own', allowedAll: true, allowed: [] });
    await done;
    expect(svc.active()).toBe(known);
    expect(svc.forced()).toBeFalse();
  });

  it('an unknown id degrades to the domain theme instead of failing', async () => {
    const done = svc.refresh();
    http.expectOne(MemberThemeService.ENDPOINT).flush({ theme: 'no-such-theme', forced: false, source: 'own', allowedAll: true, allowed: [] });
    await done;
    expect(svc.active()).toBeNull();
    expect(root().style.getPropertyValue('--sd-bg-0')).toBe('');
  });

  it('a failed request removes anything applied and never throws', async () => {
    svc.apply({ theme: known, source: 'own' });
    expect(svc.active()).toBe(known);
    const done = svc.refresh();
    http.expectOne(MemberThemeService.ENDPOINT).flush('nope', { status: 503, statusText: 'x' });
    await done;
    expect(svc.active()).toBeNull();
    expect(root().style.getPropertyValue('--sd-bg-0')).toBe('');
  });

  it('re-reads the options when the profile picker announces a change', async () => {
    loggedIn.set(true);
    TestBed.tick();
    http.expectOne(MemberThemeService.ENDPOINT).flush({ theme: 'dark', forced: false, source: 'platform-default', allowedAll: true, allowed: [] });
    await Promise.resolve();
    window.dispatchEvent(new CustomEvent(MemberThemeService.CHANGED_EVENT));
    http.expectOne(MemberThemeService.ENDPOINT).flush({ theme: known, forced: false, source: 'own', allowedAll: true, allowed: [] });
    await new Promise((r) => setTimeout(r));
    expect(svc.active()).toBe(known);
  });

  it('ignores the announcement while signed out', () => {
    window.dispatchEvent(new CustomEvent(MemberThemeService.CHANGED_EVENT));
    http.expectNone(MemberThemeService.ENDPOINT);
    expect(svc.active()).toBeNull();
  });

  it('clear removes exactly what was set, leaving other inline properties alone', () => {
    root().style.setProperty('--unrelated', '1');
    svc.apply({ theme: known, source: 'own' });
    svc.clear();
    expect(root().style.getPropertyValue('--sd-text')).toBe('');
    expect(root().style.getPropertyValue('--unrelated')).toBe('1');
    root().style.removeProperty('--unrelated');
  });

  it('switching theme replaces the previous properties', () => {
    const other = (DATA as { presets: { id: string }[] }).presets[2].id;
    svc.apply({ theme: known, source: 'own' });
    const first = root().style.getPropertyValue('--sd-primary');
    svc.apply({ theme: other, source: 'own' });
    expect(svc.active()).toBe(other);
    expect(root().style.getPropertyValue('--sd-primary')).not.toBe('');
    expect(first).not.toBe('');
  });

  describe('remembering the theme for the sign-in page', () => {
    const remembered = (): string | null => {
      const raw = localStorage.getItem(MemberThemeService.REMEMBER_KEY);
      return raw === null ? null : (JSON.parse(raw) as { theme: string }).theme;
    };

    it('keeps the id and exactly the tokens it applied', () => {
      svc.apply({ theme: known, source: 'own' });
      const kept = JSON.parse(localStorage.getItem(MemberThemeService.REMEMBER_KEY)!) as
        { v: number; theme: string; tokens: Record<string, string> };
      expect(kept.v).toBe(1);
      expect(kept.theme).toBe(known);
      expect(Object.keys(kept.tokens).length).toBeGreaterThan(10);
      for (const [name, value] of Object.entries(kept.tokens)) {
        expect(root().style.getPropertyValue(name)).withContext(name).toBe(value);
      }
    });

    it('keeps it after sign-out, so the sign-in page still shows it', () => {
      svc.apply({ theme: known, source: 'domain-forced' });
      svc.clear();
      expect(remembered()).toBe(known);
    });

    it('forgets it when the member has no theme', () => {
      svc.apply({ theme: known, source: 'own' });
      svc.apply({ theme: 'dark', source: 'platform-default' });
      expect(remembered()).toBeNull();
    });

    it('forgets it for an id nobody can draw', () => {
      svc.apply({ theme: known, source: 'own' });
      svc.apply({ theme: 'no-such-theme', source: 'own' });
      expect(remembered()).toBeNull();
    });

    it('a failed request leaves the remembered id alone', async () => {
      svc.apply({ theme: known, source: 'own' });
      const done = svc.refresh();
      http.expectOne(MemberThemeService.ENDPOINT).flush('nope', { status: 503, statusText: 'x' });
      await done;
      expect(remembered()).toBe(known);
    });
  });
});
