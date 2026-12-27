/**
 * Demo family "The Rivera Family" (test-only credentials, printed in the README).
 * The virtual-money history is produced by running the real game engine month by month
 * with scripted actions, so balances, interest, loan payments and credit history agree.
 */
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { getLesson } from '@familydream/content';
import { seededRandom } from '@familydream/finance';
import type { Bucket } from '@familydream/schemas';
import { createDb, type Db, type Tx } from '../src/db';
import { env } from '../src/env';
import { decide, payChore, spend, trade, transfer } from '../src/game/actions';
import { adjustWallet, createTxn, ensureWallets, loadMember, memberConfig, type FundIdT } from '../src/game/core';
import { completeLessonFor } from '../src/game/lessons';
import { createLoan, disburseLoan, payLoan } from '../src/game/loans';
import { advanceOneMonth } from '../src/game/tick';
import { evaluateFor } from '../src/game/achievements';
import { hashSecret } from '../src/lib/auth';

const JOIN_CODE = 'RIVERA';
const year = new Date().getFullYear();

export interface SeedResult {
  familyId: string;
  alexId: string;
  samId: string;
  miaId: string;
  leoId: string;
}

export async function seed(db: Db, opts: { quiet?: boolean } = {}): Promise<SeedResult> {
  const log = (...a: unknown[]) => !opts.quiet && console.log(...a);
  await db.family.deleteMany({ where: { joinCode: JOIN_CODE } });

  const [pw, pinMia, pinLeo] = await Promise.all([hashSecret('demo1234'), hashSecret('1234'), hashSecret('5678')]);
  const family = await db.family.create({
    data: { name: 'The Rivera Family', currency: 'USD', joinCode: JOIN_CODE, gameClockMode: 'MANUAL', gameMonth: 0 },
  });
  const familyId = family.id;
  const mk = (data: Omit<Parameters<Db['user']['create']>[0]['data'], 'familyId' | 'family'>) =>
    db.user.create({ data: { ...data, familyId } as Parameters<Db['user']['create']>[0]['data'] });

  const alex = await mk({ role: 'PARENT', displayName: 'Alex Rivera', avatar: '🦊', email: 'parent@familydream.test', passwordHash: pw, birthYear: year - 41 });
  const sam = await mk({ role: 'PARENT', displayName: 'Sam Rivera', avatar: '🐻', email: 'sam@familydream.test', passwordHash: pw, birthYear: year - 39 });
  const mia = await mk({ role: 'CHILD', displayName: 'Mia', avatar: '🦄', birthYear: year - 12, pinHash: pinMia });
  const leo = await mk({ role: 'CHILD', displayName: 'Leo', avatar: '🐢', birthYear: year - 8, pinHash: pinLeo });

  await db.childSettings.create({
    data: {
      userId: mia.id,
      visibleFeatures: JSON.stringify(['save', 'borrow', 'invest', 'budget', 'chores', 'learn', 'give']),
      approvalRules: JSON.stringify({ spendOverCents: 2000, loans: true, investments: true, withdrawals: true }),
      allowanceCents: 1000,
      allowanceSavePercent: 0.3,
      savingsApr: 0.05,
      loanLimitCents: 10000,
      loanApr: 0.1,
      // Mia pays by hand, so the demo can show what a forgotten payment does
      autopay: false,
      matchPercent: 0.5,
      matchCapCents: 500,
    },
  });
  await db.childSettings.create({
    data: {
      userId: leo.id,
      visibleFeatures: JSON.stringify(['save', 'chores', 'learn', 'give', 'budget']),
      approvalRules: JSON.stringify({ spendOverCents: 1000, loans: true, investments: true, withdrawals: true }),
      allowanceCents: 500,
      allowanceSavePercent: 0.4,
      savingsApr: 0.05,
      loanLimitCents: 0,
      loanApr: 0.1,
    },
  });
  for (const u of [alex, sam, mia, leo]) await ensureWallets(db, u.id);

  const chore = (assigneeId: string, title: string, emoji: string, rewardCents: number, recurring = true) =>
    db.chore.create({ data: { familyId, assigneeId, title, emoji, rewardCents, recurring } });
  const miaDog = await chore(mia.id, 'Walk the dog', '🐕', 500);
  const miaCar = await chore(mia.id, 'Wash the car', '🚗', 800);
  const miaLaundry = await chore(mia.id, 'Fold the laundry', '🧺', 400);
  const leoCat = await chore(leo.id, 'Feed the cat', '🐱', 200);
  const leoBed = await chore(leo.id, 'Make my bed', '🛏️', 100);
  const leoPlants = await chore(leo.id, 'Water the plants', '🪴', 150);
  await chore(leo.id, 'Tidy the toy room', '🧸', 300, false);

  await db.storeItem.createMany({
    data: [
      { familyId, title: 'Stay up 30 minutes late', emoji: '🌙', priceCents: 300 },
      { familyId, title: 'Pick the family movie', emoji: '🎬', priceCents: 500 },
      { familyId, title: 'Ice cream trip', emoji: '🍦', priceCents: 800 },
    ],
  });

  // ---------------- helpers that drive the engine ----------------
  const month = async () => (await db.family.findUniqueOrThrow({ where: { id: familyId } })).gameMonth;
  const run = <T>(fn: (tx: Tx, m: number) => Promise<T>) =>
    db.$transaction(async (tx) => fn(tx, (await tx.family.findUniqueOrThrow({ where: { id: familyId } })).gameMonth), { timeout: 60_000 });
  const cfgOf = async (tx: Tx, id: string) => memberConfig(await loadMember(tx, id));
  const fam = () => db.family.findUniqueOrThrow({ where: { id: familyId } });
  /** a kid action; anything that went to the approvals inbox is approved by Alex */
  const approveAllPending = async () => {
    const f = await fam();
    await run(async (tx) => {
      for (const t of await tx.virtualTxn.findMany({ where: { status: 'PENDING', user: { familyId } } })) await decide(tx, f, alex.id, 'TXN', t.id, 'APPROVE');
      for (const l of await tx.loan.findMany({ where: { status: 'REQUESTED', borrower: { familyId } } })) await decide(tx, f, alex.id, 'LOAN', l.id, 'APPROVE');
    });
  };
  const doSpend = (id: string, bucket: 'SPEND' | 'GIVE', amountCents: number, category: string, memo = '') =>
    run(async (tx, m) => spend(tx, await cfgOf(tx, id), familyId, m, { bucket, amountCents, category, memo })).then(approveAllPending);
  const doTransfer = (id: string, from: Bucket, to: Bucket, amountCents: number, memo = '') =>
    run(async (tx, m) => transfer(tx, await cfgOf(tx, id), familyId, m, { from, to, amountCents, memo })).then(approveAllPending);
  const doTrade = (id: string, fundId: FundIdT, side: 'BUY' | 'SELL', amountCents: number) =>
    run(async (tx, m) => trade(tx, await cfgOf(tx, id), familyId, m, { fundId, side, amountCents })).then(approveAllPending);
  const reward = (id: string, amountCents: number, memo: string) =>
    run(async (tx, m) => {
      await adjustWallet(tx, id, 'SPEND', amountCents);
      await createTxn(tx, { userId: id, type: 'REWARD', bucket: 'SPEND', amountCents, memo, status: 'POSTED', gameMonth: m, requestedById: alex.id, decidedById: alex.id });
      await evaluateFor(tx, id, m);
    });
  const choreDone = (c: { id: string }) =>
    run(async (tx, m) => {
      const row = await tx.chore.findUniqueOrThrow({ where: { id: c.id } });
      await payChore(tx, row, m, alex.id);
      await evaluateFor(tx, row.assigneeId, m);
    });
  const lesson = (id: string, lessonId: string, score: number) =>
    run(async (tx, m) => {
      const l = getLesson(lessonId);
      if (l) await completeLessonFor(tx, id, l, score, m);
    });
  const budget = (id: string, items: { category: string; plannedCents: number }[]) =>
    run(async (tx, m) => {
      await tx.budgetPlan.upsert({
        where: { userId_gameMonth: { userId: id, gameMonth: m } },
        update: { items: JSON.stringify(items) },
        create: { userId: id, gameMonth: m, items: JSON.stringify(items) },
      });
      await evaluateFor(tx, id, m);
    });
  let bikeLoanId = '';
  const pay = (id: string, amountCents: number) => run(async (tx, m) => payLoan(tx, bikeLoanId, amountCents, m, id).then(() => evaluateFor(tx, id, m)));
  const dueAmount = async (m: number) =>
    (await db.loanPayment.findUniqueOrThrow({ where: { loanId_dueMonth: { loanId: bikeLoanId, dueMonth: m } } })).amountDueCents;
  const endMonth = () => advanceOneMonth(db, familyId);

  // ---------------- 9 scripted game months ----------------
  // month 0: starting money
  await reward(alex.id, 20000, 'Starting cash');
  await doTransfer(alex.id, 'SPEND', 'SAVE', 15000, 'Showing the kids how saving works');
  await reward(sam.id, 10000, 'Starting cash');
  await doTransfer(sam.id, 'SPEND', 'SAVE', 8000);
  await reward(mia.id, 4000, 'Birthday money from Grandma');
  await doTransfer(mia.id, 'SPEND', 'SAVE', 3000, 'Saving for later');
  await choreDone(miaDog);
  await lesson(mia.id, 'needs-vs-wants', 1);
  await reward(leo.id, 1000, 'Welcome to FamilyDream!');
  await doTransfer(leo.id, 'SPEND', 'SAVE', 500);
  await choreDone(leoCat);
  await endMonth();

  // month 1
  await doSpend(mia.id, 'SPEND', 600, 'Snacks', 'Smoothie with friends');
  await doTransfer(mia.id, 'SPEND', 'GIVE', 500);
  await choreDone(miaDog);
  await choreDone(miaCar);
  await lesson(mia.id, 'earning-money', 0.67);
  await choreDone(leoCat);
  await choreDone(leoBed);
  await lesson(leo.id, 'needs-vs-wants', 1);
  await endMonth();

  // month 2
  await reward(mia.id, 3000, 'Great report card');
  await doSpend(mia.id, 'SPEND', 1200, 'Books', 'Graphic novel');
  await doTransfer(mia.id, 'SPEND', 'SAVE', 2000);
  await choreDone(miaDog);
  await choreDone(miaLaundry);
  await budget(mia.id, [
    { category: 'Snacks', plannedCents: 500 },
    { category: 'Books', plannedCents: 1000 },
    { category: 'Games', plannedCents: 1500 },
    { category: 'Outings', plannedCents: 1000 },
  ]);
  await lesson(mia.id, 'saving-goals', 1);
  await lesson(alex.id, 'compound-interest', 1);
  await doTransfer(leo.id, 'SPEND', 'GIVE', 300);
  await choreDone(leoCat);
  await choreDone(leoPlants);
  await endMonth();

  // month 3: Mia borrows for a bike
  const loan = await run(async (tx, m) => createLoan(tx, await cfgOf(tx, mia.id), m, { principalCents: 6000, termMonths: 6, purpose: 'New bike 🚲' }));
  bikeLoanId = loan.id;
  await run(async (tx, m) => disburseLoan(tx, loan, m, alex.id).then(() => evaluateFor(tx, mia.id, m)));
  await doSpend(mia.id, 'SPEND', 9000, 'Toys', 'Blue mountain bike');
  await choreDone(miaDog);
  await choreDone(miaCar);
  await choreDone(miaLaundry);
  await budget(leo.id, [
    { category: 'Toys', plannedCents: 500 },
    { category: 'Snacks', plannedCents: 300 },
  ]);
  await choreDone(leoCat);
  await choreDone(leoBed);
  await choreDone(leoPlants);
  await endMonth();

  // month 4
  await pay(mia.id, await dueAmount(4));
  await doSpend(mia.id, 'GIVE', 500, 'Animal shelter', 'For the shelter cats');
  await choreDone(miaDog);
  await choreDone(miaLaundry);
  await lesson(mia.id, 'compound-interest', 0.67);
  await doSpend(leo.id, 'SPEND', 400, 'Toys', 'Bouncy ball');
  await choreDone(leoCat);
  await choreDone(leoPlants);
  await lesson(leo.id, 'saving-goals', 0.67);
  await endMonth();

  // month 5: first investments
  await pay(mia.id, await dueAmount(5));
  await choreDone(miaDog);
  await choreDone(miaCar);
  await choreDone(miaLaundry);
  await doTransfer(mia.id, 'SPEND', 'INVEST', 2500, 'Trying out investing');
  await doTrade(mia.id, 'index', 'BUY', 1500);
  await doSpend(leo.id, 'GIVE', 300, 'Food bank');
  await choreDone(leoCat);
  await choreDone(leoBed);
  await endMonth();

  // month 6: Mia forgets her loan payment
  await choreDone(miaDog);
  await choreDone(miaCar);
  await doTrade(mia.id, 'bond', 'BUY', 1000);
  await doSpend(mia.id, 'SPEND', 400, 'Snacks');
  await choreDone(leoCat);
  await choreDone(leoPlants);
  await lesson(leo.id, 'giving-back', 1);
  await endMonth();

  // month 7: catches up (the missed payment becomes "paid late")
  await choreDone(miaDog);
  await choreDone(miaLaundry);
  await pay(mia.id, (await dueAmount(6)) + (await dueAmount(7)));
  await lesson(mia.id, 'borrowing-basics', 1);
  await doSpend(leo.id, 'SPEND', 200, 'Snacks');
  await choreDone(leoCat);
  await choreDone(leoBed);
  await endMonth();

  // month 8
  await choreDone(miaDog);
  await choreDone(miaCar);
  await choreDone(miaLaundry);
  await pay(mia.id, await dueAmount(8));
  await doSpend(mia.id, 'SPEND', 800, 'Outings', 'Mini golf');
  await doTransfer(mia.id, 'SPEND', 'SAVE', 1000);
  await lesson(mia.id, 'credit-scores', 1);
  await choreDone(leoCat);
  await choreDone(leoPlants);
  await endMonth();

  // ---------------- month 9: items waiting in the approvals inbox ----------------
  await run(async (tx, m) => spend(tx, await cfgOf(tx, mia.id), familyId, m, { bucket: 'SPEND', amountCents: 2500, category: 'Games', memo: 'New puzzle game' }));
  await run(async (tx) => tx.chore.update({ where: { id: leoCat.id }, data: { status: 'DONE', doneAt: new Date() } }));
  await run(async (tx, m) => createLoan(tx, await cfgOf(tx, mia.id), m, { principalCents: 4000, termMonths: 4, purpose: 'Concert tickets 🎤' }));
  await run(async (tx, m) => {
    for (const id of [alex.id, sam.id, mia.id, leo.id]) await evaluateFor(tx, id, m);
  });
  // achievements earned during the scripted months count as already seen, except Mia's latest
  // one, so the demo overview shows a "new achievement" celebration once
  await db.achievementUnlock.updateMany({ where: { user: { familyId } }, data: { seen: true } });
  const latest = await db.achievementUnlock.findFirst({ where: { userId: mia.id }, orderBy: { unlockedAt: 'desc' } });
  if (latest) await db.achievementUnlock.update({ where: { id: latest.id }, data: { seen: false } });

  // Mia is saving up for headphones (she has set aside part of her SAVE bucket)
  await db.kidGoal.create({ data: { userId: mia.id, name: 'Headphones', emoji: '🎧', targetCents: 12000, savedCents: 6000 } });

  // the scripted months wrote a long notification history; treat all but each member's newest few as read
  const KEEP_UNREAD = 4;
  for (const id of [alex.id, sam.id, mia.id, leo.id]) {
    const keep = await db.notification.findMany({ where: { userId: id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: KEEP_UNREAD, select: { id: true } });
    await db.notification.updateMany({ where: { userId: id, id: { notIn: keep.map((n) => n.id) } }, data: { readAt: new Date() } });
  }

  await db.family.update({ where: { id: familyId }, data: { lastSeenMonth: await month() } });

  await seedRealMoney(db, familyId);
  log(`Seeded "${family.name}" at game month ${await month()} (join code ${JOIN_CODE}).`);
  return { familyId, alexId: alex.id, samId: sam.id, miaId: mia.id, leoId: leo.id };
}

// ---------------- real money ----------------

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function seedRealMoney(db: Db, familyId: string): Promise<void> {
  const acct = (data: { type: string; name: string; institution: string | null; balanceCents: number; apr?: number; minPaymentCents?: number; creditLimitCents?: number }) =>
    db.financialAccount.create({ data: { familyId, source: 'MANUAL', ...data } });
  const checking = await acct({ type: 'CHECKING', name: 'Everyday Checking', institution: 'First Community Bank', balanceCents: 421_537 });
  const hys = await acct({ type: 'SAVINGS', name: 'High-Yield Savings', institution: 'Northstar Online Bank', balanceCents: 1_250_412, apr: 0.042 });
  const visa = await acct({ type: 'CREDIT_CARD', name: 'Rewards Visa', institution: 'First Community Bank', balanceCents: 184_966, apr: 0.229, minPaymentCents: 5_500, creditLimitCents: 800_000 });
  await acct({ type: 'LOAN', name: 'Car Loan', institution: 'Valley Credit Union', balanceCents: 1_430_218, apr: 0.064, minPaymentCents: 38_900 });
  await acct({ type: 'MORTGAGE', name: 'Home Mortgage', institution: 'Hometown Mortgage Co.', balanceCents: 26_804_550, apr: 0.061, minPaymentCents: 172_000 });
  await acct({ type: 'PROPERTY', name: 'Family home (est. value)', institution: null, balanceCents: 41_500_000 });
  await acct({ type: 'INVESTMENT', name: '401(k)', institution: 'Evergreen Retirement', balanceCents: 4_812_090 });

  const rand = seededRandom('rivera-real-money');
  const between = (lo: number, hi: number) => Math.round(lo + rand() * (hi - lo));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(today.getFullYear(), today.getMonth() - 3, today.getDate());
  type Row = { accountId: string; date: string; amountCents: number; category: string; description: string; transferId?: string };
  const rows: Row[] = [];
  const add = (d: Date, amountCents: number, category: string, description: string, accountId = checking.id) => {
    if (d >= start && d <= today) rows.push({ accountId, date: iso(d), amountCents, category, description });
  };

  /** a move between own accounts: both sides, linked, so it is neither income nor spending */
  const move = (d: Date, amountCents: number, toId: string, out: string, into: string) => {
    if (d < start || d > today) return;
    const side = { date: iso(d), category: 'Transfer', transferId: randomUUID() };
    rows.push({ ...side, accountId: checking.id, amountCents: -amountCents, description: out }, { ...side, accountId: toId, amountCents, description: into });
  };

  for (let mo = -3; mo <= 0; mo++) {
    const y = today.getFullYear();
    const m = today.getMonth() + mo;
    const day = (n: number) => new Date(y, m, n);
    const lastDay = new Date(y, m + 1, 0).getDate();
    add(day(1), 325_000, 'Income', 'Payroll — Brightline Design (Alex)');
    add(day(15), 325_000, 'Income', 'Payroll — Brightline Design (Alex)');
    add(day(5), 210_000, 'Income', 'Payroll — Riverside Clinic (Sam)');
    add(day(20), 210_000, 'Income', 'Payroll — Riverside Clinic (Sam)');
    add(day(1), -172_000, 'Housing', 'Hometown Mortgage payment');
    add(day(10), -38_900, 'Debt Payment', 'Valley Credit Union auto loan');
    move(day(25), 40_000, visa.id, 'Rewards Visa payment', 'Payment — thank you');
    move(day(16), 50_000, hys.id, 'Transfer to High-Yield Savings', 'Transfer from Everyday Checking');
    add(day(lastDay), between(4_100, 4_500), 'Income', 'Interest paid', hys.id);
    add(day(12), -between(11_000, 16_500), 'Utilities', 'City Power & Light');
    add(day(18), -between(5_500, 7_200), 'Utilities', 'Water & sewer');
    add(day(8), -7_999, 'Utilities', 'FiberNet internet');
    add(day(22), -11_800, 'Utilities', 'Mobile phone plan');
    add(day(3), -2_299, 'Entertainment', 'Streaming bundle');
    add(day(6), -8_500, 'Kids', 'Youth soccer league');
    add(day(14), -6_000, 'Kids', 'School lunch account');
    for (const d of [2, 9, 16, 23, 30]) if (d <= lastDay) add(day(d), -between(13_500, 21_500), 'Groceries', d % 2 ? 'Fresh Market' : 'Costco');
    for (const d of [4, 11, 19, 27]) if (d <= lastDay) add(day(d), -between(2_800, 9_200), 'Dining', ['Taco Town', 'Luigi’s Pizza', 'Sushi Go', 'Corner Café'][d % 4]!);
    for (const d of [7, 21]) add(day(d), -between(4_800, 6_400), 'Transport', 'Gas station');
    add(day(13), -between(1_500, 4_500), 'Health', 'Pharmacy');
    add(day(17), -between(4_000, 12_000), 'Shopping', 'Target');
    add(day(26), -between(1_800, 3_600), 'Entertainment', 'Movie night');
    if (mo === -1) add(day(9), -14_500, 'Kids', 'Mia — new sneakers');
    if (mo === -2) add(day(24), -21_000, 'Transport', 'Car service');
  }
  await db.transaction.createMany({ data: rows.map((r) => ({ ...r, familyId, source: 'MANUAL' })) });

  await db.savingsGoal.create({ data: { familyId, name: 'Emergency fund', emoji: '🛟', targetCents: 1_500_000, savedCents: 1_250_412, targetDate: null, linkedAccountId: hys.id } });
  const trip = new Date(today.getFullYear() + (today.getMonth() >= 6 ? 1 : 0), 6, 1);
  await db.savingsGoal.create({ data: { familyId, name: 'Summer trip', emoji: '🏖️', targetCents: 350_000, savedCents: 128_000, targetDate: iso(trip), linkedAccountId: null } });
}

async function main() {
  const db = createDb(env.databaseUrl);
  try {
    const r = await seed(db);
    const f = await db.family.findUniqueOrThrow({ where: { id: r.familyId } });
    console.log(`Parent: parent@familydream.test / demo1234 · Kids: family code ${f.joinCode}, Mia PIN 1234, Leo PIN 5678`);
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
