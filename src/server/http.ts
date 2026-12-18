import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { AppError, ForbiddenError, TooManyRequestsError, UnauthorizedError, ValidationError } from './errors';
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
 * Proxy headers (X-Forwarded-For, X-Real-IP, X-Forwarded-Host) are only
 * trusted when the deployment explicitly opts in via TRUST_PROXY=1|true.
 */
export function isTrustedProxy(): boolean {
  const raw = process.env.TRUST_PROXY?.trim().toLowerCase();
  return raw === '1' || raw === 'true';
}

/**
 * Rejects cross-site state-changing requests. Together with SameSite=Lax
 * cookies this protects against CSRF.
 */
function checkOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (!origin) return; // non-browser clients (tests, scripts) do not send Origin
  const host = isTrustedProxy()
    ? (request.headers.get('x-forwarded-host') ?? request.headers.get('host'))
    : request.headers.get('host');
  if (new URL(origin).host !== host) throw new ForbiddenError('Cross-origin request rejected');
}

function toErrorResponse(error: unknown) {
  if (error instanceof AppError) {
    const headers: HeadersInit = {};
    if (error instanceof TooManyRequestsError && error.retryAfterSeconds !== undefined) {
      headers['Retry-After'] = String(error.retryAfterSeconds);
    }
    return NextResponse.json(
      { error: { code: error.code, message: error.message, details: error.details } },
      { status: error.status, headers },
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
 * Resolves the client IP address for per-IP login throttling. Forwarded
 * headers are ignored unless TRUST_PROXY is explicitly enabled, preventing
 * clients from spoofing X-Forwarded-For to bypass throttling. Behind a single
 * trusted reverse proxy, X-Real-IP or the rightmost X-Forwarded-For entry
 * (appended by the proxy) is used.
 */
export function clientIp(request: NextRequest): string {
  if (!isTrustedProxy()) return 'local';
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const parts = forwarded.split(',').map(part => part.trim()).filter(Boolean);
    const rightmost = parts[parts.length - 1];
    if (rightmost) return rightmost;
  }
  return 'local';
}
