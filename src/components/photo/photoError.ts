const messages: Record<string, string> = {
  'login required': 'ログインし直してください。',
  'admin required': '画像の登録には管理者権限が必要です。',
  'api required': '保存先に接続できません。再読み込みしてください。',
  'image decode failed': '画像を読み込めませんでした。別の画像を選んでください。',
  'image encode failed': '画像を変換できませんでした。別の画像を選んでください。',
  'canvas unavailable': '画像を編集できません。再読み込みしてください。',
  'crop failed': '切り抜きに失敗しました。範囲を調整してください。',
  'image is too large': '画像のサイズが大きすぎます。別の画像を選んでください。',
  'unsupported image type': 'この形式の画像は登録できません。別の画像を選んでください。',
  'photo waiting for review': 'このカードには確認待ちの写真があります。',
  'upload limit reached': '本日の登録上限に達しました。明日もう一度お試しください。'
};

const editingMessages = new Set([
  '画像を読み込めませんでした',
  '画像を回転できませんでした',
  '切り抜きに失敗しました',
  '四隅が交差しないように外枠に合わせてください',
  '四隅を写真の外枠に合わせてください',
  '外枠を1つに絞れませんでした。四隅を調整してください。',
  '複数の候補が見つかりました。手動で切り抜いてください。',
  '外枠を検出できませんでした。四隅を調整するか、元画像を使用してください。',
  '切り抜き範囲を選んでください',
  '切り抜き範囲を調整してください'
]);

export function photoErrorMessage(cause: unknown, fallback: string): string {
  console.error('Photo operation failed', cause);
  if (!(cause instanceof Error)) return fallback;
  return messages[cause.message] ?? (editingMessages.has(cause.message) ? cause.message : fallback);
}
