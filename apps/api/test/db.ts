import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { API_ROOT } from '../src/env';

/** one template per test run (the main vitest process sets it; workers inherit it), so parallel runs don't collide */
export const TEMPLATE_DB = (process.env.FD_TEMPLATE_DB ??= path.join(os.tmpdir(), `familydream-api-test-template-${process.pid}.db`));

/** apply every prisma/migrations/<name>/migration.sql to a fresh SQLite file */
export async function migrateFresh(file: string): Promise<void> {
  for (const f of [file, `${file}-journal`]) if (fs.existsSync(f)) fs.rmSync(f);
  const client = createClient({ url: `file:${file}` });
  const dir = path.join(API_ROOT, 'prisma', 'migrations');
  for (const m of fs.readdirSync(dir).filter((d) => fs.statSync(path.join(dir, d)).isDirectory()).sort()) {
    await client.executeMultiple(fs.readFileSync(path.join(dir, m, 'migration.sql'), 'utf8'));
  }
  client.close();
}
