import { useState } from 'react';
import { FaArrowLeft, FaXTwitter } from 'react-icons/fa6';
import { HStack, Stack } from 'styled-system/jsx';
import { Metadata, SITE_ORIGIN } from '~/components/layout/Metadata';
import { Button } from '~/components/ui/button';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import { AttendButton } from '~/features/attendance/AttendButton';
import { useAttendanceToggle } from '~/features/attendance/useAttendanceToggle';
import { PerformancePanel, SourceLink } from '~/features/performances/components';
import { formatDate, getPerformanceVenue } from '~/features/performances/format';
import { usePerformanceToday } from '~/features/performances/usePerformanceToday';
import {
  daysUntil,
  isComing,
  setlistPostsUrl
} from '~/features/performances/useUpcomingPerformances';
import { xShareUrl } from '~/utils/share';
import { toAppUrl } from '~/utils/url';
import { eventMarkTitle, eventPath } from './ArchiveEvent';
import { EventTag } from './EventTag';
import { isMedia, kindLabel, type GroupEventDetail } from './events';
import { splitPerformers } from './performers';

const GUEST_LIMIT = 12;
const SETLIST_DAYS = 7;
/** Somebody appears there; at the others members meet the visitors. */
const ON_STAGE = new Set([
  'live',
  'release',
  'talk',
  'recording',
  'media',
  'stage',
  'reading',
  'screening',
  'stream',
  'birthday',
  'event'
]);

export function GroupEventPage({ event }: { event: GroupEventDetail }) {
  const { attended, toggle, loading } = useAttendanceToggle();
  const today = usePerformanceToday();
  const [allGuests, setAllGuests] = useState(false);
  const marked = attended.has(event.id);
  const coming = isComing(event, today);
  const media = isMedia(event.kind);
  const isOn = event.status === 'scheduled';
  const days = daysUntil(event.date, today);
  const mayGetSetlist = event.kind === 'live' && isOn && days <= 0 && days >= -SETLIST_DAYS;
  const times = [
    event.doorsTime ? `開場 ${event.doorsTime}` : '',
    event.startTime ? `${media ? '' : '開演 '}${event.startTime}` : '',
    event.endTime ? `終演 ${event.endTime}` : ''
  ].filter(Boolean);
  const { members, guests } = splitPerformers(event.performers);
  const shownGuests = allGuests ? guests : guests.slice(0, GUEST_LIMIT);
  const venue = getPerformanceVenue({}, event);
  const shareHref = xShareUrl(
    `${eventMarkTitle(event)}${marked && !coming && !media ? ' に行きました' : ''}\n#ピュアリーモンスター`,
    new URL(eventPath(event), SITE_ORIGIN).href
  );

  return (
    <Stack gap="4">
      <Metadata
        title={event.title}
        description={`${formatDate(event.date)}${venue ? ` ${venue}` : ''}。${kindLabel(event.kind)}の日時と出演者。`}
        helmet
      />
      <Link href={toAppUrl('/performances')} alignSelf="start" color="fg.muted" fontSize="sm">
        <FaArrowLeft /> ライブ・イベントへ
      </Link>
      <PerformancePanel>
        <Stack gap="2">
          <HStack gap="2.5" alignItems="baseline" flexWrap="wrap">
            <Text color="fg.default" fontSize="sm" fontWeight="semibold">
              <time dateTime={event.date}>{formatDate(event.date)}</time>
              {event.endDate ? (
                <>
                  {' 〜 '}
                  <time dateTime={event.endDate}>{formatDate(event.endDate)}</time>
                </>
              ) : null}
            </Text>
            {times.length > 0 ? (
              <Text color="fg.muted" fontSize="sm">
                {times.join(' · ')}
              </Text>
            ) : null}
          </HStack>
          <Heading
            as="h1"
            textStyle="display"
            fontSize={{ base: '2xl', md: '4xl' }}
            fontWeight="900"
            lineHeight="1.35"
            overflowWrap="anywhere"
          >
            {event.title}
          </Heading>
          <HStack gap="2" alignItems="center" flexWrap="wrap">
            {venue ? (
              <Text color="fg.muted" fontSize="sm">
                {venue}
              </Text>
            ) : null}
            <EventTag kind={event.kind} status={event.status} />
          </HStack>
          <HStack gap="2" pt="1" flexWrap="wrap">
            {isOn || marked ? (
              <AttendButton
                attended={marked}
                upcoming={coming}
                watched={media}
                disabled={loading}
                title={eventMarkTitle(event)}
                onToggle={(next) => toggle(event.id, next)}
              />
            ) : null}
            <Button asChild size="sm" variant="outline" minH="11">
              <a href={shareHref} target="_blank" rel="noopener noreferrer">
                <FaXTwitter />
                Xに投稿
              </a>
            </Button>
          </HStack>
          {mayGetSetlist ? (
            <Link
              href={setlistPostsUrl(event.date)}
              target="_blank"
              rel="noopener noreferrer"
              display="inline-flex"
              alignItems="center"
              alignSelf="start"
              minH="11"
              color="accent.text"
              fontSize="sm"
              fontWeight="bold"
            >
              セトリをXで探す
            </Link>
          ) : null}
        </Stack>
      </PerformancePanel>
      {members.length + guests.length > 0 ? (
        <PerformancePanel>
          <Stack gap="2">
            <Heading as="h2" fontSize="xl" fontWeight="bold">
              {ON_STAGE.has(event.kind) ? '出演' : '参加メンバー'}
            </Heading>
            {members.length > 0 ? <Text overflowWrap="anywhere">{members.join('、')}</Text> : null}
            {guests.length > 0 ? (
              <Stack gap="1" alignItems="start">
                <Text color="fg.muted" fontSize="xs" fontWeight="semibold">
                  共演
                </Text>
                <Text color="fg.muted" fontSize="sm" overflowWrap="anywhere">
                  {shownGuests.join('、')}
                </Text>
                {guests.length > GUEST_LIMIT ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-expanded={allGuests}
                    onClick={() => setAllGuests((value) => !value)}
                    minH="11"
                  >
                    {allGuests ? '閉じる' : `${guests.length}組すべて見る`}
                  </Button>
                ) : null}
              </Stack>
            ) : null}
          </Stack>
        </PerformancePanel>
      ) : null}
      {event.collections.length > 0 ? (
        <PerformancePanel>
          <Stack gap="2" alignItems="start">
            <Heading as="h2" fontSize="xl" fontWeight="bold">
              この日発売のブロマイド
            </Heading>
            {event.collections.map((collection) => (
              <Link
                key={collection.id}
                href={toAppUrl(`/collections?c=${encodeURIComponent(collection.id)}`)}
                display="inline-flex"
                alignItems="center"
                minH="11"
                color="accent.text"
                fontWeight="bold"
              >
                {collection.title}
              </Link>
            ))}
          </Stack>
        </PerformancePanel>
      ) : null}
      <HStack role="group" aria-label="関連リンク" gap="1.5" flexWrap="wrap">
        {event.officialId ? (
          <SourceLink
            source={{
              url: `https://stand-up-project.jp/schedule/${event.officialId}`,
              title: '公式スケジュール'
            }}
            button
            label="公式"
          />
        ) : null}
        {event.eventernoteId ? (
          <SourceLink
            source={{
              url: `https://www.eventernote.com/events/${event.eventernoteId}`,
              title: 'Eventernote'
            }}
            button
            label="Eventernote"
          />
        ) : null}
      </HStack>
    </Stack>
  );
}
