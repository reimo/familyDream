import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { createDb } from '../src/db';
import { env } from '../src/env';
import { clearPinLocks, clearRateLimit, codeTriesKey, deviceLabel } from '../src/lib/auth';
import { backupIfDue, createBackup, listBackups, restoreBackup, verifyDatabase } from '../src/lib/backup';
import { call, parentToken, setupApp, type TestCtx } from './helpers';

let t: TestCtx;
let parent: string;
beforeAll(async () => {
  t = await setupApp();
  parent = await parentToken(t.app);
});
afterAll(() => t.close());

const from = async (ip: string, url: string, payload?: object) => {
  const r = await t.app.inject({ method: payload ? 'POST' : 'GET', url, remoteAddress: ip, ...(payload ? { payload } : {}) });
  return { status: r.statusCode, json: r.json() };
};
const pin = (ip: string, body: object) => from(ip, '/auth/pin', { userId: t.ids.leo, familyCode: 'RIVERA', ...body });

describe('family codes', () => {
  it('lookups of wrong codes run out; right ones never count', async () => {
    const ip = '10.1.0.1';
    for (let i = 0; i < 40; i++) expect((await from(ip, '/auth/family/rivera')).status).toBe(200);
    for (let i = 0; i < 20; i++) expect((await from(ip, `/auth/family/NOPE${i}`)).status).toBe(404);
    expect((await from(ip, '/auth/family/NOPE')).status).toBe(429);
    expect((await from(ip, '/auth/family/RIVERA')).status).toBe(429);
    expect((await from('10.1.0.2', '/auth/family/RIVERA')).status).toBe(200);
    clearRateLimit(codeTriesKey(ip));
  });
  it('dashes, spaces and lower case are fine', async () => {
    expect((await from('10.1.0.3', '/auth/family/riv-era')).status).toBe(200);
  });
});

describe('PIN lockouts', () => {
  beforeEach(() => clearPinLocks(t.ids.leo));

  it('a stranger with the wrong family code cannot lock a kid out', async () => {
    for (let i = 0; i < 10; i++) expect((await pin('10.2.0.1', { familyCode: 'WRONG', pin: '0000' })).status).toBe(401);
    expect((await pin('10.2.0.1', { pin: '5678' })).status).toBe(200);
  });

  it('wrong PINs from one place only block that place', async () => {
    for (let i = 0; i < 5; i++) expect((await pin('10.2.0.2', { pin: '0000' })).status).toBe(401);
    expect((await pin('10.2.0.2', { pin: '5678' })).status).toBe(429);
    expect((await pin('10.2.0.3', { pin: '5678' })).status).toBe(200);
  });

  it('spread-out guessing is stopped, parents hear about it, the family tablet still works, a parent can unlock', async () => {
    const { deviceToken } = (await pin('10.2.1.1', { pin: '5678' })).json;
    expect(deviceToken).toBeTruthy();
    for (let i = 0; i < 20; i++) await pin(`10.2.2.${i}`, { pin: '0000' });
    expect((await pin('10.2.3.1', { pin: '5678' })).status).toBe(429);
    const bell = (await call(t.app, 'notifications', { token: parent })).json.items;
    expect(bell.filter((n: { title: string }) => n.title.includes("guessing Leo's PIN"))).toHaveLength(1);
    const tablet = await pin('10.2.3.2', { familyCode: undefined, deviceToken, pin: '5678' });
    expect(tablet.status).toBe(200);
    expect(tablet.json.deviceToken).toBeUndefined();
    expect((await call(t.app, 'unlockChild', { token: parent, params: { id: t.ids.leo } })).status).toBe(200);
    expect((await pin('10.2.3.1', { pin: '5678' })).status).toBe(200);
  });

  it('a trusted device skips the code, survives a new code, belongs to one family and can be removed', async () => {
    const { deviceToken } = (await pin('10.2.4.1', { pin: '5678' })).json;
    const code = (await call(t.app, 'rotateFamilyCode', { token: parent })).json.joinCode;
    expect((await from('10.2.4.1', '/auth/family/RIVERA')).status).toBe(404);
    const p = await from('10.2.4.1', '/auth/device', { deviceToken });
    expect(p.json.profiles.map((x: { displayName: string }) => x.displayName)).toEqual(['Mia', 'Leo']);
    // the response must not hand the new code to whoever holds the device
    expect(JSON.stringify(p.json)).not.toContain(code);
    // still needs the right PIN
    expect((await pin('10.2.4.1', { familyCode: undefined, deviceToken, pin: '1111' })).status).toBe(401);
    // no use against another family's kid
    const s = (await from('10.2.4.9', '/auth/signup', { familyName: 'Other', displayName: 'O', email: 'other@v2.test', password: 'longenough' })).json;
    const kid = (await call(t.app, 'addChild', { token: s.accessToken, body: { displayName: 'Oz', birthYear: new Date().getFullYear() - 9, avatar: '🐙', pin: '4444' } })).json;
    expect((await pin('10.2.4.1', { userId: kid.id, familyCode: undefined, deviceToken, pin: '4444' })).status).toBe(401);

    const devices = (await call(t.app, 'listDevices', { token: parent })).json;
    expect((await call(t.app, 'removeDevice', { token: s.accessToken, params: { id: devices[0].id } })).status).toBe(404);
    for (const d of devices) await call(t.app, 'removeDevice', { token: parent, params: { id: d.id } });
    expect((await from('10.2.4.1', '/auth/device', { deviceToken })).json.error).toBe('DEVICE_UNKNOWN');
    await t.db.family.update({ where: { id: t.ids.familyId }, data: { joinCode: 'RIVERA' } });
  });

  it('a parent account can never be entered with a PIN', async () => {
    expect((await pin('10.2.5.1', { userId: t.ids.alex, pin: '0000' })).status).toBe(401);
  });

  it('names devices readably', () => {
    expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile/15E148 Safari/604.1')).toBe('iPhone · Safari');
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Safari/537.36')).toBe('Android · Chrome');
    expect(deviceLabel(undefined)).toBe('Device');
  });
});

