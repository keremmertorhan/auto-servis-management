import { route, requireActor, readJson } from '@/server/http';
import { changeStatus } from '@/server/services/jobService';

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (request, { params }) =>
  changeStatus(await requireActor(), (await params).id, await readJson(request)));
