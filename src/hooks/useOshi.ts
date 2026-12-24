import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchOshiRemote, setOshiRemote } from '~/data/remote';
import { oshiStore, useStore } from '~/data/store';
import { useToaster } from '~/context/ToasterContext';
import { useAuth } from '~/hooks/useAuth';
import { hasE2EProfile } from '~/lib/e2eAuth';
import { isApiConfigured } from '~/lib/api';

const oshiQueryKey = (userId: string | null | undefined) => ['oshi', userId] as const;

export function useOshi() {
  const localOshi = useStore(oshiStore);
  const { profile, loading: authLoading } = useAuth();
  const { toast } = useToaster();
  const queryClient = useQueryClient();
  const userId = isApiConfigured && !hasE2EProfile() ? profile?.id : null;
  const remote = Boolean(userId);
  const key = oshiQueryKey(userId);
  const remoteQuery = useQuery({
    queryKey: key,
    queryFn: fetchOshiRemote,
    enabled: remote
  });
  const oshi = remote ? (remoteQuery.data ?? []) : localOshi;

  const applySelection = (memberId: string, selected: boolean) =>
    queryClient.setQueryData<string[]>(key, (list = []) => [
      ...list.filter((id) => id !== memberId),
      ...(selected ? [memberId] : [])
    ]);

  const remoteMutation = useMutation({
    scope: { id: 'oshi' },
    mutationFn: ({ memberId, selected }: { memberId: string; selected: boolean }) =>
      setOshiRemote(memberId, selected),
    onMutate: async ({ memberId, selected }) => {
      await queryClient.cancelQueries({ queryKey: key });
      applySelection(memberId, selected);
    },
    onError: (e, { memberId, selected }) => {
      applySelection(memberId, !selected);
      toast({ title: '推しの保存に失敗しました', type: 'error' });
      console.error('oshi sync failed', e);
    }
  });

  const isOshi = (memberId: string | null) => (memberId ? oshi.includes(memberId) : false);

  const toggleOshi = (memberId: string) => {
    if (remote) {
      const selected = !oshi.includes(memberId);
      remoteMutation.mutate({ memberId, selected });
      return;
    }
    oshiStore.update((list) =>
      list.includes(memberId) ? list.filter((id) => id !== memberId) : [...list, memberId]
    );
  };

  return {
    oshi,
    isOshi,
    toggleOshi,
    loading: authLoading || (remote && remoteQuery.isPending),
    error: remote && remoteQuery.isError
  };
}
