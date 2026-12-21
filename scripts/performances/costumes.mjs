import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '../..');
const read = async (file) => JSON.parse(await readFile(path.join(root, file), 'utf8'));

function sourceId(url) {
  const hex = createHash('sha256').update(`costume:${url}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function isCostumeSource(source) {
  return source.id === sourceId(source.url) || (source.mediaUrls?.length === 1 && source.id === sourceId(`${source.url}#${source.mediaUrls[0]}`));
}

export function costumeBackfill(catalog, labels, reviews) {
  const heldDates = new Set(
    reviews.manualReview
      .filter((review) => !review.allowAutomaticAssignment)
      .map((review) => review.date)
  );
  const events = new Map(catalog.events.map((event) => [event.id, event]));
  const performances = new Map(
    catalog.performances.map((performance) => [performance.id, performance])
  );
  const costumes = new Map(
    labels.costumes.map((costume) => [
      costume.id,
      {
        id: costume.id,
        name: costume.memberId
          ? `${catalog.members.find((member) => member.id === costume.memberId)?.name ?? ''} ${costume.name}`.trim()
          : costume.name
      }
    ])
  );
  const candidates = new Map();
  const sources = new Map();
  const ignored = [];

  function add(performanceId, assignments, reference, replace = false) {
    const performance = performances.get(performanceId);
    const event = events.get(performance?.eventId);
    if (
      !event ||
      performance.status !== 'published' ||
      event.date !== reference.date ||
      heldDates.has(event.date)
    ) {
      ignored.push({
        performanceId,
        date: reference.date,
        reason: 'Unmatched performance or owner-only date'
      });
      return;
    }
    for (const assignment of assignments) {
      if (
        !costumes.has(assignment.costumeId) ||
        assignment.memberIds.some((id) => !catalog.members.some((member) => member.id === id))
      )
        throw new Error('Invalid costume backfill assignment');
    }
    const known = [...catalog.sources, ...sources.values()].filter((source) => source.url === reference.sourceUrl);
    const costumeSources = known.filter(isCostumeSource);
    const source =
      known.find((candidate) => !isCostumeSource(candidate)) ??
      costumeSources.find((candidate) => !reference.imageUrl || candidate.mediaUrls.includes(reference.imageUrl)) ?? {
        id: costumeSources.length ? sourceId(`${reference.sourceUrl}#${reference.imageUrl}`) : sourceId(reference.sourceUrl),
        kind: 'official',
        url: reference.sourceUrl,
        title: '衣装写真',
        mediaUrls: reference.imageUrl ? [reference.imageUrl] : []
      };
    const id = source.id;
    sources.set(id, source);
    let candidate = candidates.get(performanceId);
    if (!candidate || replace) {
      candidate = {
        id: performanceId,
        eventId: event.id,
        costumes: [],
        evidence: [],
        sourceIds: []
      };
      candidates.set(performanceId, candidate);
    }
    if (
      assignments.every((assignment) =>
        candidate.costumes.some((value) => JSON.stringify(value) === JSON.stringify(assignment))
      )
    )
      return;
    for (const assignment of assignments) {
      if (!candidate.costumes.some((value) => JSON.stringify(value) === JSON.stringify(assignment)))
        candidate.costumes.push(assignment);
    }
    if (!candidate.sourceIds.includes(id)) {
      candidate.sourceIds.push(id);
      const mediaIndex = sources.get(id).mediaUrls.indexOf(reference.imageUrl);
      candidate.evidence.push({
        sourceId: id,
        fieldPath: 'costumes',
        ...(mediaIndex >= 0 ? { mediaIndex } : {})
      });
    }
  }

  const archivedImages = new Set(catalog.sources.flatMap((source) => source.mediaUrls ?? []));
  for (const group of labels.groups) {
    const references = [...group.references].sort((a, b) => archivedImages.has(b.imageUrl) - archivedImages.has(a.imageUrl));
    for (const reference of references) {
      if (!reference.eventIds.length || reference.eventIds.length !== 1) continue;
      for (const id of reference.performanceIds) {
        if (performances.get(id)?.eventId !== reference.eventIds[0])
          throw new Error('Costume reference does not match performance event');
        add(id, group.assignments, reference);
      }
    }
  }
  for (const review of reviews.birthdayReviews) {
    const event = events.get(review.eventId);
    if (!event) throw new Error('Unknown birthday event');
    const birthday = review.assignments.find(
      (assignment) => assignment.scope === 'pictured-member'
    );
    const others = review.assignments.find(
      (assignment) => assignment.scope === 'other-pictured-participants'
    );
    if (
      !birthday ||
      !others ||
      birthday.memberIds.length !== 1 ||
      !others.excludedMemberIds.includes(birthday.memberIds[0])
    )
      throw new Error('Invalid birthday costume exception');
    for (const id of review.performanceIds)
      add(
        id,
        [
          { costumeId: others.costumeId, memberIds: [] },
          { costumeId: birthday.costumeId, memberIds: birthday.memberIds }
        ],
        review.evidence[0],
        true
      );
  }
  const ready = [];
  for (const candidate of candidates.values()) {
    if (candidate.costumes.filter((assignment) => !assignment.memberIds.length).length > 1) {
      ignored.push({
        performanceId: candidate.id,
        reason: 'Multiple general costumes require owner assignment'
      });
      continue;
    }
    ready.push(candidate);
  }
  const usedCostumes = new Set(
    ready.flatMap((performance) => performance.costumes.map((assignment) => assignment.costumeId))
  );
  const usedSources = new Set(ready.flatMap((performance) => performance.sourceIds));
  return {
    version: 1,
    costumes: [...costumes.values()],
    sources: [...sources.values()].filter((source) => usedSources.has(source.id)),
    performances: ready,
    manualReview: reviews.manualReview,
    summary: {
      reviewedCostumes: costumes.size,
      assignedCostumes: usedCostumes.size,
      performances: ready.length,
      held: ignored
    }
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const catalogIndex = process.argv.indexOf('--catalog');
  const inputCatalog = await read(
    catalogIndex >= 0 ? process.argv[catalogIndex + 1] : 'public/performances/catalog.json'
  );
  const plan = costumeBackfill(
    inputCatalog,
    await read('data/performances/costume-labels.json'),
    await read('data/performances/costume-performance-reviews.json')
  );
  try {
    const definitions = await read('data/performances/private/costume-picker-definitions.json');
    for (const definition of definitions) {
      if (typeof definition.name !== 'string' || !definition.name.trim()) throw new Error('Invalid costume name');
      const existing = plan.costumes.find((costume) => costume.id === definition.id);
      if (existing && existing.name !== definition.name) throw new Error('Costume definition IDs are immutable');
      if (!existing) plan.costumes.push(definition);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  let choices = {};
  const choicesIndex = process.argv.indexOf('--choices');
  try {
    choices = await read(choicesIndex >= 0 ? process.argv[choicesIndex + 1] : 'data/performances/private/costume-performance-choices.json');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const seeds = new Map(plan.performances.map((performance) => [performance.id, performance]));
  for (const [caseId, choice] of Object.entries(choices)) {
    if (choice.reviewed !== true || !choice.basis?.trim() || !Array.isArray(choice.performanceIds))
      throw new Error('Picker choice requires explicit owner review');
    if (!plan.costumes.some((costume) => costume.id === choice.costumeId))
      throw new Error('Picker choice references an unknown costume');
    for (const id of choice.performanceIds) {
      const performance = inputCatalog.performances.find((item) => item.id === id);
      const event = inputCatalog.events.find((item) => item.id === performance?.eventId);
      if (!event || performance.status !== 'published') throw new Error('Picker choice references an unknown published performance');
      const assignments = [{ costumeId: choice.costumeId, memberIds: [] }];
      const birthdayMember = /birthday|バースデー|生誕/i.test(event.title)
        ? inputCatalog.members.find((member) => event.title.replace(/\s/g, '').includes(member.name.replace(/\s/g, '')))
        : undefined;
      if (birthdayMember) {
        const name = `${birthdayMember.name} 生誕衣装`;
        let costume = plan.costumes.find((item) => item.name === name);
        if (!costume) {
          costume = { id: sourceId(`birthday:${event.id}:${birthdayMember.id}`), name };
          plan.costumes.push(costume);
        }
        if (costume.id !== choice.costumeId) assignments.push({ costumeId: costume.id, memberIds: [birthdayMember.id] });
      }
      seeds.set(id, {
        id,
        eventId: event.id,
        costumes: assignments,
        costumeReview: { reviewed: true, basis: `${choice.basis} Review ${caseId}.` },
        evidence: [],
        sourceIds: []
      });
    }
  }
  plan.performances = [...seeds.values()];
  plan.summary.performances = plan.performances.length;
  if (process.argv.includes('--write-preview'))
    await writeFile(
      path.join(root, 'data/performances/costume-backfill.json'),
      `${JSON.stringify(plan, null, 2)}\n`
    );
  const exportIndex = process.argv.indexOf('--export-catalog');
  if (exportIndex >= 0) {
    const target = path.resolve(root, process.argv[exportIndex + 1] ?? '');
    if (
      !target.startsWith(path.join(root, 'data/performances/private') + path.sep) ||
      !target.endsWith('.json')
    )
      throw new Error('Export must target a private project JSON file');
    const catalog = inputCatalog;
    const mergedSources = new Map(catalog.sources.map((source) => [source.id, source]));
    for (const source of plan.sources) mergedSources.set(source.id, source);
    const updated = plan.performances
      .map((seed) => {
        const performance = catalog.performances.find((performance) => performance.id === seed.id);
        if (!performance || performance.costumes !== undefined) return null;
        return {
          ...performance,
          costumes: seed.costumes,
          ...(seed.costumeReview ? { costumeReview: seed.costumeReview } : {}),
          sourceIds: [...new Set([...performance.sourceIds, ...seed.sourceIds])],
          evidence: [...(performance.evidence ?? []), ...seed.evidence]
        };
      })
      .filter(Boolean);
    await writeFile(
      target,
      `${JSON.stringify({ ...catalog, costumes: plan.costumes, sources: [...mergedSources.values()], performances: updated }, null, 2)}\n`
    );
  }

  console.log(
    JSON.stringify({
      costumes: plan.costumes.length,
      performances: plan.performances.length,
      heldDates: plan.manualReview.map((review) => review.date),
      heldReferences: plan.summary.held.length
    })
  );
}
