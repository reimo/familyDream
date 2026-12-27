import type { CashOut } from '@familydream/schemas';
import type { Tx } from '../db';
import type * as P from '../generated/prisma/client';
import { conflict, forbidden, notFound } from '../lib/errors';
import { notify } from '../lib/notify';
import { submit } from './actions';
import { assertFunds, money, type MemberConfig } from './core';

/**
 * Swapping play money for real cash. It is a normal PENDING → POSTED request (approving it takes the money
 * out of SPEND), plus `deliveredAt` for when a parent has really handed the cash over.
 */
export type Row = P.VirtualTxn & { user: { displayName: string; avatar: string } };
export const withUser = { user: { select: { displayName: true, avatar: true } } } as const;

export function requestState(t: P.VirtualTxn): CashOut['state'] {
  return t.status === 'PENDING' ? 'WAITING' : t.status === 'REJECTED' ? 'DECLINED' : t.deliveredAt ? 'DELIVERED' : 'OWED';
}

export function toCashOut(t: Row): CashOut {
  return {
    id: t.id,
    userId: t.userId,
    displayName: t.user.displayName,
    avatar: t.user.avatar,
    amountCents: Math.abs(t.amountCents),
    memo: t.memo,
    state: requestState(t),
    createdAt: t.createdAt.toISOString(),
    deliveredAt: t.deliveredAt?.toISOString() ?? null,
  };
}

export async function requestCashOut(tx: Tx, cfg: MemberConfig, familyId: string, month: number, input: { amountCents: number; memo: string }): Promise<CashOut> {
  if (!cfg.isChild) throw forbidden('Only kids can swap play money for cash', 'KIDS_ONLY');
  if (!cfg.cashOut) throw forbidden('Swapping play money for cash is turned off', 'FEATURE_DISABLED');
  await assertFunds(tx, cfg.userId, 'SPEND', input.amountCents);
  const t = await submit(
    tx,
    true,
    { userId: cfg.userId, type: 'CASH_OUT', bucket: 'SPEND', amountCents: -input.amountCents, memo: input.memo, status: 'PENDING', gameMonth: month, requestedById: cfg.userId },
    familyId,
  );
  return toCashOut(await tx.virtualTxn.findUniqueOrThrow({ where: { id: t.id }, include: withUser }));
}

export async function listCashOuts(tx: Tx, userIds: string[], onlyOwed = false): Promise<CashOut[]> {
  const rows = await tx.virtualTxn.findMany({
    where: { userId: { in: userIds }, type: 'CASH_OUT', ...(onlyOwed ? { status: 'POSTED', deliveredAt: null } : {}) },
    include: withUser,
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return rows.map(toCashOut);
}

export async function markDelivered(tx: Tx, familyId: string, id: string, currency: string, now: Date): Promise<CashOut> {
  const t = await tx.virtualTxn.findUnique({ where: { id }, include: { user: { select: { familyId: true } } } });
  if (!t || t.type !== 'CASH_OUT' || t.user.familyId !== familyId) throw notFound('Cash request not found');
  const { count } = await tx.virtualTxn.updateMany({ where: { id, status: 'POSTED', deliveredAt: null }, data: { deliveredAt: now } });
  if (count !== 1) throw conflict(t.deliveredAt ? 'This cash was already handed over' : 'Approve the request first', 'ALREADY_DECIDED');
  await notify(tx, t.userId, {
    kind: 'CASH_DELIVERED',
    title: `You got ${money(Math.abs(t.amountCents), currency)} in real cash! 💵`,
    body: 'A grown-up marked it as handed over. Not right? Go and ask them!',
    link: '/play/cash',
  });
  return toCashOut(await tx.virtualTxn.findUniqueOrThrow({ where: { id }, include: withUser }));
}
