import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { checkAllBalances, findBalanceIssues } from '../src/game/balanceCheck';
import { alignToPayDay, monthEndsUntil, nextPayDay } from '../src/game/calendar';
import { parseAmountCents } from '../src/real/csv';
import { currencyInfo } from '@familydream/schemas';
import { call, kidToken, parentToken, setupApp, wallet, type TestCtx } from './helpers';

/** savings cap, balance check, family store, allowance day and currency, on a new family with a clock we control */
const DAY = 86_400_000;
let t: TestCtx;
let app: FastifyInstance;
let now: Date;
let parent: string;
let kid: string;
let kidId: string;
let familyId: string;
let n = 0;
const signup = (extra: object = {}) =>
  app.inject({ method: 'POST', url: '/auth/signup', remoteAddress: `10.3.0.${++n}`, payload: { familyName: 'Bank', displayName: 'Pat', email: `pat${n}@v3.test`, password: 'longenough', ...extra } });
async function newFamily(extra: object = {}) {
  const s = (await signup(extra)).json();
  parent = s.accessToken;
  familyId = s.family.id;
  kidId = (await call(app, 'addChild', { token: parent, body: { displayName: 'Kai', birthYear: now.getFullYear() - 12, avatar: '🦊', pin: '1357' } })).json.id;
  kid = (await call(app, 'pinLogin', { body: { familyCode: s.family.joinCode, userId: kidId, pin: '1357' } })).json.accessToken;
  return s.family;
}
beforeAll(async () => (t = await setupApp()));
afterAll(() => t.close());
beforeEach(async () => {
  now = new Date();
  app = await buildApp({ db: t.db, now: () => now, checkResponses: false });
  await newFamily();
});
afterEach(() => app.close());

const settings = (body: object) => call(app, 'updateChildSettings', { token: parent, params: { id: kidId }, body });
const give = (amountCents: number) => call(app, 'reward', { token: parent, body: { userId: kidId, amountCents, memo: 'x' } });
const move = (amountCents: number) => call(app, 'transfer', { token: kid, body: { from: 'SPEND', to: 'SAVE', amountCents } });
const advance = () => call(app, 'advanceMonth', { token: parent, body: { months: 1 } });
const overview = async () => (await call(app, 'gameOverview', { token: kid })).json;
const inbox = async (token: string) => (await call(app, 'notifications', { token })).json.items as { kind: string; title: string; body: string }[];

describe('savings interest with a cap', () => {
  beforeEach(() => settings({ allowanceCents: 0, matchPercent: 0 }));
  it('new kids start on the bank rate without a cap', async () => {
    expect(await overview()).toMatchObject({ savingsApr: 0.05, savingsCapCents: null });
  });
  it('24% shows up as 2% of $20 each game month, and only up to the cap', async () => {
    await settings({ savingsApr: 0.24, savingsCapCents: 500_00 });
    await give(20_00);
    await move(20_00);
    await advance();
    expect(await wallet(app, kid, 'SAVE')).toBe(20_40);
    await give(1179_60);
    await move(1179_60);
    await advance();
    // $500 at 2% + $700 at 5%/12
    expect(await wallet(app, kid, 'SAVE')).toBe(1200_00 + 12_92);
  });
  it('a kid cannot change it, and 0 is not a cap', async () => {
    expect((await call(app, 'updateChildSettings', { token: kid, params: { id: kidId }, body: { savingsApr: 1 } })).status).toBe(403);
    expect((await settings({ savingsCapCents: 0 })).status).toBe(400);
  });
});

