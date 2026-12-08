import { photoErrorMessage } from './photoError';
import { createBatchPhoto } from './photoBatchFactory';
import type { PhotoBatchState } from './usePhotoBatchState';

export function usePhotoBatchAssignments(state: PhotoBatchState) {
  function assignInOrder() {
    const used = new Set(
      state.photos.filter((photo) => photo.status === 'saved').map((photo) => photo.targetId)
    );
    const start = Math.max(
      0,
      state.targets.findIndex((target) => target.id === state.startId)
    );
    const available = state.targets.slice(start).filter((target) => !used.has(target.id));
    const assignments = new Map(
      state.pending.map((photo, index) => [photo.id, available[index]?.id ?? ''])
    );
    state.setPhotos((current) =>
      current.map((photo) => {
        if (photo.status === 'saved') return photo;
        const targetId = assignments.get(photo.id) ?? '';
        return photo.targetId === targetId ? photo : { ...photo, targetId, uploadedUrl: undefined };
      })
    );
  }

  function assignAndAdvance() {
    const selected = state.selected;
    if (!selected || selected.origin !== 'split') return;
    const reserved = new Set(
      state.photos
        .filter((photo) => photo.id !== selected.id && photo.targetId)
        .map((photo) => photo.targetId)
    );
    let targetId = selected.targetId;
    if (!targetId) {
      const start = Math.max(
        0,
        state.targets.findIndex((target) => target.id === state.startId)
      );
      targetId = state.targets.slice(start).find((target) => !reserved.has(target.id))?.id ?? '';
    }
    if (!targetId || reserved.has(targetId)) {
      state.setError(
        '割り当てできる登録先がありません。登録先を選ぶか、開始位置を変更してください。'
      );
      return;
    }
    state.updatePhoto(selected.id, { targetId, uploadedUrl: undefined });
    state.setError('');
    const next = state.photos.find(
      (photo) =>
        photo.id !== selected.id &&
        photo.src === selected.src &&
        photo.origin === 'split' &&
        photo.status !== 'saved' &&
        !photo.targetId
    );
    state.setSelectedId(next?.id ?? null);
  }

  async function addAnother() {
    const selected = state.selected;
    if (!selected || selected.origin !== 'split') return;
    try {
      const source = await state.getSourceCanvas(selected.src);
      const next = {
        ...createBatchPhoto(selected.file, selected.src, '', 'split'),
        ratio: source.width / source.height,
        mode: 'free' as const,
        status: 'ready' as const,
        decoded: true
      };
      state.setPhotos((current) => [...current, next]);
      state.setSelectedId(next.id);
      state.setError('');
    } catch (cause) {
      state.setError(photoErrorMessage(cause, '画像を読み込めませんでした'));
    }
  }

  function excludePhoto(id: string) {
    const index = state.photos.findIndex((photo) => photo.id === id);
    const remaining = state.photos.filter((photo) => photo.id !== id);
    state.setPhotos(remaining);
    if (state.selectedId === id)
      state.setSelectedId(remaining[Math.min(index, remaining.length - 1)]?.id ?? null);
  }

  return { assignInOrder, assignAndAdvance, addAnother, excludePhoto };
}
