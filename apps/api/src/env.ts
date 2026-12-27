import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

export const API_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// ENV_FILE picks another settings file, so the family's server (.env.home) and development (.env) stay apart
dotenv.config({ path: path.join(API_ROOT, process.env.ENV_FILE ?? '.env'), quiet: true });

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
  // development listens on the network so a phone can reach it; production only accepts the tunnel or proxy on this machine
  host: process.env.HOST ?? (nodeEnv === 'production' ? '127.0.0.1' : '0.0.0.0'),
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
  /** who may create a family: open | first (only while the server has none) | closed */
  signup: parseSignup(process.env.SIGNUP),
  /** e.g. smtps://user:app-password@smtp.example.com — password reset emails go through it */
  smtpUrl: process.env.SMTP_URL ?? '',
  /** sender of those emails, e.g. FamilyDream <money@example.com> */
  mailFrom: process.env.MAIL_FROM ?? '',
  /** serve the exported web app from here too (the API then lives under /api); empty = API only */
  webDir: process.env.SERVE_WEB === 'true' ? path.resolve(API_ROOT, '../app/dist') : '',
  /** daily database backups go here; empty = off */
  backupDir: process.env.BACKUP_DIR !== undefined ? process.env.BACKUP_DIR && path.resolve(API_ROOT, process.env.BACKUP_DIR) : nodeEnv === 'production' ? path.join(API_ROOT, 'backups') : '',
  backupKeep: Number(process.env.BACKUP_KEEP ?? 30),
  /** where the dev mailer writes emails; empty to disable */
  outboxDir: process.env.MAIL_OUTBOX_DIR ?? path.join(API_ROOT, '.outbox'),
};

if (!env.isDev && env.jwtSecret.startsWith('dev-only')) {
  throw new Error('JWT_SECRET must be set in production');
}
if (!env.isDev && !process.env.APP_URL) {
  throw new Error('APP_URL must be set in production (it is used to build password reset links)');
}

if (!env.isDev && env.jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters');
}
if (env.smtpUrl && !env.mailFrom) {
  throw new Error('MAIL_FROM must be set together with SMTP_URL');
}
if (!Number.isInteger(env.backupKeep) || env.backupKeep < 1) {
  throw new Error('BACKUP_KEEP must be a whole number, 1 or more');
}

function parseSignup(raw: string | undefined): 'open' | 'first' | 'closed' {
  const v = raw || (nodeEnv === 'production' ? 'first' : 'open');
  if (v !== 'open' && v !== 'first' && v !== 'closed') throw new Error('SIGNUP must be open, first or closed');
  return v;
}

function parseTrustProxy(raw: string | undefined): ((address: string, hop: number) => boolean) | string[] | false {
  if (!raw) return false;
  if (/^\d+$/.test(raw.trim())) {
    const hops = Number(raw.trim());
    return (_address, hop) => hop < hops;
  }
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}
