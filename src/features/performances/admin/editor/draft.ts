import {
  ENTRY_KIND_LABELS,
  EVENT_FORMAT_LABELS,
  LENGTH_LABELS,
  ORGANIZER_ROLE_LABELS,
  sourceUrlIsHttp
} from '~/features/performances/format';
import { canTagDebut } from '~/features/performances/entryTags';
import type {
  CoverStatus,
  EntryKind,
  EventFormat,
  LengthVariant,
  OrganizerRole,
  ParticipationStatus,
  PerformanceArtist,
  PerformanceCatalog,
  PerformanceCostume,
  PerformanceDraftPayload,
  PerformanceEvent,
  PerformanceRecord,
  PerformanceSong,
  PerformanceSource
} from '~/types/performance';
import { collectChanges } from '../draftChangeLabels';
import { hasCostumeSupport } from './costumeReview';

export interface EditorDraft {
  event: PerformanceEvent;
  performance: PerformanceRecord;
  songs: PerformanceSong[];
  artists: PerformanceArtist[];
  sources: PerformanceSource[];
  costumes: PerformanceCostume[];
}

export const LENGTH_OPTIONS: { value: LengthVariant; label: string }[] = [
  { value: 'full', label: LENGTH_LABELS.full },
  { value: 'half', label: LENGTH_LABELS.half },
  { value: 'one_chorus', label: LENGTH_LABELS.one_chorus },
  { value: 'short', label: LENGTH_LABELS.short },
  { value: 'other', label: LENGTH_LABELS.other },
  { value: 'unspecified', label: LENGTH_LABELS.unspecified }
];

export const FORMAT_OPTIONS: { value: EventFormat; label: string }[] = Object.entries(
  EVENT_FORMAT_LABELS
)
  .filter(([value]) => value !== 'festival')
  .map(([value, label]) => ({
    value: value as EventFormat,
    label
  }));

export const ROLE_OPTIONS: { value: OrganizerRole; label: string }[] = Object.entries(
  ORGANIZER_ROLE_LABELS
).map(([value, label]) => ({
  value: value as OrganizerRole,
  label
}));

export const KIND_OPTIONS: { value: EntryKind; label: string }[] = Object.entries(
  ENTRY_KIND_LABELS
).map(([value, label]) => ({
  value: value as EntryKind,
  label
}));

export const ARTIST_KIND_OPTIONS: { value: PerformanceArtist['kind'] | ''; label: string }[] = [
  { value: '', label: '種類を選択' },
  { value: 'group', label: 'グループ' },
  { value: 'unit', label: 'ユニット' },
  { value: 'solo', label: 'ソロ' },
  { value: 'guest', label: 'ゲスト' }
];

export const PARTICIPATION_OPTIONS: { value: ParticipationStatus; label: string }[] = [
  { value: 'present', label: '確認済み出演' },
  { value: 'absent', label: '確認済み不参加' },
  { value: 'partial', label: '一部出演' },
  { value: 'unknown', label: '不明' }
];

export function eligibleAt(member: PerformanceCatalog['members'][number], date: string) {
  if (member.joinedOn && date && member.joinedOn > date) return false;
  if (member.leftOn && date && member.leftOn < date) return false;
  return true;
}

export function makeDraft(
  catalog: PerformanceCatalog,
  performance: PerformanceRecord,
  event: PerformanceEvent
): EditorDraft {
  return {
    event: structuredClone(event),
    performance: structuredClone(performance),
    songs: structuredClone(catalog.songs),
    artists: structuredClone(catalog.artists),
    sources: structuredClone(catalog.sources),
    costumes: structuredClone(catalog.costumes ?? [])
  };
}

export const SONG_TITLE_LIST_ID = 'performance-song-titles';

const normalizeTitle = (title: string) => title.trim().normalize('NFKC').toLocaleLowerCase();

