import { ChildSettings } from '@familydream/schemas';
import { advanceMonths, catchUp } from '../game/tick';
import { badRequest, notFound } from '../lib/errors';
import { withLock } from '../lib/lock';
import { toFamily, toMember, toSettings } from '../lib/mappers';
import type { HandlerGroup } from '../types';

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
      loanLimitCents: 0,
      loanApr: 0.1,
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
      loanLimitCents: s.loanLimitCents,
      loanApr: s.loanApr,
    };
    const row = await db.childSettings.upsert({ where: { userId: child.id }, update: data, create: { userId: child.id, ...data } });
    await db.auditLog.create({ data: { familyId: auth.familyId, actorId: auth.id, action: 'settings.update', payload: JSON.stringify({ childId: child.id, ...body }) } });
    return toSettings(row);
  },

  async setClock({ db, auth, body, now }) {
    return withLock(auth.familyId, async () => {
      // settle any time that elapsed under the old mode, then start the new clock from now
      await catchUp(db, auth.familyId, now);
      const family = await db.family.update({ where: { id: auth.familyId }, data: { gameClockMode: body.mode, lastTickAt: now } });
      await db.auditLog.create({ data: { familyId: auth.familyId, actorId: auth.id, action: 'clock.set', payload: JSON.stringify(body) } });
      return toFamily(family);
    });
  },

  async advanceMonth({ db, auth, body, now }) {
    return withLock(auth.familyId, async () => {
      await catchUp(db, auth.familyId, now);
      const family = await advanceMonths(db, auth.familyId, body.months);
      await db.auditLog.create({ data: { familyId: auth.familyId, actorId: auth.id, action: 'clock.advance', payload: JSON.stringify(body) } });
      return toFamily(family);
    });
  },
} satisfies HandlerGroup<'family' | 'updateChildSettings' | 'setClock' | 'advanceMonth'>;
