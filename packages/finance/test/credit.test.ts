import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  creditBand,
  creditPerks,
  creditScore,
  type CreditEvent,
  type CreditEventKind,
  type CreditInput,
} from '../src/index';

const onTime = (n: number, from = 1): CreditEvent[] =>
  Array.from({ length: n }, (_, i) => ({ kind: 'PAYMENT_ON_TIME' as const, month: from + i }));

function base(events: CreditEvent[], currentMonth: number, totalBalance = 20000, totalLimit = 100000): CreditInput {
  return { events, currentMonth, totalBalance, totalLimit };
}

describe('creditScore', () => {
  it('returns the 650 starter score with no events', () => {
    const r = creditScore(base([], 0, 0, 0));
    expect(r.score).toBe(650);
    expect(r.band).toBe('Fair');
    expect(r.factors).toHaveLength(5);
  });
  it('ignores events from the future (and treats them as no history)', () => {
    expect(creditScore(base([{ kind: 'PAYMENT_MISSED', month: 10 }], 5)).score).toBe(650);
  });
  it('reports the five weighted factors with kid-friendly tips', () => {
    const r = creditScore(base([{ kind: 'LOAN_OPENED', month: 0 }, ...onTime(6)], 6));
    expect(r.factors.map((f) => [f.key, f.weight])).toEqual([
      ['paymentHistory', 0.35],
      ['utilization', 0.3],
      ['historyLength', 0.15],
      ['newCredit', 0.1],
      ['mix', 0.1],
    ]);
    expect(r.factors.reduce((a, f) => a + f.weight, 0)).toBeCloseTo(1, 12);
    for (const f of r.factors) {
      expect(f.label.length).toBeGreaterThan(0);
      expect(f.tip.length).toBeGreaterThan(10);
      expect(f.value).toBeGreaterThanOrEqual(0);
      expect(f.value).toBeLessThanOrEqual(1);
      expect(['positive', 'neutral', 'negative']).toContain(f.impact);
    }
  });
  it('a long clean history scores Excellent', () => {
    const events: CreditEvent[] = [
      { kind: 'LOAN_OPENED', month: 0 },
      ...onTime(36),
      { kind: 'LOAN_CLOSED', month: 37 },
      { kind: 'LOAN_OPENED', month: 38 },
      ...onTime(20, 39),
    ];
    const r = creditScore(base(events, 60, 5000, 100000));
    expect(r.score).toBeGreaterThanOrEqual(800);
    expect(r.band).toBe('Excellent');
    expect(r.factors.every((f) => f.impact === 'positive')).toBe(true);
  });
  it('a history of missed payments and maxed-out debt scores Poor', () => {
    const events: CreditEvent[] = [
      { kind: 'LOAN_OPENED', month: 0 },
      ...Array.from({ length: 12 }, (_, i) => ({ kind: 'PAYMENT_MISSED' as const, month: i + 1 })),
    ];
    const r = creditScore(base(events, 12, 100000, 100000));
    expect(r.score).toBeLessThan(580);
    expect(r.band).toBe('Poor');
    expect(r.factors.find((f) => f.key === 'paymentHistory')!.impact).toBe('negative');
  });
  it('late payments lower the score, missed lower it more', () => {
    const history: CreditEvent[] = [{ kind: 'LOAN_OPENED', month: 0 }, ...onTime(10)];
    const clean = creditScore(base([...history, { kind: 'PAYMENT_ON_TIME', month: 11 }], 11)).score;
    const late = creditScore(base([...history, { kind: 'PAYMENT_LATE', month: 11 }], 11)).score;
    const missed = creditScore(base([...history, { kind: 'PAYMENT_MISSED', month: 11 }], 11)).score;
    const before = creditScore(base(history, 11)).score;
    expect(late).toBeLessThan(before);
    expect(late).toBeLessThan(clean);
    expect(missed).toBeLessThan(late);
  });
  it('an on-time streak raises the score', () => {
    const start: CreditEvent[] = [{ kind: 'LOAN_OPENED', month: 0 }, { kind: 'PAYMENT_LATE', month: 1 }];
    const scores = [2, 6, 12].map((n) => creditScore(base([...start, ...onTime(n, 2)], 14)).score);
    expect(scores[1]!).toBeGreaterThan(scores[0]!);
    expect(scores[2]!).toBeGreaterThan(scores[1]!);
  });
  it('recency matters a little: an old late payment hurts less than a recent one', () => {
    const old: CreditEvent[] = [{ kind: 'LOAN_OPENED', month: 0 }, { kind: 'PAYMENT_LATE', month: 1 }, ...onTime(39, 2)];
    const recent: CreditEvent[] = [{ kind: 'LOAN_OPENED', month: 0 }, ...onTime(39, 1), { kind: 'PAYMENT_LATE', month: 40 }];
    expect(creditScore(base(old, 40)).score).toBeGreaterThan(creditScore(base(recent, 40)).score);
  });
  it('high utilization lowers the score', () => {
    const events: CreditEvent[] = [{ kind: 'LOAN_OPENED', month: 0 }, ...onTime(12)];
    const scores = [0, 20000, 50000, 90000, 150000].map((b) => creditScore(base(events, 12, b, 100000)).score);
    for (let i = 1; i < scores.length; i++) expect(scores[i]!).toBeLessThanOrEqual(scores[i - 1]!);
    expect(scores.at(-1)!).toBeLessThan(scores[0]!);
  });
  it('utilization with no limit: zero balance is neutral-good, owing is bad', () => {
    const events: CreditEvent[] = [{ kind: 'PAYMENT_ON_TIME', month: 1 }];
    const zero = creditScore(base(events, 1, 0, 0)).factors.find((f) => f.key === 'utilization')!;
    const owing = creditScore(base(events, 1, 5000, 0)).factors.find((f) => f.key === 'utilization')!;
    expect(zero.value).toBeGreaterThanOrEqual(0.75);
    expect(owing.impact).toBe('negative');
  });
  it('opening many loans recently penalises new credit', () => {
    const history: CreditEvent[] = [{ kind: 'LOAN_OPENED', month: 0 }, ...onTime(24)];
    const extra = (n: number): CreditEvent[] => Array.from({ length: n }, () => ({ kind: 'LOAN_OPENED' as const, month: 23 }));
    const s = [0, 1, 2, 3].map((n) => creditScore(base([...history, ...extra(n)], 24)).score);
    expect(s[1]!).toBeLessThan(s[0]!);
    expect(s[2]!).toBeLessThan(s[1]!);
    expect(s[3]!).toBeLessThan(s[2]!);
  });
  it('longer history helps', () => {
    const at = (m: number) => creditScore(base([{ kind: 'LOAN_OPENED', month: 0 }, ...onTime(6)], m)).score;
    expect(at(48)).toBeGreaterThan(at(12));
  });
  it('mix: paid-off + active beats only active', () => {
    const active: CreditEvent[] = [{ kind: 'LOAN_OPENED', month: 0 }, { kind: 'LOAN_OPENED', month: 1 }, ...onTime(12, 2)];
    const mixed: CreditEvent[] = [...active, { kind: 'LOAN_CLOSED', month: 13 }];
    expect(creditScore(base(mixed, 20)).score).toBeGreaterThan(creditScore(base(active, 20)).score);
    const onlyClosed = creditScore(base([{ kind: 'LOAN_OPENED', month: 0 }, { kind: 'LOAN_CLOSED', month: 3 }], 20));
    expect(onlyClosed.factors.find((f) => f.key === 'mix')!.value).toBe(0.6);
    const none = creditScore(base([{ kind: 'PAYMENT_ON_TIME', month: 1 }], 2));
    expect(none.factors.find((f) => f.key === 'mix')!.value).toBe(0.4);
  });
  it('rejects bad input', () => {
    expect(() => creditScore(base([], NaN))).toThrow(RangeError);
    expect(() => creditScore(base([], 1, 1.5))).toThrow(RangeError);
  });

  const kindArb = fc.constantFrom<CreditEventKind>(
    'PAYMENT_ON_TIME',
    'PAYMENT_LATE',
    'PAYMENT_MISSED',
    'LOAN_OPENED',
    'LOAN_CLOSED',
  );
  const eventsArb = fc.array(fc.record({ kind: kindArb, month: fc.integer({ min: 0, max: 120 }) }), { maxLength: 60 });
  const inputArb = fc.record({
    events: eventsArb,
    currentMonth: fc.integer({ min: 0, max: 150 }),
    totalBalance: fc.integer({ min: 0, max: 10_000_000 }),
    totalLimit: fc.integer({ min: 0, max: 10_000_000 }),
  });

  it('property: always an integer within 300..850 and deterministic', () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const r = creditScore(input);
        expect(Number.isInteger(r.score)).toBe(true);
        expect(r.score).toBeGreaterThanOrEqual(300);
        expect(r.score).toBeLessThanOrEqual(850);
        expect(r.band).toBe(creditBand(r.score));
        expect(creditScore(input)).toEqual(r);
      }),
    );
  });
  it('property: next payment on time >= late >= missed', () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const month = Math.max(input.currentMonth, ...input.events.map((e) => e.month)) + 1;
        const score = (kind: CreditEventKind) =>
          creditScore({ ...input, currentMonth: month, events: [...input.events, { kind, month }] }).score;
        const ot = score('PAYMENT_ON_TIME');
        const late = score('PAYMENT_LATE');
        const missed = score('PAYMENT_MISSED');
        expect(ot).toBeGreaterThanOrEqual(late);
        expect(late).toBeGreaterThanOrEqual(missed);
      }),
    );
  });
});

