import type { LessonTopic } from '@familydream/content';
import { colors } from '@familydream/ui';

export const TOPICS: Record<LessonTopic, { label: string; emoji: string; color: string }> = {
  earning: { label: 'Earning', emoji: '💵', color: colors.teal },
  saving: { label: 'Saving', emoji: '🐷', color: colors.green },
  interest: { label: 'Interest', emoji: '✨', color: colors.purple },
  borrowing: { label: 'Borrowing', emoji: '🏦', color: colors.blue },
  credit: { label: 'Credit', emoji: '⭐', color: colors.yellow },
  budgeting: { label: 'Budgeting', emoji: '📋', color: colors.teal },
  investing: { label: 'Investing', emoji: '🌱', color: colors.orange },
  safety: { label: 'Staying safe', emoji: '🛡️', color: colors.red },
  giving: { label: 'Giving', emoji: '💝', color: colors.pink },
};
