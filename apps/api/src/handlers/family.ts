import { ChildSettings } from '@familydream/schemas';
import { checkBalances, toBalanceCheck } from '../game/balanceCheck';
import { lastPayDay, nextMonthAt, weeklyStart } from '../game/calendar';
import { advanceMonths, catchUp, markSeen } from '../game/tick';
import { badRequest, notFound } from '../lib/errors';
import { withLock } from '../lib/lock';
import { toFamily, toMember, toSettings } from '../lib/mappers';
import type { HandlerGroup } from '../types';
import { inTx } from './util';

export const familyHandlers = {
  async family({ db, auth }) {
    const family = await db.family.findUniqueOrThrow({
      where: { id: auth.familyId },
      include: { users: { include: { settings: true }, orderBy: [{ role: 'desc' }, { createdAt: 'asc' }] } },
    });
    const members = family.users.map((u) => {
      const m = toMember(u);
      // children see their siblings' profiles but not their parental settings
      return auth.role === 'CHILD' && u.id !== auth.id ? { ...m, settings: null } : m;
    });
    return { family: toFamily(family), members };
  },

  async updateChildSettings({ db, auth, params, body }) {
    const child = await db.user.findUnique({ where: { id: params.id ?? '' }, include: { settings: true } });
    if (!child || child.familyId !== auth.familyId || child.role !== 'CHILD') throw notFound('Child not found');
    const current = child.settings ? toSettings(child.settings) : null;
    const merged = ChildSettings.safeParse({
      userId: child.id,
      visibleFeatures: ['save', 'chores', 'learn', 'give', 'budget'],
      approvalRules: { spendOverCents: null, loans: true, investments: true, withdrawals: false },
      allowanceCents: 0,
      allowanceSavePercent: 0,
      savingsApr: 0.05,
      savingsCapCents: null,
      loanLimitCents: 0,
      loanApr: 0.1,
      autopay: true,
      matchPercent: 0,
      matchCapCents: 0,
      cashOut: true,
      ...current,
      ...Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)),
      ...(body.approvalRules && current ? { approvalRules: { ...current.approvalRules, ...body.approvalRules } } : {}),
    });
    if (!merged.success) throw badRequest(merged.error.issues.map((i) => i.message).join('; '), 'VALIDATION');
    const s = merged.data;
    const data = {
      visibleFeatures: JSON.stringify([...new Set(s.visibleFeatures)]),
      approvalRules: JSON.stringify(s.approvalRules),
      allowanceCents: s.allowanceCents,
      allowanceSavePercent: s.allowanceSavePercent,
      savingsApr: s.savingsApr,
      savingsCapCents: s.savingsCapCents,
      loanLimitCents: s.loanLimitCents,
      loanApr: s.loanApr,
      autopay: s.autopay,
      matchPercent: s.matchPercent,
      matchCapCents: s.matchCapCents,
      cashOut: s.cashOut,
    };
    const row = await db.childSettings.upsert({ where: { userId: child.id }, update: data, create: { userId: child.id, ...data } });
    await db.auditLog.create({ data: { familyId: auth.familyId, actorId: auth.id, action: 'settings.update', payload: JSON.stringify({ childId: child.id, ...body }) } });
    return toSettings(row);
  },

  async setClock({ db, auth, body, now }) {
    return withLock(auth.familyId, async () => {
      // settle any time that elapsed under the old mode, then start the new clock
      const before = await markSeen(db, await catchUp(db, auth.familyId, now));
      if (body.mode === before.gameClockMode) return toFamily(before);
      const lastPaidAt = lastPayDay(before, now);
      const lastTickAt = body.mode === 'WEEKLY' ? weeklyStart(lastPaidAt, now, before.allowanceDay, before.timeZone ?? 'UTC') : now;
      const family = await db.family.update({ where: { id: auth.familyId }, data: { gameClockMode: body.mode, lastTickAt, lastPaidAt } });
      await db.auditLog.create({ data: { familyId: auth.familyId, actorId: auth.id, action: 'clock.set', payload: JSON.stringify(body) } });
      return toFamily(family);
    });
  },

  async setAllowanceDay({ db, auth, body, now }) {
    return withLock(auth.familyId, async () => {
      const before = await markSeen(db, await catchUp(db, auth.familyId, now));
      const lastPaidAt = lastPayDay(before, now);
      const lastTickAt = before.gameClockMode === 'WEEKLY' ? weeklyStart(lastPaidAt, now, body.day, body.timeZone, nextMonthAt(before)) : before.lastTickAt;
      const family = await db.family.update({ where: { id: auth.familyId }, data: { allowanceDay: body.day, timeZone: body.timeZone, lastTickAt, lastPaidAt } });
      await db.auditLog.create({ data: { familyId: auth.familyId, actorId: auth.id, action: 'clock.allowanceDay', payload: JSON.stringify(body) } });
      return toFamily(family);
    });
  },

  async balanceCheck({ db, auth }) {
    return toBalanceCheck(await db.family.findUniqueOrThrow({ where: { id: auth.familyId } }));
  },

  async runBalanceCheck({ db, auth, now }) {
    return withLock(auth.familyId, () => inTx(db, (tx) => checkBalances(tx, auth.familyId, now)));
  },

  async advanceMonth({ db, auth, body, now }) {
    return withLock(auth.familyId, async () => {
      await catchUp(db, auth.familyId, now);
      const family = await advanceMonths(db, auth.familyId, body.months);
      await db.auditLog.create({ data: { familyId: auth.familyId, actorId: auth.id, action: 'clock.advance', payload: JSON.stringify(body) } });
      return toFamily(family);
    });
  },
} satisfies HandlerGroup<'family' | 'updateChildSettings' | 'setClock' | 'setAllowanceDay' | 'balanceCheck' | 'runBalanceCheck' | 'advanceMonth'>;
