import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { clearRateLimit, sha256 } from '../src/lib/auth';
import { setMailer, type MailMessage } from '../src/lib/mailer';
import { resetRateKeys } from '../src/handlers/account';
import { call, kidToken, parentToken, setupApp, type TestCtx } from './helpers';

let t: TestCtx;
const outbox: MailMessage[] = [];
const IP = '127.0.0.1';
const PARENT = 'parent@familydream.test';
const SAM = 'sam@familydream.test';

beforeAll(async () => {
  t = await setupApp();
  setMailer({ async send(m) { outbox.push(m); } });
});
afterAll(async () => {
  setMailer(null);
  await t.close();
});

const resetLimits = (...emails: string[]) => {
  for (const e of emails) for (const k of resetRateKeys(IP, e)) clearRateLimit(k);
};
beforeEach(() => {
  outbox.length = 0;
  resetLimits(PARENT, SAM, 'nobody@familydream.test', 'mia@familydream.test');
});

const tokenFrom = (m: MailMessage) => {
  const match = /reset-password\?token=([A-Za-z0-9_\-%]+)/.exec(m.text);
  expect(match).not.toBeNull();
  return decodeURIComponent(match![1]!);
};

async function requestToken(email: string): Promise<string> {
  const r = await call(t.app, 'requestPasswordReset', { body: { email } });
  expect(r.status).toBe(200);
  expect(outbox).toHaveLength(1);
  return tokenFrom(outbox.pop()!);
}

describe('forgot password', () => {
  it('answers ok for an unknown email and sends nothing', async () => {
    const r = await call(t.app, 'requestPasswordReset', { body: { email: 'nobody@familydream.test' } });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true });
    expect(outbox).toHaveLength(0);
  });

  it('emails a parent a link with a single-use token stored only as a hash', async () => {
    const r = await call(t.app, 'requestPasswordReset', { body: { email: '  Parent@FamilyDream.test ' } });
    expect(r.json).toEqual({ ok: true });
    expect(outbox).toHaveLength(1);
    const mail = outbox[0]!;
    expect(mail.to).toBe(PARENT);
    expect(mail.text).toContain('http://localhost:8090/reset-password?token=');
    const token = tokenFrom(mail);
    expect(token.length).toBeGreaterThanOrEqual(40);
    const row = await t.db.passwordResetToken.findUniqueOrThrow({ where: { tokenHash: sha256(token) } });
    expect(row.userId).toBe(t.ids.alex);
    expect(row.usedAt).toBeNull();
    const ttl = row.expiresAt.getTime() - row.createdAt.getTime();
    expect(ttl).toBeGreaterThan(29 * 60_000);
    expect(ttl).toBeLessThanOrEqual(30 * 60_000 + 1000);
    // the raw token is never stored
    expect(await t.db.passwordResetToken.findFirst({ where: { tokenHash: token } })).toBeNull();
  });

  it('a newer request invalidates the earlier link', async () => {
    const first = await requestToken(SAM);
    const second = await requestToken(SAM);
    expect(second).not.toBe(first);
    const bad = await call(t.app, 'resetPassword', { body: { token: first, password: 'newpass-123' } });
    expect(bad.status).toBe(400);
    expect(bad.json.error).toBe('INVALID_RESET_TOKEN');
  });

  it('kids (even with an email on file) cannot request a reset', async () => {
    await t.db.user.update({ where: { id: t.ids.mia }, data: { email: 'mia@familydream.test' } });
    const r = await call(t.app, 'requestPasswordReset', { body: { email: 'mia@familydream.test' } });
    expect(r.json).toEqual({ ok: true });
    expect(outbox).toHaveLength(0);
    await t.db.user.update({ where: { id: t.ids.mia }, data: { email: null } });
  });

  it('rate-limits per email: still ok, but stops sending', async () => {
    for (let i = 0; i < 5; i++) {
      const r = await call(t.app, 'requestPasswordReset', { body: { email: SAM } });
      expect(r.status).toBe(200);
    }
    expect(outbox).toHaveLength(5);
    const limited = await call(t.app, 'requestPasswordReset', { body: { email: SAM } });
    expect(limited.status).toBe(200);
    expect(limited.json).toEqual({ ok: true });
    expect(outbox).toHaveLength(5);
  });

  it('rate-limits per IP across different emails', async () => {
    for (let i = 0; i < 10; i++) await call(t.app, 'requestPasswordReset', { body: { email: `nobody${i}@familydream.test` } });
    const r = await call(t.app, 'requestPasswordReset', { body: { email: PARENT } });
    expect(r.json).toEqual({ ok: true });
    expect(outbox).toHaveLength(0);
  });
});

