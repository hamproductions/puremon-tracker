const normalized = (value) => String(value ?? '').normalize('NFKC');

/** A live on a disc that is sold, a radio show or a venue with a live in its name is no live. */
const PRODUCT =
  /(?:『[^』]*』|「[^」]*」)(?=\s*(?:Blu-?ray|DVD|の?(?:発売|放送)))|(?:ワンマン)?ライブ\s*(?:Blu-?ray|DVD)|ライブ(?:レボルト|ドッグ|ハウス|配信|カメラ|チャット|アイドル|ストリーム)|ソフマップLIVE|新宿村LIVE|LIVE(?:配信| DAM)/giu;
const LIVE =
  /ミニ\s*ライブ|ライブ|らいぶ|(?<![a-z])live(?![a-z])|birthday\s*live|ワンマン|ツーマン|スリーマン|[2-9]マン|対バン|定期公演|うたいおさめ/iu;
const FESTIVAL = /フェス|(?<![a-z])fes(?:t|tival)?(?![a-z])/iu;

const TITLES = [
  ['reading', /朗読劇|朗読会/u],
  ['stage', /舞台[『「｢]|ミュージカル/u],
  ['screening', /上映会/u],
  ['recording', /公開(?:収録|生放送|録音|放送)/u],
  ['cheki', /チェキ会/u],
  ['photo', /撮影会/u],
  ['sign', /サイン会/u],
  ['talk', /トーク|とーく|お話し?会/u],
  ['meet', /特典会|握手会|ハイタッチ会|お渡し会/u],
  ['sports', /運動会|スポーツ大会/u],
  ['cafe', /コラボ(?:カフェ|ショップ)/u],
  ['stream', /配信[」｣』]?\s*$|特別配信/mu]
];
const RELEASE = /リリースイ?ベント|リリイベ|リリース発売|発売記念|先行販売イベント/u;
const BIRTHDAY = /生誕|誕生日|バースデー|birthday/iu;

/** What the program line of an announcement says, like 内容：ミニライブ＆特典会. */
const program = (text) =>
  [...normalized(text).matchAll(/内容\s*[】」:：]\s*([^\n]{2,80})/gu)]
    .map((match) => match[1])
    .join('\n');

/** Marks of a concert hall: a drink or standing room on the ticket of a show with a start time. */
const isConcert = (text) =>
  /開演|(?<![a-z])start(?![a-z])/iu.test(text) &&
  /スタンディング|ドリンク(?:代|別|必要)|(?:1|ワン)\s*(?:ドリンク|drink|D(?![a-z]))|D代/iu.test(
    text
  );

const GROUP = 'ピュアリーモンスター';

/** What the dates of one series share, like MARQUEE祭mini. Empty when the title names no series. */
export function seriesName(title) {
  const name = normalized(title)
    .replace(/[(【<〔][^)】>〕]*[)】>〕]/gu, ' ')
    .replace(/[〜～~].*$/u, ' ')
    .replace(/(?<=\s)[-‐–—].*[-‐–—](?=\s|$)/gu, ' ')
    .replace(/vol(?:ume)?\.?|day|第|回|年|月|日/giu, ' ')
    .replace(/[^\p{L}]/gu, '')
    .toLocaleLowerCase('ja');
  return name.length >= 5 && name !== GROUP ? name : '';
}

const find = (kinds, text) => kinds.find(([, pattern]) => pattern.test(text))?.[0];

/**
 * The kind that a title, the category of the official schedule or an announcement names. `basis` says which of them.
 * Without such words it stays `event`: a kind is never guessed.
 */
export function eventKind({
  title,
  officialTitle = '',
  officialTag = '',
  text = '',
  liveSeries = new Set()
}) {
  const names = normalized(`${title}\n${officialTitle}`);
  const plain = names.replace(PRODUCT, ' ');
  if (/公開(?:収録|生放送|録音)/u.test(normalized(title)))
    return { kind: 'recording', basis: 'title' };
  if (officialTag === 'メディア出演' && !/主催ライブ/u.test(names))
    return { kind: 'media', basis: 'category' };
  if (officialTag === '舞台出演') return { kind: 'stage', basis: 'category' };
  if (/トークライブ|トークショー/u.test(plain)) return { kind: 'talk', basis: 'title' };
  if (LIVE.test(plain)) return { kind: 'live', basis: 'title' };
  const lines = program(text).replace(PRODUCT, ' ');
  const body = normalized(text).replace(PRODUCT, ' ');
  if (LIVE.test(lines)) return { kind: 'live', basis: 'program' };
  if (/ミニ\s*ライブ/u.test(body)) return { kind: 'live', basis: 'text' };
  const named = find(TITLES, plain);
  if (named) return { kind: named, basis: 'title' };
  const isRelease = RELEASE.test(plain);
  const listed = isRelease ? undefined : find(TITLES, lines);
  if (listed) return { kind: listed, basis: 'program' };
  if (liveSeries.has(seriesName(title))) return { kind: 'live', basis: 'series' };
  if (FESTIVAL.test(plain)) return { kind: 'live', basis: 'festival' };
  if (LIVE.test(body)) return { kind: 'live', basis: 'text' };
  if (isConcert(body)) return { kind: 'live', basis: 'ticket' };
  if (isRelease) return { kind: 'release', basis: 'title' };
  if (BIRTHDAY.test(plain)) return { kind: 'birthday', basis: 'title' };
  return { kind: 'event', basis: 'none' };
}
