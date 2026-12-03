import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '../db';
import { authorize, type Actor } from '../auth/permissions';

type Db = PrismaClient | Prisma.TransactionClient;

/** Records a security-relevant action. Called inside the same transaction
 *  as the change itself, so the log cannot diverge from the data. */
export function audit(
  db: Db,
  actor: Actor,
  action: string,
  entityType: string,
  entityId: string,
  details?: Prisma.InputJsonValue,
) {
  return db.auditLog.create({
    data: { userId: actor.id, action, entityType, entityId, details },
  });
}

export async function listAuditLogs(actor: Actor, limit = 100) {
  authorize(actor, 'audit:read');
  return prisma.auditLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: Math.min(limit, 500),
    include: { user: { select: { fullName: true, role: true } } },
  });
}
