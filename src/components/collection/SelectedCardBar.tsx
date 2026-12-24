import { useEffect, type ReactNode } from 'react';
import { FaMinus, FaPlus } from 'react-icons/fa6';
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
  onClick,
  children
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <styled.button
      type="button"
      aria-label={label}
      aria-disabled={disabled}
      onClick={disabled ? undefined : onClick}
      cursor={disabled ? 'not-allowed' : 'pointer'}
      display="flex"
      gap="1"
      flexShrink="0"
      justifyContent="center"
      alignItems="center"
      borderColor="board.control"
      borderRadius="md"
      borderWidth="1px"
      minW="11"
      h="11"
      px="2"
      color="fg.default"
      fontSize="sm"
      fontWeight="semibold"
      opacity={disabled ? 0.4 : 1}
      whiteSpace="nowrap"
      _hover={disabled ? undefined : { bgColor: 'accent.subtle' }}
    >
      {children}
    </styled.button>
  );
}

function ButtonWord({ children }: { children: ReactNode }) {
  return (
    <styled.span css={{ display: 'none', '@media (min-width: 360px)': { display: 'inline' } }}>
      {children}
    </styled.span>
  );
}

export function SelectedCardBar({
  selected,
  count,
  onCount
}: {
  selected?: { section: CardSection; bromide: Bromide };
  count: number;
  onCount: (count: number) => void;
}) {
  useEffect(() => {
    document.documentElement.style.setProperty('--page-bar', '3.75rem');
    return () => {
      document.documentElement.style.removeProperty('--page-bar');
    };
  }, []);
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
        minH="3.75rem"
        py="2"
        px="4"
        bgColor="board.panelSolid"
        boxShadow={{ base: 'none', lg: 'lg' }}
      >
        {selected ? (
          <SelectedCard {...selected} count={count} onCount={onCount} />
        ) : (
          <Text fontSize="sm">カードをタップして追加・削除</Text>
        )}
      </HStack>
    </>
  );
}

function SelectedCard({
  section,
  bromide,
  count,
  onCount
}: {
  section: CardSection;
  bromide: Bromide;
  count: number;
  onCount: (count: number) => void;
}) {
  return (
    <>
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
      <BarButton
        label={count > 1 ? '1枚減らす' : '所持カードから削除'}
        disabled={count === 0}
        onClick={() => onCount(count - 1)}
      >
        <FaMinus size={12} />
        <ButtonWord>{count > 1 ? '減らす' : '削除'}</ButtonWord>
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
      <BarButton
        label={count > 0 ? '1枚増やす' : '所持カードに追加'}
        onClick={() => onCount(count + 1)}
      >
        <FaPlus size={12} />
        <ButtonWord>{count > 0 ? '増やす' : '追加'}</ButtonWord>
      </BarButton>
    </>
  );
}
