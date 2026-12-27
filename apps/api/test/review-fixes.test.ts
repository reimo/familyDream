import type { FastifyInstance } from 'fastify';
import { currencyInfo } from '@familydream/schemas';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app';
import { monthsToTarget } from '../src/game/goals';
import * as loans from '../src/game/loans';
import { catchUp } from '../src/game/tick';
import { detectColumns, normalizeDescription, parseAmountCents } from '../src/real/csv';
import { call, setupApp, wallet, type TestCtx } from './helpers';

/** problems found in review, each kept as a test */
const DAY = 86_400_000;
let t: TestCtx;
let app: FastifyInstance;
let now: Date;
let parent: string;
let kid: string;
let kidId: string;
let familyId: string;
let code: string;
let n = 0;
beforeAll(async () => (t = await setupApp()));
afterAll(() => t.close());
beforeEach(async () => {
  now = new Date();
  app = await buildApp({ db: t.db, now: () => now, checkResponses: false });
  const s = (await app.inject({ method: 'POST', url: '/auth/signup', remoteAddress: `10.4.0.${++n}`, payload: { familyName: 'R', displayName: 'Pat', email: `pat${n}@review.test`, password: 'longenough' } })).json();
  parent = s.accessToken;
  familyId = s.family.id;
  code = s.family.joinCode;
  kidId = (await call(app, 'addChild', { token: parent, body: { displayName: 'Kai', birthYear: now.getFullYear() - 12, avatar: '🦊', pin: '1357' } })).json.id;
  kid = (await signIn()).accessToken;
});
afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
});
const signIn = async (pin = '1357') => (await call(app, 'pinLogin', { body: { familyCode: code, userId: kidId, pin } })).json;
const settings = (body: object) => call(app, 'updateChildSettings', { token: parent, params: { id: kidId }, body });
const give = (amountCents: number) => call(app, 'reward', { token: parent, body: { userId: kidId, amountCents, memo: 'x' } });
const move = (from: string, to: string, amountCents: number) => call(app, 'transfer', { token: kid, body: { from, to, amountCents } });
const decide = (id: string, decision = 'APPROVE') => call(app, 'decide', { token: parent, params: { kind: 'TXN', id }, body: { decision } });
const advance = () => call(app, 'advanceMonth', { token: parent, body: { months: 1 } });
const setDay = async (day: number | null) => new Date((await call(app, 'setAllowanceDay', { token: parent, body: { day, timeZone: 'UTC' } })).json.nextMonthAt);
const setClock = async (mode: string) => new Date((await call(app, 'setClock', { token: parent, body: { mode } })).json.nextMonthAt);

