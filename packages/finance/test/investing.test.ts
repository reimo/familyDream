import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { FUNDS, fundPriceHistory, getFund, monthlyReturn, outcomeRange, seededRandom, type Fund } from '../src/index';

const ids: Fund['id'][] = ['bond', 'index', 'rocket'];

describe('FUNDS / getFund', () => {
  it('has exactly bond, index and rocket with the agreed parameters', () => {
    expect(FUNDS.map((f) => f.id)).toEqual(ids);
    expect(getFund('bond')).toMatchObject({ name: 'Steady Savings Bond', risk: 'low', expectedAnnualReturn: 0.03, volatility: 0.03 });
    expect(getFund('index')).toMatchObject({ name: 'Index Garden', risk: 'medium', expectedAnnualReturn: 0.07, volatility: 0.15 });
    expect(getFund('rocket')).toMatchObject({ name: 'Rocket Stocks', risk: 'high', expectedAnnualReturn: 0.1, volatility: 0.35 });
    for (const f of FUNDS) {
      expect(f.emoji.length).toBeGreaterThan(0);
      expect(f.description).toMatch(/\.$/);
    }
  });
  it('throws for unknown ids', () => {
    expect(() => getFund('crypto')).toThrow(RangeError);
    expect(() => monthlyReturn('crypto' as never, 's', 1)).toThrow(RangeError);
  });
});

