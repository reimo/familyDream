import { checkLockout, clearFailures, recordFailure, verifySecret } from '../lib/auth';
import { HttpError, badRequest, notFound } from '../lib/errors';
import { withLock } from '../lib/lock';
import { toMember } from '../lib/mappers';
import type { HandlerGroup } from '../types';
import { inTx } from './util';

const normName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

export const manageHandlers = {
  async updateMember({ db, auth, params, body, now }) {
    const member = await db.user.findUnique({ where: { id: params.id ?? '' } });
    if (!member || member.familyId !== auth.familyId) throw notFound('Member not found');
    if (body.birthYear !== undefined) {
      if (member.role !== 'CHILD') throw badRequest('Birth year can only be set for kids', 'VALIDATION');
      const age = now.getFullYear() - body.birthYear;
      if (age < 4 || age > 18) throw badRequest('Kids need to be between 4 and 18 years old', 'VALIDATION');
    }
    const data = {
      ...(body.displayName !== undefined ? { displayName: body.displayName } : {}),
      ...(body.avatar !== undefined ? { avatar: body.avatar } : {}),
      ...(body.birthYear !== undefined ? { birthYear: body.birthYear } : {}),
    };
    return inTx(db, async (tx) => {
      const user = await tx.user.update({ where: { id: member.id }, data, include: { settings: true } });
      await tx.auditLog.create({
        data: { familyId: auth.familyId, actorId: auth.id, action: 'member.update', payload: JSON.stringify({ userId: member.id, ...data }) },
      });
      return toMember(user);
    });
  },

  async removeMember({ db, auth, params }) {
    const id = params.id ?? '';
    if (id === auth.id) throw badRequest("You can't remove yourself", 'CANT_REMOVE_SELF');
    // serialize with the game clock so a tick never writes to a member mid-delete
    return withLock(auth.familyId, () =>
      inTx(db, async (tx) => {
        const member = await tx.user.findUnique({ where: { id } });
        if (!member || member.familyId !== auth.familyId) throw notFound('Member not found');
        if (member.role === 'PARENT') {
          const parents = await tx.user.count({ where: { familyId: auth.familyId, role: 'PARENT' } });
          if (parents <= 1) throw badRequest('A family needs at least one parent', 'LAST_PARENT');
        }
        // every relation on User cascades (wallets, txns, chores, loans + payments, holdings, tokens…)
        await tx.user.delete({ where: { id: member.id } });
        await tx.auditLog.create({
          data: {
            familyId: auth.familyId,
            actorId: auth.id,
            action: 'member.remove',
            payload: JSON.stringify({ userId: member.id, role: member.role, displayName: member.displayName }),
          },
        });
        return { ok: true as const };
      }),
    );
  },

  async deleteFamily({ db, auth, body }) {
    const key = `pw:delete:${auth.id}`;
    if (checkLockout(key)) throw new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Too many tries. Wait a few minutes and try again.');
    const [user, family] = await Promise.all([
      db.user.findUnique({ where: { id: auth.id } }),
      db.family.findUnique({ where: { id: auth.familyId } }),
    ]);
    if (!user || !family) throw notFound('Family not found');
    if (!(await verifySecret(user.passwordHash, body.password))) {
      recordFailure(key);
      throw badRequest('That password is not right', 'WRONG_PASSWORD');
    }
    clearFailures(key);
    if (normName(body.confirmName) !== normName(family.name)) {
      throw badRequest('Type the family name exactly to confirm', 'CONFIRM_MISMATCH');
    }
    await withLock(auth.familyId, () => db.family.delete({ where: { id: family.id } }));
    return { ok: true as const };
  },

  async exportFamily({ db, auth, now }) {
    const familyId = auth.familyId;
    const family = await db.family.findUniqueOrThrow({ where: { id: familyId } });
    // explicit select: never hashes, tokens or secret references
    const users = await db.user.findMany({
      where: { familyId },
      orderBy: [{ role: 'desc' }, { createdAt: 'asc' }],
      select: { id: true, role: true, displayName: true, avatar: true, birthYear: true, email: true, xp: true, createdAt: true },
    });
    const userIds = users.map((u) => u.id);
    const byUser = { userId: { in: userIds } };
    const [
      childSettings, accounts, transactions, goals, chores, connections, wallets, virtualTxns, loans,
      creditEvents, holdings, snapshots, budgets, lessonProgress, achievements, kidGoals, notifications, storeItems,
    ] = await Promise.all([
      db.childSettings.findMany({ where: byUser }),
      db.financialAccount.findMany({ where: { familyId }, orderBy: { createdAt: 'asc' } }),
      db.transaction.findMany({ where: { familyId }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] }),
      db.savingsGoal.findMany({ where: { familyId }, orderBy: { createdAt: 'asc' } }),
      db.chore.findMany({ where: { familyId }, orderBy: { createdAt: 'asc' } }),
      db.bankConnection.findMany({ where: { familyId }, select: { id: true, provider: true, status: true, createdAt: true, updatedAt: true } }),
      db.wallet.findMany({ where: byUser }),
      db.virtualTxn.findMany({ where: byUser, orderBy: { createdAt: 'asc' } }),
      db.loan.findMany({ where: { borrowerId: { in: userIds } }, include: { payments: { orderBy: { dueMonth: 'asc' } } }, orderBy: { createdAt: 'asc' } }),
      db.creditEvent.findMany({ where: byUser, orderBy: { createdAt: 'asc' } }),
      db.holding.findMany({ where: byUser }),
      db.monthSnapshot.findMany({ where: byUser, orderBy: { gameMonth: 'asc' } }),
      db.budgetPlan.findMany({ where: byUser, orderBy: { gameMonth: 'asc' } }),
      db.lessonProgress.findMany({ where: byUser, orderBy: { completedAt: 'asc' } }),
      db.achievementUnlock.findMany({ where: byUser, orderBy: { unlockedAt: 'asc' } }),
      db.kidGoal.findMany({ where: byUser, orderBy: { createdAt: 'asc' } }),
      db.notification.findMany({ where: byUser, orderBy: { createdAt: 'asc' } }),
      db.storeItem.findMany({ where: { familyId }, orderBy: { createdAt: 'asc' } }),
    ]);
    const parseJson = (s: string | null) => {
      if (s == null) return null;
      try { return JSON.parse(s) as unknown; } catch { return s; }
    };
    await db.auditLog.create({ data: { familyId, actorId: auth.id, action: 'family.export', payload: null } });
    // JSON round-trip turns Dates into ISO strings
    const data = JSON.parse(JSON.stringify({
      family: {
        id: family.id, name: family.name, currency: family.currency, joinCode: family.joinCode,
        gameClockMode: family.gameClockMode, gameMonth: family.gameMonth, lastCheckInAt: family.lastCheckInAt,
        allowanceDay: family.allowanceDay, timeZone: family.timeZone, createdAt: family.createdAt,
      },
      // emails only belong to parents (kids sign in with a PIN)
      members: users.map((u) => ({ ...u, email: u.role === 'PARENT' ? u.email : null })),
      childSettings: childSettings.map((s) => ({ ...s, visibleFeatures: parseJson(s.visibleFeatures), approvalRules: parseJson(s.approvalRules) })),
      accounts: accounts.map(({ externalId: _e, ...a }) => a),
      transactions: transactions.map(({ externalId: _e, prevCategory: _p, ...t }) => t),
      goals,
      chores,
      bankConnections: connections,
      wallets,
      virtualTxns: virtualTxns.map((t) => ({ ...t, payload: parseJson(t.payload) })),
      loans,
      creditEvents,
      holdings,
      monthSnapshots: snapshots,
      budgets: budgets.map((b) => ({ ...b, items: parseJson(b.items) })),
      lessonProgress,
      achievements,
      kidGoals,
      storeItems,
      notifications: notifications.map(({ pushedAt: _p, ...n }) => n),
    })) as Record<string, unknown>;
    return { exportedAt: now.toISOString(), version: 1 as const, data };
  },
} satisfies HandlerGroup<'updateMember' | 'removeMember' | 'deleteFamily' | 'exportFamily'>;
