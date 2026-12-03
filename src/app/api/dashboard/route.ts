import { route, requireActor } from '@/server/http';
import { getDashboard } from '@/server/services/dashboardService';

export const GET = route(async () => getDashboard(await requireActor()));
