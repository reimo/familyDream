import * as finance from '@familydream/finance';
import { currencyInfo, DEFAULT_SAVINGS_APR, FundId, overCapApr, type ApprovalRules, type Bucket, type Feature } from '@familydream/schemas';
import type { Tx } from '../db';
import type * as P from '../generated/prisma/client';
import { forbidden, insufficientFunds } from '../lib/errors';

export const BUCKETS: Bucket[] = ['SPEND', 'SAVE', 'GIVE', 'INVEST'];
export const FUND_IDS = FundId.options;
export type FundIdT = (typeof FUND_IDS)[number];
export const ALL_FEATURES: Feature[] = ['save', 'borrow', 'invest', 'budget', 'chores', 'learn', 'give'];

/** defaults for members without ChildSettings (parents); amounts in US cents, scaled to the family's currency */
export const PARENT_DEFAULTS = { loanLimitCents: 50_000, loanApr: 0.08 } as const;
/** in US cents, see lateFee */
const LATE_FEE_CENTS = 100;

export type UserWithSettings = P.User & { settings: P.ChildSettings | null; family: Pick<P.Family, 'currency'> };
/** `include` that loads a UserWithSettings */
export const withSettings = { settings: true, family: { select: { currency: true } } } as const;

export interface MemberConfig {
  userId: string;
  isChild: boolean;
  allowanceCents: number;
  allowanceSavePercent: number;
  savingsApr: number;
  savingsCapCents: number | null;
  loanLimitCents: number;
  loanApr: number;
  autopay: boolean;
  matchPercent: number;
  matchCapCents: number;
  cashOut: boolean;
  features: Feature[];
  /** null for parents: their own actions never need approval */
  rules: ApprovalRules | null;
}

export function memberConfig(u: UserWithSettings): MemberConfig {
  const s = u.settings;
  const isChild = u.role === 'CHILD';
  return {
    userId: u.id,
    isChild,
    allowanceCents: s?.allowanceCents ?? 0,
    allowanceSavePercent: s?.allowanceSavePercent ?? 0,
    savingsApr: s?.savingsApr ?? DEFAULT_SAVINGS_APR,
    savingsCapCents: s?.savingsCapCents ?? null,
    loanLimitCents: s?.loanLimitCents ?? finance.scaleAmount(PARENT_DEFAULTS.loanLimitCents, currencyInfo(u.family.currency)),
    loanApr: s?.loanApr ?? PARENT_DEFAULTS.loanApr,
    autopay: s?.autopay ?? true,
    matchPercent: isChild ? (s?.matchPercent ?? 0) : 0,
    matchCapCents: isChild ? (s?.matchCapCents ?? 0) : 0,
    cashOut: isChild && (s?.cashOut ?? false),
    features: s ? (JSON.parse(s.visibleFeatures) as Feature[]) : ALL_FEATURES,
    rules: isChild && s ? (JSON.parse(s.approvalRules) as ApprovalRules) : null,
  };
}

export function requireFeature(cfg: MemberConfig, f: Feature): void {
  if (cfg.isChild && !cfg.features.includes(f)) {
    throw forbidden(`The "${f}" feature is turned off for this player`, 'FEATURE_DISABLED');
  }
}

export async function loadMember(tx: Tx, userId: string): Promise<UserWithSettings> {
  return tx.user.findUniqueOrThrow({ where: { id: userId }, include: withSettings });
}

// ---------------- wallets ----------------

export async function ensureWallets(tx: Tx, userId: string): Promise<Record<Bucket, number>> {
  let rows = await tx.wallet.findMany({ where: { userId } });
  if (rows.length < BUCKETS.length) {
    for (const bucket of BUCKETS) {
      if (!rows.some((r) => r.bucket === bucket)) {
        await tx.wallet.upsert({ where: { userId_bucket: { userId, bucket } }, update: {}, create: { userId, bucket } });
      }
    }
    rows = await tx.wallet.findMany({ where: { userId } });
  }
  const out = { SPEND: 0, SAVE: 0, GIVE: 0, INVEST: 0 } as Record<Bucket, number>;
  for (const r of rows) out[r.bucket as Bucket] = r.balanceCents;
  return out;
}

export async function balanceOf(tx: Tx, userId: string, bucket: Bucket): Promise<number> {
  return (await ensureWallets(tx, userId))[bucket];
}

/** atomically add `delta` to a wallet; refuses to go below zero */
export async function adjustWallet(tx: Tx, userId: string, bucket: Bucket, delta: number): Promise<void> {
  await ensureWallets(tx, userId);
  if (delta === 0) return;
  const where = delta < 0 ? { userId, bucket, balanceCents: { gte: -delta } } : { userId, bucket };
  const { count } = await tx.wallet.updateMany({ where, data: { balanceCents: { increment: delta } } });
  if (count !== 1) throw insufficientFunds(`Not enough money in ${bucket.toLowerCase()} for that`);
  if (bucket === 'SAVE' && delta < 0) await trimGoals(tx, userId);
}

/**
 * Keeps "goals never add up to more than SAVE" true after money leaves SAVE. Money comes out of goals
 * that were already reached first (that is what it was saved for), then out of the newest goal.
 */
