import type { Db } from './db';
import { env } from './env';
import { checkAllBalances } from './game/balanceCheck';
import { catchUp } from './game/tick';
import { backupIfDue } from './lib/backup';
import { withLock } from './lib/lock';
import { sendPendingPushes } from './lib/push';

/** move every family's clock even when nobody opens the app, so "payment due" reminders arrive on time */
export async function tickAllFamilies(db: Db, now: Date = new Date()): Promise<void> {
  const families = await db.family.findMany({ where: { gameClockMode: { not: 'MANUAL' } }, select: { id: true } });
  for (const f of families) {
    // no markSeen here: a month only the server saw can't be missed
    await withLock(f.id, () => catchUp(db, f.id, now)).catch((e) => console.error(`[jobs] clock failed for family ${f.id}`, e));
  }
}

/** background work of the running server; returns a function that stops it and waits for work in progress */
export function startJobs(db: Db): () => Promise<void> {
  const stops: (() => Promise<void>)[] = [];
  const every = (ms: number, name: string, run: () => Promise<unknown>) => {
    let current: Promise<unknown> | null = null;
    const go = () => {
      // never overlap with itself
      current ??= run().catch((e) => console.error(`[jobs] ${name} failed`, e)).finally(() => { current = null; });
    };
    const timer = setInterval(go, ms);
    go();
    stops.push(async () => { clearInterval(timer); await current; });
  };
  every(15_000, 'push', () => sendPendingPushes(db));
  every(10 * 60_000, 'clock', () => tickAllFamilies(db));
  // looks every hour for families not checked in the last day, so a restart doesn't delay it
  every(60 * 60_000, 'balance check', () => checkAllBalances(db));
  if (env.backupDir) {
    every(60 * 60_000, 'backup', async () => {
      const file = await backupIfDue(env.databaseUrl, env.backupDir, env.backupKeep);
      if (file) console.info(`[backup] wrote ${file}`);
    });
  }
  return async () => { await Promise.all(stops.map((s) => s())); };
}
