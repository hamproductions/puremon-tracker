import type { PhotoAddDialogProps } from './photoTypes';
import { usePhotoBatchAssignments } from './usePhotoBatchAssignments';
import { usePhotoBatchCrop } from './usePhotoBatchCrop';
import { usePhotoBatchFiles } from './usePhotoBatchFiles';
import { usePhotoBatchState } from './usePhotoBatchState';
import { usePhotoBatchUpload } from './usePhotoBatchUpload';

export function usePhotoBatchEditor(
  props: Pick<PhotoAddDialogProps, 'catalog' | 'collection' | 'initialTargetId' | 'adminEdit'> & {
    onBusy: (busy: boolean) => void;
    onPending: (pending: boolean) => void;
  }
) {
  const state = usePhotoBatchState(props);
  const files = usePhotoBatchFiles(state);
  const crop = usePhotoBatchCrop(state);
  const assignments = usePhotoBatchAssignments(state);
  const upload = usePhotoBatchUpload(state, crop.imageBlob);
  return { ...state, ...files, ...crop, ...assignments, ...upload };
}
