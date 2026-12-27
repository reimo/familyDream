import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { categorize } from '../src/real/categorize';
import { decimalCommaHint, parseAmountCents, parseCsv, parseDate, parseStatement } from '../src/real/csv';
import { call, kidToken, parentToken, setupApp, type TestCtx } from './helpers';

let t: TestCtx;
let parent: string;
let mia: string;
let other: string;

const acct = (type: string, name: string, balanceCents: number) => ({
  type, name, institution: null, balanceCents, apr: null, minPaymentCents: null, creditLimitCents: null,
});

async function newAccount(type: string, name: string, balanceCents: number): Promise<string> {
  const r = await call(t.app, 'createAccount', { token: parent, body: acct(type, name, balanceCents) });
  expect(r.status).toBe(200);
  return r.json.id;
}
async function balance(id: string): Promise<number> {
  const r = await call(t.app, 'listAccounts', { token: parent });
  return r.json.find((a: { id: string }) => a.id === id).balanceCents;
}

beforeAll(async () => {
  t = await setupApp();
  parent = await parentToken(t.app);
  mia = await kidToken(t.app, t.ids.mia, '1234');
  const r = await call(t.app, 'signup', {
    body: { familyName: 'The Other Family', displayName: 'Olive', email: 'olive@realextra.test', password: 'other1234' },
  });
  expect(r.status).toBe(200);
  other = r.json.accessToken;
});
afterAll(() => t.close());

describe('updateTransaction', () => {
  it('changing the amount and moving to a credit card keeps both balances right', async () => {
    const checking = await newAccount('CHECKING', 'Test checking', 100_000);
    const card = await newAccount('CREDIT_CARD', 'Test card', 50_000);

    const c = await call(t.app, 'createTransaction', {
      token: parent,
      body: { accountId: checking, date: '2026-11-01', amountCents: -2_000, category: 'Groceries', description: 'Store' },
    });
    expect(c.status).toBe(200);
    expect(await balance(checking)).toBe(98_000);

    // bigger purchase, same account
    const u1 = await call(t.app, 'updateTransaction', { token: parent, params: { id: c.json.id }, body: { amountCents: -5_000 } });
    expect(u1.status).toBe(200);
    expect(u1.json.amountCents).toBe(-5_000);
    expect(await balance(checking)).toBe(95_000);

    // move it to the credit card: checking gets the money back, card owes more
    const u2 = await call(t.app, 'updateTransaction', {
      token: parent, params: { id: c.json.id }, body: { accountId: card, description: 'Store (card)', category: 'Shopping' },
    });
    expect(u2.status).toBe(200);
    expect(u2.json).toMatchObject({ accountId: card, amountCents: -5_000, description: 'Store (card)', category: 'Shopping' });
    expect(await balance(checking)).toBe(100_000);
    expect(await balance(card)).toBe(55_000);

    // turn it into a refund on the card: owed drops below the start
    await call(t.app, 'updateTransaction', { token: parent, params: { id: c.json.id }, body: { amountCents: 1_000 } });
    expect(await balance(card)).toBe(49_000);

    // and deleting it afterwards undoes exactly that
    expect((await call(t.app, 'deleteTransaction', { token: parent, params: { id: c.json.id } })).status).toBe(200);
    expect(await balance(card)).toBe(50_000);
    expect(await balance(checking)).toBe(100_000);
  });

  it('rejects bad dates, foreign accounts, kids and other families', async () => {
    const checking = await newAccount('CHECKING', 'Edits', 0);
    const c = await call(t.app, 'createTransaction', {
      token: parent, body: { accountId: checking, date: '2026-11-02', amountCents: -100, category: 'Other', description: 'x' },
    });
    const id = c.json.id;
    expect((await call(t.app, 'updateTransaction', { token: parent, params: { id }, body: { date: '11/02/2026' } })).status).toBe(400);
    expect((await call(t.app, 'updateTransaction', { token: mia, params: { id }, body: { amountCents: -1 } })).status).toBe(403);
    expect((await call(t.app, 'updateTransaction', { token: other, params: { id }, body: { amountCents: -1 } })).status).toBe(404);
    expect((await call(t.app, 'updateTransaction', { token: parent, params: { id: 'nope' }, body: { amountCents: -1 } })).status).toBe(404);

    const foreign = await call(t.app, 'createAccount', { token: other, body: acct('CHECKING', 'Theirs', 0) });
    const r = await call(t.app, 'updateTransaction', { token: parent, params: { id }, body: { accountId: foreign.json.id } });
    expect(r.status).toBe(404);
    expect(await balance(checking)).toBe(-100); // untouched
  });
});

