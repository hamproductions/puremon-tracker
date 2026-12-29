import { useState } from 'react';
import { Grid, Stack } from 'styled-system/jsx';
import { Disclosure } from '~/components/ui/disclosure';
import { Switch } from '~/components/ui/switch';
import { Text } from '~/components/ui/text';
import { canTagDebut } from '~/features/performances/entryTags';
import type {
  PerformanceArtist,
  PerformanceCatalog,
  PerformanceCostume,
  PerformanceEvidence,
  PerformanceSong,
  SetlistEntry
} from '~/types/performance';
import { CostumeEditor } from '../CostumeEditor';
import { EntityPicker, type EntityOption } from '../EntityPicker';
import { CostumeManualReview } from './CostumeManualReview';
import {
  costumeConfirmationBasis,
  manuallyReviewedCostume,
  withCostumeEvidence
} from './costumeReview';
import {
  ARTIST_KIND_OPTIONS,
  KIND_OPTIONS,
  catalogCoverStatus,
  eligibleAt,
  type EditorDraft
} from './draft';
import type { EntryCreatorFields, EntryCreatorUpdate } from './entryCreatorFields';
import { CreateArtistForEntry, CreateSongForEntry } from './EntryCreators';
import { EvidenceEditor } from './EvidenceEditor';
import { SelectField, TextAreaField, TextField } from './fields';

interface EntryDetailsProps {
  catalog: PerformanceCatalog;
  draft: EditorDraft;
  entry: SetlistEntry;
  onChange: (entry: SetlistEntry) => void;
  onTitleChange: (title: string) => void;
  creatorFields: EntryCreatorFields;
  onCreatorFieldsChange: (entryId: string, update: EntryCreatorUpdate) => void;
  onAddSong: (song: PerformanceSong) => void;
  onAddArtist: (artist: PerformanceArtist) => void;
  onCostumesChange: (costumes: PerformanceCostume[]) => void;
}

export function EntryDetails(props: EntryDetailsProps) {
  const { draft, entry, onChange } = props;
  return (
    <Stack gap="0">
      {entry.kind === 'song' ? <SongDetails {...props} /> : null}
      <Disclosure title="項目の種類">
        <SelectField
          label="項目の種類"
          value={entry.kind}
          onChange={(kind) =>
            onChange({
              ...entry,
              kind,
              lengthVariant:
                kind === 'song' && entry.lengthVariant === 'unspecified'
                  ? 'full'
                  : entry.lengthVariant,
              tags: kind === 'song' ? entry.tags : [],
              evidence:
                kind === 'song'
                  ? entry.evidence
                  : entry.evidence.filter((evidence) => evidence.fieldPath !== 'tags.debut')
            })
          }
          options={KIND_OPTIONS}
        />
      </Disclosure>
      <Disclosure title="この項目の根拠">
        <EvidenceEditor
          label="この項目の根拠"
          evidence={entry.evidence.filter((evidence) => evidence.fieldPath !== 'tags.debut')}
          sources={draft.sources}
          onChange={(evidence) =>
            onChange({
              ...entry,
              evidence: [
                ...evidence,
                ...entry.evidence.filter((evidence) => evidence.fieldPath === 'tags.debut')
              ]
            })
          }
        />
      </Disclosure>
    </Stack>
  );
}

