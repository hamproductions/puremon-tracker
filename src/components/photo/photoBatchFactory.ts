import type { BatchPhoto } from './photoTypes';

export function createBatchPhoto(
  file: File,
  src: string,
  targetId: string,
  origin: BatchPhoto['origin'],
  id: string = crypto.randomUUID()
): BatchPhoto {
  return {
    id,
    file,
    src,
    preview: src,
    ratio: 1,
    targetId,
    quad: null,
    rotation: 0,
    mode: 'none',
    crop: { x: 0, y: 0 },
    zoom: 1,
    area: null,
    status: 'detecting',
    error: '',
    decoded: false,
    origin
  };
}

export function isPhotoFile(file: File) {
  return file.type.startsWith('image/') || /\.(avif|gif|jpe?g|png|webp)$/i.test(file.name);
}
