import { randomUUID } from 'node:crypto';

const PUBLIC_PREFIX = '/images/bromides/';
const SUPABASE_MARKER = '/storage/v1/object/public/bromides/';
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const DAILY_UPLOADS = 300;
const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export function imageUrl(path) {
  return PUBLIC_PREFIX + path.split('/').map(encodeURIComponent).join('/');
}

export function imagePath(url) {
  if (typeof url !== 'string') return null;
  const encoded = url.startsWith(PUBLIC_PREFIX)
    ? url.slice(PUBLIC_PREFIX.length)
    : /^https:\/\/[^/]+/.test(url) && url.includes(SUPABASE_MARKER)
      ? url.slice(url.indexOf(SUPABASE_MARKER) + SUPABASE_MARKER.length)
      : null;
  if (encoded === null) return null;
  let path;
  try {
    path = decodeURIComponent(encoded.split('?')[0]);
  } catch {
    return null;
  }
  if (!path || path.startsWith('/') || path.split('/').includes('..')) return null;
  return path;
}

export function isSiteImage(url) {
  const path = imagePath(url);
  return path !== null && url === imageUrl(path);
}

export function imageType(bytes) {
  if (bytes.length < 12) return null;
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'image/png';
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP')
    return 'image/webp';
  return null;
}

export async function saveImage(database, userId, bromideId, bytes) {
  if (!bromideId || bromideId.length > 200 || /[/\\]|^\.+$/.test(bromideId))
    return { status: 400, message: 'invalid bromide id' };
  if (bytes.length > MAX_IMAGE_BYTES) return { status: 413, message: 'image is too large' };
  const contentType = imageType(bytes);
  if (!contentType) return { status: 415, message: 'unsupported image type' };
  const path = `${bromideId}/${randomUUID()}.${EXTENSIONS[contentType]}`;
  const { rows } = await database.query(
    `select count(*)::int as uploads, public.is_admin($1::uuid) as admin from public.bromide_files
     where created_by = $1::uuid and created_at > now() - interval '1 day'`,
    [userId]
  );
  if (!rows[0].admin && rows[0].uploads >= DAILY_UPLOADS)
    return { status: 429, message: 'upload limit reached' };
  await database.query(
    `insert into public.bromide_files (path, content_type, bytes, created_by)
     values ($1, $2, $3::bytea, $4::uuid)`,
    [path, contentType, bytes, userId]
  );
  return { status: 201, url: imageUrl(path) };
}

export async function readImage(database, path) {
  const { rows } = await database.query(
    'select content_type, bytes from public.bromide_files where path = $1',
    [path]
  );
  return rows[0] ?? null;
}

export async function deleteUnusedImages(db, urls) {
  for (const url of new Set(urls.filter(isSiteImage)))
    await db.query(
      `delete from public.bromide_files where path = $1
       and not exists (select 1 from public.bromide_images where image_url = $2)
       and not exists (
         select 1 from public.submissions where image_url = $2 and status = 'pending'
       )`,
      [imagePath(url), url]
    );
}
