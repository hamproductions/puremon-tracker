import { useId, type ElementType, type ReactNode } from 'react';
import { FaArrowUpRightFromSquare, FaChevronDown } from 'react-icons/fa6';
import { Box, Center, Grid, HStack, Stack, styled } from 'styled-system/jsx';
import { css } from 'styled-system/css';
import { Heading } from '~/components/ui/heading';
import { Link } from '~/components/ui/link';
import { Text } from '~/components/ui/text';
import type {
  PerformanceCatalog,
  PerformanceEvent,
  PerformanceRecord,
  PerformanceSource,
  SetlistEntry
} from '~/types/performance';
import { performancePath, songPath } from '~/features/performances/urls';
import { getEntryCostumeOverride, resolveCostumes } from './costumes';
import { ENTRY_TAG_LABELS } from '~/features/performances/entryTags';
import { toAppUrl } from '~/utils/url';
import {
  COVER_LABELS,
  ENTRY_KIND_LABELS,
  EVENT_FORMAT_LABELS,
  LENGTH_LABELS,
  ORGANIZER_ROLE_LABELS,
  formatDate,
  getPerformanceTimeLabel,
  getEntryArtists,
  getEvent,
  getOccasionLabel,
  getPerformanceVenue,
  getPerformanceSources,
  sourceUrlIsHttp
} from './format';

const PUBLIC_ROUTES = [
  { path: '/performances', label: 'ライブ・セットリスト', key: 'performances' },
  { path: '/songs', label: '楽曲', key: 'songs' },
  { path: '/stats', label: '統計', key: 'stats' }
] as const;

const TAG_COLOR_CLASSES = {
  full: css({ color: 'fg.default', bgColor: 'board.tile' }),
  half: css({ color: 'fg.default', bgColor: 'board.tile' }),
  unit: css({ color: 'fg.default', bgColor: 'board.tile' }),
  cover: css({ color: 'fg.default', bgColor: 'board.tile' }),
  unknown: css({ color: 'fg.muted', bgColor: 'bg.muted' }),
  neutral: css({ color: 'fg.default', bgColor: 'board.tile' }),
  eventLive: css({
    color: { base: '#274c8e', _dark: '#a7c9ff' },
    bgColor: { base: '#e8f0ff', _dark: '#20324c' }
  }),
  eventFestival: css({
    color: { base: '#60408c', _dark: '#d0b7f5' },
    bgColor: { base: '#f0eafa', _dark: '#342845' }
  }),
  eventHost: css({
    color: { base: '#765016', _dark: '#e9c887' },
    bgColor: { base: '#fbf0d9', _dark: '#3c311f' }
  }),
  eventGuest: css({
    color: { base: '#17605f', _dark: '#99d7d2' },
    bgColor: { base: '#e1f3ef', _dark: '#193b3b' }
  }),
  eventRelease: css({
    color: { base: '#23633d', _dark: '#a4dcb9' },
    bgColor: { base: '#e6f4e9', _dark: '#213a2c' }
  }),
  eventBirthday: css({
    color: { base: '#8a3459', _dark: '#f0b2cc' },
    bgColor: { base: '#fbe8ef', _dark: '#452737' }
  })
} as const;

export function PerformanceNavigation({ active }: { active: string }) {
  return (
    <HStack
      hideFrom="lg"
      gap="4"
      justifyContent="space-between"
      borderColor="board.border"
      borderBottomWidth="1px"
    >
      <HStack
        as="nav"
        aria-label="公演データ"
        gap={{ base: '4', sm: '6' }}
        alignSelf="end"
        overflowX="auto"
      >
        {PUBLIC_ROUTES.map((route) => (
          <Link
            key={route.key}
            href={toAppUrl(route.path)}
            aria-current={active === route.key ? 'page' : undefined}
            flexShrink="0"
            borderColor={active === route.key ? 'accent.default' : 'transparent'}
            borderBottomWidth="3px"
            py="2"
            color={active === route.key ? 'fg.default' : 'fg.muted'}
            textDecoration="none"
            fontSize="sm"
            fontWeight={active === route.key ? 'bold' : 'medium'}
            _hover={{ textDecoration: 'none', color: 'accent.text' }}
          >
            {route.label}
          </Link>
        ))}
      </HStack>
    </HStack>
  );
}