describe('family store', () => {
  const add = async (priceCents = 500, title = 'Movie night') => (await call(app, 'createStoreItem', { token: parent, body: { title, emoji: '🍿', priceCents } })).json;
  const ask = (id: string) => call(app, 'requestStoreItem', { token: kid, params: { id } });
  const decide = (id: string, decision: string) => call(app, 'decide', { token: parent, params: { kind: 'TXN', id }, body: { decision } });
  const deliver = (id: string, token = parent) => call(app, 'markStoreDelivered', { token, params: { id } });

  it('request → approve → handed over', async () => {
    const item = await add();
    expect((await ask(item.id)).status).toBe(409); // no money yet
    await give(1000);
    const o = (await ask(item.id)).json;
    expect(o).toMatchObject({ state: 'WAITING', title: '🍿 Movie night', amountCents: 500, itemId: item.id });
    expect((await ask(item.id)).json.error).toBe('ALREADY_ASKED');
    expect(await wallet(app, kid, 'SPEND')).toBe(1000);
    expect((await deliver(o.id)).status).toBe(409); // not approved yet
    expect((await decide(o.id, 'APPROVE')).status).toBe(200);
    expect(await wallet(app, kid, 'SPEND')).toBe(500);
    expect((await call(app, 'checkIn', { token: parent })).json.storeOwed).toHaveLength(1);
    expect((await deliver(o.id, kid)).status).toBe(403);
    expect((await deliver(o.id)).json.state).toBe('DELIVERED');
    expect((await deliver(o.id)).status).toBe(409);
    expect((await call(app, 'checkIn', { token: parent })).json.storeOwed).toHaveLength(0);
    expect((await inbox(kid)).map((i) => i.kind)).toContain('STORE_DELIVERED');
    // it can be bought again
    expect((await ask(item.id)).status).toBe(200);
  });

  it('declined keeps the money', async () => {
    const item = await add();
    await give(1000);
    const o = (await ask(item.id)).json;
    await decide(o.id, 'REJECT');
    expect(await wallet(app, kid, 'SPEND')).toBe(1000);
    expect((await call(app, 'listStoreOrders', { token: kid })).json[0].state).toBe('DECLINED');
    expect((await deliver(o.id)).status).toBe(409);
  });

  it('waiting rewards and waiting cash share the same money', async () => {
    const item = await add(600);
    await give(1000);
    await ask(item.id);
    expect((await overview()).wallets.find((w: { bucket: string }) => w.bucket === 'SPEND').availableCents).toBe(400);
    expect((await call(app, 'requestCashOut', { token: kid, body: { amountCents: 500 } })).status).toBe(409);
    expect((await call(app, 'requestCashOut', { token: kid, body: { amountCents: 400 } })).status).toBe(200);
    expect((await ask((await add(100, 'Sticker')).id)).status).toBe(409);
  });

  it('a new price or a deleted reward leaves earlier requests alone', async () => {
    const item = await add();
    await give(1000);
    const o = (await ask(item.id)).json;
    await call(app, 'updateStoreItem', { token: parent, params: { id: item.id }, body: { priceCents: 900 } });
    await call(app, 'deleteStoreItem', { token: parent, params: { id: item.id } });
    await decide(o.id, 'APPROVE');
    expect(await wallet(app, kid, 'SPEND')).toBe(500);
    expect((await deliver(o.id)).json).toMatchObject({ title: '🍿 Movie night', amountCents: 500 });
  });

  it('hidden rewards are only for parents to see; kids and other families cannot edit', async () => {
    const item = await add();
    await give(1000);
    await call(app, 'updateStoreItem', { token: parent, params: { id: item.id }, body: { hidden: true } });
    expect((await call(app, 'listStoreItems', { token: kid })).json).toHaveLength(0);
    expect((await call(app, 'listStoreItems', { token: parent })).json).toHaveLength(1);
    expect((await ask(item.id)).status).toBe(404);
    await call(app, 'updateStoreItem', { token: parent, params: { id: item.id }, body: { hidden: false } });
    expect((await call(app, 'createStoreItem', { token: kid, body: { title: 'X', emoji: '🍿', priceCents: 1 } })).status).toBe(403);
    expect((await call(app, 'requestStoreItem', { token: parent, params: { id: item.id } })).json.error).toBe('KIDS_ONLY');
    const other = await parentToken(t.app);
    const mia = await kidToken(t.app, t.ids.mia, '1234');
    expect((await call(app, 'requestStoreItem', { token: mia, params: { id: item.id } })).status).toBe(404);
    expect((await call(app, 'updateStoreItem', { token: other, params: { id: item.id }, body: { priceCents: 1 } })).status).toBe(404);
    expect((await call(app, 'deleteStoreItem', { token: other, params: { id: item.id } })).status).toBe(404);
    const o = (await ask(item.id)).json;
    expect((await call(app, 'markStoreDelivered', { token: other, params: { id: o.id } })).status).toBe(404);
    expect((await call(app, 'exportFamily', { token: parent })).json.data.storeItems).toHaveLength(1);
  });
});

