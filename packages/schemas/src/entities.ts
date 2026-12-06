import { z } from 'zod';

/** integer cents */
export const Cents = z.number().int();

// ---------------- family & users ----------------
export const Role = z.enum(['PARENT', 'CHILD']);
export type Role = z.infer<typeof Role>;

export const AgeBand = z.enum(['6-9', '10-13', '14+', 'adult']);
export type AgeBand = z.infer<typeof AgeBand>;

export const Feature = z.enum(['save', 'borrow', 'invest', 'budget', 'chores', 'learn', 'give']);
export type Feature = z.infer<typeof Feature>;

export const GameClockMode = z.enum(['DAILY', 'HOURLY', 'MANUAL']);
export type GameClockMode = z.infer<typeof GameClockMode>;

export const User = z.object({
  id: z.string(),
  familyId: z.string(),
  role: Role,
  displayName: z.string(),
  avatar: z.string(), // an emoji
  birthYear: z.number().int().nullable(),
  ageBand: AgeBand,
  email: z.string().nullable(),
});
export type User = z.infer<typeof User>;

export const Family = z.object({
  id: z.string(),
  name: z.string(),
  currency: z.string(), // ISO 4217, e.g. USD
  joinCode: z.string(), // short code kids use with their PIN, e.g. RIVERA
  gameClockMode: GameClockMode,
  gameMonth: z.number().int(),
});
export type Family = z.infer<typeof Family>;

export const ApprovalRules = z.object({
  /** spends above this need approval; null = never */
  spendOverCents: Cents.nullable(),
  loans: z.boolean(),
  investments: z.boolean(),
  /** moving money out of SAVE */
  withdrawals: z.boolean(),
});
export type ApprovalRules = z.infer<typeof ApprovalRules>;

export const ChildSettings = z.object({
  userId: z.string(),
  visibleFeatures: z.array(Feature),
  approvalRules: ApprovalRules,
  allowanceCents: Cents, // paid every game month into SPEND/SAVE split
  allowanceSavePercent: z.number().min(0).max(1), // portion auto-moved to SAVE
  savingsApr: z.number().min(0).max(1),
  loanLimitCents: Cents,
  loanApr: z.number().min(0).max(1),
});
export type ChildSettings = z.infer<typeof ChildSettings>;

export const Member = User.extend({ settings: ChildSettings.nullable() });
export type Member = z.infer<typeof Member>;

// ---------------- real money (parents only) ----------------
export const AccountType = z.enum(['CHECKING', 'SAVINGS', 'CREDIT_CARD', 'LOAN', 'MORTGAGE', 'INVESTMENT', 'PROPERTY', 'CASH']);
export type AccountType = z.infer<typeof AccountType>;
export const LIABILITY_TYPES: AccountType[] = ['CREDIT_CARD', 'LOAN', 'MORTGAGE'];

export const DataSource = z.enum(['MANUAL', 'LINKED']);

export const FinancialAccount = z.object({
  id: z.string(),
  type: AccountType,
  name: z.string(),
  institution: z.string().nullable(),
  /** for liabilities: positive = amount owed */
  balanceCents: Cents,
  apr: z.number().nullable(),
  minPaymentCents: Cents.nullable(),
  creditLimitCents: Cents.nullable(),
  source: DataSource,
  updatedAt: z.string(),
});
export type FinancialAccount = z.infer<typeof FinancialAccount>;
export const AccountInput = FinancialAccount.omit({ id: true, source: true, updatedAt: true });
export type AccountInput = z.infer<typeof AccountInput>;

export const TxnCategory = z.enum([
  'Income', 'Housing', 'Utilities', 'Groceries', 'Dining', 'Transport', 'Health',
  'Kids', 'Entertainment', 'Shopping', 'Debt Payment', 'Savings', 'Other',
]);
export type TxnCategory = z.infer<typeof TxnCategory>;

export const Transaction = z.object({
  id: z.string(),
  accountId: z.string(),
  date: z.string(), // YYYY-MM-DD
  /** positive = money in, negative = money out */
  amountCents: Cents,
  category: TxnCategory,
  description: z.string(),
  source: DataSource,
});
export type Transaction = z.infer<typeof Transaction>;
export const TransactionInput = Transaction.omit({ id: true, source: true });
export type TransactionInput = z.infer<typeof TransactionInput>;

export const SavingsGoal = z.object({
  id: z.string(),
  name: z.string(),
  emoji: z.string(),
  targetCents: Cents,
  savedCents: Cents,
  targetDate: z.string().nullable(),
  linkedAccountId: z.string().nullable(),
});
export type SavingsGoal = z.infer<typeof SavingsGoal>;
export const GoalInput = SavingsGoal.omit({ id: true });
export type GoalInput = z.infer<typeof GoalInput>;

