import { View } from 'react-native';
import { Card, Divider, EmptyState, T, colors } from '@familydream/ui';
import { useApiQuery } from '@/lib/api';
import { FormError, LoadingCards, Page, QueryView } from '@/components/shell/Page';
import { ApprovalRow } from '@/components/real/ApprovalCard';
import { useDecide } from '@/components/real/approvals';

export default function ApprovalsScreen() {
  const q = useApiQuery('approvals', {}, { refetchInterval: 30_000 });
  const decide = useDecide();
  return (
    <Page
      title="Approvals"
      subtitle="Requests from the kids that need a parent's OK."
      back="/family"
      onRefresh={() => q.refetch()}
      refreshing={q.isRefetching}
    >
      {decide.error ? <FormError error={decide.error} /> : null}
      <QueryView query={q} skeleton={<LoadingCards count={2} />}>
        {(items) => (
          <Card>
            {items.length === 0 ? (
              <EmptyState emoji="✅" title="All caught up" body="New spend, loan and chore requests will show up here." />
            ) : (
              <>
                <T variant="caption" color={colors.inkSoft}>{items.length} waiting</T>
                {items.map((it, i) => (
                  <View key={`${it.kind}-${it.id}`}>
                    {i ? <Divider /> : null}
                    <ApprovalRow item={it} onDecide={(decision) => decide.mutate({ item: it, decision })} />
                  </View>
                ))}
              </>
            )}
          </Card>
        )}
      </QueryView>
    </Page>
  );
}
