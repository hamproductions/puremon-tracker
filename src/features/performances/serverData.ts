import type { PageContextServer } from 'vike/types';
import { kindLabel, type GroupEventDetail, type RecentGroupEvents } from '~/features/events/events';
import { isPerformanceCatalog } from './catalogData';
import { withCostumePreview } from './costumePreview';
import { readPerformanceSnapshotForPrerender } from './prerender';
import { performanceSearch, type PerformanceSearch } from './searchState';
import { performanceRouteId } from './urls';
import { formatDate, getPerformanceVenue, getPublishedPerformances } from './format';
import type { PerformanceCatalog } from '~/types/performance';
import {
  performanceDatasetScope,
  projectPerformanceCatalog,
  type PerformanceDatasetScope
} from './catalogScope';

let prerenderData: ReturnType<typeof loadPrerenderData> | undefined;
const prerenderCatalogs = new Map<PerformanceDatasetScope, PerformanceCatalog>();

async function loadPrerenderData() {
  return publicPageData(await readPerformanceSnapshotForPrerender());
}

function publicPageData(catalog: unknown) {
  if (!isPerformanceCatalog(catalog)) throw new Error('Performance catalog has an invalid format.');
  const preview = withCostumePreview(catalog);
  return {
    performanceCatalog: {
      ...preview,
      sources: preview.sources.map(({ excerpt: _, ...source }) => source)
    },
    performanceCatalogFetchedAt: Date.now()
  };
}

const EVENT_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

/** A date without a setlist has a page too, at the address that its setlist would get. */
async function loadEventDetail(pageContext: PageContextServer, catalog: PerformanceCatalog) {
  const { id: routeId } = pageContext.routeParams;
  if (
    !routeId ||
    !pageContext.loadGroupEvent ||
    !/(?:^|\/)performances\//.test(pageContext.urlPathname)
  )
    return null;
  const id = performanceRouteId(routeId);
  const isPublished = catalog.performances.some(
    (performance) => performance.id === id && performance.status === 'published'
  );
  if (isPublished || !EVENT_ID.test(id)) return null;
  return (await pageContext.loadGroupEvent(id)) as GroupEventDetail | null;
}

function eventMetadata(event: GroupEventDetail) {
  const place = event.venueName ? ` ${getPerformanceVenue({}, event)}` : '';
  return {
    title: event.title,
    description: `${formatDate(event.date)}${place}。${kindLabel(event.kind)}の日時と出演者。`
  };
}

function pageMetadata(
  pageContext: PageContextServer,
  catalog: PerformanceCatalog,
  search: PerformanceSearch
) {
  const path = pageContext.urlPathname.replace(/\/+$/, '');
  const id = pageContext.routeParams.id
    ? performanceRouteId(pageContext.routeParams.id)
    : undefined;
  if (/(?:^|\/)songs(?:\/|$)/.test(path)) {
    if (id) {
      const song = catalog.songs.find(
        (song) =>
          song.id === id &&
          catalog.performances.some(
            (performance) =>
              performance.status === 'published' &&
              performance.entries.some((entry) => entry.songId === id)
          )
      );
      return song
        ? { title: song.title, description: `${song.title}のバージョン、カバーと公演履歴。` }
        : { title: '楽曲が見つかりません', missing: true };
    }
    return {
      title:
        (Array.isArray(search.view) ? search.view[0] : search.view) === 'covers'
          ? 'カバー履歴'
          : '楽曲',
      description: 'ピュアリーモンスターの楽曲と披露履歴。'
    };
  }
  if (/(?:^|\/)stats$/.test(path)) {
    return { title: '統計', description: 'セットリストから集計した楽曲・公演統計。' };
  }
  if (id) {
    const performance = catalog.performances.find(
      (performance) => performance.id === id && performance.status === 'published'
    );
    const event = catalog.events.find((event) => event.id === performance?.eventId);
    return performance && event
      ? {
          title: event.title,
          imagePath: `/.netlify/functions/setlist-image?id=${performance.id}&v=${encodeURIComponent(performance.revisionId ?? performance.updatedAt)}`,
          imageAlt: `${event.date} ${event.title} セットリスト`,
          description: `${formatDate(event.date)} ${getPerformanceVenue(performance, event)} のセットリスト。`
        }
      : { title: '公演が見つかりません', missing: true };
  }
  return {
    title: 'ライブ・イベント',
    description: 'ピュアリーモンスターのライブとイベントの日程、セットリスト。'
  };
}

async function loadLivePageData(pageContext: PageContextServer) {
  const load = pageContext.loadPerformanceCatalog;
  return publicPageData(await (load ? load() : readPerformanceSnapshotForPrerender(false)));
}

async function loadPageData(pageContext: PageContextServer) {
  return pageContext.isPrerendering
    ? await (prerenderData ??= loadPrerenderData())
    : await loadLivePageData(pageContext);
}

export async function homePageData(pageContext: PageContextServer) {
  const { performanceCatalog, performanceCatalogFetchedAt } = await loadPageData(pageContext);
  const performances = getPublishedPerformances(performanceCatalog).slice(0, 3);
  const eventIds = new Set(performances.map((performance) => performance.eventId));
  const songIds = new Set(
    performances.flatMap((performance) => performance.entries.map((entry) => entry.songId))
  );
  const homeCatalog: PerformanceCatalog = {
    ...performanceCatalog,
    performances: performances.map((performance) => ({
      ...performance,
      evidence: [],
      entries: performance.entries.map((entry) => ({ ...entry, evidence: [] }))
    })),
    events: performanceCatalog.events
      .filter((event) => eventIds.has(event.id))
      .map((event) => ({ ...event, evidence: [] })),
    songs: performanceCatalog.songs.filter((song) => songIds.has(song.id)),
    artists: [],
    sources: [],
    costumes: []
  };
  return { homeCatalog, performanceCatalogFetchedAt };
}

export async function performancePageData(pageContext: PageContextServer) {
  const data = await loadPageData(pageContext);
  const search = performanceSearch(pageContext.urlParsed.search);
  const datasetScope = performanceDatasetScope(pageContext.urlPathname, pageContext.routeParams.id);
  const groupEvent = await loadEventDetail(pageContext, data.performanceCatalog);
  const metadata = groupEvent
    ? eventMetadata(groupEvent)
    : pageMetadata(pageContext, data.performanceCatalog, search);
  const isList = /(?:^|\/)performances\/?$/.test(pageContext.urlPathname);
  const groupEvents = isList
    ? (((await pageContext.loadRecentGroupEvents?.()) ?? null) as RecentGroupEvents | null)
    : null;
  let catalog = pageContext.isPrerendering ? prerenderCatalogs.get(datasetScope) : undefined;
  if (!catalog) {
    catalog = projectPerformanceCatalog(data.performanceCatalog, datasetScope);
    if (pageContext.isPrerendering) prerenderCatalogs.set(datasetScope, catalog);
  }
  return {
    ...data,
    performanceCatalog: catalog,
    datasetScope,
    performanceSearch: search,
    performanceMetadata: metadata,
    ...(groupEvent ? { groupEvent } : {}),
    ...(groupEvents ? { groupEvents } : {})
  };
}