describe('reset password', () => {
  it('rejects unknown tokens', async () => {
    const r = await call(t.app, 'resetPassword', { body: { token: 'x'.repeat(43), password: 'whatever-123' } });
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('INVALID_RESET_TOKEN');
  });

  it('rejects expired tokens', async () => {
    const token = await requestToken(SAM);
    await t.db.passwordResetToken.update({ where: { tokenHash: sha256(token) }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const r = await call(t.app, 'resetPassword', { body: { token, password: 'newpass-123' } });
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('INVALID_RESET_TOKEN');
  });

  it('sets the new password once, revokes sessions, and audits', async () => {
    const before = await call(t.app, 'login', { body: { email: SAM, password: 'demo1234' } });
    expect(before.status).toBe(200);
    const token = await requestToken(SAM);

    const r = await call(t.app, 'resetPassword', { body: { token, password: 'brand-new-pw' } });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true });

    // single use
    const again = await call(t.app, 'resetPassword', { body: { token, password: 'another-pw-1' } });
    expect(again.status).toBe(400);
    expect(again.json.error).toBe('INVALID_RESET_TOKEN');

    // old refresh token no longer works
    expect((await call(t.app, 'refresh', { body: { refreshToken: before.json.refreshToken } })).status).toBe(401);
    // old password fails, new one works
    expect((await call(t.app, 'login', { body: { email: SAM, password: 'demo1234' } })).status).toBe(401);
    expect((await call(t.app, 'login', { body: { email: SAM, password: 'brand-new-pw' } })).status).toBe(200);

    const sam = await t.db.user.findUniqueOrThrow({ where: { email: SAM } });
    const audit = await t.db.auditLog.findFirst({ where: { actorId: sam.id, action: 'auth.passwordReset' } });
    expect(audit).not.toBeNull();
  });

  it('validates password length', async () => {
    const token = await requestToken(PARENT);
    const r = await call(t.app, 'resetPassword', { body: { token, password: 'short' } });
    expect(r.status).toBe(400);
  });
});

describe('change password', () => {
  it('needs the right current password and a different new one', async () => {
    const login = await call(t.app, 'login', { body: { email: PARENT, password: 'demo1234' } });
    const token = login.json.accessToken as string;

    const wrong = await call(t.app, 'changePassword', { token, body: { currentPassword: 'nope-nope', newPassword: 'whatever-123' } });
    expect(wrong.status).toBe(400);
    expect(wrong.json.error).toBe('WRONG_PASSWORD');

    const same = await call(t.app, 'changePassword', { token, body: { currentPassword: 'demo1234', newPassword: 'demo1234' } });
    expect(same.status).toBe(400);
    expect(same.json.error).toBe('SAME_PASSWORD');

    const ok = await call(t.app, 'changePassword', { token, body: { currentPassword: 'demo1234', newPassword: 'changed-pw-1' } });
    expect(ok.status).toBe(200);
    expect((await call(t.app, 'refresh', { body: { refreshToken: login.json.refreshToken } })).status).toBe(401);
    expect((await call(t.app, 'login', { body: { email: PARENT, password: 'demo1234' } })).status).toBe(401);
    expect((await call(t.app, 'login', { body: { email: PARENT, password: 'changed-pw-1' } })).status).toBe(200);

    // the access token used for the change is revoked too (other devices lose their sessions at once)
    expect((await call(t.app, 'me', { token })).status).toBe(401);

    // put it back for the other tests
    const fresh = (await call(t.app, 'login', { body: { email: PARENT, password: 'changed-pw-1' } })).json.accessToken as string;
    const restore = await call(t.app, 'changePassword', { token: fresh, body: { currentPassword: 'changed-pw-1', newPassword: 'demo1234' } });
    expect(restore.status).toBe(200);
  });

  it('is parent-only', async () => {
    const kid = await kidToken(t.app, t.ids.mia, '1234');
    const r = await call(t.app, 'changePassword', { token: kid, body: { currentPassword: '1234', newPassword: 'whatever-123' } });
    expect(r.status).toBe(403);
  });
});

describe('update profile', () => {
  it('parents can change name and avatar', async () => {
    const token = await parentToken(t.app);
    const r = await call(t.app, 'updateProfile', { token, body: { displayName: 'Alex R.', avatar: '🦉' } });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ id: t.ids.alex, displayName: 'Alex R.', avatar: '🦉' });
    const me = await call(t.app, 'me', { token });
    expect(me.json.user.displayName).toBe('Alex R.');
  });

  it('kids can change their avatar but not their name', async () => {
    const token = await kidToken(t.app, t.ids.leo, '5678');
    const r = await call(t.app, 'updateProfile', { token, body: { displayName: 'Boss Leo', avatar: '🚀' } });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ id: t.ids.leo, displayName: 'Leo', avatar: '🚀' });
  });

  it('an empty patch returns the current user', async () => {
    const token = await kidToken(t.app, t.ids.mia, '1234');
    const r = await call(t.app, 'updateProfile', { token, body: {} });
    expect(r.status).toBe(200);
    expect(r.json.id).toBe(t.ids.mia);
  });
});
