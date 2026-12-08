import { useState } from 'react';
import { Stack, styled } from 'styled-system/jsx';
import { Dialog } from '~/components/ui/dialog';
import { Text } from '~/components/ui/text';
import { PhotoBatchControls } from './PhotoBatchControls';
import { PhotoBatchCropEditor } from './PhotoBatchCropEditor';
import { PhotoBatchFooter } from './PhotoBatchFooter';
import { PhotoBatchHeader } from './PhotoBatchHeader';
import { PhotoBatchList } from './PhotoBatchList';
import { fullPhotoQuad } from './photoQuad';
import type { PhotoAddDialogProps } from './photoTypes';
import { usePhotoBatchEditor } from './usePhotoBatchEditor';

export function PhotoAddDialog(props: PhotoAddDialogProps) {
  const [busy, setBusy] = useState(false);
  const [hasPending, setHasPending] = useState(false);
  function changeOpen(open: boolean) {
    if (!open && busy) return;
    if (
      !open &&
      hasPending &&
      !window.confirm(
        props.adminEdit
          ? '未登録の写真を破棄して閉じますか？'
          : '未投稿の写真を破棄して閉じますか？'
      )
    )
      return;
    props.onOpenChange(open);
  }

  return (
    <Dialog.Root
      open={props.open}
      onOpenChange={(event) => changeOpen(event.open)}
      lazyMount
      unmountOnExit
    >
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content
          display="flex"
          flexDirection="column"
          w="full"
          minW="0"
          maxW={{ base: '96vw', md: '1100px' }}
          maxH="94dvh"
          p="0"
          bgColor="board.panelSolid"
          overflow="hidden"
        >
          <PhotoBatchEditor
            {...props}
            onClose={() => changeOpen(false)}
            onBusy={setBusy}
            onPending={setHasPending}
          />
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}

function PhotoBatchEditor({
  catalog,
  collection,
  initialTargetId,
  adminEdit = false,
  onClose,
  onBusy,
  onPending
}: PhotoAddDialogProps & {
  onClose: () => void;
  onBusy: (busy: boolean) => void;
  onPending: (pending: boolean) => void;
}) {
  const editor = usePhotoBatchEditor({
    catalog,
    collection,
    initialTargetId,
    adminEdit,
    onBusy,
    onPending
  });
  const disabled = editor.working || editor.preparing > 0;

  return (
    <>
      <PhotoBatchHeader collection={collection} disabled={disabled} onClose={onClose} />
      <Stack flex="1" gap="4" minW="0" minH="0" p="4" overflowY="auto">
        <PhotoBatchControls
          catalog={catalog}
          collection={collection}
          allTargets={editor.allTargets}
          targets={editor.targets}
          size={editor.size}
          memberId={editor.memberId}
          missingOnly={editor.missingOnly}
          startId={editor.startId}
          pendingCount={editor.pending.length}
          disabled={disabled}
          adminEdit={adminEdit}
          onSizeChange={editor.setSize}
          onMemberChange={editor.setMemberId}
          onMissingChange={editor.setMissingOnly}
          onStartChange={editor.setStartId}
          onAssignInOrder={editor.assignInOrder}
          onChooseMultiple={editor.openMultiple}
          onChooseSplit={editor.openSplit}
          onDropFiles={(files) => void editor.addFiles(files)}
        />
        <styled.input
          ref={editor.fileInput}
          type="file"
          accept="image/*"
          multiple
          aria-label="写真を複数選ぶ"
          onChange={(event) => {
            if (event.target.files) void editor.addFiles(event.target.files);
            event.target.value = '';
          }}
          display="none"
        />
        <styled.input
          ref={editor.splitInput}
          type="file"
          accept="image/*"
          aria-label="1枚から切り出す"
          onChange={(event) => {
            if (event.target.files) void editor.splitPhoto(event.target.files);
            event.target.value = '';
          }}
          display="none"
        />
        {!editor.targets.length && !editor.photos.length ? (
          <Text role="status">
            この条件に登録できる枠はありません。サイズ・メンバー・登録対象を変更してください。
          </Text>
        ) : null}
        {editor.error ? (
          <Text role="alert" color="red.11" overflowWrap="anywhere">
            {editor.error}
          </Text>
        ) : null}
        {editor.preparing > 0 ? (
          <Text role="status">
            自動切り抜き {editor.photos.length - editor.detectingCount} / {editor.photos.length}枚
          </Text>
        ) : null}
        {editor.invalidTargets ? (
          <Text role="alert" color="red.11">
            登録先が未選択、または重複しています。該当する写真の登録先を変更してください。
          </Text>
        ) : null}
        {editor.invalidCrops ? (
          <Text role="alert" color="red.11">
            手動で切り抜いた写真の範囲を確認してください。
          </Text>
        ) : null}
        {editor.selected &&
        editor.selected.status !== 'detecting' &&
        editor.selected.status !== 'saved' &&
        !editor.working ? (
          <PhotoBatchCropEditor
            photo={editor.selected}
            index={editor.selectedIndex}
            count={editor.photos.length}
            targetOptions={editor.targetOptions}
            applying={editor.applying}
            onPrevious={() => editor.setSelectedId(editor.photos[editor.selectedIndex - 1].id)}
            onNext={() => editor.setSelectedId(editor.photos[editor.selectedIndex + 1].id)}
            onModeChange={(mode) =>
              editor.updatePhoto(editor.selected!.id, {
                mode,
                quad:
                  mode === 'corners'
                    ? (editor.selected!.quad ?? fullPhotoQuad())
                    : editor.selected!.quad,
                area: null,
                crop: { x: 0, y: 0 },
                zoom: 1,
                uploadedUrl: undefined
              })
            }
            onCropChange={(crop) => editor.updatePhoto(editor.selected!.id, { crop })}
            onZoomChange={(zoom) => editor.updatePhoto(editor.selected!.id, { zoom })}
            onCropComplete={(area) => {
              if (JSON.stringify(area) !== JSON.stringify(editor.selected!.area))
                editor.updatePhoto(editor.selected!.id, { area });
            }}
            onCornerChange={editor.updateCorner}
            onRedetect={() => void editor.redetect()}
            onRotate={() =>
              editor.updatePhoto(editor.selected!.id, {
                rotation: (editor.selected!.rotation + 1) % 4,
                uploadedUrl: undefined
              })
            }
            onReplace={editor.replaceSelected}
            onApply={() => void editor.applyAdjustment()}
            onTargetChange={(targetId) =>
              editor.updatePhoto(editor.selected!.id, { targetId, uploadedUrl: undefined })
            }
            onAssignAndAdvance={editor.assignAndAdvance}
            onAddAnother={() => void editor.addAnother()}
          />
        ) : null}
        <PhotoBatchList
          photos={editor.photos}
          targetOptions={editor.targetOptions}
          selectedId={editor.selectedId}
          duplicateIds={editor.duplicateIds}
          disabled={disabled}
          adminEdit={adminEdit}
          onSelect={editor.setSelectedId}
          onTargetChange={(id, targetId) =>
            editor.updatePhoto(id, { targetId, uploadedUrl: undefined })
          }
          onExclude={editor.excludePhoto}
        />
      </Stack>
      <PhotoBatchFooter
        photos={editor.photos}
        pendingCount={editor.pending.length}
        savedCount={editor.savedCount}
        detectingCount={editor.detectingCount}
        working={editor.working}
        adminEdit={adminEdit}
        disabled={Boolean(
          editor.preparing ||
          editor.detectingCount ||
          editor.invalidTargets ||
          editor.invalidImages ||
          editor.invalidCrops ||
          editor.applying
        )}
        onUpload={() => void editor.uploadBatch()}
        onCancel={editor.cancelUpload}
        onClose={onClose}
      />
    </>
  );
}
