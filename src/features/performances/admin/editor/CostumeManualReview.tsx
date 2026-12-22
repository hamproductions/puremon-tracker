import type { PerformanceCostumeReview } from '~/types/performance';
import { costumeReviewNotes } from './costumeReview';
import { TextAreaField } from './fields';

export function CostumeManualReview({
  review,
  confirmationBasis,
  onChange
}: {
  review?: PerformanceCostumeReview;
  confirmationBasis: string;
  onChange: (review: PerformanceCostumeReview | undefined) => void;
}) {
  return (
    <TextAreaField
      label="衣装メモ（任意）"
      value={costumeReviewNotes(review)}
      onChange={(basis) =>
        onChange({
          reviewed: true,
          basis: [basis.trim(), confirmationBasis].filter(Boolean).join('\n')
        })
      }
      rows={2}
      placeholder="補足があれば入力"
    />
  );
}
