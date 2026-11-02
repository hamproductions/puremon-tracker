import type { PerformanceCatalog, PerformanceRecord, SetlistEntry } from '~/types/performance';

type CostumeAssignments = NonNullable<PerformanceRecord['costumes']>;

export function resolveCostumes(catalog: PerformanceCatalog, assignments?: CostumeAssignments) {
  return (assignments ?? []).flatMap((assignment) => {
    const costume = catalog.costumes?.find((candidate) => candidate.id === assignment.costumeId);
    if (!costume?.name.trim()) return [];
    const members = catalog.members.filter((member) => assignment.memberIds.includes(member.id));
    if (assignment.memberIds.length > 0 && members.length === 0) return [];
    return [{ costume, members }];
  });
}

function assignmentKey(assignments?: CostumeAssignments) {
  return JSON.stringify(
    [
      ...new Set(
        (assignments ?? []).map((assignment) =>
          JSON.stringify([assignment.costumeId, [...new Set(assignment.memberIds)].sort()])
        )
      )
    ].sort()
  );
}

export function getEntryCostumeOverride(
  entry: SetlistEntry,
  performanceCostumes?: CostumeAssignments
) {
  if (
    entry.costumes === undefined ||
    assignmentKey(entry.costumes) === assignmentKey(performanceCostumes)
  ) {
    return undefined;
  }
  return entry.costumes;
}

export function getMemberCostumes(
  entry: Pick<SetlistEntry, 'costumes'>,
  performance: Pick<PerformanceRecord, 'costumes'>,
  memberId: string
) {
  const assignments = entry.costumes ?? performance.costumes ?? [];
  const specific = assignments.filter((assignment) => assignment.memberIds.includes(memberId));
  return specific.length > 0
    ? specific
    : assignments.filter((assignment) => assignment.memberIds.length === 0);
}

export function getSongCostumes(
  entry: Pick<SetlistEntry, 'costumes' | 'memberIds'>,
  performance: Pick<PerformanceRecord, 'costumes'>
) {
  if (entry.memberIds.length === 0) return entry.costumes ?? performance.costumes;
  const assignments = entry.memberIds.flatMap((memberId) =>
    getMemberCostumes(entry, performance, memberId)
  );
  return [
    ...new Map(
      assignments.map((assignment) => {
        const scoped = {
          ...assignment,
          memberIds: assignment.memberIds.filter((memberId) => entry.memberIds.includes(memberId))
        };
        return [assignmentKey([scoped]), scoped];
      })
    ).values()
  ];
}
