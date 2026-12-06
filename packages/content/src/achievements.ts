import type { AchievementDef, LevelDef } from './index';

/**
 * Achievement catalogue. Ids are stable (persisted) — never rename.
 * Unlock rules live in @familydream/game (ACHIEVEMENT_RULES); every id here must have a rule there.
 */
export const ACHIEVEMENTS_DATA: AchievementDef[] = [
  // saving
  { id: 'first-deposit', title: 'First Deposit', emoji: '🐷', description: 'Put money into your Save bucket for the first time.', xp: 20 },
  { id: 'saver-100', title: 'Century Saver', emoji: '💯', description: 'Have $100 in your Save bucket.', xp: 50 },
  { id: 'compounder', title: 'Compounder', emoji: '🌱', description: 'Earn $10 of interest on your savings.', xp: 60 },
  { id: 'streak-3', title: 'Steady Saver', emoji: '🔥', description: 'Grow your savings 3 game months in a row.', xp: 40 },
  { id: 'streak-6', title: 'Saving Streaker', emoji: '☄️', description: 'Grow your savings 6 game months in a row.', xp: 80 },
  // earning
  { id: 'chore-champ', title: 'Chore Champ', emoji: '🧹', description: 'Complete 10 approved chores.', xp: 40 },
  { id: 'big-earner', title: 'Big Earner', emoji: '💪', description: 'Earn $100 in total from allowance, chores and rewards.', xp: 40 },
  // learning
  { id: 'first-lesson', title: 'Curious Mind', emoji: '📘', description: 'Finish your first lesson.', xp: 20 },
  { id: 'perfect-quiz', title: 'Perfect Score', emoji: '⭐', description: 'Answer every question in a quiz correctly.', xp: 30 },
  { id: 'scholar', title: 'Money Scholar', emoji: '🎓', description: 'Finish 10 lessons.', xp: 100 },
  // budgeting
  { id: 'budget-boss', title: 'Budget Boss', emoji: '📋', description: 'Set your first monthly budget.', xp: 30 },
  // borrowing & credit
  { id: 'first-loan', title: 'First Loan', emoji: '🏦', description: 'Get a loan approved by the Family Bank.', xp: 20 },
  { id: 'on-time-5', title: 'Right On Time', emoji: '⏰', description: 'Make 5 loan payments on time.', xp: 50 },
  { id: 'debt-free', title: 'Debt Free', emoji: '🎉', description: 'Pay off a loan completely.', xp: 60 },
  { id: 'credit-700', title: 'Credit 700 Club', emoji: '📈', description: 'Reach a credit score of 700.', xp: 60 },
  { id: 'credit-800', title: 'Credit 800 Club', emoji: '🏆', description: 'Reach a credit score of 800.', xp: 100 },
  // investing
  { id: 'first-investment', title: 'First Investment', emoji: '🌳', description: 'Invest money in a fund for the first time.', xp: 30 },
  { id: 'diversifier', title: 'Diversifier', emoji: '🧺', description: 'Hold all 3 play funds at the same time.', xp: 60 },
  // giving
  { id: 'generous', title: 'Generous Heart', emoji: '💝', description: 'Give $20 in total to causes you care about.', xp: 50 },
  // levels
  { id: 'level-5', title: 'Rising Star', emoji: '🌟', description: 'Reach level 5.', xp: 50 },
  { id: 'level-10', title: 'Top of the Class', emoji: '👑', description: 'Reach level 10, Money Master.', xp: 100 },
];

/** Ten levels; minXp strictly increasing from 0. */
export const LEVELS_DATA: LevelDef[] = [
  { level: 1, name: 'Piggy Banker', minXp: 0 },
  { level: 2, name: 'Coin Collector', minXp: 100 },
  { level: 3, name: 'Penny Planner', minXp: 250 },
  { level: 4, name: 'Smart Saver', minXp: 450 },
  { level: 5, name: 'Budget Builder', minXp: 700 },
  { level: 6, name: 'Interest Explorer', minXp: 1000 },
  { level: 7, name: 'Credit Captain', minXp: 1400 },
  { level: 8, name: 'Investing Ace', minXp: 1900 },
  { level: 9, name: 'Wealth Wizard', minXp: 2500 },
  { level: 10, name: 'Money Master', minXp: 3200 },
];
