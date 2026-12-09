import { TestBed } from '@angular/core/testing';

import { ShellOptionsService, shellOptionsFetcher } from './shell-options.service';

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
});
