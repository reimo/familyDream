import { XP_REWARDS } from '@familydream/game';
import type { ApprovalItem, Bucket } from '@familydream/schemas';
import type { Tx } from '../db';
import type * as P from '../generated/prisma/client';
import { badRequest, conflict, insufficientFunds, notFound } from '../lib/errors';
import { notify, notifyApprovalNeeded } from '../lib/notify';
import {
  addXp,
  adjustWallet,
  assertFunds,
  createTxn,
  currencyOf,
  fundName,
  fundPrice,
  money,
  type FundIdT,
  type MemberConfig,
} from './core';
import { disburseLoan } from './loans';

export interface TradePayload {
  fundId: FundIdT;
  side: 'BUY' | 'SELL';
}

// ---------------- money moves (shared by "do it now" and "parent approved") ----------------

async function moveSpend(tx: Tx, t: P.VirtualTxn): Promise<void> {
  await adjustWallet(tx, t.userId, t.bucket as Bucket, t.amountCents); // amount is negative
}

async function moveTransfer(tx: Tx, t: P.VirtualTxn): Promise<void> {
  await adjustWallet(tx, t.userId, t.bucket as Bucket, t.amountCents);
  await adjustWallet(tx, t.userId, t.toBucket as Bucket, -t.amountCents);
}

async function moveTrade(tx: Tx, t: P.VirtualTxn, familyId: string, month: number): Promise<void> {
  const { fundId, side } = JSON.parse(t.payload ?? '{}') as TradePayload;
  const amount = Math.abs(t.amountCents);
  const price = fundPrice(fundId, familyId, month);
  const holding = await tx.holding.findUnique({ where: { userId_fundId: { userId: t.userId, fundId } } });
  if (side === 'BUY') {
    await adjustWallet(tx, t.userId, 'INVEST', -amount);
    const units = amount / price;
    await tx.holding.upsert({
      where: { userId_fundId: { userId: t.userId, fundId } },
      update: { units: { increment: units }, costBasisCents: { increment: amount } },
      create: { userId: t.userId, fundId, units, costBasisCents: amount },
    });
  } else {
    const value = holding ? Math.round(holding.units * price) : 0;
    if (!holding || amount > value) throw insufficientFunds(`You only have ${money(value, await currencyOf(tx, familyId))} in ${fundName(fundId)}`);
    if (amount >= value) {
      await tx.holding.delete({ where: { id: holding.id } });
    } else {
      const frac = amount / value;
      await tx.holding.update({
        where: { id: holding.id },
        data: { units: holding.units * (1 - frac), costBasisCents: Math.round(holding.costBasisCents * (1 - frac)) },
      });
    }
    await adjustWallet(tx, t.userId, 'INVEST', amount);
  }
}

async function applyTxn(tx: Tx, t: P.VirtualTxn, familyId: string, month: number): Promise<void> {
  switch (t.type) {
    case 'SPEND':
    case 'GIVE':
    case 'CASH_OUT':
    case 'STORE':
      return moveSpend(tx, t);
    case 'TRANSFER':
      return moveTransfer(tx, t);
    case 'INVEST_BUY':
    case 'INVEST_SELL':
      return moveTrade(tx, t, familyId, month);
    default:
      throw badRequest(`Cannot apply a ${t.type} transaction`);
  }
}

/** create the txn and either post it now or leave it PENDING for a parent */
export async function submit(tx: Tx, needsApproval: boolean, data: Parameters<typeof createTxn>[1], familyId: string): Promise<P.VirtualTxn> {
  const t = await createTxn(tx, { ...data, status: needsApproval ? 'PENDING' : 'POSTED' });
  if (!needsApproval) await applyTxn(tx, t, familyId, data.gameMonth);
  else {
    await notifyApprovalNeeded(tx, familyId, t.userId, txnTitle(t, await currencyOf(tx, familyId)));
  }
  return t;
}

export async function spend(
  tx: Tx,
  cfg: MemberConfig,
  familyId: string,
  month: number,
  input: { bucket: 'SPEND' | 'GIVE'; amountCents: number; category: string; memo: string },
): Promise<P.VirtualTxn> {
  await assertFunds(tx, cfg.userId, input.bucket, input.amountCents);
  const limit = cfg.rules?.spendOverCents;
  const needs = limit != null && input.amountCents > limit;
  return submit(
    tx,
    needs,
    {
      userId: cfg.userId,
      type: input.bucket === 'GIVE' ? 'GIVE' : 'SPEND',
      bucket: input.bucket,
      amountCents: -input.amountCents,
      category: input.category,
      memo: input.memo,
      status: 'POSTED',
      gameMonth: month,
      requestedById: cfg.userId,
    },
    familyId,
  );
}

