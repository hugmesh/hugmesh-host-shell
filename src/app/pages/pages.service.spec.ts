import { TestBed } from '@angular/core/testing';

import { MAX_PAGES, PAGE_SLUG_RE, PagesService, pagesFetcher } from './pages.service';

describe('PagesService', () => {
  const make = () => TestBed.inject(PagesService);
  const load = async (raw: unknown) => {
    spyOn(pagesFetcher, 'index').and.resolveTo(raw);
    const s = make();
    await s.load();
    return s;
  };

  it('has no pages before anything is loaded', () => {
    expect(make().pages()).toEqual([]);
  });

  it('reads valid entries in order', async () => {
    const s = await load({ pages: [{ slug: 'about-us', title: 'About us' }, { slug: 'rules', title: ' Rules ' }] });
    expect(s.pages()).toEqual([{ slug: 'about-us', title: 'About us', audience: 'public' }, { slug: 'rules', title: 'Rules', audience: 'public' }]);
    expect(s.find('rules')?.title).toBe('Rules');
    expect(s.find('nope')).toBeUndefined();
  });

  it('drops an entry that is not a safe slug, never repairing it', async () => {
    const bad = ['../etc', 'A', 'a b', '', '-x', 'a/b', 'x'.repeat(41), 'ünï'];
    const s = await load({ pages: [...bad.map((slug) => ({ slug, title: 'T' })), { slug: 'ok', title: 'Ok' }] });
    expect(s.pages().map((p) => p.slug)).toEqual(['ok']);
    for (const slug of bad) expect(PAGE_SLUG_RE.test(slug)).toBeFalse();
  });

  it('drops entries without a usable title, or with a title that is too long', async () => {
    const s = await load({ pages: [{ slug: 'a' }, { slug: 'b', title: '  ' }, { slug: 'c', title: 7 }, { slug: 'd', title: 'x'.repeat(61) }, { slug: 'e', title: 'ok' }] });
    expect(s.pages().map((p) => p.slug)).toEqual(['e']);
  });

  it('keeps the first of a repeated slug and caps the list', async () => {
    const many = Array.from({ length: MAX_PAGES + 5 }, (_, i) => ({ slug: `p${i}`, title: `P${i}` }));
    const s = await load({ pages: [{ slug: 'dup', title: 'First' }, { slug: 'dup', title: 'Second' }, ...many] });
    expect(s.find('dup')?.title).toBe('First');
    expect(s.pages().length).toBe(MAX_PAGES);
  });

  for (const raw of [null, 'x', 7, {}, { pages: 'no' }, { pages: {} }]) {
    it(`means no pages for ${JSON.stringify(raw)} (fail closed)`, async () => {
      expect((await load(raw)).pages()).toEqual([]);
    });
  }

  it('means no pages when the index is missing or unreadable', async () => {
    spyOn(pagesFetcher, 'index').and.rejectWith(new Error('pages index 404'));
    const s = make();
    await s.load();
    expect(s.pages()).toEqual([]);
  });

  it('reads the index once however often load() is called', async () => {
    const spy = spyOn(pagesFetcher, 'index').and.resolveTo({ pages: [] });
    const s = make();
    await Promise.all([s.load(), s.load()]);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
