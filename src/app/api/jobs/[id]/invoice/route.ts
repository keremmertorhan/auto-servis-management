import { route, requireActor, readJson } from '@/server/http';
import { issueInvoice } from '@/server/services/invoiceService';

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (request, { params }) =>
  issueInvoice(await requireActor(), (await params).id, await readJson(request)));
