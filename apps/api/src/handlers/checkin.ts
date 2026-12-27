import { lessonsForBand } from '@familydream/content';
import type { Tx } from '../db';
import type * as P from '../generated/prisma/client';
import { listApprovals } from '../game/actions';
import { listCashOuts } from '../game/cashout';
import { goalsFor } from '../game/goals';
import { listStoreOrders } from '../game/store';
import { monthRecap } from '../game/recap';
import { withSettings, type UserWithSettings } from '../game/core';
import { toChore, toFamily, toMember } from '../lib/mappers';
import type { HandlerGroup } from '../types';
import { gameScope } from './util';

const WEEK_MS = 7 * 86_400_000;

async function kidSummary(tx: Tx, family: P.Family, kid: UserWithSettings) {
  const member = toMember(kid);
  const features = member.settings?.visibleFeatures ?? [];
  const [recap, goals, chores, due, done] = await Promise.all([
    monthRecap(tx, kid.id, family.gameMonth, family.currency),
    goalsFor(tx, kid, family.gameMonth),
    tx.chore.findMany({ where: { assigneeId: kid.id, status: 'OPEN', paused: false }, orderBy: { createdAt: 'asc' } }),
    tx.loanPayment.findMany({ where: { dueMonth: family.gameMonth, status: 'UPCOMING', loan: { borrowerId: kid.id, status: 'ACTIVE' } } }),
    tx.lessonProgress.findMany({ where: { userId: kid.id }, select: { lessonId: true } }),
  ]);
  const seen = new Set(done.map((l) => l.lessonId));
  // prefer a lesson about something this kid can use; a parent may have hidden borrowing, say
  const open = lessonsForBand(member.ageBand).filter((l) => !seen.has(l.id));
  const next = features.includes('learn') ? (open.find((l) => !l.relatedFeature || features.includes(l.relatedFeature)) ?? null) : null;
  return {
    member,
    recap,
    goals,
    choresOpen: chores.map(toChore),
    loanDueCents: due.reduce((s, p) => s + Math.max(0, p.amountDueCents - p.paidCents), 0),
    lesson: next ? { id: next.id, title: next.title, emoji: next.emoji, minutes: next.minutes } : null,
  };
}

/** the weekly sit-down: everything a parent and the kids go through together, on one screen */
export const checkinHandlers = {
  async checkIn({ db, auth, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const kids = await tx.user.findMany({ where: { familyId: family.id, role: 'CHILD' }, include: withSettings, orderBy: { createdAt: 'asc' } });
      const summaries = [];
      for (const k of kids) summaries.push(await kidSummary(tx, family, k));
      return {
        lastCheckInAt: family.lastCheckInAt?.toISOString() ?? null,
        // a new family gets a week before the first reminder
        due: now.getTime() - (family.lastCheckInAt ?? family.createdAt).getTime() >= WEEK_MS,
        approvals: await listApprovals(tx, family.id, family.currency),
        cashOwed: await listCashOuts(tx, kids.map((k) => k.id), true),
        storeOwed: await listStoreOrders(tx, kids.map((k) => k.id), true),
        kids: summaries,
      };
    });
  },

  async completeCheckIn({ db, auth, now }) {
    return gameScope(db, auth, now, async (tx, family) => toFamily(await tx.family.update({ where: { id: family.id }, data: { lastCheckInAt: now } })));
  },
} satisfies HandlerGroup<'checkIn' | 'completeCheckIn'>;
