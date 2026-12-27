import { createHash, randomUUID } from 'node:crypto';
import { currencyInfo, type ImportRow } from '@familydream/schemas';
import type { Tx } from '../db';
import { currencyOf } from '../game/core';
import { badRequest, conflict, notFound } from '../lib/errors';
import { categorize } from '../real/categorize';
import { dedupeKey, parseStatement } from '../real/csv';
import type { HandlerGroup } from '../types';
import { findPairs, linkedCategory, linkPair, loadPair, suggestTransfers, unlinkPair, withPartner } from '../real/transfers';
import { balanceDelta, goalWithAccount, ownedAccount } from './real';
import { inTx } from './util';

export const MAX_IMPORT_ROWS = 5_000;

/**
 * Stable id for the n-th (1-based) row with dedupe key `key` in a file, so re-imports dedupe even if the
 * user later edits the description, and legitimately repeated rows (two identical coffees) stay distinct.
 */
export const importExternalId = (key: string, n: number) => `csv:${createHash('sha256').update(`${key}#${n}`).digest('hex').slice(0, 32)}`;

interface PlannedRow extends ImportRow {
  externalId: string | null;
}

/** parse + categorize + dedupe. Pure reads, so it can run inside or outside a transaction. */
async function planImport(db: Tx, account: { id: string; type: string; familyId: string }, csv: string): Promise<PlannedRow[]> {
  const accountId = account.id;
  const parsed = parseStatement(csv, currencyInfo(await currencyOf(db, account.familyId)));
  if (!parsed) {
    throw badRequest('Could not find a header row with Date, Description and Amount (or Debit/Credit) columns', 'BAD_CSV');
  }
  if (parsed.rows.length > MAX_IMPORT_ROWS) {
    throw badRequest(`That file has ${parsed.rows.length} rows; the limit is ${MAX_IMPORT_ROWS}. Split it into smaller files.`, 'TOO_MANY_ROWS');
  }

  const good = parsed.rows.filter((r) => !r.error);
  // occurrence number of every good row within its key, in file order
  const occurrence = new Map<string, number>();
  const planned = good.map((r) => {
    const key = dedupeKey(r.date!, r.amountCents!, r.description);
    const n = (occurrence.get(key) ?? 0) + 1;
    occurrence.set(key, n);
    return { row: r, key, n, externalId: importExternalId(key, n) };
  });
  // every id this file could have produced → its key, so an imported row whose description was edited
  // afterwards still counts toward the key it was imported under
  const idToKey = new Map(planned.map((p) => [p.externalId, p.key]));
  const dates = good.map((r) => r.date!).sort();

  const existing = good.length
    ? await db.transaction.findMany({
        where: {
          accountId,
          OR: [{ date: { gte: dates[0]!, lte: dates[dates.length - 1]! } }, { externalId: { in: [...idToKey.keys()] } }],
        },
        select: { date: true, amountCents: true, description: true, externalId: true },
      })
    : [];
  // how many copies of each key the account already holds; the n-th copy in the file is a duplicate
  // only if n <= that count (so 2 identical rows import as 2, or as 1 if the account already has 1)
  const existingCount = new Map<string, number>();
  for (const t of existing) {
    const key = (t.externalId && idToKey.get(t.externalId)) || dedupeKey(t.date, t.amountCents, t.description);
    existingCount.set(key, (existingCount.get(key) ?? 0) + 1);
  }
  const byRow = new Map(planned.map((p) => [p.row, p]));

  const rows = parsed.rows.map((r): PlannedRow => {
    if (r.error) {
      return {
        line: r.line, date: r.date ?? r.rawDate, description: r.description, amountCents: r.amountCents ?? 0,
        category: 'Other', status: 'error', message: r.error, externalId: null, transferMatch: null,
      };
    }
    const { key, n, externalId } = byRow.get(r)!;
    const base = { line: r.line, date: r.date!, description: r.description, amountCents: r.amountCents!, category: categorize(r.description, r.amountCents!, account.type), externalId, transferMatch: null };
    if (n <= (existingCount.get(key) ?? 0)) return { ...base, status: 'duplicate', message: 'Already in this account' };
    return { ...base, status: 'new', message: null };
  });
  await matchTransfers(db, account, rows);
  return rows;
}

