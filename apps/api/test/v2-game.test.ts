import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { tickAllFamilies } from '../src/jobs';
import { isPushEndpoint, sendPendingPushes } from '../src/lib/push';
import { call, setupApp, wallet, type TestCtx } from './helpers';

/** a brand-new family with one 12-year-old and a clock we control */
const DAY = 86_400_000;
let t: TestCtx;
let app: FastifyInstance;
let now: Date;
let parent: string;
let kid: string;
let kidId: string;
let n = 0;
beforeAll(async () => (t = await setupApp()));
afterAll(() => t.close());
beforeEach(async () => {
  now = new Date();
  app = await buildApp({ db: t.db, now: () => now, checkResponses: false });
  // one address per family: sign-ups are limited per address
  const ip = `10.0.0.${++n}`;
  const res = await app.inject({ method: 'POST', url: '/auth/signup', remoteAddress: ip, payload: { familyName: 'Clock', displayName: 'Pat', email: `pat${n}@v2.test`, password: 'longenough' } });
  const s = res.json();
  parent = s.accessToken;
  kidId = (await call(app, 'addChild', { token: parent, body: { displayName: 'Kai', birthYear: now.getFullYear() - 12, avatar: '🦊', pin: '1357' } })).json.id;
  kid = (await call(app, 'pinLogin', { body: { familyCode: s.family.joinCode, userId: kidId, pin: '1357' } })).json.accessToken;
});
afterEach(() => app.close());

const settings = (body: object) => call(app, 'updateChildSettings', { token: parent, params: { id: kidId }, body });
const give = (amountCents: number) => call(app, 'reward', { token: parent, body: { userId: kidId, amountCents, memo: 'x' } });
const advance = (months = 1) => call(app, 'advanceMonth', { token: parent, body: { months } });
const borrow = async (principalCents = 3000, termMonths = 6) => {
  const l = (await call(app, 'requestLoan', { token: kid, body: { principalCents, termMonths, purpose: 'Bike' } })).json;
  await call(app, 'decide', { token: parent, params: { kind: 'LOAN', id: l.id }, body: { decision: 'APPROVE' } });
  return l.id as string;
};
const loan = async (id: string) => (await call(app, 'listLoans', { token: kid })).json.find((l: { id: string }) => l.id === id);
const statuses = async (id: string) => (await loan(id)).payments.map((p: { status: string }) => p.status);
const score = async () => (await call(app, 'gameOverview', { token: kid })).json.credit.score as number;
const kinds = async (token: string) => (await call(app, 'notifications', { token })).json.items.map((i: { kind: string }) => i.kind) as string[];

