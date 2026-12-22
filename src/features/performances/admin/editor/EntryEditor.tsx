import { useId, useRef, useState } from 'react';
import { FaArrowDown, FaArrowUp, FaTrashCan } from 'react-icons/fa6';
import { Box, Grid, HStack, Stack } from 'styled-system/jsx';
import { ToggleChevron } from '~/components/admin/ToggleChevron';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Text } from '~/components/ui/text';
import { canTagDebut } from '~/features/performances/entryTags';
import { ENTRY_KIND_LABELS } from '~/features/performances/format';
import type {
  CoverStatus,
  PerformanceArtist,
  PerformanceCatalog,
  PerformanceCostume,
  PerformanceSong,
  SetlistEntry
} from '~/types/performance';
import {
  LENGTH_OPTIONS,
  SONG_TITLE_LIST_ID,
  catalogCoverStatus,
  findSongByTitle,
  type EditorDraft
} from './draft';
import type { EntryCreatorFields, EntryCreatorUpdate } from './entryCreatorFields';
import { EntryDetails } from './EntryDetails';
import { CompactSelect, type SelectOption } from './fields';

const COVER_OPTIONS: SelectOption<CoverStatus>[] = [
  { value: 'unknown', label: '区分未確認' },
  { value: 'original', label: 'オリジナル' },
  { value: 'cover', label: 'カバー' }
];

const SECTION_LABELS = { main: '', encore: 'アンコール', double_encore: 'ダブルアンコール' };
const ICON_SIZE = { base: '11', md: '9' } as const;

function namesOf(ids: string[], items: { id: string; name: string }[]) {
  return ids.map((id) => items.find((item) => item.id === id)?.name).filter(Boolean);
}

function entrySummary(entry: SetlistEntry, draft: EditorDraft, catalog: PerformanceCatalog) {
  const costumes = entry.costumes?.map((assignment) => assignment.costumeId);
  return [
    namesOf(entry.memberIds, catalog.members).join('・'),
    namesOf(entry.artistIds, draft.artists).join('・'),
    entry.arrangement,
    SECTION_LABELS[entry.section],
    entry.tags?.includes('debut') ? '初披露' : '',
    costumes ? namesOf(costumes, draft.costumes).join('・') || '衣装未設定' : ''
  ]
    .filter(Boolean)
    .join(' · ');
}

