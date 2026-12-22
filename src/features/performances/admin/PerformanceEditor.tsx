import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Box, HStack, Stack, styled } from 'styled-system/jsx';
import { useConfirm } from '~/components/admin/ConfirmDialog';
import { Tabs } from '~/components/ui/tabs';
import { Text } from '~/components/ui/text';
import { useToaster } from '~/context/ToasterContext';
import { performancePath } from '~/features/performances/urls';
import { usePerformanceRevisions } from '~/features/performances/usePerformanceCatalog';
import type {
  PerformanceCatalog,
  PerformanceDraftPayload,
  PerformanceEvent,
  PerformanceRecord,
  SetlistEntry
} from '~/types/performance';
import { toAppUrl } from '~/utils/url';
import { CostumesTab } from './editor/CostumesTab';
import {
  draftChanges,
  draftPayload,
  makeDraft,
  referencedSourceIds,
  validateDraft,
  type DraftError,
  type EditorDraft,
  type EditorTab
} from './editor/draft';
import { EditorTitle } from './editor/EditorTitle';
import { EditorToolbar } from './editor/EditorToolbar';
import {
  EMPTY_ENTRY_CREATOR_FIELDS,
  hasPendingCreatorFields,
  type EntryCreatorFields,
  type EntryCreatorUpdate
} from './editor/entryCreatorFields';
import { EventTab } from './editor/EventTab';
import { HistoryTab } from './editor/HistoryTab';
import { ParticipationEditor } from './editor/ParticipationEditor';
import { splitNotes } from './editor/reviewNotes';
import { SetlistTab } from './editor/SetlistTab';
import { SlotTab, type UpdatePerformance } from './editor/SlotTab';
import { SourcesTab } from './editor/SourcesTab';
import { useUnsavedGuard } from './editor/useUnsavedGuard';
import { PerformancePanel } from './PerformancePanel';

interface PerformanceEditorProps {
  catalog: PerformanceCatalog;
  performance: PerformanceRecord;
  baselinePerformance?: PerformanceRecord;
  event: PerformanceEvent;
  isNew: boolean;
  actionError: string;
  onDirtyChange: (performanceId: string, dirty: boolean) => void;
  onSave: (
    payload: PerformanceDraftPayload,
    expectedRevision: string | null
  ) => Promise<PerformanceRecord>;
  onPublish: (revisionId: string) => Promise<void>;
  onUnpublish: (performanceId: string) => Promise<void>;
  onRestore: (revisionId: string) => Promise<void>;
}

const TABS: { value: EditorTab; label: string }[] = [
  { value: 'setlist', label: 'セットリスト' },
  { value: 'event', label: 'イベント' },
  { value: 'slot', label: '公演枠' },
  { value: 'costumes', label: '衣装' },
  { value: 'participation', label: '参加状況' },
  { value: 'sources', label: '出典' },
  { value: 'history', label: '履歴' }
];

const STATUS_LABELS = { draft: '下書き', published: '公開中', unpublished: '非公開' };

function baseRevision(performance: PerformanceRecord) {
  if (performance.status === 'published') return performance.revisionId;
  return performance.status === 'draft' ? (performance.baseRevisionId ?? null) : null;
}

function withRevision(draft: EditorDraft, saved: PerformanceRecord): EditorDraft {
  return {
    ...draft,
    performance: {
      ...draft.performance,
      revisionId: saved.revisionId,
      revisionNumber: saved.revisionNumber
    }
  };
}