describe('the clock is kind to families that are away', () => {
  it('new families start on a weekly clock', async () => {
    now = new Date(now.getTime() + 6.9 * DAY);
    expect((await call(app, 'gameOverview', { token: kid })).json.gameMonth).toBe(0);
    now = new Date(now.getTime() + 0.2 * DAY);
    expect((await call(app, 'gameOverview', { token: kid })).json.gameMonth).toBe(1);
  });

  it('8 days away on the daily clock with money in Spend: every payment is made', async () => {
    await call(app, 'setClock', { token: parent, body: { mode: 'DAILY' } });
    const id = await borrow();
    const before = await score();
    now = new Date(now.getTime() + 8 * DAY);
    expect((await call(app, 'gameOverview', { token: kid })).json.gameMonth).toBe(8);
    const l = await loan(id);
    expect(l.status).toBe('PAID_OFF');
    expect(await statuses(id)).toEqual(Array(6).fill('PAID_ON_TIME'));
    expect(await score()).toBeGreaterThanOrEqual(before);
    expect(await kinds(kid)).not.toContain('LOAN_PAYMENT_MISSED');
  });

  it('8 days away with autopay off or no money: the loan pauses instead of being missed', async () => {
    await settings({ autopay: false, allowanceCents: 0 });
    await call(app, 'setClock', { token: parent, body: { mode: 'DAILY' } });
    const id = await borrow();
    await advance(); // month 0 ends (no payment is due in the month you borrow), month 1 is on screen
    const m1 = await loan(id);
    const due = m1.payments[0].amountDueCents;
    await call(app, 'payLoan', { token: kid, params: { id }, body: { amountCents: due } });
    const owed = (await loan(id)).balanceCents;
    now = new Date(now.getTime() + 8 * DAY);
    const l = await loan(id);
    expect(l.payments.map((p: { status: string }) => p.status)).toEqual(['PAID_ON_TIME', ...Array(5).fill('UPCOMING')]);
    // paid on time in month 1, one month of interest, then frozen: next payment is due in the month they're back
    expect(l.payments[1].dueMonth).toBe(9);
    expect(l.balanceCents).toBeLessThan(owed + 100);
    expect(await kinds(kid)).not.toContain('LOAN_PAYMENT_MISSED');
    expect(await kinds(kid)).toContain('LOAN_PAYMENT_DUE');
  });

  it('a month somebody saw can still be missed', async () => {
    await settings({ autopay: false });
    await call(app, 'setClock', { token: parent, body: { mode: 'DAILY' } });
    const id = await borrow();
    await advance();
    const before = await score();
    now = new Date(now.getTime() + 1.1 * DAY);
    expect((await statuses(id))[0]).toBe('MISSED');
    expect(await score()).toBeLessThan(before);
  });

  it('the background clock ticks without counting as someone looking', async () => {
    await settings({ autopay: false, allowanceCents: 0 });
    await call(app, 'setClock', { token: parent, body: { mode: 'DAILY' } });
    const id = await borrow();
    await advance();
    for (let d = 1; d <= 4; d++) await tickAllFamilies(t.db, new Date(now.getTime() + (d + 0.1) * DAY));
    now = new Date(now.getTime() + 4.2 * DAY);
    // month 1 was on screen when it began, so it counts; the three after it don't
    expect((await statuses(id)).filter((s: string) => s === 'MISSED')).toHaveLength(1);
  });

  it('autopay covers this month first when it cannot cover old payments too', async () => {
    await settings({ autopay: false, allowanceCents: 0 });
    const id = await borrow(3000, 6);
    await advance();
    await advance(); // month 1 missed
    const l = await loan(id);
    const spend = await wallet(app, kid, 'SPEND');
    await call(app, 'transfer', { token: kid, body: { from: 'SPEND', to: 'GIVE', amountCents: spend - l.payments[1].amountDueCents } });
    await settings({ autopay: true });
    await advance(); // month 2
    expect((await statuses(id)).slice(0, 2)).toEqual(['MISSED', 'PAID_ON_TIME']);
    expect(await wallet(app, kid, 'SPEND')).toBe(0);
    await give(5000);
    await advance();
    expect((await statuses(id)).slice(0, 3)).toEqual(['PAID_LATE', 'PAID_ON_TIME', 'PAID_ON_TIME']);
  });
});

describe('goals share one Save balance', () => {
  const goal = async (name: string, targetCents: number) => (await call(app, 'createKidGoal', { token: kid, body: { name, emoji: '🎯', targetCents } })).json.id as string;
  const put = (id: string, amountCents: number) => call(app, 'allocateKidGoal', { token: kid, params: { id }, body: { amountCents } });
  const saved = async () => Object.fromEntries((await call(app, 'listKidGoals', { token: kid })).json.map((g: { name: string; savedCents: number }) => [g.name, g.savedCents]));

  it('never sets aside more than is in Save, and gives way when Save shrinks', async () => {
    await settings({ approvalRules: { spendOverCents: null, loans: true, investments: true, withdrawals: false } });
    await give(1000);
    await call(app, 'transfer', { token: kid, body: { from: 'SPEND', to: 'SAVE', amountCents: 1000 } });
    const [a, b] = [await goal('A', 800), await goal('B', 800)];
    expect((await put(a, 700)).status).toBe(200);
    const over = await put(b, 301);
    expect(over.json.error).toBe('NOT_ENOUGH_UNASSIGNED');
    expect((await put(b, 300)).status).toBe(200);
    expect(await saved()).toEqual({ A: 700, B: 300 });
    // newest goal gives way first
    await call(app, 'transfer', { token: kid, body: { from: 'SAVE', to: 'SPEND', amountCents: 400 } });
    expect(await saved()).toEqual({ A: 600, B: 0 });
    // a reached goal gives way before one still in progress
    await call(app, 'transfer', { token: kid, body: { from: 'SPEND', to: 'SAVE', amountCents: 400 } });
    await put(a, 200);
    await put(b, 200);
    await call(app, 'transfer', { token: kid, body: { from: 'SAVE', to: 'SPEND', amountCents: 500 } });
    expect(await saved()).toEqual({ A: 300, B: 200 });
    expect((await put(b, -201)).json.error).toBe('GOAL_UNDERFLOW');
    // only the saver decides
    expect((await call(app, 'allocateKidGoal', { token: parent, params: { id: b }, body: { amountCents: 1 } })).status).toBe(403);
  });
});

