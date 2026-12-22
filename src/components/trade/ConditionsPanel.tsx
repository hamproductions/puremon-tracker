import { Grid, Stack } from 'styled-system/jsx';
import { LabeledField } from '~/components/ui/labeled-field';
import { Input } from '~/components/ui/input';
import { SegmentGroup } from '~/components/ui/segment-group';
import { Text } from '~/components/ui/text';
import { Textarea } from '~/components/ui/textarea';
import type { TradeConditions, TradeMethod } from './tradeText';

const METHOD_ITEMS: { value: TradeMethod; label: string }[] = [
  { value: 'mail', label: '郵送' },
  { value: 'handover', label: '手渡し' },
  { value: 'either', label: 'どちらでも' }
];

interface ConditionsPanelProps {
  value: TradeConditions;
  onChange: (next: TradeConditions) => void;
}

export function ConditionsPanel({ value, onChange }: ConditionsPanelProps) {
  const patch = (p: Partial<TradeConditions>) => onChange({ ...value, ...p });

  return (
    <Stack gap="4">
      <Stack gap="1.5">
        <Text fontSize="sm" fontWeight="semibold">
          譲渡方法
        </Text>
        <SegmentGroup.Root
          value={value.method}
          onValueChange={(e) => patch({ method: e.value as TradeMethod })}
          orientation="horizontal"
          size="sm"
          aria-label="譲渡方法"
        >
          <SegmentGroup.Indicator />
          {METHOD_ITEMS.map((item) => (
            <SegmentGroup.Item key={item.value} value={item.value}>
              <SegmentGroup.ItemText>{item.label}</SegmentGroup.ItemText>
              <SegmentGroup.ItemControl />
              <SegmentGroup.ItemHiddenInput />
            </SegmentGroup.Item>
          ))}
        </SegmentGroup.Root>
      </Stack>

      <Grid gap="3" columns={{ base: 1, sm: 2 }}>
        <LabeledField label="郵送条件">
          {(id) => (
            <Input
              id={id}
              value={value.mailNote}
              onChange={(e) => patch({ mailNote: e.target.value })}
              placeholder="例：送料は各自負担"
              disabled={value.method === 'handover'}
            />
          )}
        </LabeledField>
        <LabeledField label="〆切">
          {(id) => (
            <Input
              id={id}
              value={value.deadline}
              onChange={(e) => patch({ deadline: e.target.value })}
              placeholder="6/30 / 急ぎません"
            />
          )}
        </LabeledField>
      </Grid>

      <LabeledField label="連絡先">
        {(id) => (
          <Input
            id={id}
            value={value.contact}
            onChange={(e) => patch({ contact: e.target.value })}
            placeholder="@your_handle"
          />
        )}
      </LabeledField>

      <LabeledField label="ひとこと">
        {(id) => (
          <Textarea
            id={id}
            value={value.message}
            onChange={(e) => patch({ message: e.target.value })}
            placeholder="例：お気軽にお声がけください"
            rows={2}
            outline="none"
            borderColor="border.default"
            borderRadius="l2"
            borderWidth="1px"
            py="2"
            px="3"
            color="fg.default"
            fontSize="sm"
            lineHeight="1.4"
            bgColor="bg.default"
            resize="vertical"
            _placeholder={{ color: 'fg.muted' }}
            _focusVisible={{ borderColor: 'border.emphasized' }}
          />
        )}
      </LabeledField>
    </Stack>
  );
}
