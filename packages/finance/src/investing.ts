import type { Cents, FanPoint, Fund } from './types';
import { roundCents } from './money';
import { assertNonNegativeCents, assertNonNegativeInteger, assertPositiveInteger } from './validate';

export const FUNDS: readonly Fund[] = [
  {
    id: 'bond',
    name: 'Steady Savings Bond',
    emoji: '🐢',
    risk: 'low',
    expectedAnnualReturn: 0.03,
    volatility: 0.03,
    description: 'Slow and steady like a turtle: it grows a little bit almost every month and rarely goes down.',
  },
  {
    id: 'index',
    name: 'Index Garden',
    emoji: '🌳',
    risk: 'medium',
    expectedAnnualReturn: 0.07,
    volatility: 0.15,
    description: 'A garden of hundreds of companies at once, so it has bumpy seasons but usually grows over the years.',
  },
  {
    id: 'rocket',
    name: 'Rocket Stocks',
    emoji: '🚀',
    risk: 'high',
    expectedAnnualReturn: 0.1,
    volatility: 0.35,
    description: 'A few exciting companies that can zoom up fast or fall back down just as quickly.',
  },
] as const;

export function getFund(id: string): Fund {
  const fund = FUNDS.find((f) => f.id === id);
  if (!fund) throw new RangeError(`unknown fund id "${id}"`);
  return fund;
}

/** cyrb53-style string hash folded to 32 bits */
function hashString(str: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 ^ h2) >>> 0;
}

/**
 * deterministic PRNG (mulberry32) from a string or number seed; returns () => [0,1).
 * Integer number seeds are used directly (mod 2^32); strings and non-integer numbers are hashed.
 */
export function seededRandom(seed: string | number): () => number {
  let state = typeof seed === 'number' && Number.isSafeInteger(seed) ? seed >>> 0 : hashString(String(seed));
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** standard normal draw via Box-Muller */
function standardNormal(rand: () => number): number {
  const u1 = 1 - rand(); // (0, 1]
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * deterministic monthly return for a fund in a given game month (same inputs -> same output).
 * The RNG is seeded per (seed, fundId, month), so any month can be computed on its own.
 * Lognormal: 1 + r = exp(m + s*z) with s = volatility/sqrt(12) and m chosen so that
 * E[1 + r] = 1 + expectedAnnualReturn/12. Always > -1.
 */
export function monthlyReturn(fundId: Fund['id'], seed: string, month: number): number {
  const fund = getFund(fundId);
  if (!Number.isSafeInteger(month)) throw new RangeError(`month must be a whole number (got ${month})`);
  const rand = seededRandom(`${seed}|${fund.id}|${month}`);
  const s = fund.volatility / Math.sqrt(12);
  const m = Math.log1p(fund.expectedAnnualReturn / 12) - (s * s) / 2;
  return Math.expm1(m + s * standardNormal(rand));
}

function growthPath(fundId: Fund['id'], seed: string, months: number): number[] {
  const path = [1];
  let factor = 1;
  for (let m = 1; m <= months; m++) {
    factor *= 1 + monthlyReturn(fundId, seed, m);
    path.push(factor);
  }
  return path;
}

/**
 * fund unit price (cents) at each month 0..months, starting at startPrice (default 1000 = $10.00).
 * price[m] = startPrice * Π_{k=1..m} (1 + monthlyReturn(k)), rounded to cents (never below 1 cent
 * when startPrice > 0). Rounding is applied to the output only, so no error accumulates.
 */
export function fundPriceHistory(fundId: Fund['id'], seed: string, months: number, startPrice: Cents = 1000): Cents[] {
  getFund(fundId);
  assertNonNegativeInteger(months, 'months');
  assertNonNegativeCents(startPrice, 'startPrice');
  return growthPath(fundId, seed, months).map((f) =>
    startPrice === 0 ? 0 : Math.max(1, roundCents(startPrice * f)),
  );
}

/** linear-interpolated percentile of a sorted array */
function percentile(sorted: number[], p: number): number {
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo]!;
  const b = sorted[hi]!;
  return a + (b - a) * (pos - lo);
}

/**
 * Monte-Carlo fan chart of an investment's value: `trials` (default 500) independent paths,
 * trial t uses seed `${seed}#${t}` (default seed 'outcome'). Returns the 10th/50th/90th
 * percentile value at each month 0..months.
 */
export function outcomeRange(
  fundId: Fund['id'],
  startValue: Cents,
  months: number,
  trials = 500,
  seed = 'outcome',
): FanPoint[] {
  getFund(fundId);
  assertNonNegativeCents(startValue, 'startValue');
  assertNonNegativeInteger(months, 'months');
  assertPositiveInteger(trials, 'trials');

  const paths: number[][] = [];
  for (let t = 0; t < trials; t++) paths.push(growthPath(fundId, `${seed}#${t}`, months));

  const points: FanPoint[] = [];
  for (let m = 0; m <= months; m++) {
    const values = paths.map((p) => startValue * p[m]!).sort((a, b) => a - b);
    points.push({
      month: m,
      p10: roundCents(percentile(values, 0.1)),
      p50: roundCents(percentile(values, 0.5)),
      p90: roundCents(percentile(values, 0.9)),
    });
  }
  return points;
}
