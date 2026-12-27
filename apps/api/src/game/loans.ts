import * as finance from '@familydream/finance';
import { XP_REWARDS } from '@familydream/game';
import type { Tx } from '../db';
import type * as P from '../generated/prisma/client';
import type { LoanQuote as LoanQuoteDto } from '@familydream/schemas';
import { badRequest, conflict } from '../lib/errors';
import { notify, notifyMemberAndParents } from '../lib/notify';
import { addXp, adjustWallet, balanceOf, createTxn, creditFor, currencyOf, lateFee, money, type MemberConfig } from './core';

export type LoanWithPayments = P.Loan & { payments: P.LoanPayment[] };

export interface LoanQuote {
  limitCents: number;
  apr: number;
  monthlyPaymentCents: number;
}

/** the Family Bank's current offer for this member (credit perks applied, minus debt already owed or requested) — the single source of loan terms */
export async function loanOffer(tx: Tx, cfg: MemberConfig, month: number): Promise<LoanQuoteDto> {
  const credit = await creditFor(tx, cfg, month);
  const perks = finance.creditPerks(credit.score);
  const apr = Math.max(0, cfg.loanApr - perks.aprDiscount);
  // the limit caps total debt: what is still owed on active loans and asked for in pending requests counts against it
  const [active, pending] = await Promise.all([
    tx.loan.aggregate({ where: { borrowerId: cfg.userId, status: 'ACTIVE' }, _sum: { balanceCents: true } }),
    tx.loan.aggregate({ where: { borrowerId: cfg.userId, status: 'REQUESTED' }, _sum: { principalCents: true } }),
  ]);
  const owed = (active._sum.balanceCents ?? 0) + (pending._sum.principalCents ?? 0);
  return {
    maxPrincipalCents: Math.max(0, Math.floor(cfg.loanLimitCents * perks.limitMultiplier) - owed),
    apr: Math.round(apr * 10_000) / 10_000,
    baseApr: cfg.loanApr,
    aprDiscount: perks.aprDiscount,
    limitMultiplier: perks.limitMultiplier,
    creditScore: credit.score,
    creditBand: credit.band,
    perksLabel: perks.label,
    needsApproval: !!cfg.rules?.loans,
  };
}

/** terms for a specific loan (credit perks applied) */
export async function loanQuote(tx: Tx, cfg: MemberConfig, month: number, principal: number, termMonths: number): Promise<LoanQuote> {
  const o = await loanOffer(tx, cfg, month);
  return { limitCents: o.maxPrincipalCents, apr: o.apr, monthlyPaymentCents: finance.loanPayment(principal, o.apr, termMonths) };
}

export async function createLoan(
  tx: Tx,
  cfg: MemberConfig,
  month: number,
  input: { principalCents: number; termMonths: number; purpose: string },
): Promise<P.Loan> {
  const q = await loanQuote(tx, cfg, month, input.principalCents, input.termMonths);
  if (input.principalCents > q.limitCents) {
    const { familyId } = await tx.user.findUniqueOrThrow({ where: { id: cfg.userId }, select: { familyId: true } });
    throw badRequest(`The Family Bank can lend up to ${money(q.limitCents, await currencyOf(tx, familyId))} right now`, 'OVER_LOAN_LIMIT');
  }
  return tx.loan.create({
    data: {
      borrowerId: cfg.userId,
      purpose: input.purpose,
      principalCents: input.principalCents,
      apr: q.apr,
      termMonths: input.termMonths,
      monthlyPaymentCents: q.monthlyPaymentCents,
      balanceCents: input.principalCents,
      status: 'REQUESTED',
      createdMonth: month,
    },
  });
}

