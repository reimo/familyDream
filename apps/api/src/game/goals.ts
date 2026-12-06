import * as finance from '@familydream/finance';
import type { KidGoal } from '@familydream/schemas';
import type { Tx } from '../db';
import type * as P from '../generated/prisma/client';
import { notifyMemberAndParents } from '../lib/notify';
import { balanceOf, memberConfig, money, type MemberConfig, type UserWithSettings } from './core';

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

/** game months until `balance` reaches `target` with a monthly deposit + monthly compounding (tick order); null if > 10 years */
export function monthsToTarget(balance: number, target: number, monthlyDeposit: number, apr: number): number | null {
  if (balance >= target) return 0;
  let bal = balance;
  for (let m = 1; m <= MAX_GOAL_MONTHS; m++) {
    bal += monthlyDeposit;
    if (bal > 0) bal += finance.monthlyInterest(bal, apr);
    if (bal >= target) return m;
  }
  return null;
}

export function toKidGoal(g: P.KidGoal, save: number, monthsToGo: number | null): KidGoal {
  return {
    id: g.id,
    userId: g.userId,
    name: g.name,
    emoji: g.emoji,
    targetCents: g.targetCents,
    // once reached it stays reached, even if SAVE later drops
    progressCents: g.achievedAt ? g.targetCents : Math.min(Math.max(save, 0), g.targetCents),
    monthsToGo: g.achievedAt ? 0 : monthsToGo,
    achievedAt: g.achievedAt?.toISOString() ?? null,
    createdAt: g.createdAt.toISOString(),
  };
}

export async function goalsFor(tx: Tx, user: UserWithSettings, month: number): Promise<KidGoal[]> {
  const cfg = memberConfig(user);
  const [rows, save, pace] = await Promise.all([
    tx.kidGoal.findMany({ where: { userId: user.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    balanceOf(tx, user.id, 'SAVE'),
    savePace(tx, cfg, month),
  ]);
  return rows.map((g) => toKidGoal(g, save, monthsToTarget(save, g.targetCents, pace, cfg.savingsApr)));
}

/** mark goals the SAVE balance has reached (once each) and celebrate them */
export async function checkGoals(tx: Tx, userId: string, now: Date): Promise<void> {
  const open = await tx.kidGoal.findMany({ where: { userId, achievedAt: null } });
  if (!open.length) return;
  const save = await balanceOf(tx, userId, 'SAVE');
  const reached = open.filter((g) => save >= g.targetCents);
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
