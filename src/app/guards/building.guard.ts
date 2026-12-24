import { SessionService } from '../session.service';
import { RoleGuardFn, roleGuard } from './role-guard.factory';

/** Who may open the Home and building app: a holder of any role that has a screen in it (a room
 *  user, a building manager, a wall terminal), or an admin or superadmin. The same roles as the
 *  gateway's /building/** rows. ROLE_HOME_CAMERA alone is not here: it has no screen yet. */
export function canUseBuilding(session: Pick<SessionService, 'isAdmin' | 'isSuperadmin' | 'hasRole'>): boolean {
  return session.isAdmin() || session.isSuperadmin()
    || ['HOME', 'HOME_MANAGER', 'HOME_KIOSK'].some((role) => session.hasRole(role));
}

/** Gate for the hugmesh-home-ui remote at /building. Not /home: that is this shell's own page. */
export const buildingGuard: RoleGuardFn = roleGuard(canUseBuilding);
