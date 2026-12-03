import { route, requireActor } from '@/server/http';
import { getVehicleHistory } from '@/server/services/vehicleService';

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => getVehicleHistory(await requireActor(), (await params).id));