describe('allowance day', () => {
  const SAT = 6;
  const setDay = (day: number | null, timeZone = 'America/New_York') => call(app, 'setAllowanceDay', { token: parent, body: { day, timeZone } });
  const start = (iso: string) => t.db.family.update({ where: { id: familyId }, data: { lastTickAt: new Date(iso), createdAt: new Date(iso) } });
  const month = async () => (await call(app, 'gameOverview', { token: kid })).json.gameMonth as number;

  it('is 07:00 local time, also across daylight saving', () => {
    expect(nextPayDay(new Date('2026-03-01T12:00:00Z'), SAT, 'America/New_York').toISOString()).toBe('2026-03-07T12:00:00.000Z');
    // clocks went forward on Sunday 8 March
    expect(nextPayDay(new Date('2026-03-07T12:00:00Z'), SAT, 'America/New_York').toISOString()).toBe('2026-03-14T11:00:00.000Z');
    expect(nextPayDay(new Date('2026-03-07T12:00:00Z'), 0, 'America/New_York').toISOString()).toBe('2026-03-08T11:00:00.000Z');
    // Saturday morning in Auckland is still Friday in UTC
    expect(nextPayDay(new Date('2026-06-01T00:00:00Z'), SAT, 'Pacific/Auckland').toISOString()).toBe('2026-06-05T19:00:00.000Z');
  });

  it('counts one month per week, over both clock changes', () => {
    const f = { gameClockMode: 'WEEKLY' as const, lastTickAt: new Date('2026-01-03T12:00:00Z'), allowanceDay: SAT, timeZone: 'America/New_York' };
    const ends = monthEndsUntil(f, new Date('2027-01-02T12:00:00Z'));
    expect(ends).toHaveLength(52);
    expect(ends.every((d) => d.getUTCDay() === SAT && [11, 12].includes(d.getUTCHours()))).toBe(true);
  });

  it('the first pay day is ahead and 3.5 to 10.5 days after the last one, whatever day is picked', () => {
    const last = new Date('2026-05-06T15:00:00Z');
    for (let h = 0; h < 168; h += 5) {
      for (let day = 0; day < 7; day++) {
        const at = new Date(last.getTime() + h * 3_600_000);
        const first = nextPayDay(alignToPayDay(last, at, day, 'Europe/Paris'), day, 'Europe/Paris');
        expect(first.getTime()).toBeGreaterThan(at.getTime());
        expect(first.getTime() - last.getTime()).toBeGreaterThan(3.5 * DAY);
        expect(first.getTime() - last.getTime()).toBeLessThanOrEqual(Math.max(10.5 * DAY, h * 3_600_000 + 7 * DAY));
      }
    }
  });

  it('pays on the chosen day, once, and returns to plain weeks when cleared', async () => {
    await start(now.toISOString());
    const day = (now.getUTCDay() + 5) % 7;
    const f = (await setDay(day, 'UTC')).json;
    expect(f.allowanceDay).toBe(day);
    const due = new Date(f.nextMonthAt);
    expect(due.getUTCDay()).toBe(day);
    expect(due.getUTCHours()).toBe(7);
    const m = await month();
    now = new Date(due.getTime() - 60_000);
    expect(await month()).toBe(m);
    now = new Date(due.getTime() + 60_000);
    expect(await month()).toBe(m + 1);
    expect(await month()).toBe(m + 1);
    const cleared = (await setDay(null, 'UTC')).json;
    expect(cleared.allowanceDay).toBeNull();
    expect(cleared.nextMonthAt).toBe(new Date(due.getTime() + 7 * DAY).toISOString());
  });

  it('survives a trip through another clock', async () => {
    await setDay(SAT, 'UTC');
    expect(new Date((await call(app, 'setClock', { token: parent, body: { mode: 'DAILY' } })).json.nextMonthAt).getTime()).toBe(now.getTime() + DAY);
    const back = (await call(app, 'setClock', { token: parent, body: { mode: 'WEEKLY' } })).json;
    expect(new Date(back.nextMonthAt).getUTCDay()).toBe(SAT);
    expect(new Date(back.nextMonthAt).getTime()).toBeGreaterThan(now.getTime());
    expect((await call(app, 'setClock', { token: parent, body: { mode: 'MANUAL' } })).json.nextMonthAt).toBeNull();
  });

  it('refuses bad input and kids', async () => {
    expect((await setDay(7)).status).toBe(400);
    expect((await setDay(1, 'Mars/Base')).status).toBe(400);
    expect((await call(app, 'setAllowanceDay', { token: kid, body: { day: 1, timeZone: 'UTC' } })).status).toBe(403);
  });
});

describe('balance check', () => {
  const run = async () => (await call(app, 'runBalanceCheck', { token: parent })).json;
  it('finds nothing wrong in the demo family or after normal use', async () => {
    expect(await findBalanceIssues(t.db, t.ids.familyId)).toEqual([]);
    await give(5000);
    await move(2000);
    await settings({ savingsApr: 0.24, savingsCapCents: 1000, matchPercent: 0.5, matchCapCents: 500 });
    await call(app, 'requestCashOut', { token: kid, body: { amountCents: 100 } }); // waiting requests don't count
    await advance();
    expect((await run()).issues).toEqual([]);
  });

  it('reports a changed wallet, tells parents once, and never changes the money', async () => {
    await give(5000);
    await t.db.wallet.updateMany({ where: { userId: kidId, bucket: 'SPEND' }, data: { balanceCents: 5700 } });
    const wrong = { userId: kidId, bucket: 'SPEND', walletCents: 5700, historyCents: 5000 };
    expect((await run()).issues).toEqual([expect.objectContaining(wrong)]);
    await give(100); // both sides move, the gap stays
    await run();
    const told = (await inbox(parent)).filter((i) => i.title === "A balance doesn't add up");
    expect(told).toHaveLength(1);
    expect(told[0]!.body).toContain('$57.00');
    expect(await wallet(app, kid, 'SPEND')).toBe(5800);
    await t.db.wallet.updateMany({ where: { userId: kidId, bucket: 'SPEND' }, data: { balanceCents: 5100 } });
    expect((await run()).issues).toEqual([]);
    expect((await call(app, 'balanceCheck', { token: kid })).status).toBe(403);
  });

  it('the job checks each family once a day', async () => {
    const at = async () => (await t.db.family.findUniqueOrThrow({ where: { id: familyId } })).balanceCheckAt?.getTime();
    await checkAllBalances(t.db, now);
    expect(await at()).toBe(now.getTime());
    await checkAllBalances(t.db, new Date(now.getTime() + DAY / 2));
    expect(await at()).toBe(now.getTime());
    await checkAllBalances(t.db, new Date(now.getTime() + DAY));
    expect(await at()).toBe(now.getTime() + DAY);
  });
});

