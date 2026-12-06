import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, kidToken, parentToken, setupApp, type TestCtx } from './helpers';

let t: TestCtx;
let mia: string;
let parent: string;
beforeAll(async () => {
  t = await setupApp();
  mia = await kidToken(t.app, t.ids.mia, '1234');
  parent = await parentToken(t.app);
});
afterAll(() => t.close());

describe('role-based access', () => {
  it('children never reach /real/*', async () => {
    for (const name of ['realDashboard', 'listAccounts', 'listGoals', 'listTransactions'] as const) {
      const r = await call(t.app, name, { token: mia });
      expect(r.status).toBe(403);
    }
  });

  it("children cannot read another member's game or learn data", async () => {
    for (const name of ['gameOverview', 'gameTxns', 'listLoans', 'listChores', 'getBudget', 'learnProgress'] as const) {
      expect((await call(t.app, name, { token: mia, query: { userId: t.ids.leo } })).status).toBe(403);
      expect((await call(t.app, name, { token: mia, query: { userId: t.ids.mia } })).status).toBe(200);
    }
  });

  it('children cannot use parent-only endpoints', async () => {
    expect((await call(t.app, 'approvals', { token: mia })).status).toBe(403);
    expect((await call(t.app, 'advanceMonth', { token: mia, body: { months: 1 } })).status).toBe(403);
    expect((await call(t.app, 'reward', { token: mia, body: { userId: t.ids.mia, amountCents: 100000, memo: 'lol' } })).status).toBe(403);
  });

  it('parents can view a child, but not members of other families', async () => {
    const r = await call(t.app, 'gameOverview', { token: parent, query: { userId: t.ids.leo } });
    expect(r.status).toBe(200);
    expect(r.json.member.displayName).toBe('Leo');
    expect((await call(t.app, 'gameOverview', { token: parent, query: { userId: 'someone-else' } })).status).toBe(404);
  });

  it('features hidden by a parent are refused', async () => {
    const leo = await kidToken(t.app, t.ids.leo, '5678');
    const r = await call(t.app, 'requestLoan', { token: leo, body: { principalCents: 500, termMonths: 2, purpose: 'toy' } });
    expect(r.status).toBe(403);
    expect(r.json.error).toBe('FEATURE_DISABLED');
  });
});
