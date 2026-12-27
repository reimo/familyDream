import { XP_REWARDS } from '@familydream/game';
import type { Db, Tx } from '../db';
import type * as P from '../generated/prisma/client';
import { evaluateFor } from './achievements';
import { addXp, adjustWallet, balanceOf, createTxn, creditFor, ensureWallets, memberConfig, withSettings, savingsInterest, type MemberConfig } from './core';
import { monthEndsUntil } from './calendar';
import { loanMonthEnd, remindPaymentsDue } from './loans';

export const MAX_CATCH_UP = 12;

/** family match: a share of what the kid moved into SAVE this month (deposits minus withdrawals), up to the cap */
async function matchSavings(tx: Tx, cfg: MemberConfig, m: number): Promise<void> {
  if (cfg.matchPercent <= 0 || cfg.matchCapCents <= 0) return;
  const moves = await tx.virtualTxn.findMany({
    where: { userId: cfg.userId, type: 'TRANSFER', status: 'POSTED', gameMonth: m, OR: [{ bucket: 'SAVE' }, { toBucket: 'SAVE' }] },
    select: { toBucket: true, amountCents: true },
  });
  const net = moves.reduce((s, t) => s + (t.toBucket === 'SAVE' ? 1 : -1) * Math.abs(t.amountCents), 0);
  const match = Math.min(cfg.matchCapCents, Math.round(net * cfg.matchPercent));
  if (match <= 0) return;
  await adjustWallet(tx, cfg.userId, 'SAVE', match);
  await createTxn(tx, { userId: cfg.userId, type: 'MATCH', bucket: 'SAVE', amountCents: match, memo: 'Family match', status: 'POSTED', gameMonth: m });
}

/**
 * Close game month `m` = family.gameMonth and move the family to m+1.
 * Everything posted by the tick is stamped with month m (the month that just ended);
 * snapshots record each member's SAVE balance and credit score at the end of m.
 * `seen: false` = nobody opened the app during m, so no loan payment can be missed in it.
 * `endedAt` = the moment on the clock at which m ended. It is stored together with the payments, so a crash can't
 * make the same month pay twice. Leave it out when a parent moves time forward by hand.
 */
export async function advanceOneMonth(db: Db, familyId: string, now: Date = new Date(), seen = true, endedAt?: Date): Promise<P.Family> {
  return db.$transaction(
    async (tx) => {
      const family = await tx.family.findUniqueOrThrow({ where: { id: familyId } });
      const m = family.gameMonth;
      const members = await tx.user.findMany({ where: { familyId }, include: withSettings, orderBy: { createdAt: 'asc' } });

      for (const u of members) {
        const cfg = memberConfig(u);
        await ensureWallets(tx, u.id);

        // 1. allowance
        if (cfg.allowanceCents > 0) {
          const toSave = Math.round(cfg.allowanceCents * cfg.allowanceSavePercent);
          const toSpend = cfg.allowanceCents - toSave;
          for (const [bucket, amt] of [['SPEND', toSpend], ['SAVE', toSave]] as const) {
            if (amt <= 0) continue;
            await adjustWallet(tx, u.id, bucket, amt);
            await createTxn(tx, { userId: u.id, type: 'ALLOWANCE', bucket, amountCents: amt, memo: 'Monthly allowance', status: 'POSTED', gameMonth: m });
          }
        }

        // 2. interest on SAVE
        const save = await balanceOf(tx, u.id, 'SAVE');
        const interest = savingsInterest(save, cfg);
        if (interest > 0) {
          await adjustWallet(tx, u.id, 'SAVE', interest);
          await createTxn(tx, { userId: u.id, type: 'INTEREST', bucket: 'SAVE', amountCents: interest, memo: 'Savings interest', status: 'POSTED', gameMonth: m });
        }

        // 3. loans
        const loans = await tx.loan.findMany({ where: { borrowerId: u.id, status: 'ACTIVE' }, select: { id: true }, orderBy: { createdAt: 'asc' } });
        for (const l of loans) await loanMonthEnd(tx, l.id, m, { autopay: cfg.autopay, seen });

        // 4. family match on money moved into SAVE
        await matchSavings(tx, cfg, m);
      }

      // 5. recurring chores reopen
      await tx.chore.updateMany({ where: { familyId, recurring: true, status: 'PAID' }, data: { status: 'OPEN', doneAt: null } });

      for (const u of members) {
        const cfg = memberConfig(u);
        // 6. snapshot
        const save = await balanceOf(tx, u.id, 'SAVE');
        const credit = await creditFor(tx, cfg, m);
        const prev = await tx.monthSnapshot.findFirst({ where: { userId: u.id, gameMonth: { lt: m } }, orderBy: { gameMonth: 'desc' } });
        await tx.monthSnapshot.upsert({
          where: { userId_gameMonth: { userId: u.id, gameMonth: m } },
          update: { saveBalanceCents: save, creditScore: credit.score },
          create: { userId: u.id, gameMonth: m, saveBalanceCents: save, creditScore: credit.score },
        });
        // 7. xp + achievements
        if (save > (prev?.saveBalanceCents ?? 0)) await addXp(tx, u.id, XP_REWARDS.SAVE_MONTH);
        await evaluateFor(tx, u.id, m, now);
      }

      return tx.family.update({ where: { id: familyId }, data: { gameMonth: m + 1, ...(endedAt ? { lastTickAt: endedAt, lastPaidAt: endedAt } : family.gameClockMode === 'MANUAL' ? { lastPaidAt: now } : {}) } });
    },
    { timeout: 60_000, maxWait: 30_000 },
  );
}

/** lazy clock: run any game months that elapsed in real time (capped). Call while holding the family lock. */
export async function catchUp(db: Db, familyId: string, now: Date = new Date()): Promise<P.Family> {
  let family = await db.family.findUniqueOrThrow({ where: { id: familyId } });
  const ends = monthEndsUntil(family, now);
  if (!ends.length) return family;
  // the oldest months beyond the cap are skipped, not saved up
  for (const end of ends.slice(-MAX_CATCH_UP)) family = await advanceOneMonth(db, familyId, now, family.gameMonth <= family.lastSeenMonth, end);
  await paymentReminders(db, family).catch((e) => console.error(`[clock] payment reminders failed for family ${familyId}`, e));
  return family;
}

export async function advanceMonths(db: Db, familyId: string, months: number, now: Date = new Date()): Promise<P.Family> {
  let family = await db.family.findUniqueOrThrow({ where: { id: familyId } });
  // a parent moving time forward is watching, so these months count as seen
  for (let i = 0; i < months; i++) family = await advanceOneMonth(db, familyId, now);
  await paymentReminders(db, family);
  return markSeen(db, family);
}

/** someone is looking at the app right now: the current month can be acted on (and missed) */
export async function markSeen(db: Db, family: P.Family): Promise<P.Family> {
  if (family.lastSeenMonth >= family.gameMonth) return family;
  return db.family.update({ where: { id: family.id }, data: { lastSeenMonth: family.gameMonth } });
}

async function paymentReminders(db: Db, family: P.Family): Promise<void> {
  await db.$transaction(
    async (tx) => {
      const members = await tx.user.findMany({ where: { familyId: family.id }, include: withSettings });
      for (const u of members) await remindPaymentsDue(tx, memberConfig(u), family.gameMonth, family.currency);
    },
    { timeout: 60_000, maxWait: 30_000 },
  );
}
