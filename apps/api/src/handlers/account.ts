import { env } from '../env';
import {
  checkLockout,
  clearFailures,
  clearRateLimit,
  overRateLimit,
  hashSecret,
  randomToken,
  recordFailure,
  sha256,
  verifySecret,
} from '../lib/auth';
import { HttpError, badRequest, notFound } from '../lib/errors';
import { getMailer } from '../lib/mailer';
import { toUser } from '../lib/mappers';
import type { HandlerGroup } from '../types';
import { inTx } from './util';

export const RESET_TTL_MS = 30 * 60_000;

/** rate-limit keys for "forgot password" */
export const resetRateKeys = (ip: string, email: string) => [`pwreset:ip:${ip}`, `pwreset:email:${email}`];
/** per client IP (set TRUST_PROXY behind a load balancer so this is the real client): 10 per 15 minutes */
export const RESET_IP_LIMIT = { max: 10, windowMs: 15 * 60_000 };
/** per email: 5 per 15 minutes, so a single inbox can't be flooded */
export const RESET_EMAIL_LIMIT = { max: 5, windowMs: 15 * 60_000 };

const invalidResetToken = () =>
  badRequest('This reset link is invalid or has expired. Request a new one from the sign-in screen.', 'INVALID_RESET_TOKEN');

const ok = { ok: true as const };