describe('creditBand', () => {
  it('uses the documented cut-offs', () => {
    expect(creditBand(300)).toBe('Poor');
    expect(creditBand(579)).toBe('Poor');
    expect(creditBand(580)).toBe('Fair');
    expect(creditBand(669)).toBe('Fair');
    expect(creditBand(670)).toBe('Good');
    expect(creditBand(739)).toBe('Good');
    expect(creditBand(740)).toBe('Very Good');
    expect(creditBand(799)).toBe('Very Good');
    expect(creditBand(800)).toBe('Excellent');
    expect(creditBand(850)).toBe('Excellent');
    expect(() => creditBand(NaN)).toThrow(RangeError);
  });
});

describe('creditPerks', () => {
  it('better scores unlock bigger limits and lower APR', () => {
    expect(creditPerks(400)).toMatchObject({ limitMultiplier: 0.5, aprDiscount: 0 });
    expect(creditPerks(650)).toMatchObject({ limitMultiplier: 1, aprDiscount: 0 });
    expect(creditPerks(850)).toMatchObject({ limitMultiplier: 1.5, aprDiscount: 0.05 });
    expect(creditPerks(700).label.length).toBeGreaterThan(0);
  });
  it('property: perks stay in range and never decrease with score', () => {
    fc.assert(
      fc.property(fc.integer({ min: 300, max: 850 }), fc.integer({ min: 300, max: 850 }), (a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        const pl = creditPerks(lo);
        const ph = creditPerks(hi);
        for (const p of [pl, ph]) {
          expect(p.limitMultiplier).toBeGreaterThanOrEqual(0.5);
          expect(p.limitMultiplier).toBeLessThanOrEqual(1.5);
          expect(p.aprDiscount).toBeGreaterThanOrEqual(0);
          expect(p.aprDiscount).toBeLessThanOrEqual(0.05);
        }
        expect(ph.limitMultiplier).toBeGreaterThanOrEqual(pl.limitMultiplier);
        expect(ph.aprDiscount).toBeGreaterThanOrEqual(pl.aprDiscount);
      }),
    );
  });
  it('returns a fresh object each time', () => {
    const p = creditPerks(820);
    p.limitMultiplier = 99;
    expect(creditPerks(820).limitMultiplier).toBe(1.5);
  });
});
