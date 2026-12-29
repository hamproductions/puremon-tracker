import { photoErrorMessage } from './photoError';
import { catalogActions } from '~/hooks/useCatalog';
import { deleteBromideImage, uploadBromideImage } from '~/lib/storage';
import { createImageSubmission, saveImageSubmissions } from '~/lib/submissions';
import type { BatchPhoto } from './photoTypes';
import type { PhotoBatchState } from './usePhotoBatchState';

export function usePhotoBatchUpload(
  state: PhotoBatchState,
  imageBlob: (photo: BatchPhoto) => Promise<Blob>
) {
  async function uploadBatch() {
    const profile = state.profile;
    if (!profile) {
      state.setError('ログインしてください');
      return;
    }
    if (state.invalidTargets || state.detectingCount || state.invalidImages || state.invalidCrops)
      return;
    state.setWorking(true);
    state.setError('');
    state.cancelled.current = false;
    const completed: { photo: BatchPhoto; url: string }[] = [];
    for (const photo of state.pending) {
      if (state.cancelled.current) break;
      state.updatePhoto(photo.id, { status: 'uploading', error: '' });
      try {
        const url =
          photo.uploadedUrl ??
          (
            await uploadBromideImage(
              new File([await imageBlob(photo)], `${photo.targetId}.jpg`, { type: 'image/jpeg' }),
              photo.targetId
            )
          ).url;
        state.updatePhoto(photo.id, { uploadedUrl: url });
        completed.push({ photo, url });
      } catch (cause) {
        state.updatePhoto(photo.id, {
          status: 'error',
          error: photoErrorMessage(
            cause,
            state.adminEdit
              ? '画像の登録に失敗しました。もう一度お試しください。'
              : '画像の投稿に失敗しました。もう一度お試しください。'
          )
        });
      }
    }
    if (completed.length) {
      try {
        let waiting: string[] = [];
        if (state.adminEdit)
          await catalogActions.setBromideImages(
            Object.fromEntries(completed.map(({ photo, url }) => [photo.targetId, url]))
          );
        else
          waiting = await saveImageSubmissions(
            completed.map(({ photo, url }) =>
              createImageSubmission({
                bromideId: photo.targetId,
                imageUrl: url,
                profile,
                id: photo.id
              })
            )
          );
        if (waiting.length)
          state.setError(`${waiting.length}枚は、前に送った写真が確認待ちのため送っていません。`);
        for (const { photo, url } of completed) {
          if (waiting.includes(photo.targetId)) {
            state.updatePhoto(photo.id, {
              status: 'error',
              error: 'このカードには確認待ちの写真があります。',
              uploadedUrl: undefined
            });
            await deleteBromideImage(url).catch(() => undefined);
            continue;
          }
          state.updatePhoto(photo.id, { status: 'saved', uploadedUrl: url });
          const previous = state.targetsById.get(photo.targetId)?.imageUrl;
          if (state.adminEdit && previous && previous !== url)
            await deleteBromideImage(previous).catch(() => undefined);
        }
      } catch (cause) {
        const message = photoErrorMessage(
          cause,
          state.adminEdit ? '登録内容を保存できませんでした' : '投稿内容を保存できませんでした'
        );
        for (const { photo } of completed)
          state.updatePhoto(photo.id, { status: 'error', error: message });
        state.setError(message);
      }
    }
    state.setWorking(false);
  }

  return {
    uploadBatch,
    cancelUpload() {
      state.cancelled.current = true;
    }
  };
}