/** approve: money goes into SPEND, payment schedule starts next game month */
export async function disburseLoan(tx: Tx, loan: P.Loan, month: number, decidedById: string | null): Promise<void> {
  const { count } = await tx.loan.updateMany({
    where: { id: loan.id, status: 'REQUESTED' },
    data: { status: 'ACTIVE', disbursedMonth: month, balanceCents: loan.principalCents },
  });
  if (count !== 1) throw conflict('This loan was already decided', 'ALREADY_DECIDED');
  const rows = finance.amortizationSchedule(loan.principalCents, loan.apr, loan.termMonths);
  for (const r of rows) {
    await tx.loanPayment.create({ data: { loanId: loan.id, dueMonth: month + r.month, amountDueCents: r.payment } });
  }
  await adjustWallet(tx, loan.borrowerId, 'SPEND', loan.principalCents);
  await createTxn(tx, {
    userId: loan.borrowerId,
    type: 'LOAN_DISBURSE',
    bucket: 'SPEND',
    amountCents: loan.principalCents,
    memo: loan.purpose,
    status: 'POSTED',
    gameMonth: month,
    requestedById: loan.borrowerId,
    decidedById,
  });
  await tx.creditEvent.create({ data: { userId: loan.borrowerId, kind: 'LOAN_OPENED', gameMonth: month, loanId: loan.id } });
}

async function closeLoan(tx: Tx, loan: LoanWithPayments, month: number): Promise<void> {
  await tx.loan.update({ where: { id: loan.id }, data: { status: 'PAID_OFF', balanceCents: 0 } });
  for (const p of loan.payments) {
    if (p.status === 'UPCOMING' && p.dueMonth <= month) {
      // the current month's payment is covered by the payoff
      await tx.loanPayment.update({ where: { id: p.id }, data: { status: 'PAID_ON_TIME', paidMonth: month } });
      await tx.creditEvent.create({ data: { userId: loan.borrowerId, kind: 'PAYMENT_ON_TIME', gameMonth: month, loanId: loan.id } });
    } else if (p.status === 'MISSED') {
      await tx.loanPayment.update({ where: { id: p.id }, data: { status: 'PAID_LATE', paidMonth: month } });
      await tx.creditEvent.create({ data: { userId: loan.borrowerId, kind: 'PAYMENT_LATE', gameMonth: month, loanId: loan.id } });
    } else if (p.status === 'UPCOMING') {
      // future payments are no longer needed
      await tx.loanPayment.delete({ where: { id: p.id } });
    }
  }
  await tx.creditEvent.create({ data: { userId: loan.borrowerId, kind: 'LOAN_CLOSED', gameMonth: month, loanId: loan.id } });
  await addXp(tx, loan.borrowerId, XP_REWARDS.LOAN_PAID_OFF);
}

/**
 * Pay from SPEND; money goes to overdue payments first, then upcoming ones.
 * `auto`: the monthly autopay, which may ask for this month's payment to be covered before old ones.
 */
