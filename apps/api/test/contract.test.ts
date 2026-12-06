import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { endpoints, type EndpointName } from '@familydream/schemas';
import { handlers } from '../src/app';
import { call, kidToken, parentToken, setupApp, type CallOpts, type TestCtx } from './helpers';

let t: TestCtx;
let parent: string;
let mia: string;
const called = new Set<EndpointName>();
beforeAll(async () => {
  t = await setupApp();
  parent = await parentToken(t.app);
  mia = await kidToken(t.app, t.ids.mia, '1234');
});
afterAll(() => t.close());

/** calls through the contract and asserts a 2xx whose body parses with the zod response schema */
async function ok(name: EndpointName, opts: CallOpts = {}) {
  called.add(name);
  const r = await call(t.app, name, opts);
  expect(r.status, `${name}: ${JSON.stringify(r.json)}`).toBeLessThan(300);
  return r.json;
}

describe('every endpoint returns contract-shaped data for the seeded family', () => {
  it('has a handler for every endpoint', () => {
    expect(Object.keys(handlers).sort()).toEqual(Object.keys(endpoints).sort());
  });

  it('auth + family', async () => {
    const login = await ok('login', { body: { email: 'parent@familydream.test', password: 'demo1234' } });
    const profiles = await ok('familyProfiles', { params: { code: 'RIVERA' } });
    await ok('pinLogin', { body: { familyCode: 'RIVERA', userId: profiles.profiles[0].id, pin: '1234' } });
    const ref = await ok('refresh', { body: { refreshToken: login.refreshToken } });
    await ok('me', { token: parent });
    await ok('me', { token: mia });
    const fam = await ok('family', { token: parent });
    expect(fam.members).toHaveLength(4);
    await ok('family', { token: mia });
    const s = await ok('updateChildSettings', { token: parent, params: { id: t.ids.leo }, body: { allowanceCents: 600 } });
    expect(s.allowanceCents).toBe(600);
    expect(s.visibleFeatures).not.toContain('invest');
    await ok('setClock', { token: parent, body: { mode: 'MANUAL' } });
    await ok('logout', { token: parent, body: { refreshToken: ref.refreshToken } });
  });

  it('real money', async () => {
    const dash = await ok('realDashboard', { token: parent });
    expect(dash.accounts).toHaveLength(7);
    expect(dash.cashFlowHistory).toHaveLength(6);
    expect(dash.recentTransactions).toHaveLength(10);
    expect(dash.netWorthCents).toBe(dash.assetsCents - dash.liabilitiesCents);
    await ok('listAccounts', { token: parent });
    const acct = await ok('createAccount', {
      token: parent,
      body: { type: 'CASH', name: 'Cookie jar', institution: null, balanceCents: 5000, apr: null, minPaymentCents: null, creditLimitCents: null },
    });
    await ok('updateAccount', { token: parent, params: { id: acct.id }, body: { name: 'Cookie jar 🍪' } });
    const tx = await ok('createTransaction', {
      token: parent,
      body: { accountId: acct.id, date: '2026-12-01', amountCents: -1200, category: 'Dining', description: 'Pizza' },
    });
    const accounts = await ok('listAccounts', { token: parent });
    expect(accounts.find((a: { id: string }) => a.id === acct.id).balanceCents).toBe(3800);
    await ok('listTransactions', { token: parent, query: { accountId: acct.id, limit: 5 } });
    await ok('listTransactions', { token: parent });
    await ok('deleteTransaction', { token: parent, params: { id: tx.id } });
    const goal = await ok('createGoal', {
      token: parent,
      body: { name: 'New bikes', emoji: '🚲', targetCents: 60000, savedCents: 0, targetDate: null, linkedAccountId: acct.id },
    });
    await ok('updateGoal', { token: parent, params: { id: goal.id }, body: { savedCents: 1000 } });
    await ok('listGoals', { token: parent });
    await ok('deleteGoal', { token: parent, params: { id: goal.id } });
    await ok('deleteAccount', { token: parent, params: { id: acct.id } });
  });

  it('game + learn', async () => {
    const ov = await ok('gameOverview', { token: mia });
    expect(ov.gameMonth).toBe(9);
    expect(ov.loans.some((l: { status: string }) => l.status === 'ACTIVE')).toBe(true);
    expect(ov.holdings.length).toBeGreaterThanOrEqual(2);
    expect(ov.credit.history.length).toBeGreaterThan(0);
    expect(ov.newAchievements.length).toBe(1);
    expect((await ok('gameOverview', { token: mia })).newAchievements).toEqual([]);
    await ok('gameOverview', { token: parent });
    await ok('gameOverview', { token: parent, query: { userId: t.ids.leo } });
    await ok('gameTxns', { token: mia });
    await ok('transfer', { token: mia, body: { from: 'SPEND', to: 'INVEST', amountCents: 500 } });
    await ok('spend', { token: mia, body: { bucket: 'SPEND', amountCents: 100, category: 'Snacks' } });
    await ok('reward', { token: parent, body: { userId: t.ids.mia, amountCents: 500, memo: 'Helped with dinner' } });
    const chores = await ok('listChores', { token: parent });
    expect(chores.length).toBeGreaterThan(0);
    await ok('listChores', { token: mia });
    const chore = await ok('createChore', {
      token: parent,
      body: { assigneeId: t.ids.mia, title: 'Rake leaves', emoji: '🍂', rewardCents: 300, recurring: false },
    });
    await ok('completeChore', { token: mia, params: { id: chore.id } });
    const loans = await ok('listLoans', { token: mia });
    const active = loans.find((l: { status: string }) => l.status === 'ACTIVE');
    await ok('payLoan', { token: mia, params: { id: active.id }, body: { amountCents: 100 } });
    await ok('requestLoan', { token: mia, body: { principalCents: 1000, termMonths: 2, purpose: 'Book' } });
    const funds = await ok('funds', { token: mia });
    expect(funds).toHaveLength(3);
    expect(funds[0].history).toHaveLength(10);
    await ok('trade', { token: mia, body: { fundId: 'rocket', side: 'BUY', amountCents: 300 } });
    await ok('getBudget', { token: mia });
    await ok('putBudget', { token: mia, body: { items: [{ category: 'Games', plannedCents: 1500 }] } });
    const inbox = await ok('approvals', { token: parent });
    const item = inbox.find((a: { kind: string }) => a.kind === 'CHORE');
    await ok('decide', { token: parent, params: { kind: item.kind, id: item.id }, body: { decision: 'APPROVE' } });
    const prog = await ok('learnProgress', { token: mia });
    expect(prog.lessons).toHaveLength(6);
    await ok('completeLesson', { token: mia, params: { id: 'rule-of-72' }, body: { quizScore: 0.67 } });
    await ok('advanceMonth', { token: parent, body: {} });
  });

  it('onboarding', async () => {
    const s = await ok('signup', { body: { familyName: 'The Contract Family', displayName: 'Casey', email: 'casey@contract.test', password: 'longenough' } });
    await ok('addChild', { token: s.accessToken, body: { displayName: 'Kit', birthYear: new Date().getFullYear() - 10, avatar: '🐙', pin: '4321' } });
    const kid = (await ok('family', { token: s.accessToken })).members.find((m: { role: string }) => m.role === 'CHILD');
    await ok('setChildPin', { token: s.accessToken, params: { id: kid.id }, body: { pin: '9999' } });
    await ok('addParent', { token: s.accessToken, body: { displayName: 'Robin', email: 'robin@contract.test', password: 'longenough', avatar: '🦉' } });
  });

  it('covered every endpoint', () => {
    expect([...called].sort()).toEqual(Object.keys(endpoints).sort());
  });
});
