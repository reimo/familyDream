import type { AuthResponse, KidProfiles } from '@familydream/schemas';
import type { Tx } from '../db';
import type * as P from '../generated/prisma/client';
import {
  atRateLimit,
  checkLockout,
  clearFailures,
  CODE_TRIES,
  codeTriesKey,
  findDevice,
  issueRefreshToken,
  normalizeCode,
  overRateLimit,
  pinLockKey,
  recordFailure,
  revokeRefreshToken,
  rotateRefreshToken,
  signAccessToken,
  trustDevice,
  UNKNOWN_DEVICE_PIN_TRIES,
  unknownPinKey,
  verifySecret,
} from '../lib/auth';
import { HttpError, notFound, unauthorized } from '../lib/errors';
import { toFamily, toSettings, toUser } from '../lib/mappers';
import { notifyParents } from '../lib/notify';
import type { HandlerGroup } from '../types';

export async function session(db: Tx, user: P.User & { family: P.Family }, opts: { refreshToken?: string; deviceId?: string } = {}): Promise<AuthResponse> {
  const accessToken = await signAccessToken({ id: user.id, familyId: user.familyId, role: user.role as 'PARENT' | 'CHILD', ver: user.tokenVersion });
  return {
    accessToken,
    refreshToken: opts.refreshToken ?? (await issueRefreshToken(db, user.id, opts.deviceId)),
    user: toUser(user),
    family: toFamily(user.family),
  };
}

async function kidProfiles(db: Tx, familyId: string): Promise<KidProfiles> {
  const family = await db.family.findUniqueOrThrow({
    where: { id: familyId },
    include: { users: { where: { role: 'CHILD', pinHash: { not: null } }, orderBy: { createdAt: 'asc' } } },
  });
  return { familyName: family.name, profiles: family.users.map((u) => ({ id: u.id, displayName: u.displayName, avatar: u.avatar })) };
}

/** password guesses for one email from anywhere; per-address lockouts come first, this only stops spread-out guessing */
const PASSWORD_TRIES = { max: 100, windowMs: 60 * 60_000 } as const;

const tooMany = () => new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Too many tries. Wait a few minutes and try again.');

export const authHandlers = {
  async login({ db, body, req }) {
    const email = body.email.trim().toLowerCase();
    // per address, so a stranger who knows the email can't lock the parent out
    const key = `pw:${email}:${req.ip}`;
    if (checkLockout(key) || atRateLimit(`pwall:${email}`, PASSWORD_TRIES.max)) throw tooMany();
    const user = await db.user.findUnique({ where: { email }, include: { family: true } });
    if (!user || user.role !== 'PARENT' || !(await verifySecret(user.passwordHash, body.password))) {
      recordFailure(key);
      overRateLimit(`pwall:${email}`, PASSWORD_TRIES.max, PASSWORD_TRIES.windowMs);
      throw unauthorized('Wrong email or password', 'INVALID_CREDENTIALS');
    }
    clearFailures(key);
    return session(db, user);
  },

  async familyProfiles({ db, params, req }) {
    if (atRateLimit(codeTriesKey(req.ip), CODE_TRIES.max)) throw tooMany();
    const family = await db.family.findUnique({ where: { joinCode: normalizeCode(params.code ?? '') }, select: { id: true } });
    if (!family) {
      overRateLimit(codeTriesKey(req.ip), CODE_TRIES.max, CODE_TRIES.windowMs);
      throw notFound('No family with that code', 'FAMILY_NOT_FOUND');
    }
    return kidProfiles(db, family.id);
  },

  async deviceProfiles({ db, body }) {
    const device = await findDevice(db, body.deviceToken);
    if (!device) throw unauthorized('This device needs the family code again', 'DEVICE_UNKNOWN');
    return kidProfiles(db, device.familyId);
  },

  async pinLogin({ db, body, req, now }) {
    const device = body.deviceToken ? await findDevice(db, body.deviceToken) : null;
    if (!device && !body.familyCode) throw unauthorized('This device needs the family code again', 'DEVICE_UNKNOWN');
    if (!device && atRateLimit(codeTriesKey(req.ip), CODE_TRIES.max)) throw tooMany();

    const user = await db.user.findUnique({ where: { id: body.userId }, include: { family: true } });
    const familyOk = !!user && user.role === 'CHILD' && (device ? user.familyId === device.familyId : user.family.joinCode === normalizeCode(body.familyCode ?? ''));
    if (!user || !familyOk) {
      // not a guess at this kid's PIN, so it must not count against the kid
      overRateLimit(codeTriesKey(req.ip), CODE_TRIES.max, CODE_TRIES.windowMs);
      throw unauthorized('That PIN is not right', 'INVALID_PIN');
    }

    const key = pinLockKey(user.id, device ? `device:${device.id}` : `ip:${req.ip}`);
    const { max, windowMs } = UNKNOWN_DEVICE_PIN_TRIES;
    if (checkLockout(key)) throw tooMany();
    if (!device && atRateLimit(unknownPinKey(user.id), max)) {
      throw new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Too many wrong PINs. Ask a parent to unlock you in the Family tab.');
    }
    if (!(await verifySecret(user.pinHash, body.pin))) {
      recordFailure(key);
      if (!device) {
        overRateLimit(unknownPinKey(user.id), max, windowMs);
        if (atRateLimit(unknownPinKey(user.id), max)) {
          await notifyParents(db, user.familyId, {
            kind: 'SYSTEM',
            title: `Someone is guessing ${user.displayName}'s PIN`,
            body: `There were ${max} wrong tries from devices your family hasn't used before. Those are now blocked for a day. If it was ${user.displayName}, unlock sign-in on their page.`,
            link: `/family/child/${user.id}`,
          });
        }
      }
      throw unauthorized('That PIN is not right', 'INVALID_PIN');
    }
    clearFailures(key);
    if (device) {
      await db.trustedDevice.update({ where: { id: device.id }, data: { lastSeenAt: now } });
      return session(db, user, { deviceId: device.id });
    }
    const fresh = await trustDevice(db, user.familyId, req.headers['user-agent']);
    return { ...(await session(db, user, { deviceId: fresh.id })), deviceToken: fresh.token };
  },

  async refresh({ db, body }) {
    const { userId, refreshToken } = await rotateRefreshToken(db, body.refreshToken);
    const user = await db.user.findUnique({ where: { id: userId }, include: { family: true } });
    if (!user) throw unauthorized();
    return session(db, user, { refreshToken });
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
} satisfies HandlerGroup<'login' | 'familyProfiles' | 'deviceProfiles' | 'pinLogin' | 'refresh' | 'logout' | 'me'>;
