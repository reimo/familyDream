/**
 * @familydream/content — lessons, quizzes and achievement definitions (static data).
 * CONTRACT (W0): types and export names are fixed; W3 fills in the data.
 */
import { LESSONS_DATA } from './lessons';
import { ACHIEVEMENTS_DATA, LEVELS_DATA } from './achievements';

export type AgeBand = '6-9' | '10-13' | '14+' | 'adult';

/** Interactive chart the app renders inside a lesson card. App maps each id to a component. */
export type LessonVisual =
  | 'compound-vs-simple'
  | 'rule-of-72'
  | 'min-payment-trap'
  | 'credit-gauge'
  | 'investing-fan'
  | 'budget-503020'
  | 'needs-vs-wants'
  | 'inflation'
  | null;

export interface LessonCard {
  title: string;
  /** plain text, 1–4 short sentences, age-appropriate */
  body: string;
  visual: LessonVisual;
}
export interface QuizQuestion {
  question: string;
  choices: string[];
  answerIndex: number;
  explanation: string;
}
export type LessonTopic = 'earning' | 'saving' | 'interest' | 'borrowing' | 'credit' | 'budgeting' | 'investing' | 'giving' | 'safety';
export interface Lesson {
  id: string; // kebab-case, stable
  title: string;
  emoji: string;
  topic: LessonTopic;
  /** bands that see this lesson. Adults see everything. */
  ageBands: AgeBand[];
  minutes: number;
  xp: number;
  cards: LessonCard[];
  quiz: QuizQuestion[];
  /** game feature this lesson unlocks/relates to (deep-link) */
  relatedFeature: 'save' | 'borrow' | 'invest' | 'budget' | 'chores' | 'give' | null;
}
export interface AchievementDef {
  id: string; // kebab-case, stable
  title: string;
  emoji: string;
  description: string;
  xp: number;
}
export interface LevelDef {
  level: number;
  name: string; // e.g. "Piggy Banker"
  minXp: number;
}

export const LESSONS: Lesson[] = LESSONS_DATA;
export const ACHIEVEMENTS: AchievementDef[] = ACHIEVEMENTS_DATA;
/** sorted ascending by minXp, first level has minXp 0 */
export const LEVELS: LevelDef[] = LEVELS_DATA;

export function lessonsForBand(band: AgeBand): Lesson[] {
  return band === 'adult' ? LESSONS : LESSONS.filter((l) => l.ageBands.includes(band));
}
export function getLesson(id: string): Lesson | undefined {
  return LESSONS.find((l) => l.id === id);
}
export function getAchievement(id: string): AchievementDef | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}
