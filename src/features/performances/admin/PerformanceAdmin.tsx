import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BiX } from 'react-icons/bi';
import { FaPlus } from 'react-icons/fa6';
import { usePageContext } from 'vike-react/usePageContext';
import { Box, Grid, HStack, Stack } from 'styled-system/jsx';
import { useConfirm } from '~/components/admin/ConfirmDialog';
import { ToggleChevron } from '~/components/admin/ToggleChevron';
import { Button } from '~/components/ui/button';
import { Drawer } from '~/components/ui/drawer';
import { Heading } from '~/components/ui/heading';
import { IconButton } from '~/components/ui/icon-button';
import { Menu } from '~/components/ui/menu';
import { PerformanceState } from '~/features/performances/components';
import { formatDate } from '~/features/performances/format';
import { usePerformanceAutomation } from '~/features/performances/usePerformanceAutomation';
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
  PerformanceRecord
} from '~/types/performance';
import { AutomationPanel } from './AutomationPanel';
import { AutoPublishedPanel } from './AutoPublishedPanel';
import {
  attachInboxSlot,
  createEvent,
  createInboxDraft,
  getInboxSlotIndex,
  inboxSlotIsAssigned,
  newPerformance
} from './inboxDraft';
import { NewPerformanceDialog } from './NewPerformanceDialog';
import { PerformanceEditor } from './PerformanceEditor';
import { PerformanceInbox } from './PerformanceInbox';
import { PerformanceQueue, queueItems } from './PerformanceQueue';

interface UnsavedDraft {
  performance: PerformanceRecord;
  catalog: PerformanceCatalog;
  event: PerformanceEvent;
  isNew: boolean;
}

