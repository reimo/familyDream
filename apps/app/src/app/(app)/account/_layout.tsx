import { Stack } from 'expo-router';
import { colors } from '@familydream/ui';

/** Account is for everyone (parents and kids); the screen itself hides parent-only cards. */
export default function AccountLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