describe('chores can be changed', () => {
  it('edit, pause, resume and delete, keeping what was already paid', async () => {
    const c = (await call(app, 'createChore', { token: parent, body: { assigneeId: kidId, title: 'Dishes', emoji: '🍽️', rewardCents: 200, recurring: true } })).json;
    const edit = await call(app, 'updateChore', { token: parent, params: { id: c.id }, body: { title: 'Dinner dishes', rewardCents: 250 } });
    expect(edit.json).toMatchObject({ title: 'Dinner dishes', rewardCents: 250, recurring: true, paused: false });
    await call(app, 'updateChore', { token: parent, params: { id: c.id }, body: { paused: true } });
    expect((await call(app, 'listChores', { token: kid })).json).toHaveLength(0);
    expect((await call(app, 'listChores', { token: parent })).json).toHaveLength(1);
    expect((await call(app, 'completeChore', { token: kid, params: { id: c.id } })).json.error).toBe('CHORE_PAUSED');
    await call(app, 'updateChore', { token: parent, params: { id: c.id }, body: { paused: false } });
    await call(app, 'completeChore', { token: kid, params: { id: c.id } });
    // a kid is waiting for this one
    expect((await call(app, 'deleteChore', { token: parent, params: { id: c.id } })).json.error).toBe('CHORE_WAITING');
    await call(app, 'decide', { token: parent, params: { kind: 'CHORE', id: c.id }, body: { decision: 'APPROVE' } });
    expect((await call(app, 'deleteChore', { token: kid, params: { id: c.id } })).status).toBe(403);
    expect((await call(app, 'deleteChore', { token: parent, params: { id: c.id } })).status).toBe(200);
    expect(await wallet(app, kid, 'SPEND')).toBe(250);
    expect((await call(app, 'gameTxns', { token: kid })).json.some((x: { type: string }) => x.type === 'CHORE')).toBe(true);
  });

  it('other families cannot touch it', async () => {
    const other = await t.db.chore.findFirstOrThrow({ where: { familyId: t.ids.familyId } });
    expect((await call(app, 'updateChore', { token: parent, params: { id: other.id }, body: { title: 'Mine' } })).status).toBe(404);
    expect((await call(app, 'deleteChore', { token: parent, params: { id: other.id } })).status).toBe(404);
  });
});

describe('cash-out', () => {
  const ask = (amountCents: number) => call(app, 'requestCashOut', { token: kid, body: { amountCents, memo: 'Fair' } });
  it('request → approve → handed over', async () => {
    await give(1000);
    const c = (await ask(600)).json;
    expect(c.state).toBe('WAITING');
    expect(await wallet(app, kid, 'SPEND')).toBe(1000);
    // 600 is spoken for
    expect((await ask(500)).status).toBe(409);
    expect((await call(app, 'markCashDelivered', { token: parent, params: { id: c.id } })).status).toBe(409);
    expect((await call(app, 'approvals', { token: parent })).json[0]).toMatchObject({ kind: 'TXN', title: 'Swap $6.00 of play money for real cash' });
    await call(app, 'decide', { token: parent, params: { kind: 'TXN', id: c.id }, body: { decision: 'APPROVE' } });
    expect(await wallet(app, kid, 'SPEND')).toBe(400);
    expect((await call(app, 'checkIn', { token: parent })).json.cashOwed).toHaveLength(1);
    expect((await call(app, 'markCashDelivered', { token: kid, params: { id: c.id } })).status).toBe(403);
    expect((await call(app, 'markCashDelivered', { token: parent, params: { id: c.id } })).json.state).toBe('DELIVERED');
    expect((await call(app, 'markCashDelivered', { token: parent, params: { id: c.id } })).status).toBe(409);
    expect((await call(app, 'checkIn', { token: parent })).json.cashOwed).toHaveLength(0);
    expect(await kinds(kid)).toContain('CASH_DELIVERED');
  });
  it('declined keeps the money; off means off; parents have no use for it', async () => {
    await give(1000);
    const c = (await ask(600)).json;
    await call(app, 'decide', { token: parent, params: { kind: 'TXN', id: c.id }, body: { decision: 'REJECT' } });
    expect((await call(app, 'listCashOuts', { token: parent })).json[0].state).toBe('DECLINED');
    expect(await wallet(app, kid, 'SPEND')).toBe(1000);
    await settings({ cashOut: false });
    expect((await ask(100)).status).toBe(403);
    expect((await call(app, 'requestCashOut', { token: parent, body: { amountCents: 100 } })).status).toBe(403);
  });
});

