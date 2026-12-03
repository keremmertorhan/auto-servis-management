import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '../db';
import type { Actor } from './permissions';

export const SESSION_COOKIE = 'as_session';
/** A session lasts one working shift. */
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Creates a session and returns the raw token that is sent to the browser. */
export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await prisma.session.create({
    data: { id: hashToken(token), userId, expiresAt },
  });
  return { token, expiresAt };
}

/**
 * Resolves a raw session token to the acting user. Expired sessions and
 * sessions of deactivated users are rejected. Sessions past half of their
 * lifetime are extended (sliding expiration).
 */
export async function validateSession(token: string | undefined): Promise<Actor | null> {
  if (!token) return null;
  const id = hashToken(token);
  const session = await prisma.session.findUnique({
    where: { id },
    include: { user: true },
  });
  if (!session) return null;

  const now = Date.now();
  if (session.expiresAt.getTime() <= now || !session.user.isActive) {
    await prisma.session.delete({ where: { id } }).catch(() => undefined);
    return null;
  }

  if (session.expiresAt.getTime() - now < SESSION_TTL_MS / 2) {
    await prisma.session.update({
      where: { id },
      data: { expiresAt: new Date(now + SESSION_TTL_MS) },
    });
  }

  const { user } = session;
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    locationId: user.locationId,
  };
}

export async function deleteSession(token: string | undefined): Promise<void> {
  if (!token) return;
  await prisma.session.deleteMany({ where: { id: hashToken(token) } });
}

/** Revokes every session of a user, e.g. when an employee leaves. */
export async function revokeAllSessions(userId: string): Promise<number> {
  const { count } = await prisma.session.deleteMany({ where: { userId } });
  return count;
}
