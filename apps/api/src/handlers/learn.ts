import { ACHIEVEMENTS, getLesson } from '@familydream/content';
import { xpState } from '@familydream/game';
import { completeLessonFor } from '../game/lessons';
import { notFound } from '../lib/errors';
import type { HandlerGroup } from '../types';
import { gameScope, resolveTargetUser } from './util';

export const learnHandlers = {
  async learnProgress({ db, auth, query, now }) {
    return gameScope(db, auth, now, async (tx) => {
      const user = await resolveTargetUser(tx, auth, query.userId);
      const [lessons, unlocks] = await Promise.all([
        tx.lessonProgress.findMany({ where: { userId: user.id }, orderBy: { completedAt: 'asc' } }),
        tx.achievementUnlock.findMany({ where: { userId: user.id } }),
      ]);
      const unlockedAt = new Map(unlocks.map((u) => [u.achievementId, u.unlockedAt.toISOString()]));
      const ids = [...ACHIEVEMENTS.map((a) => a.id), ...unlocks.map((u) => u.achievementId).filter((id) => !ACHIEVEMENTS.some((a) => a.id === id))];
      return {
        lessons: lessons.map((l) => ({ lessonId: l.lessonId, completedAt: l.completedAt.toISOString(), quizScore: l.quizScore })),
        achievements: ids.map((id) => ({ id, unlockedAt: unlockedAt.get(id) ?? null })),
        xp: xpState(user.xp),
      };
    });
  },

  async completeLesson({ db, auth, params, body, now }) {
    const lesson = getLesson(params.id ?? '');
    if (!lesson) throw notFound('Lesson not found', 'LESSON_NOT_FOUND');
    return gameScope(db, auth, now, async (tx, family) => {
      const { xpGained, newAchievements } = await completeLessonFor(tx, auth.id, lesson, body.quizScore, family.gameMonth);
      const user = await tx.user.findUniqueOrThrow({ where: { id: auth.id } });
      return { xpGained, xp: xpState(user.xp), newAchievements };
    });
  },
} satisfies HandlerGroup<'learnProgress' | 'completeLesson'>;