export async function payLoan(
  tx: Tx,
  loanId: string,
  amountCents: number,
  month: number,
  actorId: string | null,
  auto?: { dueFirst: boolean },
): Promise<void> {
  const loan = await tx.loan.findUniqueOrThrow({ where: { id: loanId }, include: { payments: true } });
  if (loan.status !== 'ACTIVE') throw conflict('This loan is not active', 'LOAN_NOT_ACTIVE');
  const amount = Math.min(amountCents, loan.balanceCents);
  if (amount <= 0) throw conflict('Nothing left to pay', 'LOAN_NOT_ACTIVE');
  await adjustWallet(tx, loan.borrowerId, 'SPEND', -amount);
  await createTxn(tx, {
    userId: loan.borrowerId,
    type: 'LOAN_PAYMENT',
    bucket: 'SPEND',
    amountCents: -amount,
    memo: auto ? `${loan.purpose} (automatic)` : loan.purpose,
    status: 'POSTED',
    gameMonth: month,
    requestedById: actorId,
  });
  const newBalance = loan.balanceCents - amount;
  await tx.loan.update({ where: { id: loan.id }, data: { balanceCents: newBalance } });

  let left = amount;
  const order = [...loan.payments]
    .filter((p) => p.status === 'MISSED' || p.status === 'UPCOMING')
    .sort((a, b) => {
      if (auto?.dueFirst && a.dueMonth !== b.dueMonth) {
        if (a.dueMonth === month) return -1;
        if (b.dueMonth === month) return 1;
      }
      return a.status === b.status ? a.dueMonth - b.dueMonth : a.status === 'MISSED' ? -1 : 1;
    });
  for (const p of order) {
    if (left <= 0) break;
    const need = p.amountDueCents - p.paidCents;
    if (need <= 0) continue;
    const put = Math.min(need, left);
    left -= put;
    const full = put === need;
    const late = full && p.status === 'MISSED';
    await tx.loanPayment.update({
      where: { id: p.id },
      data: { paidCents: p.paidCents + put, ...(full ? { paidMonth: month } : {}), ...(late ? { status: 'PAID_LATE' } : {}) },
    });
    if (late) await tx.creditEvent.create({ data: { userId: loan.borrowerId, kind: 'PAYMENT_LATE', gameMonth: month, loanId: loan.id } });
  }

  if (newBalance <= 0) {
    const fresh = await tx.loan.findUniqueOrThrow({ where: { id: loan.id }, include: { payments: true } });
    await closeLoan(tx, fresh, month);
  }
}

/** what is still owed for month `m` and for earlier missed payments */
function owedNow(loan: LoanWithPayments, m: number): { due: number; overdue: number } {
  const left = (p: P.LoanPayment) => Math.max(0, p.amountDueCents - p.paidCents);
  return {
    due: loan.payments.filter((p) => p.dueMonth === m && p.status === 'UPCOMING').reduce((s, p) => s + left(p), 0),
    overdue: loan.payments.filter((p) => p.status === 'MISSED').reduce((s, p) => s + left(p), 0),
  };
}

/** pay everything owed from SPEND if it covers it, otherwise at least this month's payment, otherwise nothing */
async function autopayLoan(tx: Tx, loan: LoanWithPayments, m: number): Promise<void> {
  const { due, overdue } = owedNow(loan, m);
  const all = Math.min(due + overdue, loan.balanceCents);
  if (all <= 0) return;
  const spend = await balanceOf(tx, loan.borrowerId, 'SPEND');
  if (spend >= all) await payLoan(tx, loan.id, all, m, null, { dueFirst: false });
  else if (due > 0 && spend >= Math.min(due, loan.balanceCents)) await payLoan(tx, loan.id, Math.min(due, loan.balanceCents), m, null, { dueFirst: true });
}

export interface MonthEndOptions {
  /** pay from SPEND before checking what was missed */
  autopay: boolean;
  /** did anyone in the family open the app during this month? */
  seen: boolean;
}

/**
 * End of game month `m` for one active loan: autopay, interest, due-payment check, late fee.
 * A month nobody saw can't be missed: if the payment wasn't covered, the loan pauses — no interest,
 * no fee, and the remaining schedule moves back a month.
 */
