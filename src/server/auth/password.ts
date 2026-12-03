import bcrypt from 'bcryptjs';

const COST = 12;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, COST);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

let dummyHash: Promise<string> | null = null;

/**
 * Used when the username does not exist, so that a failed login takes the
 * same time whether or not the account exists (prevents user enumeration).
 */
export async function verifyAgainstDummy(plain: string): Promise<false> {
  dummyHash ??= bcrypt.hash('not-a-real-password', COST);
  await bcrypt.compare(plain, await dummyHash);
  return false;
}
