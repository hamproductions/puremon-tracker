const AUTOMATIC_LINE =
  /^(?:Eventernoteから自動作成。|自動取得したセットリストです。|自動公開したセットリストです。|確認事項: |参加状況を確認: )/;

const CHECK_LABELS: Record<string, string> = {
  'No text setlist; image transcription required.':
    'セットリストは画像のみです。画像を見て曲順を入力してください。',
  'Attached image requires manual review.': '添付画像の内容を確認してください。'
};

export function splitNotes(notes: string) {
  const lines = notes.split('\n');
  const automatic = lines.filter((line) => AUTOMATIC_LINE.test(line));
  const checks = automatic
    .filter((line) => !/^(?:Eventernote|自動取得|自動公開)/.test(line))
    .flatMap((line) =>
      line.startsWith('確認事項: ') ? line.slice('確認事項: '.length).split(' / ') : [line]
    )
    .map((check) => CHECK_LABELS[check] ?? check);
  return {
    automatic,
    checks,
    publicNotes: lines.filter((line) => !AUTOMATIC_LINE.test(line)).join('\n')
  };
}

export function joinNotes(automatic: string[], publicNotes: string) {
  return [...automatic, ...(publicNotes ? [publicNotes] : [])].join('\n');
}
