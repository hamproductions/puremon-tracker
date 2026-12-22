import type { EditorDraft } from './draft';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 86_400_000;

function shiftDate(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

export function composeEventTime(date: string, time: string, after?: string) {
  if (!time) return undefined;
  if (!DATE_PATTERN.test(date)) return time;
  const value = `${date}T${time}:00+09:00`;
  return after && time < '12:00' && Date.parse(value) < Date.parse(after)
    ? `${shiftDate(date, 1)}T${time}:00+09:00`
    : value;
}

function moveTime(value: string | undefined, from: string, to: string) {
  if (!value || !DATE_PATTERN.test(to)) return value;
  if (/^\d{2}:\d{2}$/.test(value)) return composeEventTime(to, value);
  const match = value.match(/^(\d{4}-\d{2}-\d{2})(T.+)$/);
  if (!match || !DATE_PATTERN.test(from)) return value;
  const days = Math.round((Date.parse(match[1]) - Date.parse(from)) / DAY);
  return `${shiftDate(to, days)}${match[2]}`;
}

export function withEventDate(draft: EditorDraft, date: string): EditorDraft {
  if (!DATE_PATTERN.test(date)) return { ...draft, event: { ...draft.event, date } };
  const { event, performance } = draft;
  const from = event.date || event.startsAt?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] || '';
  return {
    ...draft,
    event: {
      ...event,
      date,
      doorsAt: moveTime(event.doorsAt, from, date),
      startsAt: moveTime(event.startsAt, from, date),
      endsAt: moveTime(event.endsAt, from, date)
    },
    performance: {
      ...performance,
      scheduledStart: moveTime(performance.scheduledStart, from, date),
      scheduledEnd: moveTime(performance.scheduledEnd, from, date)
    }
  };
}
