import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Resvg, initWasm } from '@resvg/resvg-wasm';

const require = createRequire(import.meta.url);
let resources;
let catalogCache;
let catalogFetchedAt = 0;
const imageCache = new Map();
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
const units = (text) => [...text].reduce((sum, char) => sum + (/[^\x00-\xff]/.test(char) ? 1 : 0.55), 0);
function clip(text, width) {
  let output = '';
  for (const char of text) {
    if (units(output + char) > width) return output.trimEnd() + '…';
    output += char;
  }
  return output;
}
async function loadResources() {
  const font = await readFile(new URL('./og-font.otf', import.meta.url)).catch(() => readFile(new URL('../../assets/og/NotoSansCJKjp-Regular.otf', import.meta.url)));
  const wasm = await readFile(new URL('./resvg.wasm', import.meta.url)).catch(() => readFile(require.resolve('@resvg/resvg-wasm/index_bg.wasm')));
  await initWasm(wasm);
  return font;
}
export async function renderSetlistImage(catalog, performance) {
  const font = await (resources ??= loadResources());
  const event = catalog.events.find((item) => item.id === performance.eventId);
  if (!event) throw new Error('Event missing');
  const songs = new Map(catalog.songs.map((song) => [song.id, song]));
  const entries = performance.entries.filter((entry) => entry.kind === 'song');
  const columns = entries.length > 10 ? 2 : 1;
  const shown = entries.slice(0, 32);
  const perColumn = Math.ceil(shown.length / columns);
  const spacing = Math.min(34, 338 / Math.max(perColumn, 1));
  const fontSize = Math.min(24, spacing - 3);
  const columnWidth = 1104 / columns;
  const title = clip(event.title, 60);
  let line = '', titleLines = [];
  for (const char of title) {
    if (units(line + char) > 32) { titleLines.push(line); line = ''; }
    line += char;
  }
  if (line) titleLines.push(line);
  const text = (x, y, size, value, color = '#172737') => `<text x="${x}" y="${y}" font-size="${size}" fill="${color}">${escape(value)}</text>`;
  const rows = shown.map((entry, index) => {
    const col = Math.floor(index / perColumn), row = index % perColumn;
    const x = 48 + col * columnWidth, y = 238 + row * spacing;
    const variant = ({ half: '［1ハーフ］', one_chorus: '［1コーラス］', short: '［ショート］' })[entry.lengthVariant] || '';
    const name = songs.get(entry.songId)?.title || entry.rawTitle;
    const maxUnits = (columnWidth - 66) / fontSize;
    return text(x, y, 15, String(index + 1).padStart(2, '0'), '#64748b') + text(x + 38, y, fontSize, clip(name, maxUnits - units(variant)) + variant);
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#f1f7fc"/><rect width="12" height="630" fill="#0088df"/><g font-family="Noto Sans CJK JP">${text(48, 46, 18, `${event.date.replaceAll('-', '.')}  ·  ${clip(performance.stageVenueName || event.venueName, 55)}`, '#526477')}${titleLines.slice(0, 2).map((line, i) => text(48, 94 + i * 40, 32, line)).join('')}<path d="M48 180H1152" stroke="#b8d1e5"/>${text(48, 211, 15, 'SETLIST', '#007ac5')}${text(1060, 211, 15, `${entries.length} 曲`, '#526477')}${rows}<path d="M48 584H1152" stroke="#b8d1e5"/>${text(48, 613, 15, 'ピュアリーモンスター · 公演記録', '#526477')}${entries.length > shown.length ? text(920, 613, 15, `ほか ${entries.length - shown.length} 曲`, '#526477') : ''}</g></svg>`;
  return new Resvg(svg, { font: { fontBuffers: [font], loadSystemFonts: false } }).render().asPng();
}
export async function handler(event) {
  if (!['GET', 'HEAD'].includes(event.httpMethod)) return { statusCode: 405, headers: { Allow: 'GET, HEAD' }, body: '' };
  const id = event.queryStringParameters?.id;
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(id || '')) return { statusCode: 400, body: 'Invalid performance' };
  try {
    const url = process.env.PUBLIC_ENV__SUPABASE_URL;
    const key = process.env.PUBLIC_ENV__SUPABASE_ANON_KEY;
    const response = catalogCache && Date.now() - catalogFetchedAt < 60000 ? null : url && key
      ? await fetch(new URL('/rest/v1/rpc/get_performance_catalog', url), { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(10000) })
      : await fetch('https://purelymonster-bromide.netlify.app/performances/catalog.json', { signal: AbortSignal.timeout(10000) });
    if (response && !response.ok) throw new Error('Catalog unavailable');
    if (response) {
      catalogCache = await response.json();
      catalogFetchedAt = Date.now();
    }
    const catalog = catalogCache;
    const performance = catalog.performances.find((item) => item.id === id && item.status === 'published');
    if (!performance) return { statusCode: 404, body: 'Performance not found' };
    const cacheKey = `${id}:${performance.revisionId ?? performance.updatedAt}`;
    let png = imageCache.get(cacheKey);
    if (!png) {
      png = await renderSetlistImage(catalog, performance);
      if (imageCache.size >= 16) imageCache.delete(imageCache.keys().next().value);
      imageCache.set(cacheKey, png);
    }
    return { statusCode: 200, headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300', 'Netlify-CDN-Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400', 'X-Content-Type-Options': 'nosniff' }, isBase64Encoded: true, body: event.httpMethod === 'HEAD' ? '' : Buffer.from(png).toString('base64') };
  } catch {
    return { statusCode: 503, headers: { 'Cache-Control': 'no-store' }, body: 'Preview temporarily unavailable' };
  }
}
