import { env } from '../env';
import { badRequest } from '../lib/errors';
import { mailConfigured } from '../lib/mailer';
import { isPushEndpoint, vapidKeys } from '../lib/push';
import type { HandlerGroup } from '../types';
import { signupOpen } from './onboarding';

/** a parent of the seeded demo family */
export const DEMO_EMAIL = 'parent@familydream.test';

export const systemHandlers = {
  async config({ db }) {
    return { signupOpen: await signupOpen(db), demo: env.isDev, emailReset: mailConfigured() };
  },

  async pushKey({ db }) {
    return { publicKey: (await vapidKeys(db)).publicKey };
  },

  async pushSubscribe({ db, auth, body }) {
    if (!isPushEndpoint(body.endpoint)) throw badRequest('That is not a known push service', 'BAD_PUSH_ENDPOINT');
    const data = { userId: auth.id, p256dh: body.keys.p256dh, auth: body.keys.auth };
    // a shared tablet belongs to whoever turned notifications on last
    await db.pushSubscription.upsert({ where: { endpoint: body.endpoint }, update: data, create: { endpoint: body.endpoint, ...data } });
    return { ok: true as const };
  },

  async pushUnsubscribe({ db, auth, body }) {
    await db.pushSubscription.deleteMany({ where: { endpoint: body.endpoint, userId: auth.id } });
    return { ok: true as const };
  },
} satisfies HandlerGroup<'config' | 'pushKey' | 'pushSubscribe' | 'pushUnsubscribe'>;
