import { useState } from 'react';
import { View } from 'react-native';
import type { Member } from '@familydream/schemas';
import { Button, Field, Stepper, T, colors, space } from '@familydream/ui';
import { useApiMutation } from '@/lib/api';
import { FormError } from '@/components/shell/Page';
import { AvatarPicker, KID_AVATARS, PARENT_AVATARS } from './AvatarPicker';

const thisYear = new Date().getFullYear();
const isPin = (p: string) => /^\d{4}$/.test(p);

/** Name, age, avatar and a 4-digit PIN. Calls addChild; resets itself after success. */
export function AddKidForm({ onAdded, submitLabel = 'Add kid' }: { onAdded?: (m: Member) => void; submitLabel?: string }) {
  const add = useApiMutation('addChild', { invalidate: ['family', 'familyProfiles'] });
  const [name, setName] = useState('');
  const [age, setAge] = useState(9);
  const [avatar, setAvatar] = useState(KID_AVATARS[0]!);
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');

  const pinMismatch = pin2.length === 4 && pin !== pin2;
  const valid = name.trim().length > 0 && isPin(pin) && pin === pin2;
  const submit = () => {
    if (!valid || add.isPending) return;
    add.mutate(
      { body: { displayName: name.trim(), birthYear: thisYear - age, avatar, pin } },
      {
        onSuccess: (m) => {
          setName(''); setPin(''); setPin2(''); setAge(9);
          onAdded?.(m);
        },
      },
    );
  };

  return (
    <View style={{ gap: space.lg }}>
      <Field label="Kid's first name" value={name} onChangeText={setName} placeholder="e.g. Maya" autoCapitalize="words" accessibilityLabel="Kid's first name" maxLength={40} />
      <View style={{ gap: space.xs }}>
        <T variant="label">Age</T>
        <Stepper label="Age" value={age} onChange={setAge} min={4} max={18} format={(v) => `${v} years`} />
        <T variant="caption">
          {age < 10 ? 'Starts with saving, chores, giving and lessons. Borrowing and investing unlock in settings when you are ready.' : 'Gets the full game: saving, borrowing with a credit score, investing, budgeting and lessons.'}
        </T>
      </View>
      <AvatarPicker value={avatar} onChange={setAvatar} options={KID_AVATARS} mood="play" />
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <Field label="4-digit PIN" value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" secureTextEntry placeholder="••••" accessibilityLabel="Kid PIN" maxLength={4} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Repeat PIN" value={pin2} onChangeText={(v) => setPin2(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" secureTextEntry placeholder="••••" accessibilityLabel="Repeat kid PIN" maxLength={4} error={pinMismatch ? "PINs don't match" : null} />
        </View>
      </View>
      <T variant="caption" color={colors.inkSoft}>Your kid signs in with the family code and this PIN. You can change it later.</T>
      <FormError error={add.error} />
      <Button title={submitLabel} icon="➕" onPress={submit} loading={add.isPending} disabled={!valid} />
    </View>
  );
}

/** Invite a co-parent: they get their own email + password and see everything in the family. */
export function AddParentForm({ onAdded }: { onAdded?: (m: Member) => void }) {
  const add = useApiMutation('addParent', { invalidate: ['family'] });
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [avatar, setAvatar] = useState(PARENT_AVATARS[1]!);
  const valid = name.trim().length > 0 && /\S+@\S+\.\S+/.test(email.trim()) && password.length >= 8;

  return (
    <View style={{ gap: space.lg }}>
      <Field label="Their name" value={name} onChangeText={setName} placeholder="e.g. Sam Rivera" autoCapitalize="words" accessibilityLabel="Parent name" maxLength={40} />
      <Field label="Their email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="sam@example.com" accessibilityLabel="Parent email" />
      <Field label="Temporary password" value={password} onChangeText={setPassword} secureTextEntry placeholder="At least 8 characters" accessibilityLabel="Temporary password" error={password && password.length < 8 ? 'Use at least 8 characters' : null} />
      <AvatarPicker value={avatar} onChange={setAvatar} options={PARENT_AVATARS} />
      <T variant="caption" color={colors.inkSoft}>Share the password with them privately. They sign in with their email and can see and manage everything you can.</T>
      <FormError error={add.error} />
      <Button
        title="Add parent"
        icon="➕"
        loading={add.isPending}
        disabled={!valid}
        onPress={() =>
          add.mutate(
            { body: { displayName: name.trim(), email: email.trim().toLowerCase(), password, avatar } },
            { onSuccess: (m) => { setName(''); setEmail(''); setPassword(''); onAdded?.(m); } },
          )
        }
      />
    </View>
  );
}
