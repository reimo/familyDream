import { tieredBalance, tieredMonthlyInterest } from '@familydream/finance';
import { overCapApr, type GameClockMode } from '@familydream/schemas';

/** one game month of interest on a Save balance */
export function nextInterest(cents: number, apr: number, capCents: number | null): number {
  return tieredMonthlyInterest(Math.max(0, cents), apr, capCents, overCapApr(apr));
}

/** Save balance after `years` game years without touching it */
export function savingsAfter(cents: number, apr: number, capCents: number | null, years: number): number {
  return tieredBalance(Math.max(0, cents), apr, capCents, overCapApr(apr), years * 12);
}

/** how often interest and allowance arrive, in words the family uses */
export function periodName(mode: GameClockMode | undefined): 'week' | 'day' | 'hour' | 'game month' {
  return mode === 'WEEKLY' ? 'week' : mode === 'DAILY' ? 'day' : mode === 'HOURLY' ? 'hour' : 'game month';
}
