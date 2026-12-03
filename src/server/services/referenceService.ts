import { prisma } from '../db';
import { authorize, type Actor } from '../auth/permissions';

/** Active technicians at the actor's location (used for job assignment). */
export async function listTechnicians(actor: Actor) {
  authorize(actor, 'job:read');
  return prisma.user.findMany({
    where: { role: 'TECHNICIAN', isActive: true, locationId: actor.locationId },
    select: { id: true, fullName: true },
    orderBy: { fullName: 'asc' },
  });
}

export async function listParts(actor: Actor) {
  authorize(actor, 'job:read');
  return prisma.part.findMany({ orderBy: [{ sku: 'asc' }] });
}