function SongDetails({
  catalog,
  draft,
  entry,
  onChange,
  onTitleChange,
  creatorFields,
  onCreatorFieldsChange,
  onAddSong,
  onAddArtist,
  onCostumesChange
}: EntryDetailsProps) {
  const [includeFormerMembers, setIncludeFormerMembers] = useState(false);
  const selectedMemberIds = new Set(entry.memberIds);
  const memberOptions: EntityOption[] = catalog.members
    .filter(
      (member) =>
        includeFormerMembers ||
        eligibleAt(member, draft.event.date) ||
        selectedMemberIds.has(member.id)
    )
    .map((member) => ({
      id: member.id,
      label: member.name,
      detail: [
        member.nameKana,
        member.nickname,
        member.joinedOn ? `加入 ${member.joinedOn}` : '',
        member.leftOn ? `卒業 ${member.leftOn}` : ''
      ]
        .filter(Boolean)
        .join(' · ')
    }));
  const songOptions: EntityOption[] = draft.songs.map((song) => ({
    id: song.id,
    label: song.title,
    detail: [song.reading, song.originalArtist].filter(Boolean).join(' · ')
  }));
  const artistOptions: EntityOption[] = draft.artists.map((artist) => ({
    id: artist.id,
    label: artist.name,
    detail: `${ARTIST_KIND_OPTIONS.find((option) => option.value === artist.kind)?.label ?? artist.kind}${artist.memberIds.length > 0 ? ` · ${artist.memberIds.length}人` : ''}`
  }));
  const debutEvidence = entry.evidence.find((evidence) => evidence.fieldPath === 'tags.debut');

  function updateDebutEvidence(changes: Partial<PerformanceEvidence>) {
    onChange({
      ...entry,
      evidence: [
        ...entry.evidence.filter((evidence) => evidence.fieldPath !== 'tags.debut'),
        {
          sourceId: debutEvidence?.sourceId ?? '',
          quote: debutEvidence?.quote ?? '',
          ...changes,
          fieldPath: 'tags.debut'
        }
      ]
    });
  }

  return (
    <>
      <Disclosure title="歌唱者" open>
        <Stack gap="3">
          <EntityPicker
            label="歌唱メンバー"
            options={memberOptions}
            values={entry.memberIds}
            onChange={(memberIds) =>
              onChange({
                ...entry,
                memberIds,
                memberScopes: Object.fromEntries(
                  Object.entries(entry.memberScopes ?? {}).filter(([memberId]) =>
                    memberIds.includes(memberId)
                  )
                )
              })
            }
            multiple
            placeholder="メンバー名で検索"
          />
          <Switch
            checked={includeFormerMembers}
            onCheckedChange={(details) => setIncludeFormerMembers(details.checked)}
            size="sm"
          >
            <Text fontSize="sm">公演日に在籍していないメンバーも表示</Text>
          </Switch>
          {entry.memberIds.map((memberId) => {
            const member = catalog.members.find((candidate) => candidate.id === memberId);
            if (!member) return null;
            return (
              <TextField
                key={memberId}
                label={`歌唱範囲 · ${member.name}`}
                value={entry.memberScopes?.[memberId] ?? ''}
                onChange={(scope) => {
                  const { [memberId]: _, ...others } = entry.memberScopes ?? {};
                  onChange({
                    ...entry,
                    memberScopes: scope.trim() ? { ...others, [memberId]: scope } : others
                  });
                }}
                placeholder="例: 2番から最後まで"
              />
            );
          })}
          <Grid gap="3" columns={{ base: 1, md: 2 }}>
            <EntityPicker
              label="グループ・ユニット・ソロ・ゲスト"
              options={artistOptions}
              values={entry.artistIds}
              onChange={(artistIds) => onChange({ ...entry, artistIds })}
              multiple
              placeholder="グループ・ユニット・名前で検索"
            />
            <CreateArtistForEntry
              members={catalog.members}
              value={creatorFields.artist}
              onChange={(value) => onCreatorFieldsChange(entry.id, { kind: 'artist', value })}
              onCreate={(artist) => {
                onAddArtist(artist);
                onChange({ ...entry, artistIds: [...entry.artistIds, artist.id] });
              }}
            />
          </Grid>
          <Text color="fg.muted" fontSize="xs">
            ユニットを選んでもメンバーは自動追加されません。
          </Text>
        </Stack>
      </Disclosure>
      <Disclosure title="カタログの楽曲">
        <Stack gap="3">
          <EntityPicker
            label="カタログの楽曲"
            options={songOptions}
            values={entry.songId ? [entry.songId] : []}
            onChange={(values) => {
              const song = draft.songs.find((candidate) => candidate.id === values[0]);
              onTitleChange(entry.rawTitle || song?.title || '');
              onChange({
                ...entry,
                songId: values[0] ?? null,
                coverStatus:
                  values[0] === entry.songId ? entry.coverStatus : catalogCoverStatus(song),
                tags: canTagDebut(song) ? entry.tags : [],
                evidence: canTagDebut(song)
                  ? entry.evidence
                  : entry.evidence.filter((evidence) => evidence.fieldPath !== 'tags.debut'),
                rawTitle: entry.rawTitle || song?.title || ''
              });
            }}
            placeholder="曲名・読み・原曲アーティストを検索"
            emptyLabel="一致する曲がありません"
          />
          <CreateSongForEntry
            value={creatorFields.song}
            onChange={(value) => onCreatorFieldsChange(entry.id, { kind: 'song', value })}
            onCreate={(song) => {
              onAddSong(song);
              onTitleChange(entry.rawTitle || song.title);
              onChange({
                ...entry,
                songId: song.id,
                coverStatus: catalogCoverStatus(song),
                tags: canTagDebut(song) ? entry.tags : [],
                evidence: canTagDebut(song)
                  ? entry.evidence
                  : entry.evidence.filter((evidence) => evidence.fieldPath !== 'tags.debut'),
                rawTitle: entry.rawTitle || song.title
              });
            }}
          />
        </Stack>
      </Disclosure>
      <Disclosure title="バージョン・初披露">
        <Stack gap="3">
          <Grid gap="3" columns={{ base: 1, sm: 2 }}>
            <TextField
              label="編曲・特別な形式"
              value={entry.arrangement}
              onChange={(arrangement) => onChange({ ...entry, arrangement })}
              placeholder="アコースティック等、明示がある場合のみ"
            />
            <SelectField
              label="本編・アンコール"
              value={entry.section}
              onChange={(section) => onChange({ ...entry, section })}
              options={[
                { value: 'main', label: '本編' },
                { value: 'encore', label: 'アンコール' },
                { value: 'double_encore', label: 'ダブルアンコール' }
              ]}
            />
            <TextField
              label="メドレーグループ"
              value={entry.medleyGroup}
              onChange={(medleyGroup) => onChange({ ...entry, medleyGroup })}
              placeholder="順序が確認できる場合のみ"
            />
            <TextField
              label="曲の長さ（秒）"
              type="number"
              min="0"
              step="1"
              value={entry.durationSeconds == null ? '' : String(entry.durationSeconds)}
              onChange={(value) =>
                onChange({
                  ...entry,
                  durationSeconds: value === '' ? undefined : Math.max(0, Number(value))
                })
              }
              placeholder="未確認"
            />
          </Grid>
          {canTagDebut(draft.songs.find((song) => song.id === entry.songId)) ? (
            <Stack gap="2">
              <Switch
                checked={entry.tags?.includes('debut') ?? false}
                onCheckedChange={({ checked }) =>
                  onChange({
                    ...entry,
                    tags: checked ? ['debut'] : [],
                    evidence: checked
                      ? entry.evidence
                      : entry.evidence.filter((evidence) => evidence.fieldPath !== 'tags.debut')
                  })
                }
                size="sm"
              >
                <Text fontSize="sm">初披露</Text>
              </Switch>
              {entry.tags?.includes('debut') ? (
                <>
                  <EntityPicker
                    label="初披露の出典"
                    values={debutEvidence?.sourceId ? [debutEvidence.sourceId] : []}
                    onChange={(values) => updateDebutEvidence({ sourceId: values[0] ?? '' })}
                    options={draft.sources
                      .filter(
                        (source) =>
                          (source.kind === 'tweet' || source.kind === 'official') &&
                          (source.id === debutEvidence?.sourceId ||
                            /初披露|初お披露目|新曲[\s\S]*お披露目/.test(source.excerpt ?? ''))
                      )
                      .map((source) => ({
                        id: source.id,
                        label: [source.title || source.url, source.postedAt?.slice(0, 10)]
                          .filter(Boolean)
                          .join(' · '),
                        detail: source.excerpt || source.url
                      }))}
                    placeholder="初披露の投稿・引用で検索"
                  />
                  <TextAreaField
                    label="初披露を確認できる引用"
                    value={debutEvidence?.quote ?? ''}
                    onChange={(quote) => updateDebutEvidence({ quote })}
                    placeholder="初披露・新曲のお披露目を明示した原文"
                  />
                </>
              ) : null}
            </Stack>
          ) : null}
        </Stack>
      </Disclosure>
      <Disclosure title="この曲の衣装">
        <SongCostumes
          catalog={catalog}
          draft={draft}
          entry={entry}
          onChange={onChange}
          onCostumesChange={onCostumesChange}
        />
      </Disclosure>
    </>
  );
}

