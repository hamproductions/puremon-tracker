import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { FaPlus } from 'react-icons/fa6';
import { usePageContext } from 'vike-react/usePageContext';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Card } from '~/components/ui/card';
import { Heading } from '~/components/ui/heading';
import { Input } from '~/components/ui/input';
import { Text } from '~/components/ui/text';
import { PerformanceState, PerformanceTag } from '~/features/performances/components';
import { formatDate, formatDateTime, getEvent } from '~/features/performances/format';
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

function firstAvailableInboxSlot(post: PerformanceInboxPost) {
  const slots = post.slots ?? [];
  const index = slots.findIndex((slot) => !inboxSlotIsAssigned(slot));
  const selectedIndex = index < 0 ? 0 : index;
  const slot = slots[selectedIndex];
  return slot ? getInboxSlotIndex(slot, selectedIndex) : 0;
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
  if (existingSourceIndex >= 0) sources[existingSourceIndex] = source;
  else sources.push(source);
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

export function PerformanceAdmin() {
  const catalogQuery = usePerformanceAdminCatalog(true);
  const inboxQuery = usePerformanceInbox();
  const actions = usePerformanceAdminActions();
  const initialId = useQueryPerformanceId();
  const newLabelId = useId();
  const [selectedId, setSelectedId] = useState(initialId);
  const [newSlot, setNewSlot] = useState<PerformanceRecord | null>(null);
  const [creating, setCreating] = useState(false);
  const [newEventId, setNewEventId] = useState<string[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [newEvent, setNewEvent] = useState<PerformanceEvent | null>(null);
  const [newEditorCatalog, setNewEditorCatalog] = useState<PerformanceCatalog | null>(null);
  const [selectedPostId, setSelectedPostId] = useState('');
  const [selectedSlotIndex, setSelectedSlotIndex] = useState('0');
  const [creationMode, setCreationMode] = useState<'existing' | 'new'>('existing');
  const [actionError, setActionError] = useState('');
  const [performanceFilter, setPerformanceFilter] = useState('');
  const dirtyEditor = useRef<{ performanceId: string; dirty: boolean } | null>(null);
  const catalog = catalogQuery.data;
  const performancesNewestFirst = useMemo(() => {
    if (!catalog) return [];
    const events = new Map(catalog.events.map((event) => [event.id, event]));
    return [...catalog.performances].sort((left, right) => {
      const leftEvent = events.get(left.eventId);
      const rightEvent = events.get(right.eventId);
      return (
        (rightEvent?.date ?? '').localeCompare(leftEvent?.date ?? '') ||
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
      : (catalog?.performances.find((performance) => performance.id === selectedId) ?? null);
  const selectedEvent =
    selectedPerformance && catalog
      ? newEvent?.id === selectedPerformance.eventId
        ? newEvent
        : getEvent(catalog, selectedPerformance.eventId)
      : newSlot && catalog
        ? getEvent(catalog, newSlot.eventId)
        : undefined;
  const selectedPost = inboxQuery.data?.find((post) => post.postId === selectedPostId);
  const selectedPostAuthor = selectedPost?.source.authorMemberId
    ? catalog?.members.find((member) => member.id === selectedPost.source.authorMemberId)
    : undefined;
  const selectedSlot = selectedPost?.slots?.find(
    (slot, index) => getInboxSlotIndex(slot, index) === Number(selectedSlotIndex)
  );
  const selectedSlotIsAssigned = inboxSlotIsAssigned(selectedSlot);

  const canSwitchPerformance = useCallback(() => {
    const dirty = dirtyEditor.current;
    if (!dirty?.dirty || dirty.performanceId !== selectedId) return true;
    const discard = window.confirm(
      '保存されていない変更があります。破棄して別の公演枠に切り替えますか？'
    );
    if (discard) dirtyEditor.current = null;
    return discard;
  }, [selectedId]);

  const handleEditorDirtyChange = useCallback((performanceId: string, isDirty: boolean) => {
    if (isDirty) dirtyEditor.current = { performanceId, dirty: true };
    else if (dirtyEditor.current?.performanceId === performanceId) dirtyEditor.current = null;
  }, []);

  function choosePerformance(id: string) {
    if (id === selectedId || !canSwitchPerformance()) return;
    setNewSlot(null);
    setNewEvent(null);
    setNewEditorCatalog(null);
    setSelectedId(id);
    setActionError('');
    setCreating(false);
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
        description="認証済みの管理 API に接続しています。"
      />
    );
  }
  if (catalogQuery.isError) {
    return (
      <PerformanceState
        title="管理用カタログを読み込めませんでした"
        description={catalogQuery.error.message}
      >
        <Button variant="outline" onClick={() => void catalogQuery.refetch()}>
          再読み込み
        </Button>
      </PerformanceState>
    );
  }

  const adminCatalog = catalog as PerformanceCatalog;
  const editorCatalog = newSlot && newEditorCatalog ? newEditorCatalog : adminCatalog;
  const performanceOptions = performancesNewestFirst.map((performance) => {
    const event = getEvent(adminCatalog, performance.eventId);
    return {
      performance,
      event,
      label: [event?.title, performance.label].filter(Boolean).join(' · ') || 'イベント未割当',
      detail: [
        event?.date,
        event?.venueName,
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
  const performancePickerOptions: EntityOption[] = performanceOptions.map(
    ({ performance, label, detail }) => ({ id: performance.id, label, detail })
  );
  if (
    selectedPerformance &&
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
  const selectedMatchesFilter = filteredPerformanceOptions.some(
    ({ performance }) => performance.id === selectedId
  );

  function toggleCreating() {
    if (creating) {
      setCreating(false);
      return;
    }
    if (!canSwitchPerformance()) return;
    setCreating(true);
    setNewEventId([]);
    setActionError('');
  }

  function startNewPerformance() {
    if (!canSwitchPerformance()) return;
    if (selectedSlotIsAssigned) return;
    const event =
      creationMode === 'new'
        ? createEvent()
        : adminCatalog.events.find((candidate) => candidate.id === newEventId[0]);
    if (!event) return;
    const created = selectedPost
      ? createInboxDraft(event, adminCatalog, selectedPost, selectedSlot, Number(selectedSlotIndex))
      : { performance: newPerformance(event), catalog: adminCatalog };
    created.performance.label = selectedPost?.slots?.length
      ? selectedSlot?.label || newLabel.trim()
      : newLabel.trim();
    setNewEvent(creationMode === 'new' ? event : null);
    setNewEditorCatalog(created.catalog);
    setNewSlot(created.performance);
    setSelectedId(created.performance.id);
    setCreating(false);
    setNewLabel('');
  }

  function renderCreationPanel() {
    return creating ? (
      <Card.Root borderColor="board.border" bgColor="board.panel">
        <Card.Body>
          <Stack gap="3">
            <HStack justifyContent="space-between" alignItems="center">
              <Text fontSize="sm" fontWeight="semibold">
                公演枠を作成
              </Text>
              <Button type="button" size="sm" variant="outline" onClick={toggleCreating}>
                キャンセル
              </Button>
            </HStack>
            <styled.details>
              <styled.summary cursor="pointer" minH="11" fontSize="sm" fontWeight="semibold">
                メンバー投稿から作成（{inboxQuery.data?.length ?? 0}件）
              </styled.summary>
              <PerformanceInbox
                posts={inboxQuery.data ?? []}
                members={adminCatalog.members}
                selectedPostId={selectedPostId}
                loading={inboxQuery.isPending}
                error={inboxQuery.isError ? inboxQuery.error.message : ''}
                onSelect={(postId) => {
                  setSelectedPostId(postId);
                  const post = inboxQuery.data?.find((candidate) => candidate.postId === postId);
                  setSelectedSlotIndex(String(post ? firstAvailableInboxSlot(post) : 0));
                }}
                onOpenPerformance={choosePerformance}
                onRetry={() => void inboxQuery.refetch()}
              />
            </styled.details>
            {selectedPost ? (
              <Stack gap="3">
                <HStack
                  gap="3"
                  justifyContent="space-between"
                  alignItems="start"
                  borderColor="board.border"
                  borderRadius="lg"
                  borderWidth="1px"
                  p="3"
                >
                  <Stack gap="1" minW="0">
                    <Text color="fg.muted" fontSize="xs">
                      選択中の投稿
                    </Text>
                    <Text fontSize="sm" fontWeight="semibold" overflowWrap="anywhere">
                      {selectedPostAuthor?.name ?? 'メンバー投稿'}
                    </Text>
                    <Text color="fg.muted" fontSize="xs" overflowWrap="anywhere">
                      {formatDateTime(selectedPost.postedAt)}
                    </Text>
                  </Stack>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedPostId('');
                      setSelectedSlotIndex('0');
                    }}
                    flexShrink="0"
                  >
                    投稿を外す
                  </Button>
                </HStack>
                {selectedPost.slots?.length ? (
                  <styled.select
                    aria-label="投稿から作成するセットリスト"
                    value={selectedSlotIndex}
                    onChange={(event) => setSelectedSlotIndex(event.currentTarget.value)}
                    borderColor="board.border"
                    borderRadius="l2"
                    borderWidth="1px"
                    w="full"
                    h="10"
                    px="3"
                    bgColor="bg.default"
                  >
                    {selectedPost.slots.map((slot, index) => (
                      <option
                        key={`${getInboxSlotIndex(slot, index)}-${slot.label}`}
                        value={String(getInboxSlotIndex(slot, index))}
                      >
                        {slot.label || `セットリスト ${getInboxSlotIndex(slot, index) + 1}`} ·{' '}
                        {slot.matchStatus === 'draft'
                          ? '下書きあり'
                          : slot.matchStatus === 'published'
                            ? '公開中'
                            : slot.matchStatus === 'unpublished'
                              ? '非公開'
                              : slot.performanceId
                                ? '公演枠に割当済み'
                                : '未割当'}
                      </option>
                    ))}
                  </styled.select>
                ) : null}
              </Stack>
            ) : null}
            {selectedSlotIsAssigned && selectedSlot?.performanceId ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => choosePerformance(selectedSlot.performanceId as string)}
              >
                割当済みの公演枠を開く
              </Button>
            ) : null}
            <HStack gap="2">
              <Button
                type="button"
                size="sm"
                variant={creationMode === 'existing' ? 'solid' : 'outline'}
                onClick={() => setCreationMode('existing')}
              >
                既存イベント
              </Button>
              <Button
                type="button"
                size="sm"
                variant={creationMode === 'new' ? 'solid' : 'outline'}
                onClick={() => setCreationMode('new')}
              >
                新しいイベント
              </Button>
            </HStack>
            {creationMode === 'existing' ? (
              <EntityPicker
                label="既存イベント"
                options={eventOptions}
                values={newEventId}
                onChange={setNewEventId}
              />
            ) : (
              <Text color="fg.muted" fontSize="sm">
                イベント名・開催日などは編集画面で入力してください。
              </Text>
            )}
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
            <Button
              type="button"
              disabled={
                (creationMode === 'existing' && !newEventId[0]) ||
                selectedSlotIsAssigned ||
                Boolean(selectedPost?.slots?.length && !selectedSlot)
              }
              onClick={startNewPerformance}
            >
              {selectedPost ? '投稿から下書きを作成' : '公演枠を編集'}
            </Button>
          </Stack>
        </Card.Body>
      </Card.Root>
    ) : null;
  }

  if (creating) {
    return (
      <Stack gap="4">
        {actionError ? (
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
        {renderCreationPanel()}
      </Stack>
    );
  }

  return (
    <Stack gap="4">
      {actionError ? (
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
      <Box display={{ base: 'block', xl: 'none' }}>
        <Card.Root borderColor="board.border" bgColor="board.panel">
          <Card.Body>
            <Stack gap="3">
              <HStack justifyContent="space-between" alignItems="center">
                <Text fontSize="sm" fontWeight="semibold">
                  公演枠
                </Text>
                <Button
                  type="button"
                  size="sm"
                  variant={creating ? 'solid' : 'outline'}
                  onClick={toggleCreating}
                  minH="11"
                >
                  <FaPlus /> 新規
                </Button>
              </HStack>
              <Stack gap="2">
                <EntityPicker
                  label="検索"
                  options={performancePickerOptions}
                  values={selectedId ? [selectedId] : []}
                  clearable={false}
                  onChange={(ids) => {
                    if (ids[0]) choosePerformance(ids[0]);
                  }}
                  placeholder="イベント名・会場・公演枠で検索"
                  emptyLabel="一致する公演枠がありません"
                />
              </Stack>
            </Stack>
          </Card.Body>
        </Card.Root>
      </Box>
      {renderCreationPanel()}
      <Grid
        gap="4"
        alignItems="start"
        gridTemplateColumns={{ base: '1fr', xl: '18rem minmax(0, 1fr)' }}
      >
        <Stack display={{ base: 'none', xl: 'flex' }} gap="3" minW="0">
          <HStack justifyContent="space-between" alignItems="center">
            <Heading as="h2" fontSize="lg">
              公演枠
            </Heading>
            <Button
              type="button"
              size="sm"
              variant={creating ? 'solid' : 'outline'}
              onClick={toggleCreating}
            >
              <FaPlus /> 新規
            </Button>
          </HStack>
          {performanceOptions.length === 0 ? (
            <PerformanceState
              title="公演枠がありません"
              description="新しいイベントを選ぶか、投稿から下書きを作成できます。"
            />
          ) : (
            <Stack gap="2" minW="0">
              <Input
                aria-label="公演枠を検索"
                value={performanceFilter}
                onChange={(event) => setPerformanceFilter(event.currentTarget.value)}
                placeholder="イベント名・会場・公演枠で検索"
              />
              {!selectedMatchesFilter && selectedPerformance ? (
                <Text color="fg.muted" fontSize="xs">
                  選択中の公演枠は検索結果外ですが、編集内容はそのまま表示しています。
                </Text>
              ) : null}
              {filteredPerformanceOptions.length === 0 ? (
                <PerformanceState
                  title={performanceFilter ? '一致する公演枠がありません' : '公演枠がありません'}
                  description={
                    performanceFilter
                      ? '検索語を変えるか、検索を消してください。'
                      : '新しいイベントを選ぶか、投稿から下書きを作成できます。'
                  }
                />
              ) : (
                <Stack gap="2" maxH="70vh" overflowY="auto">
                  {filteredPerformanceOptions.map(({ performance, event, label, detail }) => (
                    <Button
                      key={performance.id}
                      type="button"
                      variant={selectedId === performance.id ? 'solid' : 'outline'}
                      onClick={() => choosePerformance(performance.id)}
                      justifyContent="start"
                      h="auto"
                      minH="0"
                      py="3"
                      px="3"
                      textAlign="left"
                      whiteSpace="normal"
                    >
                      <Stack gap="1" alignItems="start" w="full" minW="0">
                        <Text fontSize="sm" fontWeight="semibold" lineClamp="2">
                          {label}
                        </Text>
                        <Text color="fg.muted" fontSize="xs">
                          {[
                            event ? formatDate(event.date) : undefined,
                            event?.venueName,
                            performance.label
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                        <PerformanceTag
                          kind={
                            performance.status === 'published'
                              ? 'full'
                              : performance.status === 'draft'
                                ? 'half'
                                : 'unknown'
                          }
                        >
                          {detail.split(' · ').at(-1)}
                        </PerformanceTag>
                      </Stack>
                    </Button>
                  ))}
                </Stack>
              )}
            </Stack>
          )}
        </Stack>

        <Box minW="0">
          {selectedPerformance && selectedEvent ? (
            <PerformanceEditor
              key={selectedPerformance.id}
              catalog={editorCatalog}
              performance={selectedPerformance}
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
              title="編集する公演枠を選択してください"
              description={
                selectedId
                  ? '指定された公演枠が見つかりません。一覧から選択してください。'
                  : '公演枠を検索して選択するか、新しく作成してください。'
              }
            />
          )}
        </Box>
      </Grid>
    </Stack>
  );
}
