/** Integer number of cents. Always whole numbers. */
export type Cents = number;

// ---------- interest ----------
export interface CompoundInput {
  principal: Cents;
  annualRate: number;
  years: number;
  /** compounding periods per year, e.g. 12 = monthly, 1 = yearly, 365 = daily */
  periodsPerYear: number;
  /** added at the END of every period (optional) */
  contributionPerPeriod?: Cents;
}
export interface GrowthPoint {
  /** month index starting at 0 */
  month: number;
  year: number;
  /** balance with simple interest (no contributions compound) */
  simple: Cents;
  /** balance with compound interest */
  compound: Cents;
  /** principal + contributions so far, no interest */
  contributed: Cents;
}

// ---------- amortization / debt ----------
export interface AmortizationRow {
  month: number; // 1-based
  payment: Cents;
  interest: Cents;
  principal: Cents;
  balance: Cents; // after payment
}
export interface PayoffResult {
  months: number;
  totalInterest: Cents;
  totalPaid: Cents;
  schedule: AmortizationRow[];
  /** true if payment never covers interest or maxMonths reached */
  neverPaysOff: boolean;
}
export interface DebtInput {
  id: string;
  name: string;
  balance: Cents;
  annualRate: number;
  minPayment: Cents;
}
export type PayoffStrategy = 'avalanche' | 'snowball';
export interface DebtPlanResult {
  strategy: PayoffStrategy;
  months: number;
  totalInterest: Cents;
  /** debt ids in the order they get paid off */
  payoffOrder: { id: string; name: string; paidOffMonth: number }[];
  /** total remaining balance at end of each month (index 0 = start) */
  timeline: Cents[];
  neverPaysOff: boolean;
}

// ---------- credit ----------
export type CreditEventKind =
  | 'PAYMENT_ON_TIME'
  | 'PAYMENT_LATE'
  | 'PAYMENT_MISSED'
  | 'LOAN_OPENED'
  | 'LOAN_CLOSED';
export interface CreditEvent {
  kind: CreditEventKind;
  /** game month the event happened in */
  month: number;
}
export interface CreditInput {
  events: CreditEvent[];
  currentMonth: number;
  /** current owed across open loans */
  totalBalance: Cents;
  /** credit limit available (loan limit) */
  totalLimit: Cents;
}
export type CreditFactorKey = 'paymentHistory' | 'utilization' | 'historyLength' | 'newCredit' | 'mix';
export interface CreditFactor {
  key: CreditFactorKey;
  label: string;
  /** 0.35, 0.30, 0.15, 0.10, 0.10 */
  weight: number;
  /** 0..1, 1 = best */
  value: number;
  impact: 'positive' | 'neutral' | 'negative';
  /** short kid-friendly explanation */
  tip: string;
}
export type CreditBand = 'Poor' | 'Fair' | 'Good' | 'Very Good' | 'Excellent';
export interface CreditScoreResult {
  /** 300..850 integer. No history at all → 650 starter score */
  score: number;
  band: CreditBand;
  factors: CreditFactor[];
}
export interface CreditPerks {
  /** multiplier applied to the parent-set loan limit (0.5..1.5) */
  limitMultiplier: number;
  /** subtracted from the parent-set loan APR (0..0.05), never below 0 */
  aprDiscount: number;
  label: string;
}

// ---------- investing ----------
export type RiskLevel = 'low' | 'medium' | 'high';
export interface Fund {
  id: 'bond' | 'index' | 'rocket';
  name: string;
  emoji: string;
  risk: RiskLevel;
  /** expected annual return, e.g. 0.03 */
  expectedAnnualReturn: number;
  /** annualised volatility (std dev), e.g. 0.04 */
  volatility: number;
  description: string;
}
export interface FanPoint {
  month: number;
  p10: Cents;
  p50: Cents;
  p90: Cents;
}

// ---------- budget ----------
export interface CategoryAmount {
  category: string;
  amount: Cents;
}
export interface BudgetRow {
  category: string;
  planned: Cents;
  actual: Cents;
  /** planned - actual (negative = over budget) */
  remaining: Cents;
  status: 'under' | 'near' | 'over';
}
export interface CashFlowInput {
  /** positive = money in, negative = money out */
  amount: Cents;
  category: string;
}
export interface CashFlowSummary {
  income: Cents;
  spending: Cents; // positive number
  net: Cents;
  byCategory: CategoryAmount[]; // spending only, positive, sorted desc
}
