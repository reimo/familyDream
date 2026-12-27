import { creditPerks, monthlyInterest } from '@familydream/finance';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { monthsToTarget } from '../src/game/goals';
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

describe('loan quote', () => {
  it('quotes Mia the credit-perk terms that requestLoan enforces', async () => {
    const q = await call(t.app, 'loanQuote', { token: mia });
    expect(q.status).toBe(200);
    const ov = await call(t.app, 'gameOverview', { token: mia });
    const perks = creditPerks(ov.json.credit.score);
    // the limit counts what she still owes (active loans) and has asked for (pending requests)
    const loans = (await call(t.app, 'listLoans', { token: mia })).json as { status: string; balanceCents: number; principalCents: number }[];
    const owed = loans.reduce((s, l) => s + (l.status === 'ACTIVE' ? l.balanceCents : l.status === 'REQUESTED' ? l.principalCents : 0), 0);
    expect(owed).toBeGreaterThan(0); // seed: an active bike loan + a pending concert loan
    expect(q.json).toMatchObject({
      creditScore: ov.json.credit.score,
      creditBand: ov.json.credit.band,
      maxPrincipalCents: Math.max(0, Math.floor(10_000 * perks.limitMultiplier) - owed),
      limitMultiplier: perks.limitMultiplier,
      aprDiscount: perks.aprDiscount,
      perksLabel: perks.label,
      needsApproval: true,
    });
    expect(q.json.apr).toBeCloseTo(Math.max(0, q.json.baseApr - perks.aprDiscount), 4);

    // a parent can ask for the same quote
    const pq = await call(t.app, 'loanQuote', { token: parent, query: { userId: t.ids.mia } });
    expect(pq.json).toEqual(q.json);

    // the quote's max is exactly what the bank will lend
    const over = await call(t.app, 'requestLoan', { token: mia, body: { principalCents: q.json.maxPrincipalCents + 1, termMonths: 3, purpose: 'Bike' } });
    expect(over.json.error).toBe('OVER_LOAN_LIMIT');
    const atMax = await call(t.app, 'requestLoan', { token: mia, body: { principalCents: q.json.maxPrincipalCents, termMonths: 3, purpose: 'Bike' } });
    expect(atMax.status).toBe(200);
    expect(atMax.json.apr).toBeCloseTo(q.json.apr, 4);

    // the pending request uses up the rest of the limit: the quote shrinks and another request is refused
    const after = await call(t.app, 'loanQuote', { token: mia });
    expect(after.json.maxPrincipalCents).toBe(0);
    const more = await call(t.app, 'requestLoan', { token: mia, body: { principalCents: 100, termMonths: 3, purpose: 'Skates' } });
    expect(more.status).toBe(400);
    expect(more.json.error).toBe('OVER_LOAN_LIMIT');
  });

  it('a parent-approved loan keeps counting; a declined one frees the limit', async () => {
    const pending = (await call(t.app, 'listLoans', { token: mia })).json.filter((l: { status: string }) => l.status === 'REQUESTED');
    expect(pending.length).toBeGreaterThan(0);
    // decline every pending request: the limit grows back by their principal
    const before = (await call(t.app, 'loanQuote', { token: mia })).json.maxPrincipalCents;
    for (const l of pending) await call(t.app, 'decide', { token: parent, params: { kind: 'LOAN', id: l.id }, body: { decision: 'REJECT' } });
    const freed = (await call(t.app, 'loanQuote', { token: mia })).json.maxPrincipalCents;
    expect(freed).toBeGreaterThan(before);
    // borrow part of it and get it approved: the quote shrinks by that much
    const r = await call(t.app, 'requestLoan', { token: mia, body: { principalCents: 500, termMonths: 2, purpose: 'Book' } });
    expect(r.status).toBe(200);
    expect((await call(t.app, 'loanQuote', { token: mia })).json.maxPrincipalCents).toBe(freed - 500);
    await call(t.app, 'decide', { token: parent, params: { kind: 'LOAN', id: r.json.id }, body: { decision: 'APPROVE' } });
    expect((await call(t.app, 'loanQuote', { token: mia })).json.maxPrincipalCents).toBe(freed - 500);
    const over = await call(t.app, 'requestLoan', { token: mia, body: { principalCents: freed - 500 + 1, termMonths: 2, purpose: 'Too much' } });
    expect(over.json.error).toBe('OVER_LOAN_LIMIT');
  });

  it('is refused like requestLoan when borrowing is off, and kids only see their own', async () => {
    const leoQ = await call(t.app, 'loanQuote', { token: leo });
    expect(leoQ.status).toBe(403);
    expect(leoQ.json.error).toBe('FEATURE_DISABLED');
    expect((await call(t.app, 'loanQuote', { token: parent, query: { userId: t.ids.leo } })).status).toBe(403);
    const peek = await call(t.app, 'loanQuote', { token: leo, query: { userId: t.ids.mia } });
    expect(peek.status).toBe(403);
    expect(peek.json.error).toBe('NOT_YOUR_DATA');
  });

  it('parents get a quote without approval', async () => {
    const q = await call(t.app, 'loanQuote', { token: parent });
    expect(q.status).toBe(200);
    expect(q.json.needsApproval).toBe(false);
  });
});

