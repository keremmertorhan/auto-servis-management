import { route, requireActor, readJson } from '@/server/http';
import { addLineItem } from '@/server/services/jobService';

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (request, { params }) =>
  addLineItem(await requireActor(), (await params).id, await readJson(request)));
