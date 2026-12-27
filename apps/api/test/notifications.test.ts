import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, kidToken, parentToken, setupApp, wallet, type TestCtx } from './helpers';

interface N { id: string; kind: string; createdAt: string; title: string; body: string; link: string | null; readAt: string | null }

let t: TestCtx;
let alex: string;
let sam: string;
let mia: string;
let leo: string;
beforeAll(async () => {
  t = await setupApp();
  alex = await parentToken(t.app);
  sam = await parentToken(t.app, 'sam@familydream.test');
  mia = await kidToken(t.app, t.ids.mia, '1234');
  leo = await kidToken(t.app, t.ids.leo, '5678');
});
afterAll(() => t.close());

const list = async (token: string, unreadOnly?: boolean) => {
  const r = await call(t.app, 'notifications', { token, query: { unreadOnly: unreadOnly ? 'true' : undefined } });
  expect(r.status).toBe(200);
  return r.json as { items: N[]; unread: number };
};
/** notifications created after `before` (ids not in the earlier list) */
const fresh = async (token: string, before: { items: N[] }) => {
  const seen = new Set(before.items.map((n) => n.id));
  return (await list(token)).items.filter((n) => !seen.has(n.id));
};

describe('notifications', () => {
  it('a kid request that needs approval notifies every parent, and the decision notifies the kid', async () => {
    // the demo data already has a request waiting, and that money can't be used twice
    await call(t.app, 'reward', { token: alex, body: { userId: t.ids.mia, amountCents: 3000, memo: 'Top up' } });
    const [a0, s0, m0] = [await list(alex), await list(sam), await list(mia)];
    const r = await call(t.app, 'spend', { token: mia, body: { bucket: 'SPEND', amountCents: 2100, category: 'Toys', memo: 'Lego' } });
    expect(r.json.status).toBe('PENDING');
    for (const [tok, before] of [[alex, a0], [sam, s0]] as const) {
      const n = await fresh(tok, before);
      expect(n).toHaveLength(1);
      expect(n[0]).toMatchObject({ kind: 'APPROVAL_NEEDED', link: '/family/approvals', readAt: null });
      expect(n[0]!.title).toContain('Mia');
    }
    expect(await fresh(mia, m0)).toHaveLength(0); // the kid isn't told about their own request

    await call(t.app, 'decide', { token: alex, params: { kind: 'TXN', id: r.json.id }, body: { decision: 'APPROVE' } });
    const approved = await fresh(mia, m0);
    expect(approved.map((n) => n.kind)).toContain('REQUEST_APPROVED');
    expect(approved.find((n) => n.kind === 'REQUEST_APPROVED')!.link).toBe('/play/spend');

    await call(t.app, 'reward', { token: alex, body: { userId: t.ids.mia, amountCents: 3000, memo: 'top up' } });
    const m1 = await list(mia);
    const big = await call(t.app, 'spend', { token: mia, body: { bucket: 'SPEND', amountCents: 2050, category: 'Games' } });
    await call(t.app, 'decide', { token: sam, params: { kind: 'TXN', id: big.json.id }, body: { decision: 'REJECT' } });
    expect((await fresh(mia, m1)).map((n) => n.kind)).toEqual(['REQUEST_DECLINED']);
  });

  it('a loan request needing approval notifies parents; approval tells the kid', async () => {
    const [a0, m0] = [await list(alex), await list(mia)];
    const req = await call(t.app, 'requestLoan', { token: mia, body: { principalCents: 1000, termMonths: 2, purpose: 'Book' } });
    expect(req.json.status).toBe('REQUESTED');
    expect((await fresh(alex, a0)).map((n) => n.kind)).toEqual(['APPROVAL_NEEDED']);
    await call(t.app, 'decide', { token: alex, params: { kind: 'LOAN', id: req.json.id }, body: { decision: 'APPROVE' } });
    const n = (await fresh(mia, m0)).find((x) => x.kind === 'REQUEST_APPROVED');
    expect(n?.link).toBe('/play/borrow');
  });

  it('a chore marked done asks the parents; approving it tells the kid they were paid', async () => {
    const chores = await call(t.app, 'listChores', { token: leo });
    const open = chores.json.find((c: { status: string }) => c.status === 'OPEN');
    const [a0, l0] = [await list(alex), await list(leo)];
    await call(t.app, 'completeChore', { token: leo, params: { id: open.id } });
    expect((await fresh(alex, a0)).map((n) => n.kind)).toEqual(['APPROVAL_NEEDED']);
    await call(t.app, 'decide', { token: alex, params: { kind: 'CHORE', id: open.id }, body: { decision: 'APPROVE' } });
    const kinds = (await fresh(leo, l0)).map((n) => n.kind);
    expect(kinds).toContain('CHORE_PAID');
    expect(kinds).not.toContain('REQUEST_APPROVED');
  });

  it('a parent reward notifies the kid', async () => {
    const m0 = await list(mia);
    await call(t.app, 'reward', { token: alex, body: { userId: t.ids.mia, amountCents: 500, memo: 'Great report card' } });
    const n = await fresh(mia, m0);
    const reward = n.find((x) => x.kind === 'REWARD')!;
    expect(reward.title).toContain('$5.00');
    expect(reward.body).toContain('Great report card');
  });

  it('an unlocked achievement notifies the kid', async () => {
    await t.db.achievementUnlock.deleteMany({ where: { userId: t.ids.leo, achievementId: 'budget-boss' } });
    const l0 = await list(leo);
    await call(t.app, 'putBudget', { token: leo, body: { items: [{ category: 'Toys', plannedCents: 100 }] } });
    const n = (await fresh(leo, l0)).filter((x) => x.kind === 'ACHIEVEMENT');
    const boss = n.filter((x) => x.title.includes('Budget Boss'));
    expect(boss).toHaveLength(1);
    expect(boss[0]).toMatchObject({ link: '/trophies' });
  });

  it('a missed loan payment notifies the kid and the parents exactly once', async () => {
    const req = await call(t.app, 'requestLoan', { token: mia, body: { principalCents: 2000, termMonths: 2, purpose: 'Scooter' } });
    await call(t.app, 'decide', { token: alex, params: { kind: 'LOAN', id: req.json.id }, body: { decision: 'APPROVE' } });
    // empty Spend so the payment can't be covered
    const spendBal = await wallet(t.app, mia, 'SPEND');
    await t.db.wallet.update({ where: { userId_bucket: { userId: t.ids.mia, bucket: 'SPEND' } }, data: { balanceCents: 0 } });
    const [a0, m0] = [await list(alex), await list(mia)];
    await call(t.app, 'advanceMonth', { token: alex, body: { months: 2 } });
    const loans = await call(t.app, 'listLoans', { token: mia });
    const missed = loans.json.flatMap((l: { payments: { status: string; dueMonth: number }[] }) => l.payments).filter((p: { status: string }) => p.status === 'MISSED');
    expect(missed.length).toBeGreaterThan(0);
    const kidN = (await fresh(mia, m0)).filter((n) => n.kind === 'LOAN_PAYMENT_MISSED');
    const parentN = (await fresh(alex, a0)).filter((n) => n.kind === 'LOAN_PAYMENT_MISSED');
    expect(kidN).toHaveLength(missed.length);
    expect(parentN).toHaveLength(missed.length);
    expect(kidN[0]!.link).toBe('/play/borrow');
    expect(parentN[0]!.title).toContain('Mia');
    // re-reading (another lazy clock pass with nothing elapsed) adds nothing
    expect((await fresh(mia, m0)).filter((n) => n.kind === 'LOAN_PAYMENT_MISSED')).toHaveLength(missed.length);
    await t.db.wallet.update({ where: { userId_bucket: { userId: t.ids.mia, bucket: 'SPEND' } }, data: { balanceCents: spendBal } });
  });

  it('is scoped to the signed-in member', async () => {
    const miaN = await list(mia);
    const leoN = await list(leo);
    const alexN = await list(alex);
    expect(leoN.items.length).toBeGreaterThan(0);
    const leoIds = new Set(leoN.items.map((n) => n.id));
    expect(miaN.items.some((n) => leoIds.has(n.id))).toBe(false);
    expect(alexN.items.some((n) => leoIds.has(n.id))).toBe(false); // parents only see their own too
    // marking someone else's ids does nothing
    const leoUnread = leoN.unread;
    expect(leoUnread).toBeGreaterThan(0);
    await call(t.app, 'markNotificationsRead', { token: mia, body: { ids: [...leoIds] } });
    expect((await list(leo)).unread).toBe(leoUnread);
  });

  it('lists newest first, filters unread, and marks some or all as read', async () => {
    const all = await list(alex);
    expect(all.items.length).toBeGreaterThan(2);
    expect(all.items.length).toBeLessThanOrEqual(50);
    const times = all.items.map((n) => n.createdAt);
    expect([...times].sort().reverse()).toEqual(times);
    expect(all.unread).toBe(all.items.filter((n) => !n.readAt).length);

    const target = all.items[0]!;
    expect((await call(t.app, 'markNotificationsRead', { token: alex, body: { ids: [target.id] } })).status).toBe(200);
    const after = await list(alex);
    expect(after.unread).toBe(all.unread - 1);
    expect(after.items.find((n) => n.id === target.id)!.readAt).not.toBeNull();
    expect((await list(alex, true)).items.some((n) => n.id === target.id)).toBe(false);

    await call(t.app, 'markNotificationsRead', { token: alex, body: {} });
    const none = await list(alex, true);
    expect(none.unread).toBe(0);
    expect(none.items).toHaveLength(0);
    expect((await list(sam)).unread).toBeGreaterThan(0); // the other parent is untouched
  });

  it('runs the lazy game clock before listing, so month-end notifications show right away', async () => {
    const fam = await t.db.family.findUniqueOrThrow({ where: { id: t.ids.familyId } });
    await t.db.family.update({ where: { id: fam.id }, data: { gameClockMode: 'DAILY', lastTickAt: new Date(Date.now() - 86_400_000 - 60_000) } });
    await list(mia);
    expect((await t.db.family.findUniqueOrThrow({ where: { id: fam.id } })).gameMonth).toBe(fam.gameMonth + 1);
  });

  it('needs a signed-in member', async () => {
    expect((await call(t.app, 'notifications', {})).status).toBe(401);
  });
});
