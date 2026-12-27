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

/**
 * How a currency is written. Amounts are always whole numbers of its smallest unit: cents for the dollar, but
 * whole yen for the yen, which has nothing smaller. Everything that shows or reads an amount goes through the
 * functions below, so nothing else may assume that 100 small units make a big one.
 */
export interface MoneyFormat {
  /** goes in front of the number; some end in a space ("kr ") */
  symbol: string;
  /** digits after the point: 2 for the dollar, 0 for the yen */
  decimals: number;
  /**
   * Built-in amounts (starting allowances, prices in lessons, trophy goals) are written in US cents; times `scale`
   * they are a sensible round number of this currency's smallest unit.
   */
  scale: number;
}
export const USD: MoneyFormat = { symbol: '$', decimals: 2, scale: 1 };

/** smallest units → the number people say: 1250 → 12.5 dollars, 500 → 500 yen. For display only. */
export const toUnits = (amount: number, f: MoneyFormat): number => amount / 10 ** f.decimals;

/** a built-in amount in US cents → the same kind of amount in this currency */
export const scaleAmount = (usCents: number, f: MoneyFormat): number => usCents * f.scale;

/** amount without its sign: -123456 → "$1,234.56" */
export function formatAmount(amount: number, f: MoneyFormat = USD, decimals: number = f.decimals): string {
  const digits = Math.min(decimals, f.decimals);
  return f.symbol + toUnits(Math.abs(amount), f).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** amount with a minus sign when negative: -300 → "-$3.00" */
export function formatMoney(amount: number, f: MoneyFormat = USD): string {
  return (amount < 0 ? '-' : '') + formatAmount(amount, f);
}

/** without the decimals when they are all zero: 500 → "$5", 550 → "$5.50" */
export function formatShort(amount: number, f: MoneyFormat = USD): string {
  return formatAmount(amount, f, amount % 10 ** f.decimals === 0 ? 0 : f.decimals);
}

/** for pre-filling an input: 123450 → "1234.50" */
export function amountToInput(amount: number, f: MoneyFormat = USD): string {
  const digits = String(Math.abs(amount)).padStart(f.decimals + 1, '0');
  const point = digits.length - f.decimals;
  return (amount < 0 ? '-' : '') + digits.slice(0, point) + (f.decimals ? `.${digits.slice(point)}` : '');
}

/**
 * What someone typed → smallest units, without float math: "$1,234.5" → 123450, "12,50" and "1.234,50" (decimal
 * comma) work too. A comma followed by one or two final digits is a decimal comma, every other comma separates
 * thousands. null when it isn't an amount or has more decimals than the currency.
 */
export function parseMoney(text: string, f: MoneyFormat = USD): number | null {
  // NFKC turns full-width digits and signs from Japanese and Korean keyboards into plain ones
  let s = text.normalize('NFKC').replace(f.symbol.trim(), '').replace(/[\s$]/g, '');
  if (/^-?\d{1,3}(\.\d{3})*,\d{1,2}$/.test(s) || /^-?\d*,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const m = /^(-)?(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m) return null;
  const whole = m[2]!;
  const frac = m[3] ?? '';
  if (!whole && !frac) return null;
  if (frac.length > f.decimals || whole.length + f.decimals > 13) return null; // 13 digits: almost certainly a typo
  const amount = Number(whole + frac.padEnd(f.decimals, '0'));
  return m[1] && amount ? -amount : amount;
}

/** lesson and trophy texts are written with "$5" and "$16.67"; put them in the family's currency */
export function convertText(text: string, f: MoneyFormat): string {
  return text.replace(/\$(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?/g, (all: string, _whole: string, frac?: string) => {
    const amount = scaleAmount(parseMoney(all)!, f);
    return frac ? formatAmount(amount, f) : formatShort(amount, f);
  });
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
