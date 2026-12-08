import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { FaPlus } from 'react-icons/fa6';
import { usePageContext } from 'vike-react/usePageContext';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Input } from '~/components/ui/input';
import { Text } from '~/components/ui/text';
import { PerformanceState } from '~/features/performances/components';
import { formatDate, getEvent, getPerformanceVenue } from '~/features/performances/format';
import {
  usePerformanceAdminActions,
  usePerformanceAdminCatalog,
  usePerformanceInbox
} from '~/features/performances/usePerformanceCatalog';
import type {
  PerformanceCatalog,
  PerformanceEvent,
  PerformanceInboxPost,
  PerformanceInboxSlot,
  PerformanceRecord,
  SetlistEntry
} from '~/types/performance';
import { EntityPicker, type EntityOption } from './EntityPicker';
import { PerformanceEditor } from './PerformanceEditor';
import { PerformanceInbox } from './PerformanceInbox';
import { PerformancePanel } from './PerformancePanel';

function useQueryPerformanceId() {
  const pageContext = usePageContext();
  const search = pageContext.urlParsed.search as Record<string, string | string[] | undefined>;
  const value = search.id;
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function normalizeSongTitle(value: string) {
  return value.normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g, ' ');
}

function getInboxSlotIndex(slot: PerformanceInboxSlot, index: number) {
  return slot.slotIndex ?? index;
}

function inboxSlotIsAssigned(slot: PerformanceInboxSlot | undefined) {
  return Boolean(
    slot?.performanceId ||
    slot?.matchStatus === 'draft' ||
    slot?.matchStatus === 'published' ||
    slot?.matchStatus === 'unpublished'
  );
}