describe('family match and month recap', () => {
  it('matches net deposits up to the cap and explains the month', async () => {
    await settings({ allowanceCents: 1000, allowanceSavePercent: 0.3, matchPercent: 0.5, matchCapCents: 400, savingsApr: 0, approvalRules: { spendOverCents: null, loans: true, investments: true, withdrawals: false } });
    expect((await call(app, 'monthRecap', { token: kid })).json.month).toBe(-1);
    await give(5000);
    const move = (from: string, to: string, amountCents: number) => call(app, 'transfer', { token: kid, body: { from, to, amountCents } });
    await move('SPEND', 'SAVE', 600);
    await move('SAVE', 'SPEND', 200);
    await call(app, 'spend', { token: kid, body: { bucket: 'SPEND', amountCents: 150, category: 'Snacks' } });
    await advance();
    // net 400 in, half of it; the automatic allowance share isn't matched
    expect(await wallet(app, kid, 'SAVE')).toBe(400 + 300 + 200);
    const r = (await call(app, 'monthRecap', { token: parent, query: { userId: kidId } })).json;
    expect(r).toMatchObject({ month: 0, allowanceCents: 1000, earnedCents: 5000, matchCents: 200, spentCents: 150, savedCents: 700, saveBalanceCents: 900, saveChangeCents: 900 });
    expect(r.messages.join(' ')).toContain('$2.00');
    await move('SPEND', 'SAVE', 2000);
    await advance();
    expect((await call(app, 'monthRecap', { token: kid })).json.matchCents).toBe(400);
    await move('SAVE', 'SPEND', 100);
    await advance();
    expect((await call(app, 'monthRecap', { token: kid })).json.matchCents).toBe(0);
  });
});

describe('weekly check-in', () => {
  it('is due a week after the last one and gathers each kid’s week', async () => {
    const c = (await call(app, 'checkIn', { token: parent })).json;
    expect(c).toMatchObject({ due: false, lastCheckInAt: null });
    expect(c.kids[0]).toMatchObject({ member: { displayName: 'Kai' }, loanDueCents: 0 });
    expect(c.kids[0].lesson).not.toBeNull();
    now = new Date(now.getTime() + 7 * DAY + 60_000);
    expect((await call(app, 'checkIn', { token: parent })).json.due).toBe(true);
    await call(app, 'completeCheckIn', { token: parent });
    expect((await call(app, 'checkIn', { token: parent })).json.due).toBe(false);
    expect((await call(app, 'checkIn', { token: kid })).status).toBe(403);
  });
});

describe('push notifications', () => {
  const sub = (token: string, id: string) =>
    call(app, 'pushSubscribe', { token, body: { endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, keys: { p256dh: 'p', auth: 'a' } } });

  it('tells parents about a request once, and forgets browsers that unsubscribed', async () => {
    await give(1000);
    await sub(parent, `ok-${n}`);
    await sub(parent, `gone-${n}`);
    await call(app, 'requestCashOut', { token: kid, body: { amountCents: 500 } });
    const out: { to: string; title: string }[] = [];
    const deliver = async (s: { endpoint: string }, payload: string) => {
      if (s.endpoint.includes('gone')) throw Object.assign(new Error('gone'), { statusCode: 410 });
      out.push({ to: s.endpoint, title: JSON.parse(payload).title });
    };
    await sendPendingPushes(t.db, now, deliver);
    expect(out).toEqual([{ to: `https://fcm.googleapis.com/fcm/send/ok-${n}`, title: 'Kai needs your OK' }]);
    await sendPendingPushes(t.db, now, deliver);
    expect(out).toHaveLength(1);
    expect(await t.db.pushSubscription.count({ where: { endpoint: { contains: `gone-${n}` } } })).toBe(0);
  });

  it('only talks to real push services', async () => {
    expect(isPushEndpoint('https://web.push.apple.com/abc')).toBe(true);
    for (const bad of ['http://fcm.googleapis.com/x', 'https://localhost/x', 'https://192.168.1.1/x', 'https://fcm.googleapis.com.evil.test/x', 'https://fcm.googleapis.com:8443/x']) expect(isPushEndpoint(bad), bad).toBe(false);
    const r = await call(app, 'pushSubscribe', { token: kid, body: { endpoint: 'https://10.0.0.1/admin', keys: { p256dh: 'p', auth: 'a' } } });
    expect(r.json.error).toBe('BAD_PUSH_ENDPOINT');
  });
});
