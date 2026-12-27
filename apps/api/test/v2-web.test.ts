import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { setupApp, type TestCtx } from './helpers';

let t: TestCtx;
let web: FastifyInstance;
let dir: string;

beforeAll(async () => {
  t = await setupApp();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'familydream-web-'));
  fs.mkdirSync(path.join(dir, '_expo/static'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), '<html>app</html>');
  fs.writeFileSync(path.join(dir, 'sw.js'), '// worker');
  fs.writeFileSync(path.join(dir, '_expo/static/a-1234.js'), '1');
  web = await buildApp({ db: t.db, checkResponses: false, webDir: dir });
});
afterAll(async () => {
  await web.close();
  await t.close();
  fs.rmSync(dir, { recursive: true });
});

test('serves the app for page addresses and the API under /api', async () => {
  for (const method of ['GET', 'HEAD'] as const) {
    const page = await web.inject({ method, url: '/family/child/abc' });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
  }
  expect((await web.inject('/api/config')).json()).toMatchObject({ demo: true });
  expect((await web.inject('/api/nope')).statusCode).toBe(404);
  expect((await web.inject('/missing.png')).statusCode).toBe(404);
  expect((await web.inject('/api/me')).statusCode).toBe(401);
});

test('only files with a content hash are cached, and files outside the folder stay private', async () => {
  expect((await web.inject('/_expo/static/a-1234.js')).headers['cache-control']).toContain('immutable');
  expect((await web.inject('/sw.js')).headers['cache-control']).toBe('no-cache');
  expect((await web.inject('/')).headers['cache-control']).toBe('no-cache');
  const escape = await web.inject('/..%2f..%2fetc/passwd');
  expect(escape.body).not.toContain('root:');
});
