import { useEffect, useMemo, useState } from 'react';
import { FaLayerGroup, FaRegBookmark } from 'react-icons/fa6';
import { Box, Grid, HStack, Stack } from 'styled-system/jsx';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { Metadata } from '~/components/layout/Metadata';
import { FilterChip } from '~/components/ui/filter-chip';
import {
  PerformancePageHeading,
  PerformancePanel,
  PerformanceState
} from '~/features/performances/components';
import { ConditionsPanel } from '~/components/trade/ConditionsPanel';
import { DraftsPanel } from '~/components/trade/DraftsPanel';
import { PreviewCard } from '~/components/trade/PreviewCard';
import { SelectionPanel } from '~/components/trade/SelectionPanel';
import {
  DEFAULT_CONDITIONS,
  buildTradeText,
  type GiveItem,
  type TradeConditions,
  type TradeFormat
} from '~/components/trade/tradeText';
import { tradesStore, useStore } from '~/data/store';
import { usePageContext } from 'vike-react/usePageContext';
import { LoadingRows } from '~/components/ui/loading-rows';
import { useAuth } from '~/hooks/useAuth';
import { useCatalog } from '~/hooks/useCatalog';
import { useLocalStorage } from '~/hooks/useLocalStorage';
import { useMounted } from '~/hooks/useMounted';
import { countOf, useOwnership } from '~/hooks/useOwnership';
import { useToaster } from '~/context/ToasterContext';
import type { Bromide, TradeListing } from '~/types';
import { duplicateBromides } from '~/utils/stats';
import { toAppUrl } from '~/utils/url';

const PREFS_KEY = 'puremon:trade-prefs';

