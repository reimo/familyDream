import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, kidToken, parentToken, setupApp, type TestCtx } from './helpers';

let t: TestCtx;
let parent: string;
let mia: string;
let other: { token: string; userId: string };

beforeAll(async () => {
  t = await setupApp();
  parent = await parentToken(t.app);
  mia = await kidToken(t.app, t.ids.mia, '1234');
  const r = await call(t.app, 'signup', {
    body: { familyName: 'The Other Family', displayName: 'Olive', email: 'olive@other.test', password: 'other1234' },
  });
  expect(r.status).toBe(200);
  other = { token: r.json.accessToken, userId: r.json.user.id };
});
afterAll(() => t.close());

const thisYear = new Date().getFullYear();

describe('updateMember', () => {
  it('parents edit a kid (name, avatar, birth year)', async () => {
    const r = await call(t.app, 'updateMember', {
      token: parent,
      params: { id: t.ids.leo },
      body: { displayName: 'Leonardo', avatar: '🐙', birthYear: thisYear - 10 },
    });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ id: t.ids.leo, displayName: 'Leonardo', avatar: '🐙', birthYear: thisYear - 10, ageBand: '10-13' });
    expect(r.json.settings).not.toBeNull();
    const fam = await call(t.app, 'family', { token: parent });
    expect(fam.json.members.find((m: { id: string }) => m.id === t.ids.leo).displayName).toBe('Leonardo');
    const audit = await t.db.auditLog.findFirst({ where: { action: 'member.update' } });
    expect(audit).not.toBeNull();
  });

  it('kid birth years must give an age of 4–18', async () => {
    for (const birthYear of [thisYear - 2, thisYear - 30]) {
      const r = await call(t.app, 'updateMember', { token: parent, params: { id: t.ids.mia }, body: { birthYear } });
      expect(r.status).toBe(400);
    }
  });

  it('parents edit a co-parent, but not their birth year', async () => {
    const r = await call(t.app, 'updateMember', { token: parent, params: { id: t.ids.sam }, body: { displayName: 'Samantha', avatar: '🐼' } });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ displayName: 'Samantha', avatar: '🐼', role: 'PARENT', settings: null });
    const bad = await call(t.app, 'updateMember', { token: parent, params: { id: t.ids.sam }, body: { birthYear: thisYear - 40 } });
    expect(bad.status).toBe(400);
    const self = await call(t.app, 'updateMember', { token: parent, params: { id: t.ids.alex }, body: { avatar: '🦁' } });
    expect(self.status).toBe(200);
  });

  it('members of other families are 404, kids are forbidden', async () => {
    expect((await call(t.app, 'updateMember', { token: other.token, params: { id: t.ids.mia }, body: { displayName: 'x' } })).status).toBe(404);
    expect((await call(t.app, 'updateMember', { token: parent, params: { id: other.userId }, body: { displayName: 'x' } })).status).toBe(404);
    expect((await call(t.app, 'updateMember', { token: mia, params: { id: t.ids.mia }, body: { displayName: 'x' } })).status).toBe(403);
  });
});

describe('exportFamily', () => {
  it('exports every section without hashes or tokens', async () => {
    const r = await call(t.app, 'exportFamily', { token: parent });
    expect(r.status).toBe(200);
    expect(r.json.version).toBe(1);
    const d = r.json.data;
    for (const k of [
      'family', 'members', 'childSettings', 'accounts', 'transactions', 'goals', 'chores', 'wallets', 'virtualTxns',
      'loans', 'creditEvents', 'holdings', 'budgets', 'lessonProgress', 'achievements', 'kidGoals', 'notifications',
    ]) expect(d).toHaveProperty(k);
    expect(d.family.name).toBe('The Rivera Family');
    expect(d.members).toHaveLength(4);
    expect(d.members.find((m: { id: string }) => m.id === t.ids.alex).email).toBe('parent@familydream.test');
    expect(d.accounts.length).toBeGreaterThan(0);
    expect(d.transactions.length).toBeGreaterThan(0);
    expect(d.loans.length).toBeGreaterThan(0);
    expect(d.loans[0]).toHaveProperty('payments');
    expect(d.wallets.length).toBeGreaterThan(0);

    const keys: string[] = [];
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { keys.push(k); walk(x); }
    };
    walk(r.json);
    expect(keys.filter((k) => /hash|token/i.test(k))).toEqual([]);
    const text = JSON.stringify(r.json);
    expect(text).not.toMatch(/\$argon2|\$2[aby]\$/);
    // nothing from the other family leaks in
    expect(text).not.toContain('olive@other.test');
  });

  it('is parent only', async () => {
    expect((await call(t.app, 'exportFamily', { token: mia })).status).toBe(403);
  });
});

