import { LIABILITY_TYPES, type AccountType, type TxnCategory } from '@familydream/schemas';
import { colors } from '@familydream/ui';

/**
 * Parse a user-typed dollar amount into integer cents without float math.
 * Accepts "$1,234.5", "12", ".99", "-3.10". Returns null when invalid or more than 2 decimals.
 */
export function parseDollarsToCents(input: string, { allowNegative = false } = {}): number | null {
  const s = input.replace(/[\s,$]/g, '');
  if (!s) return null;
  const m = /^(-)?(\d*)(?:\.(\d{0,2}))?$/.exec(s);
  if (!m) return null;
  const [, neg, whole = '', frac = ''] = m;
  if (!whole && !frac) return null;
  if (neg && !allowNegative) return null;
  if (whole.length > 11) return null; // > $99 billion: almost certainly a typo
  const cents = Number(whole || '0') * 100 + Number(frac.padEnd(2, '0'));
  return neg ? -cents : cents;
}

/** cents → "1234.50" for pre-filling inputs */
export function centsToInput(cents: number | null | undefined): string {
  if (cents == null) return '';
  const neg = cents < 0;
  const a = Math.abs(cents);
  return `${neg ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
}

/** "5.25" (percent) → 0.0525. Returns null when invalid or out of [0, max]. */
export function parsePercent(input: string, max = 100): number | null {
  const s = input.replace(/[\s%]/g, '');
  if (!s) return null;
  if (!/^\d*(\.\d{0,3})?$/.test(s) || s === '.') return null;
  const v = Number(s);
  if (!Number.isFinite(v) || v < 0 || v > max) return null;
  return Math.round(v * 1000) / 100000;
}
export function rateToInput(rate: number | null | undefined): string {
  if (rate == null) return '';
  return String(Math.round(rate * 100000) / 1000);
}
export const pct = (r: number | null | undefined, digits = 2) =>
  r == null ? '—' : `${(r * 100).toFixed(digits).replace(/\.?0+$/, '')}%`;

export function money(cents: number, opts: { compact?: boolean; signed?: boolean; currency?: string } = {}): string {
  const a = Math.abs(cents) / 100;
  const body = opts.compact && a >= 10_000
    ? `$${a >= 1_000_000 ? `${(a / 1_000_000).toFixed(1)}M` : `${Math.round(a / 1000)}K`}`
    : a.toLocaleString('en-US', { style: 'currency', currency: opts.currency ?? 'USD', minimumFractionDigits: opts.compact ? 0 : 2, maximumFractionDigits: opts.compact ? 0 : 2 });
  const sign = cents < 0 ? '−' : opts.signed && cents > 0 ? '+' : '';
  return `${sign}${body}`;
}

export const isLiability = (t: AccountType) => LIABILITY_TYPES.includes(t);

export const ACCOUNT_META: Record<AccountType, { label: string; emoji: string; color: string }> = {
  CHECKING: { label: 'Checking', emoji: '🏦', color: colors.blue },
  SAVINGS: { label: 'Savings', emoji: '🐖', color: colors.green },
  INVESTMENT: { label: 'Investment', emoji: '📈', color: colors.teal },
  PROPERTY: { label: 'Property', emoji: '🏡', color: colors.green },
  CASH: { label: 'Cash', emoji: '💵', color: colors.lime },
  CREDIT_CARD: { label: 'Credit card', emoji: '💳', color: colors.orange },
  LOAN: { label: 'Loan', emoji: '🚗', color: colors.red },
  MORTGAGE: { label: 'Mortgage', emoji: '🏠', color: colors.purple },
};

export const CATEGORY_EMOJI: Record<TxnCategory, string> = {
  Income: '💰', Housing: '🏠', Utilities: '💡', Groceries: '🛒', Dining: '🍽️', Transport: '🚗', Health: '🩺',
  Kids: '🧸', Entertainment: '🎬', Shopping: '🛍️', 'Debt Payment': '💳', Savings: '🐖', Other: '📦',
};

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function isValidISODate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
/** "2026-11-03" → "Nov 3" (or "Nov 3, 2025" when not this year) */
export function shortDate(iso: string): string {
  if (!isValidISODate(iso.slice(0, 10))) return iso;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number) as [number, number, number];
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1];
  return y === new Date().getFullYear() ? `${mon} ${d}` : `${mon} ${d}, ${y}`;
}
/** "2026-11" → "Nov" */
export function monthLabel(ym: string): string {
  const m = Number(ym.slice(5, 7));
  return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1] ?? ym;
}
