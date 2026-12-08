import { useRef } from 'react';
import Cropper from 'react-easy-crop';
import { Box, Center, HStack, Stack, styled } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Text } from '~/components/ui/text';
import { CROP_MODES, cropModeAspect } from './cropModes';
import { fullPhotoQuad } from './photoQuad';
import type { BatchPhoto, PhotoOption } from './photoTypes';
import { PhotoSelect } from './PhotoSelect';

export function PhotoBatchCropEditor({
  photo,
  index,
  count,
  targetOptions,
  applying,
  onPrevious,
  onNext,
  onModeChange,
  onCropChange,
  onZoomChange,
  onCropComplete,
  onCornerChange,
  onRedetect,
  onRotate,
  onReplace,
  onApply,
  onTargetChange,
  onAssignAndAdvance,
  onAddAnother
}: {
  photo: BatchPhoto | undefined;
  index: number;
  count: number;
  targetOptions: PhotoOption[];
  applying: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onModeChange: (mode: BatchPhoto['mode']) => void;
  onCropChange: (crop: { x: number; y: number }) => void;
  onZoomChange: (zoom: number) => void;
  onCropComplete: (area: { x: number; y: number; width: number; height: number }) => void;
  onCornerChange: (index: number, x: number, y: number) => void;
  onRedetect: () => void;
  onRotate: () => void;
  onReplace: () => void;
  onApply: () => void;
  onTargetChange: (targetId: string) => void;
  onAssignAndAdvance: () => void;
  onAddAnother: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  if (!photo) return null;

  return (
    <Stack gap="3" borderColor="board.border" borderRadius="lg" borderWidth="1px" minW="0" p="4">
      <HStack gap="2" justifyContent="space-between" flexWrap="wrap">
        <Text minW="0" fontWeight="semibold" overflowWrap="anywhere">
          {index + 1} / {count} · {photo.file.name}
        </Text>
        <HStack gap="2">
          <Button
            type="button"
            variant="outline"
            disabled={index === 0}
            onClick={onPrevious}
            minH="11"
          >
            前へ
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={index === count - 1}
            onClick={onNext}
            minH="11"
          >
            次へ
          </Button>
        </HStack>
      </HStack>
      {photo.origin === 'split' ? (
        <PhotoSelect
          label="登録先"
          value={photo.targetId}
          options={[{ value: '', label: '登録先を選択' }, ...targetOptions]}
          onChange={onTargetChange}
        />
      ) : null}
      <PhotoSelect
        label="切り抜き"
        value={photo.mode}
        options={[
          { value: 'corners', label: '四隅を合わせる（傾き補正）' },
          ...CROP_MODES.filter((mode) => photo.origin !== 'split' || mode.value !== 'none').map(
            (mode) => ({ value: mode.value, label: mode.label })
          )
        ]}
        onChange={(mode) => onModeChange(mode as BatchPhoto['mode'])}
      />
      {photo.mode === 'corners' || photo.mode === 'none' ? (
        <Center minH="40" py="5" px="5" bgColor="board.canvas">
          <Box
            ref={stage}
            style={{
              aspectRatio: photo.ratio,
              width: `min(100%, ${50 * photo.ratio}dvh)`
            }}
            position="relative"
          >
            <styled.img
              src={photo.src}
              alt="四隅を調整する元画像"
              draggable={false}
              display="block"
              w="full"
              h="full"
            />
            {photo.mode === 'corners' ? (
              <>
                <svg
                  viewBox="0 0 1000 1000"
                  preserveAspectRatio="none"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    pointerEvents: 'none'
                  }}
                >
                  <polygon
                    points={(photo.quad ?? fullPhotoQuad())
                      .map((point) => `${point.x * 1000},${point.y * 1000}`)
                      .join(' ')}
                    fill="rgba(0,120,255,0.08)"
                    stroke="var(--colors-accent-default)"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                {(photo.quad ?? fullPhotoQuad()).map((point, cornerIndex) => (
                  <styled.button
                    key={cornerIndex}
                    type="button"
                    aria-label={`${['左上', '右上', '右下', '左下'][cornerIndex]}の角`}
                    style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
                    onPointerDown={(event) =>
                      event.currentTarget.setPointerCapture(event.pointerId)
                    }
                    onPointerMove={(event) => {
                      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                      const bounds = stage.current?.getBoundingClientRect();
                      if (bounds)
                        onCornerChange(
                          cornerIndex,
                          (event.clientX - bounds.left) / bounds.width,
                          (event.clientY - bounds.top) / bounds.height
                        );
                    }}
                    onKeyDown={(event) => {
                      const offsets: Record<string, [number, number]> = {
                        ArrowLeft: [-0.005, 0],
                        ArrowRight: [0.005, 0],
                        ArrowUp: [0, -0.005],
                        ArrowDown: [0, 0.005]
                      };
                      const offset = offsets[event.key];
                      if (offset) {
                        event.preventDefault();
                        onCornerChange(cornerIndex, point.x + offset[0], point.y + offset[1]);
                      }
                    }}
                    cursor="move"
                    display="flex"
                    position="absolute"
                    transform="translate(-50%, -50%)"
                    justifyContent="center"
                    alignItems="center"
                    w="11"
                    h="11"
                    bgColor="transparent"
                    touchAction="none"
                  >
                    <Box
                      borderColor="white"
                      borderRadius="full"
                      borderWidth="2px"
                      w="4"
                      h="4"
                      bgColor="accent.default"
                    />
                  </styled.button>
                ))}
              </>
            ) : null}
          </Box>
        </Center>
      ) : (
        <Box position="relative" minH="80" bgColor="board.canvas">
          <Cropper
            key={photo.id}
            image={photo.src}
            crop={photo.crop}
            aspect={cropModeAspect(photo.mode)}
            restrictPosition={false}
            onCropChange={onCropChange}
            onZoomChange={onZoomChange}
            onCropComplete={(_, area) => onCropComplete(area)}
            zoom={photo.zoom}
          />
        </Box>
      )}
      {photo.mode !== 'corners' && photo.mode !== 'none' ? (
        <Input
          type="range"
          aria-label="ズーム"
          min="1"
          max="5"
          step="0.01"
          value={photo.zoom}
          onChange={(event) => onZoomChange(Number(event.target.value))}
        />
      ) : null}
      <HStack gap="2" justifyContent="space-between" flexWrap="wrap">
        <HStack gap="2" flexWrap="wrap">
          <Button type="button" variant="outline" loading={applying} onClick={onRedetect} minH="11">
            外枠を自動検出し直す
          </Button>
          <Button type="button" variant="outline" onClick={onRotate} minH="11">
            90度回転 · {photo.rotation * 90}°
          </Button>
          <Button type="button" variant="outline" onClick={onReplace} minH="11">
            画像を差し替え
          </Button>
        </HStack>
        <HStack gap="2" flexWrap="wrap">
          {photo.origin === 'split' ? (
            <>
              <Button type="button" variant="outline" onClick={onAddAnother} minH="11">
                同じ写真からもう1枚
              </Button>
              <Button type="button" onClick={onAssignAndAdvance} minH="11">
                割り当てて次へ
              </Button>
            </>
          ) : null}
          <Button type="button" loading={applying} onClick={onApply} minH="11">
            調整を適用して一覧へ
          </Button>
        </HStack>
      </HStack>
    </Stack>
  );
}
