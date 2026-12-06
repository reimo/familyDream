import type { AuthResponse } from '@familydream/schemas';
import type { Tx } from '../db';
import type * as P from '../generated/prisma/client';
import {
  checkLockout,
  clearFailures,
  issueRefreshToken,
  recordFailure,
  revokeRefreshToken,
  rotateRefreshToken,
  signAccessToken,
  verifySecret,
} from '../lib/auth';
import { HttpError, notFound, unauthorized } from '../lib/errors';
import { toFamily, toSettings, toUser } from '../lib/mappers';
import type { HandlerGroup } from '../types';

export async function session(db: Tx, user: P.User & { family: P.Family }, refreshToken?: string): Promise<AuthResponse> {
  const accessToken = await signAccessToken({ id: user.id, familyId: user.familyId, role: user.role as 'PARENT' | 'CHILD', ver: user.tokenVersion });
  return {
    accessToken,
    refreshToken: refreshToken ?? (await issueRefreshToken(db, user.id)),
    user: toUser(user),
    family: toFamily(user.family),
  };
}

const tooMany = () => new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Too many tries. Wait a few minutes and try again.');

export const authHandlers = {
  async login({ db, body }) {
    const email = body.email.trim().toLowerCase();
    const key = `pw:${email}`;
    if (checkLockout(key)) throw tooMany();
    const user = await db.user.findUnique({ where: { email }, include: { family: true } });
    if (!user || user.role !== 'PARENT' || !(await verifySecret(user.passwordHash, body.password))) {
      recordFailure(key);
      throw unauthorized('Wrong email or password', 'INVALID_CREDENTIALS');
    }
    clearFailures(key);
    return session(db, user);
  },

  async familyProfiles({ db, params }) {
    const family = await db.family.findUnique({
      where: { joinCode: (params.code ?? '').trim().toUpperCase() },
      include: { users: { where: { role: 'CHILD', pinHash: { not: null } }, orderBy: { createdAt: 'asc' } } },
    });
    if (!family) throw notFound('No family with that code', 'FAMILY_NOT_FOUND');
    return {
      familyName: family.name,
      profiles: family.users.map((u) => ({ id: u.id, displayName: u.displayName, avatar: u.avatar })),
    };
  },

  async pinLogin({ db, body }) {
    const key = `pin:${body.userId}`;
    if (checkLockout(key)) throw tooMany();
    const user = await db.user.findUnique({ where: { id: body.userId }, include: { family: true } });
    const codeOk = !!user && user.family.joinCode === body.familyCode.trim().toUpperCase();
    if (!user || !codeOk || !(await verifySecret(user.pinHash, body.pin))) {
      recordFailure(key);
      throw unauthorized('That PIN is not right', 'INVALID_PIN');
    }
    clearFailures(key);
    return session(db, user);
  },

  async refresh({ db, body }) {
    const { userId, refreshToken } = await rotateRefreshToken(db, body.refreshToken);
    const user = await db.user.findUnique({ where: { id: userId }, include: { family: true } });
    if (!user) throw unauthorized();
    return session(db, user, refreshToken);
  },

  async logout({ db, body, auth }) {
    await revokeRefreshToken(db, body.refreshToken, auth.id);
    return { ok: true as const };
  },

  async me({ db, auth }) {
    const user = await db.user.findUnique({ where: { id: auth.id }, include: { family: true, settings: true } });
    if (!user) throw unauthorized();
    return { user: toUser(user), family: toFamily(user.family), settings: user.settings ? toSettings(user.settings) : null };
  },
} satisfies HandlerGroup<'login' | 'familyProfiles' | 'pinLogin' | 'refresh' | 'logout' | 'me'>;
