import type { BalanceCheck, Bucket } from '@familydream/schemas';
import type { Db, Tx } from '../db';
import type * as P from '../generated/prisma/client';
import { withLock } from '../lib/lock';
import { notifyParents } from '../lib/notify';
import { BUCKETS, money } from './core';

const DAY = 86_400_000;
type Issue = BalanceCheck['issues'][number];

/** every wallet whose balance is not the sum of the POSTED transactions on it */
export async function findBalanceIssues(tx: Tx, familyId: string): Promise<Issue[]> {
  const members = await tx.user.findMany({ where: { familyId }, include: { wallets: true }, orderBy: { createdAt: 'asc' } });
  const sums = await tx.virtualTxn.groupBy({
    by: ['userId', 'bucket', 'toBucket'],
    where: { userId: { in: members.map((m) => m.id) }, status: 'POSTED' },
    _sum: { amountCents: true },
  });
  const issues: Issue[] = [];
  for (const m of members) {
    for (const bucket of BUCKETS) {
      let historyCents = 0;
      for (const s of sums) {
        if (s.userId !== m.id) continue;
        const cents = s._sum.amountCents ?? 0;
        if (s.bucket === bucket) historyCents += cents;
        // a transfer is stored once, negative: what left `bucket` arrived in `toBucket`
        if (s.toBucket === bucket) historyCents -= cents;
      }
      const walletCents = m.wallets.find((w) => w.bucket === bucket)?.balanceCents ?? 0;
      if (walletCents !== historyCents) issues.push({ userId: m.id, displayName: m.displayName, bucket, walletCents, historyCents });
    }
  }
  return issues;
}

export function toBalanceCheck(f: Pick<P.Family, 'balanceCheckAt' | 'balanceIssues'>): BalanceCheck {
  return { checkedAt: f.balanceCheckAt?.toISOString() ?? null, issues: f.balanceIssues ? (JSON.parse(f.balanceIssues) as Issue[]) : [] };
}

/** check one family and store the result; parents are told once per new problem. Call while holding the family lock. */
export async function checkBalances(tx: Tx, familyId: string, now: Date): Promise<BalanceCheck> {
  const family = await tx.family.findUniqueOrThrow({ where: { id: familyId } });
  const issues = await findBalanceIssues(tx, familyId);
  // the gap, not the balances: those change with every payment while the problem stays the same
  const gap = (i: Issue) => `${i.userId}:${i.bucket}:${i.walletCents - i.historyCents}`;
  const known = new Set(toBalanceCheck(family).issues.map(gap));
  const fresh = issues.filter((i) => !known.has(gap(i)));
  if (fresh.length) {
    console.error(`[balance-check] family ${familyId}: wallets don't match their history`, JSON.stringify(fresh));
    const line = (i: Issue) => `${i.displayName}'s ${i.bucket.toLowerCase()} shows ${money(i.walletCents, family.currency)}, its history adds up to ${money(i.historyCents, family.currency)}`;
    await notifyParents(tx, familyId, {
      kind: 'SYSTEM',
      title: "A balance doesn't add up",
      body: `${fresh.slice(0, 3).map(line).join('. ')}.`,
      link: '/family/settings',
    });
    await tx.auditLog.create({ data: { familyId, action: 'balance.mismatch', payload: JSON.stringify(fresh) } });
  }
  return toBalanceCheck(
    await tx.family.update({ where: { id: familyId }, data: { balanceCheckAt: now, balanceIssues: issues.length ? JSON.stringify(issues) : null } }),
  );
}

/** the daily job: every family that wasn't checked in the last 24 hours */
export async function checkAllBalances(db: Db, now: Date = new Date()): Promise<void> {
  const due = await db.family.findMany({
    where: { OR: [{ balanceCheckAt: null }, { balanceCheckAt: { lte: new Date(now.getTime() - DAY) } }] },
    select: { id: true },
  });
  for (const f of due) {
    await withLock(f.id, () => db.$transaction((tx) => checkBalances(tx, f.id, now), { timeout: 60_000, maxWait: 30_000 })).catch((e) =>
      console.error(`[jobs] balance check failed for family ${f.id}`, e),
    );
  }
}
