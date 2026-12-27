import * as finance from '@familydream/finance';

/**
 * The money helper from finance, for the signed-in family's currency. The currency is set once per sign-in, before
 * any screen with money renders, and never changes while signed in, so it is plain module state instead of a
 * context every chart and label has to read. Call these while rendering, not at the top of a module.
 */
let current: finance.MoneyFormat & { unit: string } = { ...finance.USD, unit: 'dollars' };

export function setCurrency(c: finance.MoneyFormat & { unit: string }): void {
  current = c;
}

export const moneySymbol = () => current.symbol;
/** field label: "Amount" → "Amount ($)" */
export const withSymbol = (label: string) => `${label} (${current.symbol.trim()})`;
/** the same for screen readers: "Amount" → "Amount in dollars" */
export const inUnit = (label: string) => `${label} in ${current.unit}`;
/** lesson and trophy texts are written with "$5"; show them in the family's currency */
export const inCurrency = (text: string) => finance.convertText(text, current);

/** a built-in amount, written in US cents, for this currency */
export const scaled = (usCents: number) => finance.scaleAmount(usCents, current);
/** the number people say: 1250 cents → 12.5 */
export const toUnits = (amount: number) => finance.toUnits(amount, current);
/** amount without its sign: -123456 → "$1,234.56" */
export const formatAmount = (amount: number, decimals?: number) => finance.formatAmount(amount, current, decimals);
/** the same without zero decimals: 500 → "$5" */
export const formatShort = (amount: number) => finance.formatShort(amount, current);
export const amountToInput = (amount: number) => finance.amountToInput(amount, current);
export const parseMoney = (text: string) => finance.parseMoney(text, current);
/** a built-in amount as someone would type it, for hints: 500 → "5.00", or "500" in yen */
export const example = (usCents: number) => amountToInput(scaled(usCents));