export const RealDashboard = z.object({
  assetsCents: Cents,
  liabilitiesCents: Cents,
  netWorthCents: Cents,
  /** current calendar month */
  monthIncomeCents: Cents,
  monthSpendingCents: Cents,
  spendingByCategory: z.array(z.object({ category: z.string(), amount: Cents })),
  /** last 6 months, oldest first */
  cashFlowHistory: z.array(z.object({ month: z.string(), income: Cents, spending: Cents })),
  accounts: z.array(FinancialAccount),
  goals: z.array(SavingsGoal),
  recentTransactions: z.array(Transaction),
});
export type RealDashboard = z.infer<typeof RealDashboard>;

// ---------------- virtual money (game) ----------------
export const Bucket = z.enum(['SPEND', 'SAVE', 'GIVE', 'INVEST']);
export type Bucket = z.infer<typeof Bucket>;

export const Wallet = z.object({ bucket: Bucket, balanceCents: Cents });
export type Wallet = z.infer<typeof Wallet>;

export const VirtualTxnType = z.enum([
  'ALLOWANCE', 'CHORE', 'REWARD', 'TRANSFER', 'SPEND', 'GIVE', 'INTEREST',
  'LOAN_DISBURSE', 'LOAN_PAYMENT', 'INVEST_BUY', 'INVEST_SELL',
]);
export type VirtualTxnType = z.infer<typeof VirtualTxnType>;
export const TxnStatus = z.enum(['PENDING', 'POSTED', 'REJECTED']);
export type TxnStatus = z.infer<typeof TxnStatus>;

export const VirtualTxn = z.object({
  id: z.string(),
  userId: z.string(),
  type: VirtualTxnType,
  /** bucket affected; for TRANSFER the source bucket */
  bucket: Bucket,
  toBucket: Bucket.nullable(),
  /** signed: positive into `bucket`, negative out of it. TRANSFER is negative (out of bucket) */
  amountCents: Cents,
  category: z.string().nullable(),
  memo: z.string(),
  status: TxnStatus,
  gameMonth: z.number().int(),
  createdAt: z.string(),
});
export type VirtualTxn = z.infer<typeof VirtualTxn>;

export const ChoreStatus = z.enum(['OPEN', 'DONE', 'PAID']);
export const Chore = z.object({
  id: z.string(),
  assigneeId: z.string(),
  title: z.string(),
  emoji: z.string(),
  rewardCents: Cents,
  recurring: z.boolean(), // reopens each game month after being paid
  status: ChoreStatus,
});
export type Chore = z.infer<typeof Chore>;

export const LoanStatus = z.enum(['REQUESTED', 'ACTIVE', 'PAID_OFF', 'REJECTED']);
export const LoanPayment = z.object({
  dueMonth: z.number().int(),
  amountDueCents: Cents,
  paidCents: Cents,
  status: z.enum(['UPCOMING', 'PAID_ON_TIME', 'PAID_LATE', 'MISSED']),
});
export const Loan = z.object({
  id: z.string(),
  borrowerId: z.string(),
  purpose: z.string(),
  principalCents: Cents,
  apr: z.number(),
  termMonths: z.number().int(),
  monthlyPaymentCents: Cents,
  balanceCents: Cents,
  status: LoanStatus,
  createdMonth: z.number().int(),
  payments: z.array(LoanPayment),
});
export type Loan = z.infer<typeof Loan>;

export const CreditScore = z.object({
  score: z.number().int(),
  band: z.enum(['Poor', 'Fair', 'Good', 'Very Good', 'Excellent']),
  factors: z.array(z.object({
    key: z.string(), label: z.string(), weight: z.number(), value: z.number(),
    impact: z.enum(['positive', 'neutral', 'negative']), tip: z.string(),
  })),
  /** score at end of each of the last up-to-12 game months, oldest first */
  history: z.array(z.object({ month: z.number().int(), score: z.number().int() })),
});
export type CreditScore = z.infer<typeof CreditScore>;

export const FundId = z.enum(['bond', 'index', 'rocket']);
export const Holding = z.object({
  fundId: FundId,
  units: z.number(),
  costBasisCents: Cents,
  valueCents: Cents,
});
export type Holding = z.infer<typeof Holding>;
export const FundQuote = z.object({
  fundId: FundId,
  priceCents: Cents,
  /** prices for game months 0..current */
  history: z.array(Cents),
});
export type FundQuote = z.infer<typeof FundQuote>;

export const BudgetPlan = z.object({
  gameMonth: z.number().int(),
  items: z.array(z.object({ category: z.string(), plannedCents: Cents })),
});
export type BudgetPlan = z.infer<typeof BudgetPlan>;

export const XpState = z.object({
  xp: z.number().int(),
  level: z.number().int(),
  levelName: z.string(),
  /** xp earned in current level / xp needed for next */
  intoLevel: z.number().int(),
  levelSize: z.number().int(),
});
export type XpState = z.infer<typeof XpState>;

