import { monthlyInterest } from '@familydream/finance';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { call, kidToken, parentToken, setupApp, wallet, type TestCtx } from './helpers';

let t: TestCtx;
let parent: string;
let mia: string;
let leo: string;
beforeAll(async () => {
  t = await setupApp();
  parent = await parentToken(t.app);
  mia = await kidToken(t.app, t.ids.mia, '1234');
  leo = await kidToken(t.app, t.ids.leo, '5678');
});
afterAll(() => t.close());

describe('approvals', () => {
  it('seeded inbox has the spend, the chore and the loan request', async () => {
    const r = await call(t.app, 'approvals', { token: parent });
    expect(r.json.map((a: { kind: string }) => a.kind).sort()).toEqual(['CHORE', 'LOAN', 'TXN']);
  });

  it('a spend over the threshold waits for a parent, then posts when approved', async () => {
    // the demo data already has a request waiting, and that money can't be used twice
    await call(t.app, 'reward', { token: parent, body: { userId: t.ids.mia, amountCents: 3000, memo: 'Top up' } });
    const before = await wallet(t.app, mia, 'SPEND');
    const r = await call(t.app, 'spend', { token: mia, body: { bucket: 'SPEND', amountCents: 2100, category: 'Toys', memo: 'Lego' } });
    expect(r.status).toBe(200);
    expect(r.json.status).toBe('PENDING');
    expect(await wallet(t.app, mia, 'SPEND')).toBe(before); // no money moved yet

    const inbox = await call(t.app, 'approvals', { token: parent });
    expect(inbox.json.some((a: { id: string }) => a.id === r.json.id)).toBe(true);
    const d = await call(t.app, 'decide', { token: parent, params: { kind: 'TXN', id: r.json.id }, body: { decision: 'APPROVE' } });
    expect(d.status).toBe(200);
    expect(await wallet(t.app, mia, 'SPEND')).toBe(before - 2100);
    const again = await call(t.app, 'decide', { token: parent, params: { kind: 'TXN', id: r.json.id }, body: { decision: 'APPROVE' } });
    expect(again.status).toBe(409);
  });

  it('a small spend posts immediately; a rejected request moves nothing', async () => {
    await call(t.app, 'reward', { token: parent, body: { userId: t.ids.mia, amountCents: 3000, memo: 'Pocket money' } });
    const before = await wallet(t.app, mia, 'SPEND');
    const small = await call(t.app, 'spend', { token: mia, body: { bucket: 'SPEND', amountCents: 300, category: 'Snacks' } });
    expect(small.json.status).toBe('POSTED');
    expect(await wallet(t.app, mia, 'SPEND')).toBe(before - 300);
    const big = await call(t.app, 'spend', { token: mia, body: { bucket: 'SPEND', amountCents: 2200, category: 'Games' } });
    expect(big.json.status).toBe('PENDING');
    await call(t.app, 'decide', { token: parent, params: { kind: 'TXN', id: big.json.id }, body: { decision: 'REJECT' } });
    expect(await wallet(t.app, mia, 'SPEND')).toBe(before - 300);
    const txns = await call(t.app, 'gameTxns', { token: mia });
    expect(txns.json.find((x: { id: string }) => x.id === big.json.id).status).toBe('REJECTED');
  });

  it('a chore marked done is paid on approval', async () => {
    const chores = await call(t.app, 'listChores', { token: leo });
    const cat = chores.json.find((c: { title: string }) => c.title === 'Feed the cat');
    expect(cat.status).toBe('DONE');
    const before = await wallet(t.app, leo, 'SPEND');
    await call(t.app, 'decide', { token: parent, params: { kind: 'CHORE', id: cat.id }, body: { decision: 'APPROVE' } });
    expect(await wallet(t.app, leo, 'SPEND')).toBe(before + cat.rewardCents);
    const bed = chores.json.find((c: { title: string }) => c.title === 'Make my bed');
    const done = await call(t.app, 'completeChore', { token: leo, params: { id: bed.id } });
    expect(done.json.status).toBe('DONE');
    expect((await call(t.app, 'completeChore', { token: mia, params: { id: bed.id } })).status).toBe(403);
  });
});

