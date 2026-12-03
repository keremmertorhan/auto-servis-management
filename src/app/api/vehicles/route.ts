import { route, requireActor, readJson, searchParams } from '@/server/http';
import { createVehicle, listVehicles } from '@/server/services/vehicleService';

export const GET = route(async request => listVehicles(await requireActor(), searchParams(request)));

export const POST = route(async request => createVehicle(await requireActor(), await readJson(request)));
