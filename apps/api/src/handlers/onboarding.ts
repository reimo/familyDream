import { ageBand, defaultFeatures } from '@familydream/game';
import type { Tx } from '../db';
import { ensureWallets } from '../game/core';
import { checkLockout, hashSecret, recordFailure } from '../lib/auth';
import { HttpError, badRequest, conflict, notFound } from '../lib/errors';
import { toMember } from '../lib/mappers';
import type { HandlerGroup } from '../types';
import { session } from './auth';
import { inTx } from './util';

/** Readable family code from the family name, e.g. "The Rivera Family" → RIVERA, then RIVERA2, RIVERA3… */
export async function uniqueJoinCode(db: Tx, familyName: string): Promise<string> {
  const words = familyName
    .toUpperCase()
    .normalize('NFD')
    .replace(/[^A-Z ]/g, '')
    .split(/\s+/)
    .filter((w) => w && !['THE', 'FAMILY', 'AND', 'OF'].includes(w));
  let base = (words[0] ?? '').slice(0, 8);
  if (base.length < 4) base = (base + 'FAMILY').slice(0, 6);
  for (let i = 1; i < 1000; i++) {
    const code = i === 1 ? base : `${base}${i}`;
    if (!(await db.family.findUnique({ where: { joinCode: code } }))) return code;
  }
  throw new Error('Could not allocate a family code');
}

async function assertEmailFree(db: Tx, email: string) {
  if (await db.user.findUnique({ where: { email } })) {
    throw conflict('An account with that email already exists. Try signing in instead.', 'EMAIL_TAKEN');
  }
}

/** sensible starting settings for a new child; parents can change them any time */
function starterSettings(band: ReturnType<typeof ageBand>) {
  const young = band === '6-9';
  return {
    visibleFeatures: JSON.stringify(defaultFeatures(band)),
    approvalRules: JSON.stringify({ spendOverCents: young ? 500 : 1500, loans: true, investments: true, withdrawals: true }),
    allowanceCents: young ? 500 : 1000,
    allowanceSavePercent: young ? 0.4 : 0.3,
    savingsApr: 0.05,
    loanLimitCents: young ? 0 : 5000,
    loanApr: 0.1,
  };
}

export const onboardingHandlers = {
  async signup({ db, body, req }) {
    // light abuse guard: at most a handful of sign-ups per client address in a short window
    const key = `signup:${req.ip}`;
    if (checkLockout(key)) throw new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Too many sign-ups from here. Try again in a few minutes.');
    recordFailure(key);

    return inTx(db, async (tx) => {
      await assertEmailFree(tx, body.email);
      const family = await tx.family.create({
        data: { name: body.familyName, currency: body.currency, joinCode: await uniqueJoinCode(tx, body.familyName), gameClockMode: 'DAILY' },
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
      await tx.childSettings.create({ data: { userId: user.id, ...starterSettings(ageBand('CHILD', body.birthYear, year)) } });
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
    await db.user.update({ where: { id: child.id }, data: { pinHash: await hashSecret(body.pin) } });
    await db.auditLog.create({ data: { familyId: auth.familyId, actorId: auth.id, action: 'member.setPin', payload: JSON.stringify({ childId: child.id }) } });
    return { ok: true as const };
  },
} satisfies HandlerGroup<'signup' | 'addChild' | 'addParent' | 'setChildPin'>;
