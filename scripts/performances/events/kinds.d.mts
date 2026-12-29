export type EventKind =
  | 'live'
  | 'release'
  | 'cheki'
  | 'photo'
  | 'sign'
  | 'meet'
  | 'talk'
  | 'recording'
  | 'media'
  | 'stage'
  | 'reading'
  | 'screening'
  | 'stream'
  | 'sports'
  | 'cafe'
  | 'birthday'
  | 'event';
export const EVENT_KINDS: Record<EventKind, { label: string; live: boolean | null }>;
export function isNeverLive(kind: string | undefined): boolean;
