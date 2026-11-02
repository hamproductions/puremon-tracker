import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { args, hash, privateDir, readJson, withLock, writeJson } from './state.mjs';

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
const options = isCli ? args() : {};
const discoveryDir = path.join(privateDir, 'discovery');
const pagesDir = path.join(discoveryDir, 'pages');
const actorUrl =
  'https://www.eventernote.com/actors/%E3%83%94%E3%83%A5%E3%82%A2%E3%83%AA%E3%83%BC%E3%83%A2%E3%83%B3%E3%82%B9%E3%82%BF%E3%83%BC/27945/events?actor_id=27945&limit=20&page=';
const since = options.since ?? '2025-10-17';
const maxPages = Number(options['max-pages'] ?? 1);
const checkpointFile = path.join(discoveryDir, 'checkpoint.json');
const eventsFile = path.join(discoveryDir, 'events.json');
const detailsFile = path.join(discoveryDir, 'details.json');
const matchesFile = path.join(discoveryDir, 'matches.json');

function decodeHtml(value) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)));
}

function text(value) {
  return decodeHtml(
    value
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

function eventFromBlock(block, page) {
  const date = text(block.match(/<p class="day\d+">([\s\S]*?)<\/p>/)?.[1] ?? '').match(
    /\d{4}-\d{2}-\d{2}/
  )?.[0];
  const detailPath = block.match(/<h4>\s*<a href="([^"]*\/events\/\d+)"[^>]*>([\s\S]*?)<\/a>/i);
  if (!date || !detailPath) return null;
  const id = detailPath[1].match(/\/events\/(\d+)$/)?.[1];
  if (!id) return null;
  const places = [...block.matchAll(/<div class="place">([\s\S]*?)<\/div>/gi)].map((match) =>
    text(match[1])
  );
  const schedule = places.find((value) => /開演|終演/.test(value)) ?? '';
  const startTime = schedule.match(/開演\s*(\d{1,2}:\d{2})/)?.[1] ?? null;
  const endTime = schedule.match(/終演\s*(\d{1,2}:\d{2})/)?.[1] ?? null;
  const doorsTime = schedule.match(/開場\s*(\d{1,2}:\d{2})/)?.[1] ?? null;
  return {
    id,
    title: text(detailPath[2]),
    date,
    venue: places.find((value) => value.startsWith('会場:'))?.replace(/^会場:\s*/, '') ?? null,
    doorsTime,
    startTime,
    endTime,
    detailUrl: `https://www.eventernote.com/events/${id}`,
    listingPage: page,
    listingSourceUrl: `${actorUrl}${page}`,
    detailFetched: false
  };
}

function parseEvents(html, page) {
  const list =
    html.match(
      /<div class="gb_event_list clearfix">([\s\S]*?)<\/div>\s*<div class="pagination/s
    )?.[1] ?? html;
  return [...list.matchAll(/<li class="clearfix[^>]*>([\s\S]*?)(?=<li class="clearfix|<\/ul>)/g)]
    .map((match) => eventFromBlock(match[1], page))
    .filter(Boolean);
}

function sourceTotal(html) {
  return (
    Number(
      text(html.match(/([\d,]+)件のイベントが見つかりました/)?.[1]?.replaceAll(',', '') ?? '0')
    ) || null
  );
}

