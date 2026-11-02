import type { PageContextServer } from 'vike/types';
import { isPerformanceCatalog } from './catalogData';
import { withCostumePreview } from './costumePreview';
import { readPerformanceSnapshotForPrerender } from './prerender';
import { performanceSearch, type PerformanceSearch } from './searchState';
import { performanceRouteId } from './urls';
import { formatDate, getPerformanceVenue } from './format';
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
        : { title: '楽曲が見つかりません' };
    }
    return {
      title:
        (Array.isArray(search.view) ? search.view[0] : search.view) === 'covers'
          ? 'カバー履歴'
          : '楽曲',
      description: 'ピュアリーモンスターの楽曲、各公演のバージョン、カバーと歌唱メンバー。'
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
      : { title: '公演が見つかりません' };
  }
  return {
    title: 'セットリスト',
    description: 'ピュアリーモンスターの公演とセットリストを日付順に見られます。'
  };
}

async function loadLivePageData() {
  const url = import.meta.env.PUBLIC_ENV__SUPABASE_URL;
  const anonKey = import.meta.env.PUBLIC_ENV__SUPABASE_ANON_KEY;
  let catalog: unknown;
  if (!url || !anonKey) {
    catalog = await readPerformanceSnapshotForPrerender(false);
  } else {
    const response = await fetch(new URL('/rest/v1/rpc/get_performance_catalog', url), {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'application/json'
      },
      body: '{}',
      signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) throw new Error(`Performance catalog request failed (${response.status}).`);
    catalog = await response.json();
  }
  return publicPageData(catalog);
}

export async function performancePageData(pageContext: PageContextServer) {
  const data = pageContext.isPrerendering
    ? await (prerenderData ??= loadPrerenderData())
    : await loadLivePageData();
  const search = performanceSearch(pageContext.urlParsed.search);
  const datasetScope = performanceDatasetScope(pageContext.urlPathname, pageContext.routeParams.id);
  const metadata = pageMetadata(pageContext, data.performanceCatalog, search);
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
    performanceMetadata: metadata
  };
}
