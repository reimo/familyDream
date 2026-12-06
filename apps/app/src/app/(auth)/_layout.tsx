import { Redirect, Stack } from 'expo-router';
import { colors } from '@familydream/ui';
import { useAuth } from '@/lib/auth';
import { Splash } from '@/components/shell/Splash';

export default function AuthLayout() {
  const { status, isParent } = useAuth();
  if (status === 'loading') return <Splash />;
  if (status === 'signedIn') return <Redirect href={isParent ? '/real' : '/play'} />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
