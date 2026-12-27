import type { StoreItem, StoreOrder } from '@familydream/schemas';
import type { Tx } from '../db';
import type * as P from '../generated/prisma/client';
import { conflict, forbidden, notFound } from '../lib/errors';
import { notify } from '../lib/notify';
import { submit } from './actions';
import { requestState, withUser, type Row } from './cashout';
import { assertFunds, type MemberConfig } from './core';

/**
 * The family store. A purchase works like a cash-out: a PENDING → POSTED transaction (approving it takes the price
 * out of SPEND), then `deliveredAt` once a parent has really handed the reward over.
 */
export function toStoreItem(i: P.StoreItem): StoreItem {
  return { id: i.id, title: i.title, emoji: i.emoji, priceCents: i.priceCents, hidden: i.hidden };
}

function toStoreOrder(t: Row): StoreOrder {
  return {
    id: t.id,
    userId: t.userId,
    displayName: t.user.displayName,
    avatar: t.user.avatar,
    amountCents: Math.abs(t.amountCents),
    title: t.memo,
    itemId: t.payload ? (JSON.parse(t.payload) as { itemId: string }).itemId : null,
    state: requestState(t),
    createdAt: t.createdAt.toISOString(),
    deliveredAt: t.deliveredAt?.toISOString() ?? null,
  };
}
const load = async (tx: Tx, id: string) => toStoreOrder(await tx.virtualTxn.findUniqueOrThrow({ where: { id }, include: withUser }));

export async function familyItem(tx: Tx, familyId: string, id: string): Promise<P.StoreItem> {
  const item = await tx.storeItem.findUnique({ where: { id } });
  if (!item || item.familyId !== familyId) throw notFound('Reward not found');
  return item;
}

export async function requestStoreItem(tx: Tx, cfg: MemberConfig, familyId: string, month: number, itemId: string): Promise<StoreOrder> {
  if (!cfg.isChild) throw forbidden('Only kids can buy from the family store', 'KIDS_ONLY');
  const item = await familyItem(tx, familyId, itemId);
  if (item.hidden) throw notFound('Reward not found');
  const payload = { itemId };
  const waiting = await tx.virtualTxn.count({ where: { userId: cfg.userId, type: 'STORE', status: 'PENDING', payload: JSON.stringify(payload) } });
  if (waiting) throw conflict('You already asked for this. Wait for a grown-up to answer.', 'ALREADY_ASKED');
  await assertFunds(tx, cfg.userId, 'SPEND', item.priceCents);
  const t = await submit(
    tx,
    true,
    {
      userId: cfg.userId,
      type: 'STORE',
      bucket: 'SPEND',
      amountCents: -item.priceCents,
      category: 'Store',
      memo: `${item.emoji} ${item.title}`,
      status: 'PENDING',
      gameMonth: month,
      requestedById: cfg.userId,
      payload,
    },
    familyId,
  );
  return load(tx, t.id);
}

export async function listStoreOrders(tx: Tx, userIds: string[], onlyOwed = false): Promise<StoreOrder[]> {
  const rows = await tx.virtualTxn.findMany({
    where: { userId: { in: userIds }, type: 'STORE', ...(onlyOwed ? { status: 'POSTED', deliveredAt: null } : {}) },
    include: withUser,
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return rows.map(toStoreOrder);
}

export async function markStoreDelivered(tx: Tx, familyId: string, id: string, now: Date): Promise<StoreOrder> {
  const t = await tx.virtualTxn.findUnique({ where: { id }, include: { user: { select: { familyId: true } } } });
  if (!t || t.type !== 'STORE' || t.user.familyId !== familyId) throw notFound('Request not found');
  const { count } = await tx.virtualTxn.updateMany({ where: { id, status: 'POSTED', deliveredAt: null }, data: { deliveredAt: now } });
  if (count !== 1) throw conflict(t.deliveredAt ? 'This was already handed over' : 'Approve the request first', 'ALREADY_DECIDED');
  await notify(tx, t.userId, {
    kind: 'STORE_DELIVERED',
    title: `Enjoy: ${t.memo}!`,
    body: 'A grown-up marked it as handed over. Not right? Go and ask them!',
    link: '/play/store',
  });
  return load(tx, id);
}
