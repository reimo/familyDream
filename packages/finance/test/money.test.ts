import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { allocate, formatMoney, fromCents, roundCents, toCents } from '../src/index';

describe('roundCents', () => {
  it('rounds half away from zero', () => {
    expect(roundCents(2.5)).toBe(3);
    expect(roundCents(-2.5)).toBe(-3);
    expect(roundCents(2.4999)).toBe(2);
    expect(roundCents(-2.4999)).toBe(-2);
    expect(roundCents(0.5)).toBe(1);
    expect(roundCents(-0.4)).toBe(0);
    expect(Object.is(roundCents(-0.4), 0)).toBe(true);
    expect(roundCents(0)).toBe(0);
  });
  it('is not fooled by binary float noise', () => {
    expect(roundCents(1.005 * 100)).toBe(101);
    expect(roundCents(0.285 * 100)).toBe(29);
  });
  it('rejects non-finite values', () => {
    expect(() => roundCents(NaN)).toThrow(RangeError);
    expect(() => roundCents(Infinity)).toThrow(RangeError);
  });
  it('always returns an integer within 0.5 of the input', () => {
    fc.assert(
      fc.property(fc.double({ min: -1e9, max: 1e9, noNaN: true }), (x) => {
        const r = roundCents(x);
        expect(Number.isInteger(r)).toBe(true);
        expect(Math.abs(r - x)).toBeLessThanOrEqual(0.5 + 1e-6);
      }),
    );
  });
});

describe('toCents / fromCents', () => {
  it('converts dollars to cents', () => {
    expect(toCents(12.34)).toBe(1234);
    expect(toCents(1.005)).toBe(101);
    expect(toCents(-1.005)).toBe(-101);
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(toCents(0)).toBe(0);
  });
  it('converts cents to dollars', () => {
    expect(fromCents(1234)).toBe(12.34);
    expect(fromCents(-5)).toBe(-0.05);
  });
  it('round-trips integer cents', () => {
    fc.assert(fc.property(fc.integer({ min: -1e12, max: 1e12 }), (c) => {
      expect(toCents(fromCents(c))).toBe(c);
    }));
  });
  it('rejects bad input', () => {
    expect(() => toCents(NaN)).toThrow(RangeError);
    expect(() => fromCents(1.5)).toThrow(RangeError);
  });
});

describe('formatMoney', () => {
  it('formats USD en-US by default', () => {
    expect(formatMoney(123456)).toBe('$1,234.56');
    expect(formatMoney(0)).toBe('$0.00');
    expect(formatMoney(5)).toBe('$0.05');
    expect(formatMoney(-500)).toBe('-$5.00');
  });
  it('supports compact and showSign', () => {
    expect(formatMoney(123456, { compact: true })).toBe('$1.2K');
    expect(formatMoney(250000000, { compact: true })).toBe('$2.5M');
    expect(formatMoney(500, { showSign: true })).toBe('+$5.00');
    expect(formatMoney(-500, { showSign: true })).toBe('-$5.00');
    expect(formatMoney(0, { showSign: true })).toBe('$0.00');
  });
  it('supports other currencies and locales', () => {
    expect(formatMoney(123456, { currency: 'EUR', locale: 'en-US' })).toBe('€1,234.56');
    expect(formatMoney(123456, { currency: 'EUR', locale: 'de-DE' })).toMatch(/1\.234,56\s€/);
  });
  it('rejects fractional cents', () => {
    expect(() => formatMoney(1.5)).toThrow(RangeError);
  });
});

describe('allocate', () => {
  it('splits evenly with remainder to the first parts', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(-100, [1, 1, 1])).toEqual([-34, -33, -33]);
    expect(allocate(5, [1, 1])).toEqual([3, 2]);
  });
  it('respects ratios and zero ratios', () => {
    expect(allocate(1000, [50, 30, 20])).toEqual([500, 300, 200]);
    expect(allocate(10, [0, 1])).toEqual([0, 10]);
    expect(allocate(0, [1, 2])).toEqual([0, 0]);
    expect(allocate(1, [1, 3])).toEqual([0, 1]);
  });
  it('rejects bad ratios', () => {
    expect(() => allocate(100, [])).toThrow(RangeError);
    expect(() => allocate(100, [0, 0])).toThrow(RangeError);
    expect(() => allocate(100, [1, -1])).toThrow(RangeError);
    expect(() => allocate(100, [NaN])).toThrow(RangeError);
    expect(() => allocate(1.5, [1])).toThrow(RangeError);
  });
  it('always sums exactly and each part is within 1 cent of its ideal share', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1e9, max: 1e9 }),
        fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 1, maxLength: 12 }).filter((r) => r.some((x) => x > 0)),
        (cents, ratios) => {
          const parts = allocate(cents, ratios);
          expect(parts).toHaveLength(ratios.length);
          expect(parts.reduce((a, b) => a + b, 0)).toBe(cents);
          const total = ratios.reduce((a, b) => a + b, 0);
          parts.forEach((p, i) => {
            expect(Number.isInteger(p)).toBe(true);
            expect(Math.abs(p - (cents * ratios[i]!) / total)).toBeLessThan(1 + 1e-6);
          });
        },
      ),
    );
  });
});
