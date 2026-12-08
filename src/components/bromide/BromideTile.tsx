import { useRef, useState } from 'react';
import { FaCamera, FaCheck, FaMinus, FaPlus, FaTrash, FaXmark } from 'react-icons/fa6';
import { Box, Center, HStack, Stack, styled } from 'styled-system/jsx';
import { Spinner } from '~/components/ui/spinner';
import { Text } from '~/components/ui/text';
import type { Bromide, Member } from '~/types';
import { bromideAspectRatio } from '~/utils/aspect';
import { readableText } from '~/utils/color';
import { slotLabel } from '~/utils/stats';

interface BromideTileProps {
  bromide: Bromide;
  member?: Member | null;
  count: number;
  onToggle?: () => void;
  onSetCount?: (n: number) => void;
  label?: string;
  showStepper?: boolean;
  compact?: boolean;
  size?: 'sm' | 'md';
  adminEdit?: boolean;
  imageEdit?: boolean;
  onPickImage?: (file: File) => void | Promise<void>;
  onRemoveImage?: () => void;
  onEditMember?: () => void;
  onRemoveCard?: () => void;
}

const Img = styled('img');
const StepButton = styled('button');

export function BromideTile({
  bromide,
  member,
  count,
  onToggle,
  onSetCount,
  label,
  showStepper = true,
  compact = false,
  size = 'md',
  adminEdit = false,
  imageEdit = false,
  onPickImage,
  onRemoveImage,
  onEditMember,
  onRemoveCard
}: BromideTileProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const owned = count >= 1;
  const isDup = count >= 2;
  const color = member?.color ?? '#2196f3';
  const ink = readableText(color);
  const who = member ? member.name : bromide.memberId ? '' : '集合';
  const name = `${who ? `${who} ` : ''}${bromide.size ? `${bromide.size} ` : ''}${slotLabel(bromide)}`;
  const sm = size === 'sm';
  const interactive = Boolean(onToggle);
  const editClickable = adminEdit && Boolean(onEditMember);
  const toggleClickable = !adminEdit && interactive;
  const clickable = editClickable || toggleClickable;
  const handleClick = editClickable ? onEditMember : toggleClickable ? onToggle : undefined;
  const stepper = !adminEdit && owned && showStepper && Boolean(onSetCount);
  const hasImg = Boolean(bromide.imageUrl);
  const compactStepper = !adminEdit && showStepper && Boolean(onSetCount);

  if (compact && !adminEdit) {
    return (
      <HStack
        gap="2"
        borderColor={owned ? (member?.color ?? 'accent.default') : 'board.border'}
        borderRadius="lg"
        borderWidth="1px"
        w="full"
        minW="0"
        minH="12"
        p="1"
        bgColor={owned ? 'board.panelSolid' : 'board.missing'}
      >
        {clickable ? (
          <styled.button
            type="button"
            onClick={handleClick}
            aria-label={`${name}・${owned ? '所持' : '未所持'}、${owned ? '未所持に変更' : '所持に追加'}`}
            aria-pressed={owned}
            cursor="pointer"
            display="flex"
            flex="1"
            gap={compactStepper ? '1.5' : '2'}
            alignItems="center"
            minW="0"
            minH="11"
            px={compactStepper ? '1' : '2'}
            textAlign="left"
            _hover={{ bgColor: 'bg.muted' }}
          >
            {member ? (
              <Box
                style={{ backgroundColor: member.color }}
                flexShrink="0"
                borderRadius="full"
                w="2.5"
                h="2.5"
              />
            ) : null}
            <Text flex="1" minW="0" fontSize="xs" fontWeight="bold" truncate>
              {label ?? name}
            </Text>
            {compactStepper ? null : (
              <Text
                flexShrink="0"
                color={owned ? 'accent.text' : 'fg.muted'}
                fontSize="2xs"
                fontWeight="bold"
              >
                {owned ? '所持' : '未所持'}
              </Text>
            )}
          </styled.button>
        ) : (
          <HStack flex="1" gap="2" minW="0" px="2">
            {member ? (
              <Box
                style={{ backgroundColor: member.color }}
                flexShrink="0"
                borderRadius="full"
                w="2.5"
                h="2.5"
              />
            ) : null}
            <Text flex="1" minW="0" fontSize="xs" fontWeight="bold" truncate>
              {label ?? name}
            </Text>
            <Text
              flexShrink="0"
              color={owned ? 'accent.text' : 'fg.muted'}
              fontSize="2xs"
              fontWeight="bold"
            >
              {owned ? '所持' : '未所持'}
            </Text>
            {owned ? (
              <Text aria-label={`所持${count}枚`} color="fg.muted" fontSize="2xs">
                {isDup ? `×${count}` : <FaCheck size={11} />}
              </Text>
            ) : null}
          </HStack>
        )}
        {compactStepper ? (
          <HStack gap="2" flexShrink="0">
            <StepButton
              type="button"
              aria-label={`${name}の所持数を減らす`}
              disabled={count === 0}
              onClick={() => onSetCount?.(Math.max(0, count - 1))}
              cursor={count === 0 ? 'not-allowed' : 'pointer'}
              display="flex"
              justifyContent="center"
              alignItems="center"
              borderColor="board.border"
              borderRadius="md"
              borderWidth="1px"
              minW="11"
              h="11"
              color="fg.default"
              opacity={count === 0 ? 0.45 : 1}
              _hover={count > 0 ? { bgColor: 'bg.muted' } : undefined}
            >
              <FaMinus size={11} />
            </StepButton>
            <Text
              minW="5"
              color="fg.muted"
              fontSize="xs"
              fontVariantNumeric="tabular-nums"
              textAlign="center"
            >
              {count}
            </Text>
            <StepButton
              type="button"
              aria-label={`${name}の所持数を増やす`}
              onClick={() => onSetCount?.(count + 1)}
              cursor="pointer"
              display="flex"
              justifyContent="center"
              alignItems="center"
              borderColor="board.border"
              borderRadius="md"
              borderWidth="1px"
              minW="11"
              h="11"
              color="fg.default"
              _hover={{ bgColor: 'bg.muted' }}
            >
              <FaPlus size={11} />
            </StepButton>
          </HStack>
        ) : null}
      </HStack>
    );
  }

  return (
    <Stack gap="1" w="full" minW="0">
      <Box
        role={clickable ? 'button' : undefined}
        tabIndex={clickable ? 0 : undefined}
        aria-label={
          editClickable
            ? `${name}・メンバーを変更`
            : `${name}${owned ? `・所持${count}枚` : '・未所持'}`
        }
        onClick={handleClick}
        onKeyDown={(e) => {
          if (!clickable || e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleClick?.();
          }
        }}
        style={{
          aspectRatio: bromideAspectRatio(bromide),
          backgroundColor: owned && !hasImg ? color : undefined,
          borderColor: owned || editClickable ? color : undefined
        }}
        cursor={clickable ? 'pointer' : 'default'}
        position="relative"
        borderColor={owned ? undefined : 'board.border'}
        borderRadius={sm ? 'md' : 'lg'}
        borderWidth={editClickable ? '2px' : '1px'}
        w="full"
        bgColor={owned ? undefined : 'board.missing'}
        overflow="hidden"
        transition="background-color 0.12s, border-color 0.12s"
        _hover={clickable ? { borderColor: 'accent.default', bgColor: 'bg.muted' } : undefined}
      >
        {hasImg ? (
          <Img
            src={bromide.imageUrl}
            alt={label ?? ''}
            loading="lazy"
            inset="0"
            position="absolute"
            objectFit="cover"
            w="full"
            h="full"
            filter={owned ? undefined : 'grayscale(1) opacity(0.45)'}
          />
        ) : null}

        {owned && !hasImg ? (
          <Center
            style={{ color: ink, filter: 'drop-shadow(0 1px 1px rgba(0,0,0,0.2))' }}
            inset="0"
            position="absolute"
            pb={stepper ? (sm ? '5' : '7') : '0'}
          >
            {isDup ? (
              <Text textStyle="display" fontSize={sm ? 'lg' : '2xl'} lineHeight="1">
                ×{count}
              </Text>
            ) : (
              <FaCheck size={sm ? 16 : 22} />
            )}
          </Center>
        ) : null}

        {owned && hasImg ? (
          <Center
            style={{ backgroundColor: color, color: ink }}
            position="absolute"
            top="1"
            right="1"
            borderRadius="full"
            minW="5"
            h="5"
            px="1"
            fontSize="2xs"
            fontWeight="bold"
          >
            {isDup ? `×${count}` : <FaCheck size={10} />}
          </Center>
        ) : null}

        {stepper ? (
          <HStack
            style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
            position="absolute"
            left="0"
            right="0"
            bottom="0"
            gap="0"
            justifyContent="space-between"
            alignItems="stretch"
            h={sm ? '5' : '7'}
          >
            <StepButton
              type="button"
              aria-label={`${name}の所持数を減らす`}
              onClick={(e) => {
                e.stopPropagation();
                onSetCount?.(Math.max(0, count - 1));
              }}
              cursor="pointer"
              display="flex"
              flex="1"
              justifyContent="center"
              alignItems="center"
              color="white"
              _hover={{ bgColor: 'rgba(255,255,255,0.2)' }}
            >
              <FaMinus size={sm ? 8 : 10} />
            </StepButton>
            <Text
              display="flex"
              justifyContent="center"
              alignItems="center"
              minW={sm ? '4' : '6'}
              color="white"
              fontSize={sm ? '2xs' : 'xs'}
              fontWeight="bold"
              fontVariantNumeric="tabular-nums"
            >
              {count}
            </Text>
            <StepButton
              type="button"
              aria-label={`${name}の所持数を増やす`}
              onClick={(e) => {
                e.stopPropagation();
                onSetCount?.(count + 1);
              }}
              cursor="pointer"
              display="flex"
              flex="1"
              justifyContent="center"
              alignItems="center"
              color="white"
              _hover={{ bgColor: 'rgba(255,255,255,0.2)' }}
            >
              <FaPlus size={sm ? 8 : 10} />
            </StepButton>
          </HStack>
        ) : null}

        {onPickImage && (!hasImg || imageEdit) ? (
          <>
            <styled.input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                setBusy(true);
                Promise.resolve(onPickImage(f)).finally(() => setBusy(false));
              }}
              display="none"
            />
            <styled.button
              type="button"
              aria-label={`${name}の画像を${hasImg ? '差し替え' : '追加'}`}
              onClick={(e) => {
                e.stopPropagation();
                fileRef.current?.click();
              }}
              disabled={busy}
              style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.3))' }}
              cursor="pointer"
              display="flex"
              zIndex="2"
              position="absolute"
              left="1"
              bottom={stepper ? (sm ? '5' : '7') : '1'}
              gap="1"
              justifyContent="center"
              alignItems="center"
              borderRadius="md"
              minW={sm ? '12' : '10'}
              h={sm ? '8' : '9'}
              px="2"
              color="white"
              fontSize="2xs"
              fontWeight="bold"
              bgColor="rgba(0,0,0,0.45)"
              opacity={0.85}
              _hover={{ bgColor: 'rgba(0,0,0,0.75)', opacity: 1 }}
            >
              <FaCamera size={9} />
              {hasImg ? '差替' : '画像'}
            </styled.button>
          </>
        ) : null}

        {busy ? (
          <Center
            style={{ backgroundColor: 'rgba(0,0,0,0.55)' }}
            zIndex="3"
            inset="0"
            position="absolute"
          >
            <Spinner size="sm" />
          </Center>
        ) : null}

        {imageEdit && hasImg && onRemoveImage ? (
          <styled.button
            type="button"
            aria-label={`${name}の画像を削除`}
            onClick={(e) => {
              e.stopPropagation();
              onRemoveImage();
            }}
            cursor="pointer"
            display="flex"
            position="absolute"
            right="1"
            bottom="1"
            justifyContent="center"
            alignItems="center"
            borderRadius="md"
            w="6"
            h="6"
            color="white"
            bgColor="red.9"
            opacity={0.9}
            _hover={{ bgColor: 'red.10', opacity: 1 }}
          >
            <FaTrash size={10} />
          </styled.button>
        ) : null}

        {adminEdit && onRemoveCard ? (
          <styled.button
            type="button"
            aria-label={`${name}のカードを削除`}
            onClick={(e) => {
              e.stopPropagation();
              onRemoveCard();
            }}
            cursor="pointer"
            display="flex"
            position="absolute"
            top="1"
            right="1"
            justifyContent="center"
            alignItems="center"
            borderRadius="full"
            w="5"
            h="5"
            color="white"
            bgColor="red.9"
            _hover={{ bgColor: 'red.10' }}
          >
            <FaXmark size={11} />
          </styled.button>
        ) : null}
      </Box>

      {label ? (
        <Text maxW="full" color="fg.muted" fontSize="xs" textAlign="center" truncate>
          {label}
        </Text>
      ) : null}
    </Stack>
  );
}
