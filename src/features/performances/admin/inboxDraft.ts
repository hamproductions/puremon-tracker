import type {
  PerformanceCatalog,
  PerformanceEvent,
  PerformanceInboxPost,
  PerformanceInboxSlot,
  PerformanceRecord,
  SetlistEntry
} from '~/types/performance';

function normalizeSongTitle(value: string) {
  return value.normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g, ' ');
}

export function getInboxSlotIndex(slot: PerformanceInboxSlot, index: number) {
  return slot.slotIndex ?? index;
}

export function inboxSlotIsAssigned(slot: PerformanceInboxSlot | undefined) {
  return Boolean(
    slot?.performanceId ||
    slot?.matchStatus === 'draft' ||
    slot?.matchStatus === 'published' ||
    slot?.matchStatus === 'unpublished'
  );
}

export function attachInboxSlot(
  performance: PerformanceRecord,
  event: PerformanceEvent,
  catalog: PerformanceCatalog,
  post: PerformanceInboxPost,
  slot: PerformanceInboxSlot,
  slotIndex: number
) {
  const imported = createInboxDraft(event, catalog, post, slot, slotIndex);
  const nextPosition = Math.max(0, ...performance.entries.map((entry) => entry.position)) + 1;
  const importedSlots = imported.performance.sourceSlots ?? [];
  const sourceSlots = [...(performance.sourceSlots ?? [])];
  for (const sourceSlot of importedSlots) {
    if (
      !sourceSlots.some(
        (candidate) =>
          candidate.sourceId === sourceSlot.sourceId && candidate.slotIndex === sourceSlot.slotIndex
      )
    ) {
      sourceSlots.push(sourceSlot);
    }
  }
  return {
    performance: {
      ...performance,
      entries: [
        ...performance.entries,
        ...imported.performance.entries.map((entry, index) => ({
          ...entry,
          position: nextPosition + index
        }))
      ],
      sourceIds: [...new Set([...performance.sourceIds, ...imported.performance.sourceIds])],
      ...(sourceSlots.length ? { sourceSlots } : {})
    },
    catalog: imported.catalog
  };
}

export function createEvent(): PerformanceEvent {
  return {
    id: window.crypto.randomUUID(),
    title: '',
    date: '',
    venueName: '',
    region: '',
    format: 'unknown',
    organizerRole: 'unknown',
    occasions: [],
    access: 'unknown',
    status: 'completed',
    version: 0,
    evidence: []
  };
}

export function createInboxDraft(
  event: PerformanceEvent,
  catalog: PerformanceCatalog,
  post: PerformanceInboxPost,
  slot?: PerformanceInboxSlot,
  slotIndex?: number
): { performance: PerformanceRecord; catalog: PerformanceCatalog } {
  const songs = [...catalog.songs];
  const entries: SetlistEntry[] = (slot?.entries ?? []).map((entry) => {
    const { originalArtist, ...entryFields } = entry;
    const title = entry.rawTitle.trim();
    const normalizedTitle = normalizeSongTitle(title);
    const normalizedOriginalArtist = normalizeSongTitle(originalArtist ?? '');
    let song =
      entry.kind === 'song'
        ? songs.find(
            (candidate) =>
              normalizeSongTitle(candidate.originalArtist ?? '') === normalizedOriginalArtist &&
              [candidate.title, ...candidate.aliases].some(
                (candidateTitle) => normalizeSongTitle(candidateTitle) === normalizedTitle
              )
          )
        : undefined;
    if (!song && entry.kind === 'song' && originalArtist && title) {
      song = {
        id: window.crypto.randomUUID(),
        title,
        reading: '',
        aliases: [],
        originalArtist,
        repertoire: 'external'
      };
      songs.push(song);
    }
    return {
      ...entryFields,
      id: window.crypto.randomUUID(),
      songId: song?.id ?? null,
      rawTitle: entry.rawTitle,
      evidence: entry.evidence.length
        ? entry.evidence
        : [{ sourceId: post.source.id, fieldPath: `setlist.${entry.position}.title` }]
    };
  });
  const source = { ...post.source, excerpt: post.source.excerpt || post.text };
  const existingSourceIndex = catalog.sources.findIndex((candidate) => candidate.id === source.id);
  const sources = [...catalog.sources];
  if (existingSourceIndex >= 0) {
    const existingSource = sources[existingSourceIndex];
    sources[existingSourceIndex] = {
      ...existingSource,
      excerpt: existingSource.excerpt || source.excerpt,
      mediaUrls: existingSource.mediaUrls.length ? existingSource.mediaUrls : source.mediaUrls
    };
  } else {
    sources.push(source);
  }
  const sourceSlotIndex = slot?.slotIndex ?? slotIndex;
  const performance: PerformanceRecord = {
    id: window.crypto.randomUUID(),
    eventId: event.id,
    label: slot?.label ?? '',
    durationBasis: 'unknown',
    completeness: 'unknown',
    status: 'draft',
    revisionId: null,
    revisionNumber: 0,
    entries,
    participation: [],
    sourceIds: [source.id],
    ...(slot && sourceSlotIndex !== undefined && Number.isInteger(sourceSlotIndex)
      ? { sourceSlots: [{ sourceId: source.id, slotIndex: sourceSlotIndex }] }
      : {}),
    notes: '',
    updatedAt: new Date().toISOString()
  };
  return { performance, catalog: { ...catalog, songs, sources } };
}

export function newPerformance(event: PerformanceEvent): PerformanceRecord {
  return {
    id: window.crypto.randomUUID(),
    eventId: event.id,
    label: '',
    durationBasis: 'unknown',
    completeness: 'unknown',
    status: 'draft',
    revisionId: null,
    revisionNumber: 0,
    entries: [],
    participation: [],
    sourceIds: [],
    notes: '',
    updatedAt: new Date().toISOString()
  };
}
