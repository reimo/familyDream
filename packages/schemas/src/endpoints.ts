import { z } from 'zod';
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

export const endpoints = {
  // ---------- auth ----------
  login: ep({ method: 'POST', path: '/auth/login', auth: 'public',
    body: z.object({ email: z.string().email(), password: z.string().min(1) }), response: E.AuthResponse }),
  familyProfiles: ep({ method: 'GET', path: '/auth/family/:code', auth: 'public',
    response: z.object({ familyName: z.string(), profiles: z.array(z.object({ id: z.string(), displayName: z.string(), avatar: z.string() })) }) }),
  pinLogin: ep({ method: 'POST', path: '/auth/pin', auth: 'public',
    body: z.object({ familyCode: z.string(), userId: z.string(), pin: z.string().regex(/^\d{4,6}$/) }), response: E.AuthResponse }),
  refresh: ep({ method: 'POST', path: '/auth/refresh', auth: 'public',
    body: z.object({ refreshToken: z.string() }), response: E.AuthResponse }),
  logout: ep({ method: 'POST', path: '/auth/logout', auth: 'any',
    body: z.object({ refreshToken: z.string() }), response: E.Ok }),
  me: ep({ method: 'GET', path: '/me', auth: 'any',
    response: z.object({ user: E.User, family: E.Family, settings: E.ChildSettings.nullable() }) }),

  // ---------- family (parent) ----------
  family: ep({ method: 'GET', path: '/family', auth: 'any',
    response: z.object({ family: E.Family, members: z.array(E.Member) }) }),
  updateChildSettings: ep({ method: 'PATCH', path: '/family/children/:id/settings', auth: 'parent',
    body: E.ChildSettings.omit({ userId: true }).partial(), response: E.ChildSettings }),
  setClock: ep({ method: 'POST', path: '/family/clock', auth: 'parent',
    body: z.object({ mode: E.GameClockMode }), response: E.Family }),
  advanceMonth: ep({ method: 'POST', path: '/family/advance', auth: 'parent',
    body: z.object({ months: z.number().int().min(1).max(12).default(1) }), response: E.Family }),

  // ---------- real money (parent only) ----------
  realDashboard: ep({ method: 'GET', path: '/real/dashboard', auth: 'parent', response: E.RealDashboard }),
  listAccounts: ep({ method: 'GET', path: '/real/accounts', auth: 'parent', response: z.array(E.FinancialAccount) }),
  createAccount: ep({ method: 'POST', path: '/real/accounts', auth: 'parent', body: E.AccountInput, response: E.FinancialAccount }),
  updateAccount: ep({ method: 'PATCH', path: '/real/accounts/:id', auth: 'parent', body: E.AccountInput.partial(), response: E.FinancialAccount }),
  deleteAccount: ep({ method: 'DELETE', path: '/real/accounts/:id', auth: 'parent', response: E.Ok }),
  listTransactions: ep({ method: 'GET', path: '/real/transactions', auth: 'parent',
    query: z.object({ accountId: z.string().optional(), limit: z.coerce.number().int().max(500).optional() }), response: z.array(E.Transaction) }),
  createTransaction: ep({ method: 'POST', path: '/real/transactions', auth: 'parent', body: E.TransactionInput, response: E.Transaction }),
  deleteTransaction: ep({ method: 'DELETE', path: '/real/transactions/:id', auth: 'parent', response: E.Ok }),
  listGoals: ep({ method: 'GET', path: '/real/goals', auth: 'parent', response: z.array(E.SavingsGoal) }),
  createGoal: ep({ method: 'POST', path: '/real/goals', auth: 'parent', body: E.GoalInput, response: E.SavingsGoal }),
  updateGoal: ep({ method: 'PATCH', path: '/real/goals/:id', auth: 'parent', body: E.GoalInput.partial(), response: E.SavingsGoal }),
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
    body: E.Chore.omit({ id: true, status: true }), response: E.Chore }),
  completeChore: ep({ method: 'POST', path: '/game/chores/:id/complete', auth: 'any', response: E.Chore }),
  listLoans: ep({ method: 'GET', path: '/game/loans', auth: 'any', query: UserIdQuery, response: z.array(E.Loan) }),
  requestLoan: ep({ method: 'POST', path: '/game/loans', auth: 'any',
    body: z.object({ principalCents: E.Cents.positive(), termMonths: z.number().int().min(1).max(24), purpose: z.string() }), response: E.Loan }),
  payLoan: ep({ method: 'POST', path: '/game/loans/:id/pay', auth: 'any',
    body: z.object({ amountCents: E.Cents.positive() }), response: E.Loan }),
  funds: ep({ method: 'GET', path: '/game/funds', auth: 'any', response: z.array(E.FundQuote) }),
  trade: ep({ method: 'POST', path: '/game/invest', auth: 'any',
    body: z.object({ fundId: E.FundId, side: z.enum(['BUY', 'SELL']), amountCents: E.Cents.positive() }), response: E.VirtualTxn }),
  getBudget: ep({ method: 'GET', path: '/game/budget', auth: 'any', query: UserIdQuery,
    response: z.object({ plan: E.BudgetPlan, actual: z.array(z.object({ category: z.string(), amount: E.Cents })) }) }),
  putBudget: ep({ method: 'PUT', path: '/game/budget', auth: 'any', body: E.BudgetPlan.omit({ gameMonth: true }), response: E.BudgetPlan }),
  approvals: ep({ method: 'GET', path: '/game/approvals', auth: 'parent', response: z.array(E.ApprovalItem) }),
  decide: ep({ method: 'POST', path: '/game/approvals/:kind/:id', auth: 'parent',
    body: z.object({ decision: z.enum(['APPROVE', 'REJECT']) }), response: E.Ok }),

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
