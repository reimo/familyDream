import 'dotenv/config';
import path from 'node:path';
import { defineConfig } from 'prisma/config';

const here = path.dirname(new URL(import.meta.url).pathname);
const url = process.env.DATABASE_URL ?? `file:${path.join(here, 'prisma', 'dev.db')}`;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  datasource: { url },
});
