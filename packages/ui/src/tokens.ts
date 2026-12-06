/** Design tokens. Two moods: `real` (calm, for parents' real money) and `play` (bright, for the game). */
export const palette = {
  ink: '#1C2333',
  inkSoft: '#4A5468',
  muted: '#8A93A6',
  line: '#E4E7EE',
  bg: '#F6F5F1',
  surface: '#FFFFFF',
  surfaceAlt: '#F0EEE8',

  navy: '#24345C',
  blue: '#3B6FE0',
  teal: '#14A38B',
  green: '#2E9E5B',
  lime: '#8BC34A',
  yellow: '#F5B82E',
  orange: '#F08A3C',
  red: '#E0524A',
  pink: '#E76FA8',
  purple: '#7C5CDB',
} as const;

export const colors = {
  ...palette,
  positive: palette.green,
  negative: palette.red,
  warning: palette.yellow,
  real: { primary: palette.navy, accent: palette.blue, tint: '#E8EDF8' },
  play: { primary: palette.purple, accent: palette.orange, tint: '#F1ECFD' },
  bucket: { SPEND: palette.blue, SAVE: palette.green, GIVE: palette.pink, INVEST: palette.orange },
  /** categorical series order for charts */
  series: [palette.blue, palette.orange, palette.teal, palette.purple, palette.pink, palette.yellow, palette.green, palette.red],
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 18, xl: 24, pill: 999 } as const;
export const font = {
  size: { xs: 12, sm: 14, md: 16, lg: 20, xl: 26, xxl: 34 },
  weight: { regular: '400', medium: '500', semibold: '600', bold: '700', heavy: '800' },
} as const;
export const shadow = {
  card: {
    shadowColor: '#1C2333',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
} as const;

/** breakpoints for responsive web layout */
export const breakpoints = { tablet: 768, desktop: 1024 } as const;
