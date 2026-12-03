import { route, requireActor, readJson, searchParams } from '@/server/http';
import { createCustomer, listCustomers } from '@/server/services/customerService';

export const GET = route(async request => listCustomers(await requireActor(), searchParams(request)));

export const POST = route(async request => createCustomer(await requireActor(), await readJson(request)));
