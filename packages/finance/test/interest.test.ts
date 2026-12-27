import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  apyFromApr,
  compoundBalance,
  growthSeries,
  monthlyInterest,
  ruleOf72,
  simpleInterest,
  tieredBalance,
  tieredMonthlyInterest,
  yearsToDouble,
} from '../src/index';

describe('simpleInterest', () => {
  it('matches textbook values', () => {
    expect(simpleInterest(100000, 0.05, 10)).toBe(50000);
    expect(simpleInterest(123456, 0.035, 2.5)).toBe(10802);
    expect(simpleInterest(100000, 0, 10)).toBe(0);
    expect(simpleInterest(0, 0.05, 10)).toBe(0);
  });
  it('rejects negative inputs', () => {
    expect(() => simpleInterest(-1, 0.05, 1)).toThrow(RangeError);
    expect(() => simpleInterest(100, -0.05, 1)).toThrow(RangeError);
    expect(() => simpleInterest(100, 0.05, -1)).toThrow(RangeError);
    expect(() => simpleInterest(100.5, 0.05, 1)).toThrow(RangeError);
  });
});

describe('compoundBalance', () => {
  it('matches textbook values', () => {
    // $1,000 at 5% compounded yearly for 10 years
    expect(compoundBalance({ principal: 100000, annualRate: 0.05, years: 10, periodsPerYear: 1 })).toBe(162889);
    // $1,000 at 5% compounded monthly for 10 years = $1,647.01
    expect(compoundBalance({ principal: 100000, annualRate: 0.05, years: 10, periodsPerYear: 12 })).toBe(164701);
    // $10,000 at 6% compounded quarterly for 5 years = $13,468.55
    expect(compoundBalance({ principal: 1000000, annualRate: 0.06, years: 5, periodsPerYear: 4 })).toBe(1346855);
  });
  it('handles contributions (future value of an ordinary annuity)', () => {
    // $100/month at 6% for 10 years from $0 = $16,387.93
    expect(
      compoundBalance({ principal: 0, annualRate: 0.06, years: 10, periodsPerYear: 12, contributionPerPeriod: 10000 }),
    ).toBe(1638793);
    // 0% rate: contributions just add up
    expect(
      compoundBalance({ principal: 5000, annualRate: 0, years: 2, periodsPerYear: 12, contributionPerPeriod: 1000 }),
    ).toBe(29000);
  });
  it('handles edge cases', () => {
    expect(compoundBalance({ principal: 100000, annualRate: 0.05, years: 0, periodsPerYear: 12 })).toBe(100000);
    expect(compoundBalance({ principal: 0, annualRate: 0.05, years: 10, periodsPerYear: 12 })).toBe(0);
    expect(compoundBalance({ principal: 100000, annualRate: 0, years: 10, periodsPerYear: 365 })).toBe(100000);
    // fractional period count: 6 months yearly compounding = (1.1)^0.5
    expect(compoundBalance({ principal: 100000, annualRate: 0.1, years: 0.5, periodsPerYear: 1 })).toBe(104881);
  });
  it('rejects bad inputs', () => {
    const base = { principal: 100, annualRate: 0.05, years: 1, periodsPerYear: 12 };
    expect(() => compoundBalance({ ...base, principal: -1 })).toThrow(RangeError);
    expect(() => compoundBalance({ ...base, annualRate: -0.01 })).toThrow(RangeError);
    expect(() => compoundBalance({ ...base, years: -1 })).toThrow(RangeError);
    expect(() => compoundBalance({ ...base, periodsPerYear: 0 })).toThrow(RangeError);
    expect(() => compoundBalance({ ...base, periodsPerYear: Infinity })).toThrow(RangeError);
    expect(() => compoundBalance({ ...base, contributionPerPeriod: -5 })).toThrow(RangeError);
  });

  const principal = fc.integer({ min: 0, max: 100_000_000 });
  const rate = fc.double({ min: 0, max: 0.3, noNaN: true });
  const periods = fc.constantFrom(1, 2, 4, 12, 52, 365);

  it('compound >= simple for t >= 1 year', () => {
    fc.assert(
      fc.property(principal, rate, fc.integer({ min: 1, max: 50 }), periods, (p, r, y, n) => {
        const compound = compoundBalance({ principal: p, annualRate: r, years: y, periodsPerYear: n });
        expect(compound).toBeGreaterThanOrEqual(p + simpleInterest(p, r, y));
      }),
    );
  });
  it('is monotonic in rate', () => {
    fc.assert(
      fc.property(principal, rate, rate, fc.integer({ min: 0, max: 40 }), periods, (p, r1, r2, y, n) => {
        const [lo, hi] = r1 <= r2 ? [r1, r2] : [r2, r1];
        expect(compoundBalance({ principal: p, annualRate: hi, years: y, periodsPerYear: n })).toBeGreaterThanOrEqual(
          compoundBalance({ principal: p, annualRate: lo, years: y, periodsPerYear: n }),
        );
      }),
    );
  });
  it('is monotonic in time', () => {
    fc.assert(
      fc.property(principal, rate, fc.integer({ min: 0, max: 40 }), fc.integer({ min: 0, max: 40 }), periods, (p, r, a, b, n) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        expect(compoundBalance({ principal: p, annualRate: r, years: hi, periodsPerYear: n })).toBeGreaterThanOrEqual(
          compoundBalance({ principal: p, annualRate: r, years: lo, periodsPerYear: n }),
        );
      }),
    );
  });
  it('more frequent compounding never earns less', () => {
    fc.assert(
      fc.property(principal, rate, fc.integer({ min: 1, max: 30 }), (p, r, y) => {
        const yearly = compoundBalance({ principal: p, annualRate: r, years: y, periodsPerYear: 1 });
        const monthly = compoundBalance({ principal: p, annualRate: r, years: y, periodsPerYear: 12 });
        expect(monthly).toBeGreaterThanOrEqual(yearly);
      }),
    );
  });
});

