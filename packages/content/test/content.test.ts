import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, LESSONS, LEVELS, getAchievement, getLesson, lessonsForBand } from '../src/index';

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;

describe('lessons', () => {
  it('has 16 lessons', () => expect(LESSONS).toHaveLength(16));

  it('ids are unique and kebab-case', () => {
    const ids = LESSONS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(KEBAB);
  });

  it.each(LESSONS.map((l) => [l.id, l] as const))('%s is well-formed', (_id, l) => {
    expect(l.title.length).toBeGreaterThan(0);
    expect(l.emoji.length).toBeGreaterThan(0);
    expect(l.ageBands.length).toBeGreaterThan(0);
    expect(l.cards.length).toBeGreaterThanOrEqual(3);
    expect(l.cards.length).toBeLessThanOrEqual(5);
    expect(l.quiz).toHaveLength(3);
    expect(l.xp).toBeGreaterThanOrEqual(40);
    expect(l.xp).toBeLessThanOrEqual(80);
    expect(l.minutes).toBeGreaterThanOrEqual(2);
    expect(l.minutes).toBeLessThanOrEqual(5);
    for (const c of l.cards) {
      expect(c.title.length).toBeGreaterThan(0);
      expect(c.body.length).toBeGreaterThan(0);
    }
    for (const q of l.quiz) {
      expect(q.choices.length).toBeGreaterThanOrEqual(2);
      expect(Number.isInteger(q.answerIndex)).toBe(true);
      expect(q.answerIndex).toBeGreaterThanOrEqual(0);
      expect(q.answerIndex).toBeLessThan(q.choices.length);
      expect(new Set(q.choices).size).toBe(q.choices.length);
      expect(q.explanation.length).toBeGreaterThan(0);
    }
  });

  it.each(['6-9', '10-13', '14+'] as const)('band %s has at least 6 lessons', (band) => {
    expect(lessonsForBand(band).length).toBeGreaterThanOrEqual(6);
  });

  it('kids who can meet the minimum payment calculator (borrowing is on from 10) also get its lesson', () => {
    expect(lessonsForBand('10-13').map((l) => l.id)).toContain('min-payment-trap');
  });

  it('adults see every lesson', () => expect(lessonsForBand('adult')).toHaveLength(LESSONS.length));

  it('covers every signature visual', () => {
    const visuals = new Set(LESSONS.flatMap((l) => l.cards.map((c) => c.visual)));
    for (const v of ['compound-vs-simple', 'rule-of-72', 'min-payment-trap', 'credit-gauge', 'investing-fan', 'budget-503020', 'needs-vs-wants', 'inflation'] as const) {
      expect(visuals.has(v)).toBe(true);
    }
  });

  it('getLesson finds by id', () => {
    expect(getLesson('rule-of-72')?.title).toBe('The Rule of 72');
    expect(getLesson('nope')).toBeUndefined();
  });
});

describe('achievements', () => {
  it('has ~20 achievements with unique kebab-case ids', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(18);
    const ids = ACHIEVEMENTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of ACHIEVEMENTS) {
      expect(a.id).toMatch(KEBAB);
      expect(a.title.length).toBeGreaterThan(0);
      expect(a.emoji.length).toBeGreaterThan(0);
      expect(a.description.length).toBeGreaterThan(0);
      expect(a.xp).toBeGreaterThan(0);
    }
  });

  it('getAchievement finds by id', () => {
    expect(getAchievement('debt-free')?.title).toBe('Debt Free');
    expect(getAchievement('nope')).toBeUndefined();
  });
});

describe('levels', () => {
  it('starts at 0 and is strictly increasing', () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(8);
    expect(LEVELS[0]!.minXp).toBe(0);
    LEVELS.forEach((l, i) => {
      expect(l.level).toBe(i + 1);
      expect(l.name.length).toBeGreaterThan(0);
      if (i > 0) expect(l.minXp).toBeGreaterThan(LEVELS[i - 1]!.minXp);
    });
  });
});
