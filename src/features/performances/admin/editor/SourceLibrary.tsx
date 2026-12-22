import { useEffect, useState } from 'react';
import { FaPlus, FaTrashCan } from 'react-icons/fa6';
import { Box, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Text } from '~/components/ui/text';
import { PerformanceState } from '~/features/performances/components';
import { sourceUrlIsHttp } from '~/features/performances/format';
import type { PerformanceCatalog, PerformanceSource } from '~/types/performance';
import { SOURCE_KIND_LABELS } from '../draftChangeLabels';
import { EntityPicker, type EntityOption } from '../EntityPicker';
import { SelectField, TextAreaField, TextField } from './fields';
import { SourceReference } from './SourceReference';

export function SourceLibrary({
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
      {selectedSources.length === 0 ? <PerformanceState title="表示中の出典はありません" /> : null}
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
        placeholder="根拠の概要"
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
