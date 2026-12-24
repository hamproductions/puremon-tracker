import type {
  CoverStatus,
  PerformanceCatalog,
  PerformanceEvent,
  PerformanceRecord,
  PerformanceSong,
  PerformanceCostume
} from '~/types/performance';
import { getEvent } from './format';

interface RecordedAppearance {
  date: string;
  event: PerformanceEvent;
  performance: PerformanceRecord;
  daysSince: number;
}

export interface SongRecency {
  song: PerformanceSong;
  coverStatus: CoverStatus;
  performanceCount: number;
  latest: RecordedAppearance;
}

export interface CostumeRecency {
  costume: PerformanceCostume;
  isSongCostume: boolean;
  performanceCount: number;
  memberNames: string[];
  includesCommonAssignment: boolean;
  latest: RecordedAppearance;
}

function daysBetween(today: string, date: string) {
  const start = Date.parse(`${date}T00:00:00Z`);
  const end = Date.parse(`${today}T00:00:00Z`);
  return Number.isFinite(start) && Number.isFinite(end)
    ? Math.max(0, Math.floor((end - start) / 86_400_000))
    : 0;
}

export function getPerformanceRecency(
  catalog: PerformanceCatalog,
  performances: PerformanceRecord[],
  today: string
) {
  const songRecords = new Map<
    string,
    {
      song: PerformanceSong;
      coverStatus: CoverStatus;
      performanceIds: Set<string>;
      latest: RecordedAppearance;
    }
  >();
  const costumeRecords = new Map<
    string,
    {
      costume: PerformanceCostume;
      performanceIds: Set<string>;
      memberIds: Set<string>;
      includesCommonAssignment: boolean;
      latest: RecordedAppearance;
    }
  >();
  const recordedPerformances = performances.flatMap((performance) => {
    const event = getEvent(catalog, performance.eventId);
    return performance.status === 'published' &&
      event &&
      /^\d{4}-\d{2}-\d{2}$/.test(event.date) &&
      event.date <= today
      ? [{ performance, event }]
      : [];
  });
  const validMemberIds = new Set(catalog.members.map((member) => member.id));

  for (const { performance, event } of recordedPerformances) {
    const latest = {
      date: event.date,
      event,
      performance,
      daysSince: daysBetween(today, event.date)
    };
    for (const entry of performance.entries) {
      if (entry.kind !== 'song' || !entry.songId) continue;
      const song = catalog.songs.find((candidate) => candidate.id === entry.songId);
      if (!song) continue;
      const coverStatus =
        entry.coverStatus === 'cover' || song.repertoire === 'external'
          ? 'cover'
          : entry.coverStatus === 'original' || song.repertoire === 'original'
            ? 'original'
            : 'unknown';
      const key = `${song.id}|${coverStatus}`;
      const record = songRecords.get(key);
      if (record) {
        record.performanceIds.add(performance.id);
        if (event.date > record.latest.date) record.latest = latest;
      } else {
        songRecords.set(key, {
          song,
          coverStatus,
          performanceIds: new Set([performance.id]),
          latest
        });
      }
    }

    const assignments = new Map<
      string,
      { memberIds: Set<string>; includesCommonAssignment: boolean }
    >();
    const addAssignments = (values: NonNullable<PerformanceRecord['costumes']>) => {
      for (const assignment of values) {
        const memberIds = assignment.memberIds.filter((memberId) => validMemberIds.has(memberId));
        if (assignment.memberIds.length > 0 && memberIds.length === 0) continue;
        const record = assignments.get(assignment.costumeId) ?? {
          memberIds: new Set<string>(),
          includesCommonAssignment: false
        };
        if (assignment.memberIds.length === 0) record.includesCommonAssignment = true;
        memberIds.forEach((memberId) => record.memberIds.add(memberId));
        assignments.set(assignment.costumeId, record);
      }
    };
    addAssignments(performance.costumes ?? []);
    performance.entries.forEach((entry) => {
      if (entry.costumes !== undefined) addAssignments(entry.costumes);
    });

    for (const [costumeId, assignment] of assignments) {
      const costume = catalog.costumes?.find((candidate) => candidate.id === costumeId);
      if (!costume?.name.trim()) continue;
      const record = costumeRecords.get(costumeId);
      if (record) {
        record.performanceIds.add(performance.id);
        assignment.memberIds.forEach((memberId) => record.memberIds.add(memberId));
        record.includesCommonAssignment ||= assignment.includesCommonAssignment;
        if (event.date > record.latest.date) record.latest = latest;
      } else {
        costumeRecords.set(costumeId, {
          costume,
          performanceIds: new Set([performance.id]),
          memberIds: assignment.memberIds,
          includesCommonAssignment: assignment.includesCommonAssignment,
          latest
        });
      }
    }
  }

  const songs = [...songRecords.values()]
    .map((record) => ({
      song: record.song,
      coverStatus: record.coverStatus,
      performanceCount: record.performanceIds.size,
      latest: record.latest
    }))
    .sort(
      (a, b) =>
        b.latest.daysSince - a.latest.daysSince ||
        a.song.title.localeCompare(b.song.title, 'ja') ||
        a.coverStatus.localeCompare(b.coverStatus)
    );
  const costumes = [...costumeRecords.values()]
    .map((record) => ({
      costume: record.costume,
      isSongCostume: catalog.songs.some(
        (song) =>
          song.repertoire === 'original' &&
          song.title.normalize('NFKC').trim().toLocaleLowerCase() ===
            record.costume.name.normalize('NFKC').trim().toLocaleLowerCase()
      ),
      performanceCount: record.performanceIds.size,
      memberNames: catalog.members
        .filter((member) => record.memberIds.has(member.id))
        .map((member) => member.name),
      includesCommonAssignment: record.includesCommonAssignment,
      latest: record.latest
    }))
    .sort(
      (a, b) =>
        b.latest.daysSince - a.latest.daysSince ||
        a.costume.name.localeCompare(b.costume.name, 'ja')
    );

  return { songs, costumes };
}
