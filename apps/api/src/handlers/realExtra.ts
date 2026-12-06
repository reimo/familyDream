import { createHash } from 'node:crypto';
import type { ImportRow } from '@familydream/schemas';
import type { Tx } from '../db';
import { badRequest, notFound } from '../lib/errors';
import { toGoal, toTransaction } from '../lib/mappers';
import { categorize } from '../real/categorize';
import { dedupeKey, parseStatement } from '../real/csv';
import type { HandlerGroup } from '../types';
import { balanceDelta, ownedAccount } from './real';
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
async function planImport(db: Tx, accountId: string, csv: string): Promise<PlannedRow[]> {
  const parsed = parseStatement(csv);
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

  return parsed.rows.map((r): PlannedRow => {
    if (r.error) {
      return {
        line: r.line, date: r.date ?? r.rawDate, description: r.description, amountCents: r.amountCents ?? 0,
        category: 'Other', status: 'error', message: r.error, externalId: null,
      };
    }
    const { key, n, externalId } = byRow.get(r)!;
    const base = { line: r.line, date: r.date!, description: r.description, amountCents: r.amountCents!, category: categorize(r.description, r.amountCents!), externalId };
    if (n <= (existingCount.get(key) ?? 0)) return { ...base, status: 'duplicate', message: 'Already in this account' };
    return { ...base, status: 'new', message: null };
  });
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
    return toTransaction(row);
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

    if (body.dryRun) return summarize(await planImport(db, account.id, body.csv), 0);

    return inTx(db, async (tx) => {
      // re-plan inside the transaction so a concurrent import can't double-insert
      const rows = await planImport(tx, account.id, body.csv);
      const fresh = rows.filter((r) => r.status === 'new');
      if (fresh.length) {
        await tx.transaction.createMany({
          data: fresh.map((r) => ({
            familyId: auth.familyId, accountId: account.id, date: r.date, amountCents: r.amountCents,
            category: r.category, description: r.description, source: 'MANUAL', externalId: r.externalId,
          })),
        });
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
    return toGoal(await db.savingsGoal.findUniqueOrThrow({ where: { id: g.id } }));
  },
} satisfies HandlerGroup<'updateTransaction' | 'importTransactions' | 'contributeToGoal'>;
