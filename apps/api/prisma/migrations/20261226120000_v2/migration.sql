-- v2. Written by hand as plain ADD COLUMNs: the generated version rebuilt "Family" with DROP TABLE,
-- which would cascade-delete every family's data if foreign keys were still enforced.

-- AlterTable
ALTER TABLE "Family" ADD COLUMN "lastSeenMonth" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Family" ADD COLUMN "lastCheckInAt" DATETIME;
ALTER TABLE "ChildSettings" ADD COLUMN "autopay" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ChildSettings" ADD COLUMN "matchPercent" REAL NOT NULL DEFAULT 0;
ALTER TABLE "ChildSettings" ADD COLUMN "matchCapCents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ChildSettings" ADD COLUMN "cashOut" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Transaction" ADD COLUMN "transferId" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "prevCategory" TEXT;
ALTER TABLE "VirtualTxn" ADD COLUMN "deliveredAt" DATETIME;
ALTER TABLE "Chore" ADD COLUMN "paused" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Notification" ADD COLUMN "pushedAt" DATETIME;
ALTER TABLE "KidGoal" ADD COLUMN "savedCents" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "TrustedDevice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "familyId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrustedDevice_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ServerSetting" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "TrustedDevice_tokenHash_key" ON "TrustedDevice"("tokenHash");
CREATE INDEX "TrustedDevice_familyId_idx" ON "TrustedDevice"("familyId");
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");
CREATE INDEX "Transaction_transferId_idx" ON "Transaction"("transferId");

-- Data: families are up to date with their own clock
UPDATE "Family" SET "lastSeenMonth" = "gameMonth";

-- Data: goals used to count the whole SAVE balance each. Share the balance out, oldest goal first.
UPDATE "KidGoal" SET "savedCents" = MAX(0, MIN("targetCents",
    COALESCE((SELECT w."balanceCents" FROM "Wallet" w WHERE w."userId" = "KidGoal"."userId" AND w."bucket" = 'SAVE'), 0)
  - COALESCE((SELECT SUM(g."targetCents") FROM "KidGoal" g
              WHERE g."userId" = "KidGoal"."userId" AND g."achievedAt" IS NULL
                AND (g."createdAt" < "KidGoal"."createdAt" OR (g."createdAt" = "KidGoal"."createdAt" AND g."id" < "KidGoal"."id"))), 0)))
WHERE "achievedAt" IS NULL;
