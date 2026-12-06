import { Alert, Platform, Pressable, Text, View } from 'react-native';
import { Avatar, colors, font, radius, space } from '@familydream/ui';
import { useAuth } from '@/lib/auth';

export function confirmAction(title: string, message: string, ok: string, onOk: () => void) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(`${title}\n\n${message}`)) onOk();
    return;
  }
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: ok, style: 'destructive', onPress: onOk }]);
}

/** Avatar + "Sign out" pill for phone headers (the desktop sidebar has its own sign-out). */
export function AccountButton() {
  const { user, signOut } = useAuth();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Signed in as ${user?.displayName ?? ''}. Sign out`}
      onPress={() => confirmAction('Sign out?', 'You can sign back in any time.', 'Sign out', () => { void signOut(); })}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: 4, paddingRight: space.md, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, opacity: pressed ? 0.7 : 1 })}
    >
      <Avatar emoji={user?.avatar ?? '🙂'} size={28} />
      <View>
        <Text style={{ fontSize: font.size.xs, color: colors.inkSoft, fontWeight: font.weight.semibold }}>Sign out</Text>
      </View>
    </Pressable>
  );
}
