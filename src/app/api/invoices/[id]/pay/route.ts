import { route, requireActor } from '@/server/http';
import { markInvoicePaid } from '@/server/services/invoiceService';

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (_req, { params }) => markInvoicePaid(await requireActor(), (await params).id));
