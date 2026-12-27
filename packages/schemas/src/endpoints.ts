import { z } from 'zod';
import { CURRENCY_CODES } from './currency';
import * as E from './entities';

/**
 * The API contract. The server registers one route per entry (validating `body`/`query`
 * and serializing `response`); the app calls them through `createApiClient`.
 * `auth`: 'public' | 'any' (parent or child) | 'parent'.
 * Path params use `:name` and are passed via `params`.
 */
type Auth = 'public' | 'any' | 'parent';
export interface EndpointDef {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  auth: Auth;
  body?: z.ZodType;
  query?: z.ZodType;
  response: z.ZodType;
}
const ep = <T extends EndpointDef>(d: T) => d;

const UserIdQuery = z.object({ userId: z.string().optional() }); // parent may view a child

const Name = z.string().trim().min(1, 'Please enter a name').max(40, 'Keep it under 40 characters');
const Avatar = z.string().trim().min(1).max(16);
const Password = z.string().min(8, 'Use at least 8 characters').max(200);
export const Pin = z.string().regex(/^\d{4}$/, 'PIN must be 4 digits');
export const SignupInput = z.object({
  familyName: z.string().trim().min(1, 'Please name your family').max(60),
  displayName: Name,
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: Password,
  avatar: Avatar.default('🙂'),
  currency: z.enum(CURRENCY_CODES, 'Pick a currency from the list').default('USD'),
});
export const AddChildInput = z.object({
  displayName: Name,
  /** kids aged 4–18 */
  birthYear: z.number().int().min(1900).max(2200),
  avatar: Avatar,
  pin: Pin,
});
export const AddParentInput = z.object({ displayName: Name, email: z.string().trim().toLowerCase().email('Enter a valid email'), password: Password, avatar: Avatar });

const ChoreInput = z.object({
  assigneeId: z.string(),
  title: z.string().trim().min(1, 'Name the chore').max(60),
  emoji: Avatar,
  rewardCents: E.Cents.min(0),
  recurring: z.boolean(),
});
const StoreItemInput = z.object({
  title: z.string().trim().min(1, 'Name the reward').max(60),
  emoji: Avatar,
  priceCents: E.Cents.positive('Give it a price').max(100_000_00),
});
const isTimeZone = (tz: string) => {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
};
const DeviceToken = z.string().min(20).max(200);

