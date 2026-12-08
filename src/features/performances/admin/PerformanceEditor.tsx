import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';
import {
  FaArrowDown,
  FaArrowUp,
  FaFloppyDisk,
  FaPlus,
  FaRotateLeft,
  FaTrashCan
} from 'react-icons/fa6';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Input } from '~/components/ui/input';
import { Link } from '~/components/ui/link';
import { Switch } from '~/components/ui/switch';
import { Text } from '~/components/ui/text';
import { PerformanceState, PerformanceTag } from '~/features/performances/components';
import {
  ENTRY_KIND_LABELS,
  EVENT_FORMAT_LABELS,
  LENGTH_LABELS,
  ORGANIZER_ROLE_LABELS,
  formatDate,
  formatDateTime,
  getPerformanceVenue,
  sourceUrlIsHttp
} from '~/features/performances/format';
import { usePerformanceRevisions } from '~/features/performances/usePerformanceCatalog';
import { canTagDebut } from '~/features/performances/entryTags';
import type {
  CoverStatus,
  EntryKind,
  EventFormat,
  LengthVariant,
  MemberParticipation,
  OrganizerRole,
  PerformanceArtist,
  PerformanceCatalog,
  PerformanceCostume,
  PerformanceCostumeAssignment,
  PerformanceCostumeReview,
  PerformanceDraftPayload,
  PerformanceEvent,
  PerformanceEvidence,
  PerformanceRecord,
  PerformanceSong,
  PerformanceSource,
  ParticipationStatus,
  SetlistEntry
} from '~/types/performance';
import { EntityPicker, type EntityOption } from './EntityPicker';
import { CostumeEditor } from './CostumeEditor';
import { PerformancePanel } from './PerformancePanel';
import { SOURCE_KIND_LABELS, collectChanges, displayValue } from './draftChangeLabels';

interface EditorDraft {
  event: PerformanceEvent;
  performance: PerformanceRecord;
  songs: PerformanceSong[];
  artists: PerformanceArtist[];
  sources: PerformanceSource[];
  costumes: PerformanceCostume[];
}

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

const LENGTH_OPTIONS: { value: LengthVariant; label: string }[] = [
  { value: 'full', label: LENGTH_LABELS.full },
  { value: 'half', label: LENGTH_LABELS.half },
  { value: 'one_chorus', label: LENGTH_LABELS.one_chorus },
  { value: 'short', label: LENGTH_LABELS.short },
  { value: 'other', label: LENGTH_LABELS.other },
  { value: 'unspecified', label: LENGTH_LABELS.unspecified }
];

const FORMAT_OPTIONS: { value: EventFormat; label: string }[] = Object.entries(EVENT_FORMAT_LABELS)
  .filter(([value]) => value !== 'festival')
  .map(([value, label]) => ({
    value: value as EventFormat,
    label
  }));

const ROLE_OPTIONS: { value: OrganizerRole; label: string }[] = Object.entries(
  ORGANIZER_ROLE_LABELS
).map(([value, label]) => ({
  value: value as OrganizerRole,
  label
}));

const KIND_OPTIONS: { value: EntryKind; label: string }[] = Object.entries(ENTRY_KIND_LABELS).map(
  ([value, label]) => ({
    value: value as EntryKind,
    label
  })
);

const ARTIST_KIND_OPTIONS: { value: PerformanceArtist['kind'] | ''; label: string }[] = [
  { value: '', label: '種類を選択' },
  { value: 'group', label: 'グループ' },
  { value: 'unit', label: 'ユニット' },
  { value: 'solo', label: 'ソロ' },
  { value: 'guest', label: 'ゲスト' }
];

const PARTICIPATION_OPTIONS: { value: ParticipationStatus; label: string }[] = [
  { value: 'present', label: '確認済み出演' },
  { value: 'absent', label: '確認済み不参加' },
  { value: 'partial', label: '一部出演' },
  { value: 'unknown', label: '不明' }
];

function eligibleAt(member: PerformanceCatalog['members'][number], date: string) {
  if (member.joinedOn && date && member.joinedOn > date) return false;
  if (member.leftOn && date && member.leftOn < date) return false;
  return true;
}

function makeDraft(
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

function withCostumeEvidence(
  evidence: PerformanceEvidence[] | undefined,
  costumes: PerformanceEvidence[]
) {
  return [
    ...(evidence ?? []).filter((item) => item.fieldPath !== 'costumes'),
    ...costumes.map((item) => ({ ...item, fieldPath: 'costumes' }))
  ];
}

function hasValidCostumeEvidence(evidence: PerformanceEvidence[], sources: PerformanceSource[]) {
  return evidence.some(
    (item) =>
      item.fieldPath === 'costumes' &&
      (Boolean(item.quote?.trim()) || item.mediaIndex != null) &&
      sources.some((source) => source.id === item.sourceId)
  );
}

function hasValidCostumeReview(review?: PerformanceCostumeReview) {
  return review?.reviewed === true && review.basis.trim().length > 0;
}

function hasCostumeSupport(
  evidence: PerformanceEvidence[],
  sources: PerformanceSource[],
  review?: PerformanceCostumeReview
) {
  return hasValidCostumeEvidence(evidence, sources) || hasValidCostumeReview(review);
}

function referencedSourceIds(draft: EditorDraft) {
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

function Field({
  label,
  id,
  children,
  help
}: {
  label: string;
  id: string;
  children: ReactNode;
  help?: string;
}) {
  return (
    <Stack gap="1.5" minW="0">
      <styled.label htmlFor={id} fontSize="sm" fontWeight="semibold">
        {label}
        {children}
        {help ? (
          <Text color="fg.muted" fontSize="xs">
            {help}
          </Text>
        ) : null}
      </styled.label>
    </Stack>
  );
}

function TextField({
  label,
  value,
  onChange,
  onFocus,
  onBlur,
  placeholder,
  type = 'text',
  list,
  primaryEditorFocus,
  autoFocus,
  help,
  step,
  min
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onFocus?: (value: string) => void;
  onBlur?: (value: string) => void;
  placeholder?: string;
  type?: string;
  list?: string;
  primaryEditorFocus?: boolean;
  autoFocus?: boolean;
  help?: string;
  step?: string;
  min?: string;
}) {
  const id = `field-${useId()}`;
  return (
    <Field label={label} id={id} help={help}>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        onFocus={(event) => onFocus?.(event.currentTarget.value)}
        onBlur={(event) => onBlur?.(event.currentTarget.value)}
        placeholder={placeholder}
        list={list}
        data-primary-editor-focus={primaryEditorFocus ? 'true' : undefined}
        step={step}
        min={min}
        autoComplete="off"
        autoFocus={autoFocus}
        scrollMarginTop="40"
      />
    </Field>
  );
}

function TextAreaField({
  label,
  value,
  onChange,
  placeholder,
  rows = 3,
  help
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  help?: string;
}) {
  const id = `field-${useId()}`;
  return (
    <Field label={label} id={id} help={help}>
      <styled.textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        placeholder={placeholder}
        rows={rows}
        borderColor="board.border"
        borderRadius="l2"
        borderWidth="1px"
        w="full"
        minW="0"
        py="2.5"
        px="3"
        color="fg.default"
        fontSize="sm"
        bgColor="bg.default"
        resize="vertical"
        _focusVisible={{ outline: '2px solid var(--colors-accent-default)', outlineOffset: '2px' }}
      />
    </Field>
  );
}

function SelectField<T extends string>({
  label,
  value,
  onChange,
  options,
  help
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  help?: string;
}) {
  const id = `field-${useId()}`;
  return (
    <Field label={label} id={id} help={help}>
      <styled.select
        id={id}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value as T)}
        borderColor="board.border"
        borderRadius="l2"
        borderWidth="1px"
        w="full"
        minW="0"
        h="10"
        px="3"
        color="fg.default"
        fontSize="sm"
        bgColor="bg.default"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </styled.select>
    </Field>
  );
}

const SectionCard = PerformancePanel;

function StringListField({
  label,
  values,
  onChange,
  placeholder
}: {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  placeholder: string;
}) {
  const [value, setValue] = useState('');
  function addValue() {
    const next = value.trim();
    if (!next || values.includes(next)) return;
    onChange([...values, next]);
    setValue('');
  }
  return (
    <Stack gap="2">
      <Text fontSize="sm" fontWeight="semibold">
        {label}
      </Text>
      <HStack gap="2">
        <Input
          value={value}
          onChange={(event) => setValue(event.currentTarget.value)}
          placeholder={placeholder}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              addValue();
            }
          }}
        />
        <Button type="button" variant="outline" size="sm" onClick={addValue}>
          <FaPlus />
          追加
        </Button>
      </HStack>
      {values.length > 0 ? (
        <HStack gap="1.5" flexWrap="wrap">
          {values.map((item) => (
            <HStack
              key={item}
              gap="1"
              borderColor="board.border"
              borderRadius="full"
              borderWidth="1px"
              py="1"
              px="2.5"
            >
              <Text fontSize="xs">{item}</Text>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                aria-label={`${item}を削除`}
                onClick={() => onChange(values.filter((value) => value !== item))}
                minW="6"
                h="6"
                p="0"
              >
                ×
              </Button>
            </HStack>
          ))}
        </HStack>
      ) : null}
    </Stack>
  );
}

function EvidenceEditor({
  label,
  evidence,
  sources,
  onChange
}: {
  label: string;
  evidence: PerformanceEvidence[];
  sources: PerformanceSource[];
  onChange: (evidence: PerformanceEvidence[]) => void;
}) {
  const options = sources.map((source) => ({
    id: source.id,
    label: source.title || source.url,
    detail: source.url
  }));
  function selectSources(ids: string[]) {
    const current = new Map(evidence.map((item) => [item.sourceId, item]));
    onChange(ids.map((id) => current.get(id) ?? { sourceId: id, fieldPath: '', quote: '' }));
  }
  function updateEvidence(sourceId: string, changes: Partial<PerformanceEvidence>) {
    onChange(evidence.map((item) => (item.sourceId === sourceId ? { ...item, ...changes } : item)));
  }
  return (
    <Stack gap="3">
      <EntityPicker
        label={label}
        options={options}
        values={evidence.map((item) => item.sourceId)}
        onChange={selectSources}
        multiple
        placeholder="出典名・URLで検索"
        emptyLabel="一致する出典がありません"
      />
      {evidence.map((item) => {
        const source = sources.find((candidate) => candidate.id === item.sourceId);
        if (!source) return null;
        const selectedMedia = item.mediaIndex == null ? '' : String(item.mediaIndex);
        return (
          <Stack
            key={item.sourceId}
            gap="2"
            borderColor="board.border"
            borderRadius="lg"
            borderWidth="1px"
            p="3"
          >
            <HStack gap="2" justifyContent="space-between" alignItems="start" flexWrap="wrap">
              <Text flex="1" minW="0" fontSize="sm" fontWeight="semibold" overflowWrap="anywhere">
                {source.title || source.url}
              </Text>
              {sourceUrlIsHttp(source.url) ? (
                <Link
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  flexShrink="0"
                  fontSize="xs"
                  whiteSpace="nowrap"
                >
                  出典を開く
                </Link>
              ) : null}
            </HStack>
            <Grid gap="2" columns={{ base: 1, sm: 2 }}>
              <TextField
                label="対象項目の内部キー（任意）"
                help="保存データの項目名を「.」で区切った形式です。番号は0始まりです。"
                value={item.fieldPath ?? ''}
                onChange={(value) => updateEvidence(item.sourceId, { fieldPath: value })}
                placeholder="entries.0.lengthVariant"
              />
              <SelectField
                label="該当する画像"
                value={selectedMedia}
                onChange={(value) =>
                  updateEvidence(item.sourceId, {
                    mediaIndex: value === '' ? undefined : Number(value)
                  })
                }
                options={[
                  { value: '', label: '本文・ページ（画像以外）' },
                  ...source.mediaUrls.map((_, index) => ({
                    value: String(index),
                    label: `画像 ${index + 1}`
                  }))
                ]}
              />
            </Grid>
            <TextAreaField
              label="該当する原文・画像内の文字"
              value={item.quote ?? ''}
              onChange={(value) => updateEvidence(item.sourceId, { quote: value })}
              rows={2}
              placeholder="根拠となる箇所を記録"
            />
          </Stack>
        );
      })}
    </Stack>
  );
}

