import { conflict, forbidden, notFound } from '../lib/errors';
import { evaluateFor } from '../game/achievements';
import { listCashOuts, markDelivered, requestCashOut } from '../game/cashout';
import { loadMember, memberConfig, requireFeature } from '../game/core';
import { allocateToGoal, goalsFor, MAX_ACTIVE_GOALS, toKidGoal } from '../game/goals';
import { loanOffer } from '../game/loans';
import { monthRecap } from '../game/recap';
import type { HandlerGroup } from '../types';
import { gameScope, inTx, resolveTargetUser } from './util';

export const gameExtraHandlers = {
  /** same terms requestLoan would use; 403 FEATURE_DISABLED when borrowing is off for that kid (like requestLoan) */
  async loanQuote({ db, auth, query, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const cfg = memberConfig(await resolveTargetUser(tx, auth, query.userId));
      requireFeature(cfg, 'borrow');
      return loanOffer(tx, cfg, family.gameMonth);
    });
  },

  async listKidGoals({ db, auth, query, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const user = await resolveTargetUser(tx, auth, query.userId);
      return goalsFor(tx, user, family.gameMonth);
    });
  },

  /** goals are created by the saver themselves (the body has no userId) */
  async createKidGoal({ db, auth, body, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const user = await loadMember(tx, auth.id);
      requireFeature(memberConfig(user), 'save');
      const active = await tx.kidGoal.count({ where: { userId: auth.id, achievedAt: null } });
      if (active >= MAX_ACTIVE_GOALS) throw conflict(`You can have up to ${MAX_ACTIVE_GOALS} goals at a time`, 'TOO_MANY_GOALS');
      const row = await tx.kidGoal.create({
        data: { userId: auth.id, name: body.name, emoji: body.emoji, targetCents: body.targetCents },
      });
      const goals = await goalsFor(tx, user, family.gameMonth);
      const created = goals.find((g) => g.id === row.id);
      return created ?? toKidGoal(row, null);
    });
  },

  /** only the saver decides what their savings are for */
  async allocateKidGoal({ db, auth, params, body, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const user = await loadMember(tx, auth.id);
      requireFeature(memberConfig(user), 'save');
      const goal = await tx.kidGoal.findUnique({ where: { id: params.id ?? '' }, include: { user: { select: { familyId: true } } } });
      if (!goal || goal.user.familyId !== auth.familyId) throw notFound('Goal not found');
      if (goal.userId !== auth.id) throw forbidden('That goal belongs to someone else', 'NOT_YOUR_DATA');
      await allocateToGoal(tx, goal, body.amountCents);
      await evaluateFor(tx, auth.id, family.gameMonth, now);
      return (await goalsFor(tx, user, family.gameMonth)).find((g) => g.id === goal.id)!;
    });
  },

  async requestCashOut({ db, auth, body, now }) {
    return gameScope(db, auth, now, async (tx, family) =>
      requestCashOut(tx, memberConfig(await loadMember(tx, auth.id)), family.id, family.gameMonth, body),
    );
  },

  async listCashOuts({ db, auth, query, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      if (auth.role === 'PARENT' && !query.userId) {
        const kids = await tx.user.findMany({ where: { familyId: family.id, role: 'CHILD' }, select: { id: true } });
        return listCashOuts(tx, kids.map((k) => k.id));
      }
      return listCashOuts(tx, [(await resolveTargetUser(tx, auth, query.userId)).id]);
    });
  },

  async markCashDelivered({ db, auth, params, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const c = await markDelivered(tx, family.id, params.id ?? '', family.currency, now);
      await tx.auditLog.create({ data: { familyId: family.id, actorId: auth.id, action: 'cashout.delivered', payload: JSON.stringify({ id: c.id, amountCents: c.amountCents }) } });
      return c;
    });
  },

  async monthRecap({ db, auth, query, now }) {
    return gameScope(db, auth, now, async (tx, family) => monthRecap(tx, (await resolveTargetUser(tx, auth, query.userId)).id, family.gameMonth, family.currency));
  },

  /** owners delete their own goals; parents may delete any goal in their family */
  async deleteKidGoal({ db, auth, params }) {
    return inTx(db, async (tx) => {
      const goal = await tx.kidGoal.findUnique({ where: { id: params.id ?? '' }, include: { user: { select: { familyId: true } } } });
      if (!goal || goal.user.familyId !== auth.familyId) throw notFound('Goal not found');
      if (goal.userId !== auth.id && auth.role !== 'PARENT') throw forbidden('That goal belongs to someone else', 'NOT_YOUR_DATA');
      await tx.kidGoal.delete({ where: { id: goal.id } });
      return { ok: true as const };
    });
  },

  /** marks only the caller's own unlocks: the given achievement ids, or all of them when `ids` is omitted */
  async markAchievementsSeen({ db, auth, body }) {
    await db.achievementUnlock.updateMany({
      where: { userId: auth.id, seen: false, ...(body?.ids ? { achievementId: { in: body.ids } } : {}) },
      data: { seen: true },
    });
    return { ok: true as const };
  },
} satisfies HandlerGroup<
  | 'loanQuote' | 'listKidGoals' | 'createKidGoal' | 'allocateKidGoal' | 'deleteKidGoal' | 'markAchievementsSeen'
  | 'requestCashOut' | 'listCashOuts' | 'markCashDelivered' | 'monthRecap'
>;
