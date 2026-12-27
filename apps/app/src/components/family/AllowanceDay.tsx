import type { Family } from '@familydream/schemas';
import { ChipGroup, T, colors } from '@familydream/ui';
import { useApiMutation } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FormError } from '@/components/shell/Page';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

/** which weekday the game month ends on, and so when allowance and interest arrive; WEEKLY clock only */
export function AllowanceDay({ family }: { family: Family }) {
  const { refreshMe } = useAuth();
  const set = useApiMutation('setAllowanceDay', { invalidate: ['family', 'me'] });
  if (family.gameClockMode !== 'WEEKLY') return null;

  const choose = (v: string) => {
    const day = v === 'any' ? null : Number(v);
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    set.mutate({ body: { day, timeZone } }, { onSuccess: () => { void refreshMe(); } });
  };

  return (
    <>
      <ChipGroup
        label="Allowance day"
        mood="play"
        value={family.allowanceDay == null ? 'any' : String(family.allowanceDay)}
        onChange={choose}
        options={[{ value: 'any', label: 'Any day' }, ...ORDER.map((d) => ({ value: String(d), label: DAYS[d]! }))]}
      />
      <T variant="caption" color={colors.inkSoft}>
        {family.nextMonthAt ? `Next allowance: ${when(family.nextMonthAt)}. ` : ''}
        {family.allowanceDay == null ? 'It comes every seven days.' : 'It comes at 7 in the morning.'} Interest and loan payments happen at the same time.
      </T>
      <FormError error={set.error} />
    </>
  );
}

function when(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
}
