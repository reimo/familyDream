import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  amortizationSchedule,
  debtPayoffPlan,
  fixedPaymentPayoff,
  loanPayment,
  minimumPaymentPayoff,
  type DebtInput,
} from '../src/index';

describe('loanPayment', () => {
  it('matches textbook values', () => {
    // 30-yr $300,000 mortgage at 6%
    expect(loanPayment(30000000, 0.06, 360)).toBe(179865);
    // 5-yr $20,000 car loan at 4.5% = $372.86
    expect(loanPayment(2000000, 0.045, 60)).toBe(37286);
  });
  it('handles edge cases', () => {
    expect(loanPayment(120000, 0, 12)).toBe(10000);
    expect(loanPayment(100000, 0, 3)).toBe(33333);
    expect(loanPayment(0, 0.1, 12)).toBe(0);
    expect(loanPayment(100000, 0.12, 1)).toBe(101000);
  });
  it('rejects bad input', () => {
    expect(() => loanPayment(-1, 0.05, 12)).toThrow(RangeError);
    expect(() => loanPayment(100, -0.05, 12)).toThrow(RangeError);
    expect(() => loanPayment(100, 0.05, 0)).toThrow(RangeError);
    expect(() => loanPayment(100, 0.05, 1.5)).toThrow(RangeError);
  });
});

describe('amortizationSchedule', () => {
  it('30-yr mortgage schedule ends at exactly 0', () => {
    const s = amortizationSchedule(30000000, 0.06, 360);
    expect(s).toHaveLength(360);
    expect(s[0]).toEqual({ month: 1, payment: 179865, interest: 150000, principal: 29865, balance: 29970135 });
    expect(s.at(-1)!.balance).toBe(0);
    expect(s.reduce((a, r) => a + r.principal, 0)).toBe(30000000);
  });
  it('0% rate splits principal evenly with the last payment adjusted', () => {
    const s = amortizationSchedule(100000, 0, 3);
    expect(s.map((r) => r.payment)).toEqual([33333, 33333, 33334]);
    expect(s.every((r) => r.interest === 0)).toBe(true);
  });
  it('1-month term pays everything at once', () => {
    expect(amortizationSchedule(100000, 0.12, 1)).toEqual([
      { month: 1, payment: 101000, interest: 1000, principal: 100000, balance: 0 },
    ]);
  });
  it('0 principal gives an empty schedule', () => {
    expect(amortizationSchedule(0, 0.05, 12)).toEqual([]);
  });
  it('properties: principal sums to the loan, ends at 0, rows are consistent', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000_000 }),
        fc.double({ min: 0, max: 0.3, noNaN: true }),
        fc.integer({ min: 1, max: 480 }),
        (p, r, n) => {
          const s = amortizationSchedule(p, r, n);
          expect(s.length).toBeLessThanOrEqual(n);
          expect(s.at(-1)!.balance).toBe(0);
          expect(s.reduce((a, row) => a + row.principal, 0)).toBe(p);
          let bal = p;
          for (const row of s) {
            expect(row.payment).toBe(row.interest + row.principal);
            bal -= row.principal;
            expect(row.balance).toBe(bal);
            expect(row.balance).toBeGreaterThanOrEqual(0);
          }
        },
      ),
      { numRuns: 60 },
    );
  });
});

describe('fixedPaymentPayoff', () => {
  it('pays off $1,000 at 20% with $100/month in 12 months', () => {
    const r = fixedPaymentPayoff(100000, 0.2, 10000);
    expect(r.neverPaysOff).toBe(false);
    expect(r.months).toBe(12);
    expect(r.schedule).toHaveLength(12);
    expect(r.schedule.at(-1)!.balance).toBe(0);
    expect(r.totalPaid).toBe(100000 + r.totalInterest);
    expect(r.totalInterest).toBe(10306);
  });
  it('0% rate and 0 balance', () => {
    expect(fixedPaymentPayoff(100000, 0, 30000).months).toBe(4);
    const zero = fixedPaymentPayoff(0, 0.2, 100);
    expect(zero).toEqual({ months: 0, totalInterest: 0, totalPaid: 0, schedule: [], neverPaysOff: false });
  });
  it('never pays off when the payment cannot cover interest', () => {
    const r = fixedPaymentPayoff(100000, 0.24, 1000); // interest is $20/month
    expect(r.neverPaysOff).toBe(true);
    expect(r.schedule).toEqual([]);
    expect(fixedPaymentPayoff(100000, 0.1, 0).neverPaysOff).toBe(true);
  });
  it('never pays off when maxMonths is hit', () => {
    const r = fixedPaymentPayoff(100000, 0, 100, 12);
    expect(r.neverPaysOff).toBe(true);
    expect(r.months).toBe(12);
    expect(r.totalPaid).toBe(1200);
  });
  it('rejects bad input', () => {
    expect(() => fixedPaymentPayoff(-1, 0.1, 100)).toThrow(RangeError);
    expect(() => fixedPaymentPayoff(100, 0.1, -100)).toThrow(RangeError);
    expect(() => fixedPaymentPayoff(100, 0.1, 100, 0)).toThrow(RangeError);
  });
});