export function PerformanceEditor({
  catalog,
  performance,
  baselinePerformance,
  event,
  isNew,
  actionError,
  onDirtyChange,
  onSave,
  onPublish,
  onUnpublish,
  onRestore
}: PerformanceEditorProps) {
  const { toast } = useToaster();
  const { confirm, confirmDialog } = useConfirm();
  const [tab, setTab] = useState<EditorTab>(event.title ? 'setlist' : 'event');
  const [draft, setDraft] = useState(() => makeDraft(catalog, performance, event));
  const latestDraft = useRef(draft);
  latestDraft.current = draft;
  const [initialDraft, setInitialDraft] = useState(() =>
    makeDraft(catalog, baselinePerformance ?? performance, event)
  );
  const [creatorEntries, setCreatorEntries] = useState<Record<string, EntryCreatorFields>>({});
  const [baseRevisionId, setBaseRevisionId] = useState(() => baseRevision(performance));
  const [resetVersion, setResetVersion] = useState(0);
  const [working, setWorking] = useState(false);
  const [setlistInput, setSetlistInput] = useState('');
  const [errors, setErrors] = useState<DraftError[]>([]);
  const errorRef = useRef<HTMLDivElement>(null);
  const revisionsQuery = usePerformanceRevisions(performance.id, !isNew);
  const memberNames = useMemo(
    () => new Map(catalog.members.map((member) => [member.id, member.name])),
    [catalog.members]
  );
  const changes = useMemo(
    () => draftChanges(initialDraft, draft, memberNames),
    [initialDraft, draft, memberNames]
  );
  const relevantSourceIds = useMemo(() => referencedSourceIds(draft), [draft]);
  const hasPendingSetlist = Boolean(setlistInput.trim());
  const hasPendingCreator = draft.performance.entries.some((entry) =>
    hasPendingCreatorFields(creatorEntries[entry.id] ?? EMPTY_ENTRY_CREATOR_FIELDS)
  );
  const dirty = changes.length > 0 || hasPendingCreator || hasPendingSetlist;

  useUnsavedGuard(dirty);

  useLayoutEffect(() => {
    onDirtyChange(performance.id, dirty);
  }, [dirty, onDirtyChange, performance.id]);

  useEffect(() => {
    if (!actionError && errors.length === 0) return;
    errorRef.current?.focus({ preventScroll: true });
    errorRef.current?.scrollIntoView({ block: 'center' });
  }, [actionError, errors]);

  useEffect(() => {
    if (dirty) return;
    const next = makeDraft(catalog, performance, event);
    setInitialDraft(makeDraft(catalog, baselinePerformance ?? performance, event));
    setBaseRevisionId(baseRevision(performance));
    setErrors([]);
    if (draftChanges(latestDraft.current, next).length > 0) setResetVersion((value) => value + 1);
    setDraft(next);
  }, [
    catalog,
    dirty,
    event.version,
    performance.id,
    performance.status,
    performance.revisionId,
    performance.baseRevisionId,
    performance.updatedAt,
    baselinePerformance
  ]);

  useEffect(() => {
    setErrors([]);
  }, [draft, setlistInput, creatorEntries]);

  const updatePerformance: UpdatePerformance = (key, value) =>
    setDraft((current) => ({
      ...current,
      performance: { ...current.performance, [key]: value }
    }));

  function updateEntries(updater: (entries: SetlistEntry[]) => SetlistEntry[]) {
    setDraft((current) => ({
      ...current,
      performance: {
        ...current.performance,
        entries: updater(current.performance.entries).map((entry, index) => ({
          ...entry,
          position: index + 1
        }))
      }
    }));
  }

  function updateCreatorFields(entryId: string, update: EntryCreatorUpdate) {
    setCreatorEntries((current) => ({
      ...current,
      [entryId]: {
        ...(current[entryId] ?? EMPTY_ENTRY_CREATOR_FIELDS),
        [update.kind]: update.value
      }
    }));
  }

  function resetDraft() {
    const next = makeDraft(catalog, performance, event);
    setCreatorEntries({});
    setSetlistInput('');
    setDraft(next);
    setInitialDraft(next);
    setBaseRevisionId(baseRevision(performance));
    setResetVersion((version) => version + 1);
    setErrors([]);
  }

  function isValid() {
    const next: DraftError[] = hasPendingSetlist
      ? [
          {
            tab: 'setlist',
            message: '貼り付けたセットリストが未追加です。「追加」を押してください。'
          }
        ]
      : hasPendingCreator
        ? [{ tab: 'setlist', message: '新しい楽曲・アーティストの入力が未追加です。' }]
        : validateDraft(draft, catalog);
    setErrors(next);
    return next.length === 0;
  }

  async function persist(next: EditorDraft) {
    const saved = await onSave(draftPayload(next, event.version), baseRevisionId);
    setInitialDraft(next);
    setDraft((current) => withRevision(current === draft ? next : current, saved));
    onDirtyChange(performance.id, draftChanges(draft, latestDraft.current).length > 0);
    return saved;
  }

  async function run(action: () => Promise<void>, successTitle: string) {
    setWorking(true);
    try {
      await action();
      toast({ title: successTitle, type: 'success' });
    } catch {
      toast({ title: '完了できませんでした', type: 'error' });
    } finally {
      setWorking(false);
    }
  }

  function save() {
    if (!isValid()) return;
    void run(async () => {
      await persist(draft);
    }, '下書きを保存しました');
  }

  async function publish() {
    if (!isValid()) return;
    const { entries, notes } = draft.performance;
    const { checks, publicNotes } = splitNotes(notes);
    const unmatched = entries.filter((entry) => entry.kind === 'song' && !entry.songId).length;
    const warnings = [
      entries.length === 0 ? 'セットリストが空です。' : '',
      unmatched ? `${unmatched}曲がカタログにありません。` : '',
      checks.length ? `自動取得の確認事項が${checks.length}件あります。` : ''
    ].filter(Boolean);
    if (
      warnings.length > 0 &&
      !(await confirm({
        title: 'このまま公開しますか？',
        description: warnings.join(' '),
        confirmLabel: '公開する'
      }))
    )
      return;
    const next =
      publicNotes === notes
        ? draft
        : { ...draft, performance: { ...draft.performance, notes: publicNotes } };
    await run(async () => {
      const needsSave = dirty || isNew || performance.status !== 'draft' || next !== draft;
      const revisionId = needsSave ? (await persist(next)).revisionId : performance.revisionId;
      if (!revisionId) throw new Error('Saved revision is missing.');
      await onPublish(revisionId);
    }, '公開しました');
  }

  async function discard() {
    const confirmed = await confirm({
      title: '未保存の変更を破棄しますか？',
      confirmLabel: '破棄する',
      destructive: true
    });
    if (confirmed) resetDraft();
  }

  async function unpublish() {
    const confirmed = await confirm({
      title: '公開を取り下げますか？',
      description: `サイトに表示されなくなります。${dirty ? '未保存の変更も破棄されます。' : '履歴は残ります。'}`,
      confirmLabel: '取り下げる',
      destructive: true
    });
    if (!confirmed) return;
    await run(async () => {
      await onUnpublish(performance.id);
      resetDraft();
    }, '公開を取り下げました');
  }

  async function restore(revisionNumber: number, revisionId: string) {
    const confirmed = await confirm({
      title: `#${revisionNumber} を復元しますか？`,
      description: `新しい下書きとして保存します。公開中の内容は変わりません。${dirty ? '未保存の変更は破棄されます。' : ''}`,
      confirmLabel: '復元する',
      destructive: dirty
    });
    if (!confirmed) return;
    await run(async () => {
      await onRestore(revisionId);
      resetDraft();
    }, `#${revisionNumber} を復元しました`);
  }

  const tabsWithErrors = new Set(errors.map((error) => error.tab));
  const isUpdate = performance.status === 'published' || Boolean(performance.baseRevisionId);
  const title = (
    <EditorTitle
      event={draft.event}
      performance={draft.performance}
      statusLabel={isNew ? '新規' : STATUS_LABELS[performance.status]}
      published={performance.status === 'published'}
    />
  );

  return (
    <Tabs.Root
      value={tab}
      onValueChange={(details) => setTab(details.value as EditorTab)}
      size="sm"
      minW="0"
    >
      {confirmDialog}
      <Box hideFrom="md" pb="2">
        {title}
      </Box>
      <Box
        zIndex="20"
        position="sticky"
        top="14"
        mx={{ base: '-4', md: '0' }}
        px={{ base: '4', md: '0' }}
        pt="2"
        bgColor="board.canvas"
      >
        <HStack gap="4" justifyContent="space-between" pb="2">
          <Box hideBelow="md" flex="1" minW="0">
            {title}
          </Box>
          <EditorToolbar
            statusText={dirty ? '未保存の変更あり' : isNew ? '未保存' : '保存済み'}
            working={working}
            canSave={dirty || isNew}
            canPublish={dirty || isNew || performance.status !== 'published'}
            publishLabel={isUpdate ? '変更を公開' : '公開する'}
            publicUrl={isUpdate ? toAppUrl(performancePath(performance, event)) : undefined}
            canDiscard={dirty && !isNew}
            canUnpublish={performance.status === 'published'}
            onSave={save}
            onPublish={() => void publish()}
            onDiscard={() => void discard()}
            onUnpublish={() => void unpublish()}
          />
        </HStack>
        <Tabs.List overflowX="auto" css={{ scrollbarWidth: 'none' }}>
          {TABS.map(({ value, label }) => (
            <Tabs.Trigger key={value} value={value} flexShrink="0" minH="11">
              {label}
              {value === 'setlist' ? (
                <styled.span color="fg.muted" fontSize="xs">
                  {draft.performance.entries.length}
                </styled.span>
              ) : null}
              {tabsWithErrors.has(value) ? (
                <styled.span
                  role="img"
                  aria-label="エラーあり"
                  borderRadius="full"
                  w="2"
                  h="2"
                  bgColor="red.9"
                />
              ) : null}
            </Tabs.Trigger>
          ))}
          <Tabs.Indicator />
        </Tabs.List>
      </Box>

      {errors.length > 0 || actionError ? (
        <Box
          ref={errorRef}
          role="alert"
          tabIndex={-1}
          borderColor="red.7"
          borderRadius="lg"
          borderWidth="1px"
          mt="4"
          p="3"
          color="red.11"
          fontSize="sm"
          bgColor="red.2"
        >
          {actionError ? <Text fontSize="sm">{actionError}</Text> : null}
          <Stack gap="0" alignItems="start">
            {errors.map((error) => (
              <styled.button
                key={error.message}
                type="button"
                onClick={() => setTab(error.tab)}
                cursor="pointer"
                minH="9"
                textDecoration="underline"
                textAlign="left"
              >
                {TABS.find((item) => item.value === error.tab)?.label}: {error.message}
              </styled.button>
            ))}
          </Stack>
        </Box>
      ) : null}

      <Tabs.Content value="setlist">
        <SetlistTab
          catalog={catalog}
          draft={draft}
          resetVersion={resetVersion}
          setlistInput={setlistInput}
          onSetlistInputChange={setSetlistInput}
          creatorEntries={creatorEntries}
          onCreatorFieldsChange={updateCreatorFields}
          onUpdate={updatePerformance}
          onEntriesChange={updateEntries}
          onAddSong={(song) =>
            setDraft((current) => ({ ...current, songs: [...current.songs, song] }))
          }
          onAddArtist={(artist) =>
            setDraft((current) => ({ ...current, artists: [...current.artists, artist] }))
          }
          onCostumesChange={(costumes) => setDraft((current) => ({ ...current, costumes }))}
        />
      </Tabs.Content>
      <Tabs.Content value="event">
        <EventTab draft={draft} onChange={setDraft} />
      </Tabs.Content>
      <Tabs.Content value="slot">
        <SlotTab draft={draft} onUpdate={updatePerformance} />
      </Tabs.Content>
      <Tabs.Content value="costumes">
        <CostumesTab
          catalog={catalog}
          draft={draft}
          onChange={setDraft}
          onUpdate={updatePerformance}
          onCostumesChange={(costumes) => setDraft((current) => ({ ...current, costumes }))}
        />
      </Tabs.Content>
      <Tabs.Content value="participation">
        <PerformancePanel
          title="メンバー参加状況"
          description="公演日の在籍メンバーが対象です。「不明」は欠席に数えません。歌唱者は各曲で指定します。"
        >
          <ParticipationEditor
            catalog={catalog}
            draft={draft}
            onChange={(participation) => updatePerformance('participation', participation)}
          />
        </PerformancePanel>
      </Tabs.Content>
      <Tabs.Content value="sources">
        <SourcesTab
          catalog={catalog}
          draft={draft}
          relevantSourceIds={relevantSourceIds}
          onChange={setDraft}
        />
      </Tabs.Content>
      <Tabs.Content value="history">
        <HistoryTab
          changes={changes}
          memberNames={memberNames}
          revisionsQuery={revisionsQuery}
          isNew={isNew}
          currentRevisionId={performance.revisionId}
          working={working}
          onRestore={(revision) => void restore(revision.revisionNumber, revision.revisionId)}
        />
      </Tabs.Content>
    </Tabs.Root>
  );
}