function showLinkedChip(chip: HTMLButtonElement | null) {
  chip?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

function SectionTitle({ step, title, desc }: { step: string; title: string; desc?: string }) {
  return (
    <Stack gap="1">
      <HStack gap="2" alignItems="center">
        <Box
          display="flex"
          flexShrink="0"
          justifyContent="center"
          alignItems="center"
          borderRadius="full"
          w="6"
          h="6"
          color="accent.fg"
          fontSize="xs"
          fontWeight="bold"
          bgColor="accent.default"
        >
          {step}
        </Box>
        <Heading as="h2" fontSize="lg">
          {title}
        </Heading>
      </HStack>
      {desc ? (
        <Text pl="8" color="fg.muted" fontSize="xs">
          {desc}
        </Text>
      ) : null}
    </Stack>
  );
}

export default function Page() {
  const catalog = useCatalog();
  const { ownership, loading: ownershipLoading, error: ownershipError } = useOwnership();
  const { profile } = useAuth();
  const mounted = useMounted();
  const drafts = useStore(tradesStore);
  const { toast } = useToaster();

  const { urlParsed } = usePageContext();
  const linkedId = urlParsed.search['c'];
  const [collectionId, setCollectionId] = useState<string>(linkedId ?? 'all');
  const [format, setFormat] = useState<TradeFormat>('detail');
  const [gives, setGives] = useState<Set<string>>(new Set());
  const [wants, setWants] = useState<Set<string>>(new Set());
  const [prefs, setPrefs] = useLocalStorage<TradeConditions>(PREFS_KEY, DEFAULT_CONDITIONS);

  const conditions = prefs ?? DEFAULT_CONDITIONS;

  const visibleCollections = useMemo(
    () =>
      collectionId === 'all'
        ? catalog.collections
        : catalog.collections.filter((c) => c.id === collectionId),
    [catalog.collections, collectionId]
  );

  const allDuplicates = useMemo(() => duplicateBromides(catalog, ownership), [catalog, ownership]);

  useEffect(() => {
    setGives(
      new Set(
        allDuplicates
          .filter(({ bromide }) => !linkedId || bromide.collectionId === linkedId)
          .map(({ bromide }) => bromide.id)
      )
    );
  }, [allDuplicates, linkedId]);

  useEffect(() => {
    if (profile?.handle && !conditions.contact.trim()) {
      setPrefs({ ...conditions, contact: `@${profile.handle}` });
    }
    // oxlint-disable-next-line exhaustive-deps
  }, [profile?.handle]);

  const bromideById = useMemo(
    () => new Map(catalog.bromides.map((b) => [b.id, b])),
    [catalog.bromides]
  );

  const giveItems: GiveItem[] = useMemo(
    () =>
      [...gives]
        .map((id) => bromideById.get(id))
        .filter((b): b is Bromide => Boolean(b))
        .sort(compareBromide)
        .map((b) => ({ bromide: b, qty: Math.max(1, countOf(ownership, b.id) - 1) })),
    [gives, bromideById, ownership]
  );

  const wantBromides: Bromide[] = useMemo(
    () =>
      [...wants]
        .map((id) => bromideById.get(id))
        .filter((b): b is Bromide => Boolean(b))
        .sort(compareBromide),
    [wants, bromideById]
  );

  const text = useMemo(
    () => buildTradeText({ catalog, gives: giveItems, wants: wantBromides, conditions }, format),
    [catalog, giveItems, wantBromides, conditions, format]
  );

  const hasContent = giveItems.length > 0 || wantBromides.length > 0;

  const toggle = (setter: typeof setGives) => (id: string) =>
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const setMany = (setter: typeof setGives) => (ids: string[], on: boolean) =>
    setter((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  const saveDraft = () => {
    if (!hasContent) {
      toast({ title: '譲・求を選択してください', type: 'warning' });
      return;
    }
    const draft: TradeListing = {
      id: `trade-${Date.now()}`,
      ownerId: profile?.id ?? 'local',
      ownerHandle: profile?.handle,
      gives: giveItems.map((g) => g.bromide.id),
      wants: wantBromides.map((b) => b.id),
      note: conditions.message.trim() || undefined,
      method: conditions.method,
      mailNote: conditions.mailNote.trim() || undefined,
      deadline: conditions.deadline.trim() || undefined,
      contact: conditions.contact.trim() || undefined,
      createdAt: new Date().toISOString()
    };
    tradesStore.update((prev) => [draft, ...prev]);
    toast({ title: 'この端末に保存しました', type: 'success' });
  };

  const deleteDraft = (id: string) => tradesStore.update((prev) => prev.filter((d) => d.id !== id));

  const heading = (
    <>
      <Metadata title="譲渡テキスト作成" helmet />
      <PerformancePageHeading
        title="譲渡テキスト作成"
        description="ダブり（譲）と不足（求）からXの募集文を作ります。"
      />
    </>
  );

  if (catalog.error || ownershipError)
    return (
      <Stack gap="4">
        {heading}
        <PerformanceState
          title="カードを読み込めませんでした"
          description="通信を確認して、もう一度お試しください。"
        >
          <Button variant="outline" onClick={() => window.location.reload()} minH="11">
            再読み込み
          </Button>
        </PerformanceState>
      </Stack>
    );
  if (!mounted || catalog.loading || ownershipLoading)
    return (
      <Stack gap="4">
        {heading}
        <LoadingRows label="カードを読み込んでいます" />
      </Stack>
    );

  const empty = allDuplicates.length === 0;

  return (
    <Stack gap="4">
      {heading}

      {empty ? (
        <PerformanceState
          title="ダブりがありません"
          description="2枚以上記録したカードがここに出ます。"
        >
          <Button asChild>
            <Link
              href={toAppUrl('/collections')}
              color="accent.fg"
              fontWeight="semibold"
              _hover={{ textDecoration: 'none' }}
            >
              <FaLayerGroup />
              コレクションを記録する
            </Link>
          </Button>
        </PerformanceState>
      ) : null}
      <>
        <Box mx={{ base: '-4', md: '0' }} px={{ base: '4', md: '0' }} overflowX="auto">
          <HStack gap="1.5" minW="max-content">
            <FilterChip active={collectionId === 'all'} onClick={() => setCollectionId('all')}>
              すべて
            </FilterChip>
            {catalog.collections.map((c) => (
              <FilterChip
                key={c.id}
                ref={linkedId === c.id ? showLinkedChip : undefined}
                active={collectionId === c.id}
                onClick={() => setCollectionId(c.id)}
              >
                {c.title}
              </FilterChip>
            ))}
          </HStack>
        </Box>

        <Grid gap="4" alignItems="start" columns={{ base: 1, lg: 2 }}>
          <PerformancePanel>
            <Stack gap="4">
              <SectionTitle step="1" title="譲・求を選ぶ" />
              {mounted ? (
                <SelectionPanel
                  catalog={catalog}
                  ownership={ownership}
                  collections={visibleCollections}
                  gives={gives}
                  wants={wants}
                  onToggleGive={toggle(setGives)}
                  onToggleWant={toggle(setWants)}
                  onSetGives={setMany(setGives)}
                  onSetWants={setMany(setWants)}
                />
              ) : (
                <Text color="fg.muted" fontSize="sm">
                  読み込み中…
                </Text>
              )}
            </Stack>
          </PerformancePanel>

          <Stack gap="4">
            <PerformancePanel>
              <Stack gap="4">
                <SectionTitle step="2" title="条件を入力" desc="自動保存" />
                <ConditionsPanel value={conditions} onChange={(next) => setPrefs(next)} />
              </Stack>
            </PerformancePanel>

            <PerformancePanel>
              <Stack gap="4">
                <SectionTitle step="3" title="プレビュー＆投稿" />
                <PreviewCard
                  text={text}
                  format={format}
                  onFormatChange={setFormat}
                  handle={profile?.handle}
                  hasContent={hasContent}
                />
                <Button variant="subtle" onClick={saveDraft} disabled={!hasContent}>
                  <FaRegBookmark />
                  この募集を保存
                </Button>
              </Stack>
            </PerformancePanel>
          </Stack>
        </Grid>

        <PerformancePanel>
          <Stack gap="4">
            <HStack gap="2" justifyContent="space-between" alignItems="center" flexWrap="wrap">
              <SectionTitle step="4" title="マイ募集" desc="この端末に保存" />
              {drafts.length > 0 ? (
                <Badge size="sm" variant="subtle">
                  {drafts.length} 件
                </Badge>
              ) : null}
            </HStack>
            <DraftsPanel
              catalog={catalog}
              drafts={mounted ? drafts : []}
              ownership={ownership}
              format={format}
              onDelete={deleteDraft}
            />
          </Stack>
        </PerformancePanel>
      </>
    </Stack>
  );
}

function compareBromide(a: Bromide, b: Bromide): number {
  if (a.collectionId !== b.collectionId) return a.collectionId.localeCompare(b.collectionId);
  return a.no - b.no;
}
