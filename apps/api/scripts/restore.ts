/** pnpm home:restore <file> — put a backup back; with no file, list what there is. Stop the server first. */
import path from 'node:path';
import { API_ROOT, env } from '../src/env';
import { listBackups, restoreBackup, verifyDatabase } from '../src/lib/backup';

const arg = process.argv.slice(2).find((a) => a !== '--');
if (!arg) {
  const all = listBackups(env.backupDir || path.join(API_ROOT, 'backups'));
  console.log(all.length ? `Backups, newest last:\n${all.join('\n')}\n\nRestore one with: pnpm home:restore <file>` : 'No backups yet. Make one with: pnpm home:backup');
  process.exit(0);
}
const running = await fetch(`http://127.0.0.1:${env.port}/health`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false);
if (running) {
  console.error(`The server is running on port ${env.port}. Stop it first, then restore.`);
  process.exit(1);
}
// pnpm runs scripts inside apps/api; a relative path is relative to where the command was typed
const file = path.resolve(process.env.INIT_CWD ?? process.cwd(), arg);
const { families, members } = await verifyDatabase(file);
const { keptAs } = await restoreBackup(file, env.databaseUrl);
console.log(`Restored ${families} family, ${members} members from ${file}`);
if (keptAs) console.log(`The previous database is kept at ${keptAs}`);
console.log('Now run "pnpm home:migrate" in case the backup is from an older version, then start the server.');
