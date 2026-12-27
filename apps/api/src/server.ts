import { buildApp } from './app';
import { createDb } from './db';
import { env } from './env';
import { DEMO_EMAIL } from './handlers/system';
import { startJobs } from './jobs';

const db = createDb(env.databaseUrl);
if (!env.isDev && (await db.user.count({ where: { email: DEMO_EMAIL } }))) {
  // its password is in the README
  throw new Error(`${env.databaseUrl} holds the demo family, whose password is public. Point DATABASE_URL at another file (pnpm home:setup does this).`);
}
let stopJobs: (() => Promise<void>) | undefined;
const app = await buildApp({ db, logger: true, webDir: env.webDir || undefined });

const shutdown = async () => {
  await stopJobs?.();
  await app.close();
  await db.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ port: env.port, host: env.host });
stopJobs = startJobs(db);