export async function loanMonthEnd(tx: Tx, loanId: string, m: number, opts: MonthEndOptions): Promise<void> {
  let loan = await tx.loan.findUniqueOrThrow({ where: { id: loanId }, include: { payments: true } });
  if (loan.status !== 'ACTIVE') return;
  if (opts.autopay) {
    await autopayLoan(tx, loan, m);
    loan = await tx.loan.findUniqueOrThrow({ where: { id: loanId }, include: { payments: true } });
    if (loan.status !== 'ACTIVE') return;
  }
  if (!opts.seen && owedNow(loan, m).due > 0) {
    // latest first, so the (loanId, dueMonth) pairs never collide on the way
    const upcoming = loan.payments.filter((p) => p.status === 'UPCOMING').sort((a, b) => b.dueMonth - a.dueMonth);
    for (const p of upcoming) await tx.loanPayment.update({ where: { id: p.id }, data: { dueMonth: p.dueMonth + 1 } });
    return;
  }
  let balance = loan.balanceCents;
  // no interest for the month the money was handed out (the schedule's first period starts next month)
  if (loan.disbursedMonth !== m) balance += finance.monthlyInterest(balance, loan.apr);

  const due = loan.payments.find((p) => p.dueMonth === m && p.status === 'UPCOMING');
  if (due) {
    if (due.paidCents >= due.amountDueCents) {
      await tx.loanPayment.update({ where: { id: due.id }, data: { status: 'PAID_ON_TIME' } });
      await tx.creditEvent.create({ data: { userId: loan.borrowerId, kind: 'PAYMENT_ON_TIME', gameMonth: m, loanId } });
      await addXp(tx, loan.borrowerId, XP_REWARDS.ON_TIME_PAYMENT);
    } else {
      await tx.loanPayment.update({ where: { id: due.id }, data: { status: 'MISSED' } });
      await tx.creditEvent.create({ data: { userId: loan.borrowerId, kind: 'PAYMENT_MISSED', gameMonth: m, loanId } });
      // runs once per payment: the UPCOMING → MISSED flip above is what makes re-running a month a no-op
      const who = await tx.user.findUniqueOrThrow({ where: { id: loan.borrowerId }, select: { displayName: true, role: true, family: { select: { currency: true } } } });
      const fee = lateFee(who.family.currency);
      balance += fee;
      const owed = money(due.amountDueCents - due.paidCents, who.family.currency);
      await notifyMemberAndParents(
        tx,
        loan.borrowerId,
        {
          kind: 'LOAN_PAYMENT_MISSED',
          title: 'Oops, a loan payment was missed ⏰',
          body: `Your ${owed} payment for "${loan.purpose}" wasn't paid. A ${money(fee, who.family.currency)} late fee was added and your credit score may drop. Pay it soon!`,
          link: '/play/borrow',
        },
        {
          kind: 'LOAN_PAYMENT_MISSED',
          title: `${who.displayName} missed a loan payment`,
          body: `${owed} for "${loan.purpose}" was due and not paid.`,
          link: who.role === 'CHILD' ? `/family/child/${loan.borrowerId}` : '/family',
        },
      );
    }
  }
  await tx.loan.update({ where: { id: loanId }, data: { balanceCents: balance } });

  // past the original term with money still owed: schedule another payment next month
  const hasFuture = loan.payments.some((p) => p.dueMonth > m);
  if (!hasFuture && balance > 0) {
    await tx.loanPayment.create({
      data: { loanId, dueMonth: m + 1, amountDueCents: Math.min(loan.monthlyPaymentCents, balance + finance.monthlyInterest(balance, loan.apr)) },
    });
  }
}

/** tell borrowers about a payment due in `month` that won't pay itself (autopay off, or not enough in SPEND) */
export async function remindPaymentsDue(tx: Tx, cfg: MemberConfig, month: number, currency: string): Promise<void> {
  const loans = await tx.loan.findMany({ where: { borrowerId: cfg.userId, status: 'ACTIVE' }, include: { payments: true }, orderBy: { createdAt: 'asc' } });
  let spend = await balanceOf(tx, cfg.userId, 'SPEND');
  for (const loan of loans) {
    const due = Math.min(owedNow(loan, month).due, loan.balanceCents);
    if (due <= 0) continue;
    const covered = spend >= due;
    if (cfg.autopay && covered) {
      spend -= due;
      continue;
    }
    await notify(tx, cfg.userId, {
      kind: 'LOAN_PAYMENT_DUE',
      title: `Loan payment due: ${money(due, currency)}`,
      body: cfg.autopay
        ? `"${loan.purpose}" is paid automatically this month, but your Spend bucket needs ${money(due - spend, currency)} more first.`
        : `Pay "${loan.purpose}" before this game month ends to keep your credit score healthy.`,
      link: '/play/borrow',
    });
  }
}
