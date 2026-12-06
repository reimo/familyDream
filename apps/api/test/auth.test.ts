import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, setupApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await setupApp()));
afterAll(() => t.close());

describe('auth', () => {
  it('parent logs in with email + password', async () => {
    const r = await call(t.app, 'login', { body: { email: 'parent@familydream.test', password: 'demo1234' } });
    expect(r.status).toBe(200);
    expect(r.json.user.role).toBe('PARENT');
    expect(r.json.family.joinCode).toBe('RIVERA');
    const me = await call(t.app, 'me', { token: r.json.accessToken });
    expect(me.json.user.displayName).toBe('Alex Rivera');
    expect(me.json.settings).toBeNull();
  });

  it('rejects a wrong password and a child email-less login', async () => {
    const r = await call(t.app, 'login', { body: { email: 'parent@familydream.test', password: 'nope' } });
    expect(r.status).toBe(401);
    expect(r.json.error).toBe('INVALID_CREDENTIALS');
    const v = await call(t.app, 'login', { body: { email: 'not-an-email', password: 'x' } });
    expect(v.status).toBe(400);
  });

  it('kids pick a profile by family code and sign in with a PIN', async () => {
    const p = await call(t.app, 'familyProfiles', { params: { code: 'rivera' } });
    expect(p.status).toBe(200);
    expect(p.json.profiles.map((x: { displayName: string }) => x.displayName)).toEqual(['Mia', 'Leo']);
    const ok = await call(t.app, 'pinLogin', { body: { familyCode: 'RIVERA', userId: t.ids.mia, pin: '1234' } });
    expect(ok.status).toBe(200);
    expect(ok.json.user.role).toBe('CHILD');
    expect(ok.json.user.ageBand).toBe('10-13');
    const bad = await call(t.app, 'pinLogin', { body: { familyCode: 'RIVERA', userId: t.ids.leo, pin: '1234' } });
    expect(bad.status).toBe(401);
    const wrongFamily = await call(t.app, 'pinLogin', { body: { familyCode: 'NOPE', userId: t.ids.mia, pin: '1234' } });
    expect(wrongFamily.status).toBe(401);
    expect((await call(t.app, 'familyProfiles', { params: { code: 'NOPE' } })).status).toBe(404);
  });

  it('rotates refresh tokens and detects reuse', async () => {
    const login = await call(t.app, 'pinLogin', { body: { familyCode: 'RIVERA', userId: t.ids.leo, pin: '5678' } });
    const first = login.json.refreshToken as string;
    const r1 = await call(t.app, 'refresh', { body: { refreshToken: first } });
    expect(r1.status).toBe(200);
    expect(r1.json.refreshToken).not.toBe(first);
    expect(r1.json.user.id).toBe(t.ids.leo);
    // the old token is single-use
    const reuse = await call(t.app, 'refresh', { body: { refreshToken: first } });
    expect(reuse.status).toBe(401);
    // reuse revokes the whole chain, including the newest token
    const after = await call(t.app, 'refresh', { body: { refreshToken: r1.json.refreshToken } });
    expect(after.status).toBe(401);
  });

  it('logout revokes the refresh token', async () => {
    const login = await call(t.app, 'login', { body: { email: 'sam@familydream.test', password: 'demo1234' } });
    const out = await call(t.app, 'logout', { token: login.json.accessToken, body: { refreshToken: login.json.refreshToken } });
    expect(out.status).toBe(200);
    expect((await call(t.app, 'refresh', { body: { refreshToken: login.json.refreshToken } })).status).toBe(401);
  });

  it('requires a valid bearer token', async () => {
    expect((await call(t.app, 'me')).status).toBe(401);
    expect((await call(t.app, 'me', { token: 'garbage' })).status).toBe(401);
  });
});
