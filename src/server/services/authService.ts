import { prisma } from '../db';
import { TooManyRequestsError, UnauthorizedError } from '../errors';
import { verifyAgainstDummy, verifyPassword } from '../auth/password';
import { createSession } from '../auth/session';
import { loginSchema, parse } from '../validation';

const FREE_ATTEMPTS = 5;
const BASE_BACKOFF_MS = 15 * 1000;
const MAX_BACKOFF_MS = 15 * 60 * 1000;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const MAX_THROTTLE_ENTRIES = 1000;

type ThrottleEntry = {
  count: number;
  lastFailedAt: number;
  blockedUntil: number;
};

// In-memory brute-force protection keyed by (username, client IP) with
// progressive exponential backoff (15s, 30s, 60s, ..., capped at 15 min).
// Behind a trusted reverse proxy (TRUST_PROXY=1), clients are isolated by IP.
// Without a proxy, clients share the 'local' bucket, so progressive backoff
// avoids an immediate 15-minute lockout after 5 wrong attempts while still
// stalling sustained guessing. Multi-instance deployments would move this to Redis.
const failedAttempts = new Map<string, ThrottleEntry>();

function backoffDelayMs(failureCount: number): number {
  if (failureCount < FREE_ATTEMPTS) return 0;
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (failureCount - FREE_ATTEMPTS));
}

function pruneExpired(now: number) {
  for (const [k, entry] of failedAttempts.entries()) {
    if (now - entry.lastFailedAt > FAILURE_WINDOW_MS && now >= entry.blockedUntil) {
      failedAttempts.delete(k);
    }
  }
}

function throttleKey(username: string, ip: string): string {
  return `${username.toLowerCase()}::${ip.trim() || 'local'}`;
}

function checkThrottle(key: string) {
  const entry = failedAttempts.get(key);
  if (!entry) return;
  const now = Date.now();
  if (now - entry.lastFailedAt > FAILURE_WINDOW_MS && now >= entry.blockedUntil) {
    failedAttempts.delete(key);
    return;
  }
  if (now < entry.blockedUntil) {
    const retryAfter = Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000));
    throw new TooManyRequestsError(
      `Too many failed login attempts. Try again in ${retryAfter} seconds.`,
      retryAfter,
    );
  }
}

function recordFailure(key: string) {
  const now = Date.now();
  if (failedAttempts.size >= MAX_THROTTLE_ENTRIES) pruneExpired(now);
  const existing = failedAttempts.get(key);
  const count = !existing || now - existing.lastFailedAt > FAILURE_WINDOW_MS ? 1 : existing.count + 1;
  const delay = backoffDelayMs(count);
  failedAttempts.set(key, {
    count,
    lastFailedAt: now,
    blockedUntil: delay > 0 ? now + delay : 0,
  });
}

export function resetLoginThrottle() {
  failedAttempts.clear();
}

export async function login(input: unknown, ip = 'local') {
  const { username, password } = parse(loginSchema, input);
  const normalizedUsername = username.toLowerCase();
  const key = throttleKey(normalizedUsername, ip);
  checkThrottle(key);

  const user = await prisma.user.findUnique({ where: { username: normalizedUsername } });
  const valid = user && user.isActive
    ? await verifyPassword(password, user.passwordHash)
    : await verifyAgainstDummy(password);

  if (!user || !valid) {
    recordFailure(key);
    // Same message in both cases: do not reveal whether the username exists.
    throw new UnauthorizedError('Invalid username or password');
  }

  failedAttempts.delete(key);
  const session = await createSession(user.id);
  return {
    session,
    user: { id: user.id, username: user.username, fullName: user.fullName, role: user.role },
  };
}
