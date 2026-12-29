import { TestBed } from '@angular/core/testing';

import {
  ShellOptionsService,
  parseHomeAppPlacement,
  parseMenuPlacement,
  shellOptionsFetcher,
} from './shell-options.service';

describe('ShellOptionsService', () => {
  const make = () => TestBed.inject(ShellOptionsService);

  it('defaults every option to off before anything is loaded', () => {
    expect(make().publicGreeter()).toBe(false);
  });

  it('turns the greeter on only for a literal true', async () => {
    spyOn(shellOptionsFetcher, 'fetch').and.resolveTo({ publicGreeter: true });
    const s = make();
    await s.load();
    expect(s.publicGreeter()).toBe(true);
  });

  for (const raw of [{ publicGreeter: 'true' }, { publicGreeter: 1 }, {}, null, 'x']) {
    it(`keeps it off for ${JSON.stringify(raw)} (fail closed)`, async () => {
      spyOn(shellOptionsFetcher, 'fetch').and.resolveTo(raw);
      const s = make();
      await s.load();
      expect(s.publicGreeter()).toBe(false);
    });
  }

  it('keeps it off when the file is missing or unreadable', async () => {
    spyOn(shellOptionsFetcher, 'fetch').and.rejectWith(new Error('shell-options 404'));
    const s = make();
    await s.load();
    expect(s.publicGreeter()).toBe(false);
  });

  it('reads the file once however often load() is called', async () => {
    const spy = spyOn(shellOptionsFetcher, 'fetch').and.resolveTo({ publicGreeter: true });
    const s = make();
    await Promise.all([s.load(), s.load()]);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('puts the menu on top by default', () => {
    expect(make().menuPlacement()).toBe('top');
  });

  for (const p of ['top', 'left', 'right', 'bottom'] as const) {
    it(`reads menuPlacement ${p}`, async () => {
      spyOn(shellOptionsFetcher, 'fetch').and.resolveTo({ menuPlacement: p });
      const s = make();
      await s.load();
      expect(s.menuPlacement()).toBe(p);
    });
  }

  for (const raw of ['Left', 'sideways', 3, null, undefined, {}]) {
    it(`falls back to top for menuPlacement ${JSON.stringify(raw)}`, () => {
      expect(parseMenuPlacement(raw)).toBe('top');
    });
  }

  it('falls back to top when the file cannot be read', async () => {
    spyOn(shellOptionsFetcher, 'fetch').and.rejectWith(new Error('shell-options 404'));
    const s = make();
    await s.load();
    expect(s.menuPlacement()).toBe('top');
  });

  it('keeps the home app in the profile menu by default', () => {
    expect(make().homeApp()).toBe('profile');
  });

  for (const p of ['profile', 'menu', 'hidden'] as const) {
    it(`reads homeApp ${p}`, async () => {
      spyOn(shellOptionsFetcher, 'fetch').and.resolveTo({ homeApp: p });
      const s = make();
      await s.load();
      expect(s.homeApp()).toBe(p);
    });
  }

  for (const raw of ['Menu', 'top', true, 1, null, undefined, {}]) {
    it(`falls back to profile for homeApp ${JSON.stringify(raw)}`, () => {
      expect(parseHomeAppPlacement(raw)).toBe('profile');
    });
  }

  it('falls back to profile when the file cannot be read', async () => {
    spyOn(shellOptionsFetcher, 'fetch').and.rejectWith(new Error('shell-options 404'));
    const s = make();
    await s.load();
    expect(s.homeApp()).toBe('profile');
  });
});
