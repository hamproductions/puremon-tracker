import { useEffect, useMemo } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { buildBromides, seedCatalog } from '~/data/catalog';
import {
  deleteCollectionRemote,
  fetchRemoteCatalog,
  refreshCatalogVersion,
  setBromideImagesRemote,
  upsertCollectionRemote,
  upsertMemberRemote
} from '~/data/remote';
import {
  bromideImagesStore,
  customCollectionsStore,
  customMembersStore,
  deletedCollectionsStore,
  useStore
} from '~/data/store';
import { fetchProfile } from '~/lib/authProfile';
import { hasE2EProfile, readE2EProfile } from '~/lib/e2eAuth';
import { isApiConfigured } from '~/lib/api';
import type { Catalog, Collection, Member } from '~/types';

const CATALOG_QUERY_KEY = ['catalog'];
let catalogQueryClient: QueryClient | null = null;

function mergeById<T extends { id: string }>(base: T[], extra: T[]): T[] {
  const map = new Map(base.map((x) => [x.id, x]));
  for (const e of extra) map.set(e.id, { ...map.get(e.id), ...e });
  return [...map.values()];
}

export function buildMergedCatalog(
  baseMembers: Member[],
  baseCollections: Collection[],
  baseImages: Record<string, string>,
  customCollections: Collection[],
  customMembers: Member[],
  localImages: Record<string, string>,
  deletedCollectionIds: string[] = [],
  options: { includeLocalImages?: boolean } = {}
): Catalog {
  const members = mergeById(baseMembers, customMembers).sort((a, b) => a.order - b.order);
  const deleted = new Set(deletedCollectionIds);
  const collections = mergeById(baseCollections, customCollections)
    .filter((c) => !deleted.has(c.id))
    .sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
  const images =
    options.includeLocalImages === false ? baseImages : { ...baseImages, ...localImages };
  const bromides = collections.flatMap(buildBromides).map((b) => {
    const imageUrl = [b.id, ...b.legacyIds].map((id) => images[id]).find(Boolean);
    return imageUrl ? { ...b, imageUrl } : b;
  });
  return { group: seedCatalog.group, members, collections, bromides };
}

export function useCatalog(): Catalog & { loading: boolean; error: boolean } {
  const storedCustomCollections = useStore(customCollectionsStore);
  const storedCustomMembers = useStore(customMembersStore);
  const storedLocalImages = useStore(bromideImagesStore);
  const storedDeletedCollections = useStore(deletedCollectionsStore);
  const e2e = hasE2EProfile();
  const queryClient = useQueryClient();
  const remoteQuery = useQuery({
    queryKey: CATALOG_QUERY_KEY,
    queryFn: fetchRemoteCatalog,
    enabled: isApiConfigured && !e2e
  });

  useEffect(() => {
    catalogQueryClient = queryClient;
    return () => {
      if (catalogQueryClient === queryClient) catalogQueryClient = null;
    };
  }, [queryClient]);
  const remote = remoteQuery.data ?? null;

  useEffect(() => {
    if (!isApiConfigured || e2e) return;
    if (Object.keys(storedLocalImages).length === 0) return;
    bromideImagesStore.set({});
  }, [e2e, storedLocalImages]);

  return useMemo(() => {
    const includeLocalState = e2e || !isApiConfigured;
    const customCollections = includeLocalState ? storedCustomCollections : [];
    const customMembers = includeLocalState ? storedCustomMembers : [];
    const localImages = includeLocalState ? storedLocalImages : {};
    const deletedCollections = includeLocalState ? storedDeletedCollections : [];
    const baseMembers =
      !e2e && remote && remote.members.length > 0 ? remote.members : seedCatalog.members;
    const baseCollections = remote
      ? e2e
        ? seedCatalog.collections
        : remote.collections
      : isApiConfigured && !e2e
        ? []
        : seedCatalog.collections;
    const baseImages = e2e ? {} : (remote?.images ?? {});
    return {
      ...buildMergedCatalog(
        baseMembers,
        baseCollections,
        baseImages,
        customCollections,
        customMembers,
        localImages,
        deletedCollections,
        { includeLocalImages: includeLocalState }
      ),
      loading: !includeLocalState && remoteQuery.isPending,
      error: !includeLocalState && remoteQuery.isLoadingError
    };
  }, [
    remote,
    e2e,
    storedCustomCollections,
    storedCustomMembers,
    storedLocalImages,
    storedDeletedCollections,
    remoteQuery.isPending,
    remoteQuery.isLoadingError
  ]);
}

function invalidateCatalog() {
  refreshCatalogVersion();
  return catalogQueryClient?.invalidateQueries({ queryKey: CATALOG_QUERY_KEY });
}

export const catalogActions = {
  async setBromideImages(images: Record<string, string>) {
    if (hasE2EProfile()) {
      if (!readE2EProfile()?.isAdmin) throw new Error('admin required');
      bromideImagesStore.update((current) => ({ ...current, ...images }));
      return;
    }
    if (!isApiConfigured) throw new Error('api required');
    if (!(await fetchProfile())?.isAdmin) throw new Error('admin required');
    await setBromideImagesRemote(images);
    await invalidateCatalog();
  },
  async upsertCollection(collection: Collection): Promise<boolean> {
    try {
      if (!hasE2EProfile() && isApiConfigured) {
        await upsertCollectionRemote(collection);
        await invalidateCatalog();
      } else {
        deletedCollectionsStore.update((list) => list.filter((id) => id !== collection.id));
        customCollectionsStore.update((list) => [
          ...list.filter((item) => item.id !== collection.id),
          collection
        ]);
      }
      return true;
    } catch (error) {
      console.error('collections upsert failed', error);
      return false;
    }
  },
  async deleteCollection(id: string): Promise<boolean> {
    try {
      if (!hasE2EProfile() && isApiConfigured) {
        await deleteCollectionRemote(id);
        await invalidateCatalog();
      } else {
        customCollectionsStore.update((list) => list.filter((item) => item.id !== id));
        deletedCollectionsStore.update((list) => (list.includes(id) ? list : [...list, id]));
      }
      return true;
    } catch (error) {
      console.error('collections delete failed', error);
      return false;
    }
  },
  async upsertMember(member: Member) {
    if (!hasE2EProfile() && isApiConfigured) {
      try {
        await upsertMemberRemote(member);
        await invalidateCatalog();
      } catch (e) {
        console.error('members upsert failed', e);
      }
      return;
    }
    customMembersStore.update((list) => [...list.filter((m) => m.id !== member.id), member]);
    if (hasE2EProfile()) return;
    if (!isApiConfigured) return;
    try {
      await upsertMemberRemote(member);
      await invalidateCatalog();
      customMembersStore.update((list) => list.filter((m) => m.id !== member.id));
    } catch (e) {
      console.error('members upsert failed', e);
    }
  },
  async setBromideImage(bromideId: string, imageUrl: string | null) {
    if (hasE2EProfile()) {
      if (!readE2EProfile()?.isAdmin) return false;
      bromideImagesStore.update((images) => {
        const next = { ...images };
        if (imageUrl) next[bromideId] = imageUrl;
        else delete next[bromideId];
        return next;
      });
      return true;
    }
    if (!isApiConfigured) return false;
    try {
      if (!(await fetchProfile())?.isAdmin) return false;
      await setBromideImagesRemote({ [bromideId]: imageUrl });
      await invalidateCatalog();
      return true;
    } catch (e) {
      console.error('bromide image set failed', e);
      return false;
    }
  }
};
