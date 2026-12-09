import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { HomeAnnouncement } from '../announcements/announcement.model';
import { GreeterComponent, publicAnnouncementsFetcher } from './greeter.component';

const ann = (id: string, priority: number): HomeAnnouncement => ({
  id,
  title: `Title ${id}`,
  body_html: `<p>body ${id}</p>`,
  priority,
  dismissible: false,
  starts_at: null,
  ends_at: null,
});

async function render(list: HomeAnnouncement[] | Error) {
  spyOn(publicAnnouncementsFetcher, 'fetch').and.callFake(() =>
    list instanceof Error ? Promise.reject(list) : Promise.resolve(list),
  );
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const f = TestBed.createComponent(GreeterComponent);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  return f.nativeElement as HTMLElement;
}

describe('GreeterComponent', () => {
  it('always offers the way in: a real link to /login', async () => {
    const el = await render([]);
    const a = el.querySelector('[data-testid="greeter-signin"]') as HTMLAnchorElement;
    expect(a.tagName).toBe('A');
    expect(a.getAttribute('href')).toBe('/login');
  });

  it('is an empty greeter, said in words, when there are no announcements', async () => {
    const el = await render([]);
    expect(el.querySelectorAll('[data-testid="greeter-card"]').length).toBe(0);
    expect(el.querySelector('[data-testid="greeter-status"]')!.textContent).toContain(
      'no announcements',
    );
  });

  it('lists the public announcements as cards, highest priority first', async () => {
    const el = await render([ann('a', 1), ann('b', 9), ann('c', 5)]);
    const titles = [...el.querySelectorAll('.greeter__card-title')].map((e) => e.textContent!.trim());
    expect(titles).toEqual(['Title b', 'Title c', 'Title a']);
  });

  it('renders each body in a fully sandboxed iframe with a name, never as inline HTML', async () => {
    const el = await render([ann('a', 1)]);
    const frame = el.querySelector('iframe')!;
    expect(frame.getAttribute('sandbox')).toBe('');
    expect(frame.getAttribute('title')).toBe('Announcement: Title a');
    expect(el.querySelector('p')?.textContent ?? '').not.toContain('body a');
  });

  it('still shows the greeter and the sign-in link when the feed fails', async () => {
    const el = await render(new Error('public announcements 503'));
    expect(el.querySelector('[data-testid="greeter-signin"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="greeter-status"]')!.textContent).toContain('unavailable');
  });

  it('names the region and exposes the status politely to assistive technology', async () => {
    const el = await render([]);
    expect(el.querySelector('section')!.getAttribute('aria-labelledby')).toBe('greeter-heading');
    const status = el.querySelector('[data-testid="greeter-status"]')!;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
  });
});
