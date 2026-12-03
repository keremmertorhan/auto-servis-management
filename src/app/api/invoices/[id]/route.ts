import { route, requireActor } from '@/server/http';
import { getInvoice } from '@/server/services/invoiceService';

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => getInvoice(await requireActor(), (await params).id));