function resetEmail(displayName: string, link: string) {
  const text = [
    `Hi ${displayName},`,
    '',
    'Someone (hopefully you) asked to reset the password for your FamilyDream parent account.',
    'Open this link to choose a new password. It expires in 30 minutes and can only be used once:',
    '',
    link,
    '',
    "If you didn't ask for this, you can ignore this email. Your password won't change.",
  ].join('\n');
  const html = `<p>Hi ${escapeHtml(displayName)},</p>
<p>Someone (hopefully you) asked to reset the password for your FamilyDream parent account.</p>
<p><a href="${escapeHtml(link)}">Choose a new password</a>. The link expires in 30 minutes and can only be used once.</p>
<p>If you didn't ask for this, you can ignore this email. Your password won't change.</p>`;
  return { subject: 'Reset your FamilyDream password', text, html };
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const accountHandlers = {
  /**
   * Always answers {ok:true}, whether or not the email exists, is a kid, or is rate-limited,
   * so the endpoint can't be used to discover accounts. Both branches do a token generation
   * plus a small write transaction so timing stays comparable; the email is sent fire-and-forget.
   */
  async requestPasswordReset({ db, body, req, now }) {
    const email = body.email;
    const [ipKey, emailKey] = resetRateKeys(req.ip, email) as [string, string];
    // an IP that is already over its limit doesn't also use up the target email's quota
    const limited =
      overRateLimit(ipKey, RESET_IP_LIMIT.max, RESET_IP_LIMIT.windowMs) ||
      overRateLimit(emailKey, RESET_EMAIL_LIMIT.max, RESET_EMAIL_LIMIT.windowMs);

    const raw = randomToken();
    const tokenHash = sha256(raw);
    const user = await db.user.findUnique({ where: { email } });
    const eligible = !limited && !!user && user.role === 'PARENT' && !!user.passwordHash;

    if (!eligible || !user) {
      // comparable work: same-shaped transaction that matches nothing
      await inTx(db, async (tx) => {
        await tx.passwordResetToken.updateMany({ where: { userId: '__none__', usedAt: null }, data: { usedAt: now } });
        await tx.passwordResetToken.findUnique({ where: { tokenHash } });
      });
      if (limited) req.log.warn({ ip: req.ip }, 'password reset request rate-limited');
      return ok;
    }

    await inTx(db, async (tx) => {
      // only the newest link works
      await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
      await tx.passwordResetToken.create({ data: { userId: user.id, tokenHash, expiresAt: new Date(now.getTime() + RESET_TTL_MS) } });
      await tx.auditLog.create({ data: { familyId: user.familyId, actorId: user.id, action: 'auth.passwordResetRequested', payload: JSON.stringify({ ip: req.ip }) } });
    });

    const link = `${env.appUrl}/reset-password?token=${encodeURIComponent(raw)}`;
    void getMailer()
      .send({ to: email, ...resetEmail(user.displayName, link) })
      .catch((err: unknown) => req.log.error({ err }, 'failed to send password reset email'));
    return ok;
  },

  async resetPassword({ db, body, now }) {
    const tokenHash = sha256(body.token);
    // cheap rejection before paying for argon2
    const row = await db.passwordResetToken.findUnique({ where: { tokenHash }, include: { user: true } });
    if (!row || row.usedAt || row.expiresAt.getTime() <= now.getTime() || row.user.role !== 'PARENT') throw invalidResetToken();

    const passwordHash = await hashSecret(body.password);
    await inTx(db, async (tx) => {
      // single-use, race-safe: only one request can flip usedAt
      const { count } = await tx.passwordResetToken.updateMany({
        where: { id: row.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (count !== 1) throw invalidResetToken();
      await tx.passwordResetToken.updateMany({ where: { userId: row.userId, usedAt: null }, data: { usedAt: now } });
      await tx.user.update({ where: { id: row.userId }, data: { passwordHash } });
      await tx.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: now } });
      await tx.user.update({ where: { id: row.userId }, data: { tokenVersion: { increment: 1 } } });
      await tx.auditLog.create({ data: { familyId: row.user.familyId, actorId: row.userId, action: 'auth.passwordReset', payload: null } });
    });

    if (row.user.email) {
      clearFailures(`pw:${row.user.email}`);
      clearRateLimit(`pwreset:email:${row.user.email}`);
    }
    return ok;
  },

  /**
   * Revokes ALL of the user's refresh tokens (signs out every other device). The API can't tell
   * which refresh token belongs to the caller, so the app re-signs-in with the new password right
   * after success to get a fresh session for this device.
   */
  async changePassword({ db, auth, body, now }) {
    const key = `pwchange:${auth.id}`;
    if (checkLockout(key)) throw new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Too many tries. Wait a few minutes and try again.');
    const user = await db.user.findUnique({ where: { id: auth.id } });
    if (!user) throw notFound('Account not found');
    // 400 (not 401) so the client doesn't treat it as an expired session
    if (!(await verifySecret(user.passwordHash, body.currentPassword))) {
      recordFailure(key);
      throw badRequest('Your current password is not right', 'WRONG_PASSWORD');
    }
    clearFailures(key);
    if (body.newPassword === body.currentPassword) throw badRequest('Pick a password different from your current one', 'SAME_PASSWORD');

    const passwordHash = await hashSecret(body.newPassword);
    await inTx(db, async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
      await tx.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } });
      await tx.user.update({ where: { id: user.id }, data: { tokenVersion: { increment: 1 } } });
      await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
      await tx.auditLog.create({ data: { familyId: user.familyId, actorId: user.id, action: 'account.changePassword', payload: null } });
    });
    if (user.email) clearFailures(`pw:${user.email}`);
    return ok;
  },

  /** Parents: displayName + avatar. Kids: avatar only — a displayName from a kid is silently ignored. */
  async updateProfile({ db, auth, body }) {
    const data: { displayName?: string; avatar?: string } = {};
    if (body.avatar !== undefined) data.avatar = body.avatar;
    if (body.displayName !== undefined && auth.role === 'PARENT') data.displayName = body.displayName;
    return inTx(db, async (tx) => {
      const user = Object.keys(data).length
        ? await tx.user.update({ where: { id: auth.id }, data })
        : await tx.user.findUnique({ where: { id: auth.id } });
      if (!user) throw notFound('Account not found');
      if (Object.keys(data).length) {
        await tx.auditLog.create({ data: { familyId: user.familyId, actorId: auth.id, action: 'account.updateProfile', payload: JSON.stringify(data) } });
      }
      return toUser(user);
    });
  },
} satisfies HandlerGroup<'requestPasswordReset' | 'resetPassword' | 'changePassword' | 'updateProfile'>;
