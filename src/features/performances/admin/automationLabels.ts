import type { PerformanceAutomationJob } from '~/types/performance';

const TIME_FORMAT = new Intl.DateTimeFormat('ja-JP', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Tokyo'
});

export const formatRunTime = (value: string | number) => TIME_FORMAT.format(new Date(value));

const HOUR = 3_600_000;

export function nextCheckAt(job: PerformanceAutomationJob) {
  const planned = Math.max(Date.parse(job.dueAt), job.retryAt ? Date.parse(job.retryAt) : 0);
  return Math.ceil(Math.max(planned, Date.now()) / HOUR) * HOUR;
}

export function jobLabel(job: PerformanceAutomationJob, hasSetlist: boolean) {
  if (job.lastError.startsWith('Another setlist post differs'))
    return '別のセトリ投稿と内容が違います';
  if (hasSetlist) return 'セットリストを取得済み';
  if (job.status === 'cancelled') {
    if (job.lastError === 'not a live') return 'ライブではないため対象外';
    return job.lastError === 'dismissed' ? '対象外' : '中止・延期のため対象外';
  }
  if (job.status === 'review_needed') {
    if (job.lastError.startsWith('Event title or venue')) return 'イベント名か会場が不明';
    if (job.lastError.startsWith('Overnight timing'))
      return '終演時刻が不明のため自動確認できません';
    if (job.lastError.startsWith('Existing draft')) return '編集済みのため自動反映していません';
    if (job.lastError.startsWith('No unambiguous')) return 'セットリスト投稿が見つかりませんでした';
    return job.lastError || '確認が必要です';
  }
  const when = `${formatRunTime(nextCheckAt(job))} に確認`;
  if (job.lastError.startsWith('Event participation evidence'))
    return `出演者情報を確認できませんでした · 次は ${when}`;
  return job.attempts > 0 ? `${job.attempts}回確認して未投稿 · 次は ${when}` : when;
}

export function elapsedLabel(value: string) {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(value)) / 60_000));
  if (minutes < 1) return 'たった今';
  if (minutes < 60) return `${minutes}分前`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}時間前` : `${Math.round(hours / 24)}日前`;
}
