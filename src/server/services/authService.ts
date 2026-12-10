import { prisma } from '../db';
import { TooManyRequestsError, UnauthorizedError } from '../errors';
import { verifyAgainstDummy, verifyPassword } from '../auth/password';
import { createSession } from '../auth/session';
import { loginSchema, parse } from '../validation';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
const MAX_THROTTLE_ENTRIES = 1000;

// In-memory brute-force protection keyed by (username, client IP). Keying by
// both prevents an attacker on one IP from locking out a legitimate user (such
// as admin) on another IP. Multi-instance deployments would move this to Redis.
const failedAttempts = new Map<string, { count: number; firstAt: number }>();

function pruneExpired(now: number) {
  for (const [k, entry] of failedAttempts.entries()) {
    if (now - entry.firstAt > LOCKOUT_WINDOW_MS) {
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
  if (Date.now() - entry.firstAt > LOCKOUT_WINDOW_MS) {
    failedAttempts.delete(key);
    return;
  }
  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    throw new TooManyRequestsError('Too many failed login attempts from this address. Try again in 15 minutes.');
  }
}

function recordFailure(key: string) {
  const now = Date.now();
  if (failedAttempts.size >= MAX_THROTTLE_ENTRIES) pruneExpired(now);
  const entry = failedAttempts.get(key);
  if (!entry || now - entry.firstAt > LOCKOUT_WINDOW_MS) {
    failedAttempts.set(key, { count: 1, firstAt: now });
  } else {
    entry.count += 1;
  }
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
