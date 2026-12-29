import { parseDetail } from './discover.mjs';
import { uuid } from './automation-core.mjs';

const normalized = (value) => value.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const text = (html) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const PARTIAL =
  /[0-9０-９一二三]部|[昼夜]公演|[昼夜]の部|のみ|途中|特典会|チェキ|(?:参加|出演)(?:し|いたし|致し)ます|から(?:の)?(?:参加|出演)/u;

function isPartial({ 0: text, index, input }) {
  const before = input.slice(0, index).match(/(?:【[^】]*】\s*)?[^。※【】]*※?[^。※【】]*$/u)[0];
  const after = input.slice(index + text.length).match(/^[^【]{0,120}/u)[0];
  return PARTIAL.test(before + text + after);
}

export const attendanceWarnings = ({ warnings, unclearAbsences = [] }) => [
  ...warnings,
  ...unclearAbsences
];

export async function enrichEventParticipation(event, payload, catalog, read, now = new Date()) {
  if (event.detailUrl !== `https://www.eventernote.com/events/${event.id}`)
    throw new Error('Unexpected event detail URL');
  const today = new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
  let detail = event.participationDetail;
  if (!detail || detail.checkedOn !== today || detail.warnings?.length) {
    const html = await read(event.detailUrl);
    if (!/<div class="gb_events_detail_title[^>]*>[\s\S]*?<h2>[^<]+<\/h2>/i.test(html))
      throw new Error('Event detail heading is missing');
    detail = parseDetail(html, event);
    detail.checkedOn = today;
    detail.warnings = [];
    if (
      detail.date !== event.date ||
      detail.eventId !== event.id ||
      normalized(detail.title) !== normalized(event.title)
    )
      throw new Error('Event detail identity differs from queued event');
    const officialUrl = detail.relatedLinks.find((url) =>
      /^https:\/\/stand-up-project\.jp\/schedule\/\d+\/?$/.test(url)
    );
    if (officialUrl) {
      try {
        const html = await read(officialUrl);
        const article = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ?? '';
        const title = text(article.match(/<p class="title">([\s\S]*?)<\/p>/)?.[1] ?? '');
        const date = article
          .match(/class="date">(\d{4})\.(\d{2})\.(\d{2})/)
          ?.slice(1)
          .join('-');
        if (date !== event.date || !normalized(title).includes(normalized(event.title)))
          throw new Error('Official announcement identity differs from queued event');
        detail.officialSource = {
          id: uuid(`official-event:${officialUrl}:${text(article)}`),
          kind: 'official',
          url: officialUrl,
          title,
          excerpt: text(article),
          mediaUrls: []
        };
      } catch (error) {
        detail.warnings.push(error.message);
      }
    }
  }
  if (
    detail.date !== event.date ||
    normalized(detail.title) !== normalized(event.title) ||
    detail.eventId !== event.id ||
    detail.detailUrl !== event.detailUrl
  )
    throw new Error('Cached event detail identity differs from queued event');
  const result = structuredClone(payload);
  const detailSource = {
    id: uuid(`eventernote-detail:${event.id}:${detail.description}`),
    kind: 'eventernote',
    url: event.detailUrl,
    title: detail.title,
    excerpt: detail.description,
    mediaUrls: []
  };
  const sources = [detail.officialSource, detailSource].filter(Boolean);
  const names = catalog.members.map((member) => ({
    member,
    pattern: [...member.name].map(escape).join('\\s*')
  }));
  const name = names.map((item) => item.pattern).join('|');
  const list = `(?:${name})(?:\\s*[、,／/]\\s*(?:${name}))*`;
  const absence = '(?:お休み|欠席|休演|不参加)';
  const notice = new RegExp(
    `(${list})\\s*(?:は|が)\\s*(?:[^\\s。※【】をは]{1,20}のため、?\\s*)?${absence}` +
      `(?:となります|します|です|いたします)(?:。|(?=[\\s※【]|$))`,
    'gu'
  );
  const existing = new Set(result.performance.participation.map((item) => item.memberId));
  const added = new Map();
  const usedSources = new Map();
  if (names.length) {
    for (const source of sources) {
      for (const match of source.excerpt.matchAll(notice)) {
        if (isPartial(match)) continue;
        const mentioned = match[1].split(/[、,／/]/).map((value) => value.replace(/\s/g, ''));
        for (const { member } of names) {
          if (!mentioned.includes(member.name.replace(/\s/g, ''))) continue;
          if (existing.has(member.id)) {
            const prior = added.get(member.id);
            if (prior && !prior.evidence.some((item) => item.sourceId === source.id)) {
              prior.evidence.push({ sourceId: source.id, quote: match[0] });
              usedSources.set(source.id, source);
            }
            continue;
          }
          const participant = {
            memberId: member.id,
            announcedStatus: 'absent',
            actualStatus: 'unknown',
            reason: '',
            scope: 'event',
            evidence: [{ sourceId: source.id, quote: match[0] }]
          };
          result.performance.participation.push(participant);
          added.set(member.id, participant);
          usedSources.set(source.id, source);
          existing.add(member.id);
        }
      }
    }
  }
  const withoutNotices = sources.map(({ excerpt }) =>
    [...excerpt.matchAll(notice)]
      .filter((match) => !isPartial(match))
      .reduceRight(
        (text, match) =>
          `${text.slice(0, match.index)}。${text.slice(match.index + match[0].length)}`,
        excerpt
      )
  );
  const mentions = names
    .filter(({ member }) => !existing.has(member.id))
    .flatMap(({ pattern }) => {
      const unclear = new RegExp(
        `${pattern}[^。※]{0,40}?(?:${absence}|見合わせ|不在|出演(?:キャンセル|(?:でき|致し|いたし|し)(?:ません|なく)))|` +
          `${absence}[^。※]{0,20}?${pattern}`,
        'gu'
      );
      return withoutNotices.flatMap((excerpt) => excerpt.match(unclear) ?? []);
    });
  detail.unclearAbsences = [...new Set(mentions)].map((text) => `Absence needs review: ${text}`);
  if (usedSources.size) {
    result.sources = [
      ...result.sources.filter((item) => !usedSources.has(item.id)),
      ...usedSources.values()
    ];
    result.performance.sourceIds = [
      ...new Set([...result.performance.sourceIds, ...usedSources.keys()])
    ];
  }
  return { payload: result, detail };
}
