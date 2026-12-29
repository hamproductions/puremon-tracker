const plain = (value) =>
  String(value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase('ja')
    .replace(/[\u3041-\u3096]/g, (char) => String.fromCharCode(char.charCodeAt(0) + 96))
    .replace(/\((?:閉館|閉店|旧店舗\/移転済|全館)\)/g, '')
    .replace(/\d{4}\s*[./年-]\s*\d{1,2}\s*[./月-]\s*\d{1,2}日?|\d{1,2}[/月]\d{1,2}日?/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '');

function pairs(value) {
  const text = plain(value);
  const counts = new Map();
  for (let index = 0; index < text.length - 1; index++) {
    const pair = text.slice(index, index + 2);
    counts.set(pair, (counts.get(pair) ?? 0) + 1);
  }
  return counts;
}

/** Share of the shorter text that the longer one contains, from 0 to 1. */
function overlap(a, b) {
  const [first, second] = [pairs(a), pairs(b)];
  const size = (counts) => [...counts.values()].reduce((sum, count) => sum + count, 0);
  const smaller = Math.min(size(first), size(second));
  if (!smaller) return 0;
  let shared = 0;
  for (const [pair, count] of first) shared += Math.min(count, second.get(pair) ?? 0);
  return shared / smaller;
}

const part = (title) =>
  String(title)
    .normalize('NFKC')
    .match(/(?:第\s*)?([1-3一二三])\s*(?:部|回目)/u)?.[1]
    ?.replace(/[一二三]/u, (digit) => String('一二三'.indexOf(digit) + 1)) ?? null;

/** How sure it is that an official entry and an Eventernote event on the same day are one, from 0 to 1. */
export function similarity(official, event) {
  if (official.date !== event.date) return 0;
  const parts = [part(official.title), part(event.title)];
  if (parts[0] && parts[1] && parts[0] !== parts[1]) return 0;
  const title = overlap(official.title, event.title);
  const venue = overlap(official.venue, `${event.venue ?? ''} ${event.title}`);
  if (!official.venue || !event.venue || (title >= 0.9 && plain(official.title).length >= 6))
    return Math.max(title * 0.9, title * 0.6 + venue * 0.4);
  return title * 0.6 + venue * 0.4;
}

export const SAME_EVENT = 0.62;

/** The official entry of every event: named on the event's own page, or else the one that fits best. */
export function matchOfficial(events, entries, linkedIds = () => []) {
  const byId = new Map(entries.map((entry) => [`${entry.id}:${entry.date}`, entry]));
  const matches = new Map();
  for (const event of events) {
    const linked = linkedIds(event)
      .map((id) => byId.get(`${id}:${event.date}`))
      .find(Boolean);
    const [best] = entries
      .map((entry) => ({ entry, score: similarity(entry, event) }))
      .filter(({ score }) => score >= SAME_EVENT)
      .sort((a, b) => b.score - a.score || Number(a.entry.id) - Number(b.entry.id));
    const match = linked ? { entry: linked, score: 1, linked: true } : best;
    if (match) matches.set(event.id, match);
  }
  return matches;
}