describe('removeMember', () => {
  it('kids are forbidden, other families are 404, you cannot remove yourself', async () => {
    expect((await call(t.app, 'removeMember', { token: mia, params: { id: t.ids.leo } })).status).toBe(403);
    expect((await call(t.app, 'removeMember', { token: other.token, params: { id: t.ids.leo } })).status).toBe(404);
    expect((await call(t.app, 'removeMember', { token: parent, params: { id: other.userId } })).status).toBe(404);
    const self = await call(t.app, 'removeMember', { token: parent, params: { id: t.ids.alex } });
    expect(self.status).toBe(400);
    expect(self.json.error).toBe('CANT_REMOVE_SELF');
  });

  it('removes a kid together with all their game data', async () => {
    for (const id of [t.ids.mia, t.ids.leo]) {
      const before = await t.db.user.findUniqueOrThrow({
        where: { id },
        include: { _count: { select: { wallets: true, virtualTxns: true, chores: true, loans: true, holdings: true } } },
      });
      expect(before._count.wallets).toBeGreaterThan(0);
    }
    const counts = async (id: string) => ({
      wallets: await t.db.wallet.count({ where: { userId: id } }),
      txns: await t.db.virtualTxn.count({ where: { userId: id } }),
      chores: await t.db.chore.count({ where: { assigneeId: id } }),
      loans: await t.db.loan.count({ where: { borrowerId: id } }),
      holdings: await t.db.holding.count({ where: { userId: id } }),
      settings: await t.db.childSettings.count({ where: { userId: id } }),
      tokens: await t.db.refreshToken.count({ where: { userId: id } }),
    });
    // Mia has a session (refresh token) from beforeAll
    expect((await counts(t.ids.mia)).tokens).toBeGreaterThan(0);
    const miaLoans = (await t.db.loan.findMany({ where: { borrowerId: t.ids.mia } })).map((l) => l.id);

    for (const id of [t.ids.mia, t.ids.leo]) {
      const r = await call(t.app, 'removeMember', { token: parent, params: { id } });
      expect(r.status).toBe(200);
      expect(await t.db.user.findUnique({ where: { id } })).toBeNull();
      expect(await counts(id)).toEqual({ wallets: 0, txns: 0, chores: 0, loans: 0, holdings: 0, settings: 0, tokens: 0 });
    }
    expect(await t.db.loanPayment.count({ where: { loanId: { in: miaLoans } } })).toBe(0);
    const fam = await call(t.app, 'family', { token: parent });
    expect(fam.json.members.map((m: { id: string }) => m.id).sort()).toEqual([t.ids.alex, t.ids.sam].sort());
    const audit = await t.db.auditLog.findMany({ where: { action: 'member.remove' } });
    expect(audit).toHaveLength(2);
    expect(audit[0]?.payload).not.toMatch(/hash/i);
    // a removed kid can no longer sign in
    const pin = await call(t.app, 'pinLogin', { body: { familyCode: 'RIVERA', userId: t.ids.leo, pin: '5678' } });
    expect(pin.status).toBe(401);
  });

  it('removes a co-parent', async () => {
    const r = await call(t.app, 'removeMember', { token: parent, params: { id: t.ids.sam } });
    expect(r.status).toBe(200);
    expect((await call(t.app, 'login', { body: { email: 'sam@familydream.test', password: 'demo1234' } })).status).toBe(401);
  });

  it("a removed or demoted parent's session stops working at once", async () => {
    // LAST_PARENT can't be reached through the API (the caller is always another parent who can't remove
    // themselves); what matters is that an old access token can't be used to act after losing the role
    const u = await setupApp();
    try {
      const alex = await parentToken(u.app);
      const sam = (await call(u.app, 'login', { body: { email: 'sam@familydream.test', password: 'demo1234' } })).json.accessToken as string;
      await u.db.user.update({ where: { id: u.ids.alex }, data: { role: 'CHILD' } });
      const r = await call(u.app, 'removeMember', { token: alex, params: { id: u.ids.sam } });
      expect(r.status).toBe(401);
      expect(r.json.error).toBe('TOKEN_REVOKED');
      // a removed parent can't use their still-unexpired token to add a new parent
      await u.db.user.update({ where: { id: u.ids.alex }, data: { role: 'PARENT' } });
      expect((await call(u.app, 'removeMember', { token: await parentToken(u.app), params: { id: u.ids.sam } })).status).toBe(200);
      const back = await call(u.app, 'addParent', { token: sam, body: { displayName: 'Sneaky', email: 'sneaky@example.test', password: 'longenough', avatar: '🦊' } });
      expect(back.status).toBe(401);
    } finally {
      await u.close();
    }
  });
});

