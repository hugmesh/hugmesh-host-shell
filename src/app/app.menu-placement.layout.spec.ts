import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';

import { AppComponent } from './app.component';
import { BackgroundComponent } from './background/background.component';
import { NotificationToastComponent } from './notification-toast.component';
import { NotificationToastService } from './notification-toast.service';
import { SessionService } from './session.service';
import { CapabilitiesService } from './capabilities/capabilities.service';
import { CapabilitiesStub } from './capabilities/capabilities.stub';
import { BellNotificationsService } from './bell/bell-notifications.service';
import { MENU_BAR_MODE_KEY } from './menu/menu-bar-mode.service';
import { ShellOptionsService } from './shell-options/shell-options.service';

/**
 * MENU PLACEMENT, measured. The menu element holds the BAR on most pages and the service CARDS on
 * the signed-in home. Docking the cards broke that page: at the side they took the whole width and
 * left <main> at 0px, pinned at the bottom they covered it. Only the bar may be docked.
 */
@Component({ selector: 'app-background', changeDetection: ChangeDetectionStrategy.Eager, template: '' })
class BackgroundStub {
  readonly paused = signal(false);
  toggle() {}
}

@Component({ selector: 'hug-notification-toast', standalone: true, template: '' })
class NotificationToastStub {}

class SessionStub {
  loggedIn = signal(true);
  fullyRegistered = signal(true);
  isUser = computed(() => this.loggedIn());
  isAdmin = signal(true);
  isMod = signal(true);
  isSuperadmin = signal(false);
  isAdminTier = () => this.isAdmin() || this.isSuperadmin();
  isGames = signal(true);
  isGamesAdmin = signal(false);
  isGamesServicesAdmin = signal(false);
  isGamesServicesRunner = signal(false);
  roles = signal<string[]>(['matrix', 'mastodon', 'forum']);
  session = signal<{ label: string } | null>({ label: 'alice' });
  hasRole(role: string) {
    return this.roles().includes(role.toLowerCase());
  }
  async clear() {}
}

describe('menu placement layout', () => {
  const placement = signal<'top' | 'left' | 'right' | 'bottom'>('top');
  let fixture: ComponentFixture<AppComponent>;
  let host: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter([
          { path: 'user', children: [] },
          { path: 'about', children: [] },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        NotificationToastService,
        { provide: SessionService, useValue: new SessionStub() },
        { provide: CapabilitiesService, useValue: new CapabilitiesStub() },
        {
          provide: BellNotificationsService,
          useValue: { unreadCount$: of(0), startPolling() {}, stopPolling() {} },
        },
        {
          provide: ShellOptionsService,
          useValue: { menuPlacement: placement, publicGreeter: signal(true), homeApp: signal('profile') },
        },
      ],
    })
      .overrideComponent(AppComponent, {
        remove: { imports: [BackgroundComponent, NotificationToastComponent] },
        add: { imports: [BackgroundStub, NotificationToastStub] },
      })
      .compileComponents();
    localStorage.setItem(MENU_BAR_MODE_KEY, 'static');
    fixture = TestBed.createComponent(AppComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
  });

  afterEach(() => {
    host.remove();
    localStorage.removeItem(MENU_BAR_MODE_KEY);
  });

  async function at(url: string, where: 'top' | 'left' | 'right' | 'bottom') {
    placement.set(where);
    await TestBed.inject(Router).navigateByUrl(url);
    fixture.detectChanges();
    const menu = host.querySelector<HTMLElement>(':scope > [menu]')!;
    const main = host.querySelector<HTMLElement>(':scope > main')!;
    return { menu, m: menu.getBoundingClientRect(), p: main.getBoundingClientRect() };
  }

  for (const where of ['left', 'right', 'bottom'] as const) {
    it(`${where}: the home cards stay above a full-width page`, async () => {
      const { menu, m, p } = await at('/user', where);
      expect(menu.querySelectorAll('.service-card').length).withContext('cards render').toBeGreaterThan(3);
      expect(getComputedStyle(menu).position).withContext('cards are not pinned').not.toBe('sticky');
      expect(p.width).withContext('the page keeps the full width').toBeCloseTo(host.clientWidth, 0);
      expect(p.top).withContext('the cards do not cover the page').toBeGreaterThanOrEqual(m.bottom - 1);
    });
  }

  it('left and right still dock the bar beside the page', async () => {
    const left = await at('/about', 'left');
    expect(left.menu.querySelector('nav.navbar')).withContext('the bar renders').toBeTruthy();
    expect(left.m.right).toBeLessThanOrEqual(left.p.left + 1);
    expect(left.p.width).toBeGreaterThan(host.clientWidth / 2);
    const right = await at('/about', 'right');
    expect(right.p.right).toBeLessThanOrEqual(right.m.left + 1);
    expect(right.p.width).toBeGreaterThan(host.clientWidth / 2);
  });

  it('bottom still pins the bar under the page', async () => {
    const { menu } = await at('/about', 'bottom');
    expect(getComputedStyle(menu).position).toBe('sticky');
    // sticky moves with the scroll: measure at the end of the page, where the bar rests in its place
    host.scrollIntoView({ block: 'end', behavior: 'instant' });
    const main = host.querySelector(':scope > main')!;
    expect(menu.getBoundingClientRect().top).toBeGreaterThanOrEqual(main.getBoundingClientRect().bottom - 1);
  });
});
