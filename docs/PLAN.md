# FamilyDream — v1 Implementation Plan

Status: draft for approval · 2026-12-06 · folder is empty (greenfield)

Toolchain found on this Mac: Node 22.13, pnpm 10.32, Docker 29, Xcode 27.2. **No Android SDK** — Android is supported by the code but verified only if an emulator is installed later.

---

## 1. Goal and "done"

A family money app with two side-by-side modes:

- **Real money** (parents): accounts, balances, income, spending, savings goals, debts. Manual entry in v1, with a provider interface so bank linking (Plaid, TrueLayer…) can plug in later.
- **Virtual money** (everyone, kid-focused): play-money wallets, allowances, chores-for-pay, rewards, a savings account with compound interest on an accelerated clock, borrowing with a simple credit score, debt payoff, budgeting, and investing with risk. Charts explain each concept; achievements, levels and age-banded lessons.

**Done means** (each item checked by a command or a screenshot, not by assertion):

1. `pnpm install && pnpm build` succeeds for every package and app.
2. `pnpm test` — finance engine suite passes (target ≥ 95% line coverage on `packages/finance`).
3. `pnpm dev` starts API + web; demo parent and demo child can sign in.
4. Parent sees real-money dashboard; both parent and child can play the virtual game; parent approves a child's request.
5. App runs on iOS Simulator (Expo); README explains web, iOS and Android.
6. Screenshots of key screens saved to `docs/screenshots/`.

---

## 2. Stack (recommendation)

| Layer | Choice | Why |
|---|---|---|
| Monorepo | **pnpm workspaces + Turborepo**, TypeScript strict | One install, cached builds, shared types |
| Web + mobile UI | **One Expo app (React Native + Expo Router + react-native-web)** | Literally one codebase for web, iOS and Android; file-based routes work on both |
| Styling | **NativeWind (Tailwind for RN)** | Same classes on web and native; responsive breakpoints for desktop web |
| Charts | **react-native-svg + small in-house chart kit** (line, area, bar, stacked) | Renders identically on web and native; no heavy chart lib |
| Data fetching | TanStack Query + typed client | Caching, optimistic approvals, offline-friendly |
| API | **Fastify + tRPC-style typed routes via Zod** (`@fastify/type-provider-zod`) | Shared request/response schemas with the client |
| DB / ORM | **Prisma; SQLite for zero-setup local dev, Postgres via `docker compose` for prod-like** | `pnpm dev` works with no Docker; same schema for both |
| Auth | Email + password for parents (argon2), **4–6 digit PIN for kids** chosen from a family profile picker; JWT access + rotating refresh token in httpOnly cookie (web) / SecureStore (native) | Kid-friendly sign-in without kids needing email |
| Tests | Vitest (finance, API, content), fast-check property tests for the math, Playwright smoke test on Expo web | Math gets the deepest coverage |
| Money representation | **Integer cents everywhere** + decimal.js inside the engine for rates | No float drift |

Alternative considered: Next.js web + separate Expo app. Rejected for v1 — two UI codebases doubles the UI work and the brief asks for one codebase.

---

## 3. Repository layout

```
familydream/
├─ apps/
│  ├─ api/            Fastify server, Prisma schema, seed script
│  └─ app/            Expo universal app (web + iOS + Android)
├─ packages/
│  ├─ finance/        Pure TS finance engine (no I/O) — the well-tested core
│  ├─ game/           Game rules: clock, events, achievements, XP/levels (uses finance)
│  ├─ content/        Lessons, quizzes, achievement copy, age bands (JSON + TS types)
│  ├─ schemas/        Zod schemas = API contract shared by api and app
│  ├─ ui/             Chart kit + design tokens + shared RN components
│  └─ config/         tsconfig / eslint / prettier presets
├─ docs/              PLAN.md, ARCHITECTURE.md, screenshots/
├─ docker-compose.yml Postgres (optional)
└─ README.md
```