describe('apyFromApr', () => {
  it('matches known values', () => {
    expect(apyFromApr(0.05, 1)).toBeCloseTo(0.05, 12);
    expect(apyFromApr(0.05, 12)).toBeCloseTo(0.0511619, 6);
    expect(apyFromApr(0.05, 365)).toBeCloseTo(0.0512675, 6);
    expect(apyFromApr(0.05, Infinity)).toBeCloseTo(Math.exp(0.05) - 1, 12);
    expect(apyFromApr(0, 12)).toBe(0);
  });
  it('rejects bad periods', () => {
    expect(() => apyFromApr(0.05, 0)).toThrow(RangeError);
    expect(() => apyFromApr(NaN, 12)).toThrow(RangeError);
  });
});

describe('ruleOf72 / yearsToDouble', () => {
  it('ruleOf72 = 72 / percent', () => {
    expect(ruleOf72(0.08)).toBeCloseTo(9, 12);
    expect(ruleOf72(0.06)).toBeCloseTo(12, 12);
    expect(ruleOf72(0)).toBe(Infinity);
    expect(ruleOf72(-0.01)).toBe(Infinity);
  });
  it('yearsToDouble is exact', () => {
    expect(yearsToDouble(0.08, 1)).toBeCloseTo(9.006468, 5);
    expect(yearsToDouble(0.06, 12)).toBeCloseTo(11.581310, 5);
    expect(yearsToDouble(0.07, Infinity)).toBeCloseTo(Math.LN2 / 0.07, 12);
    expect(yearsToDouble(0, 12)).toBe(Infinity);
    expect(() => yearsToDouble(0.05, -1)).toThrow(RangeError);
  });
  it('rule of 72 stays close to the exact answer for normal rates', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.02, max: 0.15, noNaN: true }), (r) => {
        expect(Math.abs(ruleOf72(r) - yearsToDouble(r, 1)) / yearsToDouble(r, 1)).toBeLessThan(0.05);
      }),
    );
  });
  it('the balance really doubles after yearsToDouble', () => {
    const y = yearsToDouble(0.06, 12);
    expect(compoundBalance({ principal: 100000, annualRate: 0.06, years: Math.ceil(y), periodsPerYear: 12 })).toBeGreaterThanOrEqual(200000);
    expect(compoundBalance({ principal: 100000, annualRate: 0.06, years: Math.floor(y), periodsPerYear: 12 })).toBeLessThan(200000);
  });
});

describe('monthlyInterest', () => {
  it('is APR/12 rounded to cents', () => {
    expect(monthlyInterest(100000, 0.12)).toBe(1000);
    expect(monthlyInterest(100000, 0.05)).toBe(417);
    expect(monthlyInterest(0, 0.2)).toBe(0);
    expect(monthlyInterest(100000, 0)).toBe(0);
    expect(monthlyInterest(-100000, 0.12)).toBe(-1000);
  });
  it('rejects bad input', () => {
    expect(() => monthlyInterest(100, -0.1)).toThrow(RangeError);
    expect(() => monthlyInterest(1.5, 0.1)).toThrow(RangeError);
  });
});

