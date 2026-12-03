import { prisma } from '../db';
import { TooManyRequestsError, UnauthorizedError } from '../errors';
import { verifyAgainstDummy, verifyPassword } from '../auth/password';
import { createSession } from '../auth/session';
import { loginSchema, parse } from '../validation';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

// In-memory brute-force protection. Sufficient for a single application
// instance; a multi-instance deployment would move this to Redis.
const failedAttempts = new Map<string, { count: number; firstAt: number }>();

function checkThrottle(key: string) {
  const entry = failedAttempts.get(key);
  if (!entry) return;
  if (Date.now() - entry.firstAt > LOCKOUT_WINDOW_MS) {
    failedAttempts.delete(key);
    return;
  }
  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    throw new TooManyRequestsError('Too many failed login attempts. Try again in 15 minutes.');
  }
}

function recordFailure(key: string) {
  const entry = failedAttempts.get(key);
  if (!entry || Date.now() - entry.firstAt > LOCKOUT_WINDOW_MS) {
    failedAttempts.set(key, { count: 1, firstAt: Date.now() });
  } else {
    entry.count += 1;
  }
}

export function resetLoginThrottle() {
  failedAttempts.clear();
}

export async function login(input: unknown) {
  const { username, password } = parse(loginSchema, input);
  const key = username.toLowerCase();
  checkThrottle(key);

  const user = await prisma.user.findUnique({ where: { username: key } });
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
