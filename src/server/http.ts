import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { AppError, ForbiddenError, UnauthorizedError, ValidationError } from './errors';
import { SESSION_COOKIE, validateSession } from './auth/session';
import type { Actor } from './auth/permissions';

type Handler<C> = (request: NextRequest, context: C) => Promise<unknown>;

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Wraps a route handler: CSRF origin check, JSON serialisation and mapping of
 * domain errors to HTTP status codes. Response time is exposed in the
 * Server-Timing header so it can be observed in browser dev tools.
 */
export function route<C>(handler: Handler<C>) {
  return async (request: NextRequest, context: C) => {
    const started = performance.now();
    try {
      if (MUTATING.has(request.method)) checkOrigin(request);
      const result = await handler(request, context);
      const response = result instanceof NextResponse ? result : NextResponse.json(result ?? { ok: true });
      response.headers.set('Server-Timing', `app;dur=${(performance.now() - started).toFixed(1)}`);
      response.headers.set('Cache-Control', 'no-store');
      return response;
    } catch (error) {
      return toErrorResponse(error);
    }
  };
}

/**
 * Rejects cross-site state-changing requests. Together with SameSite=Lax
 * cookies this protects against CSRF.
 */
function checkOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (!origin) return; // non-browser clients (tests, scripts) do not send Origin
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (new URL(origin).host !== host) throw new ForbiddenError('Cross-origin request rejected');
}

function toErrorResponse(error: unknown) {
  if (error instanceof AppError) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message, details: error.details } },
      { status: error.status },
    );
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      const target = (error.meta?.target as string[] | string | undefined) ?? 'field';
      return NextResponse.json(
        { error: { code: 'DUPLICATE', message: `A record with this ${String(target)} already exists` } },
        { status: 409 },
      );
    }
    if (error.code === 'P2025') {
      return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Record not found' } }, { status: 404 });
    }
  }
  console.error(error);
  return NextResponse.json({ error: { code: 'INTERNAL', message: 'Unexpected server error' } }, { status: 500 });
}

export async function currentActor(): Promise<Actor | null> {
  const store = await cookies();
  return validateSession(store.get(SESSION_COOKIE)?.value);
}

export async function requireActor(): Promise<Actor> {
  const actor = await currentActor();
  if (!actor) throw new UnauthorizedError();
  return actor;
}

export async function readJson(request: NextRequest): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ValidationError('Request body must be valid JSON');
  }
}

export function searchParams(request: NextRequest): Record<string, string> {
  return Object.fromEntries(request.nextUrl.searchParams.entries());
}

/**
 * Resolves the client IP address for per-IP login throttling. Behind a reverse
 * proxy, the first address in X-Forwarded-For is used; direct local requests
 * fall back to X-Real-IP or 'local'.
 */
export function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  return realIp || 'local';
}
