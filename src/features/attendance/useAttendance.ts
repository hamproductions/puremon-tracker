import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { onlineManager, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchAttendanceRemote, setAttendanceRemote } from '~/data/remote';
import { attendanceStore, useStore } from '~/data/store';
import { useToaster } from '~/context/ToasterContext';
import { useAuth } from '~/hooks/useAuth';
import { hasE2EProfile } from '~/lib/e2eAuth';
import { isSupabaseConfigured } from '~/lib/supabase';

const attendanceQueryKey = (userId: string | null | undefined) => ['attendance', userId] as const;

interface AttendanceChange {
  ids: string[];
  attended: boolean;
  migration?: boolean;
}

function withAttendance(current: string[], ids: string[], attended: boolean) {
  const rest = current.filter((id) => !ids.includes(id));
  return attended ? [...rest, ...ids] : rest;
}

export function useAttendance() {
  const localIds = useStore(attendanceStore);
  const { profile, loading: authLoading } = useAuth();
  const { toast } = useToaster();
  const queryClient = useQueryClient();
  const userId = isSupabaseConfigured && !hasE2EProfile() ? profile?.id : null;
  const remote = Boolean(userId);
  const key = attendanceQueryKey(userId);
  const remoteQuery = useQuery({
    queryKey: key,
    queryFn: fetchAttendanceRemote,
    enabled: remote
  });

  const { mutate } = useMutation({
    mutationKey: ['attendance'],
    scope: { id: 'attendance' },
    networkMode: 'always',
    mutationFn: ({ ids, attended }: AttendanceChange) => setAttendanceRemote(ids, attended),
    onMutate: async ({ ids, attended }) => {
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<string[]>(
        key,
        (current) => current && withAttendance(current, ids, attended)
      );
    },
    onSuccess: (_data, { ids, migration }) => {
      if (migration) attendanceStore.update((current) => withAttendance(current, ids, false));
    },
    onError: (error, { ids, attended, migration }) => {
      queryClient.setQueryData<string[]>(
        key,
        (current) => current && withAttendance(current, ids, !attended)
      );
      if (attended && !migration) {
        attendanceStore.update((current) => withAttendance(current, ids, true));
        toast({ title: '通信できないため、この端末に保存しました', type: 'info' });
      } else if (!migration) {
        toast({ title: '参戦記録の保存に失敗しました', type: 'error' });
      }
      console.error('attendance sync failed', error);
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: ['attendance'] }) <= 1)
        void queryClient.invalidateQueries({ queryKey: key });
    }
  });

  const online = useSyncExternalStore(
    (listener) => onlineManager.subscribe(listener),
    () => onlineManager.isOnline(),
    () => true
  );

  useEffect(() => {
    const ids = attendanceStore.get();
    if (!online || !userId || !remoteQuery.isSuccess || ids.length === 0) return;
    const migrating = queryClient.isMutating({
      mutationKey: ['attendance'],
      predicate: ({ state }) => Boolean((state.variables as AttendanceChange).migration)
    });
    if (!migrating) mutate({ ids: [...ids], attended: true, migration: true });
  }, [mutate, online, queryClient, remoteQuery.isSuccess, userId]);

  const remoteIds = remoteQuery.data;
  const attended = useMemo(
    () => new Set(remote ? [...(remoteIds ?? []), ...localIds] : localIds),
    [localIds, remote, remoteIds]
  );

  const setAttended = (id: string, next: boolean) => {
    if (remote) {
      if (!next) attendanceStore.update((ids) => withAttendance(ids, [id], false));
      mutate({ ids: [id], attended: next });
    } else {
      attendanceStore.update((ids) => withAttendance(ids, [id], next));
    }
  };

  return {
    attended,
    setAttended,
    synced: remote,
    loading: authLoading || (remote && remoteQuery.isPending),
    error: remote && remoteQuery.isError && !remoteIds
  };
}
