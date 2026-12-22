import { useState } from 'react';
import { FaPlus } from 'react-icons/fa6';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Disclosure } from '~/components/admin/Disclosure';
import { Button } from '~/components/ui/button';
import { Menu } from '~/components/ui/menu';
import { Text } from '~/components/ui/text';
import { sourceUrlIsHttp } from '~/features/performances/format';
import type {
  EntryKind,
  PerformanceArtist,
  PerformanceCatalog,
  PerformanceCostume,
  PerformanceSong,
  SetlistEntry
} from '~/types/performance';
import { PerformancePanel } from '../PerformancePanel';
import { KIND_OPTIONS, SONG_TITLE_LIST_ID, type EditorDraft } from './draft';
import { EntryEditor } from './EntryEditor';
import {
  EMPTY_ENTRY_CREATOR_FIELDS,
  type EntryCreatorFields,
  type EntryCreatorUpdate
} from './entryCreatorFields';
import { SelectField, TextAreaField } from './fields';
import { splitNotes } from './reviewNotes';
import { newEntry, parseSetlistText } from './setlistText';
import type { UpdatePerformance } from './SlotTab';

export function SetlistTab({
  catalog,
  draft,
  resetVersion,
  setlistInput,
  onSetlistInputChange,
  creatorEntries,
  onCreatorFieldsChange,
  onUpdate,
  onEntriesChange,
  onAddSong,
  onAddArtist,
  onCostumesChange
}: {
  catalog: PerformanceCatalog;
  draft: EditorDraft;
  resetVersion: number;
  setlistInput: string;
  onSetlistInputChange: (value: string) => void;
  creatorEntries: Record<string, EntryCreatorFields>;
  onCreatorFieldsChange: (entryId: string, update: EntryCreatorUpdate) => void;
  onUpdate: UpdatePerformance;
  onEntriesChange: (updater: (entries: SetlistEntry[]) => SetlistEntry[]) => void;
  onAddSong: (song: PerformanceSong) => void;
  onAddArtist: (artist: PerformanceArtist) => void;
  onCostumesChange: (costumes: PerformanceCostume[]) => void;
}) {
  const { entries } = draft.performance;
  const [startedEmpty] = useState(entries.length === 0);
  const checks = splitNotes(draft.performance.notes).checks;
  const parsed = parseSetlistText(setlistInput, draft.songs, entries.length + 1);
  const unmatched = parsed.filter((entry) => entry.kind === 'song' && !entry.songId).length;
  const images = draft.sources
    .filter((source) => source.kind === 'tweet' && draft.performance.sourceIds.includes(source.id))
    .flatMap((source) => source.mediaUrls.filter(sourceUrlIsHttp));
  const songTitles = [
    ...new Set(draft.songs.flatMap((song) => [song.title, ...song.aliases]).filter(Boolean))
  ];

  function add(kind: EntryKind) {
    onEntriesChange((current) => [...current, newEntry(kind, current.length + 1)]);
  }

  function move(index: number, delta: number) {
    onEntriesChange((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  return (
    <PerformancePanel
      title="セットリスト"
      headerExtra={
        <Text color="fg.muted" fontSize="sm" whiteSpace="nowrap">
          {entries.length}項目
        </Text>
      }
    >
      <datalist id={SONG_TITLE_LIST_ID}>
        {songTitles.map((title) => (
          <option key={title} value={title} />
        ))}
      </datalist>
      {checks.length > 0 ? (
        <Box borderRadius="lg" p="3" bgColor="board.dup">
          <Text fontSize="sm" fontWeight="semibold">
            自動取得で判断できなかった点
          </Text>
          <Stack as="ul" gap="1" pl="4" pt="1" listStyleType="disc">
            {checks.map((check) => (
              <Text as="li" key={check} fontSize="sm" overflowWrap="anywhere">
                {check}
              </Text>
            ))}
          </Stack>
        </Box>
      ) : null}
      {images.length > 0 ? (
        <Disclosure title={`投稿の画像 · ${images.length}枚`} open={startedEmpty}>
          <Grid gap="2" gridTemplateColumns="repeat(auto-fill, minmax(12rem, 1fr))">
            {images.map((url, index) => (
              <styled.a key={url} href={url} target="_blank" rel="noopener noreferrer">
                <styled.img
                  src={url}
                  alt={`投稿画像 ${index + 1}`}
                  loading="lazy"
                  objectFit="contain"
                  borderColor="board.border"
                  borderRadius="lg"
                  borderWidth="1px"
                  w="full"
                  maxH="80"
                />
              </styled.a>
            ))}
          </Grid>
        </Disclosure>
      ) : null}
      {entries.length > 0 ? (
        <Stack gap="0">
          {entries.map((entry, index) => (
            <EntryEditor
              key={`${entry.id}-${resetVersion}`}
              catalog={catalog}
              draft={draft}
              entry={entry}
              index={index}
              total={entries.length}
              onChange={(value) =>
                onEntriesChange((current) =>
                  current.map((candidate) => (candidate.id === value.id ? value : candidate))
                )
              }
              onMove={(delta) => move(index, delta)}
              onRemove={() =>
                onEntriesChange((current) =>
                  current.filter((candidate) => candidate.id !== entry.id)
                )
              }
              creatorFields={creatorEntries[entry.id] ?? EMPTY_ENTRY_CREATOR_FIELDS}
              onCreatorFieldsChange={onCreatorFieldsChange}
              onAddSong={onAddSong}
              onAddArtist={onAddArtist}
              onCostumesChange={onCostumesChange}
            />
          ))}
        </Stack>
      ) : null}
      <HStack gap="2" flexWrap="wrap">
        <Button type="button" variant="outline" onClick={() => add('song')}>
          <FaPlus />
          曲を追加
        </Button>
        <Menu.Root onSelect={(details) => add(details.value as EntryKind)}>
          <Menu.Trigger asChild>
            <Button type="button" variant="outline">
              <FaPlus />
              MC・その他
            </Button>
          </Menu.Trigger>
          <Menu.Positioner>
            <Menu.Content>
              {KIND_OPTIONS.filter((option) => option.value !== 'song').map((option) => (
                <Menu.Item key={option.value} value={option.value}>
                  {option.label}
                </Menu.Item>
              ))}
            </Menu.Content>
          </Menu.Positioner>
        </Menu.Root>
      </HStack>
      <Disclosure
        title="まとめて貼り付け"
        open={startedEmpty || Boolean(setlistInput.trim()) || undefined}
      >
        <Stack gap="3">
          <TextAreaField
            label="セットリスト"
            help="1行に1曲。番号、#タグ、URLは無視し、(1half) などの長さを読み取ります。"
            value={setlistInput}
            onChange={onSetlistInputChange}
            rows={6}
            placeholder={'PURE×PURE×PURE\nTrip Stream!!(1half)\nMC'}
          />
          <HStack gap="3" flexWrap="wrap">
            <Button
              type="button"
              disabled={!parsed.length}
              onClick={() => {
                onEntriesChange((current) => [...current, ...parsed]);
                onSetlistInputChange('');
              }}
            >
              {parsed.length ? `${parsed.length}項目を追加` : '追加'}
            </Button>
            {unmatched > 0 ? (
              <Text color={{ base: '#765016', _dark: '#e9c887' }} fontSize="sm">
                {unmatched}曲がカタログにありません
              </Text>
            ) : null}
          </HStack>
        </Stack>
      </Disclosure>
      <Box maxW={{ sm: '16rem' }}>
        <SelectField
          label="セットリストの確認範囲"
          value={draft.performance.completeness}
          onChange={(completeness) => onUpdate('completeness', completeness)}
          options={[
            { value: 'unknown', label: '不明' },
            { value: 'partial', label: '一部のみ確認' },
            { value: 'complete', label: '全曲確認済み' }
          ]}
        />
      </Box>
    </PerformancePanel>
  );
}
