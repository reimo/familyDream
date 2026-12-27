import type { NotificationKind } from '@familydream/schemas';

export const KIND_EMOJI: Record<NotificationKind, string> = {
  APPROVAL_NEEDED: '✋',
  REQUEST_APPROVED: '👍',
  REQUEST_DECLINED: '🙅',
  LOAN_PAYMENT_MISSED: '⏰',
  ACHIEVEMENT: '🏆',
  CHORE_PAID: '🧹',
  REWARD: '🎁',
  GOAL_REACHED: '🎯',
  SYSTEM: '📣',
  LOAN_PAYMENT_DUE: '📆',
  CASH_DELIVERED: '💵',
  STORE_DELIVERED: '🏪',
};

/** "just now", "5 min ago", "3 h ago", "2 days ago", then a date */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? 'yesterday' : `${d} days ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
