/**
 * @familydream/game — pure game rules shared by API and app.
 * CONTRACT (W0): names/signatures fixed; W3 implements. No I/O.
 */
import { ACHIEVEMENTS, LEVELS } from '@familydream/content';
import type { AgeBand } from '@familydream/content';

export const XP_REWARDS = {
  LESSON: 50,
  PERFECT_QUIZ: 25,
  ON_TIME_PAYMENT: 20,
  CHORE: 10,
  SAVE_MONTH: 5, // SAVE balance grew this game month
  LOAN_PAID_OFF: 40,
} as const;

/** Everything the API knows about a member's play, used to evaluate achievements. */
export interface MemberStats {
  saveBalanceCents: number;
  interestEarnedCents: number;
  totalEarnedCents: number; // allowance + chores + rewards
  givenCents: number;
  lessonsCompleted: number;
  perfectQuizzes: number;
  choresCompleted: number;
  onTimePayments: number;
  latePayments: number;
  loansTaken: number;
  loansPaidOff: number;
  creditScore: number;
  distinctFundsHeld: number;
  investedCents: number;
  budgetsSet: number;
  monthsSaveStreak: number; // consecutive game months SAVE grew
  level: number;
}

/** unlock rule per achievement id; every id in ACHIEVEMENTS must have an entry (enforced by tests) */
export const ACHIEVEMENT_RULES: Record<string, (s: MemberStats) => boolean> = {
  'first-deposit': (s) => s.saveBalanceCents > 0,
  'saver-100': (s) => s.saveBalanceCents >= 100_00,
  compounder: (s) => s.interestEarnedCents >= 10_00,
  'streak-3': (s) => s.monthsSaveStreak >= 3,
  'streak-6': (s) => s.monthsSaveStreak >= 6,
  'chore-champ': (s) => s.choresCompleted >= 10,
  'big-earner': (s) => s.totalEarnedCents >= 100_00,
  'first-lesson': (s) => s.lessonsCompleted >= 1,
  'perfect-quiz': (s) => s.perfectQuizzes >= 1,
  scholar: (s) => s.lessonsCompleted >= 10,
  'budget-boss': (s) => s.budgetsSet >= 1,
  'first-loan': (s) => s.loansTaken >= 1,
  'on-time-5': (s) => s.onTimePayments >= 5,
  'debt-free': (s) => s.loansPaidOff >= 1,
  'credit-700': (s) => s.creditScore >= 700,
  'credit-800': (s) => s.creditScore >= 800,
  'first-investment': (s) => s.investedCents > 0,
  diversifier: (s) => s.distinctFundsHeld >= 3,
  generous: (s) => s.givenCents >= 20_00,
  'level-5': (s) => s.level >= 5,
  'level-10': (s) => s.level >= 10,
};

/** ids of achievements newly unlocked (not in alreadyUnlocked), in ACHIEVEMENTS order */
export function evaluateAchievements(stats: MemberStats, alreadyUnlocked: string[]): string[] {
  const have = new Set(alreadyUnlocked);
  const out: string[] = [];
  for (const a of ACHIEVEMENTS) {
    if (have.has(a.id)) continue;
    const rule = ACHIEVEMENT_RULES[a.id];
    if (rule && rule(stats)) out.push(a.id);
  }
  return out;
}

export interface XpStateOut { xp: number; level: number; levelName: string; intoLevel: number; levelSize: number }
/**
 * Level for a total XP. intoLevel = xp above the level's minXp; levelSize = xp span to the next level.
 * At the top level there is no next level: levelSize = max(intoLevel, 1) so the bar shows full and never divides by 0.
 * Negative / non-finite xp is treated as 0.
 */
export function xpState(xp: number): XpStateOut {
  const total = Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0;
  let idx = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    if (total >= LEVELS[i]!.minXp) idx = i;
    else break;
  }
  const cur = LEVELS[idx] ?? { level: 1, name: 'Piggy Banker', minXp: 0 };
  const next = LEVELS[idx + 1];
  const intoLevel = total - cur.minXp;
  const levelSize = next ? next.minXp - cur.minXp : Math.max(intoLevel, 1);
  return { xp: total, level: cur.level, levelName: cur.name, intoLevel, levelSize };
}

/** CHILD: band from age (birthYear vs currentYear); <10 → '6-9', <14 → '10-13', else '14+'. PARENT → 'adult'. null birthYear child → '10-13' */
export function ageBand(role: 'PARENT' | 'CHILD', birthYear: number | null, currentYear: number): AgeBand {
  if (role === 'PARENT') return 'adult';
  if (birthYear === null || !Number.isFinite(birthYear)) return '10-13';
  const age = currentYear - birthYear;
  if (age < 10) return '6-9';
  if (age < 14) return '10-13';
  return '14+';
}

export type Feature = 'save' | 'borrow' | 'invest' | 'budget' | 'chores' | 'learn' | 'give';
const ALL_FEATURES: Feature[] = ['save', 'borrow', 'invest', 'budget', 'chores', 'learn', 'give'];
const YOUNG_FEATURES: Feature[] = ['save', 'chores', 'learn', 'give', 'budget'];

/** default visible features for a new child by band (6-9: save, chores, learn, give, budget; older: all) */
export function defaultFeatures(band: AgeBand): Array<'save' | 'borrow' | 'invest' | 'budget' | 'chores' | 'learn' | 'give'> {
  return band === '6-9' ? [...YOUNG_FEATURES] : [...ALL_FEATURES];
}

/** XP for finishing a lesson: lesson.xp + PERFECT_QUIZ bonus when quizScore === 1 */
export function lessonXp(lessonXpValue: number, quizScore: number): number {
  return lessonXpValue + (quizScore === 1 ? XP_REWARDS.PERFECT_QUIZ : 0);
}

/** "$0.42", "$1,234.56", "-$3.00" */
export function formatCents(cents: number): string {
  const c = Math.round(cents);
  const sign = c < 0 ? '-' : '';
  const abs = Math.abs(c);
  const dollars = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const rest = (abs % 100).toString().padStart(2, '0');
  return `${sign}$${dollars}.${rest}`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** kid-friendly text for a monthly summary, e.g. "Your savings earned $0.42 interest!" */
export function monthSummaryMessages(input: { interestCents: number; allowanceCents: number; loanPaymentsDue: number; missedPayments: number }): string[] {
  const msgs: string[] = [];
  if (input.interestCents > 0) msgs.push(`Your savings earned ${formatCents(input.interestCents)} interest!`);
  if (input.allowanceCents > 0) msgs.push(`You got ${formatCents(input.allowanceCents)} in allowance.`);
  if (input.loanPaymentsDue > 0) msgs.push(`You have ${plural(input.loanPaymentsDue, 'loan payment')} due. Paying on time boosts your credit score!`);
  if (input.missedPayments > 0) msgs.push(`Uh oh, you missed ${plural(input.missedPayments, 'loan payment')}. Missed payments lower your credit score.`);
  if (msgs.length === 0) msgs.push('A quiet month. Keep saving and learning!');
  return msgs;
}
