import { RoleGuardFn, roleGuard } from './role-guard.factory';

/**
 * The Service Catalog console (hugmesh-superadmin-service-catalog-ui, mounted at
 * /superadmin/service-catalog): SUPERADMIN only. Not-signed-in goes to /login and a signed-in
 * member without the role to the denied landing, both from the shared factory (hugmesh-generator#1658).
 */
export const superadminGuard: RoleGuardFn = roleGuard((session) => session.isSuperadmin());