describe('money rules', () => {
  it('insufficient funds is a 409', async () => {
    const spendBal = await wallet(t.app, leo, 'SPEND');
    const r = await call(t.app, 'spend', { token: leo, body: { bucket: 'SPEND', amountCents: spendBal + 1, category: 'Toys' } });
    expect(r.status).toBe(409);
    expect(r.json.error).toBe('INSUFFICIENT_FUNDS');
    const tr = await call(t.app, 'transfer', { token: leo, body: { from: 'GIVE', to: 'SAVE', amountCents: 999_999 } });
    expect(tr.status).toBe(409);
  });

  it('withdrawals from SAVE need approval, deposits do not', async () => {
    const dep = await call(t.app, 'transfer', { token: leo, body: { from: 'SPEND', to: 'SAVE', amountCents: 100 } });
    expect(dep.json.status).toBe('POSTED');
    const wd = await call(t.app, 'transfer', { token: leo, body: { from: 'SAVE', to: 'SPEND', amountCents: 100 } });
    expect(wd.json.status).toBe('PENDING');
  });

  it('budget actuals report Save transfers, Give spends and categories', async () => {
    await call(t.app, 'putBudget', { token: leo, body: { items: [{ category: 'Save', plannedCents: 300 }, { category: 'Toys', plannedCents: 200 }] } });
    await call(t.app, 'transfer', { token: leo, body: { from: 'SPEND', to: 'GIVE', amountCents: 50 } });
    await call(t.app, 'spend', { token: leo, body: { bucket: 'GIVE', amountCents: 50, category: 'Food bank' } });
    const b = await call(t.app, 'getBudget', { token: leo });
    expect(b.json.plan.items).toHaveLength(2);
    const actual = Object.fromEntries(b.json.actual.map((a: { category: string; amount: number }) => [a.category, a.amount]));
    expect(actual.Save).toBeGreaterThanOrEqual(100);
    expect(actual.Give).toBe(50);
  });
});

describe('game clock', () => {
  it('advancing a month pays allowance and interest', async () => {
    const ov = await call(t.app, 'gameOverview', { token: parent, query: { userId: t.ids.leo } });
    const spend0 = ov.json.wallets.find((w: { bucket: string }) => w.bucket === 'SPEND').balanceCents;
    const save0 = ov.json.wallets.find((w: { bucket: string }) => w.bucket === 'SAVE').balanceCents;
    const month0 = ov.json.gameMonth;
    const adv = await call(t.app, 'advanceMonth', { token: parent, body: { months: 1 } });
    expect(adv.json.gameMonth).toBe(month0 + 1);
    const after = await call(t.app, 'gameOverview', { token: parent, query: { userId: t.ids.leo } });
    const spend1 = after.json.wallets.find((w: { bucket: string }) => w.bucket === 'SPEND').balanceCents;
    const save1 = after.json.wallets.find((w: { bucket: string }) => w.bucket === 'SAVE').balanceCents;
    // Leo: $5 allowance, 40% to SAVE, 5% APR on SAVE
    expect(spend1).toBe(spend0 + 300);
    expect(save1).toBe(save0 + 200 + monthlyInterest(save0 + 200, 0.05));
    const types = after.json.recentTxns.filter((x: { gameMonth: number }) => x.gameMonth === month0).map((x: { type: string }) => x.type);
    expect(types).toContain('ALLOWANCE');
    expect(types).toContain('INTEREST');
    expect(after.json.saveHistory.at(-2)).toEqual({ month: month0, balance: save1 });
  });

  it('the lazy clock catches up elapsed months in DAILY mode', async () => {
    const set = await call(t.app, 'setClock', { token: parent, body: { mode: 'DAILY' } });
    const m0 = set.json.gameMonth;
    const later = new Date(Date.now() + 2.5 * 86_400_000);
    const app2 = await buildApp({ db: t.db, now: () => later, checkResponses: false });
    const r = await call(app2, 'gameOverview', { token: mia });
    expect(r.json.gameMonth).toBe(m0 + 2);
    await app2.close();
    await call(t.app, 'setClock', { token: parent, body: { mode: 'MANUAL' } });
  });
});

