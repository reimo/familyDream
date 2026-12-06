import * as finance from '@familydream/finance';
import { DEFAULT_SAVINGS_APR, FundId, type ApprovalRules, type Bucket, type Feature } from '@familydream/schemas';
import type { Tx } from '../db';
import type * as P from '../generated/prisma/client';
import { forbidden, insufficientFunds } from '../lib/errors';

export const BUCKETS: Bucket[] = ['SPEND', 'SAVE', 'GIVE', 'INVEST'];
export const FUND_IDS = FundId.options;
export type FundIdT = (typeof FUND_IDS)[number];
export const ALL_FEATURES: Feature[] = ['save', 'borrow', 'invest', 'budget', 'chores', 'learn', 'give'];

/** defaults for members without ChildSettings (parents) */
export const PARENT_DEFAULTS = { loanLimitCents: 50_000, loanApr: 0.08 } as const;
export const LATE_FEE_CENTS = 100;

export type UserWithSettings = P.User & { settings: P.ChildSettings | null };

export interface MemberConfig {
  userId: string;
  isChild: boolean;
  allowanceCents: number;
  allowanceSavePercent: number;
  savingsApr: number;
  loanLimitCents: number;
  loanApr: number;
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
    loanLimitCents: s?.loanLimitCents ?? PARENT_DEFAULTS.loanLimitCents,
    loanApr: s?.loanApr ?? PARENT_DEFAULTS.loanApr,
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
  return tx.user.findUniqueOrThrow({ where: { id: userId }, include: { settings: true } });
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
}

export async function assertFunds(tx: Tx, userId: string, bucket: Bucket, amount: number): Promise<void> {
  if ((await balanceOf(tx, userId, bucket)) < amount) throw insufficientFunds(`Not enough money in ${bucket.toLowerCase()} for that`);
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

export function money(cents: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
}
