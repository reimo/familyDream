import { createHash, randomBytes, randomInt } from 'node:crypto';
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
  /** User.tokenVersion when the token was issued; a mismatch means the session was revoked */
  ver: number;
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
  return new SignJWT({ fid: u.familyId, role: u.role, ver: u.ver })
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
    if (typeof payload.sub !== 'string' || typeof payload.fid !== 'string' || (role !== 'PARENT' && role !== 'CHILD') || typeof payload.ver !== 'number') {
      throw new Error('bad claims');
    }
    return { id: payload.sub, familyId: payload.fid, role, ver: payload.ver };
  } catch {
    throw unauthorized('Session expired, please sign in again', 'TOKEN_INVALID');
  }
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** 32 random bytes, base64url — for single-use links (password reset) */
export const randomToken = () => randomBytes(32).toString('base64url');

/** opaque refresh token; only its sha256 is stored */
export async function issueRefreshToken(db: Tx, userId: string, deviceId: string | null = null): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.refreshToken.create({
    data: { userId, deviceId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + env.refreshTtlDays * 86_400_000) },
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
  // a tablet that stays signed in is in use too: it must not look old when trustDevice drops the oldest devices
  if (row.deviceId) await db.trustedDevice.updateMany({ where: { id: row.deviceId }, data: { lastSeenAt: new Date() } });
  return { userId: row.userId, refreshToken: await issueRefreshToken(db, row.userId, row.deviceId) };
}

export async function revokeRefreshToken(db: Tx, token: string, userId: string): Promise<void> {
  await db.refreshToken.updateMany({ where: { tokenHash: sha256(token), userId, revokedAt: null }, data: { revokedAt: new Date() } });
}

/** end every session of a user: access tokens stop working at once, refresh tokens can't be used again */
export async function endSessions(db: Tx, userId: string): Promise<void> {
  await db.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  await db.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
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
  pruneExpired(failures);
}

/** drop expired entries once the map gets big, so public endpoints can't grow it without bound */
function pruneExpired(map: Map<string, { until: number }>, max = 10_000): void {
  if (map.size <= max) return;
  const now = Date.now();
  for (const [k, v] of map) if (v.until <= now) map.delete(k);
}

/**
 * Fixed-window rate limit (in-memory, per process). Counts this hit and returns true if the key
 * is over `max` hits within `windowMs`. Use a shared store (e.g. Redis) when running several API instances.
 */
const windows = new Map<string, { count: number; until: number }>();
export function overRateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const w = windows.get(key);
  if (!w || w.until <= now) {
    windows.set(key, { count: 1, until: now + windowMs });
    pruneExpired(windows);
    return false;
  }
  w.count += 1;
  return w.count > max;
}
/** is the key already at its limit? (does not count as a hit) */
export function atRateLimit(key: string, max: number): boolean {
  const w = windows.get(key);
  return !!w && w.until > Date.now() && w.count >= max;
}
export function clearRateLimit(key: string): void {
  windows.delete(key);
}
export function clearFailures(key: string): void {
  failures.delete(key);
}

// ---------------- kid sign-in: family codes, PIN lockouts, trusted devices ----------------

/** no 0/O, 1/I/L: kids type these by hand */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const randomFamilyCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
export const normalizeCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** wrong family codes per client address: enough for a kid mistyping, far too few to search the code space */
export const CODE_TRIES = { max: 20, windowMs: 10 * 60_000 } as const;
export const codeTriesKey = (ip: string) => `code:${ip}`;

/**
 * Wrong PINs are counted per child *and* per device or address, so a stranger guessing elsewhere can't lock a
 * kid out of the family tablet. All guesses from devices the family hasn't used before also share one daily
 * budget per child, which keeps a 4-digit PIN safe from guessing spread over many addresses.
 */
export const UNKNOWN_DEVICE_PIN_TRIES = { max: 20, windowMs: 24 * 60 * 60_000 } as const;
export const pinLockKey = (userId: string, source: string) => `pin:${userId}:${source}`;
export const unknownPinKey = (userId: string) => `pinall:${userId}`;
export function clearPinLocks(userId: string): void {
  for (const k of failures.keys()) if (k.startsWith(`pin:${userId}:`)) failures.delete(k);
  windows.delete(unknownPinKey(userId));
}

const MAX_DEVICES = 50;
/** remember a device that signed in with the family code; the raw secret only lives on the device */
export async function trustDevice(db: Tx, familyId: string, userAgent: string | undefined): Promise<{ id: string; token: string }> {
  const token = randomToken();
  const { id } = await db.trustedDevice.create({ data: { familyId, tokenHash: sha256(token), label: deviceLabel(userAgent) } });
  const extra = await db.trustedDevice.findMany({ where: { familyId }, orderBy: { lastSeenAt: 'desc' }, skip: MAX_DEVICES, select: { id: true } });
  if (extra.length) await db.trustedDevice.deleteMany({ where: { id: { in: extra.map((d) => d.id) } } });
  return { id, token };
}
export const findDevice = (db: Tx, token: string) => db.trustedDevice.findUnique({ where: { tokenHash: sha256(token) } });

export function deviceLabel(ua = ''): string {
  const device = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows PC' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'Device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\/|FxiOS/.test(ua) ? 'Firefox' : /Chrome\/|CriOS/.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /okhttp|CFNetwork|Expo/i.test(ua) ? 'app' : '';
  return browser ? `${device} · ${browser}` : device;
}
