import { route, requireActor } from '@/server/http';
import { getJob } from '@/server/services/jobService';

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => getJob(await requireActor(), (await params).id));
