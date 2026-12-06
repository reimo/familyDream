/** Helpers to shape long month-by-month series for the chart kit. */

/** Pad series to the same length (with their last value, or 0 for paid-off balances) and downsample to ≤ maxPoints. */
export function alignSeries(series: number[][], maxPoints = 80, pad = 0): { data: number[][]; xLabels: string[] } {
  const len = Math.max(2, ...series.map((s) => s.length));
  const step = Math.max(1, Math.ceil(len / maxPoints));
  const idx: number[] = [];
  for (let i = 0; i < len; i += step) idx.push(i);
  if (idx[idx.length - 1] !== len - 1) idx.push(len - 1);
  const data = series.map((s) => idx.map((i) => (i < s.length ? s[i]! : pad)));
  const xLabels = idx.map((m) => monthsLabel(m));
  return { data, xLabels };
}

/** 0 → "Now", 7 → "7 mo", 30 → "2.5 yr" */
export function monthsLabel(m: number): string {
  if (m === 0) return 'Now';
  if (m < 24) return `${m} mo`;
  const y = m / 12;
  return `${Number.isInteger(y) ? y : y.toFixed(1)} yr`;
}

/** "3 years 4 months" */
export function durationText(months: number): string {
  if (months <= 0) return 'now';
  const y = Math.floor(months / 12);
  const m = months % 12;
  const parts = [];
  if (y) parts.push(`${y} year${y > 1 ? 's' : ''}`);
  if (m) parts.push(`${m} month${m > 1 ? 's' : ''}`);
  return parts.join(' ');
}
