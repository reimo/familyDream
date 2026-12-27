import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { LIABILITY_TYPES, type ImportResult, type ImportRow } from '@familydream/schemas';
import { Button, Card, ChipGroup, Divider, EmptyState, Field, Money, Pill, Row, T, colors, font, space, example, formatAmount, scaled } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { FormError, LoadingCards, Page, SectionHeader } from '@/components/shell/Page';
import { ACCOUNT_META, CATEGORY_EMOJI, shortDate } from '@/components/real/format';
import { REAL_QUERIES } from '@/components/real/transfers';
import { accountHref } from '@/components/real/links';

/** rows rendered in the preview; the rest are summarized (a statement can have thousands) */
const PREVIEW_LIMIT = 200;
/** a function, because the currency is only known once someone is signed in */
const sample = () => `Date,Description,Amount\n2026-11-01,Whole Foods Market,-${example(8215)}\n11/02/2026,Payroll ACME,"${formatAmount(scaled(250000))}"`;

const STATUS: Record<ImportRow['status'], { label: string; color: string }> = {
  new: { label: 'New', color: colors.green },
  duplicate: { label: 'Duplicate', color: colors.muted },
  error: { label: 'Error', color: colors.negative },
};

export default function ImportTransactions() {
  const params = useLocalSearchParams<{ accountId?: string }>();
  const accounts = useApiQuery('listAccounts');
  const [accountId, setAccountId] = useState<string | null>(params.accountId ?? null);
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [done, setDone] = useState<ImportResult | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const dry = useApiMutation('importTransactions', { invalidate: [] });
  const commit = useApiMutation('importTransactions', { invalidate: [...REAL_QUERIES] });

  const selected = accounts.data?.find((a) => a.id === accountId) ?? null;
  const newCount = preview?.rows.filter((r) => r.status === 'new').length ?? 0;

  const changeInput = (fn: () => void) => { fn(); setPreview(null); setDone(null); setLocalError(null); dry.reset(); commit.reset(); };

  const runPreview = () => {
    if (!accountId) return setLocalError('Pick the account these transactions belong to.');
    if (!csv.trim()) return setLocalError('Paste the contents of a CSV file first.');
    setLocalError(null);
    dry.mutate({ body: { accountId, csv, dryRun: true } }, { onSuccess: setPreview });
  };
  const runImport = () => {
    if (!accountId) return;
    commit.mutate({ body: { accountId, csv, dryRun: false } }, { onSuccess: (r) => { setDone(r); setPreview(null); } });
  };

  const pickFile = () => {
    // web only: a throwaway <input type="file">, read as text
    const doc = (globalThis as { document?: Document }).document;
    if (!doc) return;
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv,text/plain';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 1_000_000) return changeInput(() => setLocalError('That file is over 1 MB. Split it into smaller files.'));
      void file.text().then((text) => changeInput(() => { setCsv(text); setFileName(file.name); }));
    };
    input.click();
  };

  return (
    <Page
      title="Import transactions"
      subtitle="Bring in a CSV export from your bank. We'll skip anything you already have."
      back={params.accountId ? accountHref(params.accountId) : '/real/accounts'}
    >
      {done ? (
        <Card style={{ gap: space.md }}>
          <EmptyState
            emoji="✅"
            title={`Imported ${done.imported} transaction${done.imported === 1 ? '' : 's'}`}
            body={[
              done.duplicates ? `${done.duplicates} duplicate${done.duplicates === 1 ? '' : 's'} skipped` : null,
              done.errors ? `${done.errors} row${done.errors === 1 ? '' : 's'} couldn't be read` : null,
            ].filter(Boolean).join(' · ') || undefined}
          />
          <Row wrap>
            {accountId ? <Button title={`View ${selected?.name ?? 'account'}`} onPress={() => router.replace(accountHref(accountId))} style={{ flexGrow: 1 }} /> : null}
            <Button title="Import another file" kind="secondary" onPress={() => changeInput(() => { setCsv(''); setFileName(null); })} style={{ flexGrow: 1 }} />
          </Row>
        </Card>
      ) : (
        <Card style={{ gap: space.lg }}>
          {accounts.isPending ? <LoadingCards count={1} /> : null}
          {accounts.data && !accounts.data.length ? (
            <EmptyState emoji="🏦" title="Add an account first" body="Imported transactions are attached to one of your accounts." />
          ) : null}
          {accounts.data?.length ? (
            <ChipGroup
              label="Account"
              value={accountId}
              onChange={(v) => changeInput(() => setAccountId(v))}
              options={accounts.data.map((a) => ({ value: a.id, label: `${ACCOUNT_META[a.type].emoji} ${a.name}` }))}
            />
          ) : null}
          <View style={{ gap: space.xs }}>
            <Field
              label="CSV contents"
              value={csv}
              onChangeText={(v) => changeInput(() => { setCsv(v); setFileName(null); })}
              multiline
              numberOfLines={8}
              placeholder={sample()}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="CSV contents"
              style={{ minHeight: 160, textAlignVertical: 'top', fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), fontSize: font.size.sm }}
            />
            <T variant="caption">
              Needs a header row with a date, a description (or payee/memo) and an amount — or separate debit and credit columns.
              Money out should be negative (or in the debit column). Dates like 03/04/2026 are read as month/day (US style),
              and two-digit years 70–99 mean the 1900s (00–69 mean the 2000s).
            </T>
            {selected && LIABILITY_TYPES.includes(selected.type) ? (
              <T variant="caption" color={colors.negative}>
                {selected.name} is a {ACCOUNT_META[selected.type].label.toLowerCase()}: purchases and charges should be negative and payments positive.
                Some card exports use the opposite sign — check the preview before importing.
              </T>
            ) : null}
          </View>
          {Platform.OS === 'web' ? (
            <Row wrap style={{ alignItems: 'center' }}>
              <Button title="Choose a .csv file" icon="📄" kind="secondary" onPress={pickFile} />
              {fileName ? <T variant="caption">Loaded {fileName}</T> : null}
            </Row>
          ) : null}
          <FormError error={localError ?? dry.error ?? commit.error} />
          <Row wrap>
            <Button title="Preview" onPress={runPreview} loading={dry.isPending} kind={preview ? 'secondary' : 'primary'} style={{ flexGrow: 1 }} />
            {preview ? (
              <Button
                title={newCount ? `Import ${newCount} transaction${newCount === 1 ? '' : 's'}` : 'Nothing new to import'}
                onPress={runImport}
                disabled={!newCount}
                loading={commit.isPending}
                style={{ flexGrow: 1 }}
              />
            ) : null}
          </Row>
        </Card>
      )}

      {preview ? <PreviewTable result={preview} newCount={newCount} /> : null}
    </Page>
  );
}