function costumeConfirmationBasis(
  assignments: PerformanceCostumeAssignment[],
  draft: EditorDraft,
  catalog: PerformanceCatalog,
  scope: string
) {
  const selected = assignments.map((assignment) => {
    const costume = draft.costumes.find((item) => item.id === assignment.costumeId);
    const members = assignment.memberIds.length
      ? assignment.memberIds
          .map(
            (id) => catalog.members.find((member) => member.id === id)?.name ?? '対象メンバー不明'
          )
          .join('・')
      : '共通';
    return `${costume?.name ?? '衣装名不明'}（${members}）`;
  });
  return `管理画面で衣装設定を手動確認（${scope}）: ${selected.join('、') || '衣装未設定'}`;
}

function costumeReviewNotes(review?: PerformanceCostumeReview) {
  return (review?.basis ?? '')
    .split('\n')
    .filter((line) => !line.startsWith('管理画面で衣装設定を手動確認（'))
    .join('\n')
    .trim();
}

function manuallyReviewedCostume(
  review: PerformanceCostumeReview | undefined,
  confirmationBasis: string
): PerformanceCostumeReview {
  return {
    reviewed: true,
    basis: [costumeReviewNotes(review), confirmationBasis].filter(Boolean).join('\n')
  };
}

function CostumeManualReview({
  review,
  confirmationBasis,
  onChange
}: {
  review?: PerformanceCostumeReview;
  confirmationBasis: string;
  onChange: (review: PerformanceCostumeReview | undefined) => void;
}) {
  return (
    <TextAreaField
      label="衣装メモ（任意）"
      value={costumeReviewNotes(review)}
      onChange={(basis) =>
        onChange({
          reviewed: true,
          basis: [basis.trim(), confirmationBasis].filter(Boolean).join('\n')
        })
      }
      rows={2}
      placeholder="補足があれば入力"
    />
  );
}

