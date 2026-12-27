import { getAchievement } from '@familydream/content';
import { convertText } from '@familydream/finance';
import { evaluateAchievements, xpState, type MemberStats } from '@familydream/game';
import type { Tx } from '../db';
import { notify } from '../lib/notify';
import { currencyInfo } from '@familydream/schemas';
import { addXp, creditFor, loadMember, memberConfig } from './core';
import { checkGoals } from './goals';

export async function saveStreak(tx: Tx, userId: string): Promise<number> {
  const snaps = await tx.monthSnapshot.findMany({ where: { userId }, orderBy: { gameMonth: 'desc' }, take: 60 });
  let streak = 0;
  for (let i = 0; i < snaps.length; i++) {
    const cur = snaps[i]!;
    const prevBal = snaps[i + 1]?.saveBalanceCents ?? 0;
    if (cur.saveBalanceCents > prevBal) streak++;
    else break;
  }
  return streak;
}

export async function memberStats(tx: Tx, userId: string, month: number): Promise<MemberStats> {
  const user = await loadMember(tx, userId);
  const cfg = memberConfig(user);
  const sum = async (where: Parameters<Tx['virtualTxn']['aggregate']>[0]['where']) =>
    (await tx.virtualTxn.aggregate({ where, _sum: { amountCents: true } }))._sum.amountCents ?? 0;
  const posted = { userId, status: 'POSTED' } as const;
  const [save, interest, earned, given, lessons, perfect, chores, events, loansTaken, loansPaidOff, holdings, budgets, streak, credit] =
    await Promise.all([
      tx.wallet.findUnique({ where: { userId_bucket: { userId, bucket: 'SAVE' } } }),
      sum({ ...posted, type: 'INTEREST' }),
      sum({ ...posted, type: { in: ['ALLOWANCE', 'CHORE', 'REWARD'] } }),
      sum({ ...posted, type: 'GIVE' }),
      tx.lessonProgress.count({ where: { userId } }),
      tx.lessonProgress.count({ where: { userId, quizScore: { gte: 1 } } }),
      tx.virtualTxn.count({ where: { ...posted, type: 'CHORE' } }),
      tx.creditEvent.groupBy({ by: ['kind'], where: { userId }, _count: { _all: true } }),
      tx.loan.count({ where: { borrowerId: userId, status: { in: ['ACTIVE', 'PAID_OFF'] } } }),
      tx.loan.count({ where: { borrowerId: userId, status: 'PAID_OFF' } }),
      tx.holding.findMany({ where: { userId, units: { gt: 0 } } }),
      tx.budgetPlan.count({ where: { userId } }),
      saveStreak(tx, userId),
      creditFor(tx, cfg, month),
    ]);
  const ev = (k: string) => events.find((e) => e.kind === k)?._count._all ?? 0;
  return {
    saveBalanceCents: save?.balanceCents ?? 0,
    interestEarnedCents: interest,
    totalEarnedCents: earned,
    givenCents: Math.abs(given),
    lessonsCompleted: lessons,
    perfectQuizzes: perfect,
    choresCompleted: chores,
    onTimePayments: ev('PAYMENT_ON_TIME'),
    latePayments: ev('PAYMENT_LATE') + ev('PAYMENT_MISSED'),
    loansTaken,
    loansPaidOff,
    creditScore: credit.score,
    distinctFundsHeld: holdings.length,
    investedCents: holdings.reduce((s, h) => s + h.costBasisCents, 0),
    budgetsSet: budgets,
    monthsSaveStreak: streak,
    level: xpState(user.xp).level,
  };
}

/**
 * Runs after anything that changes a member's stats (actions, approvals, the monthly tick):
 * marks reached savings goals, then stores newly unlocked achievements (awarding their xp,
 * notifying the member). Returns the new achievement ids.
 */
export async function evaluateFor(tx: Tx, userId: string, month: number, now: Date = new Date()): Promise<string[]> {
  await checkGoals(tx, userId, now);
  const unlocked: string[] = [];
  const currency = currencyInfo((await loadMember(tx, userId)).family.currency);
  // a few passes: achievement xp can raise the level, which can unlock level achievements
  for (let pass = 0; pass < 3; pass++) {
    const already = (await tx.achievementUnlock.findMany({ where: { userId }, select: { achievementId: true } })).map((a) => a.achievementId);
    const stats = await memberStats(tx, userId, month);
    const fresh = evaluateAchievements(stats, already, currency.scale).filter((id) => !already.includes(id));
    if (fresh.length === 0) break;
    for (const id of fresh) {
      await tx.achievementUnlock.create({ data: { userId, achievementId: id } });
      const a = getAchievement(id);
      await addXp(tx, userId, a?.xp ?? 0);
      await notify(tx, userId, {
        kind: 'ACHIEVEMENT',
        title: `New trophy: ${a ? `${a.emoji} ${a.title}` : id}!`,
        body: a ? convertText(a.description, currency) : 'You unlocked a new achievement.',
        link: '/trophies',
      });
      unlocked.push(id);
    }
  }
  return unlocked;
}