export const endpoints = {
  config: ep({ method: 'GET', path: '/config', auth: 'public', response: E.AppConfig }),

  // ---------- auth ----------
  login: ep({ method: 'POST', path: '/auth/login', auth: 'public',
    body: z.object({ email: z.string().email(), password: z.string().min(1) }), response: E.AuthResponse }),
  familyProfiles: ep({ method: 'GET', path: '/auth/family/:code', auth: 'public',
    response: E.KidProfiles }),
  /** kid profiles for a device that signed in before; 401 DEVICE_UNKNOWN when a parent removed it */
  deviceProfiles: ep({ method: 'POST', path: '/auth/device', auth: 'public', body: z.object({ deviceToken: DeviceToken }), response: E.KidProfiles }),
  pinLogin: ep({ method: 'POST', path: '/auth/pin', auth: 'public',
    body: z.object({ familyCode: z.string().max(40).optional(), deviceToken: DeviceToken.optional(), userId: z.string(), pin: z.string().regex(/^\d{4,6}$/) }), response: E.AuthResponse }),
  /** create a new family with its first parent; returns a signed-in session */
  signup: ep({ method: 'POST', path: '/auth/signup', auth: 'public', body: SignupInput, response: E.AuthResponse }),
  /** always answers ok (no account enumeration); emails a single-use reset link if the parent exists */
  requestPasswordReset: ep({ method: 'POST', path: '/auth/password/forgot', auth: 'public',
    body: z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email') }), response: E.Ok }),
  resetPassword: ep({ method: 'POST', path: '/auth/password/reset', auth: 'public',
    body: z.object({ token: z.string().min(20).max(200), password: Password }), response: E.Ok }),
  refresh: ep({ method: 'POST', path: '/auth/refresh', auth: 'public',
    body: z.object({ refreshToken: z.string() }), response: E.AuthResponse }),
  logout: ep({ method: 'POST', path: '/auth/logout', auth: 'any',
    body: z.object({ refreshToken: z.string() }), response: E.Ok }),
  me: ep({ method: 'GET', path: '/me', auth: 'any',
    response: z.object({ user: E.User, family: E.Family, settings: E.ChildSettings.nullable() }) }),

  // ---------- account (self) ----------
  changePassword: ep({ method: 'POST', path: '/account/password', auth: 'parent',
    body: z.object({ currentPassword: z.string().min(1), newPassword: Password }), response: E.Ok }),
  /** kids may change their avatar only; displayName is ignored for kids */
  updateProfile: ep({ method: 'PATCH', path: '/account/profile', auth: 'any',
    body: z.object({ displayName: Name.optional(), avatar: Avatar.optional() }), response: E.User }),

  // ---------- notifications ----------
  notifications: ep({ method: 'GET', path: '/notifications', auth: 'any',
    query: z.object({ unreadOnly: z.enum(['true', 'false']).optional() }),
    response: z.object({ items: z.array(E.Notification), unread: z.number().int() }) }),
  markNotificationsRead: ep({ method: 'POST', path: '/notifications/read', auth: 'any',
    body: z.object({ ids: z.array(z.string()).max(200).optional() }), response: E.Ok }),

  // ---------- family (parent) ----------
  family: ep({ method: 'GET', path: '/family', auth: 'any',
    response: z.object({ family: E.Family, members: z.array(E.Member) }) }),
  updateChildSettings: ep({ method: 'PATCH', path: '/family/children/:id/settings', auth: 'parent',
    body: E.ChildSettings.omit({ userId: true }).partial(), response: E.ChildSettings }),
  setClock: ep({ method: 'POST', path: '/family/clock', auth: 'parent',
    body: z.object({ mode: E.GameClockMode }), response: E.Family }),
  /** weekday allowance is paid on while the clock is WEEKLY; `timeZone` says where that day is */
  setAllowanceDay: ep({ method: 'POST', path: '/family/allowance-day', auth: 'parent',
    body: z.object({ day: E.Weekday.nullable(), timeZone: z.string().max(64).refine(isTimeZone, 'Unknown time zone') }), response: E.Family }),
  /** the result of the last daily check */
  balanceCheck: ep({ method: 'GET', path: '/family/balance-check', auth: 'parent', response: E.BalanceCheck }),
  runBalanceCheck: ep({ method: 'POST', path: '/family/balance-check', auth: 'parent', response: E.BalanceCheck }),
  advanceMonth: ep({ method: 'POST', path: '/family/advance', auth: 'parent',
    body: z.object({ months: z.number().int().min(1).max(12).default(1) }), response: E.Family }),
  addChild: ep({ method: 'POST', path: '/family/children', auth: 'parent', body: AddChildInput, response: E.Member }),
  addParent: ep({ method: 'POST', path: '/family/parents', auth: 'parent', body: AddParentInput, response: E.Member }),
  updateMember: ep({ method: 'PATCH', path: '/family/members/:id', auth: 'parent',
    body: z.object({ displayName: Name.optional(), avatar: Avatar.optional(), birthYear: z.number().int().min(1900).max(2200).optional() }), response: E.Member }),
  removeMember: ep({ method: 'DELETE', path: '/family/members/:id', auth: 'parent', response: E.Ok }),
  /** permanently deletes the family and every member's data; requires the caller's password */
  deleteFamily: ep({ method: 'POST', path: '/family/delete', auth: 'parent',
    body: z.object({ password: z.string().min(1), confirmName: z.string() }), response: E.Ok }),
  exportFamily: ep({ method: 'GET', path: '/family/export', auth: 'parent',
    response: z.object({ exportedAt: z.string(), version: z.literal(1), data: z.record(z.string(), z.unknown()) }) }),
  setChildPin: ep({ method: 'PUT', path: '/family/children/:id/pin', auth: 'parent', body: z.object({ pin: Pin }), response: E.Ok }),
  /** clear a kid's PIN lockout after too many wrong tries */
  unlockChild: ep({ method: 'POST', path: '/family/children/:id/unlock', auth: 'parent', response: E.Ok }),
  /** replace the family code; devices that already signed in keep working */
  rotateFamilyCode: ep({ method: 'POST', path: '/family/code', auth: 'parent', response: E.Family }),
  listDevices: ep({ method: 'GET', path: '/family/devices', auth: 'parent', response: z.array(E.TrustedDevice) }),
  removeDevice: ep({ method: 'DELETE', path: '/family/devices/:id', auth: 'parent', response: E.Ok }),
  checkIn: ep({ method: 'GET', path: '/family/checkin', auth: 'parent', response: E.CheckIn }),
  completeCheckIn: ep({ method: 'POST', path: '/family/checkin', auth: 'parent', response: E.Family }),

  // ---------- real money (parent only) ----------
  realDashboard: ep({ method: 'GET', path: '/real/dashboard', auth: 'parent', response: E.RealDashboard }),
  listAccounts: ep({ method: 'GET', path: '/real/accounts', auth: 'parent', response: z.array(E.FinancialAccount) }),
  createAccount: ep({ method: 'POST', path: '/real/accounts', auth: 'parent', body: E.AccountInput, response: E.FinancialAccount }),
  updateAccount: ep({ method: 'PATCH', path: '/real/accounts/:id', auth: 'parent', body: E.AccountInput.partial(), response: E.FinancialAccount }),
  deleteAccount: ep({ method: 'DELETE', path: '/real/accounts/:id', auth: 'parent', response: E.Ok }),
  listTransactions: ep({ method: 'GET', path: '/real/transactions', auth: 'parent',
    query: z.object({ accountId: z.string().optional(), limit: z.coerce.number().int().max(500).optional() }), response: z.array(E.Transaction) }),
  createTransaction: ep({ method: 'POST', path: '/real/transactions', auth: 'parent', body: E.TransactionInput, response: E.Transaction }),
  updateTransaction: ep({ method: 'PATCH', path: '/real/transactions/:id', auth: 'parent', body: E.TransactionInput.partial(), response: E.Transaction }),
  importTransactions: ep({ method: 'POST', path: '/real/transactions/import', auth: 'parent',
    body: z.object({ accountId: z.string(), csv: z.string().min(1).max(1_000_000), dryRun: z.boolean().default(true) }), response: E.ImportResult }),
  /** for a linked transfer, `both=true` deletes the two sides together; otherwise the other side is kept, unlinked */
  deleteTransaction: ep({ method: 'DELETE', path: '/real/transactions/:id', auth: 'parent',
    query: z.object({ both: z.enum(['true', 'false']).optional() }), response: E.Ok }),
  /** record a move between two own accounts (both sides at once); amountCents is positive */
  createTransfer: ep({ method: 'POST', path: '/real/transfers', auth: 'parent',
    body: z.object({ fromAccountId: z.string(), toAccountId: z.string(), amountCents: E.Cents.positive(), date: z.string(), description: z.string().trim().max(200).default('') }),
    response: E.TransferSuggestion }),
  transferSuggestions: ep({ method: 'GET', path: '/real/transfers/suggestions', auth: 'parent', response: z.array(E.TransferSuggestion) }),
  linkTransfer: ep({ method: 'POST', path: '/real/transfers/link', auth: 'parent',
    body: z.object({ transactionIds: z.array(z.string()).length(2) }), response: E.TransferSuggestion }),
  unlinkTransfer: ep({ method: 'POST', path: '/real/transfers/unlink', auth: 'parent',
    body: z.object({ transactionId: z.string() }), response: E.Ok }),
  listGoals: ep({ method: 'GET', path: '/real/goals', auth: 'parent', response: z.array(E.SavingsGoal) }),
  createGoal: ep({ method: 'POST', path: '/real/goals', auth: 'parent', body: E.GoalInput, response: E.SavingsGoal }),
  updateGoal: ep({ method: 'PATCH', path: '/real/goals/:id', auth: 'parent', body: E.GoalInput.partial(), response: E.SavingsGoal }),
  /** add (positive) or withdraw (negative) money from a goal's saved amount */
  contributeToGoal: ep({ method: 'POST', path: '/real/goals/:id/contribute', auth: 'parent',
    body: z.object({ amountCents: E.Cents.refine((v) => v !== 0, 'Amount cannot be zero') }), response: E.SavingsGoal }),
  deleteGoal: ep({ method: 'DELETE', path: '/real/goals/:id', auth: 'parent', response: E.Ok }),

  // ---------- game ----------
  gameOverview: ep({ method: 'GET', path: '/game/overview', auth: 'any', query: UserIdQuery, response: E.GameOverview }),
  gameTxns: ep({ method: 'GET', path: '/game/transactions', auth: 'any', query: UserIdQuery, response: z.array(E.VirtualTxn) }),
  transfer: ep({ method: 'POST', path: '/game/transfer', auth: 'any',
    body: z.object({ from: E.Bucket, to: E.Bucket, amountCents: E.Cents.positive(), memo: z.string().default('') }), response: E.VirtualTxn }),
  spend: ep({ method: 'POST', path: '/game/spend', auth: 'any',
    body: z.object({ bucket: z.enum(['SPEND', 'GIVE']), amountCents: E.Cents.positive(), category: z.string(), memo: z.string().default('') }), response: E.VirtualTxn }),
  reward: ep({ method: 'POST', path: '/game/reward', auth: 'parent',
    body: z.object({ userId: z.string(), amountCents: E.Cents.positive(), memo: z.string() }), response: E.VirtualTxn }),
  listChores: ep({ method: 'GET', path: '/game/chores', auth: 'any', query: UserIdQuery, response: z.array(E.Chore) }),
  createChore: ep({ method: 'POST', path: '/game/chores', auth: 'parent',
    body: ChoreInput, response: E.Chore }),
  updateChore: ep({ method: 'PATCH', path: '/game/chores/:id', auth: 'parent',
    body: ChoreInput.partial().extend({ paused: z.boolean().optional() }), response: E.Chore }),
  /** past payments for the chore stay in the kid's history */
  deleteChore: ep({ method: 'DELETE', path: '/game/chores/:id', auth: 'parent', response: E.Ok }),
  completeChore: ep({ method: 'POST', path: '/game/chores/:id/complete', auth: 'any', response: E.Chore }),
  listLoans: ep({ method: 'GET', path: '/game/loans', auth: 'any', query: UserIdQuery, response: z.array(E.Loan) }),
  requestLoan: ep({ method: 'POST', path: '/game/loans', auth: 'any',
    body: z.object({ principalCents: E.Cents.positive(), termMonths: z.number().int().min(1).max(24), purpose: z.string() }), response: E.Loan }),
  loanQuote: ep({ method: 'GET', path: '/game/loans/quote', auth: 'any', query: UserIdQuery, response: E.LoanQuote }),
  payLoan: ep({ method: 'POST', path: '/game/loans/:id/pay', auth: 'any',
    body: z.object({ amountCents: E.Cents.positive() }), response: E.Loan }),
  funds: ep({ method: 'GET', path: '/game/funds', auth: 'any', response: z.array(E.FundQuote) }),
  trade: ep({ method: 'POST', path: '/game/invest', auth: 'any',
    body: z.object({ fundId: E.FundId, side: z.enum(['BUY', 'SELL']), amountCents: E.Cents.positive() }), response: E.VirtualTxn }),
  getBudget: ep({ method: 'GET', path: '/game/budget', auth: 'any', query: UserIdQuery,
    response: z.object({ plan: E.BudgetPlan, actual: z.array(z.object({ category: z.string(), amount: E.Cents })) }) }),
  putBudget: ep({ method: 'PUT', path: '/game/budget', auth: 'any', body: E.BudgetPlan.omit({ gameMonth: true }), response: E.BudgetPlan }),
  listKidGoals: ep({ method: 'GET', path: '/game/goals', auth: 'any', query: UserIdQuery, response: z.array(E.KidGoal) }),
  createKidGoal: ep({ method: 'POST', path: '/game/goals', auth: 'any',
    body: z.object({ name: z.string().trim().min(1).max(40), emoji: Avatar, targetCents: E.Cents.positive().max(100_000_00) }), response: E.KidGoal }),
  /** put SAVE money toward a goal (positive) or take it back out (negative); the money stays in SAVE */
  allocateKidGoal: ep({ method: 'POST', path: '/game/goals/:id/allocate', auth: 'any',
    body: z.object({ amountCents: E.Cents.refine((v) => v !== 0, 'Amount cannot be zero') }), response: E.KidGoal }),
  deleteKidGoal: ep({ method: 'DELETE', path: '/game/goals/:id', auth: 'any', response: E.Ok }),
  /** mark the given achievement ids (or, with no ids, all of them) as seen by the caller */
  markAchievementsSeen: ep({ method: 'POST', path: '/game/achievements/seen', auth: 'any',
    body: z.object({ ids: z.array(z.string().max(64)).max(100).optional() }), response: E.Ok }),
  approvals: ep({ method: 'GET', path: '/game/approvals', auth: 'parent', response: z.array(E.ApprovalItem) }),
  decide: ep({ method: 'POST', path: '/game/approvals/:kind/:id', auth: 'parent',
    body: z.object({ decision: z.enum(['APPROVE', 'REJECT']) }), response: E.Ok }),

  /** a kid asks to swap SPEND money for real cash; always waits for a parent */
  requestCashOut: ep({ method: 'POST', path: '/game/cashouts', auth: 'any',
    body: z.object({ amountCents: E.Cents.positive(), memo: z.string().max(80).default('') }), response: E.CashOut }),
  /** kids: their own; parents: one kid with userId, otherwise the whole family */
  listCashOuts: ep({ method: 'GET', path: '/game/cashouts', auth: 'any', query: UserIdQuery, response: z.array(E.CashOut) }),
  markCashDelivered: ep({ method: 'POST', path: '/game/cashouts/:id/delivered', auth: 'parent', response: E.CashOut }),
  /** the family store; kids don't see hidden items */
  listStoreItems: ep({ method: 'GET', path: '/game/store', auth: 'any', response: z.array(E.StoreItem) }),
  createStoreItem: ep({ method: 'POST', path: '/game/store', auth: 'parent', body: StoreItemInput, response: E.StoreItem }),
  updateStoreItem: ep({ method: 'PATCH', path: '/game/store/:id', auth: 'parent',
    body: StoreItemInput.partial().extend({ hidden: z.boolean().optional() }), response: E.StoreItem }),
  /** requests already made keep their name and price */
  deleteStoreItem: ep({ method: 'DELETE', path: '/game/store/:id', auth: 'parent', response: E.Ok }),
  /** a kid asks to buy an item with SPEND money; always waits for a parent */
  requestStoreItem: ep({ method: 'POST', path: '/game/store/:id/request', auth: 'any', response: E.StoreOrder }),
  /** kids: their own; parents: one kid with userId, otherwise the whole family */
  listStoreOrders: ep({ method: 'GET', path: '/game/store-orders', auth: 'any', query: UserIdQuery, response: z.array(E.StoreOrder) }),
  markStoreDelivered: ep({ method: 'POST', path: '/game/store-orders/:id/delivered', auth: 'parent', response: E.StoreOrder }),
  /** what happened in the last finished game month */
  monthRecap: ep({ method: 'GET', path: '/game/recap', auth: 'any', query: UserIdQuery, response: E.MonthRecap }),

  // ---------- push notifications ----------
  pushKey: ep({ method: 'GET', path: '/push/key', auth: 'any', response: z.object({ publicKey: z.string() }) }),
  pushSubscribe: ep({ method: 'POST', path: '/push/subscribe', auth: 'any',
    body: z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }) }), response: E.Ok }),
  pushUnsubscribe: ep({ method: 'POST', path: '/push/unsubscribe', auth: 'any', body: z.object({ endpoint: z.string().max(1000) }), response: E.Ok }),

  // ---------- learn ----------
  learnProgress: ep({ method: 'GET', path: '/learn/progress', auth: 'any', query: UserIdQuery,
    response: z.object({ lessons: z.array(E.LessonProgress), achievements: z.array(E.AchievementState), xp: E.XpState }) }),
  completeLesson: ep({ method: 'POST', path: '/learn/lessons/:id/complete', auth: 'any',
    body: z.object({ quizScore: z.number().min(0).max(1) }), response: z.object({ xpGained: z.number().int(), xp: E.XpState, newAchievements: z.array(z.string()) }) }),
} as const;

export type Endpoints = typeof endpoints;
export type EndpointName = keyof Endpoints;
type Infer<T> = T extends z.ZodType ? z.infer<T> : never;
type InferIn<T> = T extends z.ZodType ? z.input<T> : never;
export type Res<N extends EndpointName> = Infer<Endpoints[N]['response']>;
export type Body<N extends EndpointName> = Endpoints[N] extends { body: infer B } ? InferIn<B> : undefined;
export type Query<N extends EndpointName> = Endpoints[N] extends { query: infer Q } ? InferIn<Q> : undefined;
