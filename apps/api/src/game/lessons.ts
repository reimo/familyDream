import type { Lesson } from '@familydream/content';
import { lessonXp } from '@familydream/game';
import type { Tx } from '../db';
import { evaluateFor } from './achievements';
import { addXp } from './core';

/** first completion awards xp; repeats only keep the best quiz score */
export async function completeLessonFor(tx: Tx, userId: string, lesson: Lesson, quizScore: number, month: number, now: Date = new Date()) {
  const existing = await tx.lessonProgress.findUnique({ where: { userId_lessonId: { userId, lessonId: lesson.id } } });
  let xpGained = 0;
  if (!existing) {
    xpGained = lessonXp(lesson.xp, quizScore);
    await tx.lessonProgress.create({ data: { userId, lessonId: lesson.id, quizScore } });
    await addXp(tx, userId, xpGained);
  } else if (quizScore > existing.quizScore) {
    await tx.lessonProgress.update({ where: { id: existing.id }, data: { quizScore } });
  }
  const newAchievements = await evaluateFor(tx, userId, month, now);
  return { xpGained, newAchievements };
}
