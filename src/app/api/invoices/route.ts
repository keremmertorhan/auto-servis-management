import { route, requireActor, searchParams } from '@/server/http';
import { listInvoices } from '@/server/services/invoiceService';

export const GET = route(async request => listInvoices(await requireActor(), searchParams(request)));
