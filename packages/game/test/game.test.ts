import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, LEVELS } from '@familydream/content';
import {
  ACHIEVEMENT_RULES,
  XP_REWARDS,
  ageBand,
  defaultFeatures,
  evaluateAchievements,
  lessonXp,
  monthSummaryMessages,
  xpState,
  type MemberStats,
} from '../src/index';

const ZERO: MemberStats = {
  saveBalanceCents: 0,
  interestEarnedCents: 0,
  totalEarnedCents: 0,
  givenCents: 0,
  lessonsCompleted: 0,
  perfectQuizzes: 0,
  choresCompleted: 0,
  onTimePayments: 0,
  latePayments: 0,
  loansTaken: 0,
  loansPaidOff: 0,
  creditScore: 650,
  distinctFundsHeld: 0,
  investedCents: 0,
  budgetsSet: 0,
  monthsSaveStreak: 0,
  level: 1,
};

/** minimal stats that should unlock each achievement */
const UNLOCKS: Record<string, Partial<MemberStats>> = {
  'first-deposit': { saveBalanceCents: 1 },
  'saver-100': { saveBalanceCents: 100_00 },
  compounder: { interestEarnedCents: 10_00 },
  'streak-3': { monthsSaveStreak: 3 },
  'streak-6': { monthsSaveStreak: 6 },
  'chore-champ': { choresCompleted: 10 },
  'big-earner': { totalEarnedCents: 100_00 },
  'first-lesson': { lessonsCompleted: 1 },
  'perfect-quiz': { perfectQuizzes: 1 },
  scholar: { lessonsCompleted: 10 },
  'budget-boss': { budgetsSet: 1 },
  'first-loan': { loansTaken: 1 },
  'on-time-5': { onTimePayments: 5 },
  'debt-free': { loansPaidOff: 1 },
  'credit-700': { creditScore: 700 },
  'credit-800': { creditScore: 800 },
  'first-investment': { investedCents: 1 },
  diversifier: { distinctFundsHeld: 3 },
  generous: { givenCents: 20_00 },
  'level-5': { level: 5 },
  'level-10': { level: 10 },
};

describe('achievement rules', () => {
  it('every achievement has exactly one rule and no extra rules exist', () => {
    const ids = ACHIEVEMENTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Object.keys(ACHIEVEMENT_RULES).sort()).toEqual([...ids].sort());
    expect(Object.keys(UNLOCKS).sort()).toEqual([...ids].sort());
  });

  it('fresh member unlocks nothing', () => {
    expect(evaluateAchievements(ZERO, [])).toEqual([]);
  });

  it.each(ACHIEVEMENTS.map((a) => a.id))('%s can fire', (id) => {
    const stats = { ...ZERO, ...UNLOCKS[id] };
    expect(evaluateAchievements(stats, [])).toContain(id);
    expect(evaluateAchievements(stats, [id])).not.toContain(id);
  });

  it('thresholds are exact (one below does not fire)', () => {
    expect(evaluateAchievements({ ...ZERO, saveBalanceCents: 99_99 }, [])).not.toContain('saver-100');
    expect(evaluateAchievements({ ...ZERO, interestEarnedCents: 9_99 }, [])).not.toContain('compounder');
    // ₩10,000 is about $10, not $100
    expect(evaluateAchievements({ ...ZERO, saveBalanceCents: 10_000 }, [], 10)).not.toContain('saver-100');
    expect(evaluateAchievements({ ...ZERO, saveBalanceCents: 100_000 }, [], 10)).toContain('saver-100');
    expect(evaluateAchievements({ ...ZERO, creditScore: 699 }, [])).not.toContain('credit-700');
    expect(evaluateAchievements({ ...ZERO, givenCents: 19_99 }, [])).not.toContain('generous');
    expect(evaluateAchievements({ ...ZERO, lessonsCompleted: 9 }, [])).not.toContain('scholar');
  });

  it('returns only new ids, in ACHIEVEMENTS order', () => {
    const maxed: MemberStats = {
      ...ZERO,
      saveBalanceCents: 1_000_00,
      interestEarnedCents: 50_00,
      totalEarnedCents: 500_00,
      givenCents: 50_00,
      lessonsCompleted: 12,
      perfectQuizzes: 12,
      choresCompleted: 30,
      onTimePayments: 10,
      loansTaken: 2,
      loansPaidOff: 2,
      creditScore: 820,
      distinctFundsHeld: 3,
      investedCents: 100_00,
      budgetsSet: 4,
      monthsSaveStreak: 8,
      level: 10,
    };
    const all = evaluateAchievements(maxed, []);
    expect(all).toEqual(ACHIEVEMENTS.map((a) => a.id));
    const some = evaluateAchievements(maxed, ['first-deposit', 'debt-free', 'unknown-id']);
    expect(some).toEqual(ACHIEVEMENTS.map((a) => a.id).filter((id) => id !== 'first-deposit' && id !== 'debt-free'));
  });
});

