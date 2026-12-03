import type { Role } from '@prisma/client';
import { ForbiddenError } from '../errors';

/** The authenticated user performing an operation. */
export type Actor = {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  locationId: string;
};

export type Permission =
  | 'customer:read'
  | 'customer:write'
  | 'vehicle:read'
  | 'vehicle:write'
  | 'job:read'
  | 'job:create'
  | 'job:assign'
  | 'job:updateStatus'
  | 'job:editItems'
  | 'job:overridePrice'
  | 'invoice:read'
  | 'invoice:issue'
  | 'invoice:markPaid'
  | 'invoice:void'
  | 'report:revenue'
  | 'audit:read';

/**
 * Role-based access control matrix. This is the single source of truth for
 * authorisation; the user interface only hides controls for convenience.
 */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  ADMIN: [
    'customer:read', 'customer:write',
    'vehicle:read', 'vehicle:write',
    'job:read', 'job:create', 'job:assign', 'job:updateStatus', 'job:editItems', 'job:overridePrice',
    'invoice:read', 'invoice:issue', 'invoice:markPaid', 'invoice:void',
    'report:revenue', 'audit:read',
  ],
  RECEPTIONIST: [
    'customer:read', 'customer:write',
    'vehicle:read', 'vehicle:write',
    'job:read', 'job:create', 'job:assign',
    'invoice:read',
  ],
  TECHNICIAN: [
    'customer:read',
    'vehicle:read',
    'job:read', 'job:updateStatus', 'job:editItems',
  ],
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function authorize(actor: Actor, permission: Permission): void {
  if (!can(actor.role, permission)) {
    throw new ForbiddenError();
  }
}
