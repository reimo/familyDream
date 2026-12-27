import { View } from 'react-native';
import { useApiQuery } from '@/lib/api';
import { T, colors, radius, space } from '@familydream/ui';

/** Small box with the seeded demo credentials (test-only values from the README / seed); the server turns it off outside development. */
export function DemoHint({ variant = 'all' }: { variant?: 'all' | 'parent' | 'kid' }) {
  const config = useApiQuery('config');
  if (!config.data?.demo) return null;
  return (
    <View
      accessibilityLabel="Demo family sign-in details"
      style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line, borderRadius: radius.md, padding: space.md, gap: 2, backgroundColor: colors.surface }}
    >
      <T variant="caption" style={{ fontWeight: '700', letterSpacing: 0.8 }}>🧪 DEMO FAMILY</T>
      {variant !== 'kid' ? <T variant="caption">Parent: parent@familydream.test · demo1234</T> : null}
      {variant !== 'parent' ? <T variant="caption">Family code RIVERA · Mia PIN 1234 · Leo PIN 5678</T> : null}
    </View>
  );
}
