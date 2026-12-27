import path from 'node:path';
import dotenv from 'dotenv';
import { defineConfig } from 'prisma/config';

const here = path.dirname(new URL(import.meta.url).pathname);
dotenv.config({ path: path.join(here, process.env.ENV_FILE ?? '.env'), quiet: true });
const url = process.env.DATABASE_URL ?? `file:${path.join(here, 'prisma', 'dev.db')}`;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  datasource: { url },
});