describe('kid goals', () => {
  it('projects months to go with deposits plus monthly interest', () => {
    expect(monthsToTarget(1000, 500, 0, 0.05)).toBe(0);
    expect(monthsToTarget(0, 1000, 250, 0)).toBe(4);
    expect(monthsToTarget(0, 1000, 0, 0.05)).toBeNull();
    expect(monthsToTarget(0, 10_000_000, 100, 0.05)).toBeNull(); // > 10 years
    // one month = deposit, then interest (same order as the game clock)
    const one = 1000 + 100 + monthlyInterest(1100, 0.12);
    expect(monthsToTarget(1000, one, 100, 0.12)).toBe(1);
    expect(monthsToTarget(1000, one + 1, 100, 0.12)).toBe(2);
  });

  it('create → list → delete', async () => {
    const save = await wallet(t.app, mia, 'SAVE');
    const c = await call(t.app, 'createKidGoal', { token: mia, body: { name: 'New bike', emoji: '🚲', targetCents: save + 5000 } });
    expect(c.status).toBe(200);
    expect(c.json).toMatchObject({ userId: t.ids.mia, name: 'New bike', emoji: '🚲', savedCents: 0, progressCents: 0, achievedAt: null });
    expect(c.json.monthsToGo).toBeGreaterThan(0);

    const l = await call(t.app, 'listKidGoals', { token: mia });
    expect(l.json.map((g: { id: string }) => g.id)).toContain(c.json.id);
    // a parent can see a kid's goals; another kid can't
    const p = await call(t.app, 'listKidGoals', { token: parent, query: { userId: t.ids.mia } });
    expect(p.json.find((g: { id: string }) => g.id === c.json.id)).toEqual(c.json);
    expect((await call(t.app, 'listKidGoals', { token: leo, query: { userId: t.ids.mia } })).status).toBe(403);
    expect((await call(t.app, 'listKidGoals', { token: leo })).json.some((g: { id: string }) => g.id === c.json.id)).toBe(false);

    // only the owner (or a parent) can delete
    const leoDel = await call(t.app, 'deleteKidGoal', { token: leo, params: { id: c.json.id } });
    expect(leoDel.status).toBe(403);
    expect((await call(t.app, 'deleteKidGoal', { token: mia, params: { id: c.json.id } })).status).toBe(200);
    expect((await call(t.app, 'deleteKidGoal', { token: mia, params: { id: c.json.id } })).status).toBe(404);
    expect((await call(t.app, 'listKidGoals', { token: mia })).json.some((g: { id: string }) => g.id === c.json.id)).toBe(false);
  });

  it('is reached when enough is set aside, announced once, and stays reached after the money is spent', async () => {
    await call(t.app, 'reward', { token: parent, body: { userId: t.ids.mia, amountCents: 300, memo: 'goal help' } });
    await call(t.app, 'transfer', { token: mia, body: { from: 'SPEND', to: 'SAVE', amountCents: 300 } });
    const goal = await call(t.app, 'createKidGoal', { token: mia, body: { name: 'Scarf', emoji: '🧣', targetCents: 300 } });
    // Save holds far more than the target, but nothing is set aside yet
    expect(goal.json).toMatchObject({ savedCents: 0, progressCents: 0, achievedAt: null });
    const done = await call(t.app, 'allocateKidGoal', { token: mia, params: { id: goal.json.id }, body: { amountCents: 500 } });
    // never more than the goal costs
    expect(done.json).toMatchObject({ savedCents: 300, progressCents: 300, monthsToGo: 0 });
    expect(done.json.achievedAt).not.toBeNull();

    await call(t.app, 'advanceMonth', { token: parent, body: { months: 1 } }); // the tick doesn't re-announce
    const named = (r: { json: { items: { kind: string; title: string; body: string }[] } }) =>
      r.json.items.filter((n) => n.kind === 'GOAL_REACHED' && `${n.title} ${n.body}`.includes('Scarf'));
    expect(named(await call(t.app, 'notifications', { token: mia }))).toHaveLength(1);
    expect(named(await call(t.app, 'notifications', { token: parent }))).toHaveLength(1);

    const freed = await call(t.app, 'allocateKidGoal', { token: mia, params: { id: goal.json.id }, body: { amountCents: -300 } });
    expect(freed.json).toMatchObject({ savedCents: 0, progressCents: 300, monthsToGo: 0 });
  });

  it('a parent can delete a goal of a kid in the family', async () => {
    const g = await call(t.app, 'createKidGoal', { token: leo, body: { name: 'Lego', emoji: '🧱', targetCents: 99_999 } });
    expect(g.status).toBe(200);
    expect(g.json.monthsToGo === null || g.json.monthsToGo > 0).toBe(true);
    expect((await call(t.app, 'deleteKidGoal', { token: parent, params: { id: g.json.id } })).status).toBe(200);
  });

  it('caps active goals at 10', async () => {
    await t.db.kidGoal.deleteMany({ where: { userId: t.ids.leo } });
    for (let i = 0; i < 10; i++) {
      expect((await call(t.app, 'createKidGoal', { token: leo, body: { name: `Goal ${i}`, emoji: '⭐', targetCents: 1_000_000 } })).status).toBe(200);
    }
    const r = await call(t.app, 'createKidGoal', { token: leo, body: { name: 'One more', emoji: '⭐', targetCents: 1_000_000 } });
    expect(r.status).toBe(409);
    expect(r.json.error).toBe('TOO_MANY_GOALS');
  });
});

