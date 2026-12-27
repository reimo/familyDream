# FamilyDream: plan for v2

> **Status, 2026-12-26:** phases 1, 2 and 4 are built and tested, on option B. Phase 3 is ready on the software side; the Cloudflare part needs your account ([HOSTING.md](HOSTING.md)). Phase 5 has not been started.
> Differences from the plan: push notifications cover browsers and home-screen web apps, not the iOS/Android builds; and backups stay on the same computer unless you set `BACKUP_DIR`.

2026-12-26. Follows [PLAN.md](PLAN.md) (v1, built). Based on signing in as Alex, Mia and Leo, reading the code, and testing rules on a copy of the database.

## Goal

One real family uses the app every week, and the numbers and lessons in it can be trusted. Opening it to other families comes after that.

## Decision needed first: what is play money worth?

The app never says. Mia can "spend" $25 on a game, but nothing records whether she gets the game.

| Option | Meaning | Cost |
|---|---|---|
| A. Pure game | Play money buys nothing real | None, but kids may lose interest |
| **B. Game with cash-out (recommended)** | Kids ask to turn play money into something real; a parent approves and marks it delivered | Small: one more approval type |
| C. Real allowance ledger | Balances are real money the parents owe | Large: play interest, loans and funds become real debts |

The phases below assume B.

## Phase 1: fix what gives wrong or unfair results

1. **Transfers count as income and spending.** Moving $500 from checking to savings added $500 to both. A $300 card payment did the same.
   Add a transfer type that links both sides, detect likely pairs on import, and leave them out of cash flow.
   *Done when:* both cases leave monthly income and spending unchanged.
2. **The Daily clock punishes kids for being away.** New families start on Daily, where one real day is one game month. After 8 days away, Mia had 15 missed payments across two loans and her score fell from 646 to 544, although she had enough in Spend to pay.
   Add a Weekly clock and make it the default. Add loan autopay from Spend, on by default. Do not mark payments missed for months nobody could have seen.
   *Done when:* 8 days away with money in Spend gives no missed payments.
3. **Every savings goal counts the whole Save balance.** With $100 saved, two $100 goals both show as reached.
   Let kids assign Save money to goals.
   *Done when:* goal amounts never add up to more than Save.
4. **Chores cannot be edited or deleted.** Add edit, pause and delete.
5. **Real-money goals are not tied to accounts.** Adding money to a goal changes only the goal's number. Show the linked account balance beside it and warn when goals exceed it.

## Phase 2: make it safe to put online

1. **Demo passwords show on every sign-in screen**, in production builds too. Show them in development only.
2. **Family codes are guessable and expose kids.** The code is the family name, and anyone who enters it sees the kids' names and avatars. 60 lookups in a row were all allowed. Use random codes, limit lookups, and remember trusted devices.
3. **Anyone who has seen the profile list can lock a kid out.** Five wrong tries block the correct PIN for five minutes, even with a wrong family code. Limit by device and address as well as by child, and let a parent unlock.
4. **Public sign-up** needs an off switch.
5. **Password reset emails** need a real provider.
6. **Backups:** a daily copy of the database, with a tested restore.
7. **Code backup:** push to a private GitHub repository.

## Phase 3: put it online for one family

Start with **Cloudflare Tunnel plus Cloudflare Access** in front of the current server. That keeps SQLite, transactions and the in-memory locks as they are. The computer running it must stay on.

Move to **Workers plus Turso** only when other families join. That needs the per-family lock and rate limits moved out of memory, and a new password-hashing library. D1 is not recommended: Prisma does not support transactions on it.

*Done when:* each family member signs in from their own phone away from home.

## Phase 4: make it a habit

1. Cash-out requests (option B).
2. A month recap: "You earned $0.37 interest, got $10 allowance, paid your bike loan." The text helper `monthSummaryMessages` exists but no screen uses it.
3. A weekly family check-in screen: approvals, chores, goals, one lesson to talk about.
4. Push notifications for approvals and payments due.
5. Parent matching on savings.
6. More lessons: scams and online safety, needs vs wants in ads, taxes, how real cards work.

## Phase 5: only if other families will use it

Children's privacy review (COPPA/GDPR-K), email verification, bank linking, Android testing, app store builds, two-household families.

## Teaching points to correct

- A child who never borrows stays at 650, while borrowing raised Mia to 718. Say plainly that not borrowing is fine.
- Mia's budget plans $40 on a $10 allowance. The app mentions it but still saves it; ask her to confirm.
- The minimum-payment lesson is hidden at Mia's age, yet its calculator appears on her Borrow screen. Match the two.

## Testing gap

All 289 tests pass, but none cover the screens; the browser tests planned in v1 were never written. Add them for parent sign-in, kid sign-in, a loan from request to payment, and CSV import before starting Phase 2.
