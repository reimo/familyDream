import { monthSummaryMessages } from '@familydream/game';
import { currencyInfo, type MonthRecap } from '@familydream/schemas';
import type { Tx } from '../db';

/** the last finished game month (family month − 1) for one member */
export async function monthRecap(tx: Tx, userId: string, familyMonth: number, currency: string): Promise<MonthRecap> {
  const m = familyMonth - 1;
  const [txns, snap, prev, wallet, payments, upcoming] = await Promise.all([
    tx.virtualTxn.findMany({ where: { userId, status: 'POSTED', gameMonth: m }, select: { type: true, bucket: true, toBucket: true, amountCents: true } }),
    tx.monthSnapshot.findUnique({ where: { userId_gameMonth: { userId, gameMonth: m } } }),
    tx.monthSnapshot.findUnique({ where: { userId_gameMonth: { userId, gameMonth: m - 1 } } }),
    tx.wallet.findUnique({ where: { userId_bucket: { userId, bucket: 'SAVE' } } }),
    tx.loanPayment.count({ where: { dueMonth: m, status: { in: ['MISSED', 'PAID_LATE'] }, loan: { borrowerId: userId } } }),
    tx.loanPayment.count({ where: { dueMonth: familyMonth, status: 'UPCOMING', loan: { borrowerId: userId, status: 'ACTIVE' } } }),
  ]);
  const sum = (types: string[]) => txns.filter((t) => types.includes(t.type)).reduce((s, t) => s + Math.abs(t.amountCents), 0);
  const allowanceCents = sum(['ALLOWANCE']);
  const earnedCents = sum(['CHORE', 'REWARD']);
  const interestCents = sum(['INTEREST']);
  const matchCents = sum(['MATCH']);
  const spentCents = sum(['SPEND', 'CASH_OUT', 'STORE']);
  const givenCents = sum(['GIVE']);
  const savedCents = txns.reduce((s, t) => {
    if (t.type === 'ALLOWANCE' && t.bucket === 'SAVE') return s + t.amountCents;
    if (t.type !== 'TRANSFER') return s;
    return s + (t.toBucket === 'SAVE' ? Math.abs(t.amountCents) : t.bucket === 'SAVE' ? -Math.abs(t.amountCents) : 0);
  }, 0);
  return {
    month: m,
    allowanceCents, earnedCents, interestCents, matchCents, spentCents, givenCents, savedCents,
    choresDone: txns.filter((t) => t.type === 'CHORE').length,
    saveBalanceCents: snap?.saveBalanceCents ?? wallet?.balanceCents ?? 0,
    saveChangeCents: snap ? snap.saveBalanceCents - (prev?.saveBalanceCents ?? 0) : 0,
    creditScore: snap?.creditScore ?? null,
    creditChange: snap && prev ? snap.creditScore - prev.creditScore : null,
    messages:
      m < 0
        ? ['Your first month is still going. Come back when it ends!']
        : monthSummaryMessages({ interestCents, allowanceCents, earnedCents, givenCents, matchCents, loanPaymentsDue: upcoming, missedPayments: payments }, currencyInfo(currency)),
  };
}
