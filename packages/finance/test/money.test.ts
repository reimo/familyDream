import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { USD, allocate, amountToInput, convertText, formatAmount, formatMoney, formatShort, parseMoney, roundCents, scaleAmount, toUnits, type MoneyFormat } from '../src/index';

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

const JPY: MoneyFormat = { symbol: '¥', decimals: 0, scale: 1 };
const KRW: MoneyFormat = { symbol: '₩', decimals: 0, scale: 10 };
const EUR: MoneyFormat = { symbol: '€', decimals: 2, scale: 1 };
const KWD: MoneyFormat = { symbol: 'KD ', decimals: 3, scale: 1 };

describe('showing money', () => {
  it('uses the decimals of the currency', () => {
    expect(formatMoney(123456)).toBe('$1,234.56');
    expect(formatMoney(5)).toBe('$0.05');
    expect(formatMoney(-500)).toBe('-$5.00');
    expect(formatMoney(500, JPY)).toBe('¥500');
    expect(formatMoney(-1234567, JPY)).toBe('-¥1,234,567');
    expect(formatMoney(1234567, KWD)).toBe('KD 1,234.567');
    expect(formatAmount(-1250, EUR)).toBe('€12.50');
    expect(formatAmount(1250, EUR, 0)).toBe('€13');
    expect(formatAmount(1250, JPY, 2)).toBe('¥1,250'); // never more than the currency has
    expect(toUnits(1250, EUR)).toBe(12.5);
    expect(toUnits(1250, JPY)).toBe(1250);
  });
  it('drops zero decimals in short form', () => {
    expect(formatShort(500)).toBe('$5');
    expect(formatShort(550)).toBe('$5.50');
    expect(formatShort(550, JPY)).toBe('¥550');
  });
});

describe('typed amounts', () => {
  it('reads the usual ways to write an amount', () => {
    for (const [text, cents] of [['12', 1200], ['12.5', 1250], ['.99', 99], ['12.', 1200], ['$1,234.50', 123450], ['12,50', 1250], ['1.234,50', 123450], ['1,234', 123400], ['-3.10', -310], [' 5 ', 500], ['-0', 0]] as const) {
      expect(parseMoney(text), text).toBe(cents);
    }
    expect(parseMoney('€ 2,5', EUR)).toBe(250);
    expect(parseMoney('kr 20', { symbol: 'kr ', decimals: 2, scale: 1 })).toBe(2000);
  });
  it('reads whole yen', () => {
    expect(parseMoney('500', JPY)).toBe(500);
    expect(parseMoney('¥1,500', JPY)).toBe(1500);
    expect(parseMoney('￥５００', JPY)).toBe(500);
    // no guessing what these mean
    for (const text of ['500.5', '500.00', '1.500', '1,50']) expect(parseMoney(text, JPY), text).toBeNull();
  });
  it('refuses everything else', () => {
    for (const text of ['', ' ', '.', '-', 'abc', '1.234', '1.2.3', '5e3', '--5', '999999999999']) expect(parseMoney(text), text).toBeNull();
  });
  it('what an input shows reads back as the same amount', () => {
    expect(amountToInput(123450)).toBe('1234.50');
    expect(amountToInput(5)).toBe('0.05');
    expect(amountToInput(-310)).toBe('-3.10');
    expect(amountToInput(500, JPY)).toBe('500');
    expect(amountToInput(0, JPY)).toBe('0');
    fc.assert(fc.property(fc.integer({ min: -1e12, max: 1e12 }), fc.constantFrom(USD, EUR, JPY, KRW, KWD), (n, f) => {
      expect(parseMoney(amountToInput(n, f), f)).toBe(n);
      expect(parseMoney(formatMoney(n, f), f)).toBe(n);
    }));
  });
});

describe('built-in amounts', () => {
  it('scales to a similar amount', () => {
    expect(scaleAmount(500, USD)).toBe(500);
    expect(scaleAmount(500, JPY)).toBe(500);
    expect(scaleAmount(500, KRW)).toBe(5000);
  });
  it('converts lesson texts and keeps the sums right', () => {
    const text = 'Rake 3 times for $4, get $12. Owe $1,000, pay $16.67, then $110, then $133.10.';
    expect(convertText(text, USD)).toBe(text);
    expect(convertText(text, EUR)).toBe(text.replaceAll('$', '€'));
    expect(convertText(text, JPY)).toBe('Rake 3 times for ¥400, get ¥1,200. Owe ¥100,000, pay ¥1,667, then ¥11,000, then ¥13,310.');
    expect(convertText('Have $100 in Save.', KRW)).toBe('Have ₩100,000 in Save.');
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
