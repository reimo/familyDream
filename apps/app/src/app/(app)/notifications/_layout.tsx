import { Stack } from 'expo-router';
import { colors } from '@familydream/ui';

/** Notifications are for everyone (parents and kids). */
export default function NotificationsLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
