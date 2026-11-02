import path from 'node:path';
import { hash, privateDir, readJson, root, writeJson } from './state.mjs';
import { applyPerformanceDefaults, parseTitleAnnotations, preserveArrangement } from './version.mjs';

const posts = await readJson(path.join(privateDir, 'posts.json'), {});
const images = await readJson(path.join(root, 'data/performances/image-transcriptions.json'), {});
const previous = await readJson(path.join(privateDir, 'extracted.json'), []);
const resolutions = await readJson(path.join(root, 'data/performances/song-resolutions.json'), { externalCovers: [] });
const textCoverArtists = new Map();
const reviewedTextCovers = new Set();
for (const cover of resolutions.externalCovers ?? []) {
  if (cover.evidence?.sourceType !== 'member_post_text') continue;
  const { postId, quote } = cover.evidence;
  const key = `${postId}:${cover.title}`;
  if (!posts[postId]?.text.includes(quote) || !quote.includes(cover.title) || textCoverArtists.has(key) || reviewedTextCovers.has(key)) throw new Error(`Invalid reviewed text cover for ${key}.`);
  if (cover.originalArtist && !cover.originalArtistEvidence?.length) {
    if (!quote.includes(cover.originalArtist)) throw new Error(`Invalid reviewed text cover credit for ${key}.`);
    textCoverArtists.set(key, cover.originalArtist);
  }
  if (cover.reviewed === true) reviewedTextCovers.add(key);
}
const resolvedHeadings = {
  '2049468898979054074': ['✨️全員コラボ楽曲✨️'],
  '1995151874652311619': ['綾子さんとのコラボ曲', '↓↓↓'],
};
const output = [];
const memberHearts = { '💚': 'arisa', '🤍': 'moeno', '🩷': 'momo', '♥': 'reina', '❤': 'reina', '💛': 'rina', '💜': 'shiori', '🧡': 'ayumi' };
function preserveReviewedEntry(entry, prior) {
  if (!prior) return entry;
  const result = { ...entry };
  const evidence = [...entry.evidence];
  const preserved = [];
  const preserve = (field, condition, value = prior[field]) => {
    if (condition) {
      result[field] = value;
      preserved.push(field);
    }
  };
  preserve('memberIds', !result.memberIds.length && prior.memberIds?.length);
  preserve('memberScopes', !result.memberScopes && prior.memberScopes);
  preserve('artistIds', !result.artistIds.length && prior.artistIds?.length);
  preserve('lengthVariant', result.lengthVariant === 'unspecified' && prior.lengthVariant && prior.lengthVariant !== 'unspecified');
  const retainedArrangement = preserveArrangement(result.arrangement, prior.arrangement === result.originalArtist ? '' : prior.arrangement);
  preserve('arrangement', !result.arrangement && retainedArrangement, retainedArrangement);
  preserve('coverStatus', result.coverStatus === 'unknown' && prior.coverStatus && prior.coverStatus !== 'unknown');
  preserve('originalArtist', !result.originalArtist && prior.originalArtist);
  preserve('section', result.section === 'main' && prior.section && prior.section !== 'main');
  preserve('medleyGroup', !result.medleyGroup && prior.medleyGroup);
  preserve('durationSeconds', result.durationSeconds == null && prior.durationSeconds != null);
  preserve('kind', result.kind === 'song' && prior.kind && prior.kind !== 'song');
  for (const item of prior.evidence ?? []) {
    if (item.fieldPath && preserved.includes(item.fieldPath.split('.')[0]) && !evidence.some((existing) => JSON.stringify(existing) === JSON.stringify(item))) evidence.push(item);
  }
  result.evidence = evidence;
  return result;
}
for (const post of Object.values(posts)) {
  const image = images[post.id];
  const lines = image?.lines ?? post.text.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#') && !/^https?:/.test(line));
  const slots = [];
  let slot = { label: '', entries: [] };
  let section = 'main';
  let coverNext = false;
  const unresolved = [...(image?.unresolved ?? [])];
  for (const [lineIndex, sourceLine] of lines.entries()) {
    let raw = sourceLine;
    if (raw.includes('https://t.co/')) continue;
    if (/^[①-⑳]$/u.test(raw)) continue;
    if (/^(?:■|《|🥝|🍍)/u.test(raw)) {
      if (slot.entries.length) slots.push(slot);
      slot = { label: raw.replace(/[■《》]/g, ''), entries: [] };
      section = 'main';
      continue;
    }
    if (/^(enc|アンコール)$/i.test(raw)) { section = 'encore'; continue; }
    if (/カバー↓↓↓/.test(raw)) { coverNext = true; continue; }
    if (resolvedHeadings[post.id]?.includes(raw)) continue;
    if (/^(?:✨|綾子さん|↓↓|↓$|退場BGM)/u.test(raw)) { unresolved.push(raw); continue; }
    if (['ルミナスウィッチーズ', 'ピュアリーモンスター'].includes(raw)) continue;
    if (raw.startsWith('・')) raw = raw.slice(1);
    const separator = raw.indexOf('|');
    const annotatedTitle = separator < 0 ? raw : raw.slice(0, separator);
    const inlineArtist = separator < 0 ? '' : raw.slice(separator + 1).trim();
    const parsedVersion = parseTitleAnnotations(annotatedTitle);
    const title = parsedVersion.title.replace(/^[①-⑳]/u, '').replace(/←new✨️|🆕|[💚🤍🩷♥❤️💛💜🧡]/gu, '').trim();
    const coverKey = `${post.id}:${title}`;
    const originalArtist = inlineArtist || textCoverArtists.get(coverKey) || '';
    const isMC = /^(?:MC|SMC|-shortMC-)$/i.test(title);
    const kind = isMC ? 'mc' : /^SE/.test(title) ? 'se' : 'song';
    const evidence = [{ sourceId: `tweet-${post.id}`, quote: separator < 0 ? sourceLine : annotatedTitle.trim(), ...(image ? { mediaIndex: 0 } : {}) }];
    if (inlineArtist) evidence.push({ sourceId: `tweet-${post.id}`, fieldPath: 'originalArtist', quote: inlineArtist, ...(image ? { mediaIndex: 0 } : {}) });
    else if (textCoverArtists.has(`${post.id}:${title}`)) evidence.push({ sourceId: `tweet-${post.id}`, fieldPath: 'originalArtist', quote: originalArtist });
    const entry = {
      id: hash(`${post.id}:${slots.length}:${slot.entries.length}`).slice(0, 24), position: slot.entries.length + 1,
      kind, rawTitle: title, lengthVariant: parsedVersion.lengthVariant,
      arrangement: parsedVersion.arrangement === originalArtist ? '' : parsedVersion.arrangement,
      coverStatus: originalArtist || coverNext || reviewedTextCovers.has(coverKey) ? 'cover' : 'unknown', originalArtist: originalArtist || null,
      section, memberIds: image?.singersByLine?.[lineIndex] ?? [...new Set(Object.entries(memberHearts).filter(([heart]) => raw.includes(heart)).map(([, memberId]) => memberId))], artistIds: [], medleyGroup: null,
      evidence
    };
    if (image?.singersByLine?.[lineIndex] && image.singerEvidence) entry.evidence.push({ sourceId: `tweet-${post.id}`, fieldPath: 'memberIds', ...image.singerEvidence });
    if (/\p{Extended_Pictographic}/u.test(raw) && !isMC) unresolved.push(`Member/version annotation requires corroboration: ${raw}`);
    if (post.id === '2075856469212447135' && title === '多次元トラベリング') { entry.kind = 'interlude'; entry.arrangement = 'exit BGM'; }
    slot.entries.push(entry);
    coverNext = false;
  }
  if (slot.entries.length) slots.push(slot);
  const prior = previous.find((item) => item.postId === post.id);
  const priorEntries = new Map((prior?.slots ?? []).flatMap((priorSlot, slotIndex) => priorSlot.entries.map((entry) => [`${slotIndex}:${entry.position}:${entry.rawTitle}`, entry])));
  const preservedSlots = slots.map((currentSlot, slotIndex) => ({ ...currentSlot, entries: currentSlot.entries.map((entry) => applyPerformanceDefaults(preserveReviewedEntry(entry, priorEntries.get(`${slotIndex}:${entry.position}:${entry.rawTitle}`)), resolutions.performanceDefaults)) }));
  output.push({ postId: post.id, source: { id: `tweet-${post.id}`, kind: 'tweet', url: post.url, title: `Setlist by @${post.handle}`, authorMemberId: post.memberId, postedAt: post.postedAt, excerpt: post.text, mediaUrls: post.mediaUrls }, slots: preservedSlots, unresolved, reviewStatus: prior?.reviewStatus ?? 'requires_event_match', textReviewed: prior?.textReviewed ?? true, imageReviewed: Boolean(image?.reviewed || prior?.imageReviewed) });
}
await writeJson(path.join(privateDir, 'extracted.json'), output);
console.log(JSON.stringify({ posts: output.length, slots: output.reduce((n, post) => n + post.slots.length, 0), entries: output.reduce((n, post) => n + post.slots.reduce((m, slot) => m + slot.entries.length, 0), 0), unresolvedPosts: output.filter((post) => post.unresolved.length).length, published: 0 }));
