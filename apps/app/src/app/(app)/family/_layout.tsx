import { Redirect, Stack } from 'expo-router';
import { colors } from '@familydream/ui';
import { useAuth } from '@/lib/auth';

export default function FamilyLayout() {
  const { isParent, status } = useAuth();
  if (status === 'signedIn' && !isParent) return <Redirect href="/play" />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
