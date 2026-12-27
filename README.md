# FamilyDream

A family money app with two modes side by side:

- **Real money** (parents only): accounts, balances, income and spending, savings goals you can add money to, and debts with an avalanche/snowball payoff planner. You enter transactions by hand, edit them later, or import a CSV export from your bank (with duplicate detection and auto-categories). Moves between your own accounts are linked, so they don't count as income or spending. The data model and a `BankProvider` interface are ready for bank linking later.
- **Virtual money** (the whole family, aimed at kids): a play-money wallet with Spend / Save / Give / Invest buckets. Parents set allowances, pay for chores, give rewards and approve requests. The game teaches:
  - compound interest on an accelerated clock
  - borrowing from a "Family Bank" with a credit score from 300 to 850
  - the minimum-payment trap
  - budgeting
  - investing with risk

  It also has 16 age-banded lessons with interactive charts, 21 achievements, 10 levels and kids' own savings goals.

Play money can become real: a kid asks to **cash out**, a parent approves, hands over the cash and ticks it off. Parents can also fill a **family store** with rewards ("Pick the family movie", $5) that kids buy with Spend money, with the same approve-then-hand-over steps. They can **match** what kids save, and a **weekly check-in** screen gathers approvals, cash to hand over and each kid's last month.

Everyone gets **notifications** (🔔) in the app, and on the web also as push notifications when it's closed: parents hear when a kid asks for something, and kids hear when a request is approved, a chore is paid, a loan payment is due or missed, or a trophy is won.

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

To use it for real, follow [docs/HOSTING.md](docs/HOSTING.md): it runs on a computer at home and is reachable only by your family.

On the welcome screen, choose **New here? Create a family account**. Pick your currency there; it can't be changed later. You become the first parent and get a random family code (for example `K7MP-4XQD`). You then land on a setup screen where you can:

- add kids, each with a name, age, avatar and 4-digit PIN
- optionally add a co-parent

Kids under 10 start without borrowing and investing. You can change every setting later in **Family**, where you can also add, edit or remove members and reset a kid's PIN at any time. Kids type the family code once per device; after that they only need their PIN. In **Family** you can replace the code, remove a lost device, or unlock a kid who tried too many wrong PINs.

New families start on the **Weekly** clock: one real week is one game month. Loans pay themselves from Spend unless you turn that off, and nobody misses a payment in a month when no one opened the app.

On the Weekly clock you can pick an **allowance day** in **Family** (for example every Saturday). The game month then ends that day at 7 in the morning, so interest and loan payments happen then too.

Kids start with 5% savings interest, which grows too slowly for a child to notice. In a child's settings, **Easy to see** sets 24% a year (2% each game month) on the first $500 and 5% above that. Cash-outs turn play money into real money, so the limit keeps the cost down.

**Family → Devices & data** lets you download everything as JSON or delete the family for good.

**Account** (your avatar in the header or sidebar) is where you change your name, avatar and password, and sign out.

### Forgot your password?

Choose **Forgot password?** on the sign-in screen. Parents get an email with a single-use link that expires after 30 minutes; using it signs out every other device. Kids don't have passwords: a parent resets their PIN in **Family**.

In development no email is sent. The link is printed in the API log and saved as an `.eml` file in `apps/api/.outbox/`. In production, set `SMTP_URL` and `MAIL_FROM` to send them; without those, use `pnpm home:reset-link <email>` on the server. The API refuses to start in production without `APP_URL`, which the links point at.

Resetting or changing a password signs out every device right away, including any access token that was already issued. Removing a member does the same for them.

### Demo family (test-only credentials)

| Who | How to sign in |
|---|---|
| Alex Rivera (parent) | `parent@familydream.test` / `demo1234` |
| Sam Rivera (parent) | `sam@familydream.test` / `demo1234` |
| Mia, 12 (all features) | "I'm a kid" → family code `RIVERA` → Mia → PIN `1234` |
| Leo, 8 (no borrowing/investing) | family code `RIVERA` → Leo → PIN `5678` |

The seed runs the real game engine for 9 game months: allowance, interest, Mia's bike loan with one late payment, fund purchases, lessons and achievements. It leaves three requests in the parent's approvals inbox. The game clock starts in **Manual** mode; use **Family → Advance one month ⏩** to move time forward, or switch to Weekly, Daily or Hourly mode.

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
| `pnpm --filter @familydream/finance test` | Finance engine only: 127 tests, ≥95% coverage enforced |
| `pnpm home:build && pnpm test:e2e` | Browser tests against the built app, with a throwaway copy of the demo family (first time: `npx playwright install chromium`) |
| `pnpm home:setup`, `home:start`, `home:backup`, … | Your family's own server, see [docs/HOSTING.md](docs/HOSTING.md) |
| `pnpm db:setup` / `pnpm --filter @familydream/api db:reset` | Create and seed / wipe and reseed the local DB |