describe('the clock pays once per week, no more and no less', () => {
  it('a failure after pay day does not pay the week again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const remind = vi.spyOn(loans, 'remindPaymentsDue').mockRejectedValue(new Error('boom'));
    now = new Date(now.getTime() + 7 * DAY + 60_000);
    await catchUp(t.db, familyId, now);
    expect(remind).toHaveBeenCalled();
    const f = await catchUp(t.db, familyId, now);
    expect(f.gameMonth).toBe(1);
    expect(await t.db.virtualTxn.count({ where: { userId: kidId, type: 'ALLOWANCE', bucket: 'SPEND' } })).toBe(1);
  });

  it('tapping the clock that is already on changes nothing', async () => {
    const first = await setDay((now.getUTCDay() + 5) % 7);
    now = new Date(first.getTime() - 3_600_000);
    expect(await setClock('WEEKLY')).toEqual(first);
  });

  it('switching to another clock and back keeps the next pay day', async () => {
    const plain = new Date((await call(app, 'family', { token: parent })).json.family.nextMonthAt);
    now = new Date(now.getTime() + 6 * DAY);
    await setClock('MANUAL');
    expect(await setClock('WEEKLY')).toEqual(plain);
    const first = await setDay((plain.getUTCDay() + 1) % 7);
    await setClock('MANUAL');
    expect(await setClock('WEEKLY')).toEqual(first);
  });

  it('trying out days never moves pay day more than 10.5 days from the last one', async () => {
    const paid = now.getTime();
    for (const day of [4, 0, 3, 6, 1, 5, 2, 4, 6]) {
      const next = (await setDay(day)).getTime();
      expect(next - paid).toBeGreaterThan(3.5 * DAY);
      expect(next - paid).toBeLessThanOrEqual(10.5 * DAY);
    }
    expect((await setDay(null)).getTime() - paid).toBeLessThanOrEqual(7 * DAY);
  });

  it('going back to no fixed day keeps the pay day that is already planned', async () => {
    const paid = now.getTime();
    now = new Date(paid + 4 * DAY);
    const planned = await setDay((now.getUTCDay() + 6) % 7);
    now = new Date(paid + 8 * DAY);
    expect(await setDay(null)).toEqual(planned);
  });

  it('after a long absence at most 12 months are paid and the clock is up to date', async () => {
    now = new Date(now.getTime() + 20 * 7 * DAY + 60_000);
    const f = await catchUp(t.db, familyId, now);
    expect(f.gameMonth).toBe(12);
    expect(now.getTime() - f.lastTickAt.getTime()).toBeLessThan(DAY);
    expect((await catchUp(t.db, familyId, now)).gameMonth).toBe(12);
  });
});

describe('money waiting for an answer', () => {
  it('cannot be asked for, moved or spent a second time', async () => {
    await settings({ approvalRules: { spendOverCents: 500, loans: true, investments: true, withdrawals: true } });
    await give(2000);
    const spend = (amountCents: number) => call(app, 'spend', { token: kid, body: { bucket: 'SPEND', amountCents, category: 'Toys' } });
    const big = (await spend(1800)).json;
    expect(big.status).toBe('PENDING');
    const item = (await call(app, 'createStoreItem', { token: parent, body: { title: 'Movie', emoji: '🎬', priceCents: 1000 } })).json;
    expect((await call(app, 'requestStoreItem', { token: kid, params: { id: item.id } })).status).toBe(409);
    expect((await move('SPEND', 'GIVE', 2000)).status).toBe(409);
    expect((await spend(300)).status).toBe(409);
    expect((await spend(200)).status).toBe(200);
    expect((await decide(big.id)).status).toBe(200);
    expect(await wallet(app, kid, 'SPEND')).toBe(0);
  });

  it('counts in the month it is approved, so the same savings are matched once', async () => {
    await settings({ allowanceCents: 0, savingsApr: 0, matchPercent: 1, matchCapCents: 5000 });
    await give(1000);
    await move('SPEND', 'SAVE', 1000);
    await advance();
    expect(await wallet(app, kid, 'SAVE')).toBe(2000);
    const out = (await move('SAVE', 'SPEND', 1000)).json;
    expect(out.status).toBe('PENDING');
    expect((await call(app, 'gameOverview', { token: kid })).json.wallets.find((w: { bucket: string }) => w.bucket === 'SAVE')).toMatchObject({ balanceCents: 2000, availableCents: 1000 });
    await advance();
    await decide(out.id);
    await move('SPEND', 'SAVE', 1000);
    await advance();
    expect(await wallet(app, kid, 'SAVE')).toBe(2000);
  });
});