describe('achievements seen', () => {
  it('overview keeps reporting new achievements until they are marked seen; only the given ids are marked', async () => {
    // make sure there are at least two unseen unlocks to tell apart
    const unlocks = await t.db.achievementUnlock.findMany({ where: { userId: t.ids.mia }, orderBy: { unlockedAt: 'asc' } });
    expect(unlocks.length).toBeGreaterThanOrEqual(2);
    await t.db.achievementUnlock.updateMany({ where: { userId: t.ids.mia, achievementId: { in: unlocks.slice(0, 2).map((u) => u.achievementId) } }, data: { seen: false } });

    const first = await call(t.app, 'gameOverview', { token: mia });
    expect(first.json.newAchievements.length).toBeGreaterThanOrEqual(2);
    const again = await call(t.app, 'gameOverview', { token: mia });
    expect(again.json.newAchievements).toEqual(first.json.newAchievements);
    // a parent viewing the kid's overview doesn't clear them either
    await call(t.app, 'gameOverview', { token: parent, query: { userId: t.ids.mia } });

    // marking one id leaves the others new
    const [one, ...rest] = first.json.newAchievements as string[];
    expect((await call(t.app, 'markAchievementsSeen', { token: mia, body: { ids: [one] } })).status).toBe(200);
    expect((await call(t.app, 'gameOverview', { token: mia })).json.newAchievements).toEqual(rest);

    // someone else marking the same ids touches only their own unlocks
    expect((await call(t.app, 'markAchievementsSeen', { token: parent, body: { ids: rest } })).status).toBe(200);
    expect((await call(t.app, 'gameOverview', { token: mia })).json.newAchievements).toEqual(rest);

    // no ids = all of them
    expect((await call(t.app, 'markAchievementsSeen', { token: mia, body: {} })).status).toBe(200);
    expect((await call(t.app, 'gameOverview', { token: mia })).json.newAchievements).toEqual([]);
  });
});
