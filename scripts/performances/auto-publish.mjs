export const OTHER_POST_DIFFERS = 'Another setlist post differs';
export const AUTO_PUBLISHED_NOTE = '自動公開したセットリストです。';

export function isAutoPublished(performance) {
  return (
    performance?.status === 'published' &&
    String(performance.notes ?? '')
      .split('\n')
      .includes(AUTO_PUBLISHED_NOTE)
  );
}

export function autoPublishBlockers({ post, extraction, candidate, warnings = [], posts = 1 }) {
  const blockers = [...extraction.unresolved, ...warnings];
  const entries = extraction.slots.flatMap((slot) => slot.entries);
  if (extraction.slots.length !== 1 || !entries.some((entry) => entry.kind === 'song'))
    blockers.push('No complete setlist in the post');
  if (post.text.split(/\r?\n/).some((line) => /^[①-⑳]$/u.test(line.trim())))
    blockers.push('The post lists several blocks');
  if (/^参加状況を確認/m.test(candidate.notes)) blockers.push('Attendance needs review');
  if (posts > 1) blockers.push('Several setlist posts for this live');
  return blockers;
}

export function sameSetlist(left, right) {
  const rows = (entries) =>
    entries
      .filter((entry) => entry.kind === 'song')
      .toSorted((a, b) => a.position - b.position)
      .map((entry) => [entry.songId ?? entry.rawTitle, entry.lengthVariant]);
  return JSON.stringify(rows(left)) === JSON.stringify(rows(right));
}
