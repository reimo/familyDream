import type { Feature } from '@familydream/schemas';

export type TabName = 'real' | 'family' | 'play' | 'learn' | 'chores' | 'trophies';

export interface NavItem {
  name: TabName;
  label: string;
  icon: string;
  mood: 'real' | 'play';
  /** hidden for kids unless this game feature is visible */
  feature?: Feature;
}

export const PARENT_TABS: NavItem[] = [
  { name: 'real', label: 'Home', icon: '🏠', mood: 'real' },
  { name: 'family', label: 'Family', icon: '👪', mood: 'real' },
  { name: 'play', label: 'Play', icon: '🎮', mood: 'play' },
  { name: 'learn', label: 'Learn', icon: '📚', mood: 'play' },
];

export const KID_TABS: NavItem[] = [
  { name: 'play', label: 'Play', icon: '🎮', mood: 'play' },
  { name: 'chores', label: 'Chores', icon: '🧹', mood: 'play', feature: 'chores' },
  { name: 'learn', label: 'Learn', icon: '📚', mood: 'play', feature: 'learn' },
  { name: 'trophies', label: 'Trophies', icon: '🏆', mood: 'play' },
];

export const ALL_TABS: TabName[] = ['real', 'family', 'play', 'chores', 'learn', 'trophies'];
export const PARENT_ONLY: TabName[] = ['real', 'family'];