function useQueryPerformanceId() {
  const pageContext = usePageContext();
  const search = pageContext.urlParsed.search as Record<string, string | string[] | undefined>;
  const value = search.id;
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function PerformanceAdmin() {
  const catalogQuery = usePerformanceAdminCatalog(true);
  if (catalogQuery.isPending) return <PerformanceState title="公演を読み込んでいます" />;
  if (catalogQuery.isLoadingError)
    return (
      <PerformanceState
        title="公演を読み込めませんでした"
        description={`詳細: ${catalogQuery.error.message}`}
      >
        <Button variant="outline" onClick={() => void catalogQuery.refetch()}>
          再読み込み
        </Button>
      </PerformanceState>
    );
  return <PerformanceWorkspace catalog={catalogQuery.data} />;
}

function PerformanceWorkspace({ catalog }: { catalog: PerformanceCatalog }) {
  const inboxQuery = usePerformanceInbox();
  const actions = usePerformanceAdminActions();
  const automation = usePerformanceAutomation();
  const { confirm, confirmDialog } = useConfirm();
  const items = useMemo(() => queueItems(catalog), [catalog]);
  const setlistPerformanceIds = useMemo(
    () =>
      new Set(
        catalog.performances
          .filter((performance) => performance.entries.length > 0)
          .map((performance) => performance.id)
      ),
    [catalog]
  );
  const initialId = useQueryPerformanceId();
  const [selectedId, setSelectedId] = useState(initialId || (items[0]?.performance.id ?? ''));
  const [unsaved, setUnsaved] = useState<UnsavedDraft | null>(null);
  const [editorVersion, setEditorVersion] = useState(0);
  const [selectedPostId, setSelectedPostId] = useState('');
  const [actionError, setActionError] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const dirtyId = useRef<string | null>(null);

  const draft = unsaved?.performance.id === selectedId ? unsaved : null;
  const saved = catalog.performances.find((performance) => performance.id === selectedId);
  const performance = draft?.performance ?? saved;
  const event =
    draft?.event ?? catalog.events.find((candidate) => candidate.id === performance?.eventId);
  const reviewCount = items.filter(({ filter }) => filter === 'review').length;

  useEffect(() => {
    if (initialId) setSelectedId(initialId);
  }, [initialId]);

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

  const handleDirtyChange = useCallback((performanceId: string, dirty: boolean) => {
    if (dirty) dirtyId.current = performanceId;
    else if (dirtyId.current === performanceId) dirtyId.current = null;
  }, []);

  async function canLeaveEditor() {
    const hasNewDraft =
      draft?.isNew &&
      (draft.performance.entries.length > 0 || Boolean(draft.performance.label.trim()));
    if (dirtyId.current !== selectedId && !hasNewDraft) return true;
    const confirmed = await confirm({
      title: '未保存の変更を破棄しますか？',
      description: 'このまま移動すると、編集中の内容は失われます。',
      confirmLabel: '破棄して移動',
      destructive: true
    });
    if (confirmed) dirtyId.current = null;
    return confirmed;
  }

  function openDraft(next: UnsavedDraft) {
    setUnsaved(next);
    setSelectedId(next.performance.id);
    setEditorVersion((version) => version + 1);
    setActionError('');
    setListOpen(false);
    window.scrollTo({ top: 0 });
  }

  async function choosePerformance(id: string) {
    if (id !== selectedId) {
      if (!(await canLeaveEditor())) return;
      setUnsaved(null);
      setSelectedId(id);
      setActionError('');
      window.scrollTo({ top: 0 });
    }
    setListOpen(false);
  }

  async function startNewEvent() {
    if (!(await canLeaveEditor())) return;
    const nextEvent = createEvent();
    openDraft({ performance: newPerformance(nextEvent), event: nextEvent, catalog, isNew: true });
  }

  async function startNewSlot(nextEvent: PerformanceEvent, label: string) {
    setCreating(false);
    if (!(await canLeaveEditor())) return;
    openDraft({
      performance: { ...newPerformance(nextEvent), label },
      event: nextEvent,
      catalog,
      isNew: true
    });
  }

  async function createFromPost(
    post: PerformanceInboxPost,
    slot: PerformanceInboxSlot,
    index: number
  ) {
    if (inboxSlotIsAssigned(slot) || !(await canLeaveEditor())) return;
    const nextEvent = createEvent();
    const created = createInboxDraft(
      nextEvent,
      catalog,
      post,
      slot,
      getInboxSlotIndex(slot, index)
    );
    openDraft({ ...created, event: nextEvent, isNew: true });
  }

  async function attachFromPost(
    post: PerformanceInboxPost,
    slot: PerformanceInboxSlot,
    index: number
  ) {
    if (!performance || !event || performance.status !== 'draft' || draft?.isNew) return;
    const slotIndex = getInboxSlotIndex(slot, index);
    if (
      inboxSlotIsAssigned(slot) ||
      performance.sourceSlots?.some(
        (sourceSlot) => sourceSlot.sourceId === post.source.id && sourceSlot.slotIndex === slotIndex
      ) ||
      !(await canLeaveEditor())
    )
      return;
    const attached = attachInboxSlot(
      performance,
      event,
      draft?.catalog ?? catalog,
      post,
      slot,
      slotIndex
    );
    openDraft({ ...attached, event, isNew: false });
  }

  async function runAction<T>(action: () => Promise<T>, failure: string) {
    setActionError('');
    try {
      return await action();
    } catch (error) {
      const message = errorMessage(error);
      setActionError(
        /stale|revision|concurrent|changed (?:after|since)/i.test(message)
          ? `他の更新と競合しました。入力内容は残っています。再読み込みして最新版を確認してください。詳細: ${message}`
          : `${failure}入力内容は残っています。詳細: ${message}`
      );
      throw error;
    }
  }

  const newMenu = (
    <Menu.Root positioning={{ placement: 'bottom-end' }}>
      <Menu.Trigger asChild>
        <Button type="button" size="sm" variant="outline">
          <FaPlus aria-hidden="true" />
          新規
          <ToggleChevron />
        </Button>
      </Menu.Trigger>
      <Menu.Positioner>
        <Menu.Content>
          <Menu.Item value="event" onClick={() => void startNewEvent()}>
            新しいイベント
          </Menu.Item>
          <Menu.Item
            value="slot"
            onClick={() => {
              setListOpen(false);
              setCreating(true);
            }}
          >
            既存イベントに公演枠を追加
          </Menu.Item>
        </Menu.Content>
      </Menu.Positioner>
    </Menu.Root>
  );

  const lists = (
    <Stack gap="4">
      <PerformanceQueue
        items={items}
        jobs={automation.status?.jobs ?? []}
        selectedId={selectedId}
        headerExtra={newMenu}
        onSelect={(id) => void choosePerformance(id)}
      />
      <PerformanceInbox
        posts={inboxQuery.data ?? []}
        members={catalog.members}
        selectedPostId={selectedPostId}
        loading={inboxQuery.isPending}
        error={inboxQuery.isError ? inboxQuery.error.message : ''}
        onSelect={(id) => setSelectedPostId((current) => (current === id ? '' : id))}
        onOpenPerformance={(id) => void choosePerformance(id)}
        onAttachSlot={(post, slot, index) => void attachFromPost(post, slot, index)}
        onCreateSlot={(post, slot, index) => void createFromPost(post, slot, index)}
        attachedSourceSlots={performance?.status === 'draft' ? performance.sourceSlots : undefined}
        attachTargetLabel={
          performance?.status === 'draft' && !draft?.isNew && event
            ? [event.title, event.date && formatDate(event.date)].filter(Boolean).join(' · ')
            : undefined
        }
        onRetry={() => void inboxQuery.refetch()}
      />
    </Stack>
  );

  return (
    <Stack gap="4">
      {confirmDialog}
      <AutoPublishedPanel catalog={catalog} actions={actions} />
      <AutomationPanel
        automation={automation}
        setlistPerformanceIds={setlistPerformanceIds}
        onOpenPerformance={(id) => void choosePerformance(id)}
      />
      <Button type="button" variant="outline" onClick={() => setListOpen(true)} hideFrom="xl">
        公演を選ぶ{reviewCount ? `（要確認 ${reviewCount}）` : ''}
      </Button>
      <NewPerformanceDialog
        open={creating}
        events={catalog.events}
        onOpenChange={setCreating}
        onCreate={(nextEvent, label) => void startNewSlot(nextEvent, label)}
      />
      <Grid
        gap="6"
        alignItems="start"
        gridTemplateColumns={{ base: 'minmax(0, 1fr)', xl: '20rem minmax(0, 1fr)' }}
      >
        <Box hideBelow="xl">{lists}</Box>
        {performance && event ? (
          <PerformanceEditor
            key={`${performance.id}-${editorVersion}`}
            catalog={draft?.catalog ?? catalog}
            performance={performance}
            baselinePerformance={draft && !draft.isNew ? saved : undefined}
            event={event}
            isNew={Boolean(draft?.isNew)}
            actionError={actionError}
            onReset={() => setUnsaved((current) => (current?.isNew ? current : null))}
            onDirtyChange={handleDirtyChange}
            onSave={(payload, expectedRevision) =>
              runAction(async () => {
                const record = await actions.save(payload, expectedRevision);
                dirtyId.current = null;
                setUnsaved(null);
                return record;
              }, '保存できませんでした。')
            }
            onPublish={(revisionId) =>
              runAction(() => actions.publish(revisionId), '公開できませんでした。')
            }
            onUnpublish={(id) =>
              runAction(() => actions.unpublish(id), '公開を取り下げられませんでした。')
            }
            onRestore={(revisionId) =>
              runAction(() => actions.restore(revisionId), '復元できませんでした。')
            }
          />
        ) : (
          <PerformanceState
            title="公演を選んでください"
            description={
              selectedId ? '指定された公演が見つかりません。一覧から選んでください。' : undefined
            }
          />
        )}
      </Grid>
      <Drawer.Root open={listOpen} onOpenChange={(details) => setListOpen(details.open)} lazyMount>
        <Drawer.Backdrop />
        <Drawer.Positioner>
          <Drawer.Content>
            <Drawer.Header>
              <HStack justifyContent="space-between" w="full">
                <Drawer.Title asChild>
                  <Heading as="h2" fontSize="lg">
                    公演を選ぶ
                  </Heading>
                </Drawer.Title>
                <Drawer.CloseTrigger asChild>
                  <IconButton variant="ghost" aria-label="閉じる">
                    <BiX size={22} />
                  </IconButton>
                </Drawer.CloseTrigger>
              </HStack>
            </Drawer.Header>
            <Drawer.Body>{lists}</Drawer.Body>
          </Drawer.Content>
        </Drawer.Positioner>
      </Drawer.Root>
    </Stack>
  );
}
