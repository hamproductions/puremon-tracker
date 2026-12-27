import type { PerformanceRecord } from '../../src/types/performance';

export const AUTO_PUBLISHED_NOTE: string;
export function isAutoPublished(performance?: Pick<PerformanceRecord, 'status' | 'notes'>): boolean;
