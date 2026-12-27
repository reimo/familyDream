import { Stack } from 'expo-router';
import { colors } from '@familydream/ui';

export default function PlayLayout() {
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
      <Stack.Screen name="index" options={{ headerShown: false, title: 'Play' }} />
      <Stack.Screen name="save" options={{ title: '🐷 Save' }} />
      <Stack.Screen name="borrow" options={{ title: '🏦 Family Bank' }} />
      <Stack.Screen name="invest" options={{ title: '🌱 Invest' }} />
      <Stack.Screen name="cash" options={{ title: '💵 Cash' }} />
      <Stack.Screen name="store" options={{ title: '🏪 Store' }} />
      <Stack.Screen name="budget" options={{ title: '📋 Budget' }} />
      <Stack.Screen name="spend" options={{ title: 'Spend', presentation: 'modal' }} />
      <Stack.Screen name="give" options={{ title: 'Give', presentation: 'modal' }} />
      <Stack.Screen name="move" options={{ title: 'Move money', presentation: 'modal' }} />
    </Stack>
  );
}
