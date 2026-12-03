import { route, requireActor, readJson } from '@/server/http';
import { assignTechnician } from '@/server/services/jobService';

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (request, { params }) =>
  assignTechnician(await requireActor(), (await params).id, await readJson(request)));
