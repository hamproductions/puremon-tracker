const GROUP = 'ピュアリーモンスター';
export const OFFICIAL_SCHEDULE = 'https://stand-up-project.jp/schedule/';
export const officialUrl = (id) => `${OFFICIAL_SCHEDULE}${id}`;

const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
const decode = (value) =>
  value
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&(amp|quot|apos|lt|gt|nbsp);/g, (_, name) => ENTITIES[name]);
const line = (html = '') =>
  decode(decode(html.replace(/<[^>]*>/g, ' ')))
    .replace(/\s+/g, ' ')
    .trim();
const lines = (html) =>
  decode(decode(html.replace(/<br\s*\/?>|<\/(?:p|div|li|tr)>/gi, '\n').replace(/<[^>]*>/g, '')))
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();

/** The schedule adds the last day to a title, like (〜02.14). For lives it is the last day of the video. */
function splitTitle(title, date) {
  const [, name, month, day] = title.match(/^(.*?)\s*\(〜(\d{2})\.(\d{2})\)$/) ?? [];
  if (!name) return { title, endDate: null };
  const endDate = `${date.slice(0, 4)}-${month}-${day}`;
  const end = endDate < date ? `${Number(date.slice(0, 4)) + 1}${endDate.slice(4)}` : endDate;
  return { title: name, endDate: end === date ? null : end };
}

/** The entries of the group on the schedule or on a month of its archive. */
export function parseSchedule(html) {
  if (!/class="[^"]*archive_schedule/.test(html)) throw new Error('Official schedule has changed');
  return [
    ...html.matchAll(/<dt><p class="date">([\s\S]*?)<\/p><\/dt><dd>([\s\S]*?)<\/dd>/g)
  ].flatMap(([, day, entries]) => {
    const date = line(day)
      .match(/(\d{4})\.\s*(\d{2})\.(\d{2})/)
      ?.slice(1)
      .join('-');
    if (!date) throw new Error('Official schedule has an unreadable date');
    return [...entries.matchAll(/<li>([\s\S]*?)<\/li>/g)].flatMap(([, item]) => {
      const groups = [
        ...(item.match(/<p class="cats">([\s\S]*?)<\/p>/)?.[1] ?? '').matchAll(
          /<a\b[^>]*>([\s\S]*?)<\/a>/g
        )
      ].map((match) => line(match[1]));
      const id = item.match(/\/schedule\/(\d+)/)?.[1];
      if (!id || !groups.includes(GROUP)) return [];
      return [
        {
          id,
          date,
          ...splitTitle(line(item.match(/<p class="title">([\s\S]*?)<\/p>/)?.[1]), date),
          venue: line(item.match(/<p class="place">([\s\S]*?)<\/p>/)?.[1]).replace(/^at\s*/, ''),
          tag: line(item.match(/<p class="tag[^"]*">([\s\S]*?)<\/p>/)?.[1]),
          groups
        }
      ];
    });
  });
}

/** The text of one announcement, without the buttons below it. */
export function parseAnnouncement(html) {
  const content = html.match(/<div class="content">([\s\S]*?)(?:<div id="ps">|<\/article>)/)?.[1];
  if (content === undefined) throw new Error('Official announcement has changed');
  return lines(content.replace(/<p class="cats">[\s\S]*?<\/p>|<script[\s\S]*?<\/script>/g, ''));
}

const single = (text, pattern) => {
  const found = new Set([...text.matchAll(pattern)].map((match) => match[1].replace('：', ':')));
  return found.size === 1 ? [...found][0] : null;
};

/** Times that an announcement gives once. Two parts with different times leave it open. */
export function announcedTimes(announcement) {
  const text = announcement.normalize('NFKC');
  const time = String.raw`(\d{1,2}[:：]\d{2})`;
  return {
    doorsTime:
      single(text, new RegExp(String.raw`(?:開場|open)\s*[:：]?\s*${time}`, 'giu')) ??
      single(text, new RegExp(String.raw`${time}\s*(?:開場|open)`, 'giu')),
    startTime:
      single(text, new RegExp(String.raw`(?:開演|開始|start)\s*[:：]?\s*${time}`, 'giu')) ??
      single(text, new RegExp(String.raw`${time}\s*(?:開演|開始|start)`, 'giu'))
  };
}
