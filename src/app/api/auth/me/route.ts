import { route, requireActor } from '@/server/http';
import { ROLE_PERMISSIONS } from '@/server/auth/permissions';

export const GET = route(async () => {
  const actor = await requireActor();
  return { user: actor, permissions: ROLE_PERMISSIONS[actor.role] };
});
