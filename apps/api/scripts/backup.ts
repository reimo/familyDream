/** pnpm home:backup — copy the database now (safe while the server runs) */
import path from 'node:path';
import { API_ROOT, env } from '../src/env';
import { createBackup, verifyDatabase } from '../src/lib/backup';

const file = await createBackup(env.databaseUrl, env.backupDir || path.join(API_ROOT, 'backups'), env.backupKeep);
const { families, members } = await verifyDatabase(file);
console.log(`Backed up ${families} family, ${members} members to ${file}`);
