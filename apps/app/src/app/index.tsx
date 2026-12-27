import { Redirect } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { Splash } from '@/components/shell/Splash';

export default function Index() {
  const { status, isParent } = useAuth();
  if (status === 'loading' || status === 'offline') return <Splash />;
  if (status === 'signedOut') return <Redirect href="/welcome" />;
  return <Redirect href={isParent ? '/real' : '/play'} />;
}
