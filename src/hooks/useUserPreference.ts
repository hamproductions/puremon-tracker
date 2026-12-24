import { useEffect, useState } from 'react';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchPreferenceRemote, setPreferenceRemote } from '~/data/remote';
import { useToaster } from '~/context/ToasterContext';
import { useAuth } from '~/hooks/useAuth';
import { hasE2EProfile } from '~/lib/e2eAuth';
import { isApiConfigured } from '~/lib/api';
import { SaveQueue } from '~/lib/saveQueue';

const saves = new SaveQueue<unknown>();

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
  const options = queryOptions({
    queryKey: ['preference', userId, key],
    queryFn: () => saves.read(async () => (await fetchPreferenceRemote<T>(key)) ?? initial)
  });
  const query = useQuery({ ...options, enabled: remote });
  const value = remote ? (query.data ?? initial) : localValue;

  useEffect(() => {
    if (!remote) setLocalValue(initial);
  }, [initial, remote]);

  const fail = (error: unknown) => {
    toast({ title: '表示設定の保存に失敗しました', type: 'error' });
    console.error('preference sync failed', error);
  };

  const update = (next: T | ((prev: T) => T)) => {
    const resolve = (current: T) =>
      typeof next === 'function' ? (next as (prev: T) => T)(current) : next;
    if (!remote) {
      setLocalValue(resolve);
      return;
    }
    const save = () => {
      const current = queryClient.getQueryData(options.queryKey) ?? initial;
      const updated = resolve(current);
      queryClient.setQueryData(options.queryKey, () => updated);
      saves.push(`${userId}:${key}`, current, {
        value: updated,
        save: (saved) => setPreferenceRemote(key, saved),
        onFail: (confirmed, error) => {
          queryClient.setQueryData(options.queryKey, () => confirmed as T);
          fail(error);
        }
      });
    };
    if (queryClient.getQueryData(options.queryKey) !== undefined) save();
    else queryClient.ensureQueryData(options).then(save, fail);
  };

  return [value, update];
}