describe('loans and credit', () => {
  it('request → approve → missed payment lowers the credit score', async () => {
    // fresh request at the current month
    const req = await call(t.app, 'requestLoan', { token: mia, body: { principalCents: 3000, termMonths: 3, purpose: 'Skateboard' } });
    expect(req.status).toBe(200);
    expect(req.json.status).toBe('REQUESTED');
    const spend0 = await wallet(t.app, mia, 'SPEND');
    await call(t.app, 'decide', { token: parent, params: { kind: 'LOAN', id: req.json.id }, body: { decision: 'APPROVE' } });
    const loans = await call(t.app, 'listLoans', { token: mia });
    const loan = loans.json.find((l: { id: string }) => l.id === req.json.id);
    expect(loan.status).toBe('ACTIVE');
    expect(loan.payments).toHaveLength(3);
    expect(await wallet(t.app, mia, 'SPEND')).toBe(spend0 + 3000);

    // pay off any older loans so only the new loan's payment matters
    for (const l of loans.json.filter((x: { status: string; id: string }) => x.status === 'ACTIVE' && x.id !== req.json.id)) {
      await call(t.app, 'reward', { token: parent, body: { userId: t.ids.mia, amountCents: l.balanceCents, memo: 'help' } });
      const p = await call(t.app, 'payLoan', { token: mia, params: { id: l.id }, body: { amountCents: l.balanceCents } });
      expect(p.json.status).toBe('PAID_OFF');
    }
    await call(t.app, 'advanceMonth', { token: parent, body: { months: 1 } }); // disbursement month closes
    const before = (await call(t.app, 'gameOverview', { token: mia })).json.credit.score;
    await call(t.app, 'advanceMonth', { token: parent, body: { months: 1 } }); // first payment due, unpaid
    const ov = await call(t.app, 'gameOverview', { token: mia });
    const l2 = ov.json.loans.find((l: { id: string }) => l.id === req.json.id);
    expect(l2.payments[0].status).toBe('MISSED');
    expect(ov.json.credit.score).toBeLessThan(before);

    // paying the overdue amount marks it paid late
    const due = l2.payments[0].amountDueCents;
    await call(t.app, 'reward', { token: parent, body: { userId: t.ids.mia, amountCents: due, memo: 'loan help' } });
    const paid = await call(t.app, 'payLoan', { token: mia, params: { id: l2.id }, body: { amountCents: due } });
    expect(paid.json.payments[0].status).toBe('PAID_LATE');
  });

  it('loans over the limit are refused', async () => {
    const r = await call(t.app, 'requestLoan', { token: mia, body: { principalCents: 1_000_000, termMonths: 6, purpose: 'Car' } });
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('OVER_LOAN_LIMIT');
  });
});

describe('learn', () => {
  it('awards lesson xp once', async () => {
    const first = await call(t.app, 'completeLesson', { token: leo, params: { id: 'earning-money' }, body: { quizScore: 1 } });
    expect(first.status).toBe(200);
    expect(first.json.xpGained).toBeGreaterThan(0);
    const again = await call(t.app, 'completeLesson', { token: leo, params: { id: 'earning-money' }, body: { quizScore: 1 } });
    expect(again.json.xpGained).toBe(0);
    expect(again.json.xp.xp).toBe(first.json.xp.xp);
    expect((await call(t.app, 'completeLesson', { token: leo, params: { id: 'nope' }, body: { quizScore: 1 } })).status).toBe(404);
  });
});
