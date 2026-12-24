import type { ReactNode } from 'react';
import { FaMinus, FaPlus, FaXmark } from 'react-icons/fa6';
import { Box, HStack, Stack, styled } from 'styled-system/jsx';
import { Text } from '~/components/ui/text';
import type { Bromide } from '~/types';
import { bromideAspectRatio } from '~/utils/aspect';
import { slotLabel } from '~/utils/stats';
import { GROUP_COLOR } from './MemberBar';
import type { CardSection } from './sections';

function BarButton({
  label,
  disabled,
  bordered = true,
  onClick,
  children
}: {
  label: string;
  disabled?: boolean;
  bordered?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <styled.button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      cursor="pointer"
      display="flex"
      flexShrink="0"
      justifyContent="center"
      alignItems="center"
      borderColor={bordered ? 'board.control' : 'transparent'}
      borderRadius="md"
      borderWidth="1px"
      w="11"
      h="11"
      color={bordered ? 'fg.default' : 'fg.muted'}
      _disabled={{ cursor: 'not-allowed', opacity: 0.4 }}
      _hover={{ bgColor: 'accent.subtle' }}
    >
      {children}
    </styled.button>
  );
}

export function SelectedCardBar({
  section,
  bromide,
  count,
  onCount,
  onClose
}: {
  section: CardSection;
  bromide: Bromide;
  count: number;
  onCount: (count: number) => void;
  onClose: () => void;
}) {
  return (
    <>
      <Box h="16" />
      <HStack
        role="group"
        aria-label="選んだカードの枚数"
        zIndex="25"
        position="fixed"
        left={{ base: '0', lg: '50%' }}
        right={{ base: '0', lg: 'auto' }}
        bottom={{ base: 'calc(3.5rem + 1px + env(safe-area-inset-bottom))', lg: '6' }}
        transform={{ lg: 'translateX(-50%)' }}
        gap="2"
        borderColor="board.border"
        borderTopWidth="1px"
        borderRadius={{ base: '0', lg: 'xl' }}
        w={{ base: 'auto', lg: 'md' }}
        py="2"
        px="4"
        bgColor="board.panelSolid"
        boxShadow={{ base: 'none', lg: 'lg' }}
      >
        {bromide.imageUrl ? (
          <styled.img
            src={bromide.imageUrl}
            alt=""
            style={{ aspectRatio: bromideAspectRatio(bromide) }}
            flexShrink="0"
            objectFit="cover"
            borderRadius="sm"
            h="11"
          />
        ) : (
          <Box
            style={{ backgroundColor: section.member?.color ?? GROUP_COLOR }}
            flexShrink="0"
            borderRadius="full"
            w="3"
            h="3"
          />
        )}
        <Stack flex="1" gap="0" minW="0" lineHeight="1.35">
          <Text fontSize="sm" fontWeight="bold" truncate>
            {section.title}
          </Text>
          <Text color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums" truncate>
            {[bromide.size, slotLabel(bromide)].filter(Boolean).join(' ')}
          </Text>
        </Stack>
        <BarButton label="1枚減らす" disabled={count === 0} onClick={() => onCount(count - 1)}>
          <FaMinus size={12} />
        </BarButton>
        <Text
          aria-live="polite"
          minW="9"
          fontWeight="bold"
          fontVariantNumeric="tabular-nums"
          textAlign="center"
          whiteSpace="nowrap"
        >
          {count}枚
        </Text>
        <BarButton label="1枚増やす" onClick={() => onCount(count + 1)}>
          <FaPlus size={12} />
        </BarButton>
        <BarButton label="閉じる" bordered={false} onClick={onClose}>
          <FaXmark size={14} />
        </BarButton>
      </HStack>
    </>
  );
}