describe('currency', () => {
  it('defaults to dollars, takes a listed code and refuses others', async () => {
    expect((await signup()).json().family.currency).toBe('USD');
    expect((await signup({ currency: 'EUR' })).json().family.currency).toBe('EUR');
    for (const currency of ['jpy', 'IDR', 'XXX']) expect((await signup({ currency })).statusCode, currency).toBe(400);
  });

  it('messages use the family’s currency', async () => {
    await newFamily({ currency: 'GBP' });
    await give(5000);
    await call(app, 'requestCashOut', { token: kid, body: { amountCents: 600 } });
    expect((await call(app, 'approvals', { token: parent })).json[0].title).toBe('Swap £6.00 of play money for real cash');
    await settings({ allowanceCents: 1000 });
    await advance();
    const texts = [...(await inbox(parent)), ...(await inbox(kid))].flatMap((i) => [i.title, i.body]);
    const recap = (await call(app, 'monthRecap', { token: kid })).json.messages as string[];
    expect([...texts, ...recap].join(' ')).toContain('£');
    expect([...texts, ...recap].join(' ')).not.toContain('$');
  });

  it('yen has no decimals, from starting settings to bank files', async () => {
    const family = await newFamily({ currency: 'JPY' });
    expect(family.currency).toBe('JPY');
    const kai = (await call(app, 'family', { token: parent })).json.members.find((m: { id: string }) => m.id === kidId);
    expect(kai.settings.allowanceCents).toBe(1000); // ¥1,000
    await give(5000);
    await call(app, 'requestCashOut', { token: kid, body: { amountCents: 600 } });
    expect((await call(app, 'approvals', { token: parent })).json[0].title).toBe('Swap ¥600 of play money for real cash');
    const a = (await call(app, 'createAccount', { token: parent, body: { name: 'Bank', type: 'CHECKING', institution: null, balanceCents: 0, apr: null, minPaymentCents: null, creditLimitCents: null } })).json;
    const csv = 'Date,Description,Amount\n2026-11-01,Lawson,-1500\n2026-11-02,Pay,"¥250,000"\n2026-11-03,Odd,12.50';
    const r = (await call(app, 'importTransactions', { token: parent, body: { accountId: a.id, csv } })).json;
    expect(r.rows.map((x: { amountCents: number }) => x.amountCents)).toEqual([-1500, 250_000, 0]);
    expect(r.errors).toBe(1);
  });

  it('built-in amounts are ten times bigger in won', async () => {
    await newFamily({ currency: 'KRW' });
    const kai = (await call(app, 'family', { token: parent })).json.members.find((m: { id: string }) => m.id === kidId);
    expect(kai.settings).toMatchObject({ allowanceCents: 10_000, loanLimitCents: 50_000, approvalRules: { spendOverCents: 15_000 } });
    await give(10_000);
    await move(10_000);
    const won = await inbox(kid);
    expect(won.some((i) => i.title.includes('Century Saver'))).toBe(false);
    await give(90_000);
    await move(90_000);
    expect((await inbox(kid)).find((i) => i.title.includes('Century Saver'))?.body).toBe('Have ₩100,000 in your Save bucket.');
  });

  it('statement amounts may carry a listed currency code or symbol', () => {
    for (const s of ['EUR 12.00', '12.00 GBP', '£12.00', '₦12.00', '12.00']) expect(parseAmountCents(s), s).toBe(1200);
    expect(parseAmountCents('abc12.00')).toBeNull();
    for (const s of ['1500', '1,500', '¥1,500', 'JPY 1500', '1500.00']) expect(parseAmountCents(s, currencyInfo('JPY')), s).toBe(1500);
    for (const s of ['1500.50', '1.500', '1.000', '12,50']) expect(parseAmountCents(s, currencyInfo('JPY')), s).toBeNull();
  });
});
