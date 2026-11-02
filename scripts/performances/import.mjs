import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { privateDir, readJson, root } from './state.mjs';
import { DEBUT_SONG_TITLES } from '../../src/features/performances/entryTags.ts';

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
const options = isCli ? parseArgs(process.argv.slice(2)) : {};
const supportedOptions = new Set([
  'input',
  'accounts',
  'posts',
  'apply',
  'plan',
  'url',
  'live-project-ref',
  'service-key-env',
  'admin-token-env',
  'export',
  'replace-reviewed-costumes'
]);
for (const name of Object.keys(options)) {
  if (!supportedOptions.has(name)) throw new Error(`Unsupported option: --${name}`);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UUID_NAMESPACE = Buffer.from('cddbeeb8340a5efb9b7a65af08e2bde1', 'hex');
const accountFileDefault = path.join(root, 'data/performances/accounts.json');
const postsFileDefault = path.join(privateDir, 'posts.json');

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index];
    if (!token.startsWith('--')) throw new Error(`Unexpected argument: ${token}`);
    const name = token.slice(2);
    if (parsed[name] !== undefined) throw new Error(`Option supplied more than once: --${name}`);
    const value = argv[index + 1];
    parsed[name] = !value || value.startsWith('--') ? true : argv[++index];
  }
  return parsed;
}

function uuidFor(kind, value) {
  const text = String(value);
  if (UUID_PATTERN.test(text)) return text.toLowerCase();
  const digest = createHash('sha1').update(UUID_NAMESPACE).update(`${kind}:${text}`).digest();
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function asArray(value, label) {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array.`);
  return value;
}

function requiredString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} is required.`);
  return value;
}

