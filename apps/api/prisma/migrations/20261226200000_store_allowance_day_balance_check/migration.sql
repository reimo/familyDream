-- Plain ADD COLUMNs on purpose: a generated table rebuild would DROP "Family" and could cascade-delete its data.

-- AlterTable
ALTER TABLE "Family" ADD COLUMN "allowanceDay" INTEGER;
ALTER TABLE "Family" ADD COLUMN "timeZone" TEXT;
ALTER TABLE "Family" ADD COLUMN "balanceCheckAt" DATETIME;
ALTER TABLE "Family" ADD COLUMN "balanceIssues" TEXT;
ALTER TABLE "ChildSettings" ADD COLUMN "savingsCapCents" INTEGER;

-- CreateTable
CREATE TABLE "StoreItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "familyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "priceCents" INTEGER NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StoreItem_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "StoreItem_familyId_idx" ON "StoreItem"("familyId");
