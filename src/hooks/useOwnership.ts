import { useEffect, useMemo, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchOwnershipRemote, replaceOwnershipRemote, setOwnershipRemote } from '~/data/remote';
import { ownershipStore, useStore } from '~/data/store';
import { useToaster } from '~/context/ToasterContext';
import { useAuth } from '~/hooks/useAuth';
import { hasE2EProfile } from '~/lib/e2eAuth';
import { clearAnonymousOwnershipState } from '~/lib/localProductState';
import { isApiConfigured } from '~/lib/api';
import { SaveQueue } from '~/lib/saveQueue';
import type { OwnershipMap } from '~/types';

const ownershipQueryKey = (userId: string | null | undefined) => ['ownership', userId] as const;

const saves = new SaveQueue<OwnershipMap>();

function withCounts(map: OwnershipMap, counts: OwnershipMap): OwnershipMap {
  return Object.fromEntries(Object.entries({ ...map, ...counts }).filter(([, count]) => count > 0));
}

export function mergeOwnershipForLogin(
  anonymous: OwnershipMap,
  remote: OwnershipMap
): OwnershipMap {
  return { ...anonymous, ...remote };
}

export function useOwnership() {
  const localOwnership = useStore(ownershipStore);
  const { profile, loading: authLoading } = useAuth();
  const { toast } = useToaster();
  const queryClient = useQueryClient();
  const migratedUsers = useRef(new Set<string>());
  const userId = isApiConfigured && !hasE2EProfile() ? profile?.id : null;
  const remote = Boolean(userId);
  const key = ownershipQueryKey(userId);
  const remoteQuery = useQuery({
    queryKey: key,
    queryFn: () => saves.read(fetchOwnershipRemote),
    enabled: remote
  });
  const ownership = remote ? (remoteQuery.data ?? {}) : localOwnership;

  useEffect(() => {
    if (!userId || !remoteQuery.isSuccess || migratedUsers.current.has(userId)) return;
    migratedUsers.current.add(userId);
    const anonymous = ownershipStore.get();
    if (Object.keys(anonymous).length === 0) return;
    const merged = mergeOwnershipForLogin(anonymous, remoteQuery.data ?? {});
    queryClient.setQueryData(key, merged);
    void replaceOwnershipRemote(merged)
      .then(() => {
        clearAnonymousOwnershipState();
      })
      .catch((e) => {
        migratedUsers.current.delete(userId);
        console.error('ownership sync failed', e);
      });
  }, [key, queryClient, remoteQuery.data, remoteQuery.isSuccess, userId]);

  const replaceRemote = useMutation({
    mutationFn: replaceOwnershipRemote,
    onMutate: (next: OwnershipMap) => {
      const previous = queryClient.getQueryData<OwnershipMap>(key) ?? {};
      queryClient.setQueryData(key, next);
      return previous;
    },
    onError: (e, _next, previous) => {
      if (previous) queryClient.setQueryData(key, previous);
      toast({ title: '所持状況の保存に失敗しました', type: 'error' });
      console.error('ownership sync failed', e);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  });

  const setCount = (id: string, count: number, legacyIds: string[] = []) => {
    const next = Math.max(0, Math.floor(count));
    const map = remote ? (queryClient.getQueryData<OwnershipMap>(key) ?? {}) : localOwnership;
    const before = Object.fromEntries(
      [id, ...legacyIds].map((cardId) => [cardId, map[cardId] ?? 0])
    );
    const after =
      next > 0
        ? { ...before, [id]: next }
        : Object.fromEntries(Object.keys(before).map((cardId) => [cardId, 0]));
    if (!remote) {
      ownershipStore.update((current) => withCounts(current, after));
      return;
    }
    const apply = (counts: OwnershipMap) =>
      queryClient.setQueryData<OwnershipMap>(key, (current) => withCounts(current ?? {}, counts));
    apply(after);
    saves.push(`${userId}:${id}`, before, {
      value: after,
      save: async (counts) => {
        if (counts[id] === 0)
          for (const legacyId of legacyIds)
            if (before[legacyId] > 0) await setOwnershipRemote(legacyId, 0);
        await setOwnershipRemote(id, counts[id]);
      },
      onFail: (confirmed, error) => {
        apply(confirmed);
        toast({ title: '所持状況の保存に失敗しました', type: 'error' });
        console.error('ownership sync failed', error);
      }
    });
  };

  const increment = (id: string, delta = 1) => {
    setCount(id, Math.max(0, (ownership[id] ?? 0) + delta));
  };

  const clearAll = () => {
    if (remote) {
      replaceRemote.mutate({});
      return;
    }
    ownershipStore.set({});
  };

  const importMerge = (incoming: OwnershipMap, mode: 'max' | 'replace' = 'max') => {
    if (remote) {
      const base = mode === 'replace' ? {} : ownership;
      const next = { ...base };
      for (const [id, count] of Object.entries(incoming)) {
        next[id] = mode === 'replace' ? count : Math.max(next[id] ?? 0, count);
      }
      const clean = Object.fromEntries(
        Object.entries(next).filter(([, count]) => count > 0)
      ) as OwnershipMap;
      replaceRemote.mutate(clean);
      return;
    }
    ownershipStore.update((map) => {
      if (mode === 'replace') return { ...incoming };
      const next = { ...map };
      for (const [id, count] of Object.entries(incoming)) {
        next[id] = Math.max(next[id] ?? 0, count);
      }
      return next;
    });
  };

  return useMemo(
    () => ({
      ownership,
      setCount,
      increment,
      clearAll,
      importMerge,
      loading: authLoading || (remote && remoteQuery.isPending),
      error: remote && remoteQuery.isLoadingError
    }),
    [ownership, remote, authLoading, remoteQuery.isPending, remoteQuery.isLoadingError]
  );
}

export function countOf(ownership: OwnershipMap, id: string): number {
  return ownership[id] ?? 0;
}