function validDate(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${label} must be a YYYY-MM-DD date.`);
  }
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  )
    throw new Error(`${label} must be a valid calendar date.`);
  return value;
}

function safeHttpsUrl(value, label, hosts = null) {
  let url;
  try {
    url = new URL(requiredString(value, label));
  } catch {
    throw new Error(`${label} must be an absolute HTTPS URL.`);
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    (hosts && !hosts.includes(url.hostname.toLowerCase()))
  ) {
    throw new Error(`${label} must use an allowed HTTPS source URL.`);
  }
  return url;
}

function clean(value) {
  if (Array.isArray(value)) return value.map(clean);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item !== undefined && item !== null)
      .map(([key, item]) => [key, clean(item)])
  );
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, stable(value[key])])
  );
}

function equal(left, right) {
  return JSON.stringify(stable(clean(left))) === JSON.stringify(stable(clean(right)));
}

function columnEqual(column, left, right) {
  if (column.endsWith('_at') && typeof left === 'string' && typeof right === 'string') {
    const leftTime = Date.parse(left);
    const rightTime = Date.parse(right);
    if (Number.isFinite(leftTime) && Number.isFinite(rightTime)) return leftTime === rightTime;
  }
  return equal(left, right);
}

function mapEvidence(items, sourceIds, label) {
  return asArray(items ?? [], label).map((item, index) => {
    const sourceId = uuidFor(
      'source',
      requiredString(item.sourceId, `${label}[${index}].sourceId`)
    );
    if (!sourceIds.has(sourceId))
      throw new Error(`${label}[${index}] refers to a source outside the catalog.`);
    const evidence = { ...item, sourceId };
    if (
      evidence.mediaIndex !== undefined &&
      (!Number.isInteger(evidence.mediaIndex) || evidence.mediaIndex < 0)
    ) {
      throw new Error(`${label}[${index}].mediaIndex must be a non-negative integer.`);
    }
    if (
      !String(evidence.quote ?? '').trim() &&
      evidence.mediaIndex === undefined &&
      evidence.fieldPath !== 'costumes'
    )
      throw new Error(`${label}[${index}] needs a quoted passage or media reference.`);
    return evidence;
  });
}

function normalizeCostumeAssignments(value, label, costumeIds, memberIds) {
  if (value === undefined) return undefined;
  const assignments = asArray(value, label).map((assignment, index) => {
    const costumeId = uuidFor(
      'costume',
      requiredString(assignment.costumeId, `${label}[${index}].costumeId`)
    );
    if (!costumeIds.has(costumeId))
      throw new Error(`${label}[${index}] references an unknown costume.`);
    const assignedMembers = asArray(assignment.memberIds, `${label}[${index}].memberIds`);
    if (
      new Set(assignedMembers).size !== assignedMembers.length ||
      assignedMembers.some((memberId) => !memberIds.has(memberId))
    )
      throw new Error(`${label}[${index}] contains an unknown or duplicate member ID.`);
    return { costumeId, memberIds: assignedMembers };
  });
  if (new Set(assignments.map((assignment) => assignment.costumeId)).size !== assignments.length)
    throw new Error(`${label} contains duplicate costume assignments.`);
  return assignments;
}

function normalizeCostumeReview(value, label) {
  if (value === undefined) return undefined;
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value.reviewed !== true ||
    typeof value.basis !== 'string' ||
    !value.basis.trim()
  ) {
    throw new Error(`${label} requires reviewed=true and a nonempty basis.`);
  }
  return { reviewed: true, basis: value.basis.trim() };
}

function normalizedCatalog(input, posts = readPostsCache) {
  if (
    !input ||
    input.version !== 1 ||
    !Array.isArray(input.performances) ||
    !Array.isArray(input.events)
  ) {
    throw new Error('Input must be a PerformanceCatalog JSON document, not an extraction file.');
  }
  const sources = asArray(input.sources, 'catalog.sources').map((source, index) => {
    if (!['tweet', 'official', 'eventernote'].includes(source.kind))
      throw new Error(`sources[${index}].kind is unsupported.`);
    safeHttpsUrl(
      source.url,
      `sources[${index}].url`,
      source.kind === 'tweet' ? ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'] : null
    );
    return {
      ...source,
      id: uuidFor('source', requiredString(source.id, `sources[${index}].id`)),
      title: source.title ?? '',
      mediaUrls: asArray(source.mediaUrls ?? [], `sources[${index}].mediaUrls`)
    };
  });
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  if (sourceById.size !== sources.length)
    throw new Error('Catalog contains duplicate source IDs after UUID normalization.');
  const sourceIds = new Set(sourceById.keys());

  const members = asArray(input.members, 'catalog.members');
  const memberIds = new Set(
    members.map((member) => requiredString(member.id, 'catalog member ID'))
  );
  if (memberIds.size !== members.length) throw new Error('Catalog contains duplicate member IDs.');
  const costumes = asArray(input.costumes ?? [], 'catalog.costumes').map((costume, index) => ({
    ...costume,
    id: uuidFor('costume', requiredString(costume.id, `catalog.costumes[${index}].id`)),
    name: requiredString(costume.name, `catalog.costumes[${index}].name`)
  }));
  const costumeIds = new Set(costumes.map((costume) => costume.id));
  if (costumeIds.size !== costumes.length)
    throw new Error('Catalog contains duplicate costume IDs.');
  const songs = asArray(input.songs, 'catalog.songs').map((song, index) => {
    if (!['original', 'external', 'unknown'].includes(song.repertoire))
      throw new Error(`songs[${index}].repertoire is unsupported.`);
    let releaseFields = {};
    if (song.releasedOn !== undefined) {
      const releasedOn = validDate(song.releasedOn, `songs[${index}].releasedOn`);
      const releaseEvidence = mapEvidence(
        song.releaseEvidence,
        sourceIds,
        `songs[${index}].releaseEvidence`
      );
      if (!releaseEvidence.length)
        throw new Error(`songs[${index}].releasedOn needs official source evidence.`);
      for (const [evidenceIndex, evidence] of releaseEvidence.entries()) {
        const source = sourceById.get(evidence.sourceId);
        if (
          evidence.fieldPath !== 'releasedOn' ||
          source.kind !== 'official' ||
          !evidence.quote ||
          !source.excerpt?.includes(evidence.quote)
        ) {
          throw new Error(
            `songs[${index}].releaseEvidence[${evidenceIndex}] must quote its official source.`
          );
        }
      }
      releaseFields = { releasedOn, releaseEvidence };
    } else if (song.releaseEvidence?.length) {
      throw new Error(`songs[${index}].releaseEvidence cannot exist without a release date.`);
    }
    return {
      ...song,
      id: uuidFor('song', requiredString(song.id, `songs[${index}].id`)),
      title: requiredString(song.title, `songs[${index}].title`),
      reading: song.reading ?? '',
      aliases: asArray(song.aliases ?? [], `songs[${index}].aliases`),
      ...releaseFields
    };
  });
  const artists = asArray(input.artists, 'catalog.artists').map((artist, index) => ({
    ...artist,
    id: uuidFor('artist', requiredString(artist.id, `artists[${index}].id`)),
    name: requiredString(artist.name, `artists[${index}].name`),
    memberIds: asArray(artist.memberIds ?? [], `artists[${index}].memberIds`)
  }));
  for (const [index, artist] of artists.entries()) {
    if (!['group', 'unit', 'solo', 'guest'].includes(artist.kind))
      throw new Error(`artists[${index}].kind is unsupported.`);
    for (const memberId of artist.memberIds)
      if (!memberIds.has(memberId))
        throw new Error(`artists[${index}] references unknown member ${memberId}.`);
  }
  const songIds = new Set(songs.map((song) => song.id));
  const artistIds = new Set(artists.map((artist) => artist.id));
  if (songIds.size !== songs.length || artistIds.size !== artists.length)
    throw new Error('Catalog contains duplicate song or artist IDs after UUID normalization.');

  const events = asArray(input.events, 'catalog.events').map((event, index) => {
    const normalized = {
      ...event,
      id: uuidFor('event', requiredString(event.id, `events[${index}].id`)),
      title: requiredString(event.title, `events[${index}].title`),
      date: validDate(event.date, `events[${index}].date`),
      venueName: requiredString(event.venueName, `events[${index}].venueName`),
      evidence: []
    };
    if (
      !['oneman', 'twoman', 'taiban', 'festival', 'other', 'unknown'].includes(event.format) ||
      !['host', 'cohost', 'guest', 'unknown'].includes(event.organizerRole) ||
      !['in_person', 'stream', 'hybrid', 'unknown'].includes(event.access) ||
      !['scheduled', 'completed', 'cancelled', 'postponed'].includes(event.status)
    ) {
      throw new Error(`events[${index}] contains an unsupported event classification.`);
    }
    asArray(event.occasions, `events[${index}].occasions`);
    if (event.eventernoteUrl)
      safeHttpsUrl(event.eventernoteUrl, `events[${index}].eventernoteUrl`, [
        'www.eventernote.com',
        'eventernote.com'
      ]);
    if (event.officialUrl) safeHttpsUrl(event.officialUrl, `events[${index}].officialUrl`);
    normalized.evidence = mapEvidence(event.evidence, sourceIds, `events[${index}].evidence`);
    if (!normalized.evidence.length)
      throw new Error(`events[${index}] has no source evidence for its match.`);
    const evidenceSources = normalized.evidence.map((item) => sourceById.get(item.sourceId));
    if (!evidenceSources.some((source) => source.kind !== 'tweet'))
      throw new Error(`events[${index}] has no official-site or Eventernote match evidence.`);
    if (
      event.eventernoteUrl &&
      !evidenceSources.some(
        (source) =>
          source.kind === 'eventernote' &&
          new URL(source.url).href === new URL(event.eventernoteUrl).href
      )
    ) {
      throw new Error(
        `events[${index}] Eventernote URL is not supported by matching Eventernote evidence.`
      );
    }
    return normalized;
  });
  const eventById = new Map(events.map((event) => [event.id, event]));
  if (eventById.size !== events.length)
    throw new Error('Catalog contains duplicate event IDs after UUID normalization.');

  const performances = asArray(input.performances, 'catalog.performances').map(
    (performance, index) => {
      if (performance.status !== 'published')
        throw new Error(`performances[${index}] is not explicitly marked published.`);
      if (typeof performance.label !== 'string')
        throw new Error(`performances[${index}].label must be a string.`);
      if (
        performance.stageVenueName !== undefined &&
        (typeof performance.stageVenueName !== 'string' ||
          !performance.stageVenueName.trim() ||
          performance.stageVenueName.length > 250)
      )
        throw new Error(
          `performances[${index}].stageVenueName must be a nonempty venue name of at most 250 characters.`
        );
      if (
        !['scheduled', 'actual', 'unknown'].includes(performance.durationBasis) ||
        !['complete', 'partial', 'unknown'].includes(performance.completeness)
      ) {
        throw new Error(`performances[${index}] contains an unsupported duration classification.`);
      }
      const eventId = uuidFor(
        'event',
        requiredString(performance.eventId, `performances[${index}].eventId`)
      );
      const event = eventById.get(eventId);
      if (!event) throw new Error(`performances[${index}] points to an unmatched event.`);
      const normalized = {
        ...performance,
        id: uuidFor('performance', requiredString(performance.id, `performances[${index}].id`)),
        eventId,
        status: 'published',
        sourceSlots: asArray(
          performance.sourceSlots ?? [],
          `performances[${index}].sourceSlots`
        ).map((binding, bindingIndex) => {
          const sourceId = uuidFor(
            'source',
            requiredString(
              binding.sourceId,
              `performances[${index}].sourceSlots[${bindingIndex}].sourceId`
            )
          );
          if (
            sourceById.get(sourceId)?.kind !== 'tweet' ||
            !Number.isInteger(binding.slotIndex) ||
            binding.slotIndex < 0
          )
            throw new Error(`performances[${index}] contains an invalid source-slot binding.`);
          return { sourceId, slotIndex: binding.slotIndex };
        }),
        evidence: mapEvidence(performance.evidence, sourceIds, `performances[${index}].evidence`),
        entries: asArray(performance.entries, `performances[${index}].entries`).map(
          (entry, entryIndex) => {
            if (
              !Array.isArray(entry.evidence) ||
              (entry.evidence.length === 0 && !performance.manualSetlist)
            )
              throw new Error(`performances[${index}].entries[${entryIndex}] has no evidence.`);
            if (
              !Number.isInteger(entry.position) ||
              entry.position < 1 ||
              !['song', 'mc', 'se', 'interlude', 'unknown'].includes(entry.kind) ||
              !['full', 'half', 'one_chorus', 'short', 'other', 'unspecified'].includes(
                entry.lengthVariant
              ) ||
              !['original', 'cover', 'unknown'].includes(entry.coverStatus) ||
              !['main', 'encore', 'double_encore'].includes(entry.section)
            ) {
              throw new Error(
                `performances[${index}].entries[${entryIndex}] contains unsupported setlist fields.`
              );
            }
            const songId = entry.songId ? uuidFor('song', entry.songId) : null;
            const tags = asArray(
              entry.tags ?? [],
              `performances[${index}].entries[${entryIndex}].tags`
            );
            if (new Set(tags).size !== tags.length || tags.some((tag) => tag !== 'debut'))
              throw new Error(
                `performances[${index}].entries[${entryIndex}] has unsupported tags.`
              );
            if (tags.includes('debut')) {
              const song = songs.find((song) => song.id === songId);
              const evidence = entry.evidence.find(
                (evidence) =>
                  evidence.fieldPath === 'tags.debut' &&
                  typeof evidence.quote === 'string' &&
                  evidence.quote.includes(song?.title ?? '\u0000') &&
                  /初披露|初お披露目|新曲[\s\S]*お披露目/.test(evidence.quote) &&
                  sourceById
                    .get(uuidFor('source', evidence.sourceId))
                    ?.excerpt?.includes(evidence.quote)
              );
              if (entry.kind !== 'song' || !DEBUT_SONG_TITLES.has(song?.title) || !evidence)
                throw new Error(
                  `performances[${index}].entries[${entryIndex}] needs eligible song and exact debut evidence.`
                );
            }
            if (songId && !songIds.has(songId))
              throw new Error(
                `performances[${index}].entries[${entryIndex}] references a missing song.`
              );
            const mappedArtistIds = asArray(
              entry.artistIds ?? [],
              `performances[${index}].entries[${entryIndex}].artistIds`
            ).map((id) => uuidFor('artist', id));
            if (mappedArtistIds.some((id) => !artistIds.has(id)))
              throw new Error(
                `performances[${index}].entries[${entryIndex}] references a missing artist.`
              );
            const memberIds = asArray(
              entry.memberIds ?? [],
              `performances[${index}].entries[${entryIndex}].memberIds`
            );
            const memberScopes = entry.memberScopes ?? {};
            if (!memberScopes || typeof memberScopes !== 'object' || Array.isArray(memberScopes))
              throw new Error(
                `performances[${index}].entries[${entryIndex}].memberScopes must be an object.`
              );
            for (const [memberId, scope] of Object.entries(memberScopes)) {
              if (
                !memberIds.includes(memberId) ||
                typeof scope !== 'string' ||
                !scope.trim() ||
                Array.from(scope).length > 500
              ) {
                throw new Error(
                  `performances[${index}].entries[${entryIndex}].memberScopes contains an invalid member scope.`
                );
              }
            }
            const evidence = mapEvidence(
              entry.evidence,
              sourceIds,
              `performances[${index}].entries[${entryIndex}].evidence`
            );
            const entryCostumes = normalizeCostumeAssignments(
              entry.costumes,
              `performances[${index}].entries[${entryIndex}].costumes`,
              costumeIds,
              memberIds
            );
            const costumeReview = normalizeCostumeReview(
              entry.costumeReview,
              `performances[${index}].entries[${entryIndex}].costumeReview`
            );
            if (
              entryCostumes?.length &&
              !costumeReview &&
              !evidence.some((item) => item.fieldPath === 'costumes')
            )
              throw new Error(
                `performances[${index}].entries[${entryIndex}] costume assignments need field evidence or explicit owner review.`
              );
            return {
              ...entry,
              id: uuidFor(
                'entry',
                requiredString(entry.id, `performances[${index}].entries[${entryIndex}].id`)
              ),
              songId,
              tags,
              medleyGroup: entry.medleyGroup ?? '',
              memberIds,
              memberScopes,
              artistIds: mappedArtistIds,
              evidence,
              ...(entryCostumes !== undefined ? { costumes: entryCostumes } : {}),
              ...(costumeReview !== undefined ? { costumeReview } : {})
            };
          }
        ),
        participation: asArray(
          performance.participation ?? [],
          `performances[${index}].participation`
        ).map((item, participationIndex) => {
          if (
            !['present', 'absent', 'partial', 'unknown'].includes(item.announcedStatus) ||
            !['present', 'absent', 'partial', 'unknown'].includes(item.actualStatus)
          ) {
            throw new Error(
              `performances[${index}].participation[${participationIndex}] contains an unsupported status.`
            );
          }
          const ownerReviewedAbsence =
            item.actualStatus === 'absent' &&
            item.announcedStatus === 'unknown' &&
            typeof item.reason === 'string' &&
            item.reason.startsWith('Owner-reviewed correction: ') &&
            item.reason.slice('Owner-reviewed correction: '.length).trim().length > 0 &&
            (item.scope === 'event' ||
              performance.entries.some(
                (entry) => item.scope === `entry:${uuidFor('entry', entry.id)}`
              ));
          if (
            (item.announcedStatus !== 'unknown' || item.actualStatus !== 'unknown') &&
            !item.evidence?.length &&
            !ownerReviewedAbsence
          ) {
            throw new Error(
              `performances[${index}].participation[${participationIndex}] has a stated status without evidence.`
            );
          }
          return {
            ...item,
            evidence: mapEvidence(
              item.evidence,
              sourceIds,
              `performances[${index}].participation[${participationIndex}].evidence`
            )
          };
        })
      };
      if (!normalized.entries.length)
        throw new Error(`performances[${index}] has no reviewed entries.`);
      normalized.costumes = normalizeCostumeAssignments(
        performance.costumes,
        `performances[${index}].costumes`,
        costumeIds,
        memberIds
      );
      normalized.costumeReview = normalizeCostumeReview(
        performance.costumeReview,
        `performances[${index}].costumeReview`
      );
      if (
        normalized.costumes?.length &&
        !normalized.costumeReview &&
        !normalized.evidence.some((item) => item.fieldPath === 'costumes')
      )
        throw new Error(
          `performances[${index}] costume assignments need field evidence or explicit owner review.`
        );
      for (const entry of normalized.entries) {
        for (const memberId of entry.memberIds)
          if (!memberIds.has(memberId))
            throw new Error(`performances[${index}] references unknown member ${memberId}.`);
      }
      if (
        new Set(normalized.entries.map((entry) => entry.position)).size !==
          normalized.entries.length ||
        new Set(normalized.entries.map((entry) => entry.id)).size !== normalized.entries.length
      ) {
        throw new Error(`performances[${index}] contains duplicate entry positions or IDs.`);
      }
      for (const item of normalized.participation)
        if (!memberIds.has(item.memberId))
          throw new Error(
            `performances[${index}] references unknown participating member ${item.memberId}.`
          );
      const referenced = new Set([
        ...normalized.sourceSlots.map((binding) => binding.sourceId),
        ...event.evidence.map((item) => item.sourceId),
        ...normalized.evidence.map((item) => item.sourceId),
        ...normalized.entries.flatMap((entry) => entry.evidence.map((item) => item.sourceId)),
        ...normalized.participation.flatMap((item) =>
          item.evidence.map((evidence) => evidence.sourceId)
        ),
        ...asArray(performance.sourceIds ?? [], `performances[${index}].sourceIds`).map((id) =>
          uuidFor('source', id)
        )
      ]);
      for (const sourceId of referenced)
        if (!sourceIds.has(sourceId))
          throw new Error(`performances[${index}] references a source missing from the catalog.`);
      normalized.sourceIds = [...referenced].sort();
      normalized.revisionId = null;
      normalized.revisionNumber = 0;
      normalized.notes = performance.notes ?? '';
      for (const evidence of [
        ...event.evidence,
        ...normalized.evidence,
        ...normalized.entries.flatMap((entry) => entry.evidence),
        ...normalized.participation.flatMap((item) => item.evidence)
      ]) {
        const source = sourceById.get(evidence.sourceId);
        if (evidence.mediaIndex !== undefined && evidence.mediaIndex >= source.mediaUrls.length) {
          throw new Error(`performances[${index}] evidence points outside source media.`);
        }
        if (source.kind === 'tweet' && evidence.mediaIndex === undefined && evidence.quote) {
          const postId = source.url.match(/\/status\/(\d+)/)?.[1];
          const post = postId ? posts[postId] : null;
          if (!post || !normalizeQuote(post.text).includes(normalizeQuote(evidence.quote))) {
            throw new Error(
              `performances[${index}] has tweet text evidence that does not match the cached post.`
            );
          }
        }
      }
      return normalized;
    }
  );
  const performanceIds = new Set(performances.map((performance) => performance.id));
  if (performanceIds.size !== performances.length)
    throw new Error('Catalog contains duplicate performance IDs after UUID normalization.');
  const bindings = performances.flatMap((performance) =>
    performance.sourceSlots.map((binding) => `${binding.sourceId}:${binding.slotIndex}`)
  );
  if (new Set(bindings).size !== bindings.length)
    throw new Error('Catalog contains duplicate source-slot bindings.');
  return { ...input, events, performances, sources, songs, artists, members, costumes };
}

let readPostsCache = {};

function normalizeQuote(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\s\u3000]+/g, '')
    .toLocaleLowerCase('ja-JP');
}

function usedCatalog(catalog) {
  const eventIds = new Set(catalog.performances.map((performance) => performance.eventId));
  const performances = catalog.performances;
  const songIds = new Set(
    performances.flatMap((performance) =>
      performance.entries.map((entry) => entry.songId).filter(Boolean)
    )
  );
  const artistIds = new Set(
    performances.flatMap((performance) => performance.entries.flatMap((entry) => entry.artistIds))
  );
  const sourceIds = new Set(performances.flatMap((performance) => performance.sourceIds));
  for (const performance of performances)
    for (const evidence of performance.evidence ?? []) sourceIds.add(evidence.sourceId);
  for (const song of catalog.songs.filter((item) => songIds.has(item.id)))
    for (const evidence of song.releaseEvidence ?? []) sourceIds.add(evidence.sourceId);
  for (const event of catalog.events.filter((item) => eventIds.has(item.id)))
    for (const evidence of event.evidence) sourceIds.add(evidence.sourceId);
  return {
    ...catalog,
    events: catalog.events.filter((event) => eventIds.has(event.id)),
    songs: catalog.songs.filter((song) => songIds.has(song.id)),
    artists: catalog.artists.filter((artist) => artistIds.has(artist.id)),
    sources: catalog.sources.filter((source) => sourceIds.has(source.id))
  };
}

function preserveExistingCostumes(catalog, currentCatalog) {
  const costumes = new Map((catalog.costumes ?? []).map((costume) => [costume.id, costume]));
  for (const costume of currentCatalog.costumes ?? []) costumes.set(costume.id, costume);
  catalog.costumes = [...costumes.values()];

  const sources = new Map(catalog.sources.map((source) => [source.id, source]));
  const currentSources = new Map(currentCatalog.sources.map((source) => [source.id, source]));
  const currentPerformances = new Map(
    currentCatalog.performances.map((performance) => [performance.id, performance])
  );
  for (const performance of catalog.performances) {
    const existing = currentPerformances.get(performance.id);
    if (!existing) continue;

    const hasPerformanceCostumeEvidence = (existing.evidence ?? []).some(
      (item) => item.fieldPath === 'costumes'
    );
    if (
      existing.costumes !== undefined ||
      existing.costumeReview !== undefined ||
      hasPerformanceCostumeEvidence
    ) {
      if (existing.costumes !== undefined) performance.costumes = existing.costumes;
      if (existing.costumeReview !== undefined) performance.costumeReview = existing.costumeReview;
      else if (existing.costumes !== undefined) delete performance.costumeReview;
      performance.evidence = preserveCostumeEvidence(performance.evidence, existing.evidence);
    }

    const existingEntries = new Map(existing.entries.map((entry) => [entry.id, entry]));
    for (const entry of performance.entries) {
      const existingEntry = existingEntries.get(entry.id);
      if (!existingEntry) continue;
      const hasEntryCostumeEvidence = (existingEntry.evidence ?? []).some(
        (item) => item.fieldPath === 'costumes'
      );
      if (
        existingEntry.costumes !== undefined ||
        existingEntry.costumeReview !== undefined ||
        hasEntryCostumeEvidence
      ) {
        if (existingEntry.costumes !== undefined) entry.costumes = existingEntry.costumes;
        if (existingEntry.costumeReview !== undefined)
          entry.costumeReview = existingEntry.costumeReview;
        else if (existingEntry.costumes !== undefined) delete entry.costumeReview;
        entry.evidence = preserveCostumeEvidence(entry.evidence, existingEntry.evidence);
      }
    }

    const costumeEvidence = [
      ...(performance.evidence ?? []).filter((item) => item.fieldPath === 'costumes'),
      ...performance.entries.flatMap((entry) =>
        (entry.evidence ?? []).filter((item) => item.fieldPath === 'costumes')
      )
    ];
    for (const sourceId of costumeEvidence.map((item) => item.sourceId)) {
      const source = currentSources.get(sourceId) ?? sources.get(sourceId);
      if (!source) throw new Error(`Existing costume evidence source ${sourceId} is missing.`);
      sources.set(sourceId, source);
      performance.sourceIds = [...new Set([...performance.sourceIds, sourceId])];
    }
  }
  catalog.sources = [...sources.values()];
}

function preserveCostumeEvidence(incoming, existing) {
  const evidence = [
    ...(incoming ?? []).filter((item) => item.fieldPath !== 'costumes'),
    ...(existing ?? []).filter((item) => item.fieldPath === 'costumes')
  ];
  return [...new Map(evidence.map((item) => [JSON.stringify(item), item])).values()];
}

function draftPayload(catalog, performance, eventVersion, revisionState) {
  const event = catalog.events.find((item) => item.id === performance.eventId);
  const sourceIds = new Set(performance.sourceIds);
  for (const evidence of performance.evidence ?? []) sourceIds.add(evidence.sourceId);
  const songIds = new Set(performance.entries.map((entry) => entry.songId).filter(Boolean));
  const artistIds = new Set(performance.entries.flatMap((entry) => entry.artistIds));
  const artistById = new Map(catalog.artists.map((artist) => [artist.id, artist]));
  const songs = catalog.songs.filter((song) => songIds.has(song.id));
  for (const song of songs)
    for (const evidence of song.releaseEvidence ?? []) sourceIds.add(evidence.sourceId);
  for (const song of songs) {
    const artist = catalog.artists.find((candidate) => candidate.name === song.originalArtist);
    if (artist) artistIds.add(artist.id);
  }
  const value = {
    event: { ...event, version: eventVersion },
    performance: {
      ...performance,
      status: 'draft',
      revisionId: revisionState.latestDraftId ?? revisionState.currentRevisionId,
      revisionNumber: revisionState.revisionNumber
    },
    songs,
    artists: [...artistIds].map((id) => artistById.get(id)).filter(Boolean),
    costumes: catalog.costumes ?? [],
    sources: catalog.sources.filter((source) => sourceIds.has(source.id)),
    expectedEventVersion: eventVersion
  };
  return value;
}

function semanticRecord(performance) {
  const { status, revisionId, baseRevisionId, revisionNumber, updatedAt, ...data } = performance;
  return {
    ...data,
    sourceIds: [...(data.sourceIds ?? [])].sort(),
    evidence: sortEvidence(data.evidence ?? []),
    entries: data.entries.map((entry) => ({
      ...entry,
      tags: [...(entry.tags ?? [])].sort(),
      memberIds: [...entry.memberIds].sort(),
      artistIds: [...entry.artistIds].sort(),
      evidence: sortEvidence(entry.evidence)
    })),
    participation: [...data.participation]
      .sort((left, right) => left.memberId.localeCompare(right.memberId))
      .map((item) => ({ ...item, evidence: sortEvidence(item.evidence) }))
  };
}

function semanticEvent(event) {
  const { version, ...data } = event;
  return {
    ...data,
    occasions: [...(data.occasions ?? [])].sort(),
    evidence: sortEvidence(data.evidence)
  };
}

function sortEvidence(items = []) {
  return [...items].sort((left, right) =>
    JSON.stringify(stable(left)).localeCompare(JSON.stringify(stable(right)))
  );
}

function semanticSong(song) {
  return {
    ...song,
    aliases: [...(song.aliases ?? [])].sort(),
    ...(song.releaseEvidence ? { releaseEvidence: sortEvidence(song.releaseEvidence) } : {})
  };
}

function semanticArtist(artist) {
  return { ...artist, memberIds: [...(artist.memberIds ?? [])].sort() };
}

function semanticTimestamp(value) {
  if (typeof value !== 'string' || !value) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : value;
}

function semanticSource(source) {
  return {
    ...source,
    title: source.title ?? '',
    authorMemberId: source.authorMemberId ?? null,
    postedAt: semanticTimestamp(source.postedAt),
    excerpt: source.excerpt ?? '',
    mediaUrls: [...(source.mediaUrls ?? [])]
  };
}

function reviewedPerformanceReasons(inputCatalog, currentCatalog, incoming, current) {
  if (!current) return ['performance does not exist in the current catalog'];
  const reasons = [];
  if (current.status !== 'published') reasons.push(`current status is ${current.status}`);
  const eventId = incoming.eventId;
  const incomingEvent = inputCatalog.events.find((event) => event.id === eventId);
  const currentEvent = currentCatalog.events.find((event) => event.id === eventId);
  if (
    !incomingEvent ||
    !currentEvent ||
    !equal(semanticEvent(incomingEvent), semanticEvent(currentEvent))
  ) {
    reasons.push('event snapshot differs');
  }
  if (!equal(semanticRecord(incoming), semanticRecord(current)))
    reasons.push('performance data differs');

  const sourceIds = new Set(incoming.sourceIds);
  const songIds = new Set(incoming.entries.map((entry) => entry.songId).filter(Boolean));
  const artistIds = new Set(incoming.entries.flatMap((entry) => entry.artistIds));
  const currentSources = new Map(currentCatalog.sources.map((source) => [source.id, source]));
  const currentSongs = new Map(currentCatalog.songs.map((song) => [song.id, song]));
  const currentArtists = new Map(currentCatalog.artists.map((artist) => [artist.id, artist]));
  for (const id of sourceIds) {
    const inputSource = inputCatalog.sources.find((source) => source.id === id);
    const currentSource = currentSources.get(id);
    if (
      !inputSource ||
      !currentSource ||
      !equal(semanticSource(inputSource), semanticSource(currentSource))
    ) {
      reasons.push(`source differs: ${inputSource?.title || id}`);
    }
  }
  for (const id of songIds) {
    const inputSong = inputCatalog.songs.find((song) => song.id === id);
    const currentSong = currentSongs.get(id);
    if (!inputSong || !currentSong || !equal(semanticSong(inputSong), semanticSong(currentSong))) {
      reasons.push(`song differs: ${inputSong?.title || id}`);
    }
  }
  for (const id of artistIds) {
    const inputArtist = inputCatalog.artists.find((artist) => artist.id === id);
    const currentArtist = currentArtists.get(id);
    if (
      !inputArtist ||
      !currentArtist ||
      !equal(semanticArtist(inputArtist), semanticArtist(currentArtist))
    ) {
      reasons.push(`artist differs: ${inputArtist?.name || id}`);
    }
  }
  return reasons;
}

function sameReviewedPerformance(inputCatalog, currentCatalog, incoming, current) {
  return reviewedPerformanceReasons(inputCatalog, currentCatalog, incoming, current).length === 0;
}

function mergePlannedRows(existingRows, incomingRows, ids) {
  const rows = new Map(existingRows.map((row) => [row.id, row]));
  for (const row of incomingRows) if (ids.has(row.id)) rows.set(row.id, row);
  return [...rows.values()];
}

function plannedPublishedCatalog(currentCatalog, inputCatalog, performance) {
  const event = inputCatalog.events.find((item) => item.id === performance.eventId);
  const sourceIds = new Set(performance.sourceIds);
  const songIds = new Set(performance.entries.map((entry) => entry.songId).filter(Boolean));
  const artistIds = new Set(performance.entries.flatMap((entry) => entry.artistIds));
  const events = new Map(currentCatalog.events.map((item) => [item.id, item]));
  events.set(event.id, event);
  const performances = new Map(currentCatalog.performances.map((item) => [item.id, item]));
  performances.set(performance.id, { ...performance, status: 'published' });
  return {
    ...currentCatalog,
    events: [...events.values()],
    performances: [...performances.values()],
    sources: mergePlannedRows(currentCatalog.sources, inputCatalog.sources, sourceIds),
    songs: mergePlannedRows(currentCatalog.songs, inputCatalog.songs, songIds),
    artists: mergePlannedRows(currentCatalog.artists, inputCatalog.artists, artistIds)
  };
}

async function writeSnapshot(file, value) {
  const target = path.resolve(root, file);
  const relative = path.relative(root, target);
  if (
    !relative ||
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative) ||
    relative.startsWith(`data${path.sep}performances${path.sep}private${path.sep}`)
  ) {
    throw new Error(
      '--export must target a project file outside the private performance data directory.'
    );
  }
  if (!target.endsWith('.json')) throw new Error('--export target must have a .json extension.');
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o644 });
  await rename(temporary, target);
}

function supabaseUrl(value, liveProjectRef) {
  let url;
  try {
    url = new URL(requiredString(value, '--url'));
  } catch {
    throw new Error('--url must be an explicit Supabase URL.');
  }
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== '/' && url.pathname !== '')
  ) {
    throw new Error('--url must not contain credentials, query, fragment, or a path.');
  }
  if (
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase())
  ) {
    if (liveProjectRef !== undefined)
      throw new Error('--live-project-ref cannot be used with a loopback URL.');
    return url.origin;
  }
  if (
    typeof liveProjectRef !== 'string' ||
    !/^[a-z0-9]{20}$/.test(liveProjectRef) ||
    url.protocol !== 'https:' ||
    url.hostname.toLowerCase() !== `${liveProjectRef}.supabase.co` ||
    url.port
  ) {
    throw new Error(
      'Non-loopback --apply requires --live-project-ref <20-char-ref> matching https://<ref>.supabase.co exactly.'
    );
  }
  return url.origin;
}

function envSecret(name, label) {
  if (!/^[A-Z_][A-Z0-9_]*$/.test(name))
    throw new Error(`${label} must be an environment variable name.`);
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${label} environment variable ${name}.`);
  return value;
}

