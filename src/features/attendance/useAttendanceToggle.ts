import { useQueryClient } from '@tanstack/react-query';
import { useToaster } from '~/context/ToasterContext';
import { PERFORMANCE_CATALOG_QUERY_KEY } from '~/features/performances/usePerformanceCatalog';
import { usePerformanceToday } from '~/features/performances/usePerformanceToday';
import type { PerformanceCatalog } from '~/types/performance';
import { getAttendanceStats } from './stats';
import { useAttendance } from './useAttendance';

export function useAttendanceToggle() {
  const attendance = useAttendance();
  const { attended, setAttended, loading, error } = attendance;
  const queryClient = useQueryClient();
  const { toast } = useToaster();
  const today = usePerformanceToday();

  const toggle = (id: string, next: boolean) => {
    setAttended(id, next);
    if (!next || loading || error) return;
    const catalog = queryClient.getQueryData<PerformanceCatalog>([
      ...PERFORMANCE_CATALOG_QUERY_KEY,
      'all'
    ]);
    if (!catalog?.performances.some((performance) => performance.id === id)) return;
    const before = getAttendanceStats(catalog, attended, today);
    const after = getAttendanceStats(catalog, new Set([...attended, id]), today);
    const known = new Set(before.heard.map(({ song }) => song.id));
    const added = after.heard.filter(({ song }) => !known.has(song.id));
    toast({
      type: 'success',
      title: `参戦${after.history.length}公演目`,
      description: added.length
        ? `はじめて聴いたオリジナル曲 +${added.length}（${after.heard.length}/${after.repertoireTotal}曲）`
        : `聴いたオリジナル曲 ${after.heard.length}/${after.repertoireTotal}曲`
    });
  };

  return { ...attendance, toggle };
}