function SourceReference({ source }: { source: PerformanceSource }) {
  if (!sourceUrlIsHttp(source.url)) return null;
  return (
    <Link
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${source.title || '出典'}を開く`}
      display="inline-flex"
      alignItems="center"
      alignSelf="start"
      maxW="full"
      minH="11"
      textDecoration="underline"
      fontSize="sm"
      fontWeight="semibold"
      overflowWrap="anywhere"
    >
      {source.title || source.url}
    </Link>
  );
}

function SourceLibrary({
  sources,
  catalog,
  relevantSourceIds,
  onAttachSource,
  onChange
}: {
  sources: PerformanceSource[];
  catalog: PerformanceCatalog;
  relevantSourceIds: string[];
  onAttachSource: (sourceId: string) => void;
  onChange: (sources: PerformanceSource[]) => void;
}) {
  const [kind, setKind] = useState<PerformanceSource['kind']>('tweet');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [mediaText, setMediaText] = useState('');
  const [authorMemberId, setAuthorMemberId] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [selectedSourceIds, setSelectedSourceIds] = useState(relevantSourceIds);
  const [expandedSourceIds, setExpandedSourceIds] = useState<string[]>([]);
  const sourceOptions: EntityOption[] = sources.map((source) => ({
    id: source.id,
    label: source.title || source.url,
    detail: `${SOURCE_KIND_LABELS[source.kind]} · ${source.url}`
  }));
  const selectedSources = sources.filter((source) => selectedSourceIds.includes(source.id));
  const memberOptions = catalog.members.map((member) => ({
    id: member.id,
    label: member.name,
    detail: member.nameKana
  }));

  useEffect(() => {
    setSelectedSourceIds((current) => [...new Set([...current, ...relevantSourceIds])]);
  }, [relevantSourceIds]);

  function updateSource(id: string, changes: Partial<PerformanceSource>) {
    onChange(sources.map((source) => (source.id === id ? { ...source, ...changes } : source)));
  }

  function toggleSource(id: string) {
    setExpandedSourceIds((current) =>
      current.includes(id) ? current.filter((sourceId) => sourceId !== id) : [...current, id]
    );
  }

  function addSource() {
    const mediaUrls = mediaText
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean);
    if (!title.trim() || !sourceUrlIsHttp(url.trim())) {
      setError('タイトルと http(s) の出典URLを入力してください。');
      return;
    }
    if (mediaUrls.some((mediaUrl) => !sourceUrlIsHttp(mediaUrl))) {
      setError('画像URLは http(s) のURLにしてください。');
      return;
    }
    const source = {
      id: window.crypto.randomUUID(),
      kind,
      title: title.trim(),
      url: url.trim(),
      authorMemberId: authorMemberId[0],
      excerpt: excerpt.trim() || undefined,
      mediaUrls
    };
    onChange([...sources, source]);
    onAttachSource(source.id);
    setSelectedSourceIds((current) => [...current, source.id]);
    setExpandedSourceIds((current) => [...current, source.id]);
    setTitle('');
    setUrl('');
    setExcerpt('');
    setMediaText('');
    setAuthorMemberId([]);
    setError('');
  }

  return (
    <Stack gap="4">
      <EntityPicker
        label="検索して表示・編集する出典"
        options={sourceOptions}
        values={selectedSourceIds}
        onChange={setSelectedSourceIds}
        multiple
        placeholder="タイトル・URL・種類で検索"
        emptyLabel="保存済み出典が見つかりません"
      />
      {selectedSources.length === 0 ? (
        <PerformanceState
          title="表示中の出典はありません"
          description="検索して保存済み出典を選ぶか、新しい出典を追加してください。"
        />
      ) : null}
      <Text fontSize="sm" fontWeight="semibold">
        出典リンクを追加
      </Text>
      <Grid gap="3" columns={{ base: 1, sm: 2 }}>
        <SelectField
          label="出典の種類"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'tweet', label: 'メンバー本人の投稿' },
            { value: 'official', label: '公式情報' },
            { value: 'eventernote', label: 'Eventernote' }
          ]}
        />
        <TextField
          label="出典タイトル"
          value={title}
          onChange={setTitle}
          placeholder="投稿・ページの見出し"
        />
        <TextField
          label="出典URL"
          value={url}
          onChange={setUrl}
          type="url"
          placeholder="https://..."
        />
        <EntityPicker
          label="投稿者（該当する場合）"
          options={memberOptions}
          values={authorMemberId}
          onChange={setAuthorMemberId}
        />
      </Grid>
      <TextAreaField
        label="引用・概要"
        value={excerpt}
        onChange={setExcerpt}
        rows={2}
        placeholder="根拠の概要。原文の記録は各フィールドの根拠に追加できます。"
      />
      <TextAreaField
        label="添付・根拠画像URL"
        value={mediaText}
        onChange={setMediaText}
        rows={2}
        placeholder="https://... (1行に1URL)"
      />
      {error ? (
        <Text role="alert" color="red.11" fontSize="sm">
          {error}
        </Text>
      ) : null}
      <Button type="button" variant="outline" onClick={addSource}>
        <FaPlus />
        出典を追加
      </Button>
      {selectedSources.map((source, index) => {
        const expanded = expandedSourceIds.includes(source.id);
        const relevant = relevantSourceIds.includes(source.id);
        return (
          <Box
            key={source.id}
            borderColor="board.border"
            borderTopWidth={index === 0 ? '0' : '1px'}
            minW="0"
            py="3"
          >
            <Stack gap="3">
              <HStack gap="2" justifyContent="space-between" alignItems="start" flexWrap="wrap">
                <Stack flex="1" gap="0.5" minW="0">
                  <SourceReference source={source} />
                  <Text color="fg.muted" fontSize="xs" overflowWrap="anywhere">
                    {SOURCE_KIND_LABELS[source.kind]}
                    {sourceUrlIsHttp(source.url) ? ` · ${new URL(source.url).hostname}` : ''}
                  </Text>
                </Stack>
                <HStack gap="1" flexShrink="0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-expanded={expanded}
                    aria-controls={`source-${source.id}`}
                    onClick={() => {
                      if (!relevant) onAttachSource(source.id);
                      toggleSource(source.id);
                    }}
                    minH="11"
                  >
                    {expanded ? '編集を閉じる' : relevant ? '編集' : 'この公演に追加して編集'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label={`${source.title || source.url}を削除`}
                    onClick={() => {
                      onChange(sources.filter((candidate) => candidate.id !== source.id));
                      setSelectedSourceIds((current) =>
                        current.filter((sourceId) => sourceId !== source.id)
                      );
                      setExpandedSourceIds((current) =>
                        current.filter((sourceId) => sourceId !== source.id)
                      );
                    }}
                    minW="11"
                    minH="11"
                  >
                    <FaTrashCan />
                  </Button>
                </HStack>
              </HStack>
              <Box id={`source-${source.id}`}>
                {expanded ? (
                  <Stack gap="3" borderColor="board.border" borderTopWidth="1px" pt="3">
                    <Grid gap="2" columns={{ base: 1, sm: 2 }}>
                      <TextField
                        label="タイトル"
                        value={source.title}
                        onChange={(value) => updateSource(source.id, { title: value })}
                      />
                      <TextField
                        label="URL"
                        value={source.url}
                        onChange={(value) => updateSource(source.id, { url: value })}
                        type="url"
                      />
                    </Grid>
                    <TextAreaField
                      label="引用・概要"
                      value={source.excerpt ?? ''}
                      onChange={(value) => updateSource(source.id, { excerpt: value || undefined })}
                      rows={2}
                    />
                    <TextAreaField
                      label="画像URL（1行に1つ）"
                      value={source.mediaUrls.join('\n')}
                      onChange={(value) =>
                        updateSource(source.id, {
                          mediaUrls: value
                            .split('\n')
                            .map((item) => item.trim())
                            .filter(Boolean)
                        })
                      }
                      rows={2}
                    />
                    {!sourceUrlIsHttp(source.url) ? (
                      <Text color="red.11" fontSize="xs">
                        有効な http(s) URL を入力してください。
                      </Text>
                    ) : null}
                    {source.mediaUrls.map((mediaUrl, index) =>
                      sourceUrlIsHttp(mediaUrl) ? (
                        <styled.a
                          key={`${source.id}-${index}`}
                          href={mediaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          display="block"
                        >
                          <styled.img
                            src={mediaUrl}
                            alt={`${source.title}の根拠画像 ${index + 1}`}
                            loading="lazy"
                            objectFit="contain"
                            borderColor="board.border"
                            borderRadius="lg"
                            borderWidth="1px"
                            maxW="full"
                            maxH="60vh"
                          />
                        </styled.a>
                      ) : (
                        <Text key={`${source.id}-${index}`} color="red.11" fontSize="xs">
                          画像 {index + 1}: 有効な http(s) URL を入力してください。
                        </Text>
                      )
                    )}
                  </Stack>
                ) : null}
              </Box>
            </Stack>
          </Box>
        );
      })}
    </Stack>
  );
}

interface NewSongFields {
  title: string;
  reading: string;
  originalArtist: string;
}

interface NewArtistFields {
  name: string;
  kind: PerformanceArtist['kind'] | '';
  memberIds: string[];
}

interface EntryCreatorFields {
  song: NewSongFields;
  artist: NewArtistFields;
}

type EntryCreatorUpdate =
  | { kind: 'song'; value: NewSongFields }
  | { kind: 'artist'; value: NewArtistFields };

const EMPTY_ENTRY_CREATOR_FIELDS: EntryCreatorFields = {
  song: { title: '', reading: '', originalArtist: '' },
  artist: { name: '', kind: '', memberIds: [] }
};

function hasPendingCreatorFields(fields: EntryCreatorFields) {
  return (
    Boolean(fields.song.title || fields.song.reading || fields.song.originalArtist) ||
    Boolean(fields.artist.name || fields.artist.kind || fields.artist.memberIds.length)
  );
}

function CreateSongForEntry({
  value,
  onChange,
  onCreate
}: {
  value: NewSongFields;
  onChange: (value: NewSongFields) => void;
  onCreate: (song: PerformanceSong) => void;
}) {
  const [error, setError] = useState('');
  return (
    <styled.details borderColor="board.border" borderTopWidth="1px" pt="3">
      <styled.summary
        cursor="pointer"
        display="list-item"
        minH="10"
        color="accent.text"
        fontSize="sm"
        fontWeight="semibold"
        listStylePosition="inside"
      >
        新しい楽曲をカタログに追加
      </styled.summary>
      <Stack gap="3" pt="2">
        <TextField
          label="曲名"
          value={value.title}
          onChange={(title) => onChange({ ...value, title })}
        />
        <TextField
          label="読み"
          value={value.reading}
          onChange={(reading) => onChange({ ...value, reading })}
        />
        <TextField
          label="原曲アーティスト（カバーの場合）"
          value={value.originalArtist}
          onChange={(originalArtist) => onChange({ ...value, originalArtist })}
        />
        {error ? (
          <Text role="alert" color="red.11" fontSize="sm">
            {error}
          </Text>
        ) : null}
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            if (!value.title.trim()) {
              setError('曲名を入力してください。');
              return;
            }
            onCreate({
              id: window.crypto.randomUUID(),
              title: value.title.trim(),
              reading: value.reading.trim(),
              aliases: [],
              originalArtist: value.originalArtist.trim() || undefined,
              repertoire: value.originalArtist.trim() ? 'external' : 'unknown'
            });
            onChange({ title: '', reading: '', originalArtist: '' });
            setError('');
          }}
        >
          <FaPlus />
          追加してこの項目に設定
        </Button>
      </Stack>
    </styled.details>
  );
}

function CreateArtistForEntry({
  members,
  value,
  onChange,
  onCreate
}: {
  members: PerformanceCatalog['members'];
  value: NewArtistFields;
  onChange: (value: NewArtistFields) => void;
  onCreate: (artist: PerformanceArtist) => void;
}) {
  const [error, setError] = useState('');
  const memberOptions = members.map((member) => ({
    id: member.id,
    label: member.name,
    detail: [member.nameKana, member.nickname].filter(Boolean).join(' · ')
  }));

  return (
    <styled.details borderColor="board.border" borderTopWidth="1px" pt="3">
      <styled.summary
        cursor="pointer"
        display="list-item"
        minH="10"
        color="accent.text"
        fontSize="sm"
        fontWeight="semibold"
        listStylePosition="inside"
      >
        新しいアーティストを追加
      </styled.summary>
      <Stack gap="3" pt="2">
        <TextField
          label="名前"
          value={value.name}
          onChange={(name) => onChange({ ...value, name })}
        />
        <SelectField
          label="種類"
          value={value.kind}
          onChange={(kind) => onChange({ ...value, kind })}
          options={ARTIST_KIND_OPTIONS}
        />
        <EntityPicker
          label="構成メンバー（登録済みの場合）"
          options={memberOptions}
          values={value.memberIds}
          onChange={(memberIds) => onChange({ ...value, memberIds })}
          multiple
          placeholder="メンバー名で検索"
        />
        {error ? (
          <Text role="alert" color="red.11" fontSize="sm">
            {error}
          </Text>
        ) : null}
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            if (!value.name.trim() || !value.kind) {
              setError('名前と種類を入力してください。');
              return;
            }
            onCreate({
              id: window.crypto.randomUUID(),
              name: value.name.trim(),
              kind: value.kind,
              memberIds: value.memberIds
            });
            onChange({ name: '', kind: '', memberIds: [] });
            setError('');
          }}
        >
          <FaPlus />
          追加してこの項目に設定
        </Button>
      </Stack>
    </styled.details>
  );
}

function EntryEditor({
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
  const eventDate = draft.event.date;
  const canonicalTitle =
    entry.kind === 'song'
      ? (draft.songs.find((song) => song.id === entry.songId)?.title ?? '')
      : '';
  const [songTitleDraft, setSongTitleDraft] = useState(() => entry.rawTitle || canonicalTitle);
  const songTitleFocus = useRef<{ title: string; changed: boolean } | null>(null);
  const rawTitle = entry.rawTitle.trim();
  const [expanded, setExpanded] = useState(false);
  const [costumeMode, setCostumeMode] = useState<'inherit' | 'override' | 'none'>(() =>
    entry.costumes === undefined ? 'inherit' : entry.costumes.length > 0 ? 'override' : 'none'
  );
  const toggleId = `entry-toggle-${useId()}`;
  const bodyId = `entry-body-${useId()}`;
  const songTitleListId = `song-titles-${useId()}`;
  const newSongFields = creatorFields.song;
  const newArtistFields = creatorFields.artist;
  const [includeFormerMembers, setIncludeFormerMembers] = useState(false);
  const selectedMemberIds = new Set(entry.memberIds);
  const memberOptions: EntityOption[] = catalog.members
    .filter(
      (member) =>
        includeFormerMembers || eligibleAt(member, eventDate) || selectedMemberIds.has(member.id)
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
  const songTitleOptions = [
    ...new Set(draft.songs.flatMap((song) => [song.title, ...song.aliases]).filter(Boolean))
  ];

  function updateNewSongFields(value: NewSongFields) {
    onCreatorFieldsChange(entry.id, { kind: 'song', value });
  }

  function updateNewArtistFields(value: NewArtistFields) {
    onCreatorFieldsChange(entry.id, { kind: 'artist', value });
  }

  function findSongByTitle(rawTitle: string) {
    const normalizedTitle = rawTitle.trim().normalize('NFKC').toLocaleLowerCase();
    const matches = normalizedTitle
      ? draft.songs.filter((song) =>
          [song.title, ...song.aliases].some(
            (title) => title.trim().normalize('NFKC').toLocaleLowerCase() === normalizedTitle
          )
        )
      : [];
    return matches.length === 1 ? matches[0] : undefined;
  }

  function updateSongTitle(rawTitle: string) {
    const focusedTitle = songTitleFocus.current;
    songTitleFocus.current = null;
    if (focusedTitle && !focusedTitle.changed && focusedTitle.title === rawTitle) return;
    const song = findSongByTitle(rawTitle);
    const keepsDebut = song?.id === entry.songId && canTagDebut(song);
    onChange({
      ...entry,
      rawTitle,
      songId: song?.id ?? null,
      coverStatus: song?.id === entry.songId ? entry.coverStatus : 'unknown',
      tags: keepsDebut ? entry.tags : (entry.tags ?? []).filter((tag) => tag !== 'debut'),
      evidence: keepsDebut
        ? entry.evidence
        : entry.evidence.filter((evidence) => evidence.fieldPath !== 'tags.debut')
    });
  }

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
    <Box borderColor="board.border" borderBottomWidth="1px">
      <Stack gap="2" py="3">
        <HStack gap="2" alignItems="center" minW="0">
          <Text flexShrink="0" w="6" fontSize="sm" fontVariantNumeric="tabular-nums">
            {String(entry.position).padStart(2, '0')}
          </Text>
          <Input
            aria-label={`${entry.position}番の${entry.kind === 'song' ? '曲名' : '項目名'}`}
            value={songTitleDraft}
            autoFocus={!rawTitle && !canonicalTitle}
            onFocus={() => {
              songTitleFocus.current = { title: songTitleDraft, changed: false };
            }}
            onChange={(event) => {
              const rawTitle = event.currentTarget.value;
              setSongTitleDraft(rawTitle);
              if (songTitleFocus.current) songTitleFocus.current.changed = true;
              if (entry.kind === 'song' && findSongByTitle(rawTitle)) updateSongTitle(rawTitle);
              else onChange({ ...entry, rawTitle });
            }}
            onBlur={
              entry.kind === 'song'
                ? (event) => updateSongTitle(event.currentTarget.value)
                : undefined
            }
            list={entry.kind === 'song' ? songTitleListId : undefined}
            placeholder={entry.kind === 'song' ? '曲名を入力' : 'MC・SE・コーナー名'}
            flex="1"
            minW="0"
          />
        </HStack>
        {entry.kind === 'song' ? (
          <datalist id={songTitleListId}>
            {songTitleOptions.map((title) => (
              <option key={title} value={title} />
            ))}
          </datalist>
        ) : null}
        {rawTitle && canonicalTitle && rawTitle !== canonicalTitle ? (
          <Text pl="8" color="fg.muted" fontSize="xs">
            カタログ: {canonicalTitle}
          </Text>
        ) : null}
        <HStack
          gap="2"
          justifyContent="space-between"
          alignItems="center"
          minW="0"
          pl={{ base: '0', sm: '8' }}
        >
          {entry.kind === 'song' ? (
            <styled.select
              aria-label={`${entry.position}番のカバー区分`}
              value={entry.coverStatus}
              onChange={(event) =>
                onChange({ ...entry, coverStatus: event.currentTarget.value as CoverStatus })
              }
              borderColor="board.border"
              borderRadius="l2"
              borderWidth="1px"
              minW="0"
              minH="11"
              px="2"
              color="fg.default"
              fontSize="sm"
              bgColor="bg.default"
            >
              <option value="unknown">区分未確認</option>
              <option value="original">オリジナル</option>
              <option value="cover">カバー</option>
            </styled.select>
          ) : (
            <Text color="fg.muted" fontSize="sm">
              {ENTRY_KIND_LABELS[entry.kind]}
            </Text>
          )}
          <HStack gap="1" flexShrink="0">
            <Button
              id={toggleId}
              type="button"
              size="sm"
              variant="ghost"
              aria-expanded={expanded}
              aria-controls={bodyId}
              onClick={() => setExpanded((current) => !current)}
              minW="14"
              minH="11"
            >
              {expanded ? '閉じる' : '衣装・詳細'}
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              aria-label="上へ"
              disabled={index === 0}
              onClick={() => onMove(-1)}
              minW="11"
              minH="11"
            >
              <FaArrowUp />
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              aria-label="下へ"
              disabled={index === total - 1}
              onClick={() => onMove(1)}
              minW="11"
              minH="11"
            >
              <FaArrowDown />
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              aria-label="項目を削除"
              onClick={onRemove}
              minW="11"
              minH="11"
            >
              <FaTrashCan />
            </Button>
          </HStack>
        </HStack>
        {entry.kind === 'song' &&
        entry.lengthVariant !== 'full' &&
        entry.lengthVariant !== 'unspecified' ? (
          <Text pl="8" color="fg.muted" fontSize="xs">
            {LENGTH_LABELS[entry.lengthVariant]}
          </Text>
        ) : null}
      </Stack>
      {entry.kind === 'song' ? (
        <Grid gap="3" pl={{ base: '0', sm: '8' }} pb="3" columns={{ base: 1, md: 2 }}>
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
          <SelectField
            label="長さ"
            value={entry.lengthVariant}
            onChange={(lengthVariant) => onChange({ ...entry, lengthVariant })}
            options={LENGTH_OPTIONS}
          />
        </Grid>
      ) : null}
      <Box id={bodyId} aria-labelledby={toggleId} hidden={!expanded}>
        {expanded ? (
          <Box pb="3">
            <Stack gap="4">
              <styled.details borderColor="board.border" borderTopWidth="1px" pt="2">
                <styled.summary
                  cursor="pointer"
                  display="list-item"
                  minH="10"
                  color="accent.text"
                  fontSize="sm"
                  fontWeight="semibold"
                  listStylePosition="inside"
                >
                  項目種別
                </styled.summary>
                <Box pt="2">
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
                            : entry.evidence.filter(
                                (evidence) => evidence.fieldPath !== 'tags.debut'
                              )
                      })
                    }
                    options={KIND_OPTIONS}
                  />
                </Box>
              </styled.details>
              {entry.kind === 'song' ? (
                <>
                  <styled.details borderColor="board.border" borderTopWidth="1px" pt="2">
                    <styled.summary
                      cursor="pointer"
                      display="list-item"
                      minH="10"
                      color="accent.text"
                      fontSize="sm"
                      fontWeight="semibold"
                      listStylePosition="inside"
                    >
                      カタログ照合・新規登録（任意）
                    </styled.summary>
                    <Stack gap="3" pt="2">
                      <EntityPicker
                        label="カタログの楽曲"
                        options={songOptions}
                        values={entry.songId ? [entry.songId] : []}
                        onChange={(values) => {
                          const song = draft.songs.find((candidate) => candidate.id === values[0]);
                          setSongTitleDraft(entry.rawTitle || song?.title || '');
                          onChange({
                            ...entry,
                            songId: values[0] ?? null,
                            tags: canTagDebut(song) ? entry.tags : [],
                            evidence: canTagDebut(song)
                              ? entry.evidence
                              : entry.evidence.filter(
                                  (evidence) => evidence.fieldPath !== 'tags.debut'
                                ),
                            rawTitle: entry.rawTitle || song?.title || ''
                          });
                        }}
                        placeholder="曲名・読み・原曲アーティストを検索"
                        emptyLabel="一致する曲がありません。未解決のまま保存するか、新規登録してください。"
                      />
                      <CreateSongForEntry
                        value={newSongFields}
                        onChange={updateNewSongFields}
                        onCreate={(song) => {
                          onAddSong(song);
                          setSongTitleDraft(entry.rawTitle || song.title);
                          onChange({
                            ...entry,
                            songId: song.id,
                            tags: canTagDebut(song) ? entry.tags : [],
                            evidence: canTagDebut(song)
                              ? entry.evidence
                              : entry.evidence.filter(
                                  (evidence) => evidence.fieldPath !== 'tags.debut'
                                ),
                            rawTitle: entry.rawTitle || song.title
                          });
                        }}
                      />
                    </Stack>
                  </styled.details>
                  <styled.details borderColor="board.border" borderTopWidth="1px" pt="2">
                    <styled.summary
                      cursor="pointer"
                      display="list-item"
                      minH="10"
                      color="accent.text"
                      fontSize="sm"
                      fontWeight="semibold"
                      listStylePosition="inside"
                    >
                      曲の詳細・バージョン
                    </styled.summary>
                    <Stack gap="3" pt="2">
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
                                  : entry.evidence.filter(
                                      (evidence) => evidence.fieldPath !== 'tags.debut'
                                    )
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
                                onChange={(values) =>
                                  updateDebutEvidence({ sourceId: values[0] ?? '' })
                                }
                                options={draft.sources
                                  .filter(
                                    (source) =>
                                      (source.kind === 'tweet' || source.kind === 'official') &&
                                      (source.id === debutEvidence?.sourceId ||
                                        /初披露|初お披露目|新曲[\s\S]*お披露目/.test(
                                          source.excerpt ?? ''
                                        ))
                                  )
                                  .map((source) => ({
                                    id: source.id,
                                    label: [
                                      source.title || source.url,
                                      source.postedAt?.slice(0, 10)
                                    ]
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
                  </styled.details>
                  <Stack borderColor="board.border" borderTopWidth="1px" pt="2">
                    <Stack gap="3" pt="2">
                      <Switch
                        checked={includeFormerMembers}
                        onCheckedChange={(details) => setIncludeFormerMembers(details.checked)}
                        size="sm"
                      >
                        <Text fontSize="sm">公演日に在籍していないメンバーも表示</Text>
                      </Switch>
                      <Stack borderColor="board.border" borderTopWidth="1px" pt="3">
                        <Text fontSize="sm" fontWeight="semibold">
                          曲ごとの衣装設定
                        </Text>
                        <Stack gap="3" pt="2">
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
                                  entry.costumes?.length
                                    ? entry.costumes
                                    : (draft.performance.costumes ?? [])
                                );
                                onChange({
                                  ...entry,
                                  costumes: assignments,
                                  costumeReview: assignments.length
                                    ? manuallyReviewedCostume(
                                        entry.costumeReview,
                                        costumeConfirmationBasis(
                                          assignments,
                                          draft,
                                          catalog,
                                          `${entry.position}番の曲`
                                        )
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
                                evidence={entry.evidence.filter(
                                  (evidence) => evidence.fieldPath === 'costumes'
                                )}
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
                      </Stack>
                      {entry.memberIds.map((memberId) => {
                        const member = catalog.members.find(
                          (candidate) => candidate.id === memberId
                        );
                        if (!member) return null;
                        return (
                          <TextField
                            key={memberId}
                            label={`歌唱範囲 · ${member.name}`}
                            value={entry.memberScopes?.[memberId] ?? ''}
                            onChange={(scope) =>
                              onChange({
                                ...entry,
                                memberScopes: { ...entry.memberScopes, [memberId]: scope }
                              })
                            }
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
                          value={newArtistFields}
                          onChange={updateNewArtistFields}
                          onCreate={(artist) => {
                            onAddArtist(artist);
                            onChange({ ...entry, artistIds: [...entry.artistIds, artist.id] });
                          }}
                        />
                      </Grid>
                      <Text color="fg.muted" fontSize="xs">
                        ユニット名を選んでも、その構成員は自動追加されません。実際の歌唱メンバーは別に選択してください。
                      </Text>
                    </Stack>
                  </Stack>
                </>
              ) : null}
              <styled.details borderColor="board.border" borderTopWidth="1px" pt="2">
                <styled.summary
                  cursor="pointer"
                  display="list-item"
                  minH="10"
                  color="accent.text"
                  fontSize="sm"
                  fontWeight="semibold"
                  listStylePosition="inside"
                >
                  この項目の根拠（任意）
                </styled.summary>
                <Box pt="2">
                  <EvidenceEditor
                    label="この項目の根拠"
                    evidence={entry.evidence.filter(
                      (evidence) => evidence.fieldPath !== 'tags.debut'
                    )}
                    sources={draft.sources}
                    onChange={(evidence) =>
                      onChange({
                        ...entry,
                        evidence: [
                          ...evidence,
                          ...entry.evidence.filter(
                            (evidence) => evidence.fieldPath === 'tags.debut'
                          )
                        ]
                      })
                    }
                  />
                </Box>
              </styled.details>
            </Stack>
          </Box>
        ) : null}
      </Box>
    </Box>
  );
}

function ParticipationEditor({
  catalog,
  draft,
  onChange
}: {
  catalog: PerformanceCatalog;
  draft: EditorDraft;
  onChange: (participation: MemberParticipation[]) => void;
}) {
  const participants = draft.performance.participation;
  const byId = new Map(participants.map((item) => [item.memberId, item]));
  const options: EntityOption[] = catalog.members
    .filter((member) => eligibleAt(member, draft.event.date) || byId.has(member.id))
    .map((member) => ({
      id: member.id,
      label: member.name,
      detail: [
        member.nameKana,
        member.joinedOn ? `加入 ${member.joinedOn}` : '',
        member.leftOn ? `卒業 ${member.leftOn}` : ''
      ]
        .filter(Boolean)
        .join(' · ')
    }));
  function setMembers(memberIds: string[]) {
    const existing = new Map(participants.map((item) => [item.memberId, item]));
    onChange(
      memberIds.map(
        (memberId) =>
          existing.get(memberId) ?? {
            memberId,
            announcedStatus: 'unknown',
            actualStatus: 'unknown',
            reason: '',
            scope: '',
            evidence: []
          }
      )
    );
  }
  function updateMember(memberId: string, changes: Partial<MemberParticipation>) {
    onChange(
      participants.map((item) => (item.memberId === memberId ? { ...item, ...changes } : item))
    );
  }
  return (
    <Stack gap="4">
      <EntityPicker
        label="対象メンバー"
        options={options}
        values={participants.map((item) => item.memberId)}
        onChange={setMembers}
        multiple
        placeholder="公演日の在籍メンバーを名前で検索"
      />
      {participants.map((participant, index) => {
        const member = catalog.members.find((candidate) => candidate.id === participant.memberId);
        if (!member) return null;
        const outside = !eligibleAt(member, draft.event.date);
        return (
          <Box
            key={participant.memberId}
            borderColor="board.border"
            borderTopWidth={index === 0 ? '0' : '1px'}
            py="3"
          >
            <Stack gap="3">
              <HStack gap="2" justifyContent="space-between" alignItems="center">
                <HStack gap="2" alignItems="center">
                  <Box
                    style={{ backgroundColor: member.color }}
                    aria-hidden="true"
                    borderRadius="full"
                    w="3"
                    h="3"
                  />
                  <Text fontWeight="semibold">{member.name}</Text>
                </HStack>
                {outside ? (
                  <PerformanceTag kind="unknown">在籍期間外・要確認</PerformanceTag>
                ) : null}
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  aria-label={`${member.name}を参加一覧から外す`}
                  onClick={() =>
                    setMembers(
                      participants
                        .filter((item) => item.memberId !== member.id)
                        .map((item) => item.memberId)
                    )
                  }
                >
                  <FaTrashCan />
                </Button>
              </HStack>
              <Grid gap="3" columns={{ base: 1, md: 2 }}>
                <SelectField
                  label="発表・予定された参加"
                  value={participant.announcedStatus}
                  onChange={(announcedStatus) => updateMember(member.id, { announcedStatus })}
                  options={[
                    { value: 'present', label: '出演予定' },
                    { value: 'absent', label: '不参加の発表' },
                    { value: 'partial', label: '一部出演の発表' },
                    { value: 'unknown', label: '不明' }
                  ]}
                />
                <SelectField
                  label="実際の参加"
                  value={participant.actualStatus}
                  onChange={(actualStatus) => updateMember(member.id, { actualStatus })}
                  options={PARTICIPATION_OPTIONS}
                />
                <TextField
                  label="公表された理由"
                  value={participant.reason}
                  onChange={(reason) => updateMember(member.id, { reason })}
                  placeholder="明示された場合のみ"
                />
                <TextField
                  label="一部参加の範囲"
                  value={participant.scope}
                  onChange={(scope) => updateMember(member.id, { scope })}
                  placeholder="確認できた区間や曲"
                />
              </Grid>
              <EvidenceEditor
                label="参加情報の根拠"
                evidence={participant.evidence}
                sources={draft.sources}
                onChange={(evidence) => updateMember(member.id, { evidence })}
              />
            </Stack>
          </Box>
        );
      })}
    </Stack>
  );
}

function OriginalEvidence({ draft }: { draft: EditorDraft }) {
  const ids = new Set([
    ...draft.event.evidence.map((evidence) => evidence.sourceId),
    ...draft.performance.sourceIds,
    ...draft.performance.entries.flatMap((entry) =>
      entry.evidence.map((evidence) => evidence.sourceId)
    ),
    ...draft.performance.participation.flatMap((item) =>
      item.evidence.map((evidence) => evidence.sourceId)
    )
  ]);
  const sources = draft.sources.filter((source) => ids.has(source.id));
  return (
    <Stack gap="3">
      {sources.length === 0 ? (
        <PerformanceState
          title="登録済みの出典はありません"
          description="メンバー本人の投稿、公式情報、Eventernoteの直接URLを、下の「出典ライブラリ」から追加してください。"
        />
      ) : (
        sources.map((source, index) => (
          <Box
            key={source.id}
            borderColor="board.border"
            borderTopWidth={index === 0 ? '0' : '1px'}
            minW="0"
            py="3"
          >
            <Stack gap="2">
              <HStack gap="2" justifyContent="space-between" alignItems="start">
                <Stack gap="0.5">
                  <SourceReference source={source} />
                  <Text color="fg.muted" fontSize="xs">
                    {SOURCE_KIND_LABELS[source.kind]}
                  </Text>
                </Stack>
              </HStack>
              {source.excerpt ? (
                <Text color="fg.muted" fontSize="sm" whiteSpace="pre-wrap">
                  {source.excerpt}
                </Text>
              ) : null}
              {source.mediaUrls.map((url, index) =>
                sourceUrlIsHttp(url) ? (
                  <styled.a
                    key={`${source.id}-${index}`}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <styled.img
                      src={url}
                      alt={`${source.title}の画像 ${index + 1}`}
                      loading="lazy"
                      objectFit="contain"
                      borderColor="board.border"
                      borderRadius="lg"
                      borderWidth="1px"
                      maxW="full"
                      maxH="60vh"
                    />
                  </styled.a>
                ) : null
              )}
            </Stack>
          </Box>
        ))
      )}
    </Stack>
  );
}

function draftChanges(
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

function validateDraft(draft: EditorDraft, catalog: PerformanceCatalog) {
  const errors: string[] = [];
  const costumeIds = new Set(draft.costumes.map((costume) => costume.id));
  if (!draft.event.title.trim()) errors.push('イベント名を入力してください。');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.event.date))
    errors.push('イベント日を YYYY-MM-DD で入力してください。');
  if (!draft.event.venueName.trim()) errors.push('会場を入力してください。');
  if (
    draft.performance.durationMinutes != null &&
    (!Number.isFinite(draft.performance.durationMinutes) || draft.performance.durationMinutes < 0)
  ) {
    errors.push('出演時間は0以上の数値にしてください。');
  }
  for (const source of draft.sources) {
    if (!sourceUrlIsHttp(source.url))
      errors.push(`${source.title || '出典'}: URLは http(s) のみ登録できます。`);
    if (source.mediaUrls.some((url) => !sourceUrlIsHttp(url)))
      errors.push(`${source.title || '出典'}: 画像URLは http(s) のみ登録できます。`);
  }
  for (const entry of draft.performance.entries) {
    const entryCostumes = entry.costumes ?? [];
    if (entryCostumes.some((assignment) => !costumeIds.has(assignment.costumeId)))
      errors.push(`${entry.position}番の衣装が衣装カタログにありません。`);
    if (entry.costumeReview?.reviewed && !entry.costumeReview.basis.trim())
      errors.push(`${entry.position}番の衣装設定をもう一度確認してください。`);
    else if (
      entryCostumes.length > 0 &&
      !hasCostumeSupport(entry.evidence, draft.sources, entry.costumeReview)
    )
      errors.push(`${entry.position}番の衣装設定を確認するか、出典を追加してください。`);
    if (
      (entry.tags ?? []).some((tag) => tag !== 'debut') ||
      new Set(entry.tags ?? []).size !== (entry.tags ?? []).length
    )
      errors.push(`${entry.position}番のタグが正しくありません。`);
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
        errors.push(`${entry.position}番の初披露は対象楽曲と原文の引用を確認してください。`);
    }
    if (entry.kind === 'song' && !entry.songId && !entry.rawTitle.trim())
      errors.push(`${entry.position}番の曲名を入力するか、内容未確認として登録してください。`);
    if (
      entry.evidence.some(
        (evidence) => !draft.sources.some((source) => source.id === evidence.sourceId)
      )
    )
      errors.push(`${entry.position}番の根拠に存在しない出典があります。`);
  }
  if (
    (draft.performance.evidence ?? []).some(
      (evidence) => !draft.sources.some((source) => source.id === evidence.sourceId)
    )
  ) {
    errors.push('公演枠情報の根拠に存在しない出典があります。');
  }
  const performanceCostumes = draft.performance.costumes ?? [];
  if (performanceCostumes.some((assignment) => !costumeIds.has(assignment.costumeId)))
    errors.push('公演全体の衣装が衣装カタログにありません。');
  if (draft.performance.costumeReview?.reviewed && !draft.performance.costumeReview.basis.trim()) {
    errors.push('公演全体の衣装設定をもう一度確認してください。');
  } else if (
    performanceCostumes.length > 0 &&
    !hasCostumeSupport(
      draft.performance.evidence ?? [],
      draft.sources,
      draft.performance.costumeReview
    )
  ) {
    errors.push('公演全体の衣装設定を確認するか、出典を追加してください。');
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
      errors.push(
        `${catalog.members.find((member) => member.id === participant.memberId)?.name ?? 'メンバー'}: 参加状況の根拠を追加してください。`
      );
  }
  return [...new Set(errors)];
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
  const initialBaseRevisionId =
    performance.status === 'draft' ? (performance.baseRevisionId ?? null) : performance.revisionId;
  const [draft, setDraft] = useState(() => makeDraft(catalog, performance, event));
  const latestDraft = useRef(draft);
  latestDraft.current = draft;
  const [initialDraft, setInitialDraft] = useState(() =>
    makeDraft(catalog, baselinePerformance ?? performance, event)
  );
  const [pendingCreatorEntries, setPendingCreatorEntries] = useState<
    Record<string, EntryCreatorFields>
  >({});
  const pendingCreatorEntriesRef = useRef(pendingCreatorEntries);
  pendingCreatorEntriesRef.current = pendingCreatorEntries;
  const [baseRevisionId, setBaseRevisionId] = useState(initialBaseRevisionId);
  const [draftResetVersion, setDraftResetVersion] = useState(0);
  const [working, setWorking] = useState(false);
  const [setlistInput, setSetlistInput] = useState('');
  const setlistInputRef = useRef(setlistInput);
  setlistInputRef.current = setlistInput;
  const [formError, setFormError] = useState<string[]>([]);
  const validationSummaryRef = useRef<HTMLDivElement>(null);
  const actionErrorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!actionError) return;
    actionErrorRef.current?.focus({ preventScroll: true });
    actionErrorRef.current?.scrollIntoView({ block: 'center' });
  }, [actionError]);
  const [statusMessage, setStatusMessage] = useState('');
  const [revisionError, setRevisionError] = useState('');
  const revisionsQuery = usePerformanceRevisions(performance.id, !isNew);
  const memberNames = useMemo(
    () => new Map(catalog.members.map((member) => [member.id, member.name])),
    [catalog.members]
  );
  const changes = useMemo(
    () => draftChanges(initialDraft, draft, memberNames),
    [initialDraft, draft, memberNames]
  );
  const hasDraftChanges = changes.length > 0;
  const hasPendingCreatorInput = Object.values(pendingCreatorEntries).some(hasPendingCreatorFields);
  const eventTitle = draft.event.title || 'イベント未設定';
  const revisionId = performance.revisionId;
  const hasPendingSetlistInput = Boolean(setlistInput.trim());
  const dirty = hasDraftChanges || hasPendingCreatorInput || hasPendingSetlistInput;
  const relevantSourceIds = useMemo(
    () => referencedSourceIds(draft),
    [
      draft.event.evidence,
      draft.performance.sourceIds,
      draft.performance.entries,
      draft.performance.participation
    ]
  );

  useLayoutEffect(() => {
    onDirtyChange(performance.id, dirty);
  }, [dirty, onDirtyChange, performance.id]);

  useEffect(() => {
    if (dirty) return;
    const next = makeDraft(catalog, performance, event);
    const baseline = makeDraft(catalog, baselinePerformance ?? performance, event);
    setDraft(next);
    setInitialDraft(baseline);
    setBaseRevisionId(
      performance.status === 'draft' ? (performance.baseRevisionId ?? null) : performance.revisionId
    );
    setDraftResetVersion((version) => version + 1);
    setFormError([]);
    setStatusMessage('');
  }, [
    catalog,
    dirty,
    event.version,
    performance.id,
    performance.revisionId,
    performance.baseRevisionId,
    performance.updatedAt,
    baselinePerformance
  ]);

  function updateCreatorFields(entryId: string, update: EntryCreatorUpdate) {
    setPendingCreatorEntries((current) => {
      const existing = current[entryId] ?? EMPTY_ENTRY_CREATOR_FIELDS;
      const nextEntry =
        update.kind === 'song'
          ? { ...existing, song: update.value }
          : { ...existing, artist: update.value };
      if (!hasPendingCreatorFields(nextEntry)) {
        if (!(entryId in current)) return current;
        const next = { ...current };
        delete next[entryId];
        return next;
      }
      return { ...current, [entryId]: nextEntry };
    });
  }

  function clearPendingCreator(entryId: string) {
    setPendingCreatorEntries((current) => {
      if (!(entryId in current)) return current;
      const next = { ...current };
      delete next[entryId];
      return next;
    });
  }

  useEffect(() => {
    if (!dirty) return;
    let navigationConfirmed = false;
    function guardUnload(event: BeforeUnloadEvent) {
      if (navigationConfirmed) return;
      event.preventDefault();
      event.returnValue = '';
    }
    const restoreUrl = window.location.href;
    const restoreState = structuredClone(window.history.state);
    function confirmDiscard() {
      navigationConfirmed = window.confirm(
        '保存されていない変更があります。移動して破棄しますか？'
      );
      return navigationConfirmed;
    }
    function guardLinkNavigation(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest<HTMLAnchorElement>('a[href]');
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download'))
        return;
      const nextUrl = new URL(link.href, window.location.href);
      if (nextUrl.origin !== window.location.origin) return;
      const currentUrl = new URL(window.location.href);
      if (nextUrl.pathname === currentUrl.pathname && nextUrl.search === currentUrl.search) {
        return;
      }
      if (!confirmDiscard()) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }
    function guardHistoryNavigation(event: PopStateEvent) {
      if (confirmDiscard()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      window.history.pushState(restoreState, '', restoreUrl);
    }
    window.addEventListener('beforeunload', guardUnload);
    document.addEventListener('click', guardLinkNavigation, true);
    window.addEventListener('popstate', guardHistoryNavigation, true);
    return () => {
      window.removeEventListener('beforeunload', guardUnload);
      document.removeEventListener('click', guardLinkNavigation, true);
      window.removeEventListener('popstate', guardHistoryNavigation, true);
    };
  }, [dirty]);

  useEffect(() => {
    if (!revisionsQuery.error) {
      setRevisionError('');
      return;
    }
    setRevisionError(revisionsQuery.error.message);
  }, [revisionsQuery.error]);

  function updateDraft(updater: (current: EditorDraft) => EditorDraft) {
    setDraft((current) => updater(current));
    setStatusMessage('');
  }

  function updateEvent<K extends keyof PerformanceEvent>(key: K, value: PerformanceEvent[K]) {
    updateDraft((current) => ({ ...current, event: { ...current.event, [key]: value } }));
  }

  function updatePerformance<K extends keyof PerformanceRecord>(
    key: K,
    value: PerformanceRecord[K]
  ) {
    updateDraft((current) => ({
      ...current,
      performance: { ...current.performance, [key]: value }
    }));
  }

  function updateEntry(index: number, entry: SetlistEntry) {
    updateDraft((current) => ({
      ...current,
      performance: {
        ...current.performance,
        entries: current.performance.entries.map((candidate, candidateIndex) =>
          candidateIndex === index ? { ...entry, position: index + 1 } : candidate
        )
      }
    }));
  }

  function moveEntry(index: number, delta: number) {
    updateDraft((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.performance.entries.length) return current;
      const entries = [...current.performance.entries];
      [entries[index], entries[target]] = [entries[target], entries[index]];
      return {
        ...current,
        performance: {
          ...current.performance,
          entries: entries.map((entry, position) => ({ ...entry, position: position + 1 }))
        }
      };
    });
  }

  function addEntry(kind: EntryKind) {
    const entry: SetlistEntry = {
      id: window.crypto.randomUUID(),
      position: draft.performance.entries.length + 1,
      kind,
      songId: null,
      rawTitle: '',
      lengthVariant: kind === 'song' ? 'full' : 'unspecified',
      arrangement: '',
      coverStatus: 'unknown',
      section: 'main',
      medleyGroup: '',
      memberIds: [],
      artistIds: [],
      evidence: []
    };
    updatePerformance('entries', [...draft.performance.entries, entry]);
  }

  function appendSetlist() {
    const titles = setlistInput
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/^(?:[①-⑳]|\d+[.．、)]\s*)\s*/u, ''))
      .filter(Boolean);
    if (!titles.length) return;
    const entries = titles.map((rawTitle, index): SetlistEntry => {
      const kind: EntryKind = /^MC$/i.test(rawTitle)
        ? 'mc'
        : /^SE$/i.test(rawTitle)
          ? 'se'
          : 'song';
      const normalizedTitle = rawTitle.normalize('NFKC').toLocaleLowerCase();
      const matches =
        kind === 'song'
          ? draft.songs.filter((song) =>
              [song.title, ...song.aliases].some(
                (title) => title.trim().normalize('NFKC').toLocaleLowerCase() === normalizedTitle
              )
            )
          : [];
      return {
        id: window.crypto.randomUUID(),
        position: draft.performance.entries.length + index + 1,
        kind,
        songId: matches.length === 1 ? matches[0].id : null,
        rawTitle,
        lengthVariant: kind === 'song' ? 'full' : 'unspecified',
        arrangement: '',
        coverStatus: 'unknown',
        section: 'main',
        medleyGroup: '',
        memberIds: [],
        artistIds: [],
        evidence: []
      };
    });
    updatePerformance('entries', [...draft.performance.entries, ...entries]);
    setSetlistInput('');
    setStatusMessage(`${entries.length}項目を末尾に追加しました。保存すると下書きに反映されます。`);
  }

  function removeEntry(index: number) {
    const removedEntry = draft.performance.entries[index];
    if (removedEntry) clearPendingCreator(removedEntry.id);
    updatePerformance(
      'entries',
      draft.performance.entries
        .filter((_, currentIndex) => currentIndex !== index)
        .map((entry, position) => ({ ...entry, position: position + 1 }))
    );
  }

  function addSong(song: PerformanceSong) {
    updateDraft((current) => ({ ...current, songs: [...current.songs, song] }));
  }

  function addArtist(artist: PerformanceArtist) {
    updateDraft((current) => ({ ...current, artists: [...current.artists, artist] }));
  }

  function updateCostumes(costumes: PerformanceCostume[]) {
    updateDraft((current) => ({ ...current, costumes }));
  }

  async function saveDraft() {
    if (hasPendingSetlistInput) {
      setFormError(['貼り付けたセットリストを「末尾に追加」してから保存してください。']);
      return;
    }
    const errors = validateDraft(draft, catalog);
    setFormError(errors);
    if (errors.length > 0) {
      window.requestAnimationFrame(() => {
        validationSummaryRef.current?.focus({ preventScroll: true });
        validationSummaryRef.current?.scrollIntoView({ block: 'center' });
      });
      return;
    }
    const sourceIds = new Set([
      ...draft.event.evidence.map((evidence) => evidence.sourceId),
      ...draft.performance.sourceIds,
      ...(draft.performance.evidence ?? []).map((evidence) => evidence.sourceId),
      ...draft.performance.entries.flatMap((entry) =>
        entry.evidence.map((evidence) => evidence.sourceId)
      ),
      ...draft.performance.participation.flatMap((item) =>
        item.evidence.map((evidence) => evidence.sourceId)
      )
    ]);
    const songIds = new Set(
      draft.performance.entries
        .map((entry) => entry.songId)
        .filter((id): id is string => Boolean(id))
    );
    const artistIds = new Set(draft.performance.entries.flatMap((entry) => entry.artistIds));
    const payload: PerformanceDraftPayload = {
      event: draft.event,
      performance: {
        ...draft.performance,
        status: 'draft',
        updatedAt: new Date().toISOString()
      },
      songs: draft.songs.filter((song) => songIds.has(song.id)),
      artists: draft.artists.filter((artist) => artistIds.has(artist.id)),
      sources: draft.sources.filter((source) => sourceIds.has(source.id)),
      costumes: draft.costumes,
      expectedEventVersion: event.version
    };
    setWorking(true);
    setStatusMessage('下書きを保存しています…');
    try {
      const savedPerformance = await onSave(payload, baseRevisionId);
      setDraft((current) =>
        current.performance.id === savedPerformance.id
          ? {
              ...current,
              performance: {
                ...current.performance,
                revisionId: savedPerformance.revisionId,
                revisionNumber: savedPerformance.revisionNumber
              }
            }
          : current
      );
      setInitialDraft(draft);
      const pendingAfterSave =
        Boolean(setlistInputRef.current.trim()) ||
        Object.values(pendingCreatorEntriesRef.current).some(hasPendingCreatorFields);
      const draftChangedAfterSave = draftChanges(draft, latestDraft.current).length > 0;
      onDirtyChange(performance.id, pendingAfterSave || draftChangedAfterSave);
      setStatusMessage(
        pendingAfterSave
          ? '下書きを保存しました。「追加」を押していない入力は保存されていません。'
          : '下書きを保存しました。公開前に差分と根拠を確認してください。'
      );
      setFormError([]);
    } catch {
      setStatusMessage('');
    } finally {
      setWorking(false);
    }
  }

  async function runAction(
    action: () => Promise<void>,
    successMessage: string,
    onSuccess?: () => void
  ) {
    setWorking(true);
    setStatusMessage('処理しています…');
    try {
      await action();
      onSuccess?.();
      setStatusMessage(successMessage);
    } catch {
      setStatusMessage('');
    } finally {
      setWorking(false);
    }
  }

  async function publish() {
    if (!revisionId || dirty) return;
    await runAction(() => onPublish(revisionId), 'リビジョンを公開しました。');
  }

  function resetDraft() {
    const next = makeDraft(catalog, performance, event);
    setPendingCreatorEntries({});
    setSetlistInput('');
    setDraft(next);
    setInitialDraft(next);
    setBaseRevisionId(
      performance.status === 'draft' ? (performance.baseRevisionId ?? null) : performance.revisionId
    );
    setDraftResetVersion((version) => version + 1);
    setFormError([]);
  }

  function unpublish() {
    const actionDraft = draft;
    const message = dirty
      ? '公開中の版を公開ページから取り下げます。未保存の編集も破棄されます。続行しますか？'
      : '公開中の版を公開ページから取り下げます。続行しますか？';
    if (!window.confirm(message)) return;
    void runAction(
      () => onUnpublish(performance.id),
      '公開を取り下げました。',
      () => {
        if (latestDraft.current === actionDraft) resetDraft();
      }
    );
  }

  function restoreRevision(revisionNumber: number, targetRevisionId: string) {
    const actionDraft = draft;
    const message = dirty
      ? `リビジョン #${revisionNumber} を新しい下書きとして復元します。公開中の版はこの操作では変わらず、未保存の編集は破棄されます。続行しますか？`
      : `リビジョン #${revisionNumber} を新しい下書きとして復元します。公開中の版はこの操作では変わりません。続行しますか？`;
    if (!window.confirm(message)) return;
    void runAction(
      () => onRestore(targetRevisionId),
      `リビジョン #${revisionNumber} を復元しました。`,
      () => {
        if (latestDraft.current === actionDraft) resetDraft();
      }
    );
  }

  const sourceOptions = draft.sources.map((source) => ({
    id: source.id,
    label: source.title || source.url,
    detail: SOURCE_KIND_LABELS[source.kind]
  }));
  const revisionList = revisionsQuery.data ?? [];

  return (
    <Stack gap="4" minW="0">
      <Box
        role="toolbar"
        aria-label="保存と公開"
        zIndex="20"
        position="sticky"
        top="16"
        borderColor="board.border"
        borderRadius="lg"
        borderWidth="1px"
        p="3"
        bgColor="board.panelSolid"
      >
        <HStack gap="3" justifyContent="space-between" flexWrap="wrap">
          <Text role="status" color="fg.muted" fontSize="sm">
            {working ? '処理中…' : dirty ? '未保存の変更あり' : isNew ? '新しい下書き' : '保存済み'}
          </Text>
          <HStack gap="2">
            <Button
              type="button"
              loading={working}
              onClick={() => void saveDraft()}
              disabled={
                hasPendingSetlistInput || (!hasDraftChanges && (!isNew || hasPendingCreatorInput))
              }
              minH="11"
            >
              <FaFloppyDisk aria-hidden="true" />
              下書きを保存
            </Button>
            {performance.status === 'published' ? (
              <Button
                type="button"
                variant="outline"
                loading={working}
                disabled={!revisionId}
                onClick={unpublish}
                minH="11"
              >
                公開を取り下げる
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                loading={working}
                disabled={!revisionId || dirty}
                onClick={() => void publish()}
                minH="11"
              >
                公開する
              </Button>
            )}
          </HStack>
        </HStack>
      </Box>
      {hasPendingCreatorInput ? (
        <Text role="status" color="fg.muted" fontSize="sm">
          楽曲・アーティスト追加フォームの入力は、追加を実行するまで下書きに含まれません。
        </Text>
      ) : null}
      {formError.length > 0 ? (
        <Box
          ref={validationSummaryRef}
          role="alert"
          tabIndex={-1}
          borderColor="red.7"
          borderRadius="lg"
          borderWidth="1px"
          p="3"
          bgColor="red.2"
        >
          <Stack as="ul" gap="1" pl="4">
            {formError.map((error) => (
              <Text as="li" key={error} color="red.11" fontSize="sm">
                {error}
              </Text>
            ))}
          </Stack>
        </Box>
      ) : null}
      {actionError ? (
        <Box
          ref={actionErrorRef}
          role="alert"
          tabIndex={-1}
          borderColor="red.7"
          borderRadius="lg"
          borderWidth="1px"
          p="3"
          color="red.11"
          fontSize="sm"
          bgColor="red.2"
        >
          {actionError}
        </Box>
      ) : null}
      {statusMessage ? (
        <Text role="status" color="fg.muted" fontSize="sm">
          {statusMessage}
        </Text>
      ) : null}
      <Stack gap="1">
        <HStack gap="2" flexWrap="wrap">
          <PerformanceTag kind={performance.status === 'unpublished' ? 'unknown' : 'neutral'}>
            {performance.status === 'published'
              ? '公開中'
              : performance.status === 'unpublished'
                ? '非公開'
                : '下書き'}
          </PerformanceTag>
        </HStack>
        <Heading
          as="h2"
          title={eventTitle}
          fontSize={{ base: 'lg', md: '2xl' }}
          lineClamp={2}
          overflowWrap="anywhere"
        >
          {eventTitle}
        </Heading>
        <Text color="fg.muted" fontSize={{ base: 'xs', md: 'sm' }}>
          {[
            draft.event.date ? formatDate(draft.event.date) : '',
            getPerformanceVenue(draft.performance, draft.event)
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </Stack>
      <HStack as="nav" aria-label="編集セクション" gap="1" flexWrap="wrap">
        {[
          ['event', 'イベント'],
          ['setlist', '曲順'],
          ['costumes', '衣装'],
          ['participation', '参加状況'],
          ['sources', '出典']
        ].map(([id, label]) => (
          <styled.a
            key={id}
            href={`#performance-${id}`}
            display="inline-flex"
            alignItems="center"
            minH="11"
            px="3"
            color="accent.text"
            textDecoration="underline"
            fontSize="sm"
          >
            {label}
          </styled.a>
        ))}
      </HStack>
      <Stack gap="4" minW="0">
        <Box id="performance-event" scrollMarginTop="40">
          <SectionCard title="イベント">
            <Grid gap="3" columns={{ base: 1, sm: 2 }}>
              <Box gridColumn={{ base: 'auto', sm: '1 / -1' }}>
                <TextField
                  label="イベント名"
                  value={draft.event.title}
                  onChange={(title) => updateEvent('title', title)}
                  primaryEditorFocus
                />
              </Box>
              <TextField
                label="日付（JST）"
                type="date"
                value={draft.event.date}
                onChange={(date) => updateEvent('date', date)}
              />
              <TextField
                label="会場"
                value={draft.event.venueName}
                onChange={(venueName) => updateEvent('venueName', venueName)}
              />
            </Grid>
            <Stack borderColor="board.border" borderTopWidth="1px" pt="2">
              <Stack gap="3" pt="2">
                <Grid gap="3" columns={{ base: 1, sm: 2 }}>
                  <TextField
                    label="地域"
                    value={draft.event.region}
                    onChange={(region) => updateEvent('region', region)}
                  />
                  <TextField
                    label="開場"
                    value={draft.event.doorsAt ?? ''}
                    onChange={(doorsAt) => updateEvent('doorsAt', doorsAt || undefined)}
                    placeholder="19:00"
                  />
                  <TextField
                    label="開演"
                    value={draft.event.startsAt ?? ''}
                    onChange={(startsAt) => updateEvent('startsAt', startsAt || undefined)}
                    placeholder="19:30"
                  />
                  <TextField
                    label="イベント終演"
                    value={draft.event.endsAt ?? ''}
                    onChange={(endsAt) => updateEvent('endsAt', endsAt || undefined)}
                    placeholder="21:00"
                  />
                  <SelectField
                    label="公演形式"
                    value={draft.event.format}
                    onChange={(format) => updateEvent('format', format)}
                    options={FORMAT_OPTIONS}
                  />
                  <SelectField
                    label="主催区分"
                    value={draft.event.organizerRole}
                    onChange={(organizerRole) => updateEvent('organizerRole', organizerRole)}
                    options={ROLE_OPTIONS}
                  />
                  <SelectField
                    label="アクセス形式"
                    value={draft.event.access}
                    onChange={(access) => updateEvent('access', access)}
                    options={[
                      { value: 'in_person', label: '現地' },
                      { value: 'stream', label: '配信' },
                      { value: 'hybrid', label: '現地・配信' },
                      { value: 'unknown', label: '不明' }
                    ]}
                  />
                  <SelectField
                    label="イベント状態"
                    value={draft.event.status}
                    onChange={(status) => updateEvent('status', status)}
                    options={[
                      { value: 'scheduled', label: '予定' },
                      { value: 'completed', label: '終了' },
                      { value: 'cancelled', label: '中止' },
                      { value: 'postponed', label: '延期' }
                    ]}
                  />
                  <TextField
                    label="Eventernote URL"
                    type="url"
                    value={draft.event.eventernoteUrl ?? ''}
                    onChange={(eventernoteUrl) =>
                      updateEvent('eventernoteUrl', eventernoteUrl || undefined)
                    }
                    placeholder="https://www.eventernote.com/events/..."
                  />
                  <TextField
                    label="公式イベントURL"
                    type="url"
                    value={draft.event.officialUrl ?? ''}
                    onChange={(officialUrl) => updateEvent('officialUrl', officialUrl || undefined)}
                    placeholder="https://stand-up-project.jp/..."
                  />
                </Grid>
                <StringListField
                  label="イベントタグ・複数可"
                  values={draft.event.occasions}
                  onChange={(occasions) => updateEvent('occasions', occasions)}
                  placeholder="誕生日・周年・定期公演など"
                />
              </Stack>
            </Stack>
          </SectionCard>
        </Box>

        <Box id="performance-setlist" scrollMarginTop="40">
          <SectionCard
            title="セットリスト"
            headerExtra={
              <Text color="fg.muted" fontSize="sm" whiteSpace="nowrap">
                {draft.performance.entries.length}項目
              </Text>
            }
          >
            <styled.details open={draft.performance.entries.length === 0 || hasPendingSetlistInput}>
              <styled.summary
                cursor="pointer"
                minH="11"
                color="accent.text"
                fontSize="sm"
                fontWeight="semibold"
              >
                曲順をまとめて追加{hasPendingSetlistInput ? '（入力中）' : ''}
              </styled.summary>
              <Stack gap="2" pt="2">
                <TextAreaField
                  label="セットリストをまとめて入力"
                  value={setlistInput}
                  onChange={setSetlistInput}
                  rows={3}
                  placeholder="1行に1曲。MC・SEも入力できます。"
                />
                <HStack gap="2" justifyContent="space-between" flexWrap="wrap">
                  <Text color="fg.muted" fontSize="xs">
                    既存の曲順は保持し、末尾に追加します。
                  </Text>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={appendSetlist}
                    disabled={!hasPendingSetlistInput}
                    minH="11"
                  >
                    末尾に追加
                  </Button>
                </HStack>
                {hasPendingSetlistInput ? (
                  <Text role="status" color="fg.muted" fontSize="xs">
                    入力中のテキストは、末尾に追加してから保存してください。
                  </Text>
                ) : null}
              </Stack>
            </styled.details>
            <HStack gap="2" flexWrap="wrap">
              <Button type="button" variant="outline" onClick={() => addEntry('song')} minH="11">
                <FaPlus />
                1曲追加
              </Button>
              <Button type="button" variant="outline" onClick={() => addEntry('mc')} minH="11">
                MCを追加
              </Button>
            </HStack>
            <styled.details borderColor="board.border" borderTopWidth="1px" pt="2">
              <styled.summary
                cursor="pointer"
                display="list-item"
                minH="10"
                color="accent.text"
                fontSize="sm"
                fontWeight="semibold"
                listStylePosition="inside"
              >
                SE・その他の項目を追加
              </styled.summary>
              <HStack gap="1.5" pt="2" flexWrap="wrap">
                {KIND_OPTIONS.filter(
                  (option) => option.value !== 'song' && option.value !== 'mc'
                ).map((option) => (
                  <Button
                    key={option.value}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addEntry(option.value)}
                  >
                    <FaPlus />
                    {option.label}
                  </Button>
                ))}
              </HStack>
            </styled.details>
            {draft.performance.entries.length === 0 ? (
              <Text color="fg.muted" fontSize="sm">
                楽曲を追加してください。
              </Text>
            ) : (
              draft.performance.entries.map((entry, index) => (
                <EntryEditor
                  key={`${entry.id}-${draftResetVersion}`}
                  catalog={catalog}
                  draft={draft}
                  entry={entry}
                  index={index}
                  total={draft.performance.entries.length}
                  onChange={(value) => updateEntry(index, value)}
                  onMove={(delta) => moveEntry(index, delta)}
                  onRemove={() => removeEntry(index)}
                  creatorFields={pendingCreatorEntries[entry.id] ?? EMPTY_ENTRY_CREATOR_FIELDS}
                  onCreatorFieldsChange={updateCreatorFields}
                  onAddSong={addSong}
                  onAddArtist={addArtist}
                  onCostumesChange={updateCostumes}
                />
              ))
            )}
          </SectionCard>
        </Box>

        <Box>
          <Stack gap="4" pt="3">
            <SectionCard
              title="公演枠・所要時間"
              description="出演枠の予定時間と、出典に記された実績時間を分けて記録します。"
            >
              <Grid gap="3" columns={{ base: 1, sm: 2 }}>
                <TextField
                  label="公演枠名"
                  value={draft.performance.label}
                  onChange={(label) => updatePerformance('label', label)}
                  placeholder="昼公演 / メインステージ"
                />
                <TextField
                  label="出演会場（イベントと異なる場合）"
                  value={draft.performance.stageVenueName ?? ''}
                  onChange={(stageVenueName) =>
                    updatePerformance('stageVenueName', stageVenueName.trim() || undefined)
                  }
                  placeholder={draft.event.venueName}
                />
                <TextField
                  label="出演開始"
                  value={draft.performance.scheduledStart ?? ''}
                  onChange={(scheduledStart) =>
                    updatePerformance('scheduledStart', scheduledStart || undefined)
                  }
                  placeholder="19:30"
                />
                <TextField
                  label="出演終了"
                  value={draft.performance.scheduledEnd ?? ''}
                  onChange={(scheduledEnd) =>
                    updatePerformance('scheduledEnd', scheduledEnd || undefined)
                  }
                  placeholder="19:55"
                />
                <TextField
                  label="出演時間（分）"
                  type="number"
                  min="0"
                  step="0.1"
                  value={
                    draft.performance.durationMinutes == null
                      ? ''
                      : String(draft.performance.durationMinutes)
                  }
                  onChange={(value) =>
                    updatePerformance('durationMinutes', value === '' ? undefined : Number(value))
                  }
                  placeholder="不明"
                />
                <SelectField
                  label="出演時間の区分"
                  value={draft.performance.durationBasis}
                  onChange={(durationBasis) => updatePerformance('durationBasis', durationBasis)}
                  options={[
                    { value: 'unknown', label: '不明' },
                    { value: 'scheduled', label: '予定枠' },
                    { value: 'actual', label: '実績（出典記載）' }
                  ]}
                />
                <SelectField
                  label="セットリストの確認範囲"
                  value={draft.performance.completeness}
                  onChange={(completeness) => updatePerformance('completeness', completeness)}
                  options={[
                    { value: 'unknown', label: '不明' },
                    { value: 'partial', label: '一部のみ確認' },
                    { value: 'complete', label: '全曲確認済み' }
                  ]}
                />
              </Grid>
              <TextAreaField
                label="公演メモ（公開データに含まれます）"
                value={draft.performance.notes}
                onChange={(notes) => updatePerformance('notes', notes)}
                rows={3}
                placeholder="出典に基づく短い補足。内部レビュー情報は記録しない"
              />
              <EvidenceEditor
                label="公演枠情報の根拠"
                evidence={draft.performance.evidence ?? []}
                sources={draft.sources}
                onChange={(evidence) => updatePerformance('evidence', evidence)}
              />
            </SectionCard>

            <Box id="performance-costumes" scrollMarginTop="40">
              <SectionCard
                title="公演全体の衣装"
                description="曲ごとの指定がない場合に使う衣装です。対象メンバーが空欄なら全員に適用します。"
              >
                <CostumeEditor
                  assignments={draft.performance.costumes ?? []}
                  costumes={draft.costumes}
                  members={catalog.members}
                  onAssignmentsChange={(costumes, nextCostumes) =>
                    updateDraft((current) => ({
                      ...current,
                      performance: {
                        ...current.performance,
                        costumes,
                        costumeReview: manuallyReviewedCostume(
                          current.performance.costumeReview,
                          costumeConfirmationBasis(
                            costumes,
                            { ...current, costumes: nextCostumes },
                            catalog,
                            '公演全体'
                          )
                        )
                      }
                    }))
                  }
                  onCostumesChange={updateCostumes}
                />
                <EvidenceEditor
                  label="公演全体の衣装の根拠"
                  evidence={(draft.performance.evidence ?? []).filter(
                    (evidence) => evidence.fieldPath === 'costumes'
                  )}
                  sources={draft.sources}
                  onChange={(evidence) =>
                    updatePerformance(
                      'evidence',
                      withCostumeEvidence(draft.performance.evidence, evidence)
                    )
                  }
                />
                <CostumeManualReview
                  review={draft.performance.costumeReview}
                  confirmationBasis={costumeConfirmationBasis(
                    draft.performance.costumes ?? [],
                    draft,
                    catalog,
                    '公演全体'
                  )}
                  onChange={(costumeReview) => updatePerformance('costumeReview', costumeReview)}
                />
              </SectionCard>
            </Box>

            <Box id="performance-participation" scrollMarginTop="40">
              <SectionCard
                title="メンバー参加状況"
                description="発表・予定と実際の参加を分け、参加情報ごとに根拠を登録します。歌唱者は各曲項目で別に指定します。"
              >
                <Text color="fg.muted" fontSize="xs">
                  日付時点の在籍期間で候補を絞っています。期間外の既存記録は残し、要確認として表示します。不明は欠席として集計しません。
                </Text>
                <ParticipationEditor
                  catalog={catalog}
                  draft={draft}
                  onChange={(participation) => updatePerformance('participation', participation)}
                />
              </SectionCard>
            </Box>
          </Stack>
        </Box>

        <styled.details borderColor="board.border" borderTopWidth="1px" pt="2">
          <styled.summary
            cursor="pointer"
            minH="11"
            color="accent.text"
            fontSize="sm"
            fontWeight="semibold"
          >
            変更・公開履歴
          </styled.summary>
          <Stack gap="4" pt="3">
            <SectionCard title="変更内容">
              <styled.details borderColor="board.border" borderTopWidth="1px" pt="2">
                <styled.summary
                  cursor="pointer"
                  display="list-item"
                  minH="10"
                  color="accent.text"
                  fontSize="sm"
                  fontWeight="semibold"
                  listStylePosition="inside"
                >
                  今回の変更内容（{changes.length}件）
                </styled.summary>
                <Box pt="2">
                  {changes.length > 0 ? (
                    <Stack gap="2">
                      {changes.map(({ key, label, before, after }, index) => (
                        <Grid
                          key={key}
                          gap="2"
                          borderColor="board.border"
                          borderTopWidth={index === 0 ? '0' : '1px'}
                          pt="2"
                          columns={{ base: 1, md: 3 }}
                        >
                          <Text fontSize="sm" fontWeight="semibold">
                            {label}
                          </Text>
                          <Stack gap="0.5">
                            <Text color="fg.muted" fontSize="xs">
                              保存時
                            </Text>
                            <Text fontSize="xs" overflowWrap="anywhere" whiteSpace="pre-wrap">
                              {displayValue(before, memberNames)}
                            </Text>
                          </Stack>
                          <Stack gap="0.5">
                            <Text color="fg.muted" fontSize="xs">
                              今回の編集
                            </Text>
                            <Text fontSize="xs" overflowWrap="anywhere" whiteSpace="pre-wrap">
                              {displayValue(after, memberNames)}
                            </Text>
                          </Stack>
                        </Grid>
                      ))}
                    </Stack>
                  ) : (
                    <Text color="fg.muted" fontSize="sm">
                      保存済み内容からの変更はありません。
                    </Text>
                  )}
                </Box>
              </styled.details>
            </SectionCard>

            <styled.details borderColor="board.border" borderTopWidth="1px" pt="2">
              <styled.summary
                cursor="pointer"
                display="list-item"
                minH="10"
                color="accent.text"
                fontSize="sm"
                fontWeight="semibold"
                listStylePosition="inside"
              >
                リビジョン履歴
              </styled.summary>
              <Box pt="3">
                <SectionCard
                  title="リビジョン履歴"
                  description="以前の内容を確認し、復元した場合は新しいリビジョンとして保存します。"
                >
                  {revisionsQuery.isPending ? (
                    <Text color="fg.muted" fontSize="sm">
                      履歴を読み込んでいます。
                    </Text>
                  ) : revisionsQuery.isError ? (
                    <Stack gap="2">
                      <Text color="red.11" fontSize="sm">
                        履歴を読み込めませんでした: {revisionError}
                      </Text>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void revisionsQuery.refetch()}
                      >
                        再読み込み
                      </Button>
                    </Stack>
                  ) : revisionList.length === 0 ? (
                    <Text color="fg.muted" fontSize="sm">
                      リビジョン履歴はありません。
                    </Text>
                  ) : (
                    <Stack gap="2">
                      {revisionList.map((revision) => (
                        <HStack
                          key={revision.revisionId}
                          gap="3"
                          justifyContent="space-between"
                          borderColor="board.border"
                          borderRadius="lg"
                          borderWidth="1px"
                          p="3"
                        >
                          <Stack gap="0.5">
                            <Text fontSize="sm" fontWeight="semibold">
                              #{revision.revisionNumber} ·{' '}
                              {revision.status === 'published'
                                ? '公開中'
                                : revision.status === 'draft'
                                  ? '下書き'
                                  : '非公開'}
                            </Text>
                            <Text color="fg.muted" fontSize="xs">
                              {formatDateTime(revision.createdAt)} · イベント版{' '}
                              {revision.eventVersion}
                            </Text>
                          </Stack>
                          {revision.revisionId !== revisionId ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              loading={working}
                              onClick={() =>
                                restoreRevision(revision.revisionNumber, revision.revisionId)
                              }
                            >
                              <FaRotateLeft />
                              復元
                            </Button>
                          ) : (
                            <PerformanceTag kind="full">現在</PerformanceTag>
                          )}
                        </HStack>
                      ))}
                    </Stack>
                  )}
                </SectionCard>
              </Box>
            </styled.details>
          </Stack>
        </styled.details>
      </Stack>

      <Box id="performance-sources" scrollMarginTop="40">
        <Heading as="h2" fontSize="lg">
          出典
        </Heading>
        <Stack gap="4" pt="3">
          <styled.details>
            <styled.summary cursor="pointer" minH="11" fontSize="sm" fontWeight="semibold">
              登録済みの出典を見る
            </styled.summary>
            <Box pt="2">
              <OriginalEvidence draft={draft} />
            </Box>
          </styled.details>
          <SectionCard
            title="根拠の設定"
            description="イベントと公演枠に紐づける出典を管理します。"
          >
            <EvidenceEditor
              label="イベント情報の根拠"
              evidence={draft.event.evidence}
              sources={draft.sources}
              onChange={(evidence) => updateEvent('evidence', evidence)}
            />
            <EntityPicker
              label="この公演枠の出典"
              options={sourceOptions}
              values={draft.performance.sourceIds}
              onChange={(sourceIds) => updatePerformance('sourceIds', sourceIds)}
              multiple
              placeholder="投稿・公式・Eventernoteを検索"
            />
          </SectionCard>
          <SectionCard
            title="出典ライブラリ"
            description="本人投稿、公式情報、Eventernoteの直接URLを登録します。"
          >
            <SourceLibrary
              sources={draft.sources}
              catalog={catalog}
              relevantSourceIds={relevantSourceIds}
              onAttachSource={(sourceId) =>
                updateDraft((current) => ({
                  ...current,
                  performance: {
                    ...current.performance,
                    sourceIds: [...new Set([...current.performance.sourceIds, sourceId])]
                  }
                }))
              }
              onChange={(sources) => updateDraft((current) => ({ ...current, sources }))}
            />
          </SectionCard>
        </Stack>
      </Box>
    </Stack>
  );
}
