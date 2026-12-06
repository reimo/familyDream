import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { expect } from 'vitest';
import { endpoints, buildPath, type EndpointName } from '@familydream/schemas';
import { buildApp } from '../src/app';
import { createDb, type Db } from '../src/db';
import { TEMPLATE_DB } from './db';

export interface TestCtx {
  app: FastifyInstance;
  db: Db;
  file: string;
  ids: { familyId: string; alex: string; sam: string; mia: string; leo: string };
  close: () => Promise<void>;
}

export async function setupApp(): Promise<TestCtx> {
  const file = path.join(os.tmpdir(), `familydream-api-test-${process.pid}-${Math.random().toString(36).slice(2)}.db`);
  fs.copyFileSync(TEMPLATE_DB, file);
  const db = createDb(`file:${file}`);
  const app = await buildApp({ db, checkResponses: false });
  const fam = await db.family.findUniqueOrThrow({ where: { joinCode: 'RIVERA' }, include: { users: true } });
  const id = (name: string) => fam.users.find((u) => u.displayName.startsWith(name))!.id;
  return {
    app,
    db,
    file,
    ids: { familyId: fam.id, alex: id('Alex'), sam: id('Sam'), mia: id('Mia'), leo: id('Leo') },
    close: async () => {
      await app.close();
      await db.$disconnect();
      for (const f of [file, `${file}-journal`]) if (fs.existsSync(f)) fs.rmSync(f);
    },
  };
}

export interface CallOpts {
  token?: string;
  params?: Record<string, string>;
  query?: Record<string, string | number | undefined>;
  body?: unknown;
}

/** call an endpoint by contract name; on 2xx asserts the response parses with its zod schema */
export async function call(app: FastifyInstance, name: EndpointName, opts: CallOpts = {}) {
  const def = endpoints[name];
  let url = buildPath(def.path, opts.params);
  if (opts.query) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(opts.query)) if (v !== undefined) qs.set(k, String(v));
    if (qs.toString()) url += `?${qs}`;
  }
  const res = await app.inject({
    method: def.method,
    url,
    headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {},
    ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
  });
  const json = res.body ? res.json() : null;
  if (res.statusCode < 300) {
    const parsed = def.response.safeParse(json);
    if (!parsed.success) throw new Error(`${name} response does not match schema: ${parsed.error.message}`);
  } else {
    expect(json).toMatchObject({ error: expect.any(String), message: expect.any(String) });
  }
  return { status: res.statusCode, json };
}

export async function parentToken(app: FastifyInstance, email = 'parent@familydream.test'): Promise<string> {
  const r = await call(app, 'login', { body: { email, password: 'demo1234' } });
  expect(r.status).toBe(200);
  return r.json.accessToken;
}

export async function kidToken(app: FastifyInstance, userId: string, pin: string): Promise<string> {
  const r = await call(app, 'pinLogin', { body: { familyCode: 'RIVERA', userId, pin } });
  expect(r.status).toBe(200);
  return r.json.accessToken;
}

export async function wallet(app: FastifyInstance, token: string, bucket: string, userId?: string): Promise<number> {
  const r = await call(app, 'gameOverview', { token, query: { userId } });
  return r.json.wallets.find((w: { bucket: string }) => w.bucket === bucket).balanceCents;
}
