import { FaArrowUpRightFromSquare, FaEllipsis } from 'react-icons/fa6';
import { HStack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { IconButton } from '~/components/ui/icon-button';
import { Menu } from '~/components/ui/menu';
import { Text } from '~/components/ui/text';

export function EditorToolbar({
  statusText,
  working,
  canSave,
  canPublish,
  publishLabel,
  publicUrl,
  canDiscard,
  canUnpublish,
  onSave,
  onPublish,
  onDiscard,
  onUnpublish
}: {
  statusText: string;
  working: boolean;
  canSave: boolean;
  canPublish: boolean;
  publishLabel: string;
  publicUrl?: string;
  canDiscard: boolean;
  canUnpublish: boolean;
  onSave: () => void;
  onPublish: () => void;
  onDiscard: () => void;
  onUnpublish: () => void;
}) {
  return (
    <HStack
      role="toolbar"
      aria-label="保存と公開"
      gap="2"
      flexShrink={{ md: '0' }}
      justifyContent={{ base: 'space-between', md: 'flex-end' }}
      w={{ base: 'full', md: 'auto' }}
      minW="0"
      flexWrap={{ base: 'wrap', md: 'nowrap' }}
    >
      <Text role="status" color="fg.muted" fontSize="xs" whiteSpace="nowrap">
        {statusText}
      </Text>
      <HStack gap="2" minW="0" flexWrap={{ base: 'wrap', md: 'nowrap' }}>
        <Button type="button" variant="outline" disabled={!canSave || working} onClick={onSave}>
          下書き保存
        </Button>
        <Button type="button" loading={working} disabled={!canPublish} onClick={onPublish}>
          {publishLabel}
        </Button>
        {publicUrl || canDiscard || canUnpublish ? (
          <Menu.Root positioning={{ placement: 'bottom-end' }}>
            <Menu.Trigger asChild>
              <IconButton type="button" variant="ghost" aria-label="その他の操作">
                <FaEllipsis />
              </IconButton>
            </Menu.Trigger>
            <Menu.Positioner>
              <Menu.Content minW="48">
                {publicUrl ? (
                  <Menu.Item value="open" asChild>
                    <styled.a href={publicUrl} target="_blank" rel="noopener noreferrer">
                      公開ページを開く
                      <FaArrowUpRightFromSquare size={11} aria-hidden="true" />
                    </styled.a>
                  </Menu.Item>
                ) : null}
                {canDiscard ? (
                  <Menu.Item value="discard" onClick={onDiscard}>
                    未保存の変更を破棄
                  </Menu.Item>
                ) : null}
                {canUnpublish ? (
                  <Menu.Item value="unpublish" onClick={onUnpublish} color="red.11">
                    公開を取り下げる
                  </Menu.Item>
                ) : null}
              </Menu.Content>
            </Menu.Positioner>
          </Menu.Root>
        ) : null}
      </HStack>
    </HStack>
  );
}
