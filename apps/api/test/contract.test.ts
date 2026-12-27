import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { endpoints, type EndpointName } from '@familydream/schemas';
import { handlers } from '../src/app';
import { randomToken, sha256 } from '../src/lib/auth';
import { setMailer } from '../src/lib/mailer';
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
    const pin = await ok('pinLogin', { body: { familyCode: 'RIVERA', userId: profiles.profiles[0].id, pin: '1234' } });
    expect(await ok('deviceProfiles', { body: { deviceToken: pin.deviceToken } })).toEqual(profiles);
    await ok('config');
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
    // stays "new" until the app marks it seen after celebrating
    expect((await ok('gameOverview', { token: mia })).newAchievements).toEqual(ov.newAchievements);
    await ok('markAchievementsSeen', { token: mia, body: {} });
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
    await ok('updateChore', { token: parent, params: { id: chore.id }, body: { rewardCents: 350 } });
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
    await ok('unlockChild', { token: s.accessToken, params: { id: kid.id } });
    const { deviceToken } = await ok('pinLogin', { body: { familyCode: s.family.joinCode, userId: kid.id, pin: '9999' } });
    expect((await ok('rotateFamilyCode', { token: s.accessToken })).joinCode).not.toBe(s.family.joinCode);
    await ok('deviceProfiles', { body: { deviceToken } });
    const [device] = await ok('listDevices', { token: s.accessToken });
    await ok('removeDevice', { token: s.accessToken, params: { id: device.id } });
    const c = await ok('createChore', { token: s.accessToken, body: { assigneeId: kid.id, title: 'Dust', emoji: '🧹', rewardCents: 100, recurring: true } });
    await ok('deleteChore', { token: s.accessToken, params: { id: c.id } });
    await ok('addParent', { token: s.accessToken, body: { displayName: 'Robin', email: 'robin@contract.test', password: 'longenough', avatar: '🦉' } });
  });

  it('account + password reset', async () => {
    setMailer({ async send() {} });
    await ok('requestPasswordReset', { body: { email: 'sam@familydream.test' } });
    const raw = randomToken();
    await t.db.passwordResetToken.create({ data: { userId: t.ids.sam, tokenHash: sha256(raw), expiresAt: new Date(Date.now() + 60_000) } });
    await ok('resetPassword', { body: { token: raw, password: 'brand-new-pass' } });
    const sam = (await ok('login', { body: { email: 'sam@familydream.test', password: 'brand-new-pass' } })).accessToken;
    await ok('changePassword', { token: sam, body: { currentPassword: 'brand-new-pass', newPassword: 'demo1234!' } });
    const me = await ok('updateProfile', { token: mia, body: { avatar: '🦄' } });
    expect(me.avatar).toBe('🦄');
    setMailer(null);
  });

  it('family management', async () => {
    const m = await ok('updateMember', { token: parent, params: { id: t.ids.leo }, body: { avatar: '🦖' } });
    expect(m.avatar).toBe('🦖');
    const exp = await ok('exportFamily', { token: parent });
    expect(JSON.stringify(exp)).not.toMatch(/passwordHash|pinHash|tokenHash/);
    const s = await ok('signup', { body: { familyName: 'The Temp Family', displayName: 'Tam', email: 'tam@contract.test', password: 'longenough' } });
    const kid = await ok('addChild', { token: s.accessToken, body: { displayName: 'Tot', birthYear: new Date().getFullYear() - 9, avatar: '🐣', pin: '1111' } });
    await ok('removeMember', { token: s.accessToken, params: { id: kid.id } });
    await ok('deleteFamily', { token: s.accessToken, body: { password: 'longenough', confirmName: 'the temp family' } });
  });

  it('real money extras', async () => {
    const [checking] = await ok('listAccounts', { token: parent });
    const tx = await ok('createTransaction', {
      token: parent,
      body: { accountId: checking.id, date: '2026-12-02', amountCents: -500, category: 'Dining', description: 'Bagels' },
    });
    const upd = await ok('updateTransaction', { token: parent, params: { id: tx.id }, body: { amountCents: -700 } });
    expect(upd.amountCents).toBe(-700);
    const csv = 'Date,Description,Amount\n2026-12-03,Corner Cafe,-4.50\n2026-12-03,Payroll,1200.00\n';
    const dry = await ok('importTransactions', { token: parent, body: { accountId: checking.id, csv, dryRun: true } });
    expect(dry.rows.filter((r: { status: string }) => r.status === 'new')).toHaveLength(2);
    const done = await ok('importTransactions', { token: parent, body: { accountId: checking.id, csv, dryRun: false } });
    expect(done.imported).toBe(2);
    const accounts = await ok('listAccounts', { token: parent });
    const savings = accounts.find((a: { type: string }) => a.type === 'SAVINGS');
    const pair = await ok('createTransfer', { token: parent, body: { fromAccountId: checking.id, toAccountId: savings.id, amountCents: 1234, date: '2026-12-04' } });
    await ok('unlinkTransfer', { token: parent, body: { transactionId: pair.from.id } });
    expect(await ok('transferSuggestions', { token: parent })).toHaveLength(1);
    await ok('linkTransfer', { token: parent, body: { transactionIds: [pair.from.id, pair.to.id] } });
    const [goal] = await ok('listGoals', { token: parent });
    const g = await ok('contributeToGoal', { token: parent, params: { id: goal.id }, body: { amountCents: 2500 } });
    expect(g.savedCents).toBe(goal.savedCents + 2500);
  });

  it('game extras + notifications', async () => {
    const q = await ok('loanQuote', { token: mia });
    expect(q.maxPrincipalCents).toBeGreaterThan(0);
    await ok('loanQuote', { token: parent, query: { userId: t.ids.mia } });
    const g = await ok('createKidGoal', { token: mia, body: { name: 'Skateboard', emoji: '🛹', targetCents: 4000 } });
    expect((await ok('listKidGoals', { token: mia })).some((x: { id: string }) => x.id === g.id)).toBe(true);
    await ok('listKidGoals', { token: parent, query: { userId: t.ids.mia } });
    await ok('allocateKidGoal', { token: mia, params: { id: g.id }, body: { amountCents: 100 } });
    const cash = await ok('requestCashOut', { token: mia, body: { amountCents: 100 } });
    await ok('decide', { token: parent, params: { kind: 'TXN', id: cash.id }, body: { decision: 'APPROVE' } });
    await ok('markCashDelivered', { token: parent, params: { id: cash.id } });
    expect((await ok('listCashOuts', { token: mia }))[0].state).toBe('DELIVERED');
    const [reward] = await ok('listStoreItems', { token: mia });
    const order = await ok('requestStoreItem', { token: mia, params: { id: reward.id } });
    await ok('decide', { token: parent, params: { kind: 'TXN', id: order.id }, body: { decision: 'APPROVE' } });
    await ok('markStoreDelivered', { token: parent, params: { id: order.id } });
    expect((await ok('listStoreOrders', { token: mia }))[0].state).toBe('DELIVERED');
    const item = await ok('createStoreItem', { token: parent, body: { title: 'Sticker', emoji: '🎁', priceCents: 100 } });
    await ok('updateStoreItem', { token: parent, params: { id: item.id }, body: { hidden: true } });
    await ok('deleteStoreItem', { token: parent, params: { id: item.id } });
    await ok('setAllowanceDay', { token: parent, body: { day: 6, timeZone: 'Europe/Paris' } });
    await ok('runBalanceCheck', { token: parent });
    expect((await ok('balanceCheck', { token: parent })).issues).toEqual([]);
    await ok('monthRecap', { token: mia });
    await ok('checkIn', { token: parent });
    await ok('completeCheckIn', { token: parent });
    await ok('pushKey', { token: mia });
    const endpoint = 'https://fcm.googleapis.com/fcm/send/abc';
    await ok('pushSubscribe', { token: mia, body: { endpoint, keys: { p256dh: 'p', auth: 'a' } } });
    await ok('pushUnsubscribe', { token: mia, body: { endpoint } });
    await ok('deleteKidGoal', { token: mia, params: { id: g.id } });
    const n = await ok('notifications', { token: parent });
    expect(n.items.length).toBeGreaterThan(0);
    await ok('notifications', { token: mia, query: { unreadOnly: 'true' } });
    await ok('markNotificationsRead', { token: parent, body: {} });
    expect((await ok('notifications', { token: parent })).unread).toBe(0);
  });

  it('covered every endpoint', () => {
    expect([...called].sort()).toEqual(Object.keys(endpoints).sort());
  });
});
