import { Redirect, useSegments } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { colors } from '@familydream/ui';
import { useAuth, useFeature } from '@/lib/auth';
import { BottomBar, SideNav } from '@/components/shell/AppNav';
import { KID_TABS, PARENT_ONLY, PARENT_TABS } from '@/components/shell/nav';
import { useLayout } from '@/components/shell/layout';
import { Splash } from '@/components/shell/Splash';

/** Signed-in navigator: bottom tabs on phones, left sidebar on desktop web. Role-aware. */
export default function AppLayout() {
  const { status, isParent } = useAuth();
  const segments = useSegments();
  const { isDesktop } = useLayout();
  const showChores = useFeature('chores');
  const showLearn = useFeature('learn');

  if (status === 'loading' || status === 'offline') return <Splash />;
  if (status === 'signedOut') return <Redirect href="/welcome" />;

  // kids never see the parent's real-money or family-control screens
  const section = (segments as string[])[1];
  if (!isParent && section && (PARENT_ONLY as string[]).includes(section)) return <Redirect href="/play" />;

  const items = isParent
    ? PARENT_TABS
    : KID_TABS.filter((t) => (t.name === 'chores' ? showChores : t.name === 'learn' ? showLearn : true));
  const visible = new Set(items.map((i) => i.name as string));

  return (
    <Tabs
      backBehavior="history"
      tabBar={(props) => (isDesktop ? <SideNav {...props} items={items} /> : <BottomBar {...props} items={items} />)}
      screenOptions={{
        headerShown: false,
        tabBarPosition: isDesktop ? 'left' : 'bottom',
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="real" options={{ title: 'Home', href: visible.has('real') ? undefined : null }} />
      <Tabs.Screen name="family" options={{ title: 'Family', href: visible.has('family') ? undefined : null }} />
      <Tabs.Screen name="play" options={{ title: 'Play' }} />
      <Tabs.Screen name="chores" options={{ title: 'Chores', href: visible.has('chores') ? undefined : null }} />
      <Tabs.Screen name="learn" options={{ title: 'Learn', href: visible.has('learn') ? undefined : null }} />
      <Tabs.Screen name="trophies" options={{ title: 'Trophies', href: visible.has('trophies') ? undefined : null }} />
      {/* reached from the header / sidebar; the custom tab bars only draw their own items, so these never show as tabs. (href: null would make them unreachable) */}
      <Tabs.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Tabs.Screen name="account" options={{ title: 'Account' }} />
    </Tabs>
  );
}