async function assertUnchangedExisting(service, table, rows, idField, columns, keyField = 'id') {
  if (!rows.length) return new Set();
  const ids = rows.map((row) => row[idField]);
  const { data, error } = await service.from(table).select(columns.join(',')).in(keyField, ids);
  if (error) throw new Error(`Could not inspect existing ${table}: ${error.message}`);
  const existing = new Map((data ?? []).map((row) => [row[keyField], row]));
  for (const row of rows) {
    const prior = existing.get(row[idField]);
    if (!prior) continue;
    for (const column of columns) {
      if (column === keyField) continue;
      if (!columnEqual(column, prior[column], row[column]))
        throw new Error(
          `Existing ${table} row ${row[idField]} conflicts on ${column}; refusing to overwrite evidence.`
        );
    }
  }
  return new Set(existing.keys());
}

async function loadCurrent(service, admin) {
  const { data, error } = await admin.rpc('get_performance_admin_catalog');
  if (error) throw new Error(`Admin catalog preflight failed: ${error.message}`);
  if (!data || data.version !== 1)
    throw new Error('Admin catalog returned an unsupported snapshot.');
  return data;
}

function validateTweetSources(catalog, accountConfig, posts) {
  const accountByMember = new Map(
    accountConfig.accounts
      .filter(
        (account) =>
          account.enabled !== false && /^\d+$/.test(String(account.userId ?? '')) && account.source
      )
      .map((account) => [account.memberId, account])
  );
  const prepared = [];
  for (const source of usedCatalog(catalog).sources.filter((item) => item.kind === 'tweet')) {
    const account = accountByMember.get(source.authorMemberId);
    if (!account)
      throw new Error(
        `Tweet source ${source.id} has no enabled verified account in accounts.json.`
      );
    const postId = source.url.match(/\/status\/(\d+)(?:[/?#]|$)/)?.[1];
    if (!postId) throw new Error(`Tweet source ${source.id} does not contain an exact post ID.`);
    const post = posts[postId];
    if (
      !post ||
      post.id !== postId ||
      post.memberId !== account.memberId ||
      String(post.authorId) !== String(account.userId)
    ) {
      throw new Error(
        `Tweet source ${source.id} is not backed by the cached verified author record.`
      );
    }
    if (
      new URL(source.url).pathname.match(/\/status\/(\d+)/)?.[1] !== postId ||
      new URL(post.url).pathname.match(/\/status\/(\d+)/)?.[1] !== postId
    ) {
      throw new Error(`Tweet source ${source.id} permalink does not match cached post ${postId}.`);
    }
    if (!equal(source.mediaUrls, post.mediaUrls ?? []))
      throw new Error(`Tweet source ${source.id} media list differs from the cached post.`);
    if (
      source.postedAt &&
      new Date(source.postedAt).toISOString() !== new Date(post.postedAt).toISOString()
    ) {
      throw new Error(`Tweet source ${source.id} timestamp differs from the cached post.`);
    }
    prepared.push({ source, post, account, postId });
  }
  return prepared;
}

async function importCatalog(
  catalog,
  accountConfig,
  sourcePosts,
  url,
  serviceKey,
  adminToken,
  planOnly = false,
  replaceReviewedCostumes = false
) {
  const service = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${adminToken}` } }
  });
  const { data: members, error: memberError } = await service.from('members').select('id');
  if (memberError) throw new Error(`Member preflight failed: ${memberError.message}`);
  const memberById = new Map((members ?? []).map((member) => [member.id, member]));
  const referencedMemberIds = new Set([
    ...catalog.performances.flatMap((performance) => [
      ...performance.participation.map((item) => item.memberId),
      ...(performance.costumes ?? []).flatMap((assignment) => assignment.memberIds),
      ...performance.entries.flatMap((entry) =>
        (entry.costumes ?? []).flatMap((assignment) => assignment.memberIds)
      ),
      ...performance.entries.flatMap((entry) => entry.memberIds)
    ]),
    ...catalog.artists.flatMap((artist) => artist.memberIds)
  ]);
  for (const memberId of referencedMemberIds)
    if (!memberById.has(memberId)) throw new Error(`Unknown existing member ID: ${memberId}`);

  let current = await loadCurrent(service, admin);
  if (replaceReviewedCostumes) {
    for (const performance of catalog.performances) {
      const existing = current.performances.find((item) => item.id === performance.id);
      if (!existing || existing.revisionId !== replaceReviewedCostumes.get(performance.id))
        throw new Error('Reviewed costume correction requires the current published revision.');
      if (performance.costumeReview?.reviewed !== true || !performance.costumeReview.basis?.trim())
        throw new Error('Reviewed costume correction requires explicit provenance.');
    }
  } else preserveExistingCostumes(catalog, current);

  const usedAccounts = new Map(sourcePosts.map(({ account }) => [account.memberId, account]));

  const accountRows = [...usedAccounts.values()].map((account) => ({
    id: uuidFor('member-account', account.userId),
    member_id: account.memberId,
    platform: 'x',
    platform_user_id: String(account.userId),
    verified_handles: [...new Set([account.handle, `@${account.handle}`])],
    verification_source: account.source,
    verified_by: null,
    verified_at: account.resolvedAt ?? `${accountConfig.verifiedAt}T00:00:00.000Z`,
    active_from: account.activeFrom ?? null,
    active_to: account.activeTo ?? null
  }));
  const accountIdByMember = new Map(accountRows.map((row) => [row.member_id, row.id]));
  const sourceRows = usedCatalog(catalog).sources.map((source) => ({
    id: source.id,
    kind: source.kind,
    url: source.url,
    title: source.title ?? '',
    author_member_id: source.authorMemberId ?? null,
    posted_at: source.postedAt ?? null,
    excerpt: source.excerpt ?? null,
    media_urls: source.mediaUrls ?? []
  }));
  const sourcePostRows = sourcePosts.map(({ source, post, account, postId }) => ({
    post_id: postId,
    source_id: source.id,
    member_account_id: accountIdByMember.get(account.memberId),
    author_user_id: String(post.authorId),
    raw_text: post.text,
    raw_payload: post,
    author_handle: account.handle,
    reply_to_post_id: post.inReplyToId ?? null,
    quote_post_id: post.quotedPostId ?? null,
    posted_at: post.postedAt,
    fetched_at: post.fetchedAt,
    content_hash: createHash('sha256')
      .update(
        JSON.stringify(
          stable({
            id: post.id,
            authorId: post.authorId,
            text: post.text,
            postedAt: post.postedAt,
            url: post.url,
            mediaUrls: post.mediaUrls,
            quotedPostId: post.quotedPostId,
            inReplyToId: post.inReplyToId
          })
        )
      )
      .digest('hex')
  }));

  for (const row of sourceRows) safeHttpsUrl(row.url, 'source URL');
  const existingSources = await assertUnchangedExisting(
    service,
    'performance_sources',
    sourceRows,
    'id',
    ['id', 'kind', 'url', 'title', 'author_member_id', 'posted_at', 'excerpt', 'media_urls']
  );
  const existingPosts = await assertUnchangedExisting(
    service,
    'performance_source_posts',
    sourcePostRows,
    'post_id',
    [
      'post_id',
      'source_id',
      'member_account_id',
      'author_user_id',
      'raw_text',
      'posted_at',
      'content_hash'
    ],
    'post_id'
  );

  const newSources = sourceRows.filter((row) => !existingSources.has(row.id));
  const newPosts = sourcePostRows.filter((row) => !existingPosts.has(row.post_id));
  if (!planOnly) {
    if (accountRows.length) {
      const { error } = await service
        .from('performance_member_accounts')
        .upsert(accountRows, { onConflict: 'id' });
      if (error) throw new Error(`Verified account seeding failed: ${error.message}`);
    }
    if (newSources.length) {
      const { error } = await service.from('performance_sources').insert(newSources);
      if (error) throw new Error(`Source seeding failed: ${error.message}`);
    }
    if (newPosts.length) {
      const { error } = await service.from('performance_source_posts').insert(newPosts);
      if (error) throw new Error(`Verified tweet archival failed: ${error.message}`);
    }
  }

  const mediaRows = [];
  for (const { source, post, postId } of sourcePosts) {
    for (let index = 0; index < (source.mediaUrls ?? []).length; index++) {
      const mediaPath = path.join(privateDir, 'media', `${postId}-${index}.jpg`);
      const bytes = await readFile(mediaPath).catch((error) =>
        error.code === 'ENOENT' ? null : Promise.reject(error)
      );
      if (!bytes) continue;
      mediaRows.push({
        post_id: postId,
        media_index: index,
        media_url: source.mediaUrls[index],
        content_hash: createHash('sha256').update(bytes).digest('hex'),
        storage_path: null,
        media_type: 'image/jpeg'
      });
    }
  }
  if (!planOnly && mediaRows.length) {
    const { error } = await service
      .from('performance_source_media')
      .upsert(mediaRows, { onConflict: 'post_id,media_index', ignoreDuplicates: true });
    if (error) throw new Error(`Cached media ledger import failed: ${error.message}`);
  }

  const sorted = [...catalog.performances].sort((left, right) => {
    const leftEvent = catalog.events.find((event) => event.id === left.eventId);
    const rightEvent = catalog.events.find((event) => event.id === right.eventId);
    return `${leftEvent.date}:${left.eventId}:${left.id}`.localeCompare(
      `${rightEvent.date}:${right.eventId}:${right.id}`
    );
  });
  const currentPerformanceById = new Map(
    current.performances.map((performance) => [performance.id, performance])
  );
  const published = [];
  for (const performance of sorted) {
    const existing = currentPerformanceById.get(performance.id);
    const event = catalog.events.find((item) => item.id === performance.eventId);
    const reasons = reviewedPerformanceReasons(catalog, current, performance, existing);
    if (existing?.status === 'published' && reasons.length === 0) {
      published.push({ performanceId: performance.id, action: 'unchanged', reasons: [] });
      continue;
    }

    const { data: performanceRow, error: performanceError } = await service
      .from('performances')
      .select('current_revision_id,current_revision_number')
      .eq('id', performance.id)
      .maybeSingle();
    if (performanceError)
      throw new Error(`Performance revision preflight failed: ${performanceError.message}`);
    const { data: draftRows, error: draftError } = await service
      .from('performance_revisions')
      .select('id,revision_number,status')
      .eq('performance_id', performance.id)
      .eq('status', 'draft')
      .order('revision_number', { ascending: false })
      .limit(1);
    if (draftError) throw new Error(`Draft preflight failed: ${draftError.message}`);
    const { data: eventRow, error: eventError } = await service
      .from('performance_events')
      .select('current_version')
      .eq('id', event.id)
      .maybeSingle();
    if (eventError) throw new Error(`Event revision preflight failed: ${eventError.message}`);
    const revisionState = {
      currentRevisionId: performanceRow?.current_revision_id ?? null,
      latestDraftId: draftRows?.[0]?.id ?? null,
      revisionNumber: performanceRow?.current_revision_number ?? 0
    };
    const eventVersion = eventRow?.current_version ?? 0;
    if (planOnly) {
      published.push({
        performanceId: performance.id,
        action: existing ? 'update' : 'create',
        reasons
      });
      current = plannedPublishedCatalog(current, catalog, performance);
      currentPerformanceById.set(performance.id, { ...performance, status: 'published' });
      continue;
    }
    const payload = draftPayload(catalog, performance, eventVersion, revisionState);
    const { data: draft, error: saveError } = await admin.rpc('save_performance_draft', {
      p_payload: payload,
      p_expected_revision: revisionState.currentRevisionId
    });
    if (saveError) throw new Error(`Draft save failed for ${performance.id}: ${saveError.message}`);
    if (!draft?.revisionId)
      throw new Error(`Draft save for ${performance.id} returned no revision ID.`);
    const { data: publishedRecord, error: publishError } = await admin.rpc(
      'publish_performance_revision',
      {
        p_revision_id: draft.revisionId
      }
    );
    if (publishError)
      throw new Error(
        `Reviewed publication failed for ${performance.id}; saved draft remains private: ${publishError.message}`
      );
    published.push({
      performanceId: performance.id,
      action: 'published',
      revisionId: publishedRecord?.revisionId ?? draft.revisionId
    });
    current = await loadCurrent(service, admin);
    currentPerformanceById.clear();
    for (const item of current.performances) currentPerformanceById.set(item.id, item);
  }
  const result = {
    importedSources: newSources.length,
    importedTweets: newPosts.length,
    importedMedia: mediaRows.length,
    performances: published
  };
  if (!planOnly) return result;
  const counts = published.reduce(
    (currentCounts, item) => {
      currentCounts[item.action] += 1;
      return currentCounts;
    },
    { create: 0, update: 0, unchanged: 0 }
  );
  return { ...result, counts };
}

async function main() {
  if (options.apply !== undefined && options.apply !== true)
    throw new Error('--apply does not take a value.');
  if (options.plan !== undefined && options.plan !== true)
    throw new Error('--plan does not take a value.');
  if (!options.input || typeof options.input !== 'string')
    throw new Error('Supply --input <reviewed-catalog.json>.');
  if (options.apply && options.plan) throw new Error('--apply and --plan are separate operations.');
  if (options.apply && options.export)
    throw new Error('--apply and --export are separate operations.');
  if (options.plan && options.export)
    throw new Error('--plan and --export are separate operations.');
  const inputPath = path.resolve(root, options.input);
  const input = await readJson(inputPath, null);
  if (!input) throw new Error(`Could not read catalog JSON at ${inputPath}.`);
  const accounts = await readJson(
    options.accounts ? path.resolve(root, options.accounts) : accountFileDefault,
    null
  );
  if (!accounts || accounts.version !== 1 || !Array.isArray(accounts.accounts))
    throw new Error('Verified account configuration is missing or invalid.');
  readPostsCache = {
    ...(await readJson(path.join(privateDir, 'context-posts.json'), {})),
    ...(await readJson(options.posts ? path.resolve(root, options.posts) : postsFileDefault, {}))
  };
  const manualReferences = await readJson(
    path.join(root, 'data/performances/manual-cover-references.json'),
    { references: [] }
  );
  const recapReviews = await readJson(
    path.join(root, 'data/performances/event-recap-reviews.json'),
    { reviews: [] }
  );
  for (const performance of input.performances ?? []) {
    if (!performance.manualSetlist) continue;
    const manual = performance.manualSetlist;
    const reference = manualReferences.references.find(
      (item) =>
        item.assetSha256 === manual.assetSha256 &&
        item.assetPath === manual.assetPath &&
        item.referenceUrl === manual.referenceUrl
    );
    const review = recapReviews.reviews.find(
      (item) => item.manualReferenceId === reference?.id && item.reviewed === true
    );
    const event = input.events.find((item) => item.id === performance.eventId);
    if (
      manual.reviewed !== true ||
      !manual.reviewBasis?.trim() ||
      !reference ||
      reference.reviewStatus !== 'identified' ||
      reference.performanceBinding?.status !== 'reviewed' ||
      reference.performanceBinding.performanceId !== performance.id ||
      reference.tweetIngestionEligible !== false ||
      !review ||
      event?.eventernoteUrl !== `https://www.eventernote.com/events/${review.eventernoteId}` ||
      !manual.assetPath.startsWith('data/performances/manual-evidence/') ||
      manual.assetPath.includes('..') ||
      createHash('sha256')
        .update(await readFile(path.join(root, manual.assetPath)))
        .digest('hex') !== manual.assetSha256
    )
      throw new Error('Manual setlist lacks reviewed canonical provenance or its image changed.');
    safeHttpsUrl(manual.referenceUrl, 'manualSetlist.referenceUrl');
    if (
      performance.entries.length !== reference.entries.length ||
      performance.entries.some((entry, index) => {
        const original = reference.entries[index];
        return (
          entry.position !== original.position ||
          entry.rawTitle !== original.title ||
          JSON.stringify([...entry.memberIds].sort()) !==
            JSON.stringify([...original.memberIds].sort()) ||
          entry.coverStatus !== original.coverStatus ||
          (input.songs.find((song) => song.id === entry.songId)?.originalArtist ?? undefined) !==
            (original.coverStatus === 'cover' ? original.originalArtist : undefined) ||
          entry.lengthVariant !==
            (original.lengthVariant === 'unspecified' ? 'full' : original.lengthVariant)
        );
      })
    )
      throw new Error('Manual setlist entries differ from the reviewed image transcription.');
    const recap = readPostsCache[review.postId];
    if (
      !recap?.text.includes(review.eventQuote) ||
      !performance.sourceIds.some((id) =>
        input.sources.some(
          (source) => source.id === id && source.kind === 'tweet' && source.url === recap.url
        )
      )
    )
      throw new Error('Manual setlist lacks verified member event context.');
  }
  const catalog = normalizedCatalog(input);
  const outputCatalog = usedCatalog(catalog);
  const sourcePosts = validateTweetSources(catalog, accounts, readPostsCache);
  if (options['live-project-ref'] !== undefined && !options.apply && !options.plan)
    throw new Error('--live-project-ref requires --apply or --plan.');

  if (options.export) {
    await writeSnapshot(options.export, outputCatalog);
    process.stdout.write(
      `${JSON.stringify({ mode: 'static-snapshot', performances: outputCatalog.performances.length, output: path.resolve(root, options.export) })}\n`
    );
    return;
  }

  if (!options.apply && !options.plan) {
    process.stdout.write(
      `${JSON.stringify({ mode: 'validate-dry-run', performances: catalog.performances.length, events: catalog.events.length, sources: outputCatalog.sources.length, songs: outputCatalog.songs.length, artists: outputCatalog.artists.length, accounts: new Set(outputCatalog.sources.filter((source) => source.kind === 'tweet').map((source) => source.authorMemberId)).size, writes: false, network: false })}\n`
    );
    return;
  }

  const url = supabaseUrl(options.url, options['live-project-ref']);
  const serviceKeyEnv = String(options['service-key-env'] ?? 'SUPABASE_SERVICE_ROLE_KEY');
  if (!options['admin-token-env'] || typeof options['admin-token-env'] !== 'string')
    throw new Error('--apply and --plan require --admin-token-env <ENV_NAME>.');
  const serviceKey = envSecret(serviceKeyEnv, 'service key');
  const adminToken = envSecret(options['admin-token-env'], 'admin access token');
  const result = await importCatalog(
    catalog,
    accounts,
    sourcePosts,
    url,
    serviceKey,
    adminToken,
    Boolean(options.plan),
    options['replace-reviewed-costumes']
      ? new Map(input.performances.map((performance) => [performance.id, performance.revisionId]))
      : false
  );
  const mode = options.plan
    ? url.startsWith('https://')
      ? 'live-plan'
      : 'local-plan'
    : url.startsWith('https://')
      ? 'live-apply'
      : 'local-apply';
  process.stdout.write(`${JSON.stringify({ mode, url, ...result })}\n`);
}

export { normalizedCatalog, draftPayload, preserveExistingCostumes };

if (isCli)
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
