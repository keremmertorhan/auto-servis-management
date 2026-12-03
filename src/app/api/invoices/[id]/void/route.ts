import { route, requireActor, readJson } from '@/server/http';
import { voidInvoice } from '@/server/services/invoiceService';

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (request, { params }) =>
  voidInvoice(await requireActor(), (await params).id, await readJson(request)));
