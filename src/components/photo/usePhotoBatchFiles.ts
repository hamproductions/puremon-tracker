import { photoErrorMessage } from './photoError';
import { bromideAspect } from '~/utils/aspect';
import { loadOpenCv } from './documentScanner';
import { cropPhotoCanvas, detectPhotoQuad, type PhotoQuad } from './photoQuad';
import { detectPhotoQuads } from './photoQuadDetection';
import { createBatchPhoto, isPhotoFile } from './photoBatchFactory';
import type { BatchPhoto } from './photoTypes';
import type { PhotoBatchState } from './usePhotoBatchState';

export function usePhotoBatchFiles(state: PhotoBatchState) {
  async function addFiles(files: FileList | File[]) {
    const list = [...files].filter(isPhotoFile);
    if (!list.length) {
      state.setError('画像ファイルを選んでください');
      return;
    }
    const replacing = state.replaceId.current;
    state.replaceId.current = null;
    const used = new Set(
      state.photosRef.current
        .filter((photo) => photo.id !== replacing)
        .map((photo) => photo.targetId)
    );
    const start = Math.max(
      0,
      state.targets.findIndex((target) => target.id === state.startId)
    );
    const available = state.targets.slice(start).filter((target) => !used.has(target.id));
    const next = (
      replacing
        ? list.slice(0, 1)
        : list.sort((a, b) => a.name.localeCompare(b.name, 'ja', { numeric: true }))
    ).map((file, index) => {
      const src = state.objectUrl(file);
      const existing = replacing
        ? state.photosRef.current.find((photo) => photo.id === replacing)
        : undefined;
      return createBatchPhoto(
        file,
        src,
        existing?.targetId ?? available[index]?.id ?? '',
        'multiple',
        replacing ?? crypto.randomUUID()
      );
    });
    state.setPhotos((current) =>
      replacing
        ? current.map((photo) => (photo.id === replacing ? next[0] : photo))
        : [...current, ...next]
    );
    state.setError('');
    state.setPreparing((count) => count + next.length);
    const currentGeneration = state.generation.current;
    const detectorReady = await loadOpenCv().then(
      () => true,
      () => false
    );
    if (!detectorReady)
      state.setError(
        '自動切り抜きを読み込めませんでした。元画像を使用するか、写真を選んで手動で調整してください。'
      );
    for (const photo of next) {
      if (state.generation.current !== currentGeneration) return;
      try {
        const source = await state.getSourceCanvas(photo.src);
        const ratio = source.width / source.height;
        const target = state.targetsById.get(photo.targetId);
        const aspect = target ? bromideAspect(target) : undefined;
        const quad = detectorReady ? await detectPhotoQuad(source, aspect).catch(() => null) : null;
        const preview = quad
          ? state.objectUrl(await cropPhotoCanvas(source, quad, 0, 360, aspect))
          : photo.src;
        if (state.generation.current !== currentGeneration) return;
        state.updatePhoto(photo.id, {
          ratio,
          quad,
          preview,
          mode: quad ? 'corners' : 'none',
          status: 'ready',
          decoded: true
        });
      } catch (cause) {
        if (state.generation.current !== currentGeneration) return;
        state.updatePhoto(photo.id, {
          status: 'error',
          error: photoErrorMessage(cause, '画像を読み込めませんでした')
        });
      }
      state.setPreparing((count) => Math.max(0, count - 1));
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }

  async function splitPhoto(files: FileList | File[]) {
    const file = [...files].find(isPhotoFile);
    if (!file) {
      state.setError('画像ファイルを選んでください');
      return;
    }
    const src = state.objectUrl(file);
    const placeholder = createBatchPhoto(file, src, '', 'split');
    placeholder.mode = 'free';
    state.setPhotos((current) => [...current, placeholder]);
    state.setSelectedId(placeholder.id);
    state.setError('');
    state.setPreparing((count) => count + 1);
    const currentGeneration = state.generation.current;
    const previewUrls: string[] = [];
    try {
      let source: HTMLCanvasElement;
      let quads: PhotoQuad[] = [];
      let ambiguous = false;
      try {
        const result = await detectPhotoQuads(src, [
          ...new Set(state.eligible.map((target) => bromideAspect(target)))
        ]);
        source = result.source;
        quads = result.quads;
        ambiguous = result.ambiguous;
      } catch {
        source = await state.getSourceCanvas(src);
      }
      if (state.generation.current !== currentGeneration) return;
      state.sourceCanvases.current.set(src, source);
      const ratio = source.width / source.height;
      if (ambiguous || quads.length < 2) {
        state.updatePhoto(placeholder.id, {
          ratio,
          preview: src,
          mode: 'free',
          quad: null,
          status: 'ready',
          error: ambiguous
            ? 'カード同士が重なる可能性があるため、自動分割を停止しました。切り抜きを確認してください。'
            : '複数のカードを分離して検出できませんでした。切り抜き位置を手動で選んでください。',
          decoded: true
        });
        return;
      }
      const cards: BatchPhoto[] = [];
      for (const quad of quads) {
        const preview = state.objectUrl(await cropPhotoCanvas(source, quad, 0, 360));
        previewUrls.push(preview);
        cards.push({
          ...createBatchPhoto(file, src, '', 'split'),
          preview,
          ratio,
          quad,
          mode: 'corners' as const,
          status: 'ready' as const,
          decoded: true
        });
      }
      if (state.generation.current !== currentGeneration) return;
      state.setPhotos((current) => [
        ...current.filter((photo) => photo.id !== placeholder.id),
        ...cards
      ]);
      state.setSelectedId(cards[0]?.id ?? null);
    } catch (cause) {
      if (state.generation.current !== currentGeneration) return;
      for (const url of previewUrls) state.revokeObjectUrl(url);
      state.updatePhoto(placeholder.id, {
        status: 'error',
        error: photoErrorMessage(cause, '画像を読み込めませんでした'),
        decoded: false
      });
    } finally {
      state.setPreparing((count) => Math.max(0, count - 1));
    }
  }

  return { addFiles, splitPhoto };
}
