import { route, requireActor, readJson, searchParams } from '@/server/http';
import { createJob, listJobs } from '@/server/services/jobService';

export const GET = route(async request => listJobs(await requireActor(), searchParams(request)));

export const POST = route(async request => createJob(await requireActor(), await readJson(request)));
