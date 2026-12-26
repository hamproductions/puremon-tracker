import twitterText from 'twitter-text';
import { FaRegCopy, FaRegTrashCan, FaXTwitter } from 'react-icons/fa6';
import { Box, HStack, Stack } from 'styled-system/jsx';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { IconButton } from '~/components/ui/icon-button';
import { Text } from '~/components/ui/text';
import { useToaster } from '~/context/ToasterContext';
import type { Bromide, Catalog, OwnershipMap, TradeListing } from '~/types';
import { copyTextToClipboard, xShareUrl } from '~/utils/share';
import { bromideLabel } from '~/utils/stats';
import { DEFAULT_CONDITIONS, buildTradeText, currentTrade, type TradeFormat } from './tradeText';

interface DraftsPanelProps {
  catalog: Catalog;
  drafts: TradeListing[];
  ownership: OwnershipMap;
  format: TradeFormat;
  onDelete: (id: string) => void;
}

function summarize(catalog: Catalog, bromides: Bromide[]): string {
  const labels = bromides.map((b) => bromideLabel(catalog, b));
  if (labels.length === 0) return '-';
  if (labels.length <= 3) return labels.join('、');
  return `${labels.slice(0, 3).join('、')} 他${labels.length - 3}件`;
}

export function DraftsPanel({ catalog, drafts, ownership, format, onDelete }: DraftsPanelProps) {
  const { toast } = useToaster();

  if (drafts.length === 0) {
    return (
      <Box
        borderColor="board.border"
        borderRadius="xl"
        borderWidth="1px"
        py="6"
        px="4"
        textAlign="center"
        borderStyle="dashed"
      >
        <Text color="fg.muted" fontSize="sm">
          保存した募集はありません。
        </Text>
      </Box>
    );
  }

  const copy = async (text: string) => {
    try {
      await copyTextToClipboard(text);
      toast({ title: 'テキストをコピーしました', type: 'success' });
    } catch {
      toast({ title: 'コピーに失敗しました', type: 'error' });
    }
  };

  return (
    <Stack gap="3">
      {drafts.map((draft) => {
        const { gives, wants } = currentTrade(catalog, draft, ownership);
        const text = buildTradeText(
          {
            catalog,
            gives,
            wants,
            conditions: {
              ...DEFAULT_CONDITIONS,
              method: draft.method ?? DEFAULT_CONDITIONS.method,
              mailNote: draft.mailNote ?? '',
              deadline: draft.deadline ?? '',
              contact: draft.contact ?? '',
              message: draft.note ?? ''
            }
          },
          format
        );
        const finished = gives.length + wants.length === 0;
        const canPost = !finished && twitterText.parseTweet(text).valid;
        return (
          <Stack
            key={draft.id}
            gap="3"
            borderColor="board.border"
            borderRadius="xl"
            borderWidth="1px"
            p="4"
            bgColor="board.panel"
          >
            <HStack gap="2" justifyContent="space-between" alignItems="flex-start">
              <Text color="fg.muted" fontSize="xs" fontVariantNumeric="tabular-nums">
                {new Date(draft.createdAt).toLocaleString('ja-JP', {
                  year: 'numeric',
                  month: 'numeric',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </Text>
              <IconButton
                size="xs"
                variant="ghost"
                aria-label="この募集を削除"
                onClick={() => onDelete(draft.id)}
              >
                <FaRegTrashCan />
              </IconButton>
            </HStack>

            <Stack gap="1.5">
              <HStack gap="2" alignItems="baseline" minW="0">
                <Badge size="sm" variant="solid" flexShrink="0">
                  譲 {gives.length}
                </Badge>
                <Text color="fg.muted" fontSize="xs" truncate>
                  {summarize(
                    catalog,
                    gives.map(({ bromide }) => bromide)
                  )}
                </Text>
              </HStack>
              <HStack gap="2" alignItems="baseline" minW="0">
                <Badge size="sm" variant="subtle" colorPalette="gray" flexShrink="0">
                  求 {wants.length}
                </Badge>
                <Text color="fg.muted" fontSize="xs" truncate>
                  {summarize(catalog, wants)}
                </Text>
              </HStack>
            </Stack>

            <HStack gap="2" flexWrap="wrap">
              <Button size="sm" variant="subtle" disabled={finished} onClick={() => copy(text)}>
                <FaRegCopy />
                現在の所持状況でコピー
              </Button>
              <Button asChild size="sm" variant="ghost" disabled={!canPost}>
                <a
                  href={canPost ? xShareUrl(text) : undefined}
                  target="_blank"
                  rel="noreferrer noopener"
                  aria-disabled={!canPost}
                  onClick={(event) => {
                    if (!canPost) event.preventDefault();
                  }}
                >
                  <FaXTwitter />
                  Xに投稿
                </a>
              </Button>
            </HStack>
            {!canPost ? (
              <Text color="red.10" fontSize="xs">
                {finished
                  ? '現在の所持状況では、出せるダブりも不足もありません。'
                  : '文字数オーバーか、使えない文字があるため投稿できません。'}
              </Text>
            ) : null}
          </Stack>
        );
      })}
    </Stack>
  );
}
