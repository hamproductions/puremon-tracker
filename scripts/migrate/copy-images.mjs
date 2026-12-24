import { createHash } from 'node:crypto';
import { imagePath, imageType, imageUrl, MAX_IMAGE_BYTES } from '../../server/images.mjs';
import { openDatabase } from '../performances/database.mjs';
import { args } from '../performances/state.mjs';

const CONCURRENCY = 4;
const options = args();
const { database, target, close } = openDatabase(options);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function copyImage({ url, required }) {
  const path = imagePath(url);
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) {
    if (!required && [400, 404].includes(response.status)) return 'missing';
    throw new Error(`HTTP ${response.status}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_IMAGE_BYTES)
    throw new Error(`${bytes.length} bytes is too large to serve`);
  const contentType = imageType(bytes);
  if (!contentType) throw new Error('unsupported image content');
  if (options.apply !== true) return 'ready';
  await database.query(
    `insert into public.bromide_files (path, content_type, bytes) values ($1, $2, $3::bytea)
     on conflict (path) do nothing`,
    [path, contentType, bytes]
  );
  const { rows } = await database.query(
    `select encode(sha256(bytes), 'hex') as hash from public.bromide_files where path = $1`,
    [path]
  );
  if (rows[0].hash !== sha256(bytes)) throw new Error('stored copy differs from the original');
  return 'copied';
}

try {
  const references = await database.json(
    `select image_url as url, bool_or(required) as required from (
       select image_url, true as required from public.bromide_images
       union all
       select image_url, status = 'pending' from public.submissions
     ) used group by image_url order by image_url`
  );
  const remote = references.filter(({ url }) => url.startsWith('https://') && imagePath(url));
  const results = { copied: [], ready: [], missing: [], failed: [] };
  const queue = [...remote];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let image = queue.shift(); image; image = queue.shift()) {
        try {
          results[await copyImage(image)].push(image.url);
        } catch (error) {
          results.failed.push(`${image.url}: ${error.message}`);
        }
      }
    })
  );
  let rewritten = 0;
  if (options.apply === true && !results.failed.length)
    rewritten = await database.transaction(async (db) => {
      let rows = 0;
      for (const url of results.copied)
        for (const table of ['bromide_images', 'submissions'])
          rows += await db.update(
            table,
            { image_url: url },
            { image_url: imageUrl(imagePath(url)) }
          );
      return rows;
    });
  console.log(
    JSON.stringify(
      {
        database: target,
        referenced: references.length,
        remote: remote.length,
        ready: results.ready.length,
        copied: results.copied.length,
        rewrittenRows: rewritten,
        missingFromOldReviews: results.missing,
        failed: results.failed
      },
      null,
      2
    )
  );
  if (results.failed.length) process.exitCode = 1;
} finally {
  await close();
}
