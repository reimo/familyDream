import type {
  CreditBand,
  CreditEvent,
  CreditFactor,
  CreditFactorKey,
  CreditInput,
  CreditPerks,
  CreditScoreResult,
} from './types';
import { assertCents, assertFiniteNumber, clamp } from './validate';

export const CREDIT_SCORE_MIN = 300;
export const CREDIT_SCORE_MAX = 850;
/** score for someone with no credit history at all */
export const STARTER_CREDIT_SCORE = 650;

export const CREDIT_FACTOR_WEIGHTS: Readonly<Record<CreditFactorKey, number>> = {
  paymentHistory: 0.35,
  utilization: 0.3,
  historyLength: 0.15,
  newCredit: 0.1,
  mix: 0.1,
};

const FACTOR_LABELS: Record<CreditFactorKey, string> = {
  paymentHistory: 'Paying on time',
  utilization: 'How much you owe',
  historyLength: 'How long you have borrowed',
  newCredit: 'New loans',
  mix: 'Credit experience',
};

const TIPS: Record<CreditFactorKey, Record<CreditFactor['impact'], string>> = {
  paymentHistory: {
    positive: 'You pay on time. Lenders love that, keep the streak going!',
    neutral: 'Every on-time payment helps. Try to never miss one.',
    negative: 'Late or missed payments hurt the most. Paying on time is the fastest way back up.',
  },
  utilization: {
    positive: 'You only use a small part of what you could borrow. Nice and safe!',
    neutral: 'Try to keep what you owe under about a third of your limit.',
    negative: 'You owe a lot compared with your limit. Paying it down will lift your score.',
  },
  historyLength: {
    positive: 'You have a long track record. Time is on your side!',
    neutral: 'Your history is still growing. Older accounts help over time.',
    negative: 'Your credit history is brand new. It gets better just by waiting and paying on time.',
  },
  newCredit: {
    positive: 'You have not opened lots of new loans lately. Calm and steady!',
    neutral: 'You opened a new loan recently. That is okay, just do not open too many at once.',
    negative: 'Lots of new loans in a short time looks risky. Give it a few months.',
  },
  mix: {
    positive: 'You have paid off a loan and handle an active one. Great experience!',
    neutral: 'Paying a loan all the way off shows lenders you finish what you start.',
    negative: 'You do not have much borrowing experience yet. That will come with time.',
  },
};

/** score each payment kind: on time is perfect, late is bad, missed is worst */
const PAYMENT_SCORES = { PAYMENT_ON_TIME: 1, PAYMENT_LATE: 0.3, PAYMENT_MISSED: 0 } as const;
/** pseudo-payments that pull a thin history toward an average value */
const PRIOR_WEIGHT = 2;
const PRIOR_VALUE = 0.7;

function isPayment(e: CreditEvent): e is CreditEvent & { kind: keyof typeof PAYMENT_SCORES } {
  return e.kind in PAYMENT_SCORES;
}

function impactOf(value: number): CreditFactor['impact'] {
  if (value >= 0.75) return 'positive';
  if (value >= 0.5) return 'neutral';
  return 'negative';
}

/**
 * Payment history (0..1): recency-weighted average of payment scores with a small prior,
 * plus a bonus for the current run of on-time payments. Recent payments count up to 2x
 * as much as very old ones ("recency matters a little").
 */
function paymentHistoryValue(events: CreditEvent[], currentMonth: number): number {
  const payments = events.filter(isPayment).sort((a, b) => a.month - b.month);
  let weighted = PRIOR_WEIGHT * PRIOR_VALUE;
  let weights = PRIOR_WEIGHT;
  for (const p of payments) {
    const age = Math.max(0, currentMonth - p.month);
    const w = 0.5 + 0.5 * Math.exp(-age / 24);
    weighted += w * PAYMENT_SCORES[p.kind];
    weights += w;
  }
  let streak = 0;
  for (let k = payments.length - 1; k >= 0 && payments[k]!.kind === 'PAYMENT_ON_TIME'; k--) streak++;
  const streakBonus = Math.min(0.1, streak * 0.01);
  return clamp(weighted / weights + streakBonus, 0, 1);
}

/** utilization (0..1): <=10% is perfect, 30% still good, 100%+ is poor. */
function utilizationValue(totalBalance: number, totalLimit: number): number {
  if (totalLimit <= 0) return totalBalance <= 0 ? 0.85 : 0.1;
  const u = Math.max(0, totalBalance) / totalLimit;
  if (u <= 0.1) return 1;
  if (u <= 0.3) return 1 - (u - 0.1) * 0.5; // 1.0 -> 0.9
  if (u <= 1) return 0.9 - ((u - 0.3) / 0.7) * 0.8; // 0.9 -> 0.1
  return 0;
}

