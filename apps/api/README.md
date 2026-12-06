# @familydream/api

Fastify 5 + Prisma 7 (SQLite via `@prisma/adapter-libsql`) backend for FamilyDream.
Every route comes from the shared contract in `packages/schemas/src/endpoints.ts`.

## Run

```sh
cp apps/api/.env.example apps/api/.env      # optional; defaults work for local dev
pnpm --filter @familydream/api db:setup     # create/migrate prisma/dev.db and seed the demo family
pnpm --filter @familydream/api dev          # http://localhost:4300 (PORT overrides)
```

| Script | What it does |
|---|---|
| `dev` / `start` | `tsx watch src/server.ts` / `tsx src/server.ts` |
| `typecheck` / `build` | `prisma generate` + `tsc --noEmit` |
| `test` | Vitest + `fastify.inject` against a temp SQLite copy of the seeded DB |
| `db:setup` | generate client, `prisma migrate deploy`, seed |
| `db:seed` | (re)seed the Rivera family (deletes and recreates it) |
| `db:reset` | delete the SQLite file, migrate, seed |
| `db:migrate` | `prisma migrate dev` after editing `prisma/schema.prisma` |

## Demo logins (test-only)

- Parents: `parent@familydream.test` / `demo1234` (Alex), `sam@familydream.test` / `demo1234` (Sam)
- Kids: family code `RIVERA`, Mia PIN `1234`, Leo PIN `5678`

```sh
curl -s -XPOST localhost:4300/auth/login -H 'content-type: application/json' \
  -d '{"email":"parent@familydream.test","password":"demo1234"}'
```

The seed runs the real game engine for 9 game months with scripted actions (allowance, chores,
Mia's bike loan with one late payment, two fund purchases, lessons), then leaves three items in the
approvals inbox. The game clock is MANUAL; use `POST /family/advance`.

## Layout

```
prisma/schema.prisma      data model (strings for enums, JSON as text → portable to Postgres)
prisma/seed.ts            demo family; exports seed(db) for tests
src/app.ts                buildApp(): registers every contract endpoint, auth levels, zod validation, error shape, response checks
src/types.ts              Handlers type — one handler per endpoint, enforced by TypeScript
src/handlers/*            auth, family, real, game, learn (+ util.ts: resolveTargetUser, gameScope)
src/game/*                engine: wallets, tick (monthly clock), loans, approvals, achievements, overview
src/real/providers.ts     BankProvider interface + ManualProvider (Plaid etc. can slot in)
src/lib/*                 auth (argon2, JWT, rotating refresh tokens), errors, per-family lock, mappers
test/*                    API tests
```

## Notes

- Access tokens: HS256 JWT, 15 min. Refresh tokens: opaque, stored as SHA-256, 30 days, rotated on
  every use; reusing a spent token revokes all of that user's tokens.
- Errors: `{ error: CODE, message }` — 400 VALIDATION, 401, 403 (PARENT_ONLY, NOT_YOUR_DATA,
  FEATURE_DISABLED), 404, 409 (INSUFFICIENT_FUNDS, ALREADY_DECIDED), 429 (too many PIN tries).
- Outside production every response is parsed with its zod schema; mismatches are logged as `[contract]`.
- Postgres: switch `provider` in `schema.prisma` to `postgresql`, use `@prisma/adapter-pg` in `src/db.ts`,
  and regenerate migrations.
