import type { PerformanceSource } from '~/types/performance';

export const SOURCE_KIND_LABELS: Record<PerformanceSource['kind'], string> = {
  tweet: 'メンバー投稿',
  official: '公式情報',
  eventernote: 'Eventernote'
};

const FIELD_LABELS: Record<string, string> = {
  access: 'アクセス形式',
  actualStatus: '実際の参加',
  aliases: '別名',
  announcedStatus: '発表・予定された参加',
  arrangement: '編曲・特別な形式',
  artistIds: 'アーティスト',
  authorMemberId: '投稿者',
  basis: '確認内容',
  completeness: 'セットリストの確認範囲',
  costumeId: '衣装',
  costumeReview: '衣装の手動確認',
  costumes: '衣装',
  coverStatus: 'カバー区分',
  date: '日付',
  doorsAt: '開場',
  durationBasis: '出演時間の区分',
  durationMinutes: '出演時間（分）',
  durationSeconds: '曲の長さ（秒）',
  endsAt: 'イベント終演',
  eventernoteUrl: 'Eventernote URL',
  evidence: '根拠',
  excerpt: '引用・概要',
  fieldPath: '対象項目の内部キー',
  format: '公演形式',
  id: '内部ID',
  kind: '種類',
  label: '公演枠名',
  lengthVariant: '長さ',
  mediaIndex: '画像番号（0始まり）',
  mediaUrls: '画像URL',
  medleyGroup: 'メドレーグループ',
  memberId: 'メンバー',
  memberIds: 'メンバー',
  memberScopes: '歌唱範囲',
  name: '名前',
  notes: '公演メモ',
  occasions: 'イベントタグ',
  officialUrl: '公式イベントURL',
  organizerRole: '主催区分',
  originalArtist: '原曲アーティスト',
  position: '曲順',
  postedAt: '投稿日時',
  quote: '引用',
  rawTitle: '曲名・項目名',
  reading: '読み',
  reason: '理由',
  region: '地域',
  releasedOn: '発売日',
  releaseEvidence: '発売の根拠',
  repertoire: '楽曲区分',
  reviewed: '確認済み',
  scheduledEnd: '出演終了',
  scheduledStart: '出演開始',
  scope: '範囲',
  section: '本編・アンコール',
  slotIndex: '投稿内の番号（0始まり）',
  songId: 'カタログの楽曲',
  sourceId: '出典',
  sourceIds: '出典一覧',
  sourceSlots: '取り込み元のセットリスト',
  stageVenueName: '出演会場',
  startsAt: '開演',
  status: '状態',
  tags: 'タグ',
  title: 'タイトル',
  url: 'URL',
  venueName: '会場',
  version: '版'
};

export interface DraftChange {
  key: string;
  label: string;
  before: unknown;
  after: unknown;
}

function fieldLabel(key: string, names: ReadonlyMap<string, string>) {
  return FIELD_LABELS[key] ?? names.get(key) ?? key;
}

function localizeKeys(value: unknown, names: ReadonlyMap<string, string>): unknown {
  if (Array.isArray(value)) return value.map((item) => localizeKeys(item, names));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [fieldLabel(key, names), localizeKeys(item, names)])
  );
}

export function displayValue(value: unknown, names: ReadonlyMap<string, string>) {
  if (value === undefined) return '—';
  return JSON.stringify(localizeKeys(value, names), null, 2) ?? '—';
}

function changeIdentity(value: Record<string, unknown>) {
  return String(value.id ?? value.memberId ?? value.sourceId ?? '');
}

function changeLabel(
  value: Record<string, unknown>,
  fallback: string,
  names: ReadonlyMap<string, string>
) {
  return String(
    value.rawTitle ?? value.title ?? value.name ?? names.get(String(value.memberId)) ?? fallback
  );
}

export function collectChanges(
  section: string,
  before: unknown,
  after: unknown,
  names: ReadonlyMap<string, string>,
  path = '',
  keyPath = path
): DraftChange[] {
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  if (
    before &&
    after &&
    typeof before === 'object' &&
    typeof after === 'object' &&
    !Array.isArray(before) &&
    !Array.isArray(after)
  ) {
    const oldRecord = before as Record<string, unknown>;
    const newRecord = after as Record<string, unknown>;
    return [...new Set([...Object.keys(oldRecord), ...Object.keys(newRecord)])].flatMap((key) =>
      collectChanges(
        section,
        oldRecord[key],
        newRecord[key],
        names,
        [path, fieldLabel(key, names)].filter(Boolean).join(' / '),
        [keyPath, key].filter(Boolean).join('.')
      )
    );
  }
  if (Array.isArray(before) && Array.isArray(after)) {
    const keyedBefore = before.every(
      (item) => item && typeof item === 'object' && changeIdentity(item as Record<string, unknown>)
    );
    const keyedAfter = after.every(
      (item) => item && typeof item === 'object' && changeIdentity(item as Record<string, unknown>)
    );
    if (keyedBefore && keyedAfter) {
      const oldItems = new Map(
        before.map((item) => [changeIdentity(item as Record<string, unknown>), item])
      );
      const newItems = new Map(
        after.map((item) => [changeIdentity(item as Record<string, unknown>), item])
      );
      const identities = [...new Set([...oldItems.keys(), ...newItems.keys()])];
      const itemLabels = new Map(
        identities.map((identity, index) => [
          identity,
          changeLabel(
            (newItems.get(identity) ?? oldItems.get(identity)) as Record<string, unknown>,
            `項目 ${index + 1}`,
            names
          )
        ])
      );
      const itemChanges = identities.flatMap((identity) => {
        const oldItem = oldItems.get(identity);
        const newItem = newItems.get(identity);
        const itemPath = [path, itemLabels.get(identity)].filter(Boolean).join(' / ');
        if (oldItem === undefined || newItem === undefined) {
          return [
            {
              key: `${section}:${keyPath}[${identity}]`,
              label: `${section} / ${itemPath}`,
              before: oldItem,
              after: newItem
            }
          ];
        }
        return collectChanges(
          section,
          oldItem,
          newItem,
          names,
          itemPath,
          `${keyPath}[${identity}]`
        );
      });
      const oldOrder = before.map((item) => changeIdentity(item as Record<string, unknown>));
      const newOrder = after.map((item) => changeIdentity(item as Record<string, unknown>));
      if (JSON.stringify(oldOrder) !== JSON.stringify(newOrder)) {
        itemChanges.push({
          key: `${section}:${keyPath}:order`,
          label: `${section}${path ? ` / ${path}` : ''} / 並び順`,
          before: oldOrder.map((identity) => itemLabels.get(identity)),
          after: newOrder.map((identity) => itemLabels.get(identity))
        });
      }
      return itemChanges;
    }
  }
  const label = [section, path].filter(Boolean).join(' / ');
  return [{ key: `${section}:${keyPath}`, label, before, after }];
}
