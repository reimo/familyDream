import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';

const PREFIX = 'familydream-';
const isBackup = (f: string) => f.startsWith(PREFIX) && f.endsWith('.db');
const stamp = (d: Date) => d.toISOString().slice(0, 19).replace(/:/g, '-');

export function sqliteFile(databaseUrl: string): string {
  if (!databaseUrl.startsWith('file:')) throw new Error('Backups here only cover a local SQLite file; use your database provider’s backups instead');
  return databaseUrl.slice('file:'.length);
}

/** throws unless `file` is a healthy FamilyDream database; returns how many families and members it holds */
export async function verifyDatabase(file: string): Promise<{ families: number; members: number }> {
  if (!fs.existsSync(file)) throw new Error(`No such file: ${file}`);
  const db = createClient({ url: `file:${file}` });
  try {
    const check = await db.execute('PRAGMA integrity_check');
    if (check.rows[0]?.[0] !== 'ok') throw new Error(`${file} is damaged`);
    const count = async (table: string) => Number((await db.execute(`SELECT COUNT(*) FROM "${table}"`)).rows[0]![0]);
    return { families: await count('Family'), members: await count('User') };
  } finally {
    db.close();
  }
}

export function listBackups(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(isBackup).sort().map((f) => path.join(dir, f));
}

/** a consistent copy even while the server is running, checked before it counts; keeps the newest `keep` */
export async function createBackup(databaseUrl: string, dir: string, keep: number, now: Date = new Date()): Promise<string> {
  const source = sqliteFile(databaseUrl);
  if (!fs.existsSync(source)) throw new Error(`No database at ${source}`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `${PREFIX}${stamp(now)}.db`);
  const partial = `${file}.partial`;
  fs.rmSync(partial, { force: true });
  const db = createClient({ url: `file:${source}` });
  try {
    await db.execute({ sql: 'VACUUM INTO ?', args: [partial] });
  } finally {
    db.close();
  }
  await verifyDatabase(partial);
  // it holds the family's real finances
  fs.chmodSync(partial, 0o600);
  fs.renameSync(partial, file);
  for (const old of listBackups(dir).slice(0, -Math.max(1, keep))) fs.rmSync(old);
  return file;
}

/** put a backup back. The current database is kept next to it, never overwritten. The server must be stopped. */
export async function restoreBackup(backup: string, databaseUrl: string, now: Date = new Date()): Promise<{ keptAs: string | null }> {
  await verifyDatabase(backup);
  const target = sqliteFile(databaseUrl);
  const incoming = `${target}.incoming`;
  fs.copyFileSync(backup, incoming);
  let keptAs: string | null = null;
  if (fs.existsSync(target)) {
    keptAs = `${target.replace(/\.db$/, '')}.before-restore-${stamp(now)}.db`;
    fs.renameSync(target, keptAs);
    // leftovers belong to the old file; next to the restored one they would corrupt it
    for (const ext of ['-journal', '-wal', '-shm']) if (fs.existsSync(target + ext)) fs.renameSync(target + ext, keptAs + ext);
  }
  fs.renameSync(incoming, target);
  return { keptAs };
}

const DAY_MS = 86_400_000;
/** back up when the newest backup is a day old (so restarts don't pile them up) */
export async function backupIfDue(databaseUrl: string, dir: string, keep: number, now: Date = new Date()): Promise<string | null> {
  const newest = listBackups(dir).at(-1);
  if (newest && now.getTime() - fs.statSync(newest).mtimeMs < DAY_MS - 5 * 60_000) return null;
  return createBackup(databaseUrl, dir, keep, now);
}
