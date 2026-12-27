import { loadMember, memberConfig } from '../game/core';
import { familyItem, listStoreOrders, markStoreDelivered, requestStoreItem, toStoreItem } from '../game/store';
import type { HandlerGroup } from '../types';
import { gameScope, inTx, resolveTargetUser } from './util';

export const storeHandlers = {
  async listStoreItems({ db, auth }) {
    const rows = await db.storeItem.findMany({
      where: { familyId: auth.familyId, ...(auth.role === 'CHILD' ? { hidden: false } : {}) },
      orderBy: [{ priceCents: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(toStoreItem);
  },

  async createStoreItem({ db, auth, body }) {
    return toStoreItem(await db.storeItem.create({ data: { familyId: auth.familyId, ...body } }));
  },

  async updateStoreItem({ db, auth, params, body }) {
    return inTx(db, async (tx) => {
      const item = await familyItem(tx, auth.familyId, params.id ?? '');
      return toStoreItem(await tx.storeItem.update({ where: { id: item.id }, data: body }));
    });
  },

  async deleteStoreItem({ db, auth, params }) {
    return inTx(db, async (tx) => {
      const item = await familyItem(tx, auth.familyId, params.id ?? '');
      await tx.storeItem.delete({ where: { id: item.id } });
      return { ok: true as const };
    });
  },

  async requestStoreItem({ db, auth, params, now }) {
    return gameScope(db, auth, now, async (tx, family) =>
      requestStoreItem(tx, memberConfig(await loadMember(tx, auth.id)), family.id, family.gameMonth, params.id ?? ''),
    );
  },

  async listStoreOrders({ db, auth, query, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      if (auth.role === 'PARENT' && !query.userId) {
        const kids = await tx.user.findMany({ where: { familyId: family.id, role: 'CHILD' }, select: { id: true } });
        return listStoreOrders(tx, kids.map((k) => k.id));
      }
      return listStoreOrders(tx, [(await resolveTargetUser(tx, auth, query.userId)).id]);
    });
  },

  async markStoreDelivered({ db, auth, params, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const o = await markStoreDelivered(tx, family.id, params.id ?? '', now);
      await tx.auditLog.create({ data: { familyId: family.id, actorId: auth.id, action: 'store.delivered', payload: JSON.stringify({ id: o.id, title: o.title, amountCents: o.amountCents }) } });
      return o;
    });
  },
} satisfies HandlerGroup<
  'listStoreItems' | 'createStoreItem' | 'updateStoreItem' | 'deleteStoreItem' | 'requestStoreItem' | 'listStoreOrders' | 'markStoreDelivered'
>;
