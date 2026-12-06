import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Row, T, colors, radius, space } from '@familydream/ui';
import { Takeaway } from '../shared/layout';
import { say } from '../shared/util';
import type { ExplainerProps } from './types';

const ITEMS: { emoji: string; name: string; need: boolean; why: string }[] = [
  { emoji: '🥦', name: 'Healthy food', need: true, why: 'Your body needs food to grow.' },
  { emoji: '🎮', name: 'New video game', need: false, why: 'Fun, but you can live without it.' },
  { emoji: '🧥', name: 'Winter coat', need: true, why: 'Keeps you warm and safe.' },
  { emoji: '🍭', name: 'Giant lollipop', need: false, why: 'Tasty treat — a want.' },
  { emoji: '💧', name: 'Water', need: true, why: 'Everyone needs water.' },
  { emoji: '👟', name: 'Light-up sneakers', need: false, why: 'Shoes are a need, fancy ones are a want!' },
  { emoji: '🏠', name: 'A home', need: true, why: 'A safe place to live is a need.' },
  { emoji: '🧸', name: 'Another teddy', need: false, why: 'Cute, but a want.' },
];

export function NeedsVsWants({ band }: ExplainerProps) {
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [last, setLast] = useState<{ ok: boolean; why: string } | null>(null);
  const done = i >= ITEMS.length;
  const item = ITEMS[i];

  const answer = (need: boolean) => {
    if (!item) return;
    const ok = item.need === need;
    if (ok) setScore((s) => s + 1);
    setLast({ ok, why: item.why });
    setI((x) => x + 1);
  };

  return (
    <View style={{ gap: space.md }}>
      {done ? (
        <View style={{ alignItems: 'center', gap: space.sm, padding: space.lg, backgroundColor: colors.play.tint, borderRadius: radius.lg }}>
          <Text style={{ fontSize: 44 }}>{score >= 7 ? '🏆' : score >= 5 ? '🌟' : '👍'}</Text>
          <T variant="heading">You sorted {score} of {ITEMS.length} right!</T>
          <Button mood="play" kind="secondary" title="Play again" onPress={() => { setI(0); setScore(0); setLast(null); }} />
        </View>
      ) : item ? (
        <View style={{ alignItems: 'center', gap: space.md, padding: space.lg, backgroundColor: colors.surfaceAlt, borderRadius: radius.lg }}>
          <T variant="caption">{i + 1} of {ITEMS.length} · Score {score}</T>
          <Text style={{ fontSize: 56 }} accessibilityLabel={item.name}>{item.emoji}</Text>
          <T variant="title">{item.name}</T>
          <Row gap={space.md}>
            <Button mood="play" title="Need" icon="✅" onPress={() => answer(true)} style={{ minWidth: 130 }} />
            <Button mood="play" kind="secondary" title="Want" icon="✨" onPress={() => answer(false)} style={{ minWidth: 130 }} />
          </Row>
        </View>
      ) : null}
      {last ? (
        <T style={{ textAlign: 'center' }} color={last.ok ? colors.green : colors.orange}>
          {last.ok ? '🎉 Yes! ' : '🤔 Not quite. '}{last.why}
        </T>
      ) : null}
      <Takeaway>
        {say(band, {
          young: 'Needs keep you safe and healthy. Wants are fun extras — pay for needs first!',
          mid: 'Needs come first in a budget; wants get whatever is left after saving.',
          teen: 'Many things have a "need" version and a "want" version — the difference is often where the money goes.',
        })}
      </Takeaway>
    </View>
  );
}