describe('minimumPaymentPayoff — the minimum payment trap', () => {
  it('$1,000 at 20% APR, 2% min, $25 floor takes years and far more interest than $100/month', () => {
    const trap = minimumPaymentPayoff(100000, 0.2, 0.02, 2500);
    const fixed = fixedPaymentPayoff(100000, 0.2, 10000);
    expect(trap.neverPaysOff).toBe(false);
    expect(trap.months).toBeGreaterThanOrEqual(60); // 5+ years
    expect(trap.months).toBeGreaterThan(fixed.months * 5);
    expect(trap.totalInterest).toBeGreaterThan(fixed.totalInterest * 5);
    expect(trap.schedule.at(-1)!.balance).toBe(0);
    expect(trap.schedule[0]!.payment).toBe(2500);
  });
  it('a big balance pays the percentage, not the floor', () => {
    const r = minimumPaymentPayoff(500000, 0.18, 0.03, 2500);
    expect(r.schedule[0]!.payment).toBe(15000);
    expect(r.neverPaysOff).toBe(false);
  });
  it('last payment is capped at balance + interest', () => {
    const r = minimumPaymentPayoff(1000, 0.12, 0.02, 2500);
    expect(r.months).toBe(1);
    expect(r.totalPaid).toBe(1010);
  });
  it('never pays off when the minimum is below the interest', () => {
    const r = minimumPaymentPayoff(1000000, 0.3, 0.01, 0); // 1% < 2.5% monthly interest
    expect(r.neverPaysOff).toBe(true);
  });
  it('flags maxMonths', () => {
    const r = minimumPaymentPayoff(100000, 0.2, 0.02, 2500, 24);
    expect(r.neverPaysOff).toBe(true);
    expect(r.months).toBe(24);
    expect(r.schedule).toHaveLength(24);
  });
  it('rejects bad input', () => {
    expect(() => minimumPaymentPayoff(100, 0.2, -0.02, 2500)).toThrow(RangeError);
    expect(() => minimumPaymentPayoff(100, 0.2, 0.02, -1)).toThrow(RangeError);
  });
  it('min-payment payoff is never faster or cheaper than a larger fixed payment', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 100, max: 2_000_000 }),
        fc.double({ min: 0, max: 0.3, noNaN: true }),
        fc.double({ min: 0.01, max: 0.05, noNaN: true }),
        fc.integer({ min: 0, max: 5000 }),
        (bal, r, pct, floor) => {
          const trap = minimumPaymentPayoff(bal, r, pct, floor);
          // a fixed payment at least as large as the first minimum payment
          const firstMin = Math.max(floor, Math.round(bal * pct));
          const fixed = fixedPaymentPayoff(bal, r, firstMin + 1);
          if (fixed.neverPaysOff) return;
          expect(trap.neverPaysOff || trap.months >= fixed.months).toBe(true);
          if (!trap.neverPaysOff) expect(trap.totalInterest).toBeGreaterThanOrEqual(fixed.totalInterest);
        },
      ),
      { numRuns: 80 },
    );
  });
});