describe('xpState', () => {
  it('0 xp is level 1', () => {
    const s = xpState(0);
    expect(s).toMatchObject({ xp: 0, level: 1, levelName: LEVELS[0]!.name, intoLevel: 0 });
    expect(s.levelSize).toBe(LEVELS[1]!.minXp);
  });

  it('boundaries: one below, exactly at each level minXp', () => {
    for (let i = 1; i < LEVELS.length; i++) {
      const lv = LEVELS[i]!;
      const below = xpState(lv.minXp - 1);
      expect(below.level).toBe(LEVELS[i - 1]!.level);
      expect(below.intoLevel).toBe(below.levelSize - 1);
      const at = xpState(lv.minXp);
      expect(at.level).toBe(lv.level);
      expect(at.levelName).toBe(lv.name);
      expect(at.intoLevel).toBe(0);
      expect(at.levelSize).toBeGreaterThan(0);
    }
  });

  it('top level never has levelSize 0', () => {
    const top = LEVELS[LEVELS.length - 1]!;
    expect(xpState(top.minXp).levelSize).toBeGreaterThan(0);
    const far = xpState(top.minXp + 5000);
    expect(far.level).toBe(top.level);
    expect(far.intoLevel).toBe(5000);
    expect(far.levelSize).toBe(5000);
  });

  it('negative xp clamps to 0', () => {
    expect(xpState(-50)).toMatchObject({ xp: 0, level: 1, intoLevel: 0 });
  });
});

describe('ageBand', () => {
  it('parents are adult', () => expect(ageBand('PARENT', 1985, 2026)).toBe('adult'));
  it('null birthYear child → 10-13', () => expect(ageBand('CHILD', null, 2026)).toBe('10-13'));
  it('edges', () => {
    expect(ageBand('CHILD', 2020, 2026)).toBe('6-9'); // 6
    expect(ageBand('CHILD', 2017, 2026)).toBe('6-9'); // 9
    expect(ageBand('CHILD', 2016, 2026)).toBe('10-13'); // 10
    expect(ageBand('CHILD', 2013, 2026)).toBe('10-13'); // 13
    expect(ageBand('CHILD', 2012, 2026)).toBe('14+'); // 14
    expect(ageBand('CHILD', 2000, 2026)).toBe('14+');
    expect(ageBand('CHILD', 2023, 2026)).toBe('6-9'); // under 6 still youngest band
  });
});

describe('defaultFeatures', () => {
  it('6-9 gets the simple set', () => {
    expect(defaultFeatures('6-9').sort()).toEqual(['budget', 'chores', 'give', 'learn', 'save']);
  });
  it.each(['10-13', '14+', 'adult'] as const)('%s gets everything', (band) => {
    expect(defaultFeatures(band).sort()).toEqual(['borrow', 'budget', 'chores', 'give', 'invest', 'learn', 'save']);
  });
  it('returns a fresh array', () => {
    const a = defaultFeatures('6-9');
    a.push('invest');
    expect(defaultFeatures('6-9')).not.toContain('invest');
  });
});

describe('lessonXp', () => {
  it('adds perfect bonus only for a perfect score', () => {
    expect(lessonXp(60, 1)).toBe(60 + XP_REWARDS.PERFECT_QUIZ);
    expect(lessonXp(60, 2 / 3)).toBe(60);
    expect(lessonXp(60, 0)).toBe(60);
  });
});

describe('monthSummaryMessages', () => {
  it('builds kid-friendly messages', () => {
    const msgs = monthSummaryMessages({ interestCents: 42, allowanceCents: 500, loanPaymentsDue: 1, missedPayments: 2 });
    expect(msgs[0]).toBe('Your savings earned $0.42 interest!');
    expect(msgs.some((m) => m.includes('$5.00'))).toBe(true);
    expect(msgs.some((m) => m.includes('1 loan payment due'))).toBe(true);
    expect(msgs.some((m) => m.includes('missed 2 loan payments'))).toBe(true);
  });

  it('writes amounts in the given currency', () => {
    const [msg] = monthSummaryMessages({ interestCents: 42, allowanceCents: 0, loanPaymentsDue: 0, missedPayments: 0 }, { symbol: '¥', decimals: 0, scale: 1 });
    expect(msg).toBe('Your savings earned ¥42 interest!');
  });

  it('has a fallback for an empty month', () => {
    const busy = monthSummaryMessages({ interestCents: 0, allowanceCents: 0, loanPaymentsDue: 0, missedPayments: 0, earnedCents: 700, givenCents: 100, matchCents: 50 });
    expect(busy.join(' ')).toContain('$7.00');
    expect(busy).toHaveLength(3);
    expect(monthSummaryMessages({ interestCents: 0, allowanceCents: 0, loanPaymentsDue: 0, missedPayments: 0 })).toHaveLength(1);
  });
});
