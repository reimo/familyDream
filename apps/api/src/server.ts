import { buildApp } from './app';
import { createDb } from './db';
import { env } from './env';

const db = createDb(env.databaseUrl);
const app = await buildApp({ db, logger: true });

const shutdown = async () => {
  await app.close();
  await db.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ port: env.port, host: env.host });
