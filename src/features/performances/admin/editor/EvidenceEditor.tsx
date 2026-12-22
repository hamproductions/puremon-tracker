import { Grid, HStack, Stack } from 'styled-system/jsx';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { sourceUrlIsHttp } from '~/features/performances/format';
import type { PerformanceEvidence, PerformanceSource } from '~/types/performance';
import { EntityPicker } from '../EntityPicker';
import { SelectField, TextAreaField, TextField } from './fields';

export function EvidenceEditor({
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
    const known = new Set(evidence.map((item) => item.sourceId));
    onChange([
      ...evidence.filter((item) => ids.includes(item.sourceId)),
      ...ids
        .filter((id) => !known.has(id))
        .map((id) => ({ sourceId: id, fieldPath: '', quote: '' }))
    ]);
  }
  function updateEvidence(index: number, changes: Partial<PerformanceEvidence>) {
    onChange(evidence.map((item, current) => (current === index ? { ...item, ...changes } : item)));
  }
  return (
    <Stack gap="3">
      <EntityPicker
        label={label}
        options={options}
        values={[...new Set(evidence.map((item) => item.sourceId))]}
        onChange={selectSources}
        multiple
        placeholder="出典名・URLで検索"
        emptyLabel="一致する出典がありません"
      />
      {evidence.map((item, index) => {
        const source = sources.find((candidate) => candidate.id === item.sourceId);
        if (!source) return null;
        const selectedMedia = item.mediaIndex == null ? '' : String(item.mediaIndex);
        return (
          <Stack
            key={`${item.sourceId}-${index}`}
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
                help="「.」区切り、番号は0始まり。"
                value={item.fieldPath ?? ''}
                onChange={(value) => updateEvidence(index, { fieldPath: value })}
                placeholder="entries.0.lengthVariant"
              />
              <SelectField
                label="該当する画像"
                value={selectedMedia}
                onChange={(value) =>
                  updateEvidence(index, {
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
              onChange={(value) => updateEvidence(index, { quote: value })}
              rows={2}
              placeholder="根拠となる箇所を記録"
            />
          </Stack>
        );
      })}
    </Stack>
  );
}