export async function transfer(
  tx: Tx,
  cfg: MemberConfig,
  familyId: string,
  month: number,
  input: { from: Bucket; to: Bucket; amountCents: number; memo: string },
): Promise<P.VirtualTxn> {
  if (input.from === input.to) throw badRequest('Pick two different buckets');
  await assertFunds(tx, cfg.userId, input.from, input.amountCents);
  const needs = input.from === 'SAVE' && !!cfg.rules?.withdrawals;
  return submit(
    tx,
    needs,
    {
      userId: cfg.userId,
      type: 'TRANSFER',
      bucket: input.from,
      toBucket: input.to,
      amountCents: -input.amountCents,
      memo: input.memo,
      status: 'POSTED',
      gameMonth: month,
      requestedById: cfg.userId,
    },
    familyId,
  );
}

export async function trade(
  tx: Tx,
  cfg: MemberConfig,
  familyId: string,
  month: number,
  input: { fundId: FundIdT; side: 'BUY' | 'SELL'; amountCents: number },
): Promise<P.VirtualTxn> {
  if (input.side === 'BUY') {
    await assertFunds(tx, cfg.userId, 'INVEST', input.amountCents);
  } else {
    const h = await tx.holding.findUnique({ where: { userId_fundId: { userId: cfg.userId, fundId: input.fundId } } });
    const value = h ? Math.round(h.units * fundPrice(input.fundId, familyId, month)) : 0;
    if (input.amountCents > value) throw insufficientFunds(`You only have ${money(value, await currencyOf(tx, familyId))} in ${fundName(input.fundId)}`);
  }
  const needs = !!cfg.rules?.investments;
  const payload: TradePayload = { fundId: input.fundId, side: input.side };
  return submit(
    tx,
    needs,
    {
      userId: cfg.userId,
      type: input.side === 'BUY' ? 'INVEST_BUY' : 'INVEST_SELL',
      bucket: 'INVEST',
      amountCents: input.side === 'BUY' ? -input.amountCents : input.amountCents,
      category: input.fundId,
      memo: `${input.side === 'BUY' ? 'Buy' : 'Sell'} ${fundName(input.fundId)}`,
      status: 'POSTED',
      gameMonth: month,
      requestedById: cfg.userId,
      payload,
    },
    familyId,
  );
}

// ---------------- approvals inbox ----------------

export function txnTitle(t: P.VirtualTxn, currency: string): string {
  const amt = money(Math.abs(t.amountCents), currency);
  switch (t.type) {
    case 'SPEND':
      return `Spend ${amt} on ${t.category ?? 'something'}`;
    case 'GIVE':
      return `Give ${amt}${t.category ? ` to ${t.category}` : ''}`;
    case 'TRANSFER':
      return `Move ${amt} from ${cap(t.bucket)} to ${cap(t.toBucket ?? '')}`;
    case 'CASH_OUT':
      return `Swap ${amt} of play money for real cash`;
    case 'STORE':
      return `${t.memo} from the family store (${amt})`;
    case 'INVEST_BUY':
      return `Invest ${amt} in ${fundName(t.category ?? '')}`;
    case 'INVEST_SELL':
      return `Sell ${amt} of ${fundName(t.category ?? '')}`;
    default:
      return `${t.type} ${amt}`;
  }
}
const cap = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

/** the play screen a kid's request belongs to */
export function txnLink(t: Pick<P.VirtualTxn, 'type' | 'bucket' | 'toBucket'>): string {
  switch (t.type) {
    case 'SPEND':
      return '/play/spend';
    case 'GIVE':
      return '/play/give';
    case 'CASH_OUT':
      return '/play/cash';
    case 'STORE':
      return '/play/store';
    case 'INVEST_BUY':
    case 'INVEST_SELL':
      return '/play/invest';
    case 'TRANSFER':
      return t.bucket === 'SAVE' || t.toBucket === 'SAVE' ? '/play/save' : '/play/move';
    default:
      return '/play';
  }
}

