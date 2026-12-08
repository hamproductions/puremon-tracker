import { photoErrorMessage } from './photoError';
import { bromideAspect } from '~/utils/aspect';
import { getCroppedBlob } from './cropImage';
import {
  cropPhotoCanvas,
  cropPhotoQuad,
  detectPhotoQuad,
  fullPhotoQuad,
  type PhotoPoint,
  type PhotoQuad
} from './photoQuad';
import { detectPhotoQuads } from './photoQuadDetection';
import type { BatchPhoto } from './photoTypes';
import type { PhotoBatchState } from './usePhotoBatchState';

function quadCenter(quad: PhotoQuad): PhotoPoint {
  return quad.reduce(
    (center, point) => ({ x: center.x + point.x / 4, y: center.y + point.y / 4 }),
    { x: 0, y: 0 }
  );
}

export function usePhotoBatchCrop(state: PhotoBatchState) {
  function updateCorner(index: number, x: number, y: number) {
    const selected = state.selected;
    if (!selected) return;
    const quad = [...(selected.quad ?? fullPhotoQuad())] as PhotoQuad;
    quad[index] = { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
    state.updatePhoto(selected.id, { quad, mode: 'corners', uploadedUrl: undefined });
  }

  async function redetect() {
    const selected = state.selected;
    if (!selected) return;
    state.setApplying(true);
    state.setError('');
    try {
      const source = await state.getSourceCanvas(selected.src);
      const target = state.targetsById.get(selected.targetId);
      const aspect = target ? bromideAspect(target) : undefined;
      let quad: PhotoQuad | null;
      if (selected.origin === 'split') {
        const result = await detectPhotoQuads(source, [
          ...new Set(state.eligible.map((item) => bromideAspect(item)))
        ]);
        if (result.ambiguous || !result.quads.length)
          throw new Error('外枠を1つに絞れませんでした。四隅を調整してください。');
        if (!selected.quad && result.quads.length !== 1)
          throw new Error('複数の候補が見つかりました。手動で切り抜いてください。');
        const center = selected.quad ? quadCenter(selected.quad) : undefined;
        quad = [...result.quads].sort((a, b) => {
          if (!center) return 0;
          const aCenter = quadCenter(a);
          const bCenter = quadCenter(b);
          return (
            Math.hypot(aCenter.x - center.x, aCenter.y - center.y) -
            Math.hypot(bCenter.x - center.x, bCenter.y - center.y)
          );
        })[0];
      } else {
        quad = await detectPhotoQuad(source, aspect);
      }
      if (!quad)
        throw new Error('外枠を検出できませんでした。四隅を調整するか、元画像を使用してください。');
      const preview = state.objectUrl(
        await cropPhotoCanvas(source, quad, selected.rotation, 360, aspect)
      );
      state.updatePhoto(selected.id, {
        quad,
        mode: 'corners',
        preview,
        uploadedUrl: undefined,
        error: ''
      });
    } catch (cause) {
      state.setError(photoErrorMessage(cause, '外枠を検出できませんでした'));
    } finally {
      state.setApplying(false);
    }
  }

  async function imageBlob(photo: BatchPhoto, preview = false) {
    if (photo.origin === 'split' && photo.mode === 'none')
      throw new Error('切り抜き範囲を選んでください');
    if (photo.mode === 'none' && !photo.rotation) return photo.file;
    if (photo.mode !== 'corners' && photo.mode !== 'none') {
      if (!photo.area) throw new Error('切り抜き範囲を調整してください');
      const crop = await getCroppedBlob(photo.src, photo.area);
      return photo.rotation
        ? cropPhotoQuad(state.objectUrl(crop), null, photo.rotation, preview ? 360 : 2400)
        : crop;
    }
    const target = state.targetsById.get(photo.targetId);
    const source = await state.getSourceCanvas(photo.src);
    return cropPhotoCanvas(
      source,
      photo.mode === 'corners' ? photo.quad : null,
      photo.rotation,
      preview ? 360 : 2400,
      target ? bromideAspect(target) : undefined
    );
  }

  async function applyAdjustment() {
    const selected = state.selected;
    if (!selected) return;
    state.setApplying(true);
    state.setError('');
    try {
      state.updatePhoto(selected.id, {
        preview: state.objectUrl(await imageBlob(selected, true)),
        status: 'ready',
        error: '',
        uploadedUrl: undefined
      });
      state.setSelectedId((current) => (current === selected.id ? null : current));
    } catch (cause) {
      state.setError(photoErrorMessage(cause, '切り抜きに失敗しました'));
    } finally {
      state.setApplying(false);
    }
  }

  return { updateCorner, redetect, imageBlob, applyAdjustment };
}