export function findSongByTitle(songs: PerformanceSong[], title: string) {
  const normalized = normalizeTitle(title);
  if (!normalized) return undefined;
  const matches = songs.filter((song) =>
    [song.title, ...song.aliases].some((candidate) => normalizeTitle(candidate) === normalized)
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export function catalogCoverStatus(song?: PerformanceSong): CoverStatus {
  return song?.repertoire === 'original' ? 'original' : 'unknown';
}

export function draftPayload(
  draft: EditorDraft,
  expectedEventVersion: number
): PerformanceDraftPayload {
  const { performance } = draft;
  const songIds = new Set(performance.entries.map((entry) => entry.songId));
  const songs = draft.songs.filter((song) => songIds.has(song.id));
  const sourceIds = new Set([
    ...referencedSourceIds(draft),
    ...songs.flatMap((song) => (song.releaseEvidence ?? []).map((evidence) => evidence.sourceId))
  ]);
  const artistIds = new Set(performance.entries.flatMap((entry) => entry.artistIds));
  return {
    event: draft.event,
    performance: {
      ...performance,
      revisionId: performance.status === 'unpublished' ? null : performance.revisionId,
      status: 'draft',
      updatedAt: new Date().toISOString()
    },
    songs,
    artists: draft.artists.filter((artist) => artistIds.has(artist.id)),
    sources: draft.sources.filter((source) => sourceIds.has(source.id)),
    costumes: draft.costumes,
    expectedEventVersion
  };
}

export function referencedSourceIds(draft: EditorDraft) {
  return [
    ...new Set([
      ...draft.event.evidence.map((evidence) => evidence.sourceId),
      ...draft.performance.sourceIds,
      ...(draft.performance.evidence ?? []).map((evidence) => evidence.sourceId),
      ...draft.performance.entries.flatMap((entry) =>
        entry.evidence.map((evidence) => evidence.sourceId)
      ),
      ...draft.performance.participation.flatMap((item) =>
        item.evidence.map((evidence) => evidence.sourceId)
      )
    ])
  ];
}

export function draftChanges(
  before: EditorDraft,
  after: EditorDraft,
  names: ReadonlyMap<string, string> = new Map()
) {
  const sections: [string, unknown, unknown][] = [
    ['イベント情報・タグ・根拠', before.event, after.event],
    [
      '公演枠・公開状態・時間',
      {
        label: before.performance.label,
        stageVenueName: before.performance.stageVenueName,
        sourceIds: before.performance.sourceIds,
        sourceSlots: before.performance.sourceSlots,
        scheduledStart: before.performance.scheduledStart,
        scheduledEnd: before.performance.scheduledEnd,
        durationMinutes: before.performance.durationMinutes,
        durationBasis: before.performance.durationBasis,
        completeness: before.performance.completeness,
        notes: before.performance.notes,
        costumes: before.performance.costumes,
        costumeReview: before.performance.costumeReview
      },
      {
        label: after.performance.label,
        stageVenueName: after.performance.stageVenueName,
        sourceIds: after.performance.sourceIds,
        sourceSlots: after.performance.sourceSlots,
        scheduledStart: after.performance.scheduledStart,
        scheduledEnd: after.performance.scheduledEnd,
        durationMinutes: after.performance.durationMinutes,
        durationBasis: after.performance.durationBasis,
        completeness: after.performance.completeness,
        notes: after.performance.notes,
        costumes: after.performance.costumes,
        costumeReview: after.performance.costumeReview
      }
    ],
    ['公演枠情報の根拠', before.performance.evidence ?? [], after.performance.evidence ?? []],
    ['順序・曲名・バージョン・歌唱者', before.performance.entries, after.performance.entries],
    ['メンバー参加状況と根拠', before.performance.participation, after.performance.participation],
    ['楽曲カタログ', before.songs, after.songs],
    ['アーティストカタログ', before.artists, after.artists],
    ['出典', before.sources, after.sources],
    ['衣装カタログ', before.costumes, after.costumes]
  ];
  return sections.flatMap(([label, oldValue, newValue]) =>
    collectChanges(label, oldValue, newValue, names)
  );
}

export type EditorTab =
  | 'setlist'
  | 'event'
  | 'slot'
  | 'costumes'
  | 'participation'
  | 'sources'
  | 'history';

export interface DraftError {
  tab: EditorTab;
  message: string;
}

export function validateDraft(draft: EditorDraft, catalog: PerformanceCatalog): DraftError[] {
  const errors: DraftError[] = [];
  const add = (tab: EditorTab, message: string) => errors.push({ tab, message });
  const costumeIds = new Set(draft.costumes.map((costume) => costume.id));
  if (!draft.event.title.trim()) add('event', 'イベント名を入力してください。');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.event.date))
    add('event', 'イベント日を YYYY-MM-DD で入力してください。');
  if (!draft.event.venueName.trim()) add('event', '会場を入力してください。');
  if (
    draft.performance.durationMinutes != null &&
    (!Number.isFinite(draft.performance.durationMinutes) || draft.performance.durationMinutes < 0)
  ) {
    add('slot', '出演時間は0以上の数値にしてください。');
  }
  for (const source of draft.sources) {
    if (!sourceUrlIsHttp(source.url))
      add('sources', `${source.title || '出典'}: URLは http(s) のみ登録できます。`);
    if (source.mediaUrls.some((url) => !sourceUrlIsHttp(url)))
      add('sources', `${source.title || '出典'}: 画像URLは http(s) のみ登録できます。`);
  }
  for (const entry of draft.performance.entries) {
    const entryCostumes = entry.costumes ?? [];
    if (entryCostumes.some((assignment) => !costumeIds.has(assignment.costumeId)))
      add('setlist', `${entry.position}番の衣装が衣装カタログにありません。`);
    if (entry.costumeReview?.reviewed && !entry.costumeReview.basis.trim())
      add('setlist', `${entry.position}番の衣装設定をもう一度確認してください。`);
    else if (
      entryCostumes.length > 0 &&
      !hasCostumeSupport(entry.evidence, draft.sources, entry.costumeReview)
    )
      add('setlist', `${entry.position}番の衣装設定を確認するか、出典を追加してください。`);
    if (
      (entry.tags ?? []).some((tag) => tag !== 'debut') ||
      new Set(entry.tags ?? []).size !== (entry.tags ?? []).length
    )
      add('setlist', `${entry.position}番のタグが正しくありません。`);
    if (entry.tags?.includes('debut')) {
      const evidence = entry.evidence.find(
        (evidence) =>
          evidence.fieldPath === 'tags.debut' &&
          evidence.quote?.trim() &&
          evidence.quote.includes(
            draft.songs.find((song) => song.id === entry.songId)?.title ?? '\u0000'
          ) &&
          /初披露|初お披露目|新曲[\s\S]*お披露目/.test(evidence.quote) &&
          draft.sources.some(
            (source) =>
              source.id === evidence.sourceId &&
              (source.kind === 'tweet' || source.kind === 'official') &&
              source.excerpt?.includes(evidence.quote!)
          )
      );
      if (
        entry.kind !== 'song' ||
        !canTagDebut(draft.songs.find((song) => song.id === entry.songId)) ||
        !evidence
      )
        add('setlist', `${entry.position}番の初披露は対象楽曲と原文の引用を確認してください。`);
    }
    if (entry.kind === 'song' && !entry.songId && !entry.rawTitle.trim())
      add('setlist', `${entry.position}番の曲名を入力するか、内容未確認として登録してください。`);
    if (
      entry.evidence.some(
        (evidence) => !draft.sources.some((source) => source.id === evidence.sourceId)
      )
    )
      add('setlist', `${entry.position}番の根拠に存在しない出典があります。`);
  }
  if (
    (draft.performance.evidence ?? []).some(
      (evidence) => !draft.sources.some((source) => source.id === evidence.sourceId)
    )
  ) {
    add('slot', '公演枠情報の根拠に存在しない出典があります。');
  }
  const performanceCostumes = draft.performance.costumes ?? [];
  if (performanceCostumes.some((assignment) => !costumeIds.has(assignment.costumeId)))
    add('costumes', '公演全体の衣装が衣装カタログにありません。');
  if (draft.performance.costumeReview?.reviewed && !draft.performance.costumeReview.basis.trim()) {
    add('costumes', '公演全体の衣装設定をもう一度確認してください。');
  } else if (
    performanceCostumes.length > 0 &&
    !hasCostumeSupport(
      draft.performance.evidence ?? [],
      draft.sources,
      draft.performance.costumeReview
    )
  ) {
    add('costumes', '公演全体の衣装設定を確認するか、出典を追加してください。');
  }
  for (const participant of draft.performance.participation) {
    const asserted =
      participant.announcedStatus !== 'unknown' || participant.actualStatus !== 'unknown';
    const ownerReviewedAbsence =
      participant.actualStatus === 'absent' &&
      participant.announcedStatus === 'unknown' &&
      participant.reason.startsWith('Owner-reviewed correction: ') &&
      participant.reason.slice('Owner-reviewed correction: '.length).trim().length > 0 &&
      (participant.scope === 'event' ||
        draft.performance.entries.some((entry) => participant.scope === `entry:${entry.id}`));
    if (asserted && participant.evidence.length === 0 && !ownerReviewedAbsence)
      add(
        'participation',
        `${catalog.members.find((member) => member.id === participant.memberId)?.name ?? 'メンバー'}: 参加状況の根拠を追加してください。`
      );
  }
  return [...new Map(errors.map((error) => [error.message, error])).values()];
}

export function baseRevision(performance: PerformanceRecord) {
  if (performance.status === 'published') return performance.revisionId;
  return performance.status === 'draft' ? (performance.baseRevisionId ?? null) : null;
}

export function withRevision(draft: EditorDraft, saved: PerformanceRecord): EditorDraft {
  return {
    ...draft,
    performance: {
      ...draft.performance,
      revisionId: saved.revisionId,
      revisionNumber: saved.revisionNumber
    }
  };
}
