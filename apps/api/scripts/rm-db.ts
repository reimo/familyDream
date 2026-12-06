/** delete the local SQLite file (db:reset). Refuses to touch non-file databases. */
import fs from 'node:fs';
import { env } from '../src/env';

if (!env.databaseUrl.startsWith('file:')) {
  console.error(`Refusing to delete non-SQLite database ${env.databaseUrl}; reset it with prisma migrate reset instead.`);
  process.exit(1);
}
const file = env.databaseUrl.slice('file:'.length);
for (const f of [file, `${file}-journal`, `${file}-wal`, `${file}-shm`]) {
  if (fs.existsSync(f)) fs.rmSync(f);
}
console.log(`Removed ${file}`);