it('a stranger guessing a parent’s password does not lock the parent out elsewhere', async () => {
  const login = (ip: string, password: string) => from(ip, '/auth/login', { email: 'sam@familydream.test', password });
  for (let i = 0; i < 5; i++) expect((await login('10.3.0.1', 'nope')).status).toBe(401);
  expect((await login('10.3.0.1', 'demo1234')).status).toBe(429);
  expect((await login('10.3.0.2', 'demo1234')).status).toBe(200);
});

describe('sign-up switch', () => {
  const was = env.signup;
  afterEach(() => { env.signup = was; });
  const signup = (ip: string) => from(ip, '/auth/signup', { familyName: 'S', displayName: 'S', email: `s${ip}@v2.test`, password: 'longenough' });
  it('closed, and first-family-only', async () => {
    env.signup = 'closed';
    expect((await signup('10.4.0.1')).json.error).toBe('SIGNUP_CLOSED');
    expect((await from('10.4.0.1', '/config')).json.signupOpen).toBe(false);
    env.signup = 'first';
    expect((await signup('10.4.0.1')).json.error).toBe('SIGNUP_CLOSED');
    env.signup = 'open';
    expect((await signup('10.4.0.1')).status).toBe(200);
  });
});

describe('backups', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-backup-'));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('a restored backup brings deleted data back, and keeps the replaced database', async () => {
    const live = path.join(dir, 'live.db');
    fs.copyFileSync(t.file, live);
    const url = `file:${live}`;
    let db = createDb(url);
    const users = await db.user.count();
    const txns = await db.transaction.count();
    const file = await createBackup(url, path.join(dir, 'b'), 30);
    expect(fs.statSync(file).mode & 0o077).toBe(0);
    await db.family.deleteMany({});
    expect(await db.user.count()).toBe(0);
    await db.$disconnect();

    const { keptAs } = await restoreBackup(file, url);
    db = createDb(url);
    expect(await db.user.count()).toBe(users);
    expect(await db.transaction.count()).toBe(txns);
    await db.$disconnect();
    expect((await verifyDatabase(keptAs!)).families).toBe(0);
  });

  it('keeps the newest ones, skips when one is fresh, refuses a damaged file', async () => {
    const url = `file:${t.file}`;
    const out = path.join(dir, 'many');
    for (let i = 0; i < 4; i++) await createBackup(url, out, 3, new Date(Date.UTC(2026, 0, 1 + i)));
    expect(listBackups(out).map((f) => path.basename(f))).toEqual(['02', '03', '04'].map((d) => `familydream-2026-01-${d}T00-00-00.db`));
    expect(await backupIfDue(url, out, 3)).toBeNull();
    expect(await backupIfDue(url, out, 3, new Date(Date.now() + 86_400_000))).not.toBeNull();
    const broken = path.join(dir, 'broken.db');
    fs.writeFileSync(broken, 'not a database');
    await expect(restoreBackup(broken, `file:${path.join(dir, 'live.db')}`)).rejects.toThrow();
  });
});

describe('serving the web app and the API from one address', () => {
  const web = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-web-'));
  fs.mkdirSync(path.join(web, '_expo/static/js'), { recursive: true });
  fs.writeFileSync(path.join(web, 'index.html'), '<title>FamilyDream</title>');
  fs.writeFileSync(path.join(web, '_expo/static/js/app-abc.js'), '1');
  afterAll(() => fs.rmSync(web, { recursive: true, force: true }));

  it('pages, assets and API do not collide', async () => {
    const app = await buildApp({ db: t.db, webDir: web, checkResponses: false });
    const get = (url: string) => app.inject({ method: 'GET', url });
    for (const url of ['/', '/family/approvals', '/reset-password?token=abc.def']) {
      const r = await get(url);
      expect([r.statusCode, r.headers['content-type']], url).toEqual([200, expect.stringContaining('text/html')]);
      expect(r.headers['cache-control']).toBe('no-cache');
      expect(r.headers['x-frame-options']).toBe('DENY');
    }
    expect((await get('/_expo/static/js/app-abc.js')).headers['cache-control']).toContain('immutable');
    expect((await get('/missing.js')).statusCode).toBe(404);
    expect((await get('/api/config')).json()).toHaveProperty('signupOpen');
    expect((await get('/api/nope')).statusCode).toBe(404);
    expect((await get('/api/family')).statusCode).toBe(401);
    expect((await get('/../../package.json')).body).not.toContain('"@familydream/api"');
    await app.close();
  });
});
