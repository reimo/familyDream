import { conflict, forbidden, notFound } from '../lib/errors';
import { balanceOf, loadMember, memberConfig, requireFeature } from '../game/core';
import { goalsFor, MAX_ACTIVE_GOALS, toKidGoal } from '../game/goals';
import { loanOffer } from '../game/loans';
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
      // already enough saved? it is reached straight away, quietly (nothing to celebrate that the kid didn't just see)
      const save = await balanceOf(tx, auth.id, 'SAVE');
      const row = await tx.kidGoal.create({
        data: { userId: auth.id, name: body.name, emoji: body.emoji, targetCents: body.targetCents, achievedAt: save >= body.targetCents ? now : null },
      });
      const goals = await goalsFor(tx, user, family.gameMonth);
      const created = goals.find((g) => g.id === row.id);
      return created ?? toKidGoal(row, 0, null);
    });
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
} satisfies HandlerGroup<'loanQuote' | 'listKidGoals' | 'createKidGoal' | 'deleteKidGoal' | 'markAchievementsSeen'>;