export async function listApprovals(tx: Tx, familyId: string, currency: string): Promise<ApprovalItem[]> {
  const users = await tx.user.findMany({ where: { familyId } });
  const ids = users.map((u) => u.id);
  const who = (id: string) => {
    const u = users.find((x) => x.id === id)!;
    return { id: u.id, displayName: u.displayName, avatar: u.avatar };
  };
  const [txns, loans, chores] = await Promise.all([
    tx.virtualTxn.findMany({ where: { userId: { in: ids }, status: 'PENDING' } }),
    tx.loan.findMany({ where: { borrowerId: { in: ids }, status: 'REQUESTED' } }),
    tx.chore.findMany({ where: { familyId, status: 'DONE' } }),
  ]);
  const items: ApprovalItem[] = [
    ...txns.map((t) => ({
      id: t.id,
      kind: 'TXN' as const,
      requester: who(t.userId),
      title: txnTitle(t, currency),
      amountCents: Math.abs(t.amountCents),
      memo: t.type === 'STORE' ? '' : t.memo, // a store request is already named in the title
      createdAt: t.createdAt.toISOString(),
    })),
    ...loans.map((l) => ({
      id: l.id,
      kind: 'LOAN' as const,
      requester: who(l.borrowerId),
      title: `Borrow ${money(l.principalCents, currency)} for ${l.purpose} (${l.termMonths} months at ${(l.apr * 100).toFixed(1)}%)`,
      amountCents: l.principalCents,
      memo: l.purpose,
      createdAt: l.createdAt.toISOString(),
    })),
    ...chores.map((c) => ({
      id: c.id,
      kind: 'CHORE' as const,
      requester: who(c.assigneeId),
      title: `Chore done: ${c.emoji} ${c.title}`,
      amountCents: c.rewardCents,
      memo: '',
      createdAt: (c.doneAt ?? c.createdAt).toISOString(),
    })),
  ];
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** pay a chore reward into SPEND (+xp) */
export async function payChore(tx: Tx, chore: P.Chore, month: number, decidedById: string): Promise<void> {
  const { count } = await tx.chore.updateMany({ where: { id: chore.id, status: { in: ['OPEN', 'DONE'] } }, data: { status: 'PAID' } });
  if (count !== 1) throw conflict('This chore was already paid', 'ALREADY_DECIDED');
  await adjustWallet(tx, chore.assigneeId, 'SPEND', chore.rewardCents);
  await createTxn(tx, {
    userId: chore.assigneeId,
    type: 'CHORE',
    bucket: 'SPEND',
    amountCents: chore.rewardCents,
    category: 'Chores',
    memo: `${chore.emoji} ${chore.title}`,
    status: 'POSTED',
    gameMonth: month,
    requestedById: chore.assigneeId,
    decidedById,
  });
  await addXp(tx, chore.assigneeId, XP_REWARDS.CHORE);
  await notify(tx, chore.assigneeId, {
    kind: 'CHORE_PAID',
    title: `You earned ${money(chore.rewardCents, await currencyOf(tx, chore.familyId))}! ${chore.emoji}`,
    body: `"${chore.title}" was approved and paid into your Spend bucket.`,
    link: '/chores',
  });
}

/** returns the user id whose stats changed */
export async function decide(
  tx: Tx,
  family: P.Family,
  parentId: string,
  kind: 'TXN' | 'LOAN' | 'CHORE',
  id: string,
  decision: 'APPROVE' | 'REJECT',
): Promise<string> {
  const month = family.gameMonth;
  const inFamily = async (userId: string) => (await tx.user.findUnique({ where: { id: userId } }))?.familyId === family.id;
  if (kind === 'TXN') {
    const t = await tx.virtualTxn.findUnique({ where: { id } });
    if (!t || !(await inFamily(t.userId))) throw notFound('Request not found');
    if (t.status !== 'PENDING') throw conflict('This request was already decided', 'ALREADY_DECIDED');
    if (decision === 'APPROVE') await applyTxn(tx, t, family.id, month);
    const { count } = await tx.virtualTxn.updateMany({
      where: { id, status: 'PENDING' },
      // the money moves now, so it belongs to this game month and not to the one it was asked for in
      data: { ...(decision === 'APPROVE' ? { status: 'POSTED' as const, gameMonth: month } : { status: 'REJECTED' as const }), decidedById: parentId },
    });
    if (count !== 1) throw conflict('This request was already decided', 'ALREADY_DECIDED');
    await notifyDecision(tx, t.userId, decision, txnTitle(t, family.currency), txnLink(t));
    return t.userId;
  }
  if (kind === 'LOAN') {
    const l = await tx.loan.findUnique({ where: { id } });
    if (!l || !(await inFamily(l.borrowerId))) throw notFound('Loan request not found');
    if (l.status !== 'REQUESTED') throw conflict('This loan was already decided', 'ALREADY_DECIDED');
    if (decision === 'APPROVE') await disburseLoan(tx, l, month, parentId);
    else await tx.loan.update({ where: { id }, data: { status: 'REJECTED' } });
    await notifyDecision(tx, l.borrowerId, decision, `Borrow ${money(l.principalCents, family.currency)} for ${l.purpose}`, '/play/borrow');
    return l.borrowerId;
  }
  const c = await tx.chore.findUnique({ where: { id } });
  if (!c || c.familyId !== family.id) throw notFound('Chore not found');
  if (c.status !== 'DONE') throw conflict('This chore is not waiting for approval', 'ALREADY_DECIDED');
  if (decision === 'APPROVE') await payChore(tx, c, month, parentId);
  else {
    await tx.chore.update({ where: { id }, data: { status: 'OPEN', doneAt: null } });
    await notifyDecision(tx, c.assigneeId, decision, `Chore: ${c.emoji} ${c.title}`, '/chores');
  }
  // an approved chore is announced by payChore (CHORE_PAID)
  return c.assigneeId;
}

async function notifyDecision(tx: Tx, userId: string, decision: 'APPROVE' | 'REJECT', what: string, link: string): Promise<void> {
  await notify(
    tx,
    userId,
    decision === 'APPROVE'
      ? { kind: 'REQUEST_APPROVED', title: 'Your request was approved! 👍', body: what, link }
      : { kind: 'REQUEST_DECLINED', title: 'Your request was not approved this time', body: `${what} — ask a grown-up why, and try again later.`, link },
  );
}
