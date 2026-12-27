import { xpState } from '@familydream/game';
import type { GameOverview } from '@familydream/schemas';
import type { Tx } from '../db';
import type * as P from '../generated/prisma/client';
import { toLoan, toMember, toVirtualTxn } from '../lib/mappers';
import { listApprovals } from './actions';
import { BUCKETS, creditFor, ensureWallets, fundPrice, memberConfig, reserved as reservedIn, type FundIdT, type UserWithSettings } from './core';

export async function holdingsFor(tx: Tx, userId: string, familyId: string, month: number) {
  const rows = await tx.holding.findMany({ where: { userId, units: { gt: 0 } }, orderBy: { fundId: 'asc' } });
  return rows.map((h) => ({
    fundId: h.fundId as FundIdT,
    units: h.units,
    costBasisCents: h.costBasisCents,
    valueCents: Math.round(h.units * fundPrice(h.fundId as FundIdT, familyId, month)),
  }));
}

export async function buildOverview(tx: Tx, family: P.Family, user: UserWithSettings): Promise<GameOverview> {
  const month = family.gameMonth;
  const cfg = memberConfig(user);
  const wallets = await ensureWallets(tx, user.id);
  const [interest, snaps, credit, loans, holdings, recent, unseen, reserved] = await Promise.all([
    tx.virtualTxn.aggregate({ where: { userId: user.id, status: 'POSTED', type: 'INTEREST' }, _sum: { amountCents: true } }),
    tx.monthSnapshot.findMany({ where: { userId: user.id }, orderBy: { gameMonth: 'asc' } }),
    creditFor(tx, cfg, month),
    tx.loan.findMany({ where: { borrowerId: user.id, status: { in: ['REQUESTED', 'ACTIVE', 'PAID_OFF'] } }, include: { payments: true }, orderBy: { createdAt: 'desc' } }),
    holdingsFor(tx, user.id, family.id, month),
    tx.virtualTxn.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 10 }),
    tx.achievementUnlock.findMany({ where: { userId: user.id, seen: false }, orderBy: { unlockedAt: 'asc' } }),
    Promise.all(BUCKETS.map((b) => reservedIn(tx, user.id, b))),
  ]);

  let pendingCount: number;
  if (user.role === 'PARENT') {
    pendingCount = (await listApprovals(tx, family.id, family.currency)).length;
  } else {
    const [t, l, c] = await Promise.all([
      tx.virtualTxn.count({ where: { userId: user.id, status: 'PENDING' } }),
      tx.loan.count({ where: { borrowerId: user.id, status: 'REQUESTED' } }),
      tx.chore.count({ where: { assigneeId: user.id, status: 'DONE' } }),
    ]);
    pendingCount = t + l + c;
  }

  // unseen achievements stay "new" until the app calls markAchievementsSeen after celebrating them

  const saveHistory = snaps.filter((s) => s.gameMonth < month).map((s) => ({ month: s.gameMonth, balance: s.saveBalanceCents }));
  saveHistory.push({ month, balance: wallets.SAVE }); // live point for the current month

  const holdingsValue = holdings.reduce((s, h) => s + h.valueCents, 0);
  return {
    member: toMember(user),
    gameMonth: month,
    wallets: BUCKETS.map((bucket, i) => ({ bucket, balanceCents: wallets[bucket], availableCents: Math.max(0, wallets[bucket] - reserved[i]!) })),
    totalCents: BUCKETS.reduce((s, b) => s + wallets[b], 0) + holdingsValue,
    savingsApr: cfg.savingsApr,
    savingsCapCents: cfg.savingsCapCents,
    interestEarnedCents: interest._sum.amountCents ?? 0,
    saveHistory,
    xp: xpState(user.xp),
    credit: {
      score: credit.score,
      band: credit.band,
      factors: credit.factors.map((f) => ({ key: f.key, label: f.label, weight: f.weight, value: f.value, impact: f.impact, tip: f.tip })),
      history: snaps.slice(-12).map((s) => ({ month: s.gameMonth, score: s.creditScore })),
    },
    loans: loans.map(toLoan),
    holdings,
    pendingCount,
    recentTxns: recent.map(toVirtualTxn),
    newAchievements: unseen.map((u) => u.achievementId),
  };
}