describe('seededRandom', () => {
  it('is deterministic and in [0,1)', () => {
    const a = seededRandom('hello');
    const b = seededRandom('hello');
    for (let i = 0; i < 1000; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
  it('different seeds differ; numeric and fractional seeds work', () => {
    expect(seededRandom('a')()).not.toBe(seededRandom('b')());
    expect(seededRandom(42)()).toBe(seededRandom(42)());
    expect(seededRandom(1.5)()).toBe(seededRandom('1.5')());
  });
  it('is roughly uniform', () => {
    const r = seededRandom('uniform');
    let sum = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) sum += r();
    expect(sum / n).toBeCloseTo(0.5, 1);
  });
});

describe('monthlyReturn', () => {
  it('is deterministic per (fund, seed, month) and independent of other months', () => {
    expect(monthlyReturn('index', 'fam-1', 7)).toBe(monthlyReturn('index', 'fam-1', 7));
    expect(monthlyReturn('index', 'fam-1', 7)).not.toBe(monthlyReturn('index', 'fam-1', 8));
    expect(monthlyReturn('index', 'fam-1', 7)).not.toBe(monthlyReturn('rocket', 'fam-1', 7));
    // computing month 7 alone equals its value inside a full history
    const h = fundPriceHistory('index', 'fam-1', 7);
    expect(h[7]! / h[6]!).toBeCloseTo(1 + monthlyReturn('index', 'fam-1', 7), 2);
  });
  it('rejects non-integer months', () => {
    expect(() => monthlyReturn('bond', 's', 1.5)).toThrow(RangeError);
  });
  it('averages roughly expected/12 with roughly volatility/sqrt(12) spread', () => {
    for (const f of FUNDS) {
      const n = 4000;
      const xs = Array.from({ length: n }, (_, m) => monthlyReturn(f.id, 'stats', m));
      const mean = xs.reduce((a, b) => a + b, 0) / n;
      const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
      expect(mean).toBeCloseTo(f.expectedAnnualReturn / 12, 2);
      expect(sd / (f.volatility / Math.sqrt(12))).toBeGreaterThan(0.85);
      expect(sd / (f.volatility / Math.sqrt(12))).toBeLessThan(1.15);
      expect(Math.min(...xs)).toBeGreaterThan(-1);
    }
  });
  it('property: same seed -> same value', () => {
    fc.assert(
      fc.property(fc.constantFrom(...ids), fc.string(), fc.integer({ min: 0, max: 10000 }), (id, seed, m) => {
        expect(monthlyReturn(id, seed, m)).toBe(monthlyReturn(id, seed, m));
      }),
    );
  });
});

describe('fundPriceHistory', () => {
  it('starts at the start price and has months+1 points', () => {
    const h = fundPriceHistory('bond', 'x', 24);
    expect(h).toHaveLength(25);
    expect(h[0]).toBe(1000);
    expect(fundPriceHistory('rocket', 'x', 0, 5000)).toEqual([5000]);
    expect(fundPriceHistory('rocket', 'x', 3, 0)).toEqual([0, 0, 0, 0]);
  });
  it('same seed -> same path, different seed -> different path', () => {
    expect(fundPriceHistory('rocket', 'seed-a', 60)).toEqual(fundPriceHistory('rocket', 'seed-a', 60));
    expect(fundPriceHistory('rocket', 'seed-a', 60)).not.toEqual(fundPriceHistory('rocket', 'seed-b', 60));
  });
  it('a longer history extends a shorter one', () => {
    const short = fundPriceHistory('index', 'ext', 12);
    expect(fundPriceHistory('index', 'ext', 36).slice(0, 13)).toEqual(short);
  });
  it('prices are positive integers', () => {
    fc.assert(
      fc.property(fc.constantFrom(...ids), fc.string(), (id, seed) => {
        for (const p of fundPriceHistory(id, seed, 120)) {
          expect(Number.isInteger(p)).toBe(true);
          expect(p).toBeGreaterThanOrEqual(1);
        }
      }),
      { numRuns: 30 },
    );
  });
  it('rejects bad input', () => {
    expect(() => fundPriceHistory('bond', 'x', -1)).toThrow(RangeError);
    expect(() => fundPriceHistory('bond', 'x', 12, -5)).toThrow(RangeError);
  });
});

describe('outcomeRange', () => {
  it('returns ordered percentiles for months 0..n', () => {
    const r = outcomeRange('index', 100000, 60, 200, 'fan');
    expect(r).toHaveLength(61);
    expect(r[0]).toEqual({ month: 0, p10: 100000, p50: 100000, p90: 100000 });
    for (const p of r) {
      expect(p.p10).toBeLessThanOrEqual(p.p50);
      expect(p.p50).toBeLessThanOrEqual(p.p90);
    }
  });
  it('is deterministic and uses defaults', () => {
    expect(outcomeRange('bond', 50000, 12)).toEqual(outcomeRange('bond', 50000, 12));
    expect(outcomeRange('bond', 50000, 12, 50, 'a')).not.toEqual(outcomeRange('bond', 50000, 12, 50, 'b'));
  });
  it('the median grows roughly at the expected rate over 10 years for the bond fund', () => {
    const last = outcomeRange('bond', 100000, 120, 400, 'growth').at(-1)!;
    expect(last.p50).toBeGreaterThan(125000);
    expect(last.p50).toBeLessThan(145000);
  });
  it('higher-risk fund -> wider p10-p90 spread', () => {
    for (const seed of ['s1', 's2', 's3']) {
      const spread = (id: Fund['id']) => {
        const p = outcomeRange(id, 100000, 60, 200, seed).at(-1)!;
        return p.p90 - p.p10;
      };
      const [b, i, r] = ids.map(spread) as [number, number, number];
      expect(i).toBeGreaterThan(b);
      expect(r).toBeGreaterThan(i);
    }
  });
  it('single trial and zero start value', () => {
    const one = outcomeRange('rocket', 100000, 6, 1, 'x');
    expect(one.every((p) => p.p10 === p.p50 && p.p50 === p.p90)).toBe(true);
    expect(outcomeRange('rocket', 0, 6, 10).every((p) => p.p90 === 0)).toBe(true);
  });
  it('rejects bad input', () => {
    expect(() => outcomeRange('bond', -1, 12)).toThrow(RangeError);
    expect(() => outcomeRange('bond', 100, -1)).toThrow(RangeError);
    expect(() => outcomeRange('bond', 100, 12, 0)).toThrow(RangeError);
    expect(() => outcomeRange('nope' as never, 100, 12)).toThrow(RangeError);
  });
});
