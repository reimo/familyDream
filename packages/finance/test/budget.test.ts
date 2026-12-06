import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { budgetVsActual, fiftyThirtyTwenty, netWorth, summarizeCashFlow } from '../src/index';

describe('budgetVsActual', () => {
  it('classifies under / near / over', () => {
    const rows = budgetVsActual(
      [
        { category: 'Food', amount: 10000 },
        { category: 'Fun', amount: 5000 },
        { category: 'Toys', amount: 2000 },
        { category: 'Books', amount: 1000 },
      ],
      [
        { category: 'Food', amount: 9000 },
        { category: 'Fun', amount: 6000 },
        { category: 'Toys', amount: 500 },
        { category: 'Books', amount: 1000 },
        { category: 'Snacks', amount: 300 },
      ],
    );
    expect(rows).toEqual([
      { category: 'Food', planned: 10000, actual: 9000, remaining: 1000, status: 'near' },
      { category: 'Fun', planned: 5000, actual: 6000, remaining: -1000, status: 'over' },
      { category: 'Toys', planned: 2000, actual: 500, remaining: 1500, status: 'under' },
      { category: 'Books', planned: 1000, actual: 1000, remaining: 0, status: 'near' },
      { category: 'Snacks', planned: 0, actual: 300, remaining: -300, status: 'over' },
    ]);
  });
  it('sums duplicate categories and handles unspent plans', () => {
    const rows = budgetVsActual(
      [{ category: 'Food', amount: 1000 }, { category: 'Food', amount: 1000 }, { category: 'Gifts', amount: 0 }],
      [{ category: 'Food', amount: 1799 }],
    );
    expect(rows[0]).toMatchObject({ planned: 2000, actual: 1799, status: 'under' });
    expect(rows[1]).toMatchObject({ category: 'Gifts', planned: 0, actual: 0, status: 'under' });
  });
  it('rejects fractional cents', () => {
    expect(() => budgetVsActual([{ category: 'x', amount: 1.5 }], [])).toThrow(RangeError);
  });
  it('totals reconcile', () => {
    const items = fc.array(fc.record({ category: fc.constantFrom('a', 'b', 'c', 'd'), amount: fc.integer({ min: 0, max: 100000 }) }));
    fc.assert(
      fc.property(items, items, (plan, actual) => {
        const rows = budgetVsActual(plan, actual);
        const sum = (xs: { amount: number }[]) => xs.reduce((a, x) => a + x.amount, 0);
        expect(rows.reduce((a, r) => a + r.planned, 0)).toBe(sum(plan));
        expect(rows.reduce((a, r) => a + r.actual, 0)).toBe(sum(actual));
        expect(rows.reduce((a, r) => a + r.remaining, 0)).toBe(sum(plan) - sum(actual));
      }),
    );
  });
});

describe('fiftyThirtyTwenty', () => {
  it('splits income 50/30/20', () => {
    expect(fiftyThirtyTwenty(100000)).toEqual({ needs: 50000, wants: 30000, savings: 20000 });
    expect(fiftyThirtyTwenty(0)).toEqual({ needs: 0, wants: 0, savings: 0 });
    expect(fiftyThirtyTwenty(1)).toEqual({ needs: 1, wants: 0, savings: 0 });
  });
  it('always sums exactly to the income', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e10 }), (income) => {
        const r = fiftyThirtyTwenty(income);
        expect(r.needs + r.wants + r.savings).toBe(income);
      }),
    );
  });
  it('rejects negative income', () => {
    expect(() => fiftyThirtyTwenty(-100)).toThrow(RangeError);
  });
});

describe('summarizeCashFlow', () => {
  it('splits income and spending and ranks categories', () => {
    expect(
      summarizeCashFlow([
        { amount: 5000, category: 'Allowance' },
        { amount: -1200, category: 'Snacks' },
        { amount: -3000, category: 'Games' },
        { amount: -800, category: 'Snacks' },
        { amount: 0, category: 'Nothing' },
        { amount: -2000, category: 'Books' },
      ]),
    ).toEqual({
      income: 5000,
      spending: 7000,
      net: -2000,
      byCategory: [
        { category: 'Games', amount: 3000 },
        { category: 'Books', amount: 2000 },
        { category: 'Snacks', amount: 2000 },
      ],
    });
  });
  it('handles empty input', () => {
    expect(summarizeCashFlow([])).toEqual({ income: 0, spending: 0, net: 0, byCategory: [] });
  });
  it('totals reconcile', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ amount: fc.integer({ min: -100000, max: 100000 }), category: fc.string({ maxLength: 3 }) })), (items) => {
        const r = summarizeCashFlow(items);
        expect(r.net).toBe(items.reduce((a, i) => a + i.amount, 0));
        expect(r.byCategory.reduce((a, c) => a + c.amount, 0)).toBe(r.spending);
        for (let k = 1; k < r.byCategory.length; k++) {
          expect(r.byCategory[k]!.amount).toBeLessThanOrEqual(r.byCategory[k - 1]!.amount);
        }
      }),
    );
  });
  it('rejects fractional cents', () => {
    expect(() => summarizeCashFlow([{ amount: 0.5, category: 'x' }])).toThrow(RangeError);
  });
});

describe('netWorth', () => {
  it('subtracts liabilities from assets', () => {
    expect(
      netWorth([
        { balance: 50000, isLiability: false },
        { balance: 20000, isLiability: false },
        { balance: 30000, isLiability: true },
      ]),
    ).toEqual({ assets: 70000, liabilities: 30000, netWorth: 40000 });
    expect(netWorth([])).toEqual({ assets: 0, liabilities: 0, netWorth: 0 });
    expect(netWorth([{ balance: 100, isLiability: true }]).netWorth).toBe(-100);
  });
  it('rejects fractional cents', () => {
    expect(() => netWorth([{ balance: 1.1, isLiability: false }])).toThrow(RangeError);
  });
});
