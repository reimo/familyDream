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
};

if (!env.isDev && env.jwtSecret.startsWith('dev-only')) {
  throw new Error('JWT_SECRET must be set in production');
}
