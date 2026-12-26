import type { BromideSpec, Collection, CollectionKind, Member } from '~/types';
import { DEFAULT_BROMIDE_ASPECT, LANDSCAPE_BROMIDE_ASPECT } from '~/utils/aspect';

export const LANDSCAPE_ASPECT = LANDSCAPE_BROMIDE_ASPECT;

export const PRESETS: { value: CollectionKind; label: string }[] = [
  { value: 'member_grid', label: 'メンバー別' },
  { value: 'flat', label: '番号別' },
  { value: 'mixed', label: '個別設定' }
];

export type SortKey = 'member' | 'no' | 'size';

export interface SortState {
  key: SortKey;
  dir: 1 | -1;
}

export interface FormState {
  title: string;
  description: string;
  releaseDate: string;
  kind: CollectionKind;
  memberIds: Set<string>;
  count: number;
  seedL: boolean;
  seed2L: boolean;
  seedLandscape: boolean;
  items: BromideSpec[];
}

export interface PendingSave {
  collection: Collection;
  orphaned: number;
  orphanedImages: number;
}

export interface CollectionEditorActions {
  patch: (patch: Partial<FormState>) => void;
  seedGrid: () => void;
  addRows: (count: number) => void;
  sortItems: (key: SortKey) => void;
  startDrag: (index: number) => void;
  dropItem: (index: number) => void;
  endDrag: () => void;
  toggleSelect: (index: number) => void;
  toggleSelectAll: () => void;
  applyToSelected: (patch: Partial<BromideSpec>) => void;
  deleteSelected: () => void;
  updateItem: (index: number, patch: Partial<BromideSpec>) => void;
  removeItem: (index: number) => void;
  save: () => void;
}

export function emptyForm(members: Member[]): FormState {
  return {
    title: '',
    description: '',
    releaseDate: '',
    kind: 'member_grid',
    memberIds: new Set(members.map((member) => member.id)),
    count: 10,
    seedL: true,
    seed2L: false,
    seedLandscape: false,
    items: []
  };
}

export function isLandscape(aspect?: number): boolean {
  return Math.abs((aspect ?? DEFAULT_BROMIDE_ASPECT) - LANDSCAPE_ASPECT) < 0.001;
}