## Architecture

```
apps/
  api/        Fastify 5 + Prisma 7 (SQLite locally, Postgres-ready). Every route is generated from the shared contract.
  app/        Expo SDK 58 + expo-router + react-native-web: one app for web, iOS, Android
  e2e/        Playwright browser tests
packages/
  finance/    Pure TS finance engine: interest, compounding, amortization, debt payoff, credit score, investing, budgets
  game/       Game rules: achievements, XP/levels, age bands, default features
  content/    Lessons, quizzes, achievement and level definitions (static data)
  schemas/    Zod entities + the API endpoint contract + a typed fetch client (shared by api and app)
  ui/         Design tokens, primitives and a react-native-svg chart kit (works on web and native)
docs/         PLAN.md and PLAN-V2.md (build plans), HOSTING.md, screenshots/
```

Key design points:

- **Money is a whole number of the smallest unit everywhere.** The finance engine rejects fractional cents rather than rounding them silently.
  That is cents for most currencies and whole yen or won, despite field names like `amountCents`. Only the helpers in `packages/finance/src/money.ts` know how many decimals a currency has; use them to show, read or scale an amount instead of dividing by 100. Currencies are listed in `packages/schemas/src/currency.ts`.
- **One API contract.** `packages/schemas/src/endpoints.ts` lists every endpoint with its zod body, query and response schemas.
  - The server registers routes by iterating over it, and TypeScript forces a handler for each one.
  - The app calls the same endpoints through `createApiClient`.
  - In development the server validates every response against the contract.
- **Roles.** Parents use email and password; kids use a PIN on a device that has been given the family code once. Access tokens are short-lived JWTs with rotating refresh tokens, stored in SecureStore on mobile and localStorage on web. Kids can never reach `/real/*` or another member's data, and one helper enforces this.
- **Game clock.** Time advances lazily on each request, and every ten minutes on a running server so push notifications arrive on time. Each game month posts allowance and savings interest, settles loan payments (on time, late or missed, which feeds the credit score), reprices the funds, reopens recurring chores, snapshots history and checks achievements.
- **Balance check.** Once a day the server compares every play-money wallet with the sum of its transactions. If they differ, parents get a notification and the details show in **Family → Devices & data**. It only reports; it never changes a balance.
- **Parent controls.** For each child, parents choose which features are visible, the approval rules (spends over $X, loans, trades, savings withdrawals), allowance and auto-save %, the savings rate and the amount it applies to, and the loan limit and rate. Requests that need approval wait in the parent's inbox without moving any money.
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
| ![Forgot password](docs/screenshots/17-forgot-password.jpg) | ![Notifications](docs/screenshots/18-notifications.jpg) |
| ![CSV import preview](docs/screenshots/19-csv-import.jpg) | ![Add money to a goal](docs/screenshots/20-goal-add-money.jpg) |
| ![Family data and danger zone](docs/screenshots/21-family-data-danger-zone.jpg) | ![Account](docs/screenshots/22-account.jpg) |
| ![Kid savings goal](docs/screenshots/23-kid-save-goals.jpg) | ![Loan quote](docs/screenshots/24-kid-borrow-quote.jpg) |
| ![Kid notifications](docs/screenshots/25-kid-notifications.jpg) | ![iOS kid notifications](docs/screenshots/26-ios-kid-notifications.png) |

## Known limitations

- Real-money data is entered by hand only; there is no bank linking yet.
- Android builds are configured but not yet verified on an emulator.
- There is no email verification.
- Push notifications work in browsers and home-screen web apps only. The iOS and Android builds check for new notifications every 30 seconds while open.
- A move to an account you don't track here still counts as spending unless you give it the category **Transfer**.
- Screenshots in this README are from v1.
- No multi-household families.
- A family's currency is fixed at sign-up. Numbers are always written as 1,234.50 (1,234 in yen and won) with the symbol in front.
- The allowance day works on the Weekly clock only.
- Password-reset links point at the web app (`APP_URL`). Phones open them in the browser; there are no universal links / App Links yet, so `familydream://reset-password?token=…` only works when opened by hand.
- Sign-in lockouts and reset-email limits are kept in memory, so they reset when the API restarts and aren't shared across several API instances. Behind a proxy or tunnel, set `TRUST_PROXY` (a hop count or the proxy IPs) so limits apply per client.
- Notifications are never pruned (the list shows the newest 50).
- CSV import handles one account per file, reads dates as US month/day, and stores imported rows with source `MANUAL`.
- On iOS/Android, **Export data** goes through the share sheet as text and refuses very large families; export from the web app instead.
- Deleting a family also deletes its audit log. Keep evidence of deletions elsewhere if you need it for compliance.
- Kid privacy: kids' records hold only a first name, birth year and avatar emoji. A COPPA/GDPR-K review is needed before any public launch.
