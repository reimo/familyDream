import type { BudgetRow, CashFlowInput, CashFlowSummary, CategoryAmount, Cents } from './types';
import { allocate } from './money';
import { assertCents, assertNonNegativeCents } from './validate';

function sumByCategory(items: CategoryAmount[], name: string): Map<string, Cents> {
  const map = new Map<string, Cents>();
  for (const item of items) {
    assertCents(item.amount, `${name} amount for ${item.category}`);
    map.set(item.category, (map.get(item.category) ?? 0) + item.amount);
  }
  return map;
}

/**
 * One row per category (plan order first, then categories that only appear in `actual`).
 * Duplicate categories are summed. status: over = actual > planned;
 * near = actual >= 90% of planned (planned > 0); otherwise under.
 */
export function budgetVsActual(plan: CategoryAmount[], actual: CategoryAmount[]): BudgetRow[] {
  const planned = sumByCategory(plan, 'planned');
  const spent = sumByCategory(actual, 'actual');
  const categories = [...new Set([...planned.keys(), ...spent.keys()])];
  return categories.map((category) => {
    const p = planned.get(category) ?? 0;
    const a = spent.get(category) ?? 0;
    let status: BudgetRow['status'] = 'under';
    if (a > p) status = 'over';
    else if (p > 0 && a * 10 >= p * 9) status = 'near';
    return { category, planned: p, actual: a, remaining: p - a, status };
  });
}

/** 50% needs / 30% wants / 20% savings, summing exactly to income */
export function fiftyThirtyTwenty(income: Cents): { needs: Cents; wants: Cents; savings: Cents } {
  assertNonNegativeCents(income, 'income');
  const [needs = 0, wants = 0, savings = 0] = allocate(income, [50, 30, 20]);
  return { needs, wants, savings };
}

/** income = sum of positive amounts; spending = sum of negative amounts as a positive number; byCategory = spending only, desc (ties by name) */
export function summarizeCashFlow(items: CashFlowInput[]): CashFlowSummary {
  let income = 0;
  let spending = 0;
  const byCat = new Map<string, Cents>();
  for (const item of items) {
    assertCents(item.amount, `amount for ${item.category}`);
    if (item.amount > 0) income += item.amount;
    else if (item.amount < 0) {
      spending -= item.amount;
      byCat.set(item.category, (byCat.get(item.category) ?? 0) - item.amount);
    }
  }
  const byCategory = [...byCat.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount || (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  return { income, spending, net: income - spending, byCategory };
}

/** assets positive, liabilities (types CREDIT_CARD|LOAN|MORTGAGE) subtracted; balances are given as positive owed amounts for liabilities */
export function netWorth(accounts: { balance: Cents; isLiability: boolean }[]): {
  assets: Cents;
  liabilities: Cents;
  netWorth: Cents;
} {
  let assets = 0;
  let liabilities = 0;
  for (const a of accounts) {
    assertCents(a.balance, 'balance');
    if (a.isLiability) liabilities += a.balance;
    else assets += a.balance;
  }
  return { assets, liabilities, netWorth: assets - liabilities };
}
