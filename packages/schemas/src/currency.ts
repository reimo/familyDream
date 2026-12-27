import type { MoneyFormat } from '@familydream/finance';

/**
 * Currencies a family can pick. Amounts are stored in the smallest unit: cents, or whole yen and won, which have
 * nothing smaller. `decimals` (2) and `scale` (1) are only given where they differ; see MoneyFormat in finance.
 * The symbol always goes in front of the number, on every platform alike.
 */
export const CURRENCIES = {
  USD: { name: 'US dollar', symbol: '$', unit: 'dollars' },
  EUR: { name: 'Euro', symbol: '€', unit: 'euros' },
  GBP: { name: 'British pound', symbol: '£', unit: 'pounds' },
  CAD: { name: 'Canadian dollar', symbol: '$', unit: 'dollars' },
  AUD: { name: 'Australian dollar', symbol: '$', unit: 'dollars' },
  NZD: { name: 'New Zealand dollar', symbol: '$', unit: 'dollars' },
  CHF: { name: 'Swiss franc', symbol: 'CHF ', unit: 'francs' },
  SEK: { name: 'Swedish krona', symbol: 'kr ', unit: 'kronor' },
  NOK: { name: 'Norwegian krone', symbol: 'kr ', unit: 'kroner' },
  DKK: { name: 'Danish krone', symbol: 'kr ', unit: 'kroner' },
  PLN: { name: 'Polish złoty', symbol: 'zł ', unit: 'złoty' },
  JPY: { name: 'Japanese yen', symbol: '¥', unit: 'yen', decimals: 0 },
  KRW: { name: 'South Korean won', symbol: '₩', unit: 'won', decimals: 0, scale: 10 },
  INR: { name: 'Indian rupee', symbol: '₹', unit: 'rupees' },
  SGD: { name: 'Singapore dollar', symbol: '$', unit: 'dollars' },
  PHP: { name: 'Philippine peso', symbol: '₱', unit: 'pesos' },
  MXN: { name: 'Mexican peso', symbol: '$', unit: 'pesos' },
  BRL: { name: 'Brazilian real', symbol: 'R$', unit: 'reais' },
  ZAR: { name: 'South African rand', symbol: 'R', unit: 'rand' },
  NGN: { name: 'Nigerian naira', symbol: '₦', unit: 'naira' },
  KES: { name: 'Kenyan shilling', symbol: 'KSh ', unit: 'shillings' },
  GHS: { name: 'Ghanaian cedi', symbol: 'GH₵', unit: 'cedis' },
} as const;
export type CurrencyCode = keyof typeof CURRENCIES;
export const CURRENCY_CODES = Object.keys(CURRENCIES) as [CurrencyCode, ...CurrencyCode[]];

export interface CurrencyInfo extends MoneyFormat { name: string; unit: string }
/** families created before the list existed may hold any code */
export function currencyInfo(code: string): CurrencyInfo {
  const known = (CURRENCIES as Record<string, Pick<CurrencyInfo, 'name' | 'symbol' | 'unit'> & Partial<MoneyFormat>>)[code];
  return { decimals: 2, scale: 1, ...(known ?? { name: code, symbol: `${code} `, unit: code }) };
}