async function trimGoals(tx: Tx, userId: string): Promise<void> {
  const [save, goals] = await Promise.all([
    balanceOf(tx, userId, 'SAVE'),
    tx.kidGoal.findMany({ where: { userId, savedCents: { gt: 0 } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }),
  ]);
  let over = goals.reduce((s, g) => s + g.savedCents, 0) - save;
  for (const g of [...goals.filter((x) => x.achievedAt), ...goals.filter((x) => !x.achievedAt)]) {
    if (over <= 0) break;
    const take = Math.min(over, g.savedCents);
    over -= take;
    await tx.kidGoal.update({ where: { id: g.id }, data: { savedCents: g.savedCents - take } });
  }
}

/** throws unless `amount` is in the bucket and not already promised to a waiting request */
export async function assertFunds(tx: Tx, userId: string, bucket: Bucket, amount: number): Promise<void> {
  const balance = await balanceOf(tx, userId, bucket);
  if (balance < amount) throw insufficientFunds(`Not enough money in ${bucket.toLowerCase()} for that`);
  if (balance - (await reserved(tx, userId, bucket)) < amount) {
    throw insufficientFunds(`Some of the money in ${bucket.toLowerCase()} is for a request a grown-up hasn't answered yet`);
  }
}

/** money in a bucket promised to requests a parent hasn't answered, so it can't be used twice */
export async function reserved(tx: Tx, userId: string, bucket: Bucket): Promise<number> {
  const waiting = await tx.virtualTxn.aggregate({ where: { userId, bucket, status: 'PENDING', amountCents: { lt: 0 } }, _sum: { amountCents: true } });
  return Math.abs(waiting._sum.amountCents ?? 0);
}

/** one game month of interest on a SAVE balance */
export function savingsInterest(balance: number, cfg: Pick<MemberConfig, 'savingsApr' | 'savingsCapCents'>): number {
  return balance > 0 ? finance.tieredMonthlyInterest(balance, cfg.savingsApr, cfg.savingsCapCents, overCapApr(cfg.savingsApr)) : 0;
}

export interface TxnData {
  userId: string;
  type: P.VirtualTxn['type'];
  bucket: Bucket;
  toBucket?: Bucket | null;
  amountCents: number;
  category?: string | null;
  memo?: string;
  status: 'PENDING' | 'POSTED' | 'REJECTED';
  gameMonth: number;
  requestedById?: string | null;
  decidedById?: string | null;
  payload?: unknown;
}

export function createTxn(tx: Tx, d: TxnData): Promise<P.VirtualTxn> {
  return tx.virtualTxn.create({
    data: {
      userId: d.userId,
      type: d.type,
      bucket: d.bucket,
      toBucket: d.toBucket ?? null,
      amountCents: d.amountCents,
      category: d.category ?? null,
      memo: d.memo ?? '',
      status: d.status,
      gameMonth: d.gameMonth,
      requestedById: d.requestedById ?? null,
      decidedById: d.decidedById ?? null,
      payload: d.payload === undefined ? null : JSON.stringify(d.payload),
    },
  });
}

export async function addXp(tx: Tx, userId: string, amount: number): Promise<void> {
  if (amount > 0) await tx.user.update({ where: { id: userId }, data: { xp: { increment: amount } } });
}

// ---------------- funds ----------------

const priceCache = new Map<string, number[]>();
/** unit prices (cents) for months 0..month; deterministic per family */
export function fundHistory(fundId: FundIdT, familyId: string, month: number): number[] {
  const key = `${fundId}:${familyId}:${month}`;
  let h = priceCache.get(key);
  if (!h) {
    h = finance.fundPriceHistory(fundId, familyId, month);
    if (priceCache.size > 5000) priceCache.clear();
    priceCache.set(key, h);
  }
  return h;
}
export function fundPrice(fundId: FundIdT, familyId: string, month: number): number {
  const h = fundHistory(fundId, familyId, month);
  return h[h.length - 1] ?? 1000;
}

export const FUND_NAMES: Record<FundIdT, string> = { bond: 'Steady Savings Bond', index: 'Index Garden', rocket: 'Rocket Stocks' };
export function fundName(id: string): string {
  try {
    return finance.getFund(id).name;
  } catch {
    return FUND_NAMES[id as FundIdT] ?? id;
  }
}

// ---------------- credit ----------------

export async function creditFor(tx: Tx, cfg: MemberConfig, month: number): Promise<finance.CreditScoreResult> {
  const [events, loans] = await Promise.all([
    tx.creditEvent.findMany({ where: { userId: cfg.userId }, orderBy: { gameMonth: 'asc' } }),
    tx.loan.findMany({ where: { borrowerId: cfg.userId, status: 'ACTIVE' }, select: { balanceCents: true } }),
  ]);
  return finance.creditScore({
    events: events.map((e) => ({ kind: e.kind as finance.CreditEventKind, month: e.gameMonth })),
    currentMonth: month,
    totalBalance: loans.reduce((s, l) => s + l.balanceCents, 0),
    totalLimit: cfg.loanLimitCents,
  });
}

export function money(cents: number, currency: string): string {
  return finance.formatMoney(cents, currencyInfo(currency));
}

export const lateFee = (currency: string): number => finance.scaleAmount(LATE_FEE_CENTS, currencyInfo(currency));

export async function currencyOf(tx: Tx, familyId: string): Promise<string> {
  return (await tx.family.findUniqueOrThrow({ where: { id: familyId }, select: { currency: true } })).currency;
}
