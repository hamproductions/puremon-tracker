import { FaTableCells, FaUsers } from 'react-icons/fa6';
import { HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Link } from '~/components/ui/link';
import { Panel } from '~/components/ui/panel';
import { ProgressBar, StatLine } from '~/components/bromide/Progress';
import { Switch } from '~/components/ui/switch';
import { Text } from '~/components/ui/text';
import { collectionStats } from '~/utils/stats';
import { toAppUrl } from '~/utils/url';

const GRID_SIZE_PRESETS = [
  { label: '小', value: 84 },
  { label: '中', value: 116 },
  { label: '大', value: 156 }
];

interface CollectionProgressControlsProps {
  collectionId: string;
  stats: ReturnType<typeof collectionStats>;
  mounted: boolean;
  missingOnly: boolean;
  onMissingOnlyChange: (missingOnly: boolean) => void;
  byMember: boolean;
  showByMember: boolean;
  onByMemberChange: (byMember: boolean) => void;
  gridCellMin: number;
  onGridCellMinChange: (gridCellMin: number) => void;
  compact: boolean;
  onCompactChange: (compact: boolean) => void;
  onCopyMissingList: () => void | Promise<void>;
}

export function CollectionProgressControls({
  collectionId,
  stats,
  mounted,
  missingOnly,
  onMissingOnlyChange,
  byMember,
  showByMember,
  onByMemberChange,
  gridCellMin,
  onGridCellMinChange,
  compact,
  onCompactChange,
  onCopyMissingList
}: CollectionProgressControlsProps) {
  return (
    <Panel display="flex" gap="3" flexDirection="column">
      <StatLine stats={stats} mounted={mounted} />
      <ProgressBar percent={mounted ? stats.percent : 0} />
      <HStack gap="2" flexWrap="wrap">
        <Button
          variant="outline"
          disabled={!mounted}
          onClick={() => void onCopyMissingList()}
          minH="11"
        >
          不足リストをコピー
        </Button>
        <Button asChild variant="outline" minH="11">
          <Link
            href={toAppUrl(`/trade?c=${encodeURIComponent(collectionId)}`)}
            color="fg.default"
            _hover={{ textDecoration: 'none' }}
          >
            譲渡テキストを作る
          </Link>
        </Button>
      </HStack>

      <Stack gap="3" borderColor="board.border" borderTopWidth="1px" pt="2.5">
        <HStack gap="3" flexWrap="wrap">
          <Switch
            checked={missingOnly}
            onCheckedChange={(e) => onMissingOnlyChange(e.checked)}
            size="sm"
            minH="11"
          >
            <Text fontSize="sm">未所持のみ表示</Text>
          </Switch>
          {showByMember ? (
            <Switch
              checked={byMember}
              onCheckedChange={(e) => onByMemberChange(e.checked)}
              size="sm"
              minH="11"
            >
              <HStack gap="1.5">
                {byMember ? <FaUsers size={12} /> : <FaTableCells size={12} />}
                <Text fontSize="sm">メンバー別</Text>
              </HStack>
            </Switch>
          ) : null}
        </HStack>
        <HStack gap="2" alignItems="center" flexWrap="wrap">
          <Text fontSize="sm">表示</Text>
          <Button
            variant={compact ? 'solid' : 'outline'}
            aria-pressed={compact}
            onClick={() => onCompactChange(true)}
            minH="11"
          >
            コンパクト
          </Button>
          <Button
            variant={compact ? 'outline' : 'solid'}
            aria-pressed={!compact}
            onClick={() => onCompactChange(false)}
            minH="11"
          >
            写真を表示
          </Button>
        </HStack>
        {compact ? null : (
          <HStack gap="2" alignItems="center" flexWrap="wrap">
            <Text fontSize="sm">カード幅</Text>
            <HStack gap="1" borderRadius="lg" p="1" bgColor="bg.muted">
              {GRID_SIZE_PRESETS.map((preset) => (
                <styled.button
                  key={preset.label}
                  type="button"
                  onClick={() => onGridCellMinChange(preset.value)}
                  aria-pressed={gridCellMin === preset.value}
                  cursor="pointer"
                  borderRadius="md"
                  minW="11"
                  minH="11"
                  py="1"
                  px="2.5"
                  color={gridCellMin === preset.value ? 'accent.fg' : 'fg.muted'}
                  fontSize="xs"
                  fontWeight="bold"
                  bgColor={gridCellMin === preset.value ? 'accent.default' : 'transparent'}
                  _hover={
                    gridCellMin === preset.value
                      ? undefined
                      : { bgColor: 'bg.emphasized', color: 'fg.default' }
                  }
                >
                  {preset.label}
                </styled.button>
              ))}
            </HStack>
            <styled.input
              type="range"
              min={72}
              max={200}
              step={4}
              value={gridCellMin}
              onChange={(e) => onGridCellMinChange(Number(e.target.value))}
              aria-label="カード幅"
              cursor="pointer"
              w={{ base: '120px', md: '160px' }}
              h="11"
              accentColor="accent.default"
            />
            <Text color="fg.muted" fontSize="xs" fontVariantNumeric="tabular-nums">
              {gridCellMin}px
            </Text>
          </HStack>
        )}
      </Stack>
    </Panel>
  );
}
