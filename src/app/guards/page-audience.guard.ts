import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateFn, RouterStateSnapshot } from '@angular/router';

import { PagesService, audienceAllows } from '../pages/pages.service';
import { SessionService } from '../session.service';
import { roleGuard } from './role-guard.factory';

/** Opens /p/<slug> only for the page's audience. Signed out and not allowed -> /login; signed in
 *  and not allowed -> /home?denied=... (the role guards' own two answers, via roleGuard, which
 *  also waits for a cookie-only session to hydrate). An unknown slug passes, so the page itself
 *  says it does not exist. Navigation rule only: see PAGE_AUDIENCES. */
export const pageAudienceGuard: CanActivateFn = (route: ActivatedRouteSnapshot, state: RouterStateSnapshot) => {
  const page = inject(PagesService).find(route.paramMap.get('slug') ?? '');
  if (!page) return true;
  return roleGuard((session: SessionService) => audienceAllows(page.audience, session))(route, state);
};