describe('contributeToGoal', () => {
  it('adds, withdraws, may exceed the target, but never goes below zero', async () => {
    const g = await call(t.app, 'createGoal', {
      token: parent, body: { name: 'Bike', emoji: '🚲', targetCents: 10_000, savedCents: 1_000, targetDate: null, linkedAccountId: null },
    });
    const id = g.json.id;
    let r = await call(t.app, 'contributeToGoal', { token: parent, params: { id }, body: { amountCents: 12_000 } });
    expect(r.status).toBe(200);
    expect(r.json.savedCents).toBe(13_000);
    r = await call(t.app, 'contributeToGoal', { token: parent, params: { id }, body: { amountCents: -3_000 } });
    expect(r.json.savedCents).toBe(10_000);
    r = await call(t.app, 'contributeToGoal', { token: parent, params: { id }, body: { amountCents: -10_001 } });
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('GOAL_UNDERFLOW');
    r = await call(t.app, 'contributeToGoal', { token: parent, params: { id }, body: { amountCents: -10_000 } });
    expect(r.json.savedCents).toBe(0);

    expect((await call(t.app, 'contributeToGoal', { token: parent, params: { id }, body: { amountCents: 0 } })).status).toBe(400);
    expect((await call(t.app, 'contributeToGoal', { token: mia, params: { id }, body: { amountCents: 1 } })).status).toBe(403);
    expect((await call(t.app, 'contributeToGoal', { token: other, params: { id }, body: { amountCents: 1 } })).status).toBe(404);
  });
});

describe('CSV parsing', () => {
  it('handles quotes, escaped quotes, embedded newlines, CRLF and a BOM', () => {
    const recs = parseCsv('﻿Date,Description,Amount\r\n2026-01-02,"Joe\'s ""Cafe"", Inc",-4.50\r\n2026-01-03,"two\nlines",1\r\n\r\n');
    expect(recs.map((r) => r.fields)).toEqual([
      ['Date', 'Description', 'Amount'],
      ['2026-01-02', 'Joe\'s "Cafe", Inc', '-4.50'],
      ['2026-01-03', 'two\nlines', '1'],
    ]);
    expect(recs.map((r) => r.line)).toEqual([1, 2, 3]);
    expect(parseCsv('a,b\rc,d').map((r) => r.fields)).toEqual([['a', 'b'], ['c', 'd']]);
  });

  it('parses amounts to integer cents without float drift', () => {
    expect(parseAmountCents('$1,234.56')).toBe(123_456);
    expect(parseAmountCents('(12.00)')).toBe(-1_200);
    expect(parseAmountCents('-12.00')).toBe(-1_200);
    expect(parseAmountCents('-$5')).toBe(-500);
    expect(parseAmountCents('$-5.1')).toBe(-510);
    expect(parseAmountCents('0.29')).toBe(29);
    expect(parseAmountCents('19.99')).toBe(1_999);
    expect(parseAmountCents('+7')).toBe(700);
    expect(parseAmountCents('abc')).toBeNull();
    expect(parseAmountCents('')).toBeNull();
    expect(parseAmountCents('12,345,678.90')).toBe(1_234_567_890);
    expect(parseAmountCents('1,234')).toBe(123_400);
  });

  it('rejects decimal-comma amounts instead of reading them 100x too big', () => {
    expect(parseAmountCents('12,50')).toBeNull();
    expect(parseAmountCents('1.234,56')).toBeNull();
    expect(parseAmountCents('1,2345')).toBeNull();
    expect(decimalCommaHint('12,50')).toBe('12.50');
    expect(decimalCommaHint('-1.234,56 €')).toBe('-1234.56');
    expect(decimalCommaHint('1,234.56')).toBeNull();
    const p = parseStatement('Date,Description,Amount\n2026-01-02,Cafe,"12,50"\n2026-01-03,Shop,"-1.234,56"\n2026-01-04,Big,"1,234.00"\n')!;
    expect(p.rows.map((r) => [r.amountCents, r.error])).toEqual([
      [null, 'Amount "12,50" looks like a decimal comma — use a dot (12.50)'],
      [null, 'Amount "-1.234,56" looks like a decimal comma — use a dot (-1234.56)'],
      [123_400, null],
    ]);
    const dc = parseStatement('Date,Description,Debit,Credit\n2026-01-02,Cafe,"4,50",\n')!;
    expect(dc.rows[0]!.error).toBe('Debit "4,50" looks like a decimal comma — use a dot (4.50)');
  });

  it('rejects amounts over $1B per row', () => {
    const p = parseStatement('Date,Description,Amount\n2026-01-02,Ok,"1,000,000,000.00"\n2026-01-03,Too big,-1000000000.01\n2026-01-04,Huge,999999999999\n')!;
    expect(p.rows[0]).toMatchObject({ amountCents: 100_000_000_000, error: null });
    expect(p.rows[1]!.error).toMatch(/over \$1,000,000,000/);
    expect(p.rows[2]!.error).toMatch(/over \$1,000,000,000/);
  });

  it('parses common date formats', () => {
    expect(parseDate('2026-03-04')).toBe('2026-03-04');
    expect(parseDate('03/04/2026')).toBe('2026-03-04');
    expect(parseDate('3/4/26')).toBe('2026-03-04');
    expect(parseDate('12/31/99')).toBe('1999-12-31');
    expect(parseDate('2026/3/4')).toBe('2026-03-04');
    expect(parseDate('02/30/2026')).toBeNull();
    expect(parseDate('yesterday')).toBeNull();
  });

  it('detects headers case-insensitively, including Debit/Credit columns and preamble lines', () => {
    const p = parseStatement([
      'Account summary for ****1234',
      'Posted Date,Payee,Debit,Credit',
      '1/5/26,Whole Foods,52.10,',
      '1/6/26,Payroll ACME,,"2,000.00"',
      '1/7/26,Broken,abc,',
      'not a date,Thing,1.00,',
    ].join('\n'))!;
    expect(p).not.toBeNull();
    expect(p.rows.map((r) => [r.date, r.amountCents, r.error == null])).toEqual([
      ['2026-01-05', -5_210, true],
      ['2026-01-06', 200_000, true],
      ['2026-01-07', null, false],
      [null, -100, false],
    ]);
    expect(p.rows[0]!.line).toBe(3);
    expect(parseStatement('foo,bar\n1,2')).toBeNull();
  });

  it('categorizes by keyword', () => {
    expect(categorize('WHOLEFDS #123', -5000)).toBe('Groceries');
    expect(categorize("Trader Joe's", -5000)).toBe('Groceries');
    expect(categorize('STARBUCKS STORE 99', -500)).toBe('Dining');
    expect(categorize('Uber Eats', -2500)).toBe('Dining');
    expect(categorize('UBER *TRIP', -1800)).toBe('Transport');
    expect(categorize('Shell Oil 5544', -4000)).toBe('Transport');
    expect(categorize('Rent - Oak Apartments', -150000)).toBe('Housing');
    expect(categorize('ACME CORP PAYROLL', 300000)).toBe('Income');
    expect(categorize('City Power & Light', -12000)).toBe('Utilities');
    expect(categorize('Corner Café', -900)).toBe('Dining');
    expect(categorize('Mystery merchant', -100)).toBe('Other');
    expect(categorize('Mystery merchant', 100)).toBe('Income');
    expect(categorize('Transfer to High-Yield Savings', -50000)).toBe('Transfer');
    expect(categorize('ONLINE TRANSFER FROM CHK 1234', 50000)).toBe('Transfer');
    expect(categorize('Payment Thank You', 30000, 'CREDIT_CARD')).toBe('Transfer');
    // paying a person is spending, not a move between own accounts
    expect(categorize('Zelle transfer to John', -5000)).toBe('Other');
  });
});