export const AchievementState = z.object({ id: z.string(), unlockedAt: z.string().nullable() });
export type AchievementState = z.infer<typeof AchievementState>;

export const GameOverview = z.object({
  member: Member,
  gameMonth: z.number().int(),
  wallets: z.array(Wallet),
  totalCents: Cents,
  savingsApr: z.number(),
  /** interest earned in SAVE over all time */
  interestEarnedCents: Cents,
  /** SAVE balance at end of each game month, oldest first (for charts) */
  saveHistory: z.array(z.object({ month: z.number().int(), balance: Cents })),
  xp: XpState,
  credit: CreditScore,
  loans: z.array(Loan),
  holdings: z.array(Holding),
  pendingCount: z.number().int(),
  recentTxns: z.array(VirtualTxn),
  newAchievements: z.array(z.string()), // ids unlocked since last overview read
});
export type GameOverview = z.infer<typeof GameOverview>;

export const ApprovalKind = z.enum(['TXN', 'LOAN', 'CHORE']);
export const ApprovalItem = z.object({
  id: z.string(), // the txn/loan/chore id
  kind: ApprovalKind,
  requester: z.object({ id: z.string(), displayName: z.string(), avatar: z.string() }),
  title: z.string(), // e.g. "Spend $12.00 on Toys"
  amountCents: Cents,
  memo: z.string(),
  createdAt: z.string(),
});
export type ApprovalItem = z.infer<typeof ApprovalItem>;

// ---------------- learn ----------------
export const LessonProgress = z.object({
  lessonId: z.string(),
  completedAt: z.string(),
  quizScore: z.number().min(0).max(1),
});
export type LessonProgress = z.infer<typeof LessonProgress>;

// ---------------- auth ----------------
export const AuthResponse = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  user: User,
  family: Family,
});
export type AuthResponse = z.infer<typeof AuthResponse>;

export const Ok = z.object({ ok: z.literal(true) });
export const ApiError = z.object({ error: z.string(), message: z.string() });
export type ApiError = z.infer<typeof ApiError>;

/** categories offered when a kid spends play money (also used for budgets) */
export const KID_SPEND_CATEGORIES = ['Toys', 'Games', 'Snacks', 'Books', 'Clothes', 'Outings', 'Gifts', 'Other'] as const;
/** demo / defaults used by the API when a member has no ChildSettings (parents) */
export const DEFAULT_SAVINGS_APR = 0.05;

// ---------------- batch 2: notifications, kid goals, loan quote, import ----------------
export const NotificationKind = z.enum([
  'APPROVAL_NEEDED', 'REQUEST_APPROVED', 'REQUEST_DECLINED', 'LOAN_PAYMENT_MISSED',
  'ACHIEVEMENT', 'CHORE_PAID', 'REWARD', 'GOAL_REACHED', 'SYSTEM',
]);
export type NotificationKind = z.infer<typeof NotificationKind>;
export const Notification = z.object({
  id: z.string(),
  kind: NotificationKind,
  title: z.string(),
  body: z.string(),
  /** in-app route to open, e.g. "/family/approvals" or "/play/borrow" */
  link: z.string().nullable(),
  createdAt: z.string(),
  readAt: z.string().nullable(),
});
export type Notification = z.infer<typeof Notification>;

export const KidGoal = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  emoji: z.string(),
  targetCents: Cents,
  /** current SAVE balance counted toward the goal (capped at target) */
  progressCents: Cents,
  /** game months to reach the target at the recent saving pace + interest; null if not reachable in 10 years */
  monthsToGo: z.number().int().nullable(),
  achievedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type KidGoal = z.infer<typeof KidGoal>;

export const LoanQuote = z.object({
  /** biggest loan principal allowed right now */
  maxPrincipalCents: Cents,
  /** APR offered after the credit-score discount */
  apr: z.number(),
  baseApr: z.number(),
  aprDiscount: z.number(),
  limitMultiplier: z.number(),
  creditScore: z.number().int(),
  creditBand: z.string(),
  perksLabel: z.string(),
  /** true if loans need a parent's approval for this member */
  needsApproval: z.boolean(),
});
export type LoanQuote = z.infer<typeof LoanQuote>;

export const ImportRow = z.object({
  line: z.number().int(),
  date: z.string(),
  description: z.string(),
  amountCents: Cents,
  category: TxnCategory,
  /** 'new' will be imported, 'duplicate' already exists, 'error' could not be parsed */
  status: z.enum(['new', 'duplicate', 'error']),
  message: z.string().nullable(),
});
export type ImportRow = z.infer<typeof ImportRow>;
export const ImportResult = z.object({
  dryRun: z.boolean(),
  imported: z.number().int(),
  duplicates: z.number().int(),
  errors: z.number().int(),
  rows: z.array(ImportRow),
});
export type ImportResult = z.infer<typeof ImportResult>;