Dependency direction: `finance` ← `game` ← `schemas` ← `api` / `app`; `content` and `ui` are leaves. `finance` and `game` import nothing platform-specific so they run in Node, the browser and Hermes.

---

## 4. Finance engine (`packages/finance`)

Pure functions, integer cents in/out, documented formulas, each with unit + property tests.

| Module | Functions | Test highlights |
|---|---|---|
| `interest` | `simpleInterest`, `compoundInterest(principal, apr, periodsPerYear, years)`, `futureValueWithContributions`, `apyFromApr`, `rule72` | Known textbook values; compound ≥ simple for t>1; monotonic in rate/time |
| `schedule` | `growthSeries` (compound vs simple series for charts), `projectSavings` | Series endpoints equal closed-form result |
| `amortization` | `paymentForLoan`, `amortizationSchedule`, `minimumPaymentPayoff(balance, apr, minPct, floor)` → months + total interest | Final balance = 0 ±1¢; sum of principal = loan; min-payment payoff always ≥ fixed-payment payoff |
| `credit` | `creditScore(history)` → 300–850 with factor breakdown (payment history 35%, utilization 30%, history length 15%, new credit 10%, mix 10%) and kid-friendly "why" strings | Late payment lowers score; on-time streak raises it; clamped range; deterministic |
| `investing` | `simulateReturns(seed, riskLevel, periods)` seeded RNG (lognormal), `diversify`, `expectedRange` | Same seed → same path; higher risk → wider spread over many seeds |
| `budget` | `categorize`, `budgetVsActual`, `fiftyThirtyTwenty` | Totals reconcile |
| `money` | `Cents` branded type, `formatMoney(locale,currency)`, safe add/sub/mul with rounding mode | Banker's rounding cases |

---

## 5. Game design (`packages/game` + `packages/content`)

- **Game clock**: per-family setting, default **1 real day = 1 game month** (options: 1 hour = 1 month for demos, or parent-only "Advance one month" button). The server computes elapsed game months lazily on read (`tick(state, now)`), so no cron is needed in v1. Interest posts, loan payments fall due, investments move on each game month.
- **Wallet buckets** per member: Spend, Save (interest-bearing, rate set by parent, default 5% APR to make growth visible), Give, Invest.
- **Earning**: weekly allowance (auto), chores (kid marks done → parent approves → paid), rewards/bonuses (parent).
- **Borrowing**: kid requests a loan from the "Family Bank" (parent = lender, sets APR and term) → parent approves → payments due each game month. On-time / late / missed payments feed the credit score. Score unlocks perks (higher loan limit, lower rate), mirroring real credit.
- **Investing**: three play funds — "Steady Savings Bond" (low risk), "Index Garden" (medium), "Rocket Stocks" (high). Seeded simulation; chart shows the path and the range of outcomes.
- **Budgeting**: kid sets a monthly plan across buckets; game shows plan vs actual.
- **Parent controls**: per child — visible features (e.g. hide investing for under-8s), approval required for spend over X / all loans / all transfers out, allowance amount, savings APR, loan limits.
- **Achievements & levels**: XP for lessons, saving streaks, on-time repayments, hitting goals. ~20 achievements in v1 (e.g. "First Deposit", "Compounder: earned $10 of interest", "Debt Free", "Credit 700 Club", "Diversifier").
- **Lessons**: 3 age bands (6–9, 10–13, 14+). ~12 lessons in v1, each = short card story + interactive chart + 3-question quiz. Topics: needs vs wants, saving, simple vs compound interest, the rule of 72, borrowing & interest, minimum-payment trap, credit scores, budgeting 50/30/20, risk & diversification, inflation (intro), giving.
- **Signature charts**: compound vs simple interest (slider for rate and years); minimum payment vs fixed payment payoff (months + total interest); credit score gauge with factor bars; investment fan chart (range of outcomes); budget plan vs actual bars.

---

## 6. Data model (Prisma, abbreviated)