function parseDetail(html, event) {
  const title = text(
    html.match(/<div class="gb_events_detail_title[^>]*>[\s\S]*?<h2>([\s\S]*?)<\/h2>/i)?.[1] ?? ''
  );
  const date =
    text(html.match(/<td[^>]*>開催日時<\/td>\s*<td>([\s\S]*?)<\/td>/i)?.[1] ?? '').match(
      /\d{4}-\d{2}-\d{2}/
    )?.[0] ?? null;
  const schedule = text(html.match(/<td[^>]*>時間<\/td>\s*<td>([\s\S]*?)<\/td>/i)?.[1] ?? '');
  const venueRow = html.match(/<td[^>]*>開催場所<\/td>\s*<td>([\s\S]*?)<\/td>/i)?.[1] ?? '';
  const venue = text(venueRow.match(/<a[^>]*>([\s\S]*?)<\/a>/i)?.[1] ?? venueRow) || null;
  const performerRow =
    html.match(/<td[^>]*>出演者<\/td>\s*<td>([\s\S]*?)<\/td>\s*<\/tr>/i)?.[1] ?? '';
  const performers = [...performerRow.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)]
    .map((match) => text(match[1]))
    .filter(Boolean);
  const relatedRow = html.match(/<td[^>]*>関連リンク<\/td>\s*<td>([\s\S]*?)<\/td>/i)?.[1] ?? '';
  const relatedLinks = [...relatedRow.matchAll(/<a[^>]*href="([^"]+)"[^>]*>/gi)]
    .map((match) => match[1])
    .filter((url) => /^https?:\/\//i.test(url));
  const description = text(
    html.match(
      /<tr>\s*<td>\s*<img[^>]*\/images\/events\/[^>]*>\s*<\/td>\s*<td>([\s\S]*?)<\/td>\s*<\/tr>/i
    )?.[1] ?? ''
  );
  return {
    eventId: event.id,
    title: title || event.title,
    date,
    venue,
    doorsTime: schedule.match(/開場\s*(\d{1,2}:\d{2})/)?.[1] ?? null,
    startTime: schedule.match(/開演\s*(\d{1,2}:\d{2})/)?.[1] ?? null,
    endTime: schedule.match(/終演\s*(\d{1,2}:\d{2})/)?.[1] ?? null,
    performers,
    description,
    parserVersion: 2,
    relatedLinks,
    detailUrl: event.detailUrl,
    fetchedAt: new Date().toISOString()
  };
}

function jstCandidateDates(post) {
  const jst = new Date(new Date(post.postedAt).getTime() + 9 * 60 * 60 * 1000);
  const localDate = jst.toISOString().slice(0, 10);
  const dates = [{ date: localDate, basis: 'post_jst_date' }];
  if (jst.getUTCHours() < 6) {
    dates.unshift({
      date: new Date(jst.getTime() - 86400000).toISOString().slice(0, 10),
      basis: 'previous_date_for_post_after_midnight_jst'
    });
  }
  return { jstPostedAt: jst.toISOString(), dates };
}

function pagePath(page) {
  return path.join(pagesDir, `page-${String(page).padStart(3, '0')}.html`);
}

async function loadPage(page, refresh = false) {
  const file = pagePath(page);
  if (!refresh) {
    try {
      const html = await readFile(file, 'utf8');
      return { html, cached: true };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const url = `${actorUrl}${page}`;
  const response = await fetch(url, {
    headers: {
      'user-agent': 'PuremonPerformanceArchive/1.0 (bounded public event metadata discovery)'
    },
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok)
    throw new Error(`Eventernote listing page ${page} returned HTTP ${response.status}`);
  const html = await response.text();
  if (!html.includes('gb_event_list') || !html.includes('ピュアリーモンスターのイベント'))
    throw new Error(`Eventernote listing page ${page} failed source validation`);
  await mkdir(pagesDir, { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, html, { mode: 0o600 });
  await rename(temporary, file);
  return { html, cached: false };
}

function mergeListingEvent(existing, event) {
  const parsedFields = [
    'id',
    'title',
    'date',
    'venue',
    'doorsTime',
    'startTime',
    'endTime',
    'detailUrl',
    'listingPage',
    'listingSourceUrl'
  ];
  const sourceFields = new Set([
    ...parsedFields,
    'detailFetched',
    'detailFetchedAt',
    'listingSources'
  ]);
  const preserved = Object.fromEntries(
    Object.entries(existing ?? {}).filter(([key]) => !sourceFields.has(key))
  );
  const changed =
    existing &&
    ['title', 'date', 'venue', 'doorsTime', 'startTime', 'endTime', 'detailUrl'].some(
      (key) => existing[key] !== event[key]
    );
  return {
    ...preserved,
    ...event,
    detailFetched: changed ? false : (existing?.detailFetched ?? false),
    ...(changed
      ? {}
      : existing?.detailFetchedAt
        ? { detailFetchedAt: existing.detailFetchedAt }
        : {}),
    listingSources: [
      ...new Set([
        ...(existing?.listingSources ??
          (existing?.listingSourceUrl ? [existing.listingSourceUrl] : [])),
        event.listingSourceUrl
      ])
    ]
  };
}

async function discover() {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(since) ||
    !Number.isInteger(maxPages) ||
    maxPages < 1 ||
    maxPages > 10
  ) {
    throw new Error('--since must be YYYY-MM-DD and --max-pages must be 1 through 10.');
  }
  const runKey = hash(JSON.stringify({ actor: 27945, since }));
  const checkpoints = await readJson(checkpointFile, {});
  const refreshing = Boolean(options.refresh);
  const state = refreshing
    ? {
        source: `${actorUrl}{page}`,
        since,
        nextPage: 1,
        pages: [],
        seenEventIds: [],
        complete: false,
        stopReason: null,
        refreshStartedAt: new Date().toISOString()
      }
    : (checkpoints[runKey] ?? {
        source: `${actorUrl}{page}`,
        since,
        nextPage: 1,
        pages: [],
        complete: false,
        stopReason: null
      });
  const events = await readJson(eventsFile, {});
  let processedThisRun = 0;
  while (!state.complete && processedThisRun < maxPages) {
    const page = state.nextPage;
    const { html, cached } = await loadPage(page, refreshing);
    processedThisRun++;
    const pageEvents = parseEvents(html, page);
    state.seenEventIds ??= [];
    for (const event of pageEvents)
      if (!state.seenEventIds.includes(event.id)) state.seenEventIds.push(event.id);
    if (!state.totalEvents || (refreshing && page === 1)) state.totalEvents = sourceTotal(html);
    const dates = pageEvents.map((event) => event.date).sort();
    const olderThanCutoff = dates.length > 0 && dates[0] < since;
    for (const event of pageEvents) {
      if (event.date < since) continue;
      events[event.id] = mergeListingEvent(events[event.id], event);
    }
    state.pages.push({
      page,
      returned: pageEvents.length,
      oldestDate: dates[0] ?? null,
      newestDate: dates.at(-1) ?? null,
      contentHash: hash(html),
      cached
    });
    state.nextPage++;
    if (olderThanCutoff) {
      state.complete = true;
      state.stopReason = 'cutoff_crossed';
    } else if (!pageEvents.length || !html.includes(`page=${page + 1}`)) {
      state.complete = true;
      state.stopReason = !pageEvents.length ? 'empty_page' : 'listing_end';
    }
    state.updatedAt = new Date().toISOString();
    checkpoints[runKey] = state;
    await writeJson(eventsFile, events);
    await writeJson(checkpointFile, checkpoints);
    process.stdout.write(
      `${JSON.stringify({ page, records: pageEvents.length, accepted: Object.keys(events).length, oldestDate: dates[0] ?? null, cutoffReached: olderThanCutoff, complete: state.complete, cached })}\n`
    );
  }
  return {
    coverageId: runKey,
    source: 'Eventernote Purely Monster actor listing',
    sourceUrl: `${actorUrl}{page}`,
    since,
    pagesRead: state.pages.length,
    earliestDate:
      Object.values(events)
        .filter((event) => event.date >= since)
        .map((event) => event.date)
        .sort()[0] ?? null,
    latestDate:
      Object.values(events)
        .filter((event) => event.date >= since)
        .map((event) => event.date)
        .sort()
        .at(-1) ?? null,
    oldestDateObserved:
      state.pages
        .map((page) => page.oldestDate)
        .filter(Boolean)
        .sort()[0] ?? null,
    events: Object.values(events).filter((event) => event.date >= since).length,
    complete: state.complete,
    stopReason: state.stopReason,
    nextPage: state.nextPage,
    pageCap: maxPages,
    refreshed: refreshing,
    eventsSeenInThisRun: state.seenEventIds?.length ?? 0
  };
}

async function discoverDetails() {
  if (options.refresh)
    throw new Error('--refresh refreshes actor listings; omit --details-from-posts.');
  const maxDetails = Number(options['max-details'] ?? 120);
  if (!Number.isInteger(maxDetails) || maxDetails < 1 || maxDetails > 200)
    throw new Error('--max-details must be 1 through 200.');
  const events = await readJson(eventsFile, {});
  const posts = await readJson(path.join(privateDir, 'posts.json'), {});
  const details = await readJson(detailsFile, {});
  const candidateDates = new Set(
    Object.values(posts).flatMap((post) => jstCandidateDates(post).dates.map((entry) => entry.date))
  );
  const candidates = Object.values(events)
    .filter((event) => candidateDates.has(event.date))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  let processed = 0;
  for (const event of candidates) {
    if (processed >= maxDetails) break;
    const currentDetail = details[event.id];
    const detailStale =
      currentDetail &&
      (currentDetail.title !== event.title ||
        currentDetail.date !== event.date ||
        event.detailFetched === false ||
        currentDetail.fetchError ||
        currentDetail.refreshError);
    if (currentDetail && !detailStale && !options['reparse-cached']) continue;
    processed++;
    const file = path.join(pagesDir, 'details', `${event.id}.html`);
    try {
      let html;
      if (detailStale && !options['reparse-cached']) {
        const response = await fetch(event.detailUrl, {
          headers: {
            'user-agent': 'PuremonPerformanceArchive/1.0 (bounded public event metadata discovery)'
          },
          signal: AbortSignal.timeout(20000)
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        html = await response.text();
        const pageTitle = text(
          html.match(
            /<div class="gb_events_detail_title[^>]*>[\s\S]*?<h2>([\s\S]*?)<\/h2>/i
          )?.[1] ?? ''
        );
        if (
          !html.includes('gb_events_detail_title') ||
          pageTitle !== event.title ||
          !text(html.match(/<td[^>]*>開催日時<\/td>\s*<td>([\s\S]*?)<\/td>/i)?.[1] ?? '').includes(
            event.date
          )
        )
          throw new Error('Eventernote detail source validation failed');
        await mkdir(path.dirname(file), { recursive: true });
        const temporary = `${file}.${process.pid}.tmp`;
        await writeFile(temporary, html, { mode: 0o600 });
        await rename(temporary, file);
      } else {
        try {
          html = await readFile(file, 'utf8');
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          if (options['reparse-cached'])
            throw new Error(
              `Cached detail is missing for ${event.id}; offline reparse cannot fetch it.`
            );
          const response = await fetch(event.detailUrl, {
            headers: {
              'user-agent':
                'PuremonPerformanceArchive/1.0 (bounded public event metadata discovery)'
            },
            signal: AbortSignal.timeout(20000)
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          html = await response.text();
          const pageTitle = text(
            html.match(
              /<div class="gb_events_detail_title[^>]*>[\s\S]*?<h2>([\s\S]*?)<\/h2>/i
            )?.[1] ?? ''
          );
          if (
            !html.includes('gb_events_detail_title') ||
            pageTitle !== event.title ||
            !text(
              html.match(/<td[^>]*>開催日時<\/td>\s*<td>([\s\S]*?)<\/td>/i)?.[1] ?? ''
            ).includes(event.date)
          )
            throw new Error('Eventernote detail source validation failed');
          await mkdir(path.dirname(file), { recursive: true });
          const temporary = `${file}.${process.pid}.tmp`;
          await writeFile(temporary, html, { mode: 0o600 });
          await rename(temporary, file);
        }
      }
      const parsed = parseDetail(html, event);
      if (parsed.title !== event.title || parsed.date !== event.date)
        throw new Error(`Cached event identity differs for ${event.id}.`);
      details[event.id] = options['reparse-cached']
        ? {
            ...parsed,
            fetchedAt: currentDetail?.fetchedAt ?? null,
            reparsedAt: new Date().toISOString()
          }
        : parsed;
    } catch (error) {
      const attemptedAt = new Date().toISOString();
      details[event.id] = currentDetail
        ? { ...currentDetail, refreshError: error.message, refreshAttemptedAt: attemptedAt }
        : {
            eventId: event.id,
            detailUrl: event.detailUrl,
            fetchError: error.message,
            fetchedAt: attemptedAt
          };
    }
    await writeJson(detailsFile, details);
    process.stdout.write(
      `${JSON.stringify({ eventId: event.id, date: event.date, cached: !details[event.id].fetchError, progress: processed, totalCandidates: candidates.length })}\n`
    );
  }
  for (const event of candidates) {
    if (!details[event.id]) continue;
    events[event.id] = {
      ...event,
      detailFetched: !details[event.id].fetchError && !details[event.id].refreshError,
      detailFetchedAt: details[event.id].fetchedAt
    };
  }
  await writeJson(eventsFile, events);
  const matches = Object.values(posts)
    .sort((a, b) => a.postedAt.localeCompare(b.postedAt))
    .map((post) => {
      const { jstPostedAt, dates } = jstCandidateDates(post);
      const jstTime = jstPostedAt.slice(11, 16);
      const localDate = jstPostedAt.slice(0, 10);
      const sectionNumbers = [...post.text.matchAll(/(?:■|《|【)?([12])部(?:》|】)?/g)].map(
        (match) => match[1]
      );
      const hasSetlistText =
        post.text
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(
            (line) =>
              line &&
              !line.startsWith('#') &&
              !/^https?:\/\//.test(line) &&
              !/^(?:MC|shortMC|SMC|enc|encore|SE(?:\(.+\))?|■?[12]部|《[12]部》)$/.test(line)
          ).length > 1;
      const allCandidates = Object.values(events)
        .filter((event) => dates.some((entry) => entry.date === event.date))
        .map((event) => {
          const detail = details[event.id] ?? null;
          const dateBasis = dates.find((entry) => entry.date === event.date)?.basis;
          const part = event.title.match(/(?:【|＜|<)?([12])部(?:】|＞|>)?/u)?.[1] ?? null;
          const futureAtPost =
            event.date === localDate && detail?.startTime && detail.startTime > jstTime;
          const nonPerformanceCue = /チェキ会/.test(event.title) && hasSetlistText;
          const hasGroupActor = detail?.performers?.includes('ピュアリーモンスター') ?? false;
          return {
            ...event,
            detail,
            dateBasis,
            part,
            futureAtPost: Boolean(futureAtPost),
            nonPerformanceCue,
            hasGroupActor
          };
        });
      let candidates = allCandidates.filter(
        (candidate) => !candidate.futureAtPost && !candidate.nonPerformanceCue
      );
      const candidateParts = candidates.map((candidate) => candidate.part).filter(Boolean);
      let sectionFilterApplied = false;
      if (
        sectionNumbers.length &&
        candidateParts.length === candidates.length &&
        candidateParts.length
      ) {
        const selectedParts = new Set(sectionNumbers);
        const sectionCandidates = candidates.filter((candidate) =>
          selectedParts.has(candidate.part)
        );
        if (sectionCandidates.length) {
          sectionFilterApplied = sectionCandidates.length < candidates.length;
          candidates = sectionCandidates;
        }
      }
      const multipleSectionsMatch =
        candidates.length > 1 &&
        sectionNumbers.length === candidates.length &&
        new Set(candidates.map((candidate) => candidate.part)).size === sectionNumbers.length &&
        candidates.every((candidate) => candidate.part && sectionNumbers.includes(candidate.part));
      const matchStatus = !candidates.length
        ? 'unmatched'
        : candidates.length === 1
          ? 'unique_date_source_candidate'
          : multipleSectionsMatch
            ? 'multiple_sessions_supported_by_section_labels'
            : 'ambiguous_candidates';
      return {
        postId: post.id,
        postUrl: post.url,
        handle: post.handle,
        postedAt: post.postedAt,
        postedAtJst: jstPostedAt,
        text: post.text,
        mediaUrls: post.mediaUrls,
        hasSetlistText,
        sectionNumbers,
        sectionFilterApplied,
        candidateDates: dates,
        matchStatus,
        exactPerformanceConfirmed: false,
        candidates,
        excludedCandidates: allCandidates.filter(
          (candidate) => candidate.futureAtPost || candidate.nonPerformanceCue
        )
      };
    });
  await writeJson(matchesFile, {
    source: 'cached authorized-author X posts matched to bounded Eventernote actor 27945 listings',
    generatedAt: new Date().toISOString(),
    matchingWindowPolicy:
      'Convert post time from UTC to JST. Add the previous JST date for posts at 00:00 through 05:59 because a post shortly after midnight can describe the previous night. Date/listing association alone never confirms the exact performance.',
    posts: matches
  });
  return {
    posts: matches.length,
    candidateDates: candidateDates.size,
    candidateEvents: candidates.length,
    detailRecords: Object.keys(details).length,
    uniqueDateCandidates: matches.filter(
      (match) => match.matchStatus === 'unique_date_source_candidate'
    ).length,
    multipleSessionCandidates: matches.filter(
      (match) => match.matchStatus === 'multiple_sessions_supported_by_section_labels'
    ).length,
    ambiguous: matches.filter((match) => match.matchStatus === 'ambiguous_candidates').length,
    unmatched: matches.filter((match) => match.matchStatus === 'unmatched').length,
    detailsFile,
    matchesFile
  };
}

export { parseEvents, parseDetail };

if (isCli)
  try {
    if (options['reparse-cached'] && !options['details-from-posts'])
      throw new Error('--reparse-cached requires --details-from-posts.');
    const result = await withLock(
      'eventernote-discovery',
      options['details-from-posts'] ? discoverDetails : discover
    );
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
