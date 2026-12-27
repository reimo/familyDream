import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { T, colors, font, radius, space } from '@familydream/ui';
import { useApiQuery } from '@/lib/api';
import { AuthFrame } from '@/components/shell/AuthFrame';
import { DemoHint } from '@/components/shell/DemoHint';

function Choice({ emoji, title, body, mood, onPress }: { emoji: string; title: string; body: string; mood: 'real' | 'play'; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.lg, borderRadius: radius.lg,
        backgroundColor: colors[mood].tint, borderWidth: 2, borderColor: pressed ? colors[mood].primary : 'transparent',
      })}
    >
      <Text style={{ fontSize: 40 }}>{emoji}</Text>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: font.size.lg, fontWeight: font.weight.bold, color: colors[mood].primary }}>{title}</Text>
        <T variant="caption" color={colors.inkSoft}>{body}</T>
      </View>
      <Text style={{ fontSize: 24, color: colors[mood].primary }}>›</Text>
    </Pressable>
  );
}

export default function Welcome() {
  const config = useApiQuery('config');
  return (
    <AuthFrame>
      <View style={{ gap: space.xs }}>
        <T variant="title" style={{ textAlign: 'center' }}>Welcome!</T>
        <T style={{ textAlign: 'center' }}>Real money for grown-ups, a money game for the whole family.</T>
      </View>
      <View style={{ gap: space.md }}>
        <Choice emoji="🧑‍💼" title="I'm a parent" body="Sign in with your email" mood="real" onPress={() => router.push('/login')} />
        <Choice emoji="🧒" title="I'm a kid" body="Use your family code and PIN" mood="play" onPress={() => router.push('/kid')} />
      </View>
      {config.data?.signupOpen === false ? null : <Pressable accessibilityRole="button" accessibilityLabel="Create a family account" onPress={() => router.push('/signup')} style={{ alignItems: 'center', paddingVertical: space.sm }}>
        <Text style={{ color: colors.real.accent, fontWeight: font.weight.semibold, fontSize: font.size.md }}>New here? Create a family account →</Text>
      </Pressable>}
      <DemoHint />
    </AuthFrame>
  );
}
