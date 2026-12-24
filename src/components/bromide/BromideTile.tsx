import { useRef, useState } from 'react';
import { FaCamera, FaCheck, FaTrash, FaXmark } from 'react-icons/fa6';
import { Box, Center, Stack, styled } from 'styled-system/jsx';
import { token } from 'styled-system/tokens';
import { Spinner } from '~/components/ui/spinner';
import { Text } from '~/components/ui/text';
import type { Bromide, Member } from '~/types';
import { bromideAspectRatio } from '~/utils/aspect';
import { readableText } from '~/utils/color';
import { countWithKeys } from '~/utils/countKeys';
import { slotLabel } from '~/utils/stats';

interface BromideTileProps {
  bromide: Bromide;
  member?: Member | null;
  count: number;
  selected?: boolean;
  onTap?: () => void;
  onCount?: (count: number) => void;
  label?: string;
  size?: 'sm' | 'md';
  adminEdit?: boolean;
  imageEdit?: boolean;
  onPickImage?: (file: File) => void | Promise<void>;
  onRemoveImage?: () => void;
  onEditMember?: () => void;
  onRemoveCard?: () => void;
}

const Img = styled('img');

export function BromideTile({
  bromide,
  member,
  count,
  selected = false,
  onTap,
  onCount,
  label,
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
  const color = member?.color ?? token.var('colors.accent.default');
  const ink = member ? readableText(member.color) : token.var('colors.accent.fg');
  const who = member ? member.name : bromide.memberId ? '' : '集合';
  const name = `${who ? `${who} ` : ''}${bromide.size ? `${bromide.size} ` : ''}${slotLabel(bromide)}`;
  const sm = size === 'sm';
  const editClickable = adminEdit && Boolean(onEditMember);
  const clickable = editClickable || (!adminEdit && Boolean(onTap));
  const activate = editClickable ? onEditMember : onTap;
  const hasImg = Boolean(bromide.imageUrl);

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
        aria-current={selected || undefined}
        onClick={clickable ? activate : undefined}
        aria-keyshortcuts={onCount && !adminEdit ? '+ -' : undefined}
        onKeyDown={(e) => {
          if (!clickable || e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            activate?.();
          } else if (onCount && !adminEdit) countWithKeys(e, count, onCount);
        }}
        style={{
          aspectRatio: bromideAspectRatio(bromide),
          backgroundColor: owned && !hasImg ? color : undefined,
          borderColor: owned || editClickable ? color : undefined
        }}
        cursor={clickable ? 'pointer' : 'default'}
        position="relative"
        outline={selected ? '2px solid' : undefined}
        borderColor={owned ? undefined : 'board.control'}
        outlineOffset="2px"
        borderRadius={sm ? 'md' : 'lg'}
        borderWidth={editClickable ? '2px' : '1px'}
        w="full"
        outlineColor="fg.default"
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
              bottom="1"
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