/** find the other side of transfers and card payments among what other accounts already hold */
async function matchTransfers(db: Tx, account: { id: string; type: string; familyId: string }, rows: PlannedRow[]): Promise<void> {
  const fresh = rows.filter((r) => r.status === 'new' && r.amountCents !== 0);
  if (!fresh.length) return;
  const dates = fresh.map((r) => r.date).sort();
  const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  const others = await db.transaction.findMany({
    where: { familyId: account.familyId, accountId: { not: account.id }, transferId: null, date: { gte: shift(dates[0]!, -5), lte: shift(dates[dates.length - 1]!, 5) } },
    include: { account: { select: { name: true, type: true } } },
  });
  if (!others.length) return;
  const types = new Map([[account.id, account.type], ...others.map((o) => [o.accountId, o.account.type] as [string, string])]);
  const mine = fresh.map((r, i) => ({ id: `new:${i}`, accountId: account.id, date: r.date, amountCents: r.amountCents, category: r.category as string, description: r.description }));
  const isNew = (s: { id: string }) => s.id.startsWith('new:');
  // exactly one new side: two rows that were already there are a suggestion, not this import's business
  for (const { from, to } of findPairs([...mine, ...others], (id) => types.get(id) ?? '', (a, b) => isNew(a) !== isNew(b))) {
    const [own, other] = isNew(from) ? [from, to] : [to, from];
    const row = fresh[Number(own.id.slice(4))]!;
    const o = others.find((x) => x.id === other.id)!;
    row.category = linkedCategory(types.get(to.accountId)!);
    row.transferMatch = { transactionId: o.id, accountId: o.accountId, accountName: o.account.name, date: o.date, description: o.description };
  }
}

const strip = ({ externalId: _x, ...row }: PlannedRow): ImportRow => row;