describe('growthSeries', () => {
  it('has one point per month 0..years*12', () => {
    const s = growthSeries(100000, 0.05, 10);
    expect(s).toHaveLength(121);
    expect(s[0]).toEqual({ month: 0, year: 0, simple: 100000, compound: 100000, contributed: 100000 });
    expect(s[12]!.year).toBe(1);
    expect(s[6]!.year).toBe(0.5);
  });
  it('endpoints equal the closed-form results', () => {
    const s = growthSeries(100000, 0.05, 10);
    const last = s.at(-1)!;
    expect(last.compound).toBe(compoundBalance({ principal: 100000, annualRate: 0.05, years: 10, periodsPerYear: 12 }));
    expect(last.simple).toBe(100000 + simpleInterest(100000, 0.05, 10));
    expect(last.contributed).toBe(100000);
  });
  it('tracks contributions', () => {
    const s = growthSeries(0, 0.06, 10, 10000);
    const last = s.at(-1)!;
    expect(last.compound).toBe(1638793);
    expect(last.contributed).toBe(1200000);
    // simple: 120 deposits, each earns simple interest for the months after it: 100*0.005*(120*119/2)
    expect(last.simple).toBe(1200000 + 357000);
  });
  it('0% rate: everything equals contributed', () => {
    for (const p of growthSeries(5000, 0, 2, 100)) {
      expect(p.simple).toBe(p.contributed);
      expect(p.compound).toBe(p.contributed);
    }
  });
  it('0 years gives just the start point', () => {
    expect(growthSeries(100, 0.05, 0)).toHaveLength(1);
  });
  it('rejects negative inputs', () => {
    expect(() => growthSeries(-1, 0.05, 1)).toThrow(RangeError);
    expect(() => growthSeries(100, -0.05, 1)).toThrow(RangeError);
    expect(() => growthSeries(100, 0.05, -1)).toThrow(RangeError);
    expect(() => growthSeries(100, 0.05, 1, -10)).toThrow(RangeError);
  });
  it('compound >= simple >= contributed, all non-decreasing over time', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.double({ min: 0, max: 0.25, noNaN: true }),
        fc.integer({ min: 0, max: 30 }),
        fc.integer({ min: 0, max: 100_000 }),
        (p, r, y, c) => {
          const s = growthSeries(p, r, y, c);
          s.forEach((pt, i) => {
            expect(pt.compound).toBeGreaterThanOrEqual(pt.simple);
            expect(pt.simple).toBeGreaterThanOrEqual(pt.contributed);
            if (i > 0) {
              const prev = s[i - 1]!;
              expect(pt.compound).toBeGreaterThanOrEqual(prev.compound);
              expect(pt.simple).toBeGreaterThanOrEqual(prev.simple);
            }
          });
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe('tiered interest', () => {
  it('pays the high rate up to the cap and the low rate above it', () => {
    expect(tieredMonthlyInterest(2000, 0.24, 50000, 0.05)).toBe(40);
    expect(tieredMonthlyInterest(50000, 0.24, 50000, 0.05)).toBe(1000);
    // $500 at 2% + $700 at 5%/12
    expect(tieredMonthlyInterest(120000, 0.24, 50000, 0.05)).toBe(1292);
    expect(tieredMonthlyInterest(0, 0.24, 50000, 0.05)).toBe(0);
  });
  it('without a cap it is plain monthly interest', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000_000 }), fc.double({ min: 0, max: 1, noNaN: true }), (b, r) => {
        expect(tieredMonthlyInterest(b, r, null, 0)).toBe(monthlyInterest(b, r));
      }),
    );
  });
  it('compounds over months', () => {
    expect(tieredBalance(2000, 0.24, 50000, 0.05, 1)).toBe(2040);
    expect(tieredBalance(100000, 0.05, null, 0.05, 120)).toBe(164701);
    expect(tieredBalance(2000, 0.24, 50000, 0.05, 0)).toBe(2000);
    // crossing the cap slows growth down
    expect(tieredBalance(50000, 0.24, 50000, 0.05, 12)).toBeLessThan(tieredBalance(50000, 0.24, null, 0.05, 12));
  });
  it('rejects invalid inputs', () => {
    expect(() => tieredMonthlyInterest(1.5, 0.1, null, 0)).toThrow(RangeError);
    expect(() => tieredMonthlyInterest(100, -0.1, null, 0)).toThrow(RangeError);
    expect(() => tieredMonthlyInterest(100, 0.1, -1, 0)).toThrow(RangeError);
    expect(() => tieredBalance(100, 0.1, null, 0, -1)).toThrow(RangeError);
    expect(() => tieredBalance(100, 0.1, -1, 0, 1)).toThrow(RangeError);
  });
});
