import type { Member } from '~/types';

export type LengthVariant = 'full' | 'half' | 'one_chorus' | 'short' | 'other' | 'unspecified';
export type CoverStatus = 'original' | 'cover' | 'unknown';
export type EntryKind = 'song' | 'mc' | 'se' | 'interlude' | 'unknown';
export type EventFormat = 'oneman' | 'twoman' | 'taiban' | 'festival' | 'other' | 'unknown';
export type OrganizerRole = 'host' | 'cohost' | 'guest' | 'unknown';
export type ParticipationStatus = 'present' | 'absent' | 'partial' | 'unknown';
export type SetlistEntryTag = 'debut';

export interface PerformanceCostume {
  id: string;
  name: string;
}

export interface PerformanceCostumeAssignment {
  costumeId: string;
  memberIds: string[];
}

export interface PerformanceCostumeReview {
  reviewed: true;
  basis: string;
}

export interface PerformanceMember extends Member {
  joinedOn?: string;
  leftOn?: string;
}

export interface PerformanceSong {
  id: string;
  title: string;
  reading: string;
  aliases: string[];
  originalArtist?: string;
  repertoire: 'original' | 'external' | 'unknown';
  releasedOn?: string;
  releaseEvidence?: PerformanceEvidence[];
}

export interface PerformanceArtist {
  id: string;
  name: string;
  kind: 'group' | 'unit' | 'solo' | 'guest';
  memberIds: string[];
}

export interface PerformanceSource {
  id: string;
  kind: 'tweet' | 'official' | 'eventernote';
  url: string;
  title: string;
  authorMemberId?: string;
  postedAt?: string;
  excerpt?: string;
  mediaUrls: string[];
}

export interface PerformanceEvidence {
  sourceId: string;
  fieldPath?: string;
  quote?: string;
  mediaIndex?: number;
}

export interface PerformanceEvent {
  id: string;
  title: string;
  date: string;
  venueName: string;
  region: string;
  doorsAt?: string;
  startsAt?: string;
  endsAt?: string;
  eventernoteUrl?: string;
  officialUrl?: string;
  format: EventFormat;
  organizerRole: OrganizerRole;
  occasions: string[];
  access: 'in_person' | 'stream' | 'hybrid' | 'unknown';
  status: 'scheduled' | 'completed' | 'cancelled' | 'postponed';
  version: number;
  evidence: PerformanceEvidence[];
}

export interface SetlistEntry {
  id: string;
  position: number;
  kind: EntryKind;
  songId: string | null;
  rawTitle: string;
  lengthVariant: LengthVariant;
  arrangement: string;
  tags?: SetlistEntryTag[];
  coverStatus: CoverStatus;
  section: 'main' | 'encore' | 'double_encore';
  medleyGroup: string;
  memberIds: string[];
  memberScopes?: Record<string, string>;
  artistIds: string[];
  durationSeconds?: number;
  evidence: PerformanceEvidence[];
  costumes?: PerformanceCostumeAssignment[];
  costumeReview?: PerformanceCostumeReview;
}

export interface MemberParticipation {
  memberId: string;
  announcedStatus: ParticipationStatus;
  actualStatus: ParticipationStatus;
  reason: string;
  scope: string;
  evidence: PerformanceEvidence[];
}

export interface PerformanceRecord {
  id: string;
  eventId: string;
  label: string;
  stageVenueName?: string;
  scheduledStart?: string;
  scheduledEnd?: string;
  durationMinutes?: number;
  durationBasis: 'scheduled' | 'actual' | 'unknown';
  completeness: 'complete' | 'partial' | 'unknown';
  status: 'draft' | 'published' | 'unpublished';
  revisionId: string | null;
  baseRevisionId?: string | null;
  revisionNumber: number;
  entries: SetlistEntry[];
  participation: MemberParticipation[];
  sourceIds: string[];
  sourceSlots?: { sourceId: string; slotIndex: number }[];
  manualSetlist?: {
    reviewed: true;
    referenceUrl: string;
    assetPath: string;
    assetSha256: string;
    reviewBasis: string;
  };
  evidence?: PerformanceEvidence[];
  costumes?: PerformanceCostumeAssignment[];
  costumeReview?: PerformanceCostumeReview;
  notes: string;
  updatedAt: string;
}

export interface PerformanceCatalog {
  version: 1;
  members: PerformanceMember[];
  songs: PerformanceSong[];
  artists: PerformanceArtist[];
  events: PerformanceEvent[];
  performances: PerformanceRecord[];
  sources: PerformanceSource[];
  costumes?: PerformanceCostume[];
  updatedAt: string;
}

export interface PerformanceDraftPayload {
  event: PerformanceEvent;
  performance: PerformanceRecord;
  songs: PerformanceSong[];
  artists: PerformanceArtist[];
  sources: PerformanceSource[];
  costumes?: PerformanceCostume[];
  expectedEventVersion: number;
}

export interface PerformanceRevisionSummary {
  revisionId: string;
  performanceId: string;
  revisionNumber: number;
  status: 'draft' | 'published' | 'unpublished';
  createdAt: string;
  eventVersion: number;
}

export type PerformanceInboxEntry = Omit<SetlistEntry, 'id' | 'songId'> & {
  originalArtist?: string | null;
};

export interface PerformanceInboxSlot {
  slotIndex?: number;
  label: string;
  entries: PerformanceInboxEntry[];
  matchStatus?: 'unmatched' | 'draft' | 'published' | 'unpublished';
  performanceId?: string | null;
  revisionId?: string | null;
}

export interface PerformanceInboxPost {
  postId: string;
  source: PerformanceSource;
  text: string;
  postedAt: string;
  slots?: PerformanceInboxSlot[];
}

export const EMPTY_PERFORMANCE_CATALOG: PerformanceCatalog = {
  version: 1,
  members: [],
  songs: [],
  artists: [],
  events: [],
  performances: [],
  sources: [],
  updatedAt: ''
};

export interface PerformanceAutomationJob {
  eventId: string;
  performanceId: string | null;
  title: string;
  date: string;
  dueAt: string;
  retryAt: string | null;
  status: 'pending' | 'review_needed' | 'cancelled';
  attempts: number;
  lastError: string;
}

export interface PerformanceAutomationStatus {
  running: boolean;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  failedRuns: number;
  failingSince: string | null;
  lastError: string;
  discoveredOn: string | null;
  jobs: PerformanceAutomationJob[];
}