/** history length (0..1): months since the first LOAN_OPENED; full marks at 48 months. */
function historyLengthValue(events: CreditEvent[], currentMonth: number): number {
  const opened = events.filter((e) => e.kind === 'LOAN_OPENED');
  if (opened.length === 0) return 0.2;
  const first = Math.min(...opened.map((e) => e.month));
  const age = Math.max(0, currentMonth - first);
  return 0.2 + 0.8 * Math.min(1, age / 48);
}

/** new credit (0..1): loans opened in the last 6 months each knock it down. */
function newCreditValue(events: CreditEvent[], currentMonth: number): number {
  const recent = events.filter((e) => e.kind === 'LOAN_OPENED' && currentMonth - e.month < 6).length;
  return [1, 0.7, 0.4][recent] ?? 0.1;
}

/** mix (0..1): has both paid-off (closed) and active (open) history. */
function mixValue(events: CreditEvent[]): number {
  const opened = events.filter((e) => e.kind === 'LOAN_OPENED').length;
  const closed = events.filter((e) => e.kind === 'LOAN_CLOSED').length;
  const hasPaidOff = closed > 0;
  const hasActive = opened > closed;
  if (hasPaidOff && hasActive) return 1;
  if (hasPaidOff || hasActive) return 0.6;
  return 0.4;
}

/**
 * Kid-friendly FICO-style score, 300..850 integer.
 * score = 300 + 550 * Σ(weight × factorValue). Events after currentMonth are ignored.
 * With no (relevant) events at all the starter score 650 is returned (factors are still reported).
 */
export function creditScore(input: CreditInput): CreditScoreResult {
  const { currentMonth, totalBalance, totalLimit } = input;
  assertFiniteNumber(currentMonth, 'currentMonth');
  assertCents(totalBalance, 'totalBalance');
  assertCents(totalLimit, 'totalLimit');
  const events = (input.events ?? []).filter((e) => e.month <= currentMonth);

  const values: Record<CreditFactorKey, number> = {
    paymentHistory: paymentHistoryValue(events, currentMonth),
    utilization: utilizationValue(totalBalance, totalLimit),
    historyLength: historyLengthValue(events, currentMonth),
    newCredit: newCreditValue(events, currentMonth),
    mix: mixValue(events),
  };

  const factors: CreditFactor[] = (Object.keys(CREDIT_FACTOR_WEIGHTS) as CreditFactorKey[]).map((key) => {
    const value = Math.round(values[key] * 1000) / 1000;
    const impact = impactOf(value);
    return { key, label: FACTOR_LABELS[key], weight: CREDIT_FACTOR_WEIGHTS[key], value, impact, tip: TIPS[key][impact] };
  });

  let score: number;
  if (events.length === 0) {
    score = STARTER_CREDIT_SCORE;
  } else {
    const total = factors.reduce((sum, f) => sum + f.weight * values[f.key], 0);
    score = Math.round(CREDIT_SCORE_MIN + (CREDIT_SCORE_MAX - CREDIT_SCORE_MIN) * total);
    score = clamp(score, CREDIT_SCORE_MIN, CREDIT_SCORE_MAX);
  }
  return { score, band: creditBand(score), factors };
}

/** <580 Poor, 580-669 Fair, 670-739 Good, 740-799 Very Good, 800+ Excellent */
export function creditBand(score: number): CreditBand {
  assertFiniteNumber(score, 'score');
  if (score >= 800) return 'Excellent';
  if (score >= 740) return 'Very Good';
  if (score >= 670) return 'Good';
  if (score >= 580) return 'Fair';
  return 'Poor';
}

const PERKS: Record<CreditBand, CreditPerks> = {
  Poor: { limitMultiplier: 0.5, aprDiscount: 0, label: 'Smaller loan limit until your score grows' },
  Fair: { limitMultiplier: 1, aprDiscount: 0, label: 'Standard loan limit' },
  Good: { limitMultiplier: 1.15, aprDiscount: 0.01, label: 'Bigger limit and 1% off interest' },
  'Very Good': { limitMultiplier: 1.3, aprDiscount: 0.025, label: 'Much bigger limit and 2.5% off interest' },
  Excellent: { limitMultiplier: 1.5, aprDiscount: 0.05, label: 'Top limit and 5% off interest' },
};

/**
 * Perks by band (step function, never decreasing with score):
 * Poor 0.5x/0%, Fair 1x/0% (the 650 starter keeps the parent's limit), Good 1.15x/1%,
 * Very Good 1.3x/2.5%, Excellent 1.5x/5%. Callers apply aprDiscount as max(0, apr - aprDiscount).
 */
export function creditPerks(score: number): CreditPerks {
  return { ...PERKS[creditBand(score)] };
}
