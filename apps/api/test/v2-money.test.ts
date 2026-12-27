import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findPairs, type Side } from '../src/real/transfers';
import { call, kidToken, parentToken, setupApp, type TestCtx } from './helpers';

let t: TestCtx;
let parent: string;
const today = new Date();
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const date = iso(today);
beforeAll(async () => {
  t = await setupApp();
  parent = await parentToken(t.app);
});
afterAll(() => t.close());

const flow = async () => {
  const d = (await call(t.app, 'realDashboard', { token: parent })).json;
  return { income: d.monthIncomeCents, spending: d.monthSpendingCents, netWorth: d.netWorthCents };
};
const account = async (type: string, name: string, balanceCents = 100_000) =>
  (await call(t.app, 'createAccount', { token: parent, body: { type, name, institution: null, balanceCents, apr: null, minPaymentCents: null, creditLimitCents: null } })).json.id as string;
const balance = async (id: string) => (await t.db.financialAccount.findUniqueOrThrow({ where: { id } })).balanceCents;
const add = async (accountId: string, amountCents: number, category: string, description: string, on = date) =>
  (await call(t.app, 'createTransaction', { token: parent, body: { accountId, date: on, amountCents, category, description } })).json;
const importCsv = (accountId: string, rows: string[], dryRun = false) =>
  call(t.app, 'importTransactions', { token: parent, body: { accountId, dryRun, csv: ['Date,Description,Amount', ...rows].join('\n') } });