function PreviewTable({ result, newCount }: { result: ImportResult; newCount: number }) {
  const shown = result.rows.slice(0, PREVIEW_LIMIT);
  return (
    <Card>
      <SectionHeader title="Preview" />
      <Row gap={space.sm} wrap style={{ marginBottom: space.sm }}>
        <Pill text={`${newCount} new`} color={STATUS.new.color} />
        <Pill text={`${result.duplicates} duplicate`} color={STATUS.duplicate.color} />
        <Pill text={`${result.errors} error${result.errors === 1 ? '' : 's'}`} color={STATUS.error.color} />
      </Row>
      {shown.map((r, i) => (
        <View key={`${r.line}-${i}`}>
          {i ? <Divider /> : null}
          <PreviewRow row={r} />
        </View>
      ))}
      {result.rows.length > shown.length ? (
        <T variant="caption" style={{ marginTop: space.sm }}>…and {result.rows.length - shown.length} more rows.</T>
      ) : null}
    </Card>
  );
}

function PreviewRow({ row }: { row: ImportRow }) {
  const s = STATUS[row.status];
  const faded = row.status !== 'new';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, opacity: row.status === 'duplicate' ? 0.6 : 1 }}>
      <T variant="caption" style={{ width: 36, fontVariant: ['tabular-nums'] }}>#{row.line}</T>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} style={{ fontSize: font.size.md, color: colors.ink, fontWeight: font.weight.medium }}>{row.description || '—'}</Text>
        <T variant="caption" numberOfLines={2} color={row.status === 'error' ? colors.negative : undefined}>
          {row.status === 'error'
            ? `${row.message ?? 'Could not read this row'}`
            : [shortDate(row.date), `${CATEGORY_EMOJI[row.category]} ${row.category}`, faded ? row.message : null].filter(Boolean).join(' · ')}
        </T>
        {row.transferMatch ? (
          <T variant="caption" color={colors.real.accent}>🔁 Links with {row.transferMatch.accountName}: {shortDate(row.transferMatch.date)} “{row.transferMatch.description}”</T>
        ) : null}
      </View>
      {row.status !== 'error' ? <Money cents={row.amountCents} signed variant="label" style={{ fontSize: font.size.md }} /> : null}
      <Pill text={s.label} color={s.color} />
    </View>
  );
}
