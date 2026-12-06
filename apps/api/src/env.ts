import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

export const API_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(API_ROOT, '.env'), quiet: true });

const nodeEnv = process.env.NODE_ENV ?? 'development';

/** resolve `file:./x.db` relative to apps/api so scripts work from any cwd */
function resolveDbUrl(raw: string | undefined): string {
  const url = raw ?? 'file:./prisma/dev.db';
  if (url.startsWith('file:') && !url.startsWith('file:/')) {
    return `file:${path.resolve(API_ROOT, url.slice('file:'.length))}`;
  }
  return url;
}

export const env = {
  nodeEnv,
  isDev: nodeEnv !== 'production',
  port: Number(process.env.PORT ?? 4300),
  host: process.env.HOST ?? '0.0.0.0',
  databaseUrl: resolveDbUrl(process.env.DATABASE_URL),
  jwtSecret: process.env.JWT_SECRET ?? 'dev-only-change-me-please-32-chars-min',
  accessTtlSeconds: 15 * 60,
  refreshTtlDays: 30,
  /** public URL of the app, used to build links in emails (password reset) */
  appUrl: (process.env.APP_URL ?? 'http://localhost:8090').replace(/\/$/, ''),
  /**
   * Fastify trustProxy: set when the API runs behind a load balancer so req.ip is the real client
   * (rate limits are keyed on it). A hop count ("1") or a comma-separated list of proxy IPs/CIDRs.
   */
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  /** where the dev mailer writes emails; empty to disable */
  outboxDir: process.env.MAIL_OUTBOX_DIR ?? path.join(API_ROOT, '.outbox'),
};

if (!env.isDev && env.jwtSecret.startsWith('dev-only')) {
  throw new Error('JWT_SECRET must be set in production');
}
if (!env.isDev && !process.env.APP_URL) {
  throw new Error('APP_URL must be set in production (it is used to build password reset links)');
}

function parseTrustProxy(raw: string | undefined): ((address: string, hop: number) => boolean) | string[] | false {
  if (!raw) return false;
  if (/^\d+$/.test(raw.trim())) {
    const hops = Number(raw.trim());
    return (_address, hop) => hop < hops;
  }
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}
