import type { NotificationKind } from '@familydream/schemas';
import type { Tx } from '../db';

export interface NotifyInput {
  kind: NotificationKind;
  title: string;
  body: string;
  /** in-app route, e.g. "/family/approvals" */
  link?: string | null;
}

/** write one in-app notification per recipient (call inside the same transaction as the event) */
export async function notify(db: Tx, userIds: string | string[], n: NotifyInput): Promise<void> {
  const ids = [...new Set(Array.isArray(userIds) ? userIds : [userIds])];
  if (!ids.length) return;
  await db.notification.createMany({
    data: ids.map((userId) => ({ userId, kind: n.kind, title: n.title.slice(0, 120), body: n.body.slice(0, 500), link: n.link ?? null })),
  });
}

/** notify every parent in a family (e.g. a kid's request needs approval) */
export async function notifyParents(db: Tx, familyId: string, n: NotifyInput, exceptUserId?: string): Promise<void> {
  const parents = await db.user.findMany({ where: { familyId, role: 'PARENT' }, select: { id: true } });
  await notify(db, parents.map((p) => p.id).filter((id) => id !== exceptUserId), n);
}

/** notify a member and every other parent in their family (e.g. a missed loan payment) */
export async function notifyMemberAndParents(db: Tx, userId: string, forMember: NotifyInput, forParents: NotifyInput): Promise<void> {
  const u = await db.user.findUnique({ where: { id: userId }, select: { familyId: true } });
  if (!u) return;
  await notify(db, userId, forMember);
  await notifyParents(db, u.familyId, forParents, userId);
}

export async function displayName(db: Tx, userId: string): Promise<string> {
  return (await db.user.findUnique({ where: { id: userId }, select: { displayName: true } }))?.displayName ?? 'Someone';
}

/** a kid asked for something that needs a parent's OK */
export async function notifyApprovalNeeded(db: Tx, familyId: string, kidId: string, what: string): Promise<void> {
  const name = await displayName(db, kidId);
  await notifyParents(db, familyId, { kind: 'APPROVAL_NEEDED', title: `${name} needs your OK`, body: what, link: '/family/approvals' }, kidId);
}
