import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, parentToken, setupApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await setupApp()));
afterAll(() => t.close());

const year = new Date().getFullYear();

describe('family sign-up', () => {
  let token = '';
  let familyId = '';
  let joinCode = '';

  it('creates a family and its first parent, signed in', async () => {
    const r = await call(t.app, 'signup', {
      body: { familyName: 'The Okafor Family', displayName: 'Ada Okafor', email: '  Ada@Example.test ', password: 'correct horse', avatar: '🦒' },
    });
    expect(r.status).toBe(200);
    expect(r.json.user).toMatchObject({ role: 'PARENT', displayName: 'Ada Okafor', email: 'ada@example.test', avatar: '🦒' });
    expect(r.json.family).toMatchObject({ name: 'The Okafor Family', currency: 'USD', gameClockMode: 'WEEKLY', gameMonth: 0 });
    // random: it must not be guessable from the family name
    expect(r.json.family.joinCode).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
    token = r.json.accessToken;
    familyId = r.json.family.id;
    joinCode = r.json.family.joinCode;

    // can sign in again with the same credentials (email is case-insensitive)
    const login = await call(t.app, 'login', { body: { email: 'ADA@example.test', password: 'correct horse' } });
    expect(login.status).toBe(200);
    expect(login.json.family.id).toBe(familyId);

    // new family starts empty: no real-money data, only the parent, empty wallets
    const dash = await call(t.app, 'realDashboard', { token });
    expect(dash.json.accounts).toEqual([]);
    expect(dash.json.netWorthCents).toBe(0);
    const fam = await call(t.app, 'family', { token });
    expect(fam.json.members).toHaveLength(1);
    const game = await call(t.app, 'gameOverview', { token });
    expect(game.status).toBe(200);
    expect(game.json.totalCents).toBe(0);
  });

  it('gives a second family with the same name a different code', async () => {
    const r = await call(t.app, 'signup', { body: { familyName: 'Okafor', displayName: 'Bo', email: 'bo@example.test', password: 'correct horse' } });
    expect(r.status).toBe(200);
    expect(r.json.family.joinCode).not.toBe(joinCode);
    expect(r.json.family.joinCode).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
  });

  it('refuses a taken email and weak input', async () => {
    const dup = await call(t.app, 'signup', { body: { familyName: 'X', displayName: 'X', email: 'parent@familydream.test', password: 'whatever123' } });
    expect(dup.status).toBe(409);
    expect(dup.json.error).toBe('EMAIL_TAKEN');
    const weak = await call(t.app, 'signup', { body: { familyName: 'X', displayName: 'X', email: 'x@example.test', password: 'short' } });
    expect(weak.status).toBe(400);
  });

  it('parent adds a kid who can then sign in with the family code + PIN', async () => {
    const r = await call(t.app, 'addChild', { token, body: { displayName: 'Zee', birthYear: year - 7, avatar: '🐸', pin: '2468' } });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ role: 'CHILD', displayName: 'Zee', ageBand: '6-9' });
    // under-10s start without borrowing/investing
    expect(r.json.settings.visibleFeatures).not.toContain('borrow');
    expect(r.json.settings.visibleFeatures).not.toContain('invest');
    expect(r.json.settings.allowanceCents).toBeGreaterThan(0);

    const older = await call(t.app, 'addChild', { token, body: { displayName: 'Ike', birthYear: year - 13, avatar: '🦁', pin: '1357' } });
    expect(older.json.settings.visibleFeatures).toEqual(expect.arrayContaining(['borrow', 'invest']));

    const profiles = await call(t.app, 'familyProfiles', { params: { code: joinCode } });
    expect(profiles.json.profiles.map((p: { displayName: string }) => p.displayName)).toEqual(['Zee', 'Ike']);
    const kid = await call(t.app, 'pinLogin', { body: { familyCode: joinCode, userId: r.json.id, pin: '2468' } });
    expect(kid.status).toBe(200);
    // the new kid can play right away and is still walled off from real money
    expect((await call(t.app, 'gameOverview', { token: kid.json.accessToken })).status).toBe(200);
    expect((await call(t.app, 'realDashboard', { token: kid.json.accessToken })).status).toBe(403);
    expect((await call(t.app, 'addChild', { token: kid.json.accessToken, body: { displayName: 'Nope', birthYear: year - 8, avatar: '🐛', pin: '0000' } })).status).toBe(403);
  });

  it('rejects ages outside 4–18 and malformed PINs', async () => {
    expect((await call(t.app, 'addChild', { token, body: { displayName: 'Baby', birthYear: year - 2, avatar: '👶', pin: '1111' } })).status).toBe(400);
    expect((await call(t.app, 'addChild', { token, body: { displayName: 'Kid', birthYear: year - 9, avatar: '🐱', pin: '12a4' } })).status).toBe(400);
  });

  it('parent can reset a kid PIN, but only for their own family', async () => {
    const fam = await call(t.app, 'family', { token });
    const zee = fam.json.members.find((m: { displayName: string }) => m.displayName === 'Zee');
    expect((await call(t.app, 'setChildPin', { token, params: { id: zee.id }, body: { pin: '9753' } })).status).toBe(200);
    expect((await call(t.app, 'pinLogin', { body: { familyCode: joinCode, userId: zee.id, pin: '2468' } })).status).toBe(401);
    expect((await call(t.app, 'pinLogin', { body: { familyCode: joinCode, userId: zee.id, pin: '9753' } })).status).toBe(200);

    const rivera = await parentToken(t.app);
    expect((await call(t.app, 'setChildPin', { token: rivera, params: { id: zee.id }, body: { pin: '0000' } })).status).toBe(404);
  });

  it('parent invites a co-parent who signs in to the same family', async () => {
    const r = await call(t.app, 'addParent', { token, body: { displayName: 'Chidi Okafor', email: 'chidi@example.test', password: 'another pass', avatar: '🐘' } });
    expect(r.status).toBe(200);
    expect(r.json.role).toBe('PARENT');
    const login = await call(t.app, 'login', { body: { email: 'chidi@example.test', password: 'another pass' } });
    expect(login.json.family.id).toBe(familyId);
    expect((await call(t.app, 'addParent', { token, body: { displayName: 'Dup', email: 'chidi@example.test', password: 'another pass', avatar: '🐘' } })).status).toBe(409);
  });
});
