import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { SignJWT, jwtVerify } from 'jose';
import type { Role } from '@familydream/schemas';
import { env } from '../env';
import type { Tx } from '../db';
import { unauthorized } from './errors';

export interface AuthUser {
  id: string;
  familyId: string;
  role: Role;
}

const secret = new TextEncoder().encode(env.jwtSecret);

export const hashSecret = (plain: string) => hash(plain);
export async function verifySecret(hashed: string | null | undefined, plain: string): Promise<boolean> {
  if (!hashed) return false;
  try {
    return await verify(hashed, plain);
  } catch {
    return false;
  }
}

export async function signAccessToken(u: AuthUser): Promise<string> {
  return new SignJWT({ fid: u.familyId, role: u.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(u.id)
    .setIssuedAt()
    .setExpirationTime(`${env.accessTtlSeconds}s`)
    .sign(secret);
}

export async function verifyAccessToken(token: string): Promise<AuthUser> {
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
    const role = payload.role;
    if (typeof payload.sub !== 'string' || typeof payload.fid !== 'string' || (role !== 'PARENT' && role !== 'CHILD')) {
      throw new Error('bad claims');
    }
    return { id: payload.sub, familyId: payload.fid, role };
  } catch {
    throw unauthorized('Session expired, please sign in again', 'TOKEN_INVALID');
  }
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** opaque refresh token; only its sha256 is stored */
export async function issueRefreshToken(db: Tx, userId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.refreshToken.create({
    data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + env.refreshTtlDays * 86_400_000) },
  });
  return token;
}

/** rotate: the presented token is revoked and a new one issued. Reuse of a revoked token revokes the whole family of tokens for that user. */
export async function rotateRefreshToken(db: Tx, token: string): Promise<{ userId: string; refreshToken: string }> {
  const row = await db.refreshToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row) throw unauthorized('Invalid refresh token', 'REFRESH_INVALID');
  if (row.revokedAt) {
    await db.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    throw unauthorized('Refresh token already used', 'REFRESH_REUSED');
  }
  if (row.expiresAt.getTime() < Date.now()) throw unauthorized('Refresh token expired', 'REFRESH_EXPIRED');
  const { count } = await db.refreshToken.updateMany({ where: { id: row.id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (count !== 1) throw unauthorized('Refresh token already used', 'REFRESH_REUSED');
  return { userId: row.userId, refreshToken: await issueRefreshToken(db, row.userId) };
}

export async function revokeRefreshToken(db: Tx, token: string, userId: string): Promise<void> {
  await db.refreshToken.updateMany({ where: { tokenHash: sha256(token), userId, revokedAt: null }, data: { revokedAt: new Date() } });
}

/** naive in-memory brute-force guard for PIN / password logins */
const failures = new Map<string, { count: number; until: number }>();
const MAX_FAILS = 5;
const LOCK_MS = 5 * 60_000;
export function checkLockout(key: string): boolean {
  const f = failures.get(key);
  return !!f && f.count >= MAX_FAILS && f.until > Date.now();
}
export function recordFailure(key: string): void {
  const f = failures.get(key);
  const count = f && f.until > Date.now() ? f.count + 1 : 1;
  failures.set(key, { count, until: Date.now() + LOCK_MS });
}
export function clearFailures(key: string): void {
  failures.delete(key);
}
