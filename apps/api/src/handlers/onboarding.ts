import { scaleAmount } from '@familydream/finance';
import { ageBand, defaultFeatures } from '@familydream/game';
import { currencyInfo } from '@familydream/schemas';
import type { Tx } from '../db';
import { currencyOf, ensureWallets } from '../game/core';
import { env } from '../env';
import { checkLockout, clearPinLocks, endSessions, hashSecret, randomFamilyCode, recordFailure } from '../lib/auth';
import { HttpError, badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { toFamily, toMember } from '../lib/mappers';
import type { HandlerGroup } from '../types';
import { session } from './auth';
import { inTx } from './util';

/** a random family code: guessing one shows kids' names, so it must not follow from the family name */
export async function uniqueJoinCode(db: Tx): Promise<string> {
  for (;;) {
    const code = randomFamilyCode();
    if (!(await db.family.findUnique({ where: { joinCode: code } }))) return code;
  }
}

/** may a new family be created right now? `first` = only while this server has none */
export async function signupOpen(db: Tx): Promise<boolean> {
  if (env.signup === 'first') return (await db.family.count()) === 0;
  return env.signup === 'open';
}

async function assertEmailFree(db: Tx, email: string) {
  if (await db.user.findUnique({ where: { email } })) {
    throw conflict('An account with that email already exists. Try signing in instead.', 'EMAIL_TAKEN');
  }
}

/** sensible starting settings for a new child; parents can change them any time */
function starterSettings(band: ReturnType<typeof ageBand>, currency: string) {
  const cents = (usCents: number) => scaleAmount(usCents, currencyInfo(currency));
  const young = band === '6-9';
  return {
    visibleFeatures: JSON.stringify(defaultFeatures(band)),
    approvalRules: JSON.stringify({ spendOverCents: cents(young ? 500 : 1500), loans: true, investments: true, withdrawals: true }),
    allowanceCents: cents(young ? 500 : 1000),
    allowanceSavePercent: young ? 0.4 : 0.3,
    savingsApr: 0.05,
    loanLimitCents: cents(young ? 0 : 5000),
    loanApr: 0.1,
    autopay: true,
  };
}

export const onboardingHandlers = {
  async signup({ db, body, req }) {
    // light abuse guard: at most a handful of sign-ups per client address in a short window
    const key = `signup:${req.ip}`;
    if (checkLockout(key)) throw new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Too many sign-ups from here. Try again in a few minutes.');
    recordFailure(key);

    return inTx(db, async (tx) => {
      if (!(await signupOpen(tx))) throw forbidden('New families can\'t sign up on this server', 'SIGNUP_CLOSED');
      await assertEmailFree(tx, body.email);
      const family = await tx.family.create({
        data: { name: body.familyName, currency: body.currency, joinCode: await uniqueJoinCode(tx), gameClockMode: 'WEEKLY' },
      });
      const user = await tx.user.create({
        data: {
          familyId: family.id,
          role: 'PARENT',
          displayName: body.displayName,
          avatar: body.avatar,
          email: body.email,
          passwordHash: await hashSecret(body.password),
        },
        include: { family: true },
      });
      await ensureWallets(tx, user.id);
      await tx.auditLog.create({ data: { familyId: family.id, actorId: user.id, action: 'family.signup', payload: JSON.stringify({ familyName: body.familyName }) } });
      return session(tx, user);
    });
  },

  async addChild({ db, auth, body, now }) {
    const year = now.getFullYear();
    const age = year - body.birthYear;
    if (age < 4 || age > 18) throw badRequest('Kids need to be between 4 and 18 years old', 'VALIDATION');
    return inTx(db, async (tx) => {
      const user = await tx.user.create({
        data: {
          familyId: auth.familyId,
          role: 'CHILD',
          displayName: body.displayName,
          avatar: body.avatar,
          birthYear: body.birthYear,
          pinHash: await hashSecret(body.pin),
        },
      });
      await tx.childSettings.create({ data: { userId: user.id, ...starterSettings(ageBand('CHILD', body.birthYear, year), await currencyOf(tx, auth.familyId)) } });
      await ensureWallets(tx, user.id);
      await tx.auditLog.create({ data: { familyId: auth.familyId, actorId: auth.id, action: 'member.addChild', payload: JSON.stringify({ childId: user.id, displayName: body.displayName }) } });
      return toMember(await tx.user.findUniqueOrThrow({ where: { id: user.id }, include: { settings: true } }));
    });
  },

  async addParent({ db, auth, body }) {
    return inTx(db, async (tx) => {
      await assertEmailFree(tx, body.email);
      const user = await tx.user.create({
        data: {
          familyId: auth.familyId,
          role: 'PARENT',
          displayName: body.displayName,
          avatar: body.avatar,
          email: body.email,
          passwordHash: await hashSecret(body.password),
        },
        include: { settings: true },
      });
      await ensureWallets(tx, user.id);
      await tx.auditLog.create({ data: { familyId: auth.familyId, actorId: auth.id, action: 'member.addParent', payload: JSON.stringify({ userId: user.id }) } });
      return toMember(user);
    });
  },

  async setChildPin({ db, auth, params, body }) {
    const child = await db.user.findUnique({ where: { id: params.id ?? '' } });
    if (!child || child.familyId !== auth.familyId || child.role !== 'CHILD') throw notFound('Child not found');
    const pinHash = await hashSecret(body.pin);
    await inTx(db, async (tx) => {
      await tx.user.update({ where: { id: child.id }, data: { pinHash } });
      // someone who knew the old PIN must not stay signed in
      await endSessions(tx, child.id);
    });
    clearPinLocks(child.id);
    await db.auditLog.create({ data: { familyId: auth.familyId, actorId: auth.id, action: 'member.setPin', payload: JSON.stringify({ childId: child.id }) } });
    return { ok: true as const };
  },

  async unlockChild({ db, auth, params }) {
    const child = await db.user.findUnique({ where: { id: params.id ?? '' } });
    if (!child || child.familyId !== auth.familyId || child.role !== 'CHILD') throw notFound('Child not found');
    clearPinLocks(child.id);
    await db.auditLog.create({ data: { familyId: auth.familyId, actorId: auth.id, action: 'member.unlock', payload: JSON.stringify({ childId: child.id }) } });
    return { ok: true as const };
  },

  async rotateFamilyCode({ db, auth }) {
    return inTx(db, async (tx) => {
      const family = await tx.family.update({ where: { id: auth.familyId }, data: { joinCode: await uniqueJoinCode(tx) } });
      await tx.auditLog.create({ data: { familyId: auth.familyId, actorId: auth.id, action: 'family.newCode', payload: null } });
      return toFamily(family);
    });
  },

  async listDevices({ db, auth }) {
    const rows = await db.trustedDevice.findMany({ where: { familyId: auth.familyId }, orderBy: { lastSeenAt: 'desc' } });
    return rows.map((d) => ({ id: d.id, label: d.label, createdAt: d.createdAt.toISOString(), lastSeenAt: d.lastSeenAt.toISOString() }));
  },

  async removeDevice({ db, auth, params }) {
    return inTx(db, async (tx) => {
      const device = await tx.trustedDevice.findUnique({ where: { id: params.id ?? '' } });
      if (!device || device.familyId !== auth.familyId) throw notFound('Device not found');
      // sessions from before devices were recorded could be on this one, so they end too
      const here = { user: { familyId: auth.familyId, role: 'CHILD' as const }, OR: [{ deviceId: device.id }, { deviceId: null }] };
      const users = await tx.refreshToken.findMany({ where: here, distinct: ['userId'], select: { userId: true } });
      await tx.refreshToken.deleteMany({ where: here });
      // access tokens already handed out stop working; the kids' other devices renew theirs unnoticed
      await tx.user.updateMany({ where: { id: { in: users.map((u) => u.userId) } }, data: { tokenVersion: { increment: 1 } } });
      await tx.trustedDevice.delete({ where: { id: device.id } });
      return { ok: true as const };
    });
  },
} satisfies HandlerGroup<'signup' | 'addChild' | 'addParent' | 'setChildPin' | 'unlockChild' | 'rotateFamilyCode' | 'listDevices' | 'removeDevice'>;
