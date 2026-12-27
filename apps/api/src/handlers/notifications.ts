import type { Notification, NotificationKind } from '@familydream/schemas';
import type * as P from '../generated/prisma/client';
import { withLock } from '../lib/lock';
import { catchUp, markSeen } from '../game/tick';
import type { HandlerGroup } from '../types';

const LIST_LIMIT = 50;

export function toNotification(n: P.Notification): Notification {
  return {
    id: n.id,
    kind: n.kind as NotificationKind,
    title: n.title,
    body: n.body,
    link: n.link,
    createdAt: n.createdAt.toISOString(),
    readAt: n.readAt?.toISOString() ?? null,
  };
}

/** always scoped to the signed-in member: nobody reads anyone else's notifications, parents included */
export const notificationsHandlers = {
  async notifications({ db, auth, query, now }) {
    // run the lazy game clock first so notifications from elapsed months (missed payments, trophies) show up now
    await withLock(auth.familyId, async () => markSeen(db, await catchUp(db, auth.familyId, now)));
    const where = { userId: auth.id, ...(query.unreadOnly === 'true' ? { readAt: null } : {}) };
    const [rows, unread] = await Promise.all([
      db.notification.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: LIST_LIMIT }),
      db.notification.count({ where: { userId: auth.id, readAt: null } }),
    ]);
    return { items: rows.map(toNotification), unread };
  },

  async markNotificationsRead({ db, auth, body, now }) {
    await db.notification.updateMany({
      where: { userId: auth.id, readAt: null, ...(body.ids ? { id: { in: body.ids } } : {}) },
      data: { readAt: now },
    });
    return { ok: true as const };
  },
} satisfies HandlerGroup<'notifications' | 'markNotificationsRead'>;
