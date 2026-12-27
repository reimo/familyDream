import { randomUUID } from 'node:crypto';
import type { Transaction, TransferSuggestion } from '@familydream/schemas';
import type { Tx } from '../db';
import type * as P from '../generated/prisma/client';
import { badRequest, conflict, notFound } from '../lib/errors';
import { toTransaction } from '../lib/mappers';
import { looksLikeEarnings, looksLikeTransfer } from './categorize';

/**
 * A move between two of the family's own accounts is two transactions sharing a `transferId`: money out of
 * one, the same money into the other. It is neither income nor spending. The exception is paying down a loan
 * or mortgage: the purchase was never recorded as spending, so the money out still counts.
 */
export const isInstalmentDebt = (accountType: string) => accountType === 'LOAN' || accountType === 'MORTGAGE';

/** how many days apart banks may post the two sides */
const MAX_DAYS_APART = 5;
const dayDiff = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;

export interface Side {
  id: string;
  accountId: string;
  date: string;
  amountCents: number;
  category: string;
  description: string;
}

/** is money out `from` + money in `to` probably one move between own accounts? */
export function isLikelyPair(from: Side, to: Side, typeOf: (accountId: string) => string): boolean {
  if (from.accountId === to.accountId || from.amountCents >= 0 || from.amountCents !== -to.amountCents) return false;
  if (dayDiff(from.date, to.date) > MAX_DAYS_APART) return false;
  if (looksLikeEarnings(to.description)) return false; // a paycheck that happens to equal a bill
  if ([from, to].some((s) => s.category === 'Transfer' || looksLikeTransfer(s.description))) return true;
  return (from.category === 'Debt Payment' || from.category === 'Savings') && !['CHECKING', 'CASH'].includes(typeOf(to.accountId));
}

/** pair every side with at most one other, closest dates first */
export function findPairs(sides: Side[], typeOf: (accountId: string) => string, accept: (from: Side, to: Side) => boolean = () => true): { from: Side; to: Side }[] {
  const ins = new Map<number, Side[]>();
  for (const s of sides) if (s.amountCents > 0) ins.set(s.amountCents, [...(ins.get(s.amountCents) ?? []), s]);
  const candidates = sides
    .filter((s) => s.amountCents < 0)
    .flatMap((from) => (ins.get(-from.amountCents) ?? []).filter((to) => accept(from, to) && isLikelyPair(from, to, typeOf)).map((to) => ({ from, to, days: dayDiff(from.date, to.date) })))
    .sort((a, b) => a.days - b.days);
  const used = new Set<string>();
  return candidates.filter(({ from, to }) => {
    if (used.has(from.id) || used.has(to.id)) return false;
    used.add(from.id).add(to.id);
    return true;
  });
}

export const linkedCategory = (toAccountType: string) => (isInstalmentDebt(toAccountType) ? 'Debt Payment' : 'Transfer');

/** rows → DTOs that also name the account on the other side of a transfer */
export async function withPartners(db: Tx, rows: P.Transaction[]): Promise<Transaction[]> {
  const ids = [...new Set(rows.map((r) => r.transferId).filter((x): x is string => !!x))];
  const sides = ids.length ? await db.transaction.findMany({ where: { transferId: { in: ids } }, select: { id: true, transferId: true, accountId: true } }) : [];
  return rows.map((r) => toTransaction(r, sides.find((s) => s.transferId === r.transferId && s.id !== r.id)?.accountId ?? null));
}
export const withPartner = async (db: Tx, row: P.Transaction): Promise<Transaction> => (await withPartners(db, [row]))[0]!;

/** what counts as income and spending, for finance.summarizeCashFlow */
export async function cashFlowItems(db: Tx, familyId: string, fromDate: string): Promise<{ date: string; amount: number; category: string }[]> {
  const rows = await db.transaction.findMany({
    where: { familyId, date: { gte: fromDate } },
    select: { id: true, date: true, amountCents: true, category: true, transferId: true },
  });
  const ids = [...new Set(rows.map((r) => r.transferId).filter((x): x is string => !!x))];
  // the side receiving the money may fall outside the date range, so look it up separately
  const receivers = ids.length
    ? await db.transaction.findMany({ where: { transferId: { in: ids }, amountCents: { gt: 0 } }, select: { transferId: true, account: { select: { type: true } } } })
    : [];
  const paysLoan = new Set(receivers.filter((r) => isInstalmentDebt(r.account.type)).map((r) => r.transferId));
  return rows
    .filter((r) => {
      if (r.transferId) return r.amountCents < 0 && paysLoan.has(r.transferId);
      if (r.category === 'Transfer') return false;
      // money arriving on a card or loan as a payment is not income
      return !(r.amountCents > 0 && r.category === 'Debt Payment');
    })
    .map((r) => ({ date: r.date, amount: r.amountCents, category: r.category }));
}

/** unlinked transactions since `fromDate` that look like two sides of one move */
export async function suggestTransfers(db: Tx, familyId: string, fromDate: string): Promise<TransferSuggestion[]> {
  const [rows, accounts] = await Promise.all([
    db.transaction.findMany({ where: { familyId, transferId: null, date: { gte: fromDate } } }),
    db.financialAccount.findMany({ where: { familyId }, select: { id: true, type: true } }),
  ]);
  const types = new Map(accounts.map((a) => [a.id, a.type]));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return findPairs(rows, (id) => types.get(id) ?? '')
    .sort((a, b) => b.from.date.localeCompare(a.from.date))
    .slice(0, 50)
    .map(({ from, to }) => ({ from: toTransaction(byId.get(from.id)!), to: toTransaction(byId.get(to.id)!) }));
}

export async function linkPair(tx: Tx, familyId: string, ids: string[]): Promise<TransferSuggestion> {
  const rows = await tx.transaction.findMany({ where: { id: { in: ids }, familyId }, include: { account: { select: { type: true } } } });
  const from = rows.find((r) => r.amountCents < 0);
  const to = rows.find((r) => r.amountCents > 0);
  if (rows.length !== 2) throw notFound('Transaction not found');
  if (rows.some((r) => r.transferId)) throw conflict('One of these is already linked to another transaction', 'ALREADY_LINKED');
  if (!from || !to || from.amountCents !== -to.amountCents) throw badRequest('Both sides must be the same amount, one out and one in', 'NOT_A_TRANSFER');
  if (from.accountId === to.accountId) throw badRequest('A transfer needs two different accounts', 'NOT_A_TRANSFER');
  const transferId = randomUUID();
  const category = linkedCategory(to.account.type);
  for (const r of [from, to]) await tx.transaction.update({ where: { id: r.id }, data: { transferId, prevCategory: r.category, category } });
  return loadPair(tx, transferId);
}

export async function loadPair(tx: Tx, transferId: string): Promise<TransferSuggestion> {
  const pair = await withPartners(tx, await tx.transaction.findMany({ where: { transferId } }));
  return { from: pair.find((r) => r.amountCents < 0)!, to: pair.find((r) => r.amountCents > 0)! };
}

/** forget the link and give each side its old category back */
export async function unlinkPair(tx: Tx, transferId: string): Promise<void> {
  for (const r of await tx.transaction.findMany({ where: { transferId } })) {
    await tx.transaction.update({ where: { id: r.id }, data: { transferId: null, prevCategory: null, category: r.prevCategory ?? r.category } });
  }
}