describe('importTransactions', () => {
  const csv = [
    'Date,Description,Amount',
    '2026-10-01,Whole Foods Market,-$82.15',
    '10/02/2026,"Starbucks, Main St",(4.75)',
    '10/03/26,ACME Payroll,"$2,500.00"',
    '10/03/26,ACME Payroll,"$2,500.00"',
    'bad,Nope,1.00',
  ].join('\r\n');

  it('dry run previews without writing; real import writes once and adjusts the balance; re-import is all duplicates', async () => {
    const id = await newAccount('CHECKING', 'Import me', 10_000);

    const dry = await call(t.app, 'importTransactions', { token: parent, body: { accountId: id, csv } });
    expect(dry.status).toBe(200);
    // the two identical payroll rows are two real transactions, not a duplicate
    expect(dry.json).toMatchObject({ dryRun: true, imported: 0, duplicates: 0, errors: 1 });
    expect(dry.json.rows.map((r: { status: string }) => r.status)).toEqual(['new', 'new', 'new', 'new', 'error']);
    expect(dry.json.rows.map((r: { category: string }) => r.category).slice(0, 3)).toEqual(['Groceries', 'Dining', 'Income']);
    expect(dry.json.rows[4]).toMatchObject({ line: 6, status: 'error', message: expect.any(String) });
    expect(await balance(id)).toBe(10_000);
    expect((await call(t.app, 'listTransactions', { token: parent, query: { accountId: id } })).json).toHaveLength(0);

    const real = await call(t.app, 'importTransactions', { token: parent, body: { accountId: id, csv, dryRun: false } });
    expect(real.json).toMatchObject({ dryRun: false, imported: 4, duplicates: 0, errors: 1 });
    expect(await balance(id)).toBe(10_000 - 8_215 - 475 + 500_000);
    const list = (await call(t.app, 'listTransactions', { token: parent, query: { accountId: id } })).json;
    expect(list).toHaveLength(4);
    const stored = await t.db.transaction.findMany({ where: { accountId: id } });
    expect(stored.every((s) => s.externalId?.startsWith('csv:'))).toBe(true);
    expect(new Set(stored.map((s) => s.externalId)).size).toBe(4);

    const again = await call(t.app, 'importTransactions', { token: parent, body: { accountId: id, csv, dryRun: false } });
    expect(again.json).toMatchObject({ imported: 0, duplicates: 4, errors: 1 });
    expect(await balance(id)).toBe(10_000 - 8_215 - 475 + 500_000);

    // editing an imported row's description doesn't make it importable again
    const payroll = list.find((x: { description: string }) => x.description === 'ACME Payroll');
    await call(t.app, 'updateTransaction', { token: parent, params: { id: payroll.id }, body: { description: 'Paycheck' } });
    const third = await call(t.app, 'importTransactions', { token: parent, body: { accountId: id, csv, dryRun: true } });
    expect(third.json).toMatchObject({ duplicates: 4, errors: 1 });
  });

  it('identical rows in one file import as separate transactions, counting what the account already has', async () => {
    const coffee = 'Date,Description,Amount\n2026-11-03,Starbucks,-4.50\n2026-11-03,Starbucks,-4.50\n';

    const fresh = await newAccount('CHECKING', 'Two coffees', 10_000);
    const r1 = await call(t.app, 'importTransactions', { token: parent, body: { accountId: fresh, csv: coffee, dryRun: false } });
    expect(r1.json).toMatchObject({ imported: 2, duplicates: 0, errors: 0 });
    expect(await balance(fresh)).toBe(10_000 - 900);
    const r2 = await call(t.app, 'importTransactions', { token: parent, body: { accountId: fresh, csv: coffee, dryRun: false } });
    expect(r2.json).toMatchObject({ imported: 0, duplicates: 2 });
    expect(await balance(fresh)).toBe(10_000 - 900);

    // the account already holds one matching (hand-entered) coffee → exactly one more is imported
    const one = await newAccount('CHECKING', 'One coffee', 10_000);
    const c = await call(t.app, 'createTransaction', {
      token: parent, body: { accountId: one, date: '2026-11-03', amountCents: -450, category: 'Dining', description: 'STARBUCKS' },
    });
    expect(c.status).toBe(200);
    const r3 = await call(t.app, 'importTransactions', { token: parent, body: { accountId: one, csv: coffee, dryRun: false } });
    expect(r3.json).toMatchObject({ imported: 1, duplicates: 1 });
    expect(r3.json.rows.map((x: { status: string }) => x.status)).toEqual(['duplicate', 'new']);
    expect(await balance(one)).toBe(10_000 - 900);
    expect((await call(t.app, 'listTransactions', { token: parent, query: { accountId: one } })).json).toHaveLength(2);
  });

  it('imports onto a credit card using the liability sign rule', async () => {
    const card = await newAccount('CREDIT_CARD', 'Import card', 1_000);
    const r = await call(t.app, 'importTransactions', {
      token: parent,
      body: { accountId: card, dryRun: false, csv: 'Transaction Date,Name,Debit,Credit\n11/01/2026,Target,25.00,\n11/02/2026,Payment Thank You,,10.00\n' },
    });
    expect(r.json.imported).toBe(2);
    expect(r.json.rows.map((x: { category: string }) => x.category)).toEqual(['Shopping', 'Transfer']);
    expect(await balance(card)).toBe(1_000 + 2_500 - 1_000);
  });

  it('rejects files without a header, too many rows, foreign accounts and kids', async () => {
    const id = await newAccount('CHECKING', 'Import errors', 0);
    let r = await call(t.app, 'importTransactions', { token: parent, body: { accountId: id, csv: 'hello,world\n1,2' } });
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('BAD_CSV');

    const big = ['Date,Description,Amount', ...Array.from({ length: 5_001 }, (_, i) => `2026-01-01,Row ${i},-1.00`)].join('\n');
    r = await call(t.app, 'importTransactions', { token: parent, body: { accountId: id, csv: big } });
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('TOO_MANY_ROWS');

    expect((await call(t.app, 'importTransactions', { token: other, body: { accountId: id, csv } })).status).toBe(404);
    expect((await call(t.app, 'importTransactions', { token: mia, body: { accountId: id, csv } })).status).toBe(403);
  });
});
