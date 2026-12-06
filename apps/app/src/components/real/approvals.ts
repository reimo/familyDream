import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ApprovalItem } from '@familydream/schemas';
import { api } from '@/lib/api';

type Decision = 'APPROVE' | 'REJECT';
const KEY = ['approvals', {}] as const;

/**
 * Approve / reject with optimistic UI: the item disappears from the inbox (and the tab badge)
 * immediately; it is restored if the server call fails.
 */
export function useDecide() {
  const qc = useQueryClient();
  return useMutation<unknown, Error, { item: ApprovalItem; decision: Decision }, { prev?: ApprovalItem[] }>({
    mutationFn: ({ item, decision }) => api.call('decide', { params: { kind: item.kind, id: item.id }, body: { decision } }),
    onMutate: async ({ item }) => {
      await qc.cancelQueries({ queryKey: ['approvals'] });
      const prev = qc.getQueryData<ApprovalItem[]>(KEY);
      qc.setQueryData<ApprovalItem[]>(KEY, (old) => (old ?? []).filter((x) => !(x.id === item.id && x.kind === item.kind)));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(KEY, ctx.prev);
    },
    onSettled: () => {
      // balances, loans, chores and overview all change after a decision
      void qc.invalidateQueries();
    },
  });
}

export const KIND_META: Record<ApprovalItem['kind'], { label: string; emoji: string }> = {
  TXN: { label: 'Spend / transfer', emoji: '🛍️' },
  LOAN: { label: 'Loan request', emoji: '🏦' },
  CHORE: { label: 'Chore done', emoji: '🧹' },
};
