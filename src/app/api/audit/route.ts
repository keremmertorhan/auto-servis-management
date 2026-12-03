import { route, requireActor, searchParams } from '@/server/http';
import { listAuditLogs } from '@/server/services/auditService';

export const GET = route(async request => {
  const limit = Number(searchParams(request).limit ?? 100);
  return listAuditLogs(await requireActor(), Number.isFinite(limit) ? limit : 100);
});
