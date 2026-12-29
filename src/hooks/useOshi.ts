import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchOshiRemote, setOshiRemote } from '~/data/remote';
import { oshiStore, useStore } from '~/data/store';
import { useToaster } from '~/context/ToasterContext';
import { useAuth } from '~/hooks/useAuth';
import { hasE2EProfile } from '~/lib/e2eAuth';
import { isApiConfigured } from '~/lib/api';
import { SaveQueue } from '~/lib/saveQueue';

const saves = new SaveQueue<boolean>();

const oshiQueryKey = (userId: string | null | undefined) => ['oshi', userId] as const;

function withOshi(list: string[], memberId: string, selected: boolean) {
  const others = list.filter((id) => id !== memberId);
  return selected ? [...others, memberId] : others;
}

export function useOshi({ cachedOnly = false } = {}) {
  const localOshi = useStore(oshiStore);
  const { profile, loading: authLoading } = useAuth();
  const { toast } = useToaster();
  const queryClient = useQueryClient();
  const userId = isApiConfigured && !hasE2EProfile() ? profile?.id : null;
  const remote = Boolean(userId);
  const key = oshiQueryKey(userId);
  const remoteQuery = useQuery({
    queryKey: key,
    queryFn: () => saves.read(fetchOshiRemote),
    enabled: remote && !cachedOnly
  });
  const oshi = remote ? (remoteQuery.data ?? []) : localOshi;

  const isOshi = (memberId: string | null) => (memberId ? oshi.includes(memberId) : false);

  const toggleOshi = (memberId: string) => {
    if (!remote) {
      oshiStore.update((list) => withOshi(list, memberId, !list.includes(memberId)));
      return;
    }
    const list = queryClient.getQueryData<string[]>(key);
    if (!list) return;
    const selected = !list.includes(memberId);
    const apply = (value: boolean) =>
      queryClient.setQueryData<string[]>(key, (current = []) => withOshi(current, memberId, value));
    apply(selected);
    saves.push(`${userId}:${memberId}`, !selected, {
      value: selected,
      save: (value) => setOshiRemote(memberId, value),
      onFail: (confirmed, error) => {
        apply(confirmed);
        toast({ title: '推しの保存に失敗しました', type: 'error' });
        console.error('oshi sync failed', error);
      }
    });
  };

  return {
    oshi,
    isOshi,
    toggleOshi,
    loading: authLoading || (remote && !cachedOnly && remoteQuery.isPending),
    error: remote && remoteQuery.isLoadingError
  };
}
