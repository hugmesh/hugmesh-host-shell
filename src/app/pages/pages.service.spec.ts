import { TestBed } from '@angular/core/testing';

import {
  MAX_PAGES,
  PAGE_SLUG_RE,
  PagesService,
  PublicPage,
  mergePages,
  pagesFetcher,
  toLivePage,
} from './pages.service';

describe('PagesService', () => {
  const make = () => TestBed.inject(PagesService);
  const load = async (raw: unknown) => {
    spyOn(pagesFetcher, 'index').and.resolveTo(raw);
    spyOn(pagesFetcher, 'live').and.resolveTo(null);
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

describe('live pages', () => {
  const stat = (slug: string, title = slug): PublicPage => ({ slug, title, audience: 'public' });
  const live = (slug: string, title = slug): PublicPage =>
    toLivePage({ slug, title, audience: 'public', html: `<p>${slug}</p>`, module: 'wiki' }) as PublicPage;

  it('turns a live entry into a page with its body and module, and skips one with no html', () => {
    const p = toLivePage({ slug: 'wiki', title: 'Wiki', html: '<p>x</p>', module: 'wiki' });
    expect(p).toEqual({ slug: 'wiki', title: 'Wiki', audience: 'public', source: 'live', html: '<p>x</p>', module: 'wiki' });
    expect(toLivePage({ slug: 'wiki', title: 'Wiki', entry: './Page' })).toBeNull();
    expect(toLivePage({ slug: '../x', title: 'Bad', html: 'a' })).toBeNull();
  });

  it('adds a live page that has no static twin, after the static ones', () => {
    const out = mergePages([stat('about')], [live('wiki')], {});
    expect(out.map((p) => p.slug)).toEqual(['about', 'wiki']);
    expect(out[1].source).toBe('live');
  });

  it('keeps the static copy when both exist and nothing was chosen (static wins)', () => {
    const out = mergePages([stat('about', 'Static')], [live('about', 'Live')], {});
    expect(out).toEqual([stat('about', 'Static')]);
  });

  it("shows the live copy, in the static page's place, when the admin chose live", () => {
    const out = mergePages([stat('a'), stat('about', 'Static'), stat('z')], [live('about', 'Live')], { about: 'live' });
    expect(out.map((p) => p.slug)).toEqual(['a', 'about', 'z']);
    expect(out[1].title).toBe('Live');
    expect(out[1].source).toBe('live');
  });

  it('an explicit static choice, or an unknown value, keeps the static copy', () => {
    expect(mergePages([stat('about', 'S')], [live('about', 'L')], { about: 'static' })[0].title).toBe('S');
    expect(mergePages([stat('about', 'S')], [live('about', 'L')], { about: 'both' })[0].title).toBe('S');
  });

  it('caps the merged list at MAX_PAGES', () => {
    const statics = Array.from({ length: MAX_PAGES - 1 }, (_, i) => stat(`s${i}`));
    const out = mergePages(statics, [live('l1'), live('l2'), live('l3')], {});
    expect(out.length).toBe(MAX_PAGES);
    expect(out.map((p) => p.slug)).toContain('l1');
    expect(out.map((p) => p.slug)).not.toContain('l2');
  });

  it('load() merges the federation answer and still works when it fails', async () => {
    spyOn(pagesFetcher, 'index').and.resolveTo({ pages: [{ slug: 'about', title: 'About' }] });
    spyOn(pagesFetcher, 'live').and.resolveTo({
      pages: [{ slug: 'about', title: 'Live about', html: '<p>l</p>' }, { slug: 'wiki', title: 'Wiki', html: '<p>w</p>' }],
      prefer: { about: 'live' },
    });
    const s = TestBed.inject(PagesService);
    await s.load();
    expect(s.pages().map((p) => [p.slug, p.title])).toEqual([['about', 'Live about'], ['wiki', 'Wiki']]);
  });

  it('a failing live read leaves the static pages alone', async () => {
    spyOn(pagesFetcher, 'index').and.resolveTo({ pages: [{ slug: 'about', title: 'About' }] });
    spyOn(pagesFetcher, 'live').and.rejectWith(new Error('down'));
    const s = TestBed.inject(PagesService);
    await s.load();
    expect(s.pages().map((p) => p.slug)).toEqual(['about']);
  });
});