export function EntryEditor({
  catalog,
  draft,
  entry,
  index,
  total,
  onChange,
  onMove,
  onRemove,
  creatorFields,
  onCreatorFieldsChange,
  onAddSong,
  onAddArtist,
  onCostumesChange
}: {
  catalog: PerformanceCatalog;
  draft: EditorDraft;
  entry: SetlistEntry;
  index: number;
  total: number;
  onChange: (entry: SetlistEntry) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
  creatorFields: EntryCreatorFields;
  onCreatorFieldsChange: (entryId: string, update: EntryCreatorUpdate) => void;
  onAddSong: (song: PerformanceSong) => void;
  onAddArtist: (artist: PerformanceArtist) => void;
  onCostumesChange: (costumes: PerformanceCostume[]) => void;
}) {
  const isSong = entry.kind === 'song';
  const canonicalTitle = isSong
    ? (draft.songs.find((song) => song.id === entry.songId)?.title ?? '')
    : '';
  const [songTitleDraft, setSongTitleDraft] = useState(() => entry.rawTitle || canonicalTitle);
  const songTitleFocus = useRef<{ title: string; changed: boolean } | null>(null);
  const rawTitle = entry.rawTitle.trim();
  const [expanded, setExpanded] = useState(false);
  const bodyId = `entry-body-${useId()}`;
  const label = `${entry.position}番`;
  const summary = entrySummary(entry, draft, catalog);
  const titleDiffers = isSong && Boolean(rawTitle) && canonicalTitle !== rawTitle;

  function updateSongTitle(nextTitle: string) {
    const focusedTitle = songTitleFocus.current;
    songTitleFocus.current = null;
    if (focusedTitle && !focusedTitle.changed && focusedTitle.title === nextTitle) return;
    const song = findSongByTitle(draft.songs, nextTitle);
    const keepsDebut = song?.id === entry.songId && canTagDebut(song);
    onChange({
      ...entry,
      rawTitle: nextTitle,
      songId: song?.id ?? null,
      coverStatus: song?.id === entry.songId ? entry.coverStatus : catalogCoverStatus(song),
      tags: keepsDebut ? entry.tags : (entry.tags ?? []).filter((tag) => tag !== 'debut'),
      evidence: keepsDebut
        ? entry.evidence
        : entry.evidence.filter((evidence) => evidence.fieldPath !== 'tags.debut')
    });
  }

  return (
    <Box borderColor="board.border" borderTopWidth={index === 0 ? '0' : '1px'} py="2">
      <Grid
        gap="2"
        alignItems="center"
        gridTemplateColumns={{
          base: '1.5rem minmax(0, 1fr) minmax(0, 1fr)',
          md: '1.5rem minmax(0, 1fr) 7.5rem 8rem auto'
        }}
      >
        <Text color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
          {String(entry.position).padStart(2, '0')}
        </Text>
        <Box gridColumn={{ base: '2 / -1', md: 'auto' }} minW="0">
          <Input
            aria-label={`${label}の${isSong ? '曲名' : '項目名'}`}
            value={songTitleDraft}
            autoFocus={!rawTitle && !canonicalTitle}
            onFocus={() => {
              songTitleFocus.current = { title: songTitleDraft, changed: false };
            }}
            onChange={(event) => {
              const nextTitle = event.currentTarget.value;
              setSongTitleDraft(nextTitle);
              if (songTitleFocus.current) songTitleFocus.current.changed = true;
              if (isSong && findSongByTitle(draft.songs, nextTitle)) updateSongTitle(nextTitle);
              else onChange({ ...entry, rawTitle: nextTitle });
            }}
            onBlur={isSong ? (event) => updateSongTitle(event.currentTarget.value) : undefined}
            list={isSong ? SONG_TITLE_LIST_ID : undefined}
            placeholder={isSong ? '曲名を入力' : 'MC・SE・コーナー名'}
            w="full"
          />
        </Box>
        {isSong ? (
          <>
            <Box gridColumn={{ base: '2', md: 'auto' }} minW="0">
              <CompactSelect
                aria-label={`${label}の長さ`}
                value={entry.lengthVariant}
                onChange={(lengthVariant) => onChange({ ...entry, lengthVariant })}
                options={LENGTH_OPTIONS}
              />
            </Box>
            <CompactSelect
              aria-label={`${label}のカバー区分`}
              value={entry.coverStatus}
              onChange={(coverStatus) => onChange({ ...entry, coverStatus })}
              options={COVER_OPTIONS}
            />
          </>
        ) : (
          <Text gridColumn={{ base: '2 / -1', md: 'span 2' }} color="fg.muted" fontSize="sm">
            {ENTRY_KIND_LABELS[entry.kind]}
          </Text>
        )}
        <HStack
          gap="0"
          justifyContent={{ base: 'space-between', md: 'flex-end' }}
          gridColumn={{ base: '2 / -1', md: 'auto' }}
        >
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={`${label}の詳細`}
            aria-expanded={expanded}
            aria-controls={bodyId}
            onClick={() => setExpanded((current) => !current)}
            minH={ICON_SIZE}
            px="2"
            color="fg.muted"
          >
            詳細
            <ToggleChevron open={expanded} />
          </Button>
          <HStack gap="0">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={`${label}を上へ`}
              disabled={index === 0}
              onClick={() => onMove(-1)}
              minW={ICON_SIZE}
              minH={ICON_SIZE}
              p="0"
              color="fg.muted"
            >
              <FaArrowUp />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={`${label}を下へ`}
              disabled={index === total - 1}
              onClick={() => onMove(1)}
              minW={ICON_SIZE}
              minH={ICON_SIZE}
              p="0"
              color="fg.muted"
            >
              <FaArrowDown />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={`${label}を削除`}
              onClick={onRemove}
              minW={ICON_SIZE}
              minH={ICON_SIZE}
              p="0"
              color="fg.muted"
            >
              <FaTrashCan />
            </Button>
          </HStack>
        </HStack>
      </Grid>
      {summary || titleDiffers ? (
        <Stack gap="0.5" pl="8" pt="1">
          {titleDiffers ? (
            <Text
              color={canonicalTitle ? 'fg.muted' : { base: '#765016', _dark: '#e9c887' }}
              fontSize="xs"
            >
              {canonicalTitle ? `カタログ: ${canonicalTitle}` : 'カタログにない曲名です'}
            </Text>
          ) : null}
          {summary ? (
            <Text color="fg.muted" fontSize="xs" overflowWrap="anywhere">
              {summary}
            </Text>
          ) : null}
        </Stack>
      ) : null}
      <Box id={bodyId} hidden={!expanded} pl={{ base: '0', md: '8' }} pt="2">
        {expanded ? (
          <EntryDetails
            catalog={catalog}
            draft={draft}
            entry={entry}
            onChange={onChange}
            onTitleChange={setSongTitleDraft}
            creatorFields={creatorFields}
            onCreatorFieldsChange={onCreatorFieldsChange}
            onAddSong={onAddSong}
            onAddArtist={onAddArtist}
            onCostumesChange={onCostumesChange}
          />
        ) : null}
      </Box>
    </Box>
  );
}