describe('debtPayoffPlan', () => {
  const debts: DebtInput[] = [
    { id: 'card', name: 'Big Card', balance: 500000, annualRate: 0.22, minPayment: 15000 },
    { id: 'store', name: 'Store Card', balance: 100000, annualRate: 0.1, minPayment: 5000 },
    { id: 'car', name: 'Car Loan', balance: 300000, annualRate: 0.05, minPayment: 10000 },
  ];

  it('avalanche pays the highest APR first', () => {
    const r = debtPayoffPlan(debts, 20000, 'avalanche');
    expect(r.strategy).toBe('avalanche');
    expect(r.neverPaysOff).toBe(false);
    expect(r.payoffOrder[0]!.id).toBe('card');
    expect(r.timeline[0]).toBe(900000);
    expect(r.timeline.at(-1)).toBe(0);
    expect(r.timeline).toHaveLength(r.months + 1);
  });
  it('snowball pays the smallest balance first', () => {
    const r = debtPayoffPlan(debts, 20000, 'snowball');
    expect(r.payoffOrder.map((p) => p.id)).toEqual(['store', 'car', 'card']);
    expect(r.payoffOrder.map((p) => p.paidOffMonth)).toEqual([...r.payoffOrder.map((p) => p.paidOffMonth)].sort((a, b) => a - b));
  });
  it('avalanche never pays more interest than snowball', () => {
    const a = debtPayoffPlan(debts, 20000, 'avalanche');
    const s = debtPayoffPlan(debts, 20000, 'snowball');
    expect(a.totalInterest).toBeLessThanOrEqual(s.totalInterest);
  });
  it('freed-up minimums roll over (faster than paying minimums separately)', () => {
    const plan = debtPayoffPlan(debts, 0, 'avalanche');
    const separate = Math.max(...debts.map((d) => fixedPaymentPayoff(d.balance, d.annualRate, d.minPayment).months));
    expect(plan.months).toBeLessThan(separate);
  });
  it('handles empty and already-paid debts', () => {
    expect(debtPayoffPlan([], 1000, 'snowball')).toEqual({
      strategy: 'snowball',
      months: 0,
      totalInterest: 0,
      payoffOrder: [],
      timeline: [0],
      neverPaysOff: false,
    });
    const r = debtPayoffPlan([{ id: 'x', name: 'X', balance: 0, annualRate: 0.1, minPayment: 100 }], 0, 'avalanche');
    expect(r.payoffOrder).toEqual([{ id: 'x', name: 'X', paidOffMonth: 0 }]);
  });
  it('never pays off when the budget does not cover interest', () => {
    const r = debtPayoffPlan([{ id: 'x', name: 'X', balance: 1000000, annualRate: 0.24, minPayment: 1000 }], 0, 'avalanche');
    expect(r.neverPaysOff).toBe(true);
    expect(r.months).toBe(1);
  });
  it('never pays off when maxMonths is hit', () => {
    const r = debtPayoffPlan(debts, 0, 'avalanche', 6);
    expect(r.neverPaysOff).toBe(true);
    expect(r.months).toBe(6);
    expect(r.timeline).toHaveLength(7);
  });
  it('rejects bad input', () => {
    expect(() => debtPayoffPlan(debts, -1, 'avalanche')).toThrow(RangeError);
    expect(() => debtPayoffPlan(debts, 0, 'random' as never)).toThrow(RangeError);
    expect(() => debtPayoffPlan([{ ...debts[0]!, balance: -5 }], 0, 'avalanche')).toThrow(RangeError);
  });
  it('property: timeline decreases, ends at 0, every debt appears once in payoffOrder', () => {
    const debtArb = fc.record({
      id: fc.uuid(),
      name: fc.string(),
      balance: fc.integer({ min: 0, max: 1_000_000 }),
      annualRate: fc.double({ min: 0, max: 0.3, noNaN: true }),
      minPayment: fc.integer({ min: 2000, max: 20000 }),
    });
    fc.assert(
      fc.property(
        fc.array(debtArb, { minLength: 1, maxLength: 5 }),
        fc.integer({ min: 10000, max: 100000 }),
        fc.constantFrom<'avalanche' | 'snowball'>('avalanche', 'snowball'),
        (ds, extra, strategy) => {
          const r = debtPayoffPlan(ds, extra, strategy);
          if (r.neverPaysOff) return;
          expect(r.timeline.at(-1)).toBe(0);
          for (let i = 1; i < r.timeline.length; i++) expect(r.timeline[i]!).toBeLessThan(r.timeline[i - 1]!);
          expect(r.payoffOrder).toHaveLength(ds.length);
        },
      ),
      { numRuns: 60 },
    );
  });
});
