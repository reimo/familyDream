import type { AgeBand, Bucket } from '@familydream/schemas';
import { colors, formatAmount, moneySymbol, parseMoney, toUnits } from '@familydream/ui';

/** Run a finance/content call that may still throw ("not implemented"); return fallback instead. */
export function safe<T>(fn: () => T, fallback: T): T {
  try {
    const v = fn();
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

/** "$1,234.56" (or "$1.2K" with compact). Local so it never throws. */
export function fmt(cents: number, opts: { compact?: boolean; signed?: boolean; noCents?: boolean } = {}): string {
  const d = toUnits(Math.abs(cents));
  let s: string;
  if (opts.compact && d >= 10_000) s = `${moneySymbol()}${Math.round(d / 1000)}K`;
  else if (opts.compact && d >= 1000) s = `${moneySymbol()}${(d / 1000).toFixed(1)}K`;
  else s = formatAmount(cents, opts.noCents || (opts.compact && Number.isInteger(d)) ? 0 : undefined);
  const sign = cents < 0 ? '−' : opts.signed && cents > 0 ? '+' : '';
  return sign + s;
}

export const pct = (r: number, digits = 1) => `${(r * 100).toFixed(digits).replace(/\.0$/, '')}%`;

/** typed amount → the currency's smallest unit; null if it isn't a positive amount */
export function parseDollars(text: string): number | null {
  const c = parseMoney(text);
  return c != null && c > 0 ? c : null;
}

export const BUCKETS: Bucket[] = ['SPEND', 'SAVE', 'GIVE', 'INVEST'];
export const BUCKET_META: Record<Bucket, { label: string; emoji: string; color: string; blurb: string }> = {
  SPEND: { label: 'Spend', emoji: '🛍️', color: colors.bucket.SPEND, blurb: 'Money for now' },
  SAVE: { label: 'Save', emoji: '🐷', color: colors.bucket.SAVE, blurb: 'Grows with interest' },
  GIVE: { label: 'Give', emoji: '💝', color: colors.bucket.GIVE, blurb: 'For helping others' },
  INVEST: { label: 'Invest', emoji: '🌱', color: colors.bucket.INVEST, blurb: 'Can grow or shrink' },
};

/** Age-band aware copy. Missing keys fall back young → mid → teen → adult. */
export function say(band: AgeBand | undefined, t: { young?: string; mid?: string; teen?: string; adult?: string }): string {
  const order: Record<AgeBand, (keyof typeof t)[]> = {
    '6-9': ['young', 'mid', 'teen', 'adult'],
    '10-13': ['mid', 'young', 'teen', 'adult'],
    '14+': ['teen', 'mid', 'adult', 'young'],
    adult: ['adult', 'teen', 'mid', 'young'],
  };
  for (const k of order[band ?? '10-13']) if (t[k]) return t[k]!;
  return '';
}

export const CREDIT_BANDS = [
  { to: 580, color: colors.red, label: 'Poor' },
  { to: 670, color: colors.orange, label: 'Fair' },
  { to: 740, color: colors.yellow, label: 'Good' },
  { to: 800, color: colors.lime, label: 'Very Good' },
  { to: 850, color: colors.green, label: 'Excellent' },
] as const;
export function bandFor(score: number) {
  return CREDIT_BANDS.find((b) => score < b.to) ?? CREDIT_BANDS[CREDIT_BANDS.length - 1]!;
}

/** Local fund metadata fallback (finance FUNDS may be empty while being implemented). */
export const FUND_FALLBACK = {
  bond: { name: 'Steady Savings Bond', emoji: '🛡️', risk: 'low' as const, description: 'Slow and steady. Rarely goes down.' },
  index: { name: 'Index Garden', emoji: '🌳', risk: 'medium' as const, description: 'Lots of companies in one basket. Ups and downs, grows over time.' },
  rocket: { name: 'Rocket Stocks', emoji: '🚀', risk: 'high' as const, description: 'Big jumps up and big drops down. Exciting, but risky!' },
};
export const RISK_COLOR = { low: colors.green, medium: colors.orange, high: colors.red };
