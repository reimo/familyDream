import type { Db, Tx } from '../db';
import type * as P from '../generated/prisma/client';
import type { AuthUser } from '../lib/auth';
import { forbidden, notFound } from '../lib/errors';
import { withLock } from '../lib/lock';
import { catchUp, markSeen } from '../game/tick';
import { withSettings, type UserWithSettings } from '../game/core';

/**
 * The single place that decides whose game/learn data a request may touch.
 * Children: only themselves. Parents: themselves or anyone in their family.
 */
export async function resolveTargetUser(db: Tx, auth: AuthUser, userId?: string | null): Promise<UserWithSettings> {
  const id = userId || auth.id;
  if (auth.role === 'CHILD' && id !== auth.id) throw forbidden("You can only see your own stuff", 'NOT_YOUR_DATA');
  const user = await db.user.findUnique({ where: { id }, include: withSettings });
  if (!user || user.familyId !== auth.familyId) throw notFound('Member not found');
  return user;
}

export function inTx<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.$transaction(fn, { timeout: 60_000, maxWait: 30_000 });
}

/** serialize per family, run the lazy game clock, then run `fn` in a transaction */
export function gameScope<T>(db: Db, auth: AuthUser, now: Date, fn: (tx: Tx, family: P.Family) => Promise<T>): Promise<T> {
  return withLock(auth.familyId, async () => {
    const family = await markSeen(db, await catchUp(db, auth.familyId, now));
    return inTx(db, (tx) => fn(tx, family));
  });
}
