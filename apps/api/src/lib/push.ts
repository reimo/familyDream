import * as webpush from 'web-push';
import type { PushSubscription as WebSub } from 'web-push';
import type { NotificationKind } from '@familydream/schemas';
import type { Db, Tx } from '../db';
import { env } from '../env';

/** notifications worth interrupting someone for; the rest only show under the bell */
export const PUSH_KINDS: NotificationKind[] = [
  'APPROVAL_NEEDED', 'LOAN_PAYMENT_DUE', 'LOAN_PAYMENT_MISSED', 'REQUEST_APPROVED', 'REQUEST_DECLINED', 'CHORE_PAID', 'CASH_DELIVERED',
];
/** older than this and it is no longer news (server was off, or the row predates push) */
const MAX_AGE_MS = 60 * 60_000;

interface Vapid { publicKey: string; privateKey: string }

/** the server's push identity: made once, kept in the database so existing subscriptions keep working */
export async function vapidKeys(db: Tx): Promise<Vapid> {
  const row = await db.serverSetting.findUnique({ where: { key: 'vapid' } });
  if (row) return JSON.parse(row.value) as Vapid;
  const made = await db.serverSetting.upsert({ where: { key: 'vapid' }, update: {}, create: { key: 'vapid', value: JSON.stringify(webpush.generateVAPIDKeys()) } });
  return JSON.parse(made.value) as Vapid;
}

/**
 * The browser tells us where to send its messages, so only accept the real push services:
 * otherwise a signed-in member could point the server at any address on its own network.
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
export function isPushEndpoint(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

export type SendPush = (sub: WebSub, payload: string, vapid: Vapid) => Promise<unknown>;
const send: SendPush = (sub, payload, vapid) =>
  webpush.sendNotification(sub, payload, {
    TTL: 24 * 60 * 60,
    timeout: 10_000,
    vapidDetails: { subject: env.appUrl.startsWith('https://') ? env.appUrl : 'https://familydream.invalid', ...vapid },
  });

/**
 * Send notifications that haven't been pushed yet. Runs on a timer instead of inside notify(), so a push
 * never goes out for a transaction that rolled back and a slow push service never holds up a request.
 */
export async function sendPendingPushes(db: Db, now: Date = new Date(), deliver: SendPush = send): Promise<number> {
  const rows = await db.notification.findMany({
    where: { pushedAt: null, kind: { in: PUSH_KINDS }, createdAt: { gte: new Date(now.getTime() - MAX_AGE_MS) }, user: { pushSubs: { some: {} } } },
    include: { user: { select: { pushSubs: true } } },
    orderBy: { createdAt: 'asc' },
    take: 100,
  });
  if (!rows.length) return 0;
  const vapid = await vapidKeys(db);
  let sent = 0;
  for (const n of rows) {
    // claim it first: at most once, even if a second sender runs
    const { count } = await db.notification.updateMany({ where: { id: n.id, pushedAt: null }, data: { pushedAt: now } });
    if (count !== 1) continue;
    const payload = JSON.stringify({ title: n.title, body: n.body, link: n.link ?? '/', tag: n.id });
    await Promise.all(
      n.user.pushSubs.map(async (s) => {
        try {
          await deliver({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, vapid);
          sent++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          // the browser unsubscribed or was reset
          if (status === 404 || status === 410) await db.pushSubscription.deleteMany({ where: { id: s.id } });
          else console.warn(`[push] could not deliver a notification (${status ?? (e as Error).message})`);
        }
      }),
    );
  }
  return sent;
}