export function PerformancePageHeading({
  title,
  description,
  eyebrow,
  children,
  level = 'page'
}: {
  title: string;
  description?: string;
  eyebrow?: string;
  children?: ReactNode;
  level?: 'page' | 'section';
}) {
  return (
    <Stack gap="2">
      {eyebrow ? (
        <Text color="accent.text" fontSize="xs" fontWeight="bold" letterSpacing="0.08em">
          {eyebrow}
        </Text>
      ) : null}
      <HStack gap="4" justifyContent="space-between" alignItems="start">
        <Stack gap="1" minW="0">
          <Heading
            as={(level === 'page' ? 'h1' : 'h2') as ElementType}
            textStyle={level === 'page' ? 'display' : undefined}
            fontSize={level === 'page' ? { base: '2xl', md: '3xl' } : { base: 'lg', md: 'xl' }}
            fontWeight={level === 'section' ? 'semibold' : undefined}
            lineHeight={level === 'page' ? '1.35' : '1.4'}
            wordBreak="keep-all"
            overflowWrap="anywhere"
          >
            {title}
          </Heading>
          {description ? (
            <Text color="fg.muted" fontSize={{ base: 'sm', md: 'md' }}>
              {description}
            </Text>
          ) : null}
        </Stack>
        {children}
      </HStack>
    </Stack>
  );
}

export function PerformancePanel({ children }: { children: ReactNode }) {
  return (
    <Box
      borderColor="board.border"
      borderRadius="2xl"
      borderWidth="1px"
      p="4"
      bgColor="board.panelSolid"
    >
      {children}
    </Box>
  );
}

