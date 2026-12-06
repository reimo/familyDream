import type { Cents } from './types';
import { assertCents, assertFiniteNumber } from './validate';
export * from './types';

/**
 * Round any number to whole cents, half away from zero.
 * The value is first normalised to 15 significant digits so binary float noise
 * (e.g. 1.005 * 100 = 100.49999999999999) does not flip the rounding direction.
 */
export function roundCents(value: number): Cents {
  assertFiniteNumber(value, 'value');
  const abs = Math.abs(value);
  const cleaned = abs === 0 ? 0 : Number(abs.toPrecision(15));
  const rounded = Math.floor(cleaned + 0.5);
  return value < 0 && rounded !== 0 ? -rounded : rounded;
}

/** dollars (may be fractional) -> integer cents, half-away-from-zero */
export function toCents(dollars: number): Cents {
  assertFiniteNumber(dollars, 'dollars');
  return roundCents(dollars * 100);
}

export function fromCents(cents: Cents): number {
  assertCents(cents, 'cents');
  return cents / 100;
}

/**
 * e.g. formatMoney(123456) -> "$1,234.56"; compact option -> "$1.2K".
 * Defaults: USD, en-US. showSign adds "+" to positive amounts (zero stays unsigned).
 * Compact notation keeps at most one fraction digit.
 */
export function formatMoney(
  cents: Cents,
  opts?: { currency?: string; locale?: string; compact?: boolean; showSign?: boolean },
): string {
  assertCents(cents, 'cents');
  const { currency = 'USD', locale = 'en-US', compact = false, showSign = false } = opts ?? {};
  const options: Intl.NumberFormatOptions = {
    style: 'currency',
    currency,
    signDisplay: showSign ? 'exceptZero' : 'auto',
  };
  if (compact) {
    options.notation = 'compact';
    options.maximumFractionDigits = 1;
  }
  // normalise -0 so "-$0.00" never appears
  return new Intl.NumberFormat(locale, options).format(cents / 100 + 0);
}

/**
 * Split cents into parts proportional to `ratios` that sum exactly to the input
 * (largest-remainder method; ties go to the earlier index). Negative amounts are
 * split by magnitude and negated.
 */
export function allocate(cents: Cents, ratios: number[]): Cents[] {
  assertCents(cents, 'cents');
  if (!Array.isArray(ratios) || ratios.length === 0) {
    throw new RangeError('ratios must contain at least one entry');
  }
  let total = 0;
  for (const r of ratios) {
    assertFiniteNumber(r, 'ratio');
    if (r < 0) throw new RangeError(`ratios must not be negative (got ${r})`);
    total += r;
  }
  if (total <= 0) throw new RangeError('ratios must sum to more than 0');

  const sign = cents < 0 ? -1 : 1;
  const amount = Math.abs(cents);
  const parts = ratios.map((r) => Math.floor((amount * r) / total));
  let leftover = amount - parts.reduce((a, b) => a + b, 0);
  const order = ratios
    .map((r, i) => ({ i, rem: (amount * r) / total - (parts[i] ?? 0), r }))
    .filter((x) => x.r > 0)
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (let k = 0; leftover > 0; k = (k + 1) % order.length, leftover--) {
    const idx = order[k]!.i;
    parts[idx] = (parts[idx] ?? 0) + 1;
  }
  return parts.map((p) => (p === 0 ? 0 : p * sign));
}