function SongCostumes({
  catalog,
  draft,
  entry,
  onChange,
  onCostumesChange
}: Pick<EntryDetailsProps, 'catalog' | 'draft' | 'entry' | 'onChange' | 'onCostumesChange'>) {
  const [costumeMode, setCostumeMode] = useState<'inherit' | 'override' | 'none'>(() =>
    entry.costumes === undefined ? 'inherit' : entry.costumes.length > 0 ? 'override' : 'none'
  );
  return (
    <Stack gap="3">
      <SelectField
        label="適用する衣装"
        value={costumeMode}
        onChange={(mode) => {
          setCostumeMode(mode);
          if (mode === 'inherit') {
            onChange({
              ...entry,
              costumes: undefined,
              costumeReview: undefined
            });
          } else if (mode === 'none') {
            onChange({ ...entry, costumes: [], costumeReview: undefined });
          } else {
            const assignments = structuredClone(
              entry.costumes?.length ? entry.costumes : (draft.performance.costumes ?? [])
            );
            onChange({
              ...entry,
              costumes: assignments,
              costumeReview: assignments.length
                ? manuallyReviewedCostume(
                    entry.costumeReview,
                    costumeConfirmationBasis(assignments, draft, catalog, `${entry.position}番の曲`)
                  )
                : undefined
            });
          }
        }}
        options={[
          { value: 'inherit', label: '公演全体の設定を使う' },
          { value: 'override', label: 'この曲の衣装を設定' },
          { value: 'none', label: '未設定にする（公演設定を使わない）' }
        ]}
      />
      {costumeMode === 'inherit' ? (
        <Text color="fg.muted" fontSize="xs">
          公演全体に設定された衣装を使います。
        </Text>
      ) : costumeMode === 'none' ? (
        <Text color="fg.muted" fontSize="xs">
          この曲には公演全体の衣装を表示しません。
        </Text>
      ) : (
        <>
          <CostumeEditor
            assignments={entry.costumes ?? []}
            costumes={draft.costumes}
            members={catalog.members}
            onAssignmentsChange={(costumes, nextCostumes) => {
              setCostumeMode(costumes.length > 0 ? 'override' : 'none');
              onChange({
                ...entry,
                costumes,
                costumeReview: manuallyReviewedCostume(
                  entry.costumeReview,
                  costumeConfirmationBasis(
                    costumes,
                    { ...draft, costumes: nextCostumes },
                    catalog,
                    `${entry.position}番の曲`
                  )
                )
              });
            }}
            onCostumesChange={onCostumesChange}
          />
          <EvidenceEditor
            label="曲ごとの衣装の根拠"
            evidence={entry.evidence.filter((evidence) => evidence.fieldPath === 'costumes')}
            sources={draft.sources}
            onChange={(evidence) =>
              onChange({
                ...entry,
                evidence: withCostumeEvidence(entry.evidence, evidence)
              })
            }
          />
          <CostumeManualReview
            review={entry.costumeReview}
            confirmationBasis={costumeConfirmationBasis(
              entry.costumes ?? [],
              draft,
              catalog,
              `${entry.position}番の曲`
            )}
            onChange={(costumeReview) => onChange({ ...entry, costumeReview })}
          />
        </>
      )}
    </Stack>
  );
}
