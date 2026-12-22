import type { LengthVariant } from '../../src/types/performance';

export function parseTitleAnnotations(title: string): {
  title: string;
  lengthVariant: LengthVariant;
  arrangement: string;
};