describe('moving money between own accounts is neither income nor spending', () => {
  it('a $500 move to savings, imported from both banks', async () => {
    const [chk, sav] = [await account('CHECKING', 'Chk A'), await account('SAVINGS', 'Sav A')];
    const before = await flow();
    await importCsv(chk, [`${date},Online transfer to savings,-500.00`]);
    // even before the other side is known
    expect(await flow()).toMatchObject({ income: before.income, spending: before.spending });
    const dry = await importCsv(sav, [`${date},Deposit from checking,500.00`], true);
    expect(dry.json.rows[0]).toMatchObject({ category: 'Transfer', transferMatch: { accountId: chk, accountName: 'Chk A' } });
    const done = await importCsv(sav, [`${date},Deposit from checking,500.00`]);
    expect(done.json.imported).toBe(1);
    expect(await flow()).toEqual(before);
    const rows = await t.db.transaction.findMany({ where: { accountId: { in: [chk, sav] } } });
    expect(rows[0]!.transferId).toBeTruthy();
    expect(rows[0]!.transferId).toBe(rows[1]!.transferId);
    expect(await balance(chk)).toBe(50_000);
    expect(await balance(sav)).toBe(150_000);
    // a second import of the same file changes nothing
    expect((await importCsv(sav, [`${date},Deposit from checking,500.00`])).json).toMatchObject({ imported: 0, duplicates: 1 });
  });

  it('a $300 credit card payment, in either import order', async () => {
    for (const order of ['checking first', 'card first']) {
      const [chk, card] = [await account('CHECKING', `Chk ${order}`), await account('CREDIT_CARD', `Card ${order}`)];
      const before = await flow();
      const out = () => importCsv(chk, [`${date},REWARDS VISA PAYMENT AUTOPAY,-300.00`]);
      const into = () => importCsv(card, [`${date},PAYMENT THANK YOU,300.00`]);
      if (order === 'checking first') { await out(); await into(); } else { await into(); await out(); }
      expect(await flow(), order).toEqual(before);
      expect(await balance(card)).toBe(70_000);
    }
  });

  it('a transfer entered by hand moves both balances; deleting both sides puts them back', async () => {
    const [chk, sav] = [await account('CHECKING', 'Chk B'), await account('SAVINGS', 'Sav B')];
    const before = await flow();
    const r = await call(t.app, 'createTransfer', { token: parent, body: { fromAccountId: chk, toAccountId: sav, amountCents: 2_500, date } });
    expect(r.json.from).toMatchObject({ accountId: chk, amountCents: -2_500, transferAccountId: sav, description: 'Transfer to Sav B' });
    expect(r.json.to).toMatchObject({ accountId: sav, amountCents: 2_500, transferAccountId: chk });
    expect(await flow()).toEqual(before);
    expect([await balance(chk), await balance(sav)]).toEqual([97_500, 102_500]);

    const edit = await call(t.app, 'updateTransaction', { token: parent, params: { id: r.json.from.id }, body: { amountCents: -9 } });
    expect(edit.json.error).toBe('LINKED_TRANSFER');
    expect((await call(t.app, 'updateTransaction', { token: parent, params: { id: r.json.from.id }, body: { description: 'Rainy day' } })).json).toMatchObject({ description: 'Rainy day', transferAccountId: sav });

    await call(t.app, 'deleteTransaction', { token: parent, params: { id: r.json.from.id }, query: { both: 'true' } });
    expect([await balance(chk), await balance(sav)]).toEqual([100_000, 100_000]);
    expect(await t.db.transaction.count({ where: { accountId: { in: [chk, sav] } } })).toBe(0);
  });

  it('paying down a loan still counts as spending, but never as income', async () => {
    const [chk, loan] = [await account('CHECKING', 'Chk C'), await account('LOAN', 'Boat loan')];
    const before = await flow();
    await call(t.app, 'createTransfer', { token: parent, body: { fromAccountId: chk, toAccountId: loan, amountCents: 4_000, date } });
    const after = await flow();
    expect(after.income).toBe(before.income);
    expect(after.spending).toBe(before.spending + 4_000);
    expect(after.netWorth).toBe(before.netWorth);
  });

  it('link → unlink restores the categories; bad pairs are refused', async () => {
    const [chk, sav] = [await account('CHECKING', 'Chk D'), await account('SAVINGS', 'Sav D')];
    const a = await add(chk, -7_700, 'Savings', 'To rainy day fund');
    const b = await add(sav, 7_700, 'Income', 'Rainy day');
    const before = await flow();
    const s = (await call(t.app, 'transferSuggestions', { token: parent })).json;
    expect(s.some((x: { from: { id: string }; to: { id: string } }) => x.from.id === a.id && x.to.id === b.id)).toBe(true);
    await call(t.app, 'linkTransfer', { token: parent, body: { transactionIds: [a.id, b.id] } });
    expect(await flow()).toMatchObject({ income: before.income - 7_700, spending: before.spending - 7_700 });
    await call(t.app, 'unlinkTransfer', { token: parent, body: { transactionId: b.id } });
    expect(await flow()).toEqual(before);

    const c = await add(sav, 7_701, 'Income', 'Off by a cent');
    const d = await add(chk, 7_700, 'Income', 'Same account');
    expect((await call(t.app, 'linkTransfer', { token: parent, body: { transactionIds: [a.id, c.id] } })).json.error).toBe('NOT_A_TRANSFER');
    expect((await call(t.app, 'linkTransfer', { token: parent, body: { transactionIds: [a.id, d.id] } })).json.error).toBe('NOT_A_TRANSFER');
    const kid = await kidToken(t.app, t.ids.mia, '1234');
    expect((await call(t.app, 'transferSuggestions', { token: kid })).status).toBe(403);
  });

  it('deleting an account leaves the other side as a transfer, not as income', async () => {
    const [chk, sav] = [await account('CHECKING', 'Chk E'), await account('SAVINGS', 'Sav E')];
    const before = await flow();
    await call(t.app, 'createTransfer', { token: parent, body: { fromAccountId: chk, toAccountId: sav, amountCents: 6_000, date } });
    await call(t.app, 'deleteAccount', { token: parent, params: { id: chk } });
    expect(await flow()).toMatchObject({ income: before.income, spending: before.spending });
  });

  it('does not mistake a paycheck, a payment to a person or far-apart dates for a transfer', () => {
    const side = (id: string, accountId: string, amountCents: number, description: string, category = 'Other', on = '2026-12-10'): Side => ({ id, accountId, amountCents, description, category, date: on });
    const type = (id: string) => (id === 'chk' ? 'CHECKING' : 'SAVINGS');
    expect(findPairs([side('1', 'chk', -500, 'Rent payment'), side('2', 'sav', 500, 'ACME payroll', 'Income')], type)).toHaveLength(0);
    expect(findPairs([side('1', 'chk', -500, 'Zelle transfer to John'), side('2', 'sav', 500, 'Gift', 'Income')], type)).toHaveLength(0);
    expect(findPairs([side('1', 'chk', -500, 'Transfer to savings', 'Transfer', '2026-12-01'), side('2', 'sav', 500, 'Deposit', 'Income')], type)).toHaveLength(0);
    // two equal transfers: each side is used once
    expect(findPairs([side('1', 'chk', -500, 'Transfer to savings'), side('2', 'chk', -500, 'Transfer to savings'), side('3', 'sav', 500, 'Deposit')], type)).toHaveLength(1);
  });
});

describe('real goals show what is really in the account', () => {
  it('reports the linked balance and what all goals on it claim', async () => {
    const sav = await account('SAVINGS', 'Goal account', 10_000);
    const mk = (name: string, savedCents: number) =>
      call(t.app, 'createGoal', { token: parent, body: { name, emoji: '🎯', targetCents: 50_000, savedCents, targetDate: null, linkedAccountId: sav } });
    expect((await mk('One', 7_000)).json).toMatchObject({ linkedBalanceCents: 10_000, linkedGoalsCents: 7_000 });
    expect((await mk('Two', 5_000)).json).toMatchObject({ linkedBalanceCents: 10_000, linkedGoalsCents: 12_000 });
    const list = (await call(t.app, 'listGoals', { token: parent })).json;
    expect(list.find((g: { name: string }) => g.name === 'One').linkedGoalsCents).toBe(12_000);
    expect(list.find((g: { name: string }) => g.name === 'Summer trip')).toMatchObject({ linkedBalanceCents: null, linkedGoalsCents: null });
  });
});
