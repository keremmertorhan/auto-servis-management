import { route, requireActor, searchParams } from '@/server/http';
import { removeLineItem } from '@/server/services/jobService';

type Ctx = { params: Promise<{ id: string; itemId: string }> };

// The expected job version is passed as ?version=N because DELETE has no body.
export const DELETE = route<Ctx>(async (request, { params }) => {
  const { id, itemId } = await params;
  return removeLineItem(await requireActor(), id, itemId, searchParams(request));
});
