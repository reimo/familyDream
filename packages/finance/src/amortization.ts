import type { AmortizationRow, Cents, DebtInput, DebtPlanResult, PayoffResult, PayoffStrategy } from './types';
import { roundCents } from './money';
import {
  assertNonNegative,
  assertNonNegativeCents,
  assertPositiveInteger,
} from './validate';

const DEFAULT_MAX_MONTHS = 600;

/** fixed monthly payment for an amortizing loan (0% rate -> principal/term). Rounded to the nearest cent. */
export function loanPayment(principal: Cents, annualRate: number, termMonths: number): Cents {
  assertNonNegativeCents(principal, 'principal');
  assertNonNegative(annualRate, 'annualRate');
  assertPositiveInteger(termMonths, 'termMonths');
  const i = annualRate / 12;
  if (i === 0) return roundCents(principal / termMonths);
  return roundCents((principal * i) / -Math.expm1(-termMonths * Math.log1p(i)));
}

/**
 * full schedule; last payment adjusted so balance ends exactly at 0.
 * Interest each month = round(balance * APR/12). Principal 0 -> empty schedule.
 */
export function amortizationSchedule(principal: Cents, annualRate: number, termMonths: number): AmortizationRow[] {
  const payment = loanPayment(principal, annualRate, termMonths);
  const i = annualRate / 12;
  const rows: AmortizationRow[] = [];
  let balance = principal;
  for (let month = 1; month <= termMonths && balance > 0; month++) {
    const interest = roundCents(balance * i);
    let principalPart = payment - interest;
    if (month === termMonths || principalPart >= balance) principalPart = balance;
    balance -= principalPart;
    rows.push({ month, payment: principalPart + interest, interest, principal: principalPart, balance });
  }
  return rows;
}

function resolveMaxMonths(maxMonths: number | undefined): number {
  const m = maxMonths ?? DEFAULT_MAX_MONTHS;
  assertPositiveInteger(m, 'maxMonths');
  return m;
}

/**
 * Shared month-by-month payoff simulator. `paymentFor(balance, interest)` returns the
 * desired payment before capping at balance + interest.
 */
function simulatePayoff(
  balance: Cents,
  annualRate: number,
  maxMonths: number,
  paymentFor: (balance: Cents, interest: Cents) => Cents,
): PayoffResult {
  const i = annualRate / 12;
  const schedule: AmortizationRow[] = [];
  let totalInterest = 0;
  let totalPaid = 0;
  let current = balance;
  let month = 0;
  while (current > 0) {
    if (month >= maxMonths) {
      return { months: month, totalInterest, totalPaid, schedule, neverPaysOff: true };
    }
    const interest = roundCents(current * i);
    const due = current + interest;
    const payment = Math.min(due, paymentFor(current, interest));
    if (payment < due && payment <= interest) {
      // the payment can't even cover this month's interest: the debt never shrinks
      return { months: month, totalInterest, totalPaid, schedule, neverPaysOff: true };
    }
    month++;
    const principalPart = payment - interest;
    current -= principalPart;
    totalInterest += interest;
    totalPaid += payment;
    schedule.push({ month, payment, interest, principal: principalPart, balance: current });
  }
  return { months: month, totalInterest, totalPaid, schedule, neverPaysOff: false };
}

/**
 * pay a fixed amount every month until paid; maxMonths default 600.
 * If the payment can't cover the first month's interest the result is returned immediately
 * with neverPaysOff = true and an empty schedule.
 */
export function fixedPaymentPayoff(balance: Cents, annualRate: number, payment: Cents, maxMonths?: number): PayoffResult {
  assertNonNegativeCents(balance, 'balance');
  assertNonNegative(annualRate, 'annualRate');
  assertNonNegativeCents(payment, 'payment');
  return simulatePayoff(balance, annualRate, resolveMaxMonths(maxMonths), () => payment);
}

/**
 * credit-card style "minimum payment trap":
 * payment = max(minFloor, round(balance*minPercent)), capped at balance+interest.
 * neverPaysOff when a payment can't cover the month's interest or maxMonths (default 600) is hit.
 */
