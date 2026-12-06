import { Stack } from 'expo-router';
import { colors } from '@familydream/ui';

export default function LearnLayout() {
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.purple,
        headerTitleStyle: { color: colors.ink, fontWeight: '700' },
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
        headerBackButtonDisplayMode: 'minimal',
      }}
    >
      <Stack.Screen name="index" options={{ title: '📚 Learn' }} />
      <Stack.Screen name="[id]" options={{ title: 'Lesson' }} />
    </Stack>
  );
}