export const realExtraHandlers = {
  async updateTransaction({ db, auth, params, body }) {
    if (body.date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) throw badRequest('date must be YYYY-MM-DD', 'VALIDATION');
    const row = await inTx(db, async (tx) => {
      // read the old row inside the transaction so concurrent edits can't both reverse the same old effect
      const old = await tx.transaction.findUnique({ where: { id: params.id ?? '' }, include: { account: true } });
      if (!old || old.familyId !== auth.familyId) throw notFound('Transaction not found');
      const target = body.accountId && body.accountId !== old.accountId ? await ownedAccount(tx, auth.familyId, body.accountId) : old.account;
      const amountCents = body.amountCents ?? old.amountCents;
      if (old.transferId && (target.id !== old.accountId || amountCents !== old.amountCents || (body.category ?? old.category) !== old.category)) {
        throw conflict('This is one side of a transfer. Unlink it first to change the amount, account or category.', 'LINKED_TRANSFER');
      }
      // reverse the old effect, then apply the new one (possibly on a different account)
      await tx.financialAccount.update({ where: { id: old.accountId }, data: { balanceCents: { decrement: balanceDelta(old.account.type, old.amountCents) } } });
      await tx.financialAccount.update({ where: { id: target.id }, data: { balanceCents: { increment: balanceDelta(target.type, amountCents) } } });
      return tx.transaction.update({
        where: { id: old.id },
        data: {
          accountId: target.id,
          amountCents,
          ...(body.date !== undefined ? { date: body.date } : {}),
          ...(body.category !== undefined ? { category: body.category } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
        },
      });
    });
    return withPartner(db, row);
  },

  async createTransfer({ db, auth, body }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date)) throw badRequest('date must be YYYY-MM-DD', 'VALIDATION');
    if (body.fromAccountId === body.toAccountId) throw badRequest('Pick two different accounts', 'NOT_A_TRANSFER');
    return inTx(db, async (tx) => {
      const from = await ownedAccount(tx, auth.familyId, body.fromAccountId);
      const to = await ownedAccount(tx, auth.familyId, body.toAccountId);
      const transferId = randomUUID();
      const sides = [
        { account: from, amountCents: -body.amountCents, description: body.description || `Transfer to ${to.name}` },
        { account: to, amountCents: body.amountCents, description: body.description || `Transfer from ${from.name}` },
      ];
      for (const s of sides) {
        await tx.transaction.create({
          data: {
            familyId: auth.familyId, accountId: s.account.id, date: body.date, amountCents: s.amountCents,
            category: linkedCategory(to.type), description: s.description, source: 'MANUAL', transferId,
          },
        });
        await tx.financialAccount.update({ where: { id: s.account.id }, data: { balanceCents: { increment: balanceDelta(s.account.type, s.amountCents) } } });
      }
      return loadPair(tx, transferId);
    });
  },

  async transferSuggestions({ db, auth, now }) {
    return suggestTransfers(db, auth.familyId, new Date(now.getTime() - 190 * 86_400_000).toISOString().slice(0, 10));
  },

  async linkTransfer({ db, auth, body }) {
    return inTx(db, (tx) => linkPair(tx, auth.familyId, body.transactionIds));
  },

  async unlinkTransfer({ db, auth, body }) {
    await inTx(db, async (tx) => {
      const t = await tx.transaction.findUnique({ where: { id: body.transactionId } });
      if (!t || t.familyId !== auth.familyId) throw notFound('Transaction not found');
      if (!t.transferId) throw conflict('This transaction is not linked', 'NOT_LINKED');
      await unlinkPair(tx, t.transferId);
    });
    return { ok: true as const };
  },

  async importTransactions({ db, auth, body }) {
    const account = await ownedAccount(db, auth.familyId, body.accountId);
    const summarize = (rows: PlannedRow[], imported: number) => ({
      dryRun: body.dryRun,
      imported,
      duplicates: rows.filter((r) => r.status === 'duplicate').length,
      errors: rows.filter((r) => r.status === 'error').length,
      rows: rows.map(strip),
    });

    if (body.dryRun) return summarize(await planImport(db, account, body.csv), 0);

    return inTx(db, async (tx) => {
      // re-plan inside the transaction so a concurrent import can't double-insert
      const rows = await planImport(tx, account, body.csv);
      const fresh = rows.filter((r) => r.status === 'new');
      if (fresh.length) {
        const linked = fresh.map((r) => ({ r, transferId: r.transferMatch ? randomUUID() : null }));
        await tx.transaction.createMany({
          data: linked.map(({ r, transferId }) => ({
            transferId, prevCategory: transferId ? categorize(r.description, r.amountCents, account.type) : null,
            familyId: auth.familyId, accountId: account.id, date: r.date, amountCents: r.amountCents,
            category: r.category, description: r.description, source: 'MANUAL', externalId: r.externalId,
          })),
        });
        for (const { r, transferId } of linked) {
          if (!transferId || !r.transferMatch) continue;
          const other = await tx.transaction.findUniqueOrThrow({ where: { id: r.transferMatch.transactionId } });
          await tx.transaction.update({ where: { id: other.id }, data: { transferId, prevCategory: other.category, category: r.category } });
        }
        // each row is capped at MAX_AMOUNT_CENTS and there are at most MAX_IMPORT_ROWS, so the sum stays exact;
        // still refuse a result that a JS number can't represent exactly
        const delta = fresh.reduce((s, r) => s + balanceDelta(account.type, r.amountCents), 0);
        const current = await tx.financialAccount.findUniqueOrThrow({ where: { id: account.id }, select: { balanceCents: true } });
        if (!Number.isSafeInteger(current.balanceCents + delta)) throw badRequest('That import would push the account balance out of range', 'AMOUNT_OUT_OF_RANGE');
        await tx.financialAccount.update({ where: { id: account.id }, data: { balanceCents: { increment: delta } } });
      }
      return summarize(rows, fresh.length);
    });
  },

  async contributeToGoal({ db, auth, params, body }) {
    const g = await db.savingsGoal.findUnique({ where: { id: params.id ?? '' } });
    if (!g || g.familyId !== auth.familyId) throw notFound('Goal not found');
    // conditional update keeps the "never below zero" check atomic
    const { count } = await db.savingsGoal.updateMany({
      where: { id: g.id, ...(body.amountCents < 0 ? { savedCents: { gte: -body.amountCents } } : {}) },
      data: { savedCents: { increment: body.amountCents } },
    });
    if (!count) throw badRequest("You can't withdraw more than has been saved toward this goal", 'GOAL_UNDERFLOW');
    return goalWithAccount(db, await db.savingsGoal.findUniqueOrThrow({ where: { id: g.id } }));
  },
} satisfies HandlerGroup<
  'updateTransaction' | 'importTransactions' | 'contributeToGoal' | 'createTransfer' | 'transferSuggestions' | 'linkTransfer' | 'unlinkTransfer'
>;