export function minimumPaymentPayoff(
  balance: Cents,
  annualRate: number,
  minPercent: number,
  minFloor: Cents,
  maxMonths?: number,
): PayoffResult {
  assertNonNegativeCents(balance, 'balance');
  assertNonNegative(annualRate, 'annualRate');
  assertNonNegative(minPercent, 'minPercent');
  assertNonNegativeCents(minFloor, 'minFloor');
  return simulatePayoff(balance, annualRate, resolveMaxMonths(maxMonths), (b) =>
    Math.max(minFloor, roundCents(b * minPercent)),
  );
}

/**
 * multi-debt plan: pay all minimums, put extraPayment (+ freed minimums) on target debt.
 *
 * Each month: interest accrues on every open debt, then a fixed monthly budget
 * (sum of all original minimums + extraPayment) is spent: first the minimum on every open
 * debt (capped at what it owes), then everything left goes to open debts in priority order
 * (spilling over to the next if the target is cleared). Because the budget never shrinks,
 * a paid-off debt's minimum automatically rolls over to the next target.
 *
 * Priority is fixed at the start: avalanche = highest APR first (ties: smaller balance,
 * then input order); snowball = smallest starting balance first (ties: higher APR, then input order).
 * neverPaysOff when the total owed fails to shrink in a month, or maxMonths (default 600) is hit.
 */
export function debtPayoffPlan(
  debts: DebtInput[],
  extraPayment: Cents,
  strategy: PayoffStrategy,
  maxMonths?: number,
): DebtPlanResult {
  assertNonNegativeCents(extraPayment, 'extraPayment');
  if (strategy !== 'avalanche' && strategy !== 'snowball') {
    throw new RangeError(`unknown strategy ${String(strategy)}`);
  }
  const limit = resolveMaxMonths(maxMonths);
  for (const d of debts) {
    assertNonNegativeCents(d.balance, `balance of ${d.id}`);
    assertNonNegative(d.annualRate, `annualRate of ${d.id}`);
    assertNonNegativeCents(d.minPayment, `minPayment of ${d.id}`);
  }

  const state = debts.map((d, index) => ({ ...d, index, owed: d.balance, paid: d.balance === 0 }));
  const priority = [...state].sort((a, b) =>
    strategy === 'avalanche'
      ? b.annualRate - a.annualRate || a.balance - b.balance || a.index - b.index
      : a.balance - b.balance || b.annualRate - a.annualRate || a.index - b.index,
  );
  const budget = debts.reduce((sum, d) => sum + d.minPayment, 0) + extraPayment;

  const payoffOrder: DebtPlanResult['payoffOrder'] = [];
  for (const d of priority) {
    if (d.owed === 0) payoffOrder.push({ id: d.id, name: d.name, paidOffMonth: 0 });
  }
  const total = (): Cents => state.reduce((sum, d) => sum + d.owed, 0);
  const timeline: Cents[] = [total()];
  let totalInterest = 0;
  let month = 0;
  let neverPaysOff = false;

  while (total() > 0) {
    if (month >= limit) {
      neverPaysOff = true;
      break;
    }
    month++;
    const before = total();
    for (const d of state) {
      if (d.owed > 0) {
        const interest = roundCents((d.owed * d.annualRate) / 12);
        d.owed += interest;
        totalInterest += interest;
      }
    }
    let available = budget;
    for (const d of state) {
      if (d.owed > 0) {
        const pay = Math.min(d.minPayment, d.owed, available);
        d.owed -= pay;
        available -= pay;
      }
    }
    for (const d of priority) {
      if (available <= 0) break;
      if (d.owed > 0) {
        const pay = Math.min(d.owed, available);
        d.owed -= pay;
        available -= pay;
      }
    }
    for (const d of priority) {
      if (d.owed === 0 && !d.paid) {
        d.paid = true;
        payoffOrder.push({ id: d.id, name: d.name, paidOffMonth: month });
      }
    }
    const after = total();
    timeline.push(after);
    if (after > 0 && after >= before) {
      neverPaysOff = true;
      break;
    }
  }

  return { strategy, months: month, totalInterest, payoffOrder, timeline, neverPaysOff };
}
