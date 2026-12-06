# FamilyDream

A family money app with two modes side by side:

- **Real money** (parents only): accounts, balances, income and spending, savings goals, and debts with an avalanche/snowball payoff planner. You enter data by hand in v1; the data model and a `BankProvider` interface are ready for bank linking later.
- **Virtual money** (the whole family, aimed at kids): a play-money wallet with Spend / Save / Give / Invest buckets. Parents set allowances, pay for chores, give rewards and approve requests. The game teaches:
  - compound interest on an accelerated clock
  - borrowing from a "Family Bank" with a credit score from 300 to 850
  - the minimum-payment trap
  - budgeting
  - investing with risk

  It also has 12 age-banded lessons with interactive charts, 21 achievements and 10 levels.

One TypeScript codebase serves **web, iOS and Android**.

![Parent dashboard](docs/screenshots/02-parent-dashboard.jpg)

## Quick start

Requirements: Node 22+, pnpm 10 (`corepack enable`). For iOS you also need Xcode with an iOS Simulator; for Android, Android Studio with an emulator.

```bash
pnpm install
```

```bash
pnpm db:setup
```

`db:setup` creates the SQLite DB (`apps/api/prisma/dev.db`) and seeds the demo family.

```bash
pnpm dev
```

`pnpm dev` starts the API on http://localhost:4300 and the Expo dev server on http://localhost:8090. Open **http://localhost:8090** in a browser for the web app.

To run the pieces separately:

```bash
pnpm dev:api
```

```bash
pnpm dev:web
```

### Mobile

With the API running (`pnpm dev:api`):

```bash
pnpm ios
```

```bash
pnpm android
```

`pnpm ios` opens the app in the iOS Simulator through Expo Go, installing Expo Go the first time. `pnpm android` opens it in a running Android emulator.

- The iOS Simulator reaches the API at `localhost:4300`. The Android emulator uses `10.0.2.2:4300`, which the app handles automatically.
- **Physical phone (Expo Go):** set `EXPO_PUBLIC_API_URL=http://<your-mac-LAN-IP>:4300` before `pnpm dev:web` / `pnpm ios`, then scan the QR code that Expo prints.
- **Store builds:** use EAS (`npx eas-cli build`). These are not set up yet; see next steps.

### Your own family

On the welcome screen, choose **New here? Create a family account**. You become the first parent and get a family code made from your family name (for example `NGUYEN`). You then land on a setup screen where you can:

- add kids, each with a name, age, avatar and 4-digit PIN
- optionally add a co-parent

Kids under 10 start without borrowing and investing. You can change every setting later in **Family**, where you can also add kids, add parents and reset a kid's PIN at any time.

### Demo family (test-only credentials)

| Who | How to sign in |
|---|---|
| Alex Rivera (parent) | `parent@familydream.test` / `demo1234` |
| Sam Rivera (parent) | `sam@familydream.test` / `demo1234` |
| Mia, 12 (all features) | "I'm a kid" → family code `RIVERA` → Mia → PIN `1234` |
| Leo, 8 (no borrowing/investing) | family code `RIVERA` → Leo → PIN `5678` |

The seed runs the real game engine for 9 game months: allowance, interest, Mia's bike loan with one late payment, fund purchases, lessons and achievements. It leaves three requests in the parent's approvals inbox. The game clock starts in **Manual** mode; use **Family → Advance one month ⏩** to move time forward, or switch to Daily or Hourly mode.

Reset the demo data at any time:

```bash
pnpm --filter @familydream/api db:reset
```

## Commands

| Command | What it does |
|---|---|
| `pnpm build` | Typechecks every package and exports the web app (`apps/app/dist`) |
| `pnpm typecheck` | `tsc --noEmit` across the monorepo |
| `pnpm test` | All test suites (finance engine with coverage gate, game, content, API) |
| `pnpm --filter @familydream/finance test` | Finance engine only: 123 tests, ≥95% coverage enforced |
| `pnpm db:setup` / `pnpm --filter @familydream/api db:reset` | Create and seed / wipe and reseed the local DB |

## Architecture

```
apps/
  api/        Fastify 5 + Prisma 7 (SQLite locally, Postgres-ready). Every route is generated from the shared contract.
  app/        Expo SDK 58 + expo-router + react-native-web: one app for web, iOS, Android
packages/
  finance/    Pure TS finance engine: interest, compounding, amortization, debt payoff, credit score, investing, budgets
  game/       Game rules: achievements, XP/levels, age bands, default features
  content/    Lessons, quizzes, achievement and level definitions (static data)
  schemas/    Zod entities + the API endpoint contract + a typed fetch client (shared by api and app)
  ui/         Design tokens, primitives and a react-native-svg chart kit (works on web and native)
docs/         PLAN.md (the build plan), screenshots/
```

Key design points:

- **Money is integer cents everywhere.** The finance engine rejects fractional cents rather than rounding them silently.
- **One API contract.** `packages/schemas/src/endpoints.ts` lists every endpoint with its zod body, query and response schemas.
  - The server registers routes by iterating over it, and TypeScript forces a handler for each one.
  - The app calls the same endpoints through `createApiClient`.
  - In development the server validates every response against the contract.
- **Roles.** Parents use email and password; kids use the family code plus a PIN. Access tokens are short-lived JWTs with rotating refresh tokens, stored in SecureStore on mobile and localStorage on web. Kids can never reach `/real/*` or another member's data, and one helper enforces this.
- **Game clock.** Time advances lazily on each request. Each game month posts allowance and savings interest, settles loan payments (on time, late or missed, which feeds the credit score), reprices the funds, reopens recurring chores, snapshots history and checks achievements.
- **Parent controls.** For each child, parents choose which features are visible, the approval rules (spends over $X, loans, trades, savings withdrawals), allowance and auto-save %, the savings rate, and the loan limit and rate. Requests that need approval wait in the parent's inbox without moving any money.
- **Ready for bank linking.** Accounts and transactions carry `source` and `externalId`. A `BankConnection` table and a `BankProvider` interface (`apps/api/src/real/providers.ts`) let a Plaid or TrueLayer provider replace the manual one.

## Screenshots

| | |
|---|---|
| ![Welcome](docs/screenshots/01-welcome.jpg) | ![Debt planner](docs/screenshots/03-debt-planner.jpg) |
| ![Family & approvals](docs/screenshots/04-family-approvals.jpg) | ![Kid home](docs/screenshots/06-kid-play-home.jpg) |
| ![Save fast-forward](docs/screenshots/07-kid-save-fast-forward.jpg) | ![Credit score](docs/screenshots/08-kid-credit-score.jpg) |
| ![Invest](docs/screenshots/09-kid-invest.jpg) | ![Lesson: compound vs simple](docs/screenshots/10-lesson-compound-vs-simple.jpg) |
| ![Trophies](docs/screenshots/11-kid-trophies.jpg) | ![iOS kid home](docs/screenshots/14-ios-kid-home-leo.png) |
| ![Sign up](docs/screenshots/15-signup.jpg) | ![Family setup](docs/screenshots/16-family-setup.jpg) |

## Known limitations (v1)

- Real-money data is entered by hand only; there is no bank linking yet.
- Android builds are configured but not yet verified on an emulator.
- No push notifications, no multi-household families, and no email verification or password reset yet.
- Goals can be created and deleted but not edited in the UI.
- Kid privacy: kids' records hold only a first name, birth year and avatar emoji. A COPPA/GDPR-K review is needed before any public launch.
