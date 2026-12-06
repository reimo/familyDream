import * as finance from '@familydream/finance';
import { XP_REWARDS } from '@familydream/game';
import type { Tx } from '../db';
import type * as P from '../generated/prisma/client';
import { badRequest, conflict } from '../lib/errors';
import { addXp, adjustWallet, createTxn, creditFor, LATE_FEE_CENTS, type MemberConfig } from './core';

export type LoanWithPayments = P.Loan & { payments: P.LoanPayment[] };

export interface LoanQuote {
  limitCents: number;
  apr: number;
  monthlyPaymentCents: number;
}

/** terms the Family Bank offers this member right now (credit perks applied) */
export async function loanQuote(tx: Tx, cfg: MemberConfig, month: number, principal: number, termMonths: number): Promise<LoanQuote> {
  const credit = await creditFor(tx, cfg, month);
  const perks = finance.creditPerks(credit.score);
  const apr = Math.max(0, cfg.loanApr - perks.aprDiscount);
  return {
    limitCents: Math.floor(cfg.loanLimitCents * perks.limitMultiplier),
    apr: Math.round(apr * 10_000) / 10_000,
    monthlyPaymentCents: finance.loanPayment(principal, apr, termMonths),
  };
}

export async function createLoan(
  tx: Tx,
  cfg: MemberConfig,
  month: number,
  input: { principalCents: number; termMonths: number; purpose: string },
): Promise<P.Loan> {
  const q = await loanQuote(tx, cfg, month, input.principalCents, input.termMonths);
  if (input.principalCents > q.limitCents) {
    throw badRequest(`The Family Bank can lend up to ${(q.limitCents / 100).toFixed(2)} right now`, 'OVER_LOAN_LIMIT');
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

/** pay from SPEND; money goes to overdue payments first, then upcoming ones */
export async function payLoan(tx: Tx, loanId: string, amountCents: number, month: number, actorId: string): Promise<void> {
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
    memo: loan.purpose,
    status: 'POSTED',
    gameMonth: month,
    requestedById: actorId,
  });
  const newBalance = loan.balanceCents - amount;
  await tx.loan.update({ where: { id: loan.id }, data: { balanceCents: newBalance } });

  let left = amount;
  const order = [...loan.payments]
    .filter((p) => p.status === 'MISSED' || p.status === 'UPCOMING')
    .sort((a, b) => (a.status === b.status ? a.dueMonth - b.dueMonth : a.status === 'MISSED' ? -1 : 1));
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

/** end of game month `m` for one active loan: interest, due-payment check, late fee */
export async function loanMonthEnd(tx: Tx, loanId: string, m: number): Promise<void> {
  const loan = await tx.loan.findUniqueOrThrow({ where: { id: loanId }, include: { payments: true } });
  if (loan.status !== 'ACTIVE') return;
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
      balance += LATE_FEE_CENTS;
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
