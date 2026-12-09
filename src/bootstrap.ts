import { inject, provideAppInitializer } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { TitleStrategy, provideRouter, withViewTransitions } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { bearerInterceptor } from './app/http/bearer.interceptor';
import { ShellTitleStrategy } from './app/shell-title.strategy';
import { ShellOptionsService } from './app/shell-options/shell-options.service';
import { PagesService } from './app/pages/pages.service';

// Bootstrapped only AFTER initFederation() has resolved the remote manifest (see
// main.ts). PATH-based routing (no withHashLocation) so the host's /login,
// /social/matrix, /social/mastodon and /admin line up with the fe-gateway path
// prefixes and each remote's nginx. We deliberately do NOT preload all modules:
// the four feature routes are native-federation remotes that must load lazily on
// navigation (and only when the session/guard allows), not eagerly at startup.
//
// provideHttpClient(withInterceptors([bearerInterceptor])) gives the host a real
// HttpClient (it used raw fetch before) with the single credentials seam, so the
// home-services capability fetch — and any future ng-openapi-gen typed client —
// carries the HttpOnly session cookie (the gateway exchanges it for the upstream
// bearer server-side; the browser never holds a bearer).
bootstrapApplication(AppComponent, {
  providers: [
    provideRouter(
      routes,
      withViewTransitions(),
    ),
    provideHttpClient(withInterceptors([bearerInterceptor])),
    // WCAG 2.4.2: "<page> — <brand>" on every route (see the strategy).
    { provide: TitleStrategy, useClass: ShellTitleStrategy },
    // The domain's shell options (public greeter) are read before the first navigation, so the
    // root guard stays synchronous. A missing or bad file just means "no options".
    // The domain's public pages are read in the same breath, so the menu lists them from the
    // first paint. A missing or bad index just means "no pages".
    provideAppInitializer(() =>
      Promise.all([inject(ShellOptionsService).load(), inject(PagesService).load()]).then(() => undefined),
    ),
  ],
}).catch((err) => console.error(err));
