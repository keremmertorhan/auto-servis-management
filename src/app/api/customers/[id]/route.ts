import { route, requireActor, readJson } from '@/server/http';
import { getCustomer, updateCustomer } from '@/server/services/customerService';

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => getCustomer(await requireActor(), (await params).id));

export const PATCH = route<Ctx>(async (request, { params }) =>
  updateCustomer(await requireActor(), (await params).id, await readJson(request)));