describe('ending sessions', () => {
  it('removing a device signs it out, and only it', async () => {
    const lost = await signIn();
    const tablet = await signIn();
    const devices = await t.db.trustedDevice.findMany({ where: { familyId }, include: { sessions: true }, orderBy: { createdAt: 'asc' } });
    // a renewed session still belongs to its device
    const renewed = (await call(app, 'refresh', { body: { refreshToken: lost.refreshToken } })).json;
    expect((await call(app, 'removeDevice', { token: parent, params: { id: devices[1]!.id } })).status).toBe(200);
    expect((await call(app, 'gameOverview', { token: renewed.accessToken })).status).toBe(401);
    expect((await call(app, 'refresh', { body: { refreshToken: renewed.refreshToken } })).status).toBe(401);
    expect((await call(app, 'pinLogin', { body: { deviceToken: lost.deviceToken, userId: kidId, pin: '1357' } })).status).toBe(401);
    const still = await call(app, 'refresh', { body: { refreshToken: tablet.refreshToken } });
    expect((await call(app, 'gameOverview', { token: still.json.accessToken })).status).toBe(200);
  });

  it('a tablet that stays signed in counts as used', async () => {
    const tablet = await signIn();
    const { deviceId } = await t.db.refreshToken.findFirstOrThrow({ where: { userId: kidId }, orderBy: { createdAt: 'desc' } });
    await t.db.trustedDevice.update({ where: { id: deviceId! }, data: { lastSeenAt: new Date(0) } });
    expect((await call(app, 'refresh', { body: { refreshToken: tablet.refreshToken } })).status).toBe(200);
    expect((await t.db.trustedDevice.findUniqueOrThrow({ where: { id: deviceId! } })).lastSeenAt.getTime()).toBeGreaterThan(0);
  });

  it('a new PIN ends the kid’s sessions', async () => {
    const s = await signIn();
    await call(app, 'setChildPin', { token: parent, params: { id: kidId }, body: { pin: '8642' } });
    expect((await call(app, 'gameOverview', { token: s.accessToken })).status).toBe(401);
    expect((await call(app, 'refresh', { body: { refreshToken: s.refreshToken } })).status).toBe(401);
    expect((await signIn('8642')).accessToken).toBeTruthy();
  });
});

it('goals share the savings cap instead of each getting all of it', () => {
  // $400 in four goals, 100% a year on the first $100 and 5% above: about $9.58 a month for all four together
  const months = monthsToTarget(100_00, 140_00, 0, 1, 100_00, { balance: 400_00, deposit: 0 })!;
  expect(months).toBeGreaterThanOrEqual(14);
  expect(months).toBeLessThanOrEqual(17);
});

describe('bank files from other countries', () => {
  it('keeps descriptions in any script apart', () => {
    expect(normalizeDescription('セブン')).not.toBe(normalizeDescription('ローソン'));
    expect(normalizeDescription('  ＡＭＡＺＯＮ*Mktp ')).toBe('amazon mktp');
    expect(normalizeDescription('Whole Foods #12')).toBe('whole foods 12');
  });
  it('reads their headers and amounts', () => {
    expect(detectColumns(['Date', 'Description', 'Amount (JPY)'])?.amount).toBe(2);
    expect(detectColumns(['Date', 'Description', 'Amount USD'])?.amount).toBe(2);
    const read = (s: string, currency: string) => parseAmountCents(s, currencyInfo(currency));
    expect(read('kr -50.00', 'SEK')).toBe(-5000);
    expect(read('50.00 zł', 'PLN')).toBe(5000);
    expect(read('R50.00', 'ZAR')).toBe(5000);
    for (const s of ['ZAR 1,250.00', '1,250.00 ZAR', 'ZAR1,250.00', 'R 1,250.00']) expect(read(s, 'ZAR'), s).toBe(125_000);
    for (const s of ['-EUR 1,250.00', '(EUR 1,250.00)', 'EUR -1,250.00', '-€1,250.00', '1,250.00- EUR']) expect(read(s, 'EUR'), s).toBe(-125_000);
    expect(read('KSh 5.00', 'KES')).toBe(500);
    expect(read('1,500円', 'JPY')).toBe(1500);
    expect(read('₹1,23,456.00', 'INR')).toBe(12_345_600);
    for (const s of ['1,23', '1,2345', '12,34,56']) expect(read(s, 'INR'), s).toBeNull();
  });
});
