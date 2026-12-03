import { route, requireActor } from '@/server/http';
import { listParts, listTechnicians } from '@/server/services/referenceService';

export const GET = route(async () => {
  const actor = await requireActor();
  const [technicians, parts] = await Promise.all([listTechnicians(actor), listParts(actor)]);
  return { technicians, parts };
});
