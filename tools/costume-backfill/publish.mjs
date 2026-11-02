import { readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { draftPayload } from '../../scripts/performances/import.mjs';

const mode = process.argv[2];
const input = process.argv[3];
if (!['capture', 'plan', 'apply', 'program', 'entry-outfit', 'liverevolt-program', 'travel-tags'].includes(mode)) throw new Error('Invalid operation');
if (!input || !path.resolve(input).startsWith(path.resolve('data/performances/private') + path.sep) || !input.endsWith('.json')) throw new Error('Private project catalog required');
const config = JSON.parse(await readFile(`${homedir()}/Library/Preferences/netlify/config.json`));
const token = config.users[config.userId].auth.token;
const siteId = JSON.parse(await readFile('.netlify/state.json')).siteId;
async function get(endpoint) {
  const response = await fetch(`https://api.netlify.com/api/v1${endpoint}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok) throw new Error(`Project configuration read failed: ${response.status}`);
  return response.json();
}
const site = await get(`/sites/${siteId}`);
const variables = await get(`/accounts/${site.account_id}/env?site_id=${siteId}`);
const values = Object.fromEntries(variables.map(item => [item.key,
  (item.values.find(value => value.context === 'production') ?? item.values.find(value => value.context === 'all'))?.value
]));
const url = values.PUBLIC_ENV__SUPABASE_URL;
if (url !== 'https://defapgrwvxkhuyavytld.supabase.co') throw new Error('Project mismatch');
const client = createClient(url, values.PUBLIC_ENV__SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});
const { data: auth, error: authError } = await client.auth.signInWithPassword({
  email: values.PERFORMANCE_AUTOMATION_EMAIL,
  password: values.PERFORMANCE_AUTOMATION_PASSWORD
});
if (authError) throw new Error(`Admin authentication failed: ${authError.message}`);
if (mode === 'capture') {
  const { data, error } = await client.rpc('get_performance_admin_catalog');
  if (error) throw new Error(error.message);
  await writeFile(input, JSON.stringify(data));
  console.log(JSON.stringify({ mode, performances: data.performances.length }));
} else if (mode === 'travel-tags') {
  const { data: initial, error } = await client.rpc('get_performance_admin_catalog');
  if (error) throw error;
  const targets = initial.events.filter((event) => /大阪|梅田|仙台/.test(`${event.title} ${event.venueName} ${event.region}`));
  const receipt = [];
  for (const target of targets) {
    const { data: catalog, error } = await client.rpc('get_performance_admin_catalog');
    if (error) throw error;
    const event = catalog.events.find((event) => event.id === target.id);
    if (event.occasions.includes('遠征')) continue;
    const performance = catalog.performances.find((item) => item.eventId === event.id && item.status === 'published');
    if (!performance) continue;
    const before = structuredClone(event);
    event.occasions.push('遠征');
    const payload = draftPayload(catalog, performance, event.version, {
      latestDraftId: null, currentRevisionId: performance.revisionId, revisionNumber: performance.revisionNumber
    });
    const { data: draft, error: saveError } = await client.rpc('save_performance_draft', { p_payload: payload, p_expected_revision: performance.revisionId });
    if (saveError) throw saveError;
    const { error: publishError } = await client.rpc('publish_performance_revision', { p_revision_id: draft.revisionId });
    if (publishError) throw publishError;
    receipt.push({ eventId: event.id, before, expected: event, basis: 'Owner requested travel classification for Osaka and Sendai events.' });
    await writeFile(input, JSON.stringify(receipt, null, 2));
  }
  console.log(JSON.stringify({ mode, tagged: receipt.length }));
} else if (mode === 'entry-outfit' || mode === 'liverevolt-program') {
  const { data: catalog, error } = await client.rpc('get_performance_admin_catalog');
  if (error) throw error;
  const performance = catalog.performances.find((item) => item.id === 'b86afff5-7ef2-509b-a844-0febd9333a4e');
  const before = structuredClone(performance);
  const event = catalog.events.find((item) => item.id === performance.eventId);
  const entry = performance.entries.find((item) => item.id === '482ff806-4c25-5345-afab-dbe895dc4f65');
  if (entry.rawTitle !== 'Over the Future') throw new Error('Entry mismatch');
  let costume = catalog.costumes.find((item) => item.name === 'ライブレボルト衣装');
  if (!costume) {
    costume = { id: randomUUID(), name: 'ライブレボルト衣装' };
    catalog.costumes.push(costume);
  }
  entry.costumes = [...(entry.costumes ?? performance.costumes ?? []).filter((item) => !item.memberIds.includes('arisa')), { costumeId: costume.id, memberIds: ['arisa'] }];
  entry.costumeReview = { reviewed: true, basis: 'Owner confirmed Hanawa Arisa wears the LiveRevolt outfit for song 06 Over the Future at the November 1 LiveRevolt Dojo event.' };
  if (mode === 'liverevolt-program') {
    const reviews = JSON.parse(await readFile('data/performances/manual-entry-reviews.json', 'utf8'));
    const review = reviews.eventProgramReviews.find((item) => item.performanceId === performance.id);
    const puremon = performance.entries.filter((item) => item.songId);
    if (puremon.length !== 10 || !review?.reviewed) throw new Error('Reviewed program mismatch');
    const external = review.externalEntries.map((item) => {
      const evidence = [];
      if (item.originalArtist && item.originalArtistUrl) {
        let source = catalog.sources.find((source) => source.url === item.originalArtistUrl);
        if (!source) {
          source = { id: randomUUID(), kind: 'official', url: item.originalArtistUrl,
            title: `${item.title} 原曲クレジット`, mediaUrls: [] };
          catalog.sources.push(source);
        }
        evidence.push({ sourceId: source.id, fieldPath: 'originalArtist', quote: item.originalArtist });
        if (!performance.sourceIds.includes(source.id)) performance.sourceIds.push(source.id);
      }
      const memberIds = (item.singers ?? []).flatMap((name) => {
        const member = catalog.members.find((member) => member.name === name);
        return member ? [member.id] : [];
      });
      const credits = item.singers
        ? item.singers.filter((name) => !catalog.members.some((member) => member.name === name))
        : item.artist ? [item.artist] : [];
      const artistIds = credits.map((name) => {
        let artist = catalog.artists.find((artist) => artist.name === name);
        if (!artist) {
          artist = { id: randomUUID(), name, kind: 'guest', memberIds: [] };
          catalog.artists.push(artist);
        }
        return artist.id;
      });
      return { id: randomUUID(), position: 1, kind: 'song', songId: null,
        rawTitle: item.title, lengthVariant: 'unspecified', arrangement: '', tags: [],
        coverStatus: item.cover ? 'cover' : 'unknown', section: 'main',
        medleyGroup: '', memberIds, memberScopes: {}, artistIds,
        evidence, costumes: [] };
    });
    performance.entries = [ ...puremon.slice(0, 5), ...external.slice(0, 4),
      ...puremon.slice(5), ...external.slice(4, 8), external[8]
    ].map((item, index) => ({ ...item, position: index + 1 }));
    performance.notes = 'Owner-reviewed November 1 program: two Puremon blocks and external repertoire; EX is the five-singer collaboration. External repertoire is inline only.';
  }
  const payload = draftPayload(catalog, performance, event.version, {
    latestDraftId: null, currentRevisionId: before.revisionId, revisionNumber: before.revisionNumber
  });
  const { data: draft, error: saveError } = await client.rpc('save_performance_draft', { p_payload: payload, p_expected_revision: before.revisionId });
  if (saveError) throw saveError;
  const { error: publishError } = await client.rpc('publish_performance_revision', { p_revision_id: draft.revisionId });
  if (publishError) throw publishError;
  await writeFile(input, JSON.stringify({ before, expected: performance, costume }, null, 2));
  console.log(JSON.stringify({ mode, published: 1 }));
} else if (mode === 'program') {
  const reviews = JSON.parse(await readFile('data/performances/manual-entry-reviews.json', 'utf8'));
  let previous = [];
  try { previous = JSON.parse(await readFile(input, 'utf8')); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const receipt = [];
  for (const review of reviews.eventProgramReviews.filter((item) => item.format)) {
    if (!review.reviewed || !review.reviewBasis) throw new Error('Program requires owner review');
    const { data: catalog, error } = await client.rpc('get_performance_admin_catalog');
    if (error) throw error;
    const performance = catalog.performances.find((item) => item.id === review.performanceId);
    const event = catalog.events.find((item) => item.id === performance?.eventId);
    if (!performance || event.date !== review.date) throw new Error('Program event mismatch');
    if (performance.notes.includes(`Owner program: ${review.performanceId}`)) {
      const original = previous.find((item) => item.performanceId === performance.id)?.before;
      if (!original) throw new Error('Original program receipt required');
      const originalIds = new Set(original.entries.map((entry) => entry.id));
      performance.entries = performance.entries.filter((entry) => originalIds.has(entry.id));
    }
    const before = structuredClone(performance);
    const row = (kind, title) => ({ id: randomUUID(), position: 1, kind, songId: null,
      rawTitle: title, lengthVariant: 'unspecified', arrangement: '', tags: [],
      coverStatus: 'unknown', section: 'main', medleyGroup: '', memberIds: [],
      memberScopes: {}, artistIds: [], evidence: [], costumes: [] });
    let count = 0;
    const openingCount = review.format[0].songCount;
    const split = performance.entries.findIndex((entry) => entry.kind === 'song' && ++count === openingCount) + 1;
    if (count !== openingCount) throw new Error('Opening songs missing');
    const external = review.guestEntries.map((entry) => row('song', entry.title));
    const collaboration = review.collaborationEntries.map((entry) => row('song', entry.title));
    performance.entries = [
      ...before.entries.slice(0, split), ...external,
      ...collaboration, ...before.entries.slice(split)
    ].map((entry, index) => ({ ...entry, position: index + 1 }));
    if (!performance.notes.includes(`Owner program: ${review.performanceId}`))
      performance.notes = [performance.notes, `Owner program: ${review.performanceId}. ${review.reviewBasis}`].filter(Boolean).join('\n');
    const payload = draftPayload(catalog, performance, event.version, {
      latestDraftId: null, currentRevisionId: before.revisionId, revisionNumber: before.revisionNumber
    });
    const { data: draft, error: saveError } = await client.rpc('save_performance_draft', {
      p_payload: payload, p_expected_revision: before.revisionId
    });
    if (saveError) throw saveError;
    const { error: publishError } = await client.rpc('publish_performance_revision', {
      p_revision_id: draft.revisionId
    });
    if (publishError) throw publishError;
    receipt.push({ performanceId: performance.id, before, expected: performance, revisionId: draft.revisionId });
    await writeFile(input, JSON.stringify(receipt, null, 2));
  }
  console.log(JSON.stringify({ mode, published: receipt.filter((item) => !item.unchanged).length }));
} else {
  const result = spawnSync('bun', [
    'scripts/performances/import.mjs', '--input', input, `--${mode}`, '--url', url,
    '--live-project-ref', 'defapgrwvxkhuyavytld', '--admin-token-env', 'COSTUME_ADMIN_TOKEN',
    ...(process.argv.includes('--replace-reviewed-costumes') ? ['--replace-reviewed-costumes'] : [])
  ], {
    encoding: 'utf8',
    env: { ...process.env, DO_NOT_TRACK: '1', UV_THREADPOOL_SIZE: '1', RAYON_NUM_THREADS: '1',
      SUPABASE_SERVICE_ROLE_KEY: values.SUPABASE_SERVICE_ROLE_KEY,
      COSTUME_ADMIN_TOKEN: auth.session.access_token }
  });
  await writeFile(`data/performances/private/${path.basename(input, '.json')}-${mode}.log`, result.stdout + result.stderr);
  if (result.status !== 0) throw new Error(result.stderr || `Importer exited ${result.status}`);
  const output = JSON.parse(result.stdout.trim());
  console.log(JSON.stringify({ mode: output.mode, actions: output.performances.reduce((counts, item) => ({
    ...counts, [item.action]: (counts[item.action] ?? 0) + 1
  }), {}), counts: output.counts }));
}
