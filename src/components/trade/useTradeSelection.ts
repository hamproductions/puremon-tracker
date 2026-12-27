import { useEffect, useMemo, useRef, useState } from 'react';
import type { Bromide, Catalog, OwnershipMap } from '~/types';
import { bromideCount, duplicateBromides } from '~/utils/stats';
import type { GiveItem } from './tradeText';
import { ALL_MEMBERS, OSHI_MEMBERS, missingOshi } from './wants';

function compareBromide(a: Bromide, b: Bromide): number {
  if (a.collectionId !== b.collectionId) return a.collectionId.localeCompare(b.collectionId);
  return a.no - b.no;
}

function changed(ids: Set<string>, change: string[], on: boolean) {
  const next = new Set(ids);
  for (const id of change) {
    if (on) next.add(id);
    else next.delete(id);
  }
  return next;
}

export function useTradeSelection({
  catalog,
  ownership,
  oshi,
  collectionId,
  ready
}: {
  catalog: Catalog;
  ownership: OwnershipMap;
  oshi: string[];
  collectionId?: string;
  ready: boolean;
}) {
  const [gives, setGives] = useState<Set<string>>(new Set());
  const [wants, setWants] = useState<Set<string>>(new Set());
  const [wantMember, setWantMember] = useState(ALL_MEMBERS);
  const settled = useRef(false);

  const duplicates = useMemo(() => duplicateBromides(catalog, ownership), [catalog, ownership]);

  useEffect(() => {
    setGives(
      new Set(
        duplicates
          .filter(({ bromide }) => !collectionId || bromide.collectionId === collectionId)
          .map(({ bromide }) => bromide.id)
      )
    );
  }, [duplicates, collectionId]);

  useEffect(() => {
    if (!ready || settled.current) return;
    const missing = missingOshi(catalog, ownership, oshi, collectionId);
    if (missing.length === 0) return;
    settled.current = true;
    setWantMember(OSHI_MEMBERS);
    if (collectionId) setWants(new Set(missing.map((bromide) => bromide.id)));
  }, [ready, catalog, ownership, oshi, collectionId]);

  const changeWants = (ids: string[], on: boolean) => {
    settled.current = true;
    setWants((prev) => changed(prev, ids, on));
  };

  const selected = (ids: Set<string>) =>
    catalog.bromides.filter((bromide) => ids.has(bromide.id)).sort(compareBromide);
  const giveItems: GiveItem[] = selected(gives).map((bromide) => ({
    bromide,
    qty: Math.max(1, bromideCount(ownership, bromide) - 1)
  }));

  return {
    duplicates,
    gives,
    wants,
    giveItems,
    wantBromides: selected(wants).filter((bromide) => bromideCount(ownership, bromide) === 0),
    wantMember,
    setWantMember: (member: string) => {
      settled.current = true;
      setWantMember(member);
    },
    toggleGive: (id: string) => setGives((prev) => changed(prev, [id], !prev.has(id))),
    toggleWant: (id: string) => changeWants([id], !wants.has(id)),
    setManyGives: (ids: string[], on: boolean) => setGives((prev) => changed(prev, ids, on)),
    setManyWants: changeWants
  };
}