describe('deleteFamily', () => {
  it('needs the right password and the family name', async () => {
    const wrongPw = await call(t.app, 'deleteFamily', { token: parent, body: { password: 'nope-nope', confirmName: 'The Rivera Family' } });
    expect(wrongPw.status).toBe(400);
    expect(wrongPw.json.error).toBe('WRONG_PASSWORD');
    const wrongName = await call(t.app, 'deleteFamily', { token: parent, body: { password: 'demo1234', confirmName: 'The Smith Family' } });
    expect(wrongName.status).toBe(400);
    expect(wrongName.json.error).toBe('CONFIRM_MISMATCH');
    expect(await t.db.family.findUnique({ where: { id: t.ids.familyId } })).not.toBeNull();
    // (Mia was removed earlier in this file, so use a fresh family for the kid check)
    const u = await setupApp();
    try {
      const kid = await kidToken(u.app, u.ids.mia, '1234');
      expect((await call(u.app, 'deleteFamily', { token: kid, body: { password: 'demo1234', confirmName: 'x' } })).status).toBe(403);
    } finally {
      await u.close();
    }
  });

  it('locks out after repeated wrong passwords', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      statuses.push((await call(t.app, 'deleteFamily', { token: other.token, body: { password: 'wrong-wrong', confirmName: 'The Other Family' } })).status);
    }
    expect(statuses.at(-1)).toBe(429);
    // even the right password is refused while locked out
    expect((await call(t.app, 'deleteFamily', { token: other.token, body: { password: 'other1234', confirmName: 'The Other Family' } })).status).toBe(429);
  });

  it('deletes everything, after which the parent cannot sign in', async () => {
    const r = await call(t.app, 'deleteFamily', { token: parent, body: { password: 'demo1234', confirmName: '  the rivera FAMILY ' } });
    expect(r.status).toBe(200);
    expect(await t.db.family.findUnique({ where: { id: t.ids.familyId } })).toBeNull();
    expect(await t.db.user.count({ where: { familyId: t.ids.familyId } })).toBe(0);
    expect(await t.db.financialAccount.count({ where: { familyId: t.ids.familyId } })).toBe(0);
    expect(await t.db.auditLog.count({ where: { familyId: t.ids.familyId } })).toBe(0);
    expect((await call(t.app, 'login', { body: { email: 'parent@familydream.test', password: 'demo1234' } })).status).toBe(401);
    // the other family is untouched
    expect(await t.db.user.findUnique({ where: { id: other.userId } })).not.toBeNull();
  });
});
