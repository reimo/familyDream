import type * as P from '../generated/prisma/client';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MONTH_MS: Record<string, number> = { WEEKLY: 7 * DAY, DAILY: DAY, HOURLY: HOUR };
/** on the chosen allowance day the game month ends at this local hour: in the morning, but not in the middle of the night */
const PAY_HOUR = 7;

type Clock = Pick<P.Family, 'gameClockMode' | 'lastTickAt' | 'allowanceDay' | 'timeZone'>;

/** what a clock on the wall in `tz` shows at `t`, written as if it were UTC */
function wallClock(t: number, tz: string): number {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, Number(x.value)])) as Record<string, number>;
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
}

/** first PAY_HOUR on weekday `day` (0 = Sunday) in `tz` that is later than `after`; daylight saving is respected */
export function nextPayDay(after: Date, day: number, tz: string): Date {
  const today = new Date(wallClock(after.getTime(), tz));
  for (let i = 0; ; i++) {
    const wanted = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + i, PAY_HOUR);
    if (new Date(wanted).getUTCDay() !== day) continue;
    // the offset at the guess can differ from the one at the result when clocks change in between: correct twice
    let t = wanted;
    for (let k = 0; k < 2; k++) t += wanted - wallClock(t, tz);
    if (t > after.getTime()) return new Date(t);
  }
}

/** when the running game month ends; null when only a parent moves time (MANUAL) */
export function nextMonthAt(f: Clock): Date | null {
  const period = MONTH_MS[f.gameClockMode];
  if (!period) return null;
  if (f.gameClockMode === 'WEEKLY' && f.allowanceDay != null) return nextPayDay(f.lastTickAt, f.allowanceDay, f.timeZone ?? 'UTC');
  return new Date(f.lastTickAt.getTime() + period);
}

/** every month end after lastTickAt that has passed by `now`, oldest first */
export function monthEndsUntil(f: Clock, now: Date): Date[] {
  const ends: Date[] = [];
  for (let next = nextMonthAt(f); next && next <= now; next = nextMonthAt({ ...f, lastTickAt: next })) ends.push(next);
  return ends;
}

/**
 * The lastTickAt to store when a family starts using `day`; `lastPaidAt` must be a real pay day, not an aligned one. The first pay day is in the future and at least half a
 * week after the last one, so changing the day neither pays twice in a row nor skips a week. The result is the pay
 * day before that one, which may itself still be ahead.
 */
export function alignToPayDay(lastPaidAt: Date, now: Date, day: number, tz: string): Date {
  const first = nextPayDay(new Date(Math.max(now.getTime(), lastPaidAt.getTime() + 3.5 * DAY)), day, tz);
  return nextPayDay(new Date(first.getTime() - 7.5 * DAY), day, tz);
}

/** when this family was last paid, or started its clock */
export const lastPayDay = (f: Pick<P.Family, 'lastPaidAt' | 'lastTickAt'>, now: Date): Date => f.lastPaidAt ?? new Date(Math.min(f.lastTickAt.getTime(), now.getTime()));

/**
 * lastTickAt for a WEEKLY clock that starts or changes now. It counts from the last real pay day, so switching back
 * and forth or trying out days never pushes the next one further away. Without a fixed day it is a week after the last
 * one, or the already `scheduled` pay day if that week is over.
 */
export function weeklyStart(paid: Date, now: Date, day: number | null, tz: string, scheduled?: Date | null): Date {
  if (day != null) return alignToPayDay(paid, now, day, tz);
  if (now.getTime() - paid.getTime() < 7 * DAY) return paid;
  return scheduled && scheduled > now ? new Date(scheduled.getTime() - 7 * DAY) : now;
}
