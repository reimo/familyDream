import fs from 'node:fs';
import { createDb } from '../src/db';
import { seed } from '../prisma/seed';
import { migrateFresh, TEMPLATE_DB } from './db';

/** build one seeded template DB; every test file works on its own copy */
export default async function setup() {
  await migrateFresh(TEMPLATE_DB);
  const db = createDb(`file:${TEMPLATE_DB}`);
  await seed(db, { quiet: true });
  await db.$disconnect();
  return () => {
    for (const f of [TEMPLATE_DB, `${TEMPLATE_DB}-journal`]) fs.rmSync(f, { force: true });
  };
}