```
Family(id, name, currency, gameClockMode, createdAt)
User(id, familyId, role[PARENT|CHILD], displayName, avatar, birthYear,
     email?, passwordHash?, pinHash?)
ChildSettings(userId, visibleFeatures[], approvalRules json, allowanceCents,
              allowanceCadence, savingsApr, loanLimitCents)

-- Real money (parents only) --
FinancialAccount(id, familyId, type[CHECKING|SAVINGS|CREDIT_CARD|LOAN|INVESTMENT|CASH],
                 name, institution?, balanceCents, apr?, source[MANUAL|LINKED],
                 externalId?, providerId?)      ← linking-ready
Transaction(id, accountId, date, amountCents, category, description, source, externalId?)
SavingsGoal(id, familyId, name, targetCents, targetDate, linkedAccountId?)
Debt view = accounts of type CREDIT_CARD | LOAN (+ payoff plan from finance engine)
BankConnection(id, familyId, provider, status, tokenRef)  ← table exists, unused in v1

-- Virtual money --
GameState(familyId, gameMonth, lastTickAt)
Wallet(id, userId, bucket[SPEND|SAVE|GIVE|INVEST], balanceCents)
VirtualTxn(id, walletId, type, amountCents, gameMonth, status[PENDING|APPROVED|REJECTED|POSTED],
           requestedBy, approvedBy?, memo)
Chore(id, familyId, assigneeId, title, rewardCents, recurrence, status)
Loan(id, borrowerId, principalCents, apr, termMonths, status, createdGameMonth)
LoanPayment(id, loanId, dueGameMonth, amountDueCents, paidCents, paidGameMonth?, status)
CreditEvent(id, userId, kind, gameMonth, delta?)   ← input to creditScore()
Holding(id, userId, fundId, units, costBasisCents)
LessonProgress(userId, lessonId, completedAt, quizScore)
Achievement(userId, achievementId, unlockedAt)
UserXP(userId, xp, level)
AuditLog(id, familyId, actorId, action, payload, at)
```

Authorization rule enforced in one API middleware: CHILD tokens can never read `FinancialAccount`, `Transaction`, `SavingsGoal`, `BankConnection`, and can only touch their own virtual records; PARENT can read/approve everything in their family.

---

## 7. API surface (v1)

`/auth`: parent login, child PIN login (family code + profile + PIN), refresh, logout.
`/family`: members, child settings, game clock.
`/real`: accounts CRUD, transactions CRUD + CSV import, goals, debts + payoff plan, dashboard summary.
`/game`: state + tick, wallets, transfers between buckets, chores (create/complete/approve), allowance, rewards, loans (request/approve/pay), invest (buy/sell), budget plan, approvals queue, credit score, leaderboard (family-only, optional).
`/learn`: lessons list per age band, complete lesson/quiz, achievements, XP.
`/sim`: stateless calculators backed by `finance` (the charts use these directly in the app too — engine is shared, so no round trip needed).

---

## 8. App screens

Parent: Dashboard (net worth, cash flow, goals) · Accounts & transactions · Debts & payoff planner · Goals · Family & kid controls · Approvals inbox · Game (own wallet) · Learn.
Child: Home (wallet buckets, level, streak) · Save (interest growth chart, "fast-forward" preview) · Borrow (Family Bank, credit score gauge) · Invest · Budget · Chores · Learn (lessons, quizzes) · Achievements.
Responsive: bottom tabs on phones, side nav on ≥ 1024 px web. Kid mode uses larger type, brighter palette, simpler copy per age band.

---

## 9. Seed demo family ("The Rivera Family")

- Parents: **Alex** (`parent@familydream.test` / `demo1234`) and **Sam**.
- Kids: **Mia, 12** (PIN `1234`) — has savings growing, one loan in repayment, credit 712, 7 achievements; **Leo, 8** (PIN `5678`) — investing hidden, chores and saving only.
- Real money: checking, savings, a credit card with a balance, a car loan, a mortgage; 3 months of categorized transactions; two goals (Emergency fund, Summer trip).
- Game state advanced to game month 9 so charts and history are populated.

