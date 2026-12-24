import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchPreferenceRemote, setPreferenceRemote } from '~/data/remote';
import { useToaster } from '~/context/ToasterContext';
import { useAuth } from '~/hooks/useAuth';
import { hasE2EProfile } from '~/lib/e2eAuth';
import { isApiConfigured } from '~/lib/api';

const preferenceQueryKey = (userId: string | null | undefined, key: string) =>
  ['preference', userId, key] as const;

export function useUserPreference<T>(
  key: string,
  initial: T
): [T, (next: T | ((prev: T) => T)) => void] {
  const [localValue, setLocalValue] = useState(initial);
  const { profile } = useAuth();
  const { toast } = useToaster();
  const queryClient = useQueryClient();
  const userId = isApiConfigured && !hasE2EProfile() ? profile?.id : null;
  const remote = Boolean(userId);
  const queryKey = preferenceQueryKey(userId, key);
  const query = useQuery({
    queryKey,
    queryFn: async () => (await fetchPreferenceRemote<T>(key)) ?? initial,
    enabled: remote
  });
  const value = remote ? (query.data ?? initial) : localValue;

  useEffect(() => {
    if (!remote) setLocalValue(initial);
  }, [initial, remote]);

  const mutation = useMutation({
    scope: { id: `preference:${key}` },
    mutationFn: (next: T) => setPreferenceRemote(key, next),
    onMutate: async (next: T) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<T>(queryKey) ?? initial;
      queryClient.setQueryData(queryKey, next);
      return previous;
    },
    onError: (e, next, previous) => {
      queryClient.setQueryData<T>(queryKey, (value) => (value === next ? previous : value));
      toast({ title: '表示設定の保存に失敗しました', type: 'error' });
      console.error('preference sync failed', e);
    }
  });

  const update = (next: T | ((prev: T) => T)) => {
    const updated = typeof next === 'function' ? (next as (prev: T) => T)(value) : next;
    if (remote) mutation.mutate(updated);
    else setLocalValue(updated);
  };

  return [value, update];
}
