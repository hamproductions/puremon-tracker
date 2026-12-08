import type { Area, Point } from 'react-easy-crop';
import type { Catalog, Collection } from '~/types';
import type { CropMode } from './cropModes';
import type { PhotoQuad } from './photoQuad';

export interface PhotoAddDialogProps {
  catalog: Catalog;
  collection: Collection;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTargetId?: string | null;
  adminEdit?: boolean;
}

export interface BatchPhoto {
  id: string;
  file: File;
  src: string;
  preview: string;
  ratio: number;
  targetId: string;
  quad: PhotoQuad | null;
  rotation: number;
  mode: CropMode | 'corners';
  crop: Point;
  zoom: number;
  area: Area | null;
  status: 'detecting' | 'ready' | 'uploading' | 'saved' | 'error';
  error: string;
  decoded: boolean;
  origin: 'multiple' | 'split';
  uploadedUrl?: string;
}

export interface PhotoOption {
  value: string;
  label: string;
}
