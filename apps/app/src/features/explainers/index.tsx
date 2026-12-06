import { Component, type ComponentType, type ReactNode } from 'react';
import type { LessonVisual } from '@familydream/content';
import { ChartFallback } from '../shared/layout';
import { Budget503020 } from './Budget503020';
import { CompoundVsSimple } from './CompoundVsSimple';
import { CreditGaugeDemo } from './CreditGauge';
import { Inflation } from './Inflation';
import { InvestingFan } from './InvestingFan';
import { MinPaymentTrap } from './MinPaymentTrap';
import { NeedsVsWants } from './NeedsVsWants';
import { RuleOf72 } from './RuleOf72';
import type { ExplainerProps } from './types';

export { Budget503020, CompoundVsSimple, CreditGaugeDemo, Inflation, InvestingFan, MinPaymentTrap, NeedsVsWants, RuleOf72 };
export { CreditScoreView } from './CreditGauge';
export type { ExplainerProps };

/** Lesson card visual id → interactive component (also reused on game screens). */
export const LESSON_VISUALS: Record<Exclude<LessonVisual, null>, ComponentType<ExplainerProps>> = {
  'compound-vs-simple': CompoundVsSimple,
  'rule-of-72': RuleOf72,
  'min-payment-trap': MinPaymentTrap,
  'credit-gauge': CreditGaugeDemo,
  'investing-fan': InvestingFan,
  'budget-503020': Budget503020,
  'needs-vs-wants': NeedsVsWants,
  inflation: Inflation,
};

/** Catches render errors from half-implemented finance functions so a chart never crashes the screen. */
export class ExplainerBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <ChartFallback /> : this.props.children;
  }
}

export function LessonVisualView({ visual, band }: { visual: LessonVisual; band?: ExplainerProps['band'] }) {
  if (!visual) return null;
  const C = LESSON_VISUALS[visual];
  if (!C) return null;
  return (
    <ExplainerBoundary>
      <C band={band} compact />
    </ExplainerBoundary>
  );
}