Seed values live in `apps/api/prisma/seed.ts` and are printed in the README (test-only credentials).

---

## 10. Workstreams (team plan)

Each workstream is run by a subagent with a narrow brief; I integrate and verify. Arrows show what must land first.

| # | Workstream | Delivers | Depends on | Parallel? |
|---|---|---|---|---|
| **W0** | Scaffold & contracts (me) | Monorepo, Turbo, configs, empty packages, Prisma schema, Zod schemas in `packages/schemas`, design tokens | — | first, ~short |
| **W1** | Finance engine | `packages/finance` + full Vitest/fast-check suite | W0 | ✅ with W2–W5 |
| **W2** | Backend, auth, data | Fastify API, auth (password + PIN), RBAC middleware, all routes, seed script, API tests | W0 (calls W1 functions; stubs until W1 lands) | ✅ |
| **W3** | Game rules + content | `packages/game` (clock/tick, achievements, XP, approval rules) + `packages/content` (12 lessons, quizzes, 20 achievements, age bands) | W0, W1 API signatures | ✅ |
| **W4** | Web/app UI — parent & shell | Expo app shell, auth flow, navigation, responsive layout, chart kit (`packages/ui`), parent real-money screens, approvals | W0 schemas (mocks until W2 ready) | ✅ |
| **W5** | App UI — kid game & learn | Kid screens (wallet, save, borrow, invest, budget, chores, learn, achievements), signature charts | W0, chart kit from W4 (agree interface in W0) | ✅ |
| **W6** | Native mobile pass | iOS Simulator build, SecureStore tokens, native nav/gestures, safe areas, Android config | W4/W5 | after UI |
| **W7** | Tests & verification | Playwright web smoke (parent login → dashboard; child login → deposit to save → advance month → see interest; parent approves loan), coverage gate, screenshots, README | all | last |

The brief listed "web UI" and "mobile UI" as separate streams; with one Expo codebase I split them by **audience** (parent vs kid) instead, plus a short native pass (W6), so two agents never edit the same screens.

File ownership to avoid collisions: W1 `packages/finance/**`; W2 `apps/api/**`; W3 `packages/game/**`, `packages/content/**`; W4 `apps/app/app/(parent)/**`, `apps/app/app/(auth)/**`, `packages/ui/**`; W5 `apps/app/app/(kid)/**`, `apps/app/components/game/**`. Shared files (`packages/schemas`, Prisma schema) change only through me.

---

## 11. Milestones

1. **M1 — Skeleton**: W0 done; `pnpm build` green on empty packages.
2. **M2 — Engine + API**: W1 tests pass; W2 serves seeded data; login works via curl.
3. **M3 — Screens**: W4/W5 render against real API on web.
4. **M4 — Native + polish**: iOS Simulator run; game loop end-to-end.
5. **M5 — Verify & report**: W7 smoke tests, screenshots, README, report with next steps.

---

## 12. Risks and decisions to confirm

- **One Expo app for web** (vs Next.js web): faster v1, slightly less web-native SEO/SSR — fine for a signed-in app.
- **SQLite default** for local dev; Postgres via Docker is documented but optional.
- **Android**: no SDK on this machine — config included, not verified.
- **Kid privacy (COPPA/GDPR-K)**: v1 stores only first name, birth year and avatar for kids; no kid email. Real compliance review is a next step before any public launch.
- **Not in v1**: real bank linking, push notifications, multi-family/multi-household, payments of real money, app-store builds.

---

## 13. Suggested next steps after v1 (preview)

Plaid/TrueLayer linking behind `BankConnection`; push reminders for chores and loan payments; EAS builds for TestFlight/Play internal testing; inflation & taxes lessons; shared family goals that mix real and virtual money; Postgres + hosted deploy (Fly.io/Render) with a managed DB.