export function PerformanceSelect({
  label,
  value,
  onChange,
  children
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  const id = `performance-select-${useId()}`;
  return (
    <Stack flex="1 1 0" gap="1" minW="0">
      <styled.label htmlFor={id} color="fg.muted" fontSize="xs" fontWeight="semibold">
        {label}
      </styled.label>
      <Box position="relative">
        <styled.select
          id={id}
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
          appearance="none"
          borderColor="border.default"
          borderRadius="l2"
          borderWidth="1px"
          w="full"
          minW="0"
          h="10"
          pl="3"
          pr="9"
          color="fg.default"
          fontSize="sm"
          bgColor="bg.default"
        >
          {children}
        </styled.select>
        <Box
          aria-hidden="true"
          position="absolute"
          top="50%"
          right="3"
          transform="translateY(-50%)"
          color="fg.muted"
          pointerEvents="none"
        >
          <FaChevronDown size={12} />
        </Box>
      </Box>
    </Stack>
  );
}

export function PerformanceState({
  title,
  description,
  children
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <PerformancePanel>
      <Stack role="status" gap="3" alignItems="start">
        <Stack gap="1">
          <Heading as="h2" fontSize="md">
            {title}
          </Heading>
          {description ? (
            <Text color="fg.muted" fontSize="sm">
              {description}
            </Text>
          ) : null}
        </Stack>
        {children}
      </Stack>
    </PerformancePanel>
  );
}

export function PerformanceTag({
  children,
  kind = 'neutral'
}: {
  children: ReactNode;
  kind?: keyof typeof TAG_COLOR_CLASSES;
}) {
  return (
    <styled.span
      className={TAG_COLOR_CLASSES[kind]}
      display="inline-flex"
      flexShrink="0"
      alignItems="center"
      borderRadius="full"
      minH="5"
      py="0.5"
      px="2"
      fontSize="xs"
      fontWeight="semibold"
      lineHeight="1.3"
      whiteSpace="nowrap"
    >
      {children}
    </styled.span>
  );
}

export function EventTags({ event }: { event: PerformanceEvent }) {
  return (
    <HStack gap="1.5" flexWrap="wrap">
      {event.format !== 'unknown' ? (
        <PerformanceTag kind={event.format === 'festival' ? 'eventFestival' : 'eventLive'}>
          {EVENT_FORMAT_LABELS[event.format]}
        </PerformanceTag>
      ) : null}
      {event.organizerRole !== 'unknown' &&
      (event.organizerRole !== 'guest' || event.format === 'unknown') ? (
        <PerformanceTag kind={event.organizerRole === 'guest' ? 'eventGuest' : 'eventHost'}>
          {ORGANIZER_ROLE_LABELS[event.organizerRole]}
        </PerformanceTag>
      ) : null}
      {event.access !== 'unknown' ? (
        <PerformanceTag>
          {event.access === 'hybrid' ? '現地・配信' : event.access === 'stream' ? '配信' : '現地'}
        </PerformanceTag>
      ) : null}
      {event.occasions.map((occasion) => (
        <PerformanceTag
          key={occasion}
          kind={
            occasion === 'release event'
              ? 'eventRelease'
              : occasion === 'birthday'
                ? 'eventBirthday'
                : occasion === 'anniversary'
                  ? 'eventHost'
                  : occasion === 'seasonal'
                    ? 'eventFestival'
                    : 'eventLive'
          }
        >
          {getOccasionLabel(occasion)}
        </PerformanceTag>
      ))}
    </HStack>
  );
}

export function MemberCredits({
  catalog,
  memberIds,
  memberScopes,
  artistNames = [],
  inline = false
}: {
  catalog: PerformanceCatalog;
  memberIds: string[];
  memberScopes?: Record<string, string>;
  artistNames?: string[];
  inline?: boolean;
}) {
  const members = catalog.members.filter((member) => memberIds.includes(member.id));
  if (members.length === 0 && artistNames.length === 0) {
    return null;
  }
  return (
    <Stack display={inline ? 'contents' : undefined} gap="1.5">
      {artistNames.length > 0 ? (
        <HStack display={inline ? 'contents' : undefined} gap="1.5" flexWrap="wrap">
          {artistNames.map((name) =>
            inline ? (
              <Text key={name} color="fg.muted" fontSize="xs">
                {name}
              </Text>
            ) : (
              <PerformanceTag key={name} kind="unit">
                {name}
              </PerformanceTag>
            )
          )}
        </HStack>
      ) : null}
      {members.length > 0 ? (
        <HStack
          role="group"
          aria-label={`歌唱メンバー: ${members
            .map((member) => {
              const scope = memberScopes?.[member.id]?.trim();
              return scope ? `${member.name} ${scope}` : member.name;
            })
            .join('、')}`}
          display={inline ? 'contents' : undefined}
          gap="1.5"
          flexWrap="wrap"
        >
          {members.map((member) => (
            <HStack key={member.id} gap="1" alignItems="center" minH="6">
              <Center
                aria-hidden="true"
                style={{ backgroundColor: member.color }}
                flexShrink="0"
                borderColor="board.border"
                borderRadius="full"
                borderWidth="1px"
                w="2.5"
                h="2.5"
              />
              <Text color="fg.muted" fontSize="xs">
                {member.name}
                {memberScopes?.[member.id]?.trim()
                  ? ` · ${memberScopes[member.id].trim().replace(/から最後まで$/, '〜')}`
                  : ''}
              </Text>
            </HStack>
          ))}
        </HStack>
      ) : null}
    </Stack>
  );
}

export function CostumeCredits({
  catalog,
  assignments
}: {
  catalog: PerformanceCatalog;
  assignments?: PerformanceRecord['costumes'];
}) {
  const costumes = resolveCostumes(catalog, assignments);
  if (costumes.length === 0) return null;
  return (
    <HStack aria-label="衣装" gap="2" fontSize="sm" flexWrap="wrap">
      <Text color="fg.muted">衣装</Text>
      {costumes.map(({ costume, members }, index) => (
        <HStack key={`${costume.id}-${index}`} gap="1.5" flexWrap="wrap">
          {index > 0 ? <Text color="fg.muted">／</Text> : null}
          <Text color="fg.default">{costume.name}</Text>
          {members.map((member) => (
            <HStack key={member.id} title={member.name} gap="1">
              <Center
                aria-hidden="true"
                style={{ backgroundColor: member.color }}
                borderColor="board.border"
                borderRadius="full"
                borderWidth="1px"
                w="2.5"
                h="2.5"
              />
              {!costume.name.includes(member.name) ? (
                <Text color="fg.muted">{member.name}</Text>
              ) : null}
            </HStack>
          ))}
        </HStack>
      ))}
    </HStack>
  );
}

export function SourceLink({
  source,
  compact = false,
  label,
  button = false
}: {
  source: Pick<PerformanceSource, 'url' | 'title'>;
  compact?: boolean;
  label?: string;
  button?: boolean;
}) {
  if (!sourceUrlIsHttp(source.url)) return null;
  return (
    <Link
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label || (compact ? '出典' : source.title || '情報源')}${source.title && source.title !== label ? `: ${source.title}` : ''}を開く`}
      title={source.title || '情報源'}
      display="inline-flex"
      gap="1"
      justifyContent="center"
      alignItems="center"
      borderColor={button || compact ? 'board.border' : undefined}
      borderRadius="md"
      borderWidth={button || compact ? '1px' : undefined}
      w={compact ? '11' : undefined}
      minW={compact ? '11' : undefined}
      minH={compact || button ? '11' : undefined}
      py={button || compact ? '2' : undefined}
      px={compact ? '2' : button ? '3' : undefined}
      fontSize={compact ? 'xs' : 'sm'}
      bgColor={button ? 'board.panel' : undefined}
      _hover={{ bgColor: 'board.tile', textDecoration: 'none' }}
    >
      {compact ? (
        label || '出典'
      ) : (
        <>
          {label || source.title || '情報源'}
          <styled.span aria-hidden="true" display="inline-block" ml="1.5">
            <FaArrowUpRightFromSquare size={10} />
          </styled.span>
        </>
      )}
    </Link>
  );
}

export function SourceDetails({
  sources,
  manualSetlist
}: {
  sources: PerformanceSource[];
  manualSetlist?: PerformanceRecord['manualSetlist'];
}) {
  if (sources.length === 0 && !manualSetlist) return null;
  return (
    <Box role="group" aria-label="関連リンク">
      <HStack gap="1.5" flexWrap="wrap">
        {manualSetlist?.reviewed ? (
          <SourceLink
            source={{ url: manualSetlist.referenceUrl, title: 'セットリスト画像' }}
            button
            label="セットリスト画像"
          />
        ) : null}
        {sources.map((source) => (
          <SourceLink
            key={source.id}
            source={source}
            button
            label={
              source.kind === 'tweet'
                ? `${source.title.startsWith('Setlist by ') ? 'セトリ' : '関連投稿'} ${source.title.replace(/^Setlist by /, '')}`
                : source.kind === 'eventernote'
                  ? 'Eventernote'
                  : source.title === '衣装写真'
                    ? '衣装写真'
                    : source.title.includes('タイムテーブル')
                      ? 'タイムテーブル'
                      : '公式'
            }
          />
        ))}
      </HStack>
    </Box>
  );
}

export function PerformanceCard({
  catalog,
  performance,
  query = ''
}: {
  catalog: PerformanceCatalog;
  performance: PerformanceRecord;
  query?: string;
}) {
  const event = getEvent(catalog, performance.eventId);
  if (!event) return null;
  const time = getPerformanceTimeLabel(performance, event);
  const querySuffix = query ? `?${query}` : '';
  const songs = performance.entries.filter((entry) => entry.kind === 'song').length;
  return (
    <Link
      href={`${toAppUrl(performancePath(performance, event))}${querySuffix}`}
      display="block"
      borderColor="board.border"
      borderTopWidth="1px"
      color="fg.default"
      textDecoration="none"
      _first={{ borderTopWidth: '0' }}
      _hover={{ textDecoration: 'none' }}
    >
      <Box py="3" _hover={{ bgColor: 'board.tile' }}>
        <Grid gap="3" gridTemplateColumns={{ base: '5.5rem minmax(0, 1fr)', md: '7rem 1fr' }}>
          <Stack gap="0.5" alignItems="start">
            <Text color="accent.text" fontSize="sm" fontWeight="semibold" whiteSpace="nowrap">
              <time dateTime={event.date} title={formatDate(event.date)}>
                {event.date.replaceAll('-', '/')}
              </time>
            </Text>
            {time ? (
              <Text color="fg.muted" fontSize="xs">
                {time}
              </Text>
            ) : null}
          </Stack>
          <Stack gap="1.5" minW="0">
            <HStack gap="2" justifyContent="space-between" alignItems="start">
              <Heading as="h2" minW="0" fontSize="md" lineHeight="1.35">
                {event.title}
              </Heading>
              <PerformanceTag>{songs}曲</PerformanceTag>
            </HStack>
            <Text color="fg.muted" fontSize="sm" lineClamp="1">
              {getPerformanceVenue(performance, event)}
              {event.region ? ` · ${event.region}` : ''}
            </Text>
            {performance.label ? (
              <Text color="fg.muted" fontSize="xs">
                {performance.label}
              </Text>
            ) : null}
            <EventTags event={event} />
            <CostumeCredits catalog={catalog} assignments={performance.costumes} />
          </Stack>
        </Grid>
      </Box>
    </Link>
  );
}

export function AbsenceCredits({
  catalog,
  participation,
  entryId,
  songOnly = false
}: {
  catalog: PerformanceCatalog;
  participation: PerformanceRecord['participation'];
  entryId?: string;
  songOnly?: boolean;
}) {
  const scoped = participation.filter(
    (item) =>
      (!songOnly && item.scope === 'event') || (entryId && item.scope === `entry:${entryId}`)
  );
  const groups = [false, true].map((announced) => {
    const records = scoped.filter((item) =>
      announced
        ? item.announcedStatus === 'absent' && item.actualStatus === 'unknown'
        : item.actualStatus === 'absent'
    );
    const ids = new Set(records.map((item) => item.memberId));
    const label = records.some((item) => item.scope === 'event') ? '欠席' : '不参加';
    return {
      label: announced ? `${label}の発表` : label,
      members: catalog.members.filter((member) => ids.has(member.id))
    };
  });
  if (!groups.some((group) => group.members.length)) return null;
  return (
    <Stack gap="1">
      {groups
        .filter((group) => group.members.length)
        .map(({ label, members }) => (
          <HStack
            key={label}
            aria-label={`${label}メンバー`}
            gap="1.5"
            fontSize="xs"
            flexWrap="wrap"
          >
            <Text color="fg.muted">{label}</Text>
            {members.map((member) => (
              <HStack key={member.id} gap="1" alignItems="center">
                <Center
                  aria-hidden="true"
                  style={{ backgroundColor: member.color }}
                  position="relative"
                  flexShrink="0"
                  borderColor="board.border"
                  borderRadius="full"
                  borderWidth="1px"
                  w="3"
                  h="3"
                >
                  <Box
                    position="absolute"
                    transform="rotate(-45deg)"
                    borderColor="board.panelSolid"
                    borderWidth="1px"
                    w="3.5"
                    h="0.5"
                    bgColor="fg.default"
                  />
                </Center>
                <Text color="fg.default">{member.name}</Text>
              </HStack>
            ))}
          </HStack>
        ))}
    </Stack>
  );
}

export function SetlistEntryCard({
  catalog,
  entry,
  participation = [],
  performanceCostumes,
  songNumber,
  songQuery = ''
}: {
  catalog: PerformanceCatalog;
  entry: SetlistEntry;
  participation?: PerformanceRecord['participation'];
  performanceCostumes?: PerformanceRecord['costumes'];
  songNumber?: number;
  songQuery?: string;
}) {
  const songParams = new URLSearchParams(songQuery);
  songParams.set('from', 'performances');
  songParams.set('entry', entry.id);
  const song = catalog.songs.find((candidate) => candidate.id === entry.songId);
  const artists = getEntryArtists(catalog, entry);
  const filmingRemark = /撮影可|撮可/.test(entry.arrangement);
  const originalArtist =
    song?.originalArtist ||
    entry.evidence.find((item) => item.fieldPath === 'originalArtist')?.quote;
  const originalArtistSource = catalog.sources.find(
    (source) =>
      source.id === entry.evidence.find((item) => item.fieldPath === 'originalArtist')?.sourceId
  );
  return (
    <Box
      id={`entry-${entry.id}`}
      display="grid"
      gap="3"
      gridTemplateColumns="2rem minmax(0, 1fr)"
      borderColor="board.border"
      borderTopWidth="1px"
      py={entry.kind === 'song' ? '2' : '1.5'}
      scrollMarginTop="20"
      _first={{ borderTopWidth: '0' }}
    >
      <Text
        flexShrink="0"
        pt="1"
        color="fg.muted"
        fontSize="xs"
        fontVariantNumeric="tabular-nums"
        whiteSpace="nowrap"
      >
        {entry.kind === 'song' ? String(songNumber ?? entry.position).padStart(2, '0') : ''}
      </Text>
      <Stack gap="1" minW="0">
        <HStack gap="2" alignItems="center" minW="0" flexWrap="wrap">
          <Heading as="h3" flex="0 1 auto" minW="0" fontSize="md" lineHeight="1.35">
            {song && song.repertoire !== 'external' && entry.coverStatus !== 'cover' ? (
              <Link
                href={`${toAppUrl(songPath(song))}?${songParams}`}
                color="accent.text"
                _hover={{ textDecoration: 'underline', textUnderlineOffset: '3px' }}
              >
                {song.title}
              </Link>
            ) : (
              entry.rawTitle || ENTRY_KIND_LABELS[entry.kind]
            )}
          </Heading>
          {entry.tags?.map((tag) => (
            <PerformanceTag key={tag} kind="eventRelease">
              {ENTRY_TAG_LABELS[tag]}
            </PerformanceTag>
          ))}
          {entry.kind === 'song' &&
          ((entry.lengthVariant !== 'unspecified' && entry.lengthVariant !== 'full') ||
            entry.coverStatus === 'cover') ? (
            <HStack gap="1" alignItems="start" flexWrap="wrap">
              {entry.lengthVariant !== 'unspecified' &&
              entry.lengthVariant !== 'full' &&
              !(entry.lengthVariant === 'other' && entry.arrangement) ? (
                <PerformanceTag
                  kind={
                    entry.lengthVariant === 'other'
                      ? 'neutral'
                      : entry.lengthVariant === 'half' ||
                          entry.lengthVariant === 'one_chorus' ||
                          entry.lengthVariant === 'short'
                        ? 'half'
                        : 'full'
                  }
                >
                  {entry.lengthVariant === 'other' ? 'その他' : LENGTH_LABELS[entry.lengthVariant]}
                </PerformanceTag>
              ) : null}
              {entry.coverStatus === 'cover' ? (
                <PerformanceTag kind="cover">{COVER_LABELS[entry.coverStatus]}</PerformanceTag>
              ) : null}
            </HStack>
          ) : entry.kind !== 'song' &&
            entry.kind !== 'unknown' &&
            entry.rawTitle !== ENTRY_KIND_LABELS[entry.kind] ? (
            <PerformanceTag>{ENTRY_KIND_LABELS[entry.kind]}</PerformanceTag>
          ) : null}
          {entry.kind === 'song' ? (
            <>
              {entry.section !== 'main' || entry.medleyGroup || entry.arrangement ? (
                <HStack gap="1" flexWrap="wrap">
                  {entry.section !== 'main' ? (
                    <PerformanceTag>
                      {entry.section === 'encore' ? 'アンコール' : 'ダブルアンコール'}
                    </PerformanceTag>
                  ) : null}
                  {entry.medleyGroup ? (
                    <PerformanceTag>メドレー · {entry.medleyGroup}</PerformanceTag>
                  ) : null}
                  {entry.arrangement ? (
                    filmingRemark ? (
                      <Text color="fg.muted" fontSize="xs">
                        {entry.arrangement}
                      </Text>
                    ) : (
                      <PerformanceTag>{entry.arrangement}</PerformanceTag>
                    )
                  ) : null}
                </HStack>
              ) : null}
            </>
          ) : null}
          {entry.kind === 'song' ? (
            <MemberCredits
              catalog={catalog}
              memberIds={entry.memberIds}
              memberScopes={entry.memberScopes}
              artistNames={artists.map((artist) => artist.name)}
              inline
            />
          ) : null}
        </HStack>
        {entry.kind === 'song' ? (
          <>
            <AbsenceCredits
              catalog={catalog}
              participation={participation}
              entryId={entry.id}
              songOnly
            />
            {entry.coverStatus === 'cover' && originalArtist ? (
              <Text color="fg.muted" fontSize="xs">
                原曲:{' '}
                {originalArtistSource ? (
                  <Link
                    href={originalArtistSource.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    color="fg.muted"
                    textDecoration="underline"
                  >
                    {originalArtist}
                  </Link>
                ) : (
                  originalArtist
                )}
              </Text>
            ) : null}
          </>
        ) : null}
        <CostumeCredits
          catalog={catalog}
          assignments={getEntryCostumeOverride(entry, performanceCostumes)}
        />
        {entry.durationSeconds != null ? (
          <Text color="fg.muted" fontSize="xs">
            曲の長さ:{Math.floor(entry.durationSeconds / 60)}分{entry.durationSeconds % 60}秒
          </Text>
        ) : null}
      </Stack>
    </Box>
  );
}

export function PerformanceSources({
  catalog,
  performance
}: {
  catalog: PerformanceCatalog;
  performance: PerformanceRecord;
}) {
  const creditSources = new Set(
    performance.entries.flatMap((entry) =>
      entry.evidence
        .filter((item) => item.fieldPath === 'originalArtist')
        .map((item) => item.sourceId)
    )
  );
  const event = catalog.events.find((event) => event.id === performance.eventId);
  const otherSources = new Set(
    [
      ...(event?.evidence ?? []),
      ...(performance.evidence ?? []),
      ...performance.entries.flatMap((entry) =>
        entry.evidence.filter((item) => item.fieldPath !== 'originalArtist')
      )
    ].map((item) => item.sourceId)
  );
  return (
    <SourceDetails
      sources={getPerformanceSources(catalog, performance).filter(
        (source) => !creditSources.has(source.id) || otherSources.has(source.id)
      )}
      manualSetlist={performance.manualSetlist}
    />
  );
}
