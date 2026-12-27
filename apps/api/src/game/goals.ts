import type { KidGoal } from '@familydream/schemas';
import type { Tx } from '../db';
import type * as P from '../generated/prisma/client';
import { notifyMemberAndParents } from '../lib/notify';
import { badRequest } from '../lib/errors';
import { balanceOf, currencyOf, memberConfig, money, savingsInterest, type MemberConfig, type UserWithSettings } from './core';

export const MAX_ACTIVE_GOALS = 10;
/** projections stop after 10 years */
export const MAX_GOAL_MONTHS = 120;
const PACE_WINDOW = 3;

/**
 * Average net money put into SAVE per game month over the last few closed months
 * (allowance share + deposits − withdrawals; interest excluded, it is simulated separately).
 * Before any month has closed, the allowance's save share is the best guess.
 */
export async function savePace(tx: Tx, cfg: MemberConfig, month: number): Promise<number> {
  const months = Math.min(PACE_WINDOW, month);
  if (months <= 0) return Math.round(cfg.allowanceCents * cfg.allowanceSavePercent);
  const rows = await tx.virtualTxn.findMany({
    where: {
      userId: cfg.userId,
      status: 'POSTED',
      gameMonth: { gte: month - months, lt: month },
      OR: [{ bucket: 'SAVE' }, { toBucket: 'SAVE' }],
      NOT: { type: 'INTEREST' },
    },
    select: { type: true, bucket: true, toBucket: true, amountCents: true },
  });
  let net = 0;
  for (const t of rows) {
    if (t.type === 'TRANSFER') {
      if (t.toBucket === 'SAVE') net += Math.abs(t.amountCents);
      else if (t.bucket === 'SAVE') net -= Math.abs(t.amountCents);
    } else if (t.bucket === 'SAVE') {
      net += t.amountCents;
    }
  }
  return Math.round(net / months);
}

/**
 * Game months until `balance` reaches `target` with a monthly deposit + monthly compounding (tick order); null if
 * > 10 years. `whole` is the entire SAVE bucket when `balance` is only a part of it: the savings cap covers the
 * bucket as a whole, and every part earns its share of that interest.
 */
export function monthsToTarget(
  balance: number, target: number, monthlyDeposit: number, savingsApr: number, savingsCapCents: number | null = null,
  whole: { balance: number; deposit: number } = { balance, deposit: monthlyDeposit },
): number | null {
  if (balance >= target) return 0;
  let bal = balance;
  let save = whole.balance;
  for (let m = 1; m <= MAX_GOAL_MONTHS; m++) {
    bal += monthlyDeposit;
    save += whole.deposit;
    const interest = savingsInterest(save, { savingsApr, savingsCapCents });
    if (save > 0) bal += Math.round((bal * interest) / save);
    save += interest;
    if (bal >= target) return m;
  }
  return null;
}

export function toKidGoal(g: P.KidGoal, monthsToGo: number | null): KidGoal {
  return {
    id: g.id,
    userId: g.userId,
    name: g.name,
    emoji: g.emoji,
    targetCents: g.targetCents,
    savedCents: g.savedCents,
    // once reached it stays reached, even after the money is spent on it
    progressCents: g.achievedAt ? g.targetCents : Math.min(g.savedCents, g.targetCents),
    monthsToGo: g.achievedAt ? 0 : monthsToGo,
    achievedAt: g.achievedAt?.toISOString() ?? null,
    createdAt: g.createdAt.toISOString(),
  };
}

export async function goalsFor(tx: Tx, user: UserWithSettings, month: number): Promise<KidGoal[]> {
  const cfg = memberConfig(user);
  const [rows, pace, save] = await Promise.all([
    tx.kidGoal.findMany({ where: { userId: user.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    savePace(tx, cfg, month),
    balanceOf(tx, user.id, 'SAVE'),
  ]);
  // new savings can only go to one goal at a time, so the estimate splits the pace between active goals
  const share = Math.floor(pace / Math.max(1, rows.filter((g) => !g.achievedAt).length));
  return rows.map((g) => toKidGoal(g, monthsToTarget(g.savedCents, g.targetCents, share, cfg.savingsApr, cfg.savingsCapCents, { balance: save, deposit: pace })));
}

/** SAVE money not set aside for any goal */
export async function unassignedSave(tx: Tx, userId: string): Promise<number> {
  const [save, sum] = await Promise.all([
    balanceOf(tx, userId, 'SAVE'),
    tx.kidGoal.aggregate({ where: { userId }, _sum: { savedCents: true } }),
  ]);
  return Math.max(0, save - (sum._sum.savedCents ?? 0));
}

/** set SAVE money aside for a goal (positive) or free it again (negative) */
export async function allocateToGoal(tx: Tx, goal: P.KidGoal, amountCents: number): Promise<void> {
  if (amountCents < 0) {
    if (-amountCents > goal.savedCents) throw badRequest("You can't take out more than this goal has", 'GOAL_UNDERFLOW');
  } else {
    if (goal.achievedAt) throw badRequest('You already reached this goal', 'GOAL_REACHED');
    const free = await unassignedSave(tx, goal.userId);
    if (amountCents > free) throw badRequest(`Only ${money(free, await currencyOf(tx, (await tx.user.findUniqueOrThrow({ where: { id: goal.userId } })).familyId))} in Save isn't set aside for a goal yet`, 'NOT_ENOUGH_UNASSIGNED');
  }
  // never more than the goal costs
  const next = Math.min(goal.targetCents, goal.savedCents + amountCents);
  await tx.kidGoal.update({ where: { id: goal.id }, data: { savedCents: next } });
}

/** mark goals whose set-aside money reached the target (once each) and celebrate them */
export async function checkGoals(tx: Tx, userId: string, now: Date): Promise<void> {
  const open = await tx.kidGoal.findMany({ where: { userId, achievedAt: null } });
  if (!open.length) return;
  const reached = open.filter((g) => g.savedCents >= g.targetCents);
  if (!reached.length) return;
  const who = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true, role: true, family: { select: { currency: true } } } });
  for (const g of reached) {
    const { count } = await tx.kidGoal.updateMany({ where: { id: g.id, achievedAt: null }, data: { achievedAt: now } });
    if (count !== 1) continue;
    const amt = money(g.targetCents, who.family.currency);
    await notifyMemberAndParents(
      tx,
      userId,
      { kind: 'GOAL_REACHED', title: `Goal reached: ${g.emoji} ${g.name}!`, body: `You saved ${amt}. Amazing work, saver!`, link: '/play/save' },
      {
        kind: 'GOAL_REACHED',
        title: `${who.displayName} reached a savings goal 🎉`,
        body: `${g.emoji} ${g.name} — ${amt} saved.`,
        link: who.role === 'CHILD' ? `/family/child/${userId}` : '/family',
      },
    );
  }
}