function attachInboxSlot(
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

function createEvent(): PerformanceEvent {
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

function createInboxDraft(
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

function newPerformance(event: PerformanceEvent): PerformanceRecord {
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

function PerformanceQueueItem({
  performance,
  event,
  label,
  selected,
  showSetlist,
  future,
  onSelect
}: {
  performance: PerformanceRecord;
  event?: PerformanceEvent;
  label: string;
  selected: boolean;
  showSetlist?: boolean;
  future?: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      aria-pressed={selected}
      onClick={() => onSelect(performance.id)}
      justifyContent="start"
      borderColor={selected ? 'accent.default' : 'board.border'}
      h="auto"
      minH="12"
      py="3"
      px="3"
      color="fg.default"
      textAlign="left"
      bgColor={selected ? 'accent.subtle' : undefined}
      whiteSpace="normal"
    >
      <Stack gap="1" alignItems="start" w="full" minW="0">
        <Text fontSize="sm" fontWeight="semibold" lineClamp="2">
          {label}
        </Text>
        <Text color="fg.muted" fontSize="xs" overflowWrap="anywhere">
          {[
            event?.date ? formatDate(event.date) : undefined,
            event ? getPerformanceVenue(performance, event) : undefined
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {showSetlist ? (
          <Text color="fg.muted" fontSize="xs">
            {performance.entries.length
              ? `セットリストあり · ${performance.entries.length}項目`
              : future
                ? '開催前 · セットリスト待ち'
                : 'セットリスト未登録'}
          </Text>
        ) : null}
      </Stack>
    </Button>
  );
}

export function PerformanceAdmin() {
  const catalogQuery = usePerformanceAdminCatalog(true);
  const inboxQuery = usePerformanceInbox();
  const actions = usePerformanceAdminActions();
  const initialId = useQueryPerformanceId();
  const newLabelId = useId();
  const [selectedId, setSelectedId] = useState(initialId);
  const [newSlot, setNewSlot] = useState<PerformanceRecord | null>(null);
  const [editorImport, setEditorImport] = useState<{
    performance: PerformanceRecord;
    catalog: PerformanceCatalog;
  } | null>(null);
  const [editorResetVersion, setEditorResetVersion] = useState(0);
  const [creating, setCreating] = useState(false);
  const [newEventId, setNewEventId] = useState<string[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [newEvent, setNewEvent] = useState<PerformanceEvent | null>(null);
  const [newEditorCatalog, setNewEditorCatalog] = useState<PerformanceCatalog | null>(null);
  const [selectedPostId, setSelectedPostId] = useState('');
  const [actionError, setActionError] = useState('');
  const [performanceFilter, setPerformanceFilter] = useState('');
  const dirtyEditor = useRef<{ performanceId: string; dirty: boolean } | null>(null);
  const creationPanelRef = useRef<HTMLDivElement>(null);
  const primaryEditorRef = useRef<HTMLDivElement>(null);
  const [editorFocusRequest, setEditorFocusRequest] = useState(0);
  const catalog = catalogQuery.data;
  const performancesNewestFirst = useMemo(() => {
    if (!catalog) return [];
    const today = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const events = new Map(catalog.events.map((event) => [event.id, event]));
    return [...catalog.performances].sort((left, right) => {
      const leftEvent = events.get(left.eventId);
      const rightEvent = events.get(right.eventId);
      const statusOrder = (status: PerformanceRecord['status']) =>
        status === 'draft' ? 0 : status === 'published' ? 1 : 2;
      const leftFuture = left.status === 'draft' && (leftEvent?.date ?? '') > today;
      const rightFuture = right.status === 'draft' && (rightEvent?.date ?? '') > today;
      return (
        statusOrder(left.status) - statusOrder(right.status) ||
        Number(leftFuture) - Number(rightFuture) ||
        (leftFuture && rightFuture
          ? (leftEvent?.date ?? '').localeCompare(rightEvent?.date ?? '')
          : (rightEvent?.date ?? '').localeCompare(leftEvent?.date ?? '')) ||
        (leftEvent?.title ?? '').localeCompare(rightEvent?.title ?? '', 'ja') ||
        left.label.localeCompare(right.label, 'ja') ||
        left.id.localeCompare(right.id)
      );
    });
  }, [catalog]);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('id') ?? '';
    setSelectedId(id);
  }, [initialId]);

  useEffect(() => {
    if (!catalog || selectedId || newSlot) return;
    setSelectedId(performancesNewestFirst[0]?.id ?? '');
  }, [catalog, performancesNewestFirst, selectedId, newSlot]);

  useEffect(() => {
    if (!creating) return;
    const target = creationPanelRef.current?.querySelector('[role="combobox"]');
    if (target instanceof HTMLInputElement) target.focus();
  }, [creating]);

  useEffect(() => {
    if (!newSlot || creating) return;
    setEditorFocusRequest((request) => request + 1);
  }, [newSlot?.id, creating]);

  useEffect(() => {
    if (!editorFocusRequest) return;
    const frame = window.requestAnimationFrame(() => {
      const editor = primaryEditorRef.current;
      editor?.scrollIntoView({ block: 'start' });
      const target =
        Array.from(
          editor?.querySelectorAll<HTMLElement>(
            '[data-primary-editor-focus], input, textarea, select'
          ) ?? []
        ).find((element) => element.getClientRects().length > 0) ?? editor;
      target?.focus({ preventScroll: true });
      setEditorFocusRequest(0);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [editorFocusRequest, selectedId, creating]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (selectedId) params.set('id', selectedId);
    else params.delete('id');
    const suffix = params.toString();
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${suffix ? `?${suffix}` : ''}`
    );
  }, [selectedId]);

  const eventOptions = useMemo<EntityOption[]>(
    () =>
      [...(catalog?.events ?? [])]
        .sort(
          (left, right) =>
            right.date.localeCompare(left.date) || left.title.localeCompare(right.title, 'ja')
        )
        .map((event) => ({
          id: event.id,
          label: event.title,
          detail: [event.date, event.venueName].filter(Boolean).join(' · ')
        })),
    [catalog]
  );
  const selectedPerformance =
    newSlot?.id === selectedId
      ? newSlot
      : editorImport && editorImport.performance.id === selectedId
        ? editorImport.performance
        : (catalog?.performances.find((performance) => performance.id === selectedId) ?? null);
  const editorCatalog =
    newSlot && newEditorCatalog
      ? newEditorCatalog
      : editorImport?.performance.id === selectedId
        ? editorImport.catalog
        : (catalog as PerformanceCatalog | undefined);
  const selectedEvent =
    selectedPerformance && catalog
      ? newEvent?.id === selectedPerformance.eventId
        ? newEvent
        : getEvent(catalog, selectedPerformance.eventId)
      : newSlot && catalog
        ? getEvent(catalog, newSlot.eventId)
        : undefined;
  const canReplaceEditor = useCallback(
    (question: string) => {
      const dirty = dirtyEditor.current;
      const hasUnsavedNewDraft =
        newSlot?.id === selectedId &&
        (newSlot.entries.length > 0 || newSlot.sourceIds.length > 0 || newSlot.label.trim());
      if ((!dirty?.dirty || dirty.performanceId !== selectedId) && !hasUnsavedNewDraft) return true;
      const discard = window.confirm(`保存されていない変更を破棄して、${question}`);
      if (discard) dirtyEditor.current = null;
      return discard;
    },
    [newSlot, selectedId]
  );

  const canSwitchPerformance = useCallback(() => {
    if (creating && (newEventId.length > 0 || newLabel.trim())) {
      return window.confirm('入力中の公演枠の追加内容を破棄して、別の公演を開きますか？');
    }
    return canReplaceEditor('別の公演枠に切り替えますか？');
  }, [canReplaceEditor, creating, newEventId, newLabel]);

  function attachInboxPostSlot(
    post: PerformanceInboxPost,
    slot: PerformanceInboxSlot,
    index: number
  ) {
    if (
      !selectedPerformance ||
      !selectedEvent ||
      !editorCatalog ||
      selectedPerformance.status !== 'draft' ||
      newSlot?.id === selectedPerformance.id ||
      inboxSlotIsAssigned(slot)
    ) {
      return;
    }
    const sourceSlotIndex = getInboxSlotIndex(slot, index);
    if (
      selectedPerformance.sourceSlots?.some(
        (sourceSlot) =>
          sourceSlot.sourceId === post.source.id && sourceSlot.slotIndex === sourceSlotIndex
      )
    ) {
      return;
    }
    if (!canReplaceEditor('このセットリストを追加しますか？')) return;
    const attached = attachInboxSlot(
      selectedPerformance,
      selectedEvent,
      editorCatalog,
      post,
      slot,
      sourceSlotIndex
    );
    setEditorImport(attached);
    setEditorResetVersion((version) => version + 1);
    setActionError('');
  }

  const handleEditorDirtyChange = useCallback((performanceId: string, isDirty: boolean) => {
    if (isDirty) dirtyEditor.current = { performanceId, dirty: true };
    else if (dirtyEditor.current?.performanceId === performanceId) dirtyEditor.current = null;
  }, []);

  function choosePerformance(id: string) {
    if (id === selectedId) {
      if (creating) {
        const hasCreationInput = newEventId.length > 0 || Boolean(newLabel.trim());
        if (
          hasCreationInput &&
          !window.confirm('入力中の公演枠の追加内容を破棄して、公演編集に戻りますか？')
        ) {
          return;
        }
        setCreating(false);
      }
      setEditorFocusRequest((request) => request + 1);
      return;
    }
    if (!canSwitchPerformance()) return;
    setNewSlot(null);
    setEditorImport(null);
    setNewEvent(null);
    setNewEditorCatalog(null);
    setSelectedId(id);
    setActionError('');
    setCreating(false);
    setEditorFocusRequest((request) => request + 1);
  }

  async function handleSave(
    payload: Parameters<typeof actions.save>[0],
    expectedRevision: string | null
  ): Promise<PerformanceRecord> {
    setActionError('');
    try {
      const savedPerformance = await actions.save(payload, expectedRevision);
      dirtyEditor.current = null;
      if (newSlot?.id === payload.performance.id) {
        setNewSlot(null);
        setNewEvent(null);
        setNewEditorCatalog(null);
      }
      if (editorImport?.performance.id === payload.performance.id) setEditorImport(null);
      return savedPerformance;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setActionError(
        /stale|revision|concurrent/i.test(message)
          ? `競合を検出しました。入力内容は保持しています。最新のリビジョンを読み込んでから、差分を確認してください。詳細: ${message}`
          : `下書きを保存できませんでした。入力内容は保持しています。詳細: ${message}`
      );
      throw error;
    }
  }

  async function handlePublish(revisionId: string) {
    setActionError('');
    try {
      await actions.publish(revisionId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setActionError(`公開できませんでした。詳細: ${message}`);
      throw error;
    }
  }

  async function handleUnpublish(performanceId: string) {
    setActionError('');
    try {
      await actions.unpublish(performanceId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setActionError(`公開を取り下げられませんでした。詳細: ${message}`);
      throw error;
    }
  }

  async function handleRestore(revisionId: string) {
    setActionError('');
    try {
      await actions.restore(revisionId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setActionError(`リビジョンを復元できませんでした。詳細: ${message}`);
      throw error;
    }
  }

  if (catalogQuery.isPending) {
    return (
      <PerformanceState
        title="管理用カタログを読み込んでいます"
        description="管理データを読み込んでいます。"
      />
    );
  }
  if (catalogQuery.isError) {
    return (
      <PerformanceState
        title="管理用カタログを読み込めませんでした"
        description={`詳細: ${catalogQuery.error.message}`}
      >
        <Button variant="outline" onClick={() => void catalogQuery.refetch()}>
          再読み込み
        </Button>
      </PerformanceState>
    );
  }

  const adminCatalog = catalog as PerformanceCatalog;
  const performanceOptions = performancesNewestFirst.map((performance) => {
    const event = getEvent(adminCatalog, performance.eventId);
    return {
      performance,
      event,
      label: [event?.title, performance.label].filter(Boolean).join(' · ') || 'イベント未割当',
      detail: [
        event?.date,
        event ? getPerformanceVenue(performance, event) : undefined,
        performance.label,
        performance.status === 'published'
          ? '公開中'
          : performance.status === 'draft'
            ? '下書き'
            : '非公開'
      ]
        .filter(Boolean)
        .join(' · ')
    };
  });
  const performancePickerOptions: EntityOption[] = performanceOptions
    .filter(({ performance }) => performance.status !== 'unpublished')
    .map(({ performance, label, detail }) => ({ id: performance.id, label, detail }));
  if (
    selectedPerformance &&
    selectedPerformance.status !== 'unpublished' &&
    !performancePickerOptions.some(({ id }) => id === selectedPerformance.id)
  ) {
    performancePickerOptions.unshift({
      id: selectedPerformance.id,
      label:
        [selectedEvent?.title, selectedPerformance.label].filter(Boolean).join(' · ') ||
        'イベント未割当',
      detail: [selectedEvent?.date, selectedEvent?.venueName, '未保存'].filter(Boolean).join(' · ')
    });
  }
  const normalizedFilter = performanceFilter.normalize('NFKC').trim().toLocaleLowerCase();
  const filteredPerformanceOptions = performanceOptions.filter(({ label, detail, event }) =>
    `${label} ${event?.date ?? ''} ${event?.date ? formatDate(event.date) : ''} ${detail}`
      .normalize('NFKC')
      .toLocaleLowerCase()
      .includes(normalizedFilter)
  );
  const reviewOptions = filteredPerformanceOptions.filter(
    ({ performance }) => performance.status === 'draft'
  );
  const today = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const currentReviewOptions = reviewOptions.filter(({ event }) => !event || event.date <= today);
  const futureReviewOptions = reviewOptions.filter(({ event }) => event && event.date > today);
  const publishedOptions = filteredPerformanceOptions.filter(
    ({ performance }) => performance.status === 'published'
  );
  const withdrawnOptions = filteredPerformanceOptions.filter(
    ({ performance }) => performance.status === 'unpublished'
  );
  const selectedMatchesFilter = filteredPerformanceOptions.some(
    ({ performance }) => performance.id === selectedId
  );

  function toggleCreating() {
    if (creating) {
      if (
        (newEventId.length > 0 || newLabel.trim()) &&
        !window.confirm('入力中の公演枠の追加内容を破棄しますか？')
      )
        return;
      setCreating(false);
      return;
    }
    if (!canSwitchPerformance()) return;
    setCreating(true);
    setNewEventId([]);
    setActionError('');
  }

  function startNewEventPerformance() {
    if (!canSwitchPerformance()) return;
    const event = createEvent();
    const performance = newPerformance(event);
    setNewEvent(event);
    setNewEditorCatalog(adminCatalog);
    setNewSlot(performance);
    setEditorImport(null);
    setSelectedId(performance.id);
    setCreating(false);
    setNewLabel('');
  }

  function startNewPerformance() {
    if (!creating && !canSwitchPerformance()) return;
    const event = adminCatalog.events.find((candidate) => candidate.id === newEventId[0]);
    if (!event) return;
    const performance = newPerformance(event);
    performance.label = newLabel.trim();
    setNewEvent(null);
    setNewEditorCatalog(adminCatalog);
    setNewSlot(performance);
    setEditorImport(null);
    setSelectedId(performance.id);
    setCreating(false);
    setNewLabel('');
  }

  function createInboxPostSlot(
    post: PerformanceInboxPost,
    slot: PerformanceInboxSlot,
    index: number
  ) {
    if (inboxSlotIsAssigned(slot) || !canSwitchPerformance()) return;
    const event = createEvent();
    const created = createInboxDraft(
      event,
      adminCatalog,
      post,
      slot,
      getInboxSlotIndex(slot, index)
    );
    setNewEvent(event);
    setNewEditorCatalog(created.catalog);
    setNewSlot(created.performance);
    setEditorImport(null);
    setSelectedId(created.performance.id);
    setCreating(false);
    setNewLabel('');
    setActionError('');
  }

  function renderCreationPanel() {
    return creating ? (
      <PerformancePanel
        title="既存イベントに公演枠を追加"
        headerExtra={
          <Button type="button" size="sm" variant="outline" onClick={toggleCreating}>
            キャンセル
          </Button>
        }
      >
        <EntityPicker
          label="既存イベントを検索"
          placeholder="イベント名・日付・会場で検索"
          options={eventOptions}
          values={newEventId}
          onChange={setNewEventId}
        />
        <Stack gap="1">
          <styled.label htmlFor={newLabelId} fontSize="sm" fontWeight="semibold">
            ステージ・部
          </styled.label>
          <Input
            id={newLabelId}
            value={newLabel}
            onChange={(event) => setNewLabel(event.currentTarget.value)}
            placeholder="昼公演 / メインステージ"
          />
        </Stack>
        <Button type="button" disabled={!newEventId[0]} onClick={startNewPerformance}>
          選択したイベントに公演枠を作成
        </Button>
      </PerformancePanel>
    ) : null;
  }

  return (
    <Stack gap="4">
      {actionError && (creating || !selectedPerformance || !selectedEvent) ? (
        <Box
          role="alert"
          borderColor="red.7"
          borderRadius="lg"
          borderWidth="1px"
          p="3"
          color="red.11"
          bgColor="red.2"
        >
          <Text fontSize="sm">{actionError}</Text>
        </Box>
      ) : null}
      <Grid
        gap="4"
        alignItems="start"
        gridTemplateColumns={{ base: '1fr', xl: '18rem minmax(0, 1fr)' }}
      >
        <Box
          ref={primaryEditorRef}
          tabIndex={-1}
          gridColumn={{ base: '1', xl: '2' }}
          gridRow={{ xl: '1' }}
          minW="0"
          scrollMarginTop="16"
        >
          <HStack display={{ base: 'flex', xl: 'none' }} justifyContent="space-between" mb="3">
            <styled.a
              href="#performance-review-queue"
              onClick={(event) => {
                event.preventDefault();
                const queue = document.getElementById('performance-review-queue');
                queue?.scrollIntoView({ block: 'start' });
                queue?.focus({ preventScroll: true });
              }}
              color="accent.default"
              textDecoration="underline"
              fontSize="sm"
            >
              公演を選ぶ
            </styled.a>
            <HStack gap="2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={toggleCreating}
                disabled={creating}
              >
                既存イベントに追加
              </Button>
              <Button type="button" size="sm" onClick={startNewEventPerformance}>
                <FaPlus /> 新規
              </Button>
            </HStack>
          </HStack>
          <HStack display={{ base: 'none', xl: 'flex' }} justifyContent="flex-end" mb="3">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={toggleCreating}
              disabled={creating}
            >
              既存イベントに公演を追加
            </Button>
            <Button type="button" size="sm" onClick={startNewEventPerformance}>
              <FaPlus /> 新しいイベント
            </Button>
          </HStack>
          {creating ? (
            <Box ref={creationPanelRef}>{renderCreationPanel()}</Box>
          ) : selectedPerformance && selectedEvent ? (
            <PerformanceEditor
              key={`${selectedPerformance.id}-${editorResetVersion}`}
              catalog={editorCatalog ?? adminCatalog}
              performance={selectedPerformance}
              baselinePerformance={
                editorImport?.performance.id === selectedPerformance.id
                  ? adminCatalog.performances.find(
                      (performance) => performance.id === selectedPerformance.id
                    )
                  : undefined
              }
              event={selectedEvent}
              isNew={newSlot?.id === selectedPerformance.id}
              actionError={actionError}
              onDirtyChange={handleEditorDirtyChange}
              onSave={handleSave}
              onPublish={handlePublish}
              onUnpublish={handleUnpublish}
              onRestore={handleRestore}
            />
          ) : (
            <PerformanceState
              title="確認する公演を選択してください"
              description={
                selectedId
                  ? '指定された公演枠が見つかりません。一覧から選択してください。'
                  : reviewOptions.length
                    ? '下書きを一覧から選択してください。'
                    : '確認待ちの下書きはありません。'
              }
            />
          )}
        </Box>
        <Stack gap="4" gridColumn={{ base: '1', xl: '1' }} gridRow={{ xl: '1' }} minW="0">
          <Box display={{ base: 'block', xl: 'none' }}>
            <PerformancePanel title="公演を検索">
              <EntityPicker
                label="イベント名・会場・公演枠"
                options={performancePickerOptions}
                values={selectedId ? [selectedId] : []}
                clearable={false}
                onChange={(ids) => {
                  if (ids[0]) choosePerformance(ids[0]);
                }}
                placeholder="公演を検索"
                emptyLabel="一致する公演枠がありません"
              />
            </PerformancePanel>
          </Box>
          <HStack display={{ base: 'none', xl: 'flex' }} justifyContent="space-between">
            <Heading as="h2" fontSize="lg">
              公演一覧
            </Heading>
          </HStack>
          <Stack
            id="performance-review-queue"
            tabIndex={-1}
            gap="2"
            minW="0"
            scrollMarginTop={{ base: '16', xl: '0' }}
          >
            <Input
              aria-label="公演を検索"
              value={performanceFilter}
              onChange={(event) => setPerformanceFilter(event.currentTarget.value)}
              placeholder="イベント名・会場・公演枠で検索"
              display={{ base: 'none', xl: 'block' }}
            />
            {normalizedFilter && !selectedMatchesFilter && selectedPerformance ? (
              <Text color="fg.muted" fontSize="xs">
                選択中の公演は検索結果外ですが、編集内容はそのまま表示しています。
              </Text>
            ) : null}
            <Heading as="h3" fontSize="md">
              確認待ちの下書き · {currentReviewOptions.length}
            </Heading>
            {currentReviewOptions.length ? (
              <Stack gap="2" maxH={{ base: '50vh', xl: '32rem' }} overflowY="auto">
                {currentReviewOptions.map(({ performance, event, label }) => (
                  <PerformanceQueueItem
                    key={performance.id}
                    performance={performance}
                    event={event}
                    label={label}
                    selected={selectedId === performance.id}
                    showSetlist
                    onSelect={choosePerformance}
                  />
                ))}
              </Stack>
            ) : (
              <PerformanceState
                title={
                  performanceFilter
                    ? '一致する確認待ちの下書きがありません'
                    : '確認待ちの下書きはありません'
                }
                description={
                  performanceFilter
                    ? '検索語を変えるか、検索を消してください。'
                    : futureReviewOptions.length
                      ? '開催予定の公演は下の一覧から開けます。'
                      : '下書きは公開するまでサイトに表示されません。'
                }
              />
            )}
            {futureReviewOptions.length ? (
              <styled.details
                open={futureReviewOptions.some(({ performance }) => performance.id === selectedId)}
              >
                <styled.summary cursor="pointer" minH="11" py="2" color="fg.muted" fontSize="sm">
                  開催予定の下書き · {futureReviewOptions.length}
                </styled.summary>
                <Stack gap="2" maxH={{ base: '50vh', xl: '24rem' }} pt="2" overflowY="auto">
                  {futureReviewOptions.map(({ performance, event, label }) => (
                    <PerformanceQueueItem
                      key={performance.id}
                      performance={performance}
                      event={event}
                      label={label}
                      selected={selectedId === performance.id}
                      showSetlist
                      future
                      onSelect={choosePerformance}
                    />
                  ))}
                </Stack>
              </styled.details>
            ) : null}
          </Stack>
          <PerformanceInbox
            posts={inboxQuery.data ?? []}
            members={adminCatalog.members}
            selectedPostId={selectedPostId}
            loading={inboxQuery.isPending}
            error={inboxQuery.isError ? inboxQuery.error.message : ''}
            onSelect={setSelectedPostId}
            onOpenPerformance={choosePerformance}
            onAttachSlot={attachInboxPostSlot}
            onCreateSlot={createInboxPostSlot}
            attachedSourceSlots={
              selectedPerformance?.status === 'draft' ? selectedPerformance.sourceSlots : undefined
            }
            attachTargetLabel={
              selectedPerformance?.status === 'draft' && newSlot?.id !== selectedPerformance.id
                ? [selectedEvent?.title, selectedEvent?.date && formatDate(selectedEvent.date)]
                    .filter(Boolean)
                    .join(' · ')
                : undefined
            }
            onRetry={() => void inboxQuery.refetch()}
          />
          {publishedOptions.length ? (
            <Stack gap="2">
              <Heading as="h3" fontSize="md">
                公開中 · {publishedOptions.length}
              </Heading>
              <Stack gap="2" maxH={{ base: '50vh', xl: '24rem' }} overflowY="auto">
                {publishedOptions.map(({ performance, event, label }) => (
                  <PerformanceQueueItem
                    key={performance.id}
                    performance={performance}
                    event={event}
                    label={label}
                    selected={selectedId === performance.id}
                    onSelect={choosePerformance}
                  />
                ))}
              </Stack>
            </Stack>
          ) : null}
          {withdrawnOptions.length ? (
            <styled.details>
              <styled.summary cursor="pointer" minH="11" py="2" color="fg.muted" fontSize="sm">
                非公開の履歴 · {withdrawnOptions.length}
              </styled.summary>
              <Stack gap="2" pt="2">
                {withdrawnOptions.map(({ performance, event, label }) => (
                  <PerformanceQueueItem
                    key={performance.id}
                    performance={performance}
                    event={event}
                    label={label}
                    selected={selectedId === performance.id}
                    onSelect={choosePerformance}
                  />
                ))}
              </Stack>
            </styled.details>
          ) : null}
        </Stack>
      </Grid>
    </Stack>
  );
}
