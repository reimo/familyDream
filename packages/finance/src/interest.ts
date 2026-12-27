import type { Cents, CompoundInput, GrowthPoint } from './types';
import { roundCents } from './money';
import {
  assertCents,
  assertNonNegative,
  assertNonNegativeCents,
  assertFiniteNumber,
} from './validate';

function assertPeriods(periodsPerYear: number): void {
  if (periodsPerYear === Infinity) return;
  assertFiniteNumber(periodsPerYear, 'periodsPerYear');
  if (periodsPerYear <= 0) throw new RangeError(`periodsPerYear must be > 0 (got ${periodsPerYear})`);
}

/**
 * ((1+i)^k - 1) / i: value after k periods of 1 deposited at the end of each period.
 * For (near-)zero rates the second-order series k + i*k(k-1)/2 avoids 0/0 and denormal noise.
 */
function annuityFactor(i: number, k: number): number {
  if (i < 1e-9) return k + (i * k * (k - 1)) / 2;
  return Math.expm1(k * Math.log1p(i)) / i;
}

/** interest earned (not balance) with simple interest: principal * rate * years */
export function simpleInterest(principal: Cents, annualRate: number, years: number): Cents {
  assertNonNegativeCents(principal, 'principal');
  assertNonNegative(annualRate, 'annualRate');
  assertNonNegative(years, 'years');
  return roundCents(principal * annualRate * years);
}

/**
 * final balance with compound interest and optional end-of-period contributions.
 * FV = P(1+i)^N + c * ((1+i)^k - 1)/i * (1+i)^(N-k), where i = rate/periodsPerYear,
 * N = years*periodsPerYear (may be fractional) and k = floor(N) whole contribution periods.
 */
export function compoundBalance(input: CompoundInput): Cents {
  const { principal, annualRate, years, periodsPerYear, contributionPerPeriod = 0 } = input;
  assertNonNegativeCents(principal, 'principal');
  assertNonNegative(annualRate, 'annualRate');
  assertNonNegative(years, 'years');
  assertPeriods(periodsPerYear);
  assertFiniteNumber(periodsPerYear, 'periodsPerYear');
  assertNonNegativeCents(contributionPerPeriod, 'contributionPerPeriod');

  const i = annualRate / periodsPerYear;
  const n = years * periodsPerYear;
  // tolerate float noise like 0.1*30 = 3.0000000000000004
  const k = Math.floor(n + 1e-9);
  const growth = Math.pow(1 + i, n);
  const contributions = contributionPerPeriod * annuityFactor(i, k) * Math.pow(1 + i, Math.max(0, n - k));
  return roundCents(principal * growth + contributions);
}

/** effective annual yield: (1 + apr/n)^n - 1. periodsPerYear = Infinity gives continuous compounding (e^apr - 1). */
export function apyFromApr(apr: number, periodsPerYear: number): number {
  assertFiniteNumber(apr, 'apr');
  assertPeriods(periodsPerYear);
  if (periodsPerYear === Infinity) return Math.expm1(apr);
  return Math.pow(1 + apr / periodsPerYear, periodsPerYear) - 1;
}

/** years to double: 72 / (rate*100). Rate <= 0 never doubles -> Infinity. */
export function ruleOf72(annualRate: number): number {
  assertFiniteNumber(annualRate, 'annualRate');
  if (annualRate <= 0) return Infinity;
  return 72 / (annualRate * 100);
}

/** exact years to double with given compounding: ln 2 / (n * ln(1 + r/n)). Rate <= 0 -> Infinity. */
export function yearsToDouble(annualRate: number, periodsPerYear: number): number {
  assertFiniteNumber(annualRate, 'annualRate');
  assertPeriods(periodsPerYear);
  if (annualRate <= 0) return Infinity;
  if (periodsPerYear === Infinity) return Math.LN2 / annualRate;
  return Math.LN2 / (periodsPerYear * Math.log1p(annualRate / periodsPerYear));
}

/**
 * one month of interest on a balance (used by the game tick). APR/12, rounded to cents.
 * Negative balances are allowed (the result is then negative too).
 */
export function monthlyInterest(balance: Cents, annualRate: number): Cents {
  assertCents(balance, 'balance');
  assertNonNegative(annualRate, 'annualRate');
  return roundCents((balance * annualRate) / 12);
}

/** a month of unrounded interest when `annualRate` covers only the first `cap` cents and the rest earns `overRate` */
function tieredInterest(balance: number, annualRate: number, cap: Cents | null, overRate: number): number {
  const inside = cap === null ? balance : Math.min(balance, cap);
  return (inside * annualRate + (balance - inside) * overRate) / 12;
}

/** like monthlyInterest, but `annualRate` stops at `cap` cents; anything above earns `overRate`. cap null = no limit */
export function tieredMonthlyInterest(balance: Cents, annualRate: number, cap: Cents | null, overRate: number): Cents {
  assertCents(balance, 'balance');
  assertNonNegative(annualRate, 'annualRate');
  assertNonNegative(overRate, 'overRate');
  if (cap !== null) assertNonNegativeCents(cap, 'cap');
  return roundCents(tieredInterest(balance, annualRate, cap, overRate));
}

/** balance after `months` of compounding with tieredMonthlyInterest's rates and no further deposits (rounded once, at the end) */
export function tieredBalance(balance: Cents, annualRate: number, cap: Cents | null, overRate: number, months: number): Cents {
  assertNonNegativeCents(balance, 'balance');
  assertNonNegative(annualRate, 'annualRate');
  assertNonNegative(overRate, 'overRate');
  if (cap !== null) assertNonNegativeCents(cap, 'cap');
  assertNonNegative(months, 'months');
  let b: number = balance;
  for (let m = 0; m < months; m++) b += tieredInterest(b, annualRate, cap, overRate);
  return roundCents(b);
}

/**
 * monthly series (month 0..years*12) for simple vs compound charts; compounding is monthly.
 *
 * - compound: principal and end-of-month contributions compound monthly
 *   (identical to compoundBalance with periodsPerYear = 12).
 * - simple: principal * (1 + r*t) and every contribution earns simple interest from the
 *   month after it is deposited, but interest never earns interest:
 *   simple(m) = P(1 + r*m/12) + c*m + c*(r/12)*m(m-1)/2.
 *   Choosing to give contributions simple interest (rather than none) keeps the chart a
 *   fair "interest-on-interest vs. no interest-on-interest" comparison and guarantees
 *   compound >= simple at every month.
 * - contributed: principal + contributions so far.
 * - year: fractional years (month / 12) so charts can plot it directly.
 * `years` may be fractional; the series covers round(years*12) months.
 */
export function growthSeries(
  principal: Cents,
  annualRate: number,
  years: number,
  monthlyContribution: Cents = 0,
): GrowthPoint[] {
  assertNonNegativeCents(principal, 'principal');
  assertNonNegative(annualRate, 'annualRate');
  assertNonNegative(years, 'years');
  assertNonNegativeCents(monthlyContribution, 'monthlyContribution');

  const months = Math.round(years * 12);
  const i = annualRate / 12;
  const points: GrowthPoint[] = [];
  for (let m = 0; m <= months; m++) {
    const growth = Math.pow(1 + i, m);
    const compoundContrib = monthlyContribution * annuityFactor(i, m);
    const simple =
      principal * (1 + i * m) + monthlyContribution * m + monthlyContribution * i * ((m * (m - 1)) / 2);
    points.push({
      month: m,
      year: m / 12,
      simple: roundCents(simple),
      compound: roundCents(principal * growth + compoundContrib),
      contributed: principal + monthlyContribution * m,
    });
  }
  return points;
}
