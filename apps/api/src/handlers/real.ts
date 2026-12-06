import * as finance from '@familydream/finance';
import { LIABILITY_TYPES, type AccountType } from '@familydream/schemas';
import type { Tx } from '../db';
import { badRequest, notFound } from '../lib/errors';
import { toAccount, toGoal, toTransaction } from '../lib/mappers';
import type { HandlerGroup } from '../types';
import { inTx } from './util';

export const isLiability = (t: string) => LIABILITY_TYPES.includes(t as AccountType);

/** how a transaction changes its account balance (liabilities store the amount owed) */
export const balanceDelta = (accountType: string, amountCents: number) => (isLiability(accountType) ? -amountCents : amountCents);

const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export async function ownedAccount(db: Tx, familyId: string, id: string) {
  const a = await db.financialAccount.findUnique({ where: { id } });
  if (!a || a.familyId !== familyId) throw notFound('Account not found');
  return a;
}

async function checkLinkedAccount(db: Tx, familyId: string, id: string | null | undefined) {
  if (id) await ownedAccount(db, familyId, id).catch(() => {
    throw badRequest('Linked account not found', 'VALIDATION');
  });
}

export const realHandlers = {
  async realDashboard({ db, auth, now }) {
    const familyId = auth.familyId;
    const [accounts, goals, recent] = await Promise.all([
      db.financialAccount.findMany({ where: { familyId }, orderBy: { createdAt: 'asc' } }),
      db.savingsGoal.findMany({ where: { familyId }, orderBy: { createdAt: 'asc' } }),
      db.transaction.findMany({ where: { familyId }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 10 }),
    ]);
    const nw = finance.netWorth(accounts.map((a) => ({ balance: a.balanceCents, isLiability: isLiability(a.type) })));

    const months: string[] = [];
    for (let i = 5; i >= 0; i--) months.push(ym(new Date(now.getFullYear(), now.getMonth() - i, 1)));
    const txns = await db.transaction.findMany({
      where: { familyId, date: { gte: `${months[0]}-01` } },
      select: { date: true, amountCents: true, category: true },
    });
    const byMonth = new Map<string, { amount: number; category: string }[]>(months.map((m) => [m, []]));
    for (const t of txns) byMonth.get(t.date.slice(0, 7))?.push({ amount: t.amountCents, category: t.category });
    const summaries = months.map((m) => ({ month: m, s: finance.summarizeCashFlow(byMonth.get(m) ?? []) }));
    const current = summaries[summaries.length - 1]!.s;

    return {
      assetsCents: nw.assets,
      liabilitiesCents: nw.liabilities,
      netWorthCents: nw.netWorth,
      monthIncomeCents: current.income,
      monthSpendingCents: current.spending,
      spendingByCategory: current.byCategory.map((c) => ({ category: c.category, amount: c.amount })),
      cashFlowHistory: summaries.map(({ month, s }) => ({ month, income: s.income, spending: s.spending })),
      accounts: accounts.map(toAccount),
      goals: goals.map(toGoal),
      recentTransactions: recent.map(toTransaction),
    };
  },

  async listAccounts({ db, auth }) {
    const rows = await db.financialAccount.findMany({ where: { familyId: auth.familyId }, orderBy: { createdAt: 'asc' } });
    return rows.map(toAccount);
  },

  async createAccount({ db, auth, body }) {
    const row = await db.financialAccount.create({ data: { ...body, familyId: auth.familyId, source: 'MANUAL' } });
    return toAccount(row);
  },

  async updateAccount({ db, auth, params, body }) {
    await ownedAccount(db, auth.familyId, params.id ?? '');
    const row = await db.financialAccount.update({ where: { id: params.id }, data: body });
    return toAccount(row);
  },

  async deleteAccount({ db, auth, params }) {
    await ownedAccount(db, auth.familyId, params.id ?? '');
    await inTx(db, async (tx) => {
      await tx.savingsGoal.updateMany({ where: { linkedAccountId: params.id }, data: { linkedAccountId: null } });
      await tx.financialAccount.delete({ where: { id: params.id } });
    });
    return { ok: true as const };
  },

  async listTransactions({ db, auth, query }) {
    if (query.accountId) await ownedAccount(db, auth.familyId, query.accountId);
    const rows = await db.transaction.findMany({
      where: { familyId: auth.familyId, ...(query.accountId ? { accountId: query.accountId } : {}) },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: query.limit ?? 100,
    });
    return rows.map(toTransaction);
  },

  async createTransaction({ db, auth, body }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date)) throw badRequest('date must be YYYY-MM-DD', 'VALIDATION');
    const account = await ownedAccount(db, auth.familyId, body.accountId);
    const row = await inTx(db, async (tx) => {
      const t = await tx.transaction.create({ data: { ...body, familyId: auth.familyId, source: 'MANUAL' } });
      await tx.financialAccount.update({ where: { id: account.id }, data: { balanceCents: { increment: balanceDelta(account.type, body.amountCents) } } });
      return t;
    });
    return toTransaction(row);
  },

  async deleteTransaction({ db, auth, params }) {
    await inTx(db, async (tx) => {
      // read inside the transaction so a concurrent edit/delete can't make us reverse a stale amount
      const t = await tx.transaction.findUnique({ where: { id: params.id ?? '' }, include: { account: true } });
      if (!t || t.familyId !== auth.familyId) throw notFound('Transaction not found');
      await tx.transaction.delete({ where: { id: t.id } });
      await tx.financialAccount.update({ where: { id: t.accountId }, data: { balanceCents: { decrement: balanceDelta(t.account.type, t.amountCents) } } });
    });
    return { ok: true as const };
  },

  async listGoals({ db, auth }) {
    const rows = await db.savingsGoal.findMany({ where: { familyId: auth.familyId }, orderBy: { createdAt: 'asc' } });
    return rows.map(toGoal);
  },

  async createGoal({ db, auth, body }) {
    await checkLinkedAccount(db, auth.familyId, body.linkedAccountId);
    const row = await db.savingsGoal.create({ data: { ...body, familyId: auth.familyId } });
    return toGoal(row);
  },

  async updateGoal({ db, auth, params, body }) {
    const g = await db.savingsGoal.findUnique({ where: { id: params.id ?? '' } });
    if (!g || g.familyId !== auth.familyId) throw notFound('Goal not found');
    await checkLinkedAccount(db, auth.familyId, body.linkedAccountId);
    const row = await db.savingsGoal.update({ where: { id: g.id }, data: body });
    return toGoal(row);
  },

  async deleteGoal({ db, auth, params }) {
    const g = await db.savingsGoal.findUnique({ where: { id: params.id ?? '' } });
    if (!g || g.familyId !== auth.familyId) throw notFound('Goal not found');
    await db.savingsGoal.delete({ where: { id: g.id } });
    return { ok: true as const };
  },
} satisfies HandlerGroup<
  | 'realDashboard'
  | 'listAccounts'
  | 'createAccount'
  | 'updateAccount'
  | 'deleteAccount'
  | 'listTransactions'
  | 'createTransaction'
  | 'deleteTransaction'
  | 'listGoals'
  | 'createGoal'
  | 'updateGoal'
  | 'deleteGoal'
>;
