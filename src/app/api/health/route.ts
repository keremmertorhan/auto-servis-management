import { route } from '@/server/http';
import { prisma } from '@/server/db';

/** Liveness and database connectivity check. */
export const GET = route(async () => {
  await prisma.$queryRaw`SELECT 1`;
  return { status: 'ok', time: new Date().toISOString() };
});
