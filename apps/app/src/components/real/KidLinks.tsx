import { Pressable, Text } from 'react-native';
import { router, type Href } from 'expo-router';
import { Row, colors, space } from '@familydream/ui';

/** read-only views of a kid's game (screens owned by the game UI; they accept ?userId=) */
export function KidLinks({ id, name, inset = 56 }: { id: string; name: string; inset?: number }) {
  const go = (path: '/play' | '/chores' | '/trophies') => router.push({ pathname: path, params: { userId: id } } as unknown as Href);
  return (
    <Row gap={space.sm} wrap style={{ paddingLeft: inset, paddingBottom: space.sm }}>
      <LinkChip label="🎮 Game" a11y={`View ${name}'s game`} onPress={() => go('/play')} />
      <LinkChip label="🧹 Chores" a11y={`View ${name}'s chores`} onPress={() => go('/chores')} />
      <LinkChip label="🏆 Trophies" a11y={`View ${name}'s trophies`} onPress={() => go('/trophies')} />
    </Row>
  );
}

function LinkChip({ label, a11y, onPress }: { label: string; a11y: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={a11y} onPress={onPress} style={({ pressed }) => ({ paddingHorizontal: space.md, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.play.tint, opacity: pressed ? 0.7 : 1 })}>
      <Text style={{ color: colors.play.primary, fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}
