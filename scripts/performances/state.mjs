import { mkdir, readFile, writeFile, rename, open, unlink } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export const root = path.resolve(import.meta.dirname, '../..');
export const privateDir = path.join(root, 'data/performances/private');
const budgetConfigFile = path.join(root, 'data/performances/provider-budget.json');
const execFileAsync = promisify(execFile);
export const hash = (value) => createHash('sha256').update(value).digest('hex');

export function mergeArchivedPost(current, incoming) {
  if (!current) return incoming;
  if (current.id !== incoming.id || current.authorId !== incoming.authorId || current.memberId !== incoming.memberId || current.text !== incoming.text || current.postedAt !== incoming.postedAt) throw new Error(`Archived post differs for ${incoming.id}; review the new response before replacing it.`);
  if (current.mediaUrls.length && incoming.mediaUrls.length && JSON.stringify(current.mediaUrls) !== JSON.stringify(incoming.mediaUrls)) throw new Error(`Archived media differs for ${incoming.id}; review image order before replacing it.`);
  const relationships = {};
  for (const field of ['quotedPostId', 'inReplyToId']) {
    if (current[field] && incoming[field] && current[field] !== incoming[field]) throw new Error(`Archived ${field} differs for ${incoming.id}; review before replacing it.`);
    relationships[field] = incoming[field] || current[field] || null;
  }
  const related = current.relatedSetlistPostIds || incoming.relatedSetlistPostIds
    ? { relatedSetlistPostIds: [...new Set([...(current.relatedSetlistPostIds ?? []), ...(incoming.relatedSetlistPostIds ?? [])])] }
    : {};
  return { ...current, ...incoming, ...relationships, ...related, handle: current.handle, url: current.url, mediaUrls: incoming.mediaUrls.length ? incoming.mediaUrls : current.mediaUrls, fetchedAt: current.fetchedAt, lastCheckedAt: incoming.fetchedAt };
}

export async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

export async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, file);
}

export function args(argv = process.argv.slice(2)) {
  const values = {};
  for (let index = 0; index < argv.length; index++) {
    if (!argv[index].startsWith('--')) throw new Error(`Unexpected argument: ${argv[index]}`);
    const key = argv[index].slice(2);
    values[key] = argv[index + 1]?.startsWith('--') || !argv[index + 1] ? true : argv[++index];
  }
  return values;
}

export async function readSecret(file, names) {
  for (const name of names) if (process.env[name]) return process.env[name];
  if (!file) throw new Error(`Configure ${names[0]} or provide --env-file.`);
  const source = await readFile(path.resolve(root, file), 'utf8');
  for (const line of source.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Z_0-9]+)\s*=\s*(.*?)\s*$/);
    if (match && names.includes(match[1])) return match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  throw new Error(`No configured ${names[0]} in the selected environment file.`);
}

export async function withLock(name, work) {
  await mkdir(privateDir, { recursive: true });
  const file = path.join(privateDir, `${name}.lock`);
  let lock;
  try {
    lock = await open(file, 'wx', 0o600);
    await lock.writeFile(String(process.pid));
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`${name} is already locked; inspect the owning process before resuming.`);
    throw error;
  }
  try {
    return await work();
  } finally {
    await lock.close();
    await unlink(file);
  }
}

export async function paidRequest(endpoint, params, key, maximumCredits) {
  return withLock('provider-budget', () => performPaidRequest(endpoint, params, key, maximumCredits));
}

async function performPaidRequest(endpoint, params, key, maximumCredits) {
  const budgetConfig = await readJson(budgetConfigFile, null);
  if (budgetConfig) return performRemotePaidRequest(endpoint, params, key, maximumCredits, budgetConfig);
  if (!Number.isInteger(maximumCredits) || maximumCredits < 15) throw new Error('Invalid provider charge reservation.');
  const ledgerFile = path.join(privateDir, 'ledger.json');
  const ledger = await readJson(ledgerFile, { version: 1, limitCredits: 90000, requests: [] });
  const exposure = ledger.requests.reduce((sum, request) => sum + (request.chargedCredits ?? request.reservedCredits), 0);
  const limit = Math.min(90000, ledger.limitCredits);
  if (!Number.isFinite(limit) || exposure + maximumCredits > limit) throw new Error('Shared $0.90 safety boundary reached. No request sent.');
  const request = { id: randomUUID(), endpoint, params, queryHash: hash(JSON.stringify({ endpoint, params })), createdAt: new Date().toISOString(), reservedCredits: maximumCredits, chargedCredits: null, chargeBasis: 'reserved', status: 'pending' };
  ledger.requests.push(request);
  await writeJson(ledgerFile, ledger);
  const url = new URL(endpoint, 'https://api.twitterapi.io');
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value));
  try {
    const response = await fetch(url, { headers: { 'X-API-Key': key }, signal: AbortSignal.timeout(25000) });
    request.httpStatus = response.status;
    if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}; reserved usage remains counted.`);
    const data = await response.json();
    const count = Array.isArray(data.tweets) ? data.tweets.length : null;
    request.chargedCredits = count === null ? maximumCredits : Math.max(15, count * 15);
    request.chargeBasis = 'published_rate_estimate';
    request.status = 'complete';
    request.returnedCount = count;
    request.responseFile = `provider-responses/${request.id}.json`;
    request.responseHash = hash(JSON.stringify(data));
    await writeJson(path.join(privateDir, request.responseFile), { endpoint, params, receivedAt: new Date().toISOString(), data });
    await writeJson(ledgerFile, ledger);
    return data;
  } catch (error) {
    request.status = 'unknown_charge';
    await writeJson(ledgerFile, ledger);
    throw error;
  }
}

function sqlLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function findOutputValue(value, key) {
  if (!value || typeof value !== 'object') return undefined;
  if (Object.hasOwn(value, key)) return value[key];
  for (const child of Object.values(value)) {
    const found = findOutputValue(child, key);
    if (found !== undefined) return found;
  }
  return undefined;
}

function validateBudgetConfig(config) {
  if (config.authority !== 'supabase' || !/^[a-z0-9]{20}$/.test(config.projectRef) || !Number.isInteger(config.baselineRequests) || config.baselineRequests < 0)
    throw new Error('Provider budget authority configuration is invalid.');
  return config;
}

async function remoteQuery(sql, projectRef) {
  validateBudgetConfig({ authority: 'supabase', projectRef, baselineRequests: 0 });
  await mkdir(privateDir, { recursive: true, mode: 0o700 });
  const file = path.join(privateDir, `budget-query-${randomUUID()}.sql`);
  let handle;
  try {
    handle = await open(file, 'wx', 0o600);
    await handle.writeFile(`${sql}\n`);
    await handle.close();
    handle = null;
    const { stdout } = await execFileAsync('supabase', [
      'db', 'query', '--linked', '--project-ref', projectRef, '--file', file, '--output-format', 'json'
    ], {
      cwd: root,
      env: { ...process.env, DO_NOT_TRACK: '1' },
      encoding: 'utf8',
      timeout: 30000,
      maxBuffer: 1024 * 1024
    });
    return JSON.parse(stdout);
  } catch (error) {
    throw new Error(`Supabase provider budget query failed: ${error.message}`);
  } finally {
    if (handle) await handle.close();
    await unlink(file).catch((error) => { if (error.code !== 'ENOENT') throw error; });
  }
}

async function remoteField(sql, projectRef, field) {
  const output = await remoteQuery(sql, projectRef);
  const value = findOutputValue(output, field);
  if (value === undefined) throw new Error(`Supabase provider budget result omitted ${field}.`);
  return value;
}

async function settleRemoteBudget(projectRef, reservationId, actualCredits, status) {
  const sql = `select public.performance_automation_settle_budget(${sqlLiteral(reservationId)}::uuid, ${actualCredits}, ${sqlLiteral(status)}, null::jsonb) as settled`;
  await remoteQuery(sql, projectRef);
}

async function performRemotePaidRequest(endpoint, params, key, maximumCredits, rawConfig) {
  const config = validateBudgetConfig(rawConfig);
  if (!Number.isInteger(maximumCredits) || maximumCredits < 15) throw new Error('Invalid provider charge reservation.');
  if (!key) throw new Error('TwitterAPI configuration is missing');
  const queryHash = hash(JSON.stringify({ endpoint, params }));
  const reservationId = await remoteField(
    `select public.performance_automation_reserve_budget('twitterapi', ${sqlLiteral(endpoint)}, ${sqlLiteral(queryHash)}, ${maximumCredits}) as reservation_id`,
    config.projectRef,
    'reservation_id'
  );
  if (!/^[0-9a-f-]{36}$/i.test(String(reservationId))) throw new Error('Supabase returned an invalid budget reservation ID.');
  const ledgerFile = path.join(privateDir, 'ledger.json');
  const ledger = await readJson(ledgerFile, { version: 1, limitCredits: 90000, requests: [] });
  const request = {
    id: randomUUID(), reservationId, endpoint, params, queryHash,
    createdAt: new Date().toISOString(), reservedCredits: maximumCredits,
    chargedCredits: null, chargeBasis: 'reserved', status: 'pending'
  };
  ledger.requests.push(request);
  await writeJson(ledgerFile, ledger);
  const url = new URL(endpoint, 'https://api.twitterapi.io');
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value));
  try {
    const response = await fetch(url, { headers: { 'X-API-Key': key }, signal: AbortSignal.timeout(25000) });
    request.httpStatus = response.status;
    if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}; reserved usage remains counted.`);
    const data = await response.json();
    const count = Array.isArray(data.tweets) ? data.tweets.length : null;
    if (count === null) throw new Error('Provider response did not contain a tweet array.');
    const chargedCredits = Math.max(15, count * 15);
    if (chargedCredits > maximumCredits) throw new Error('Provider response exceeds reserved credits.');
    request.chargedCredits = chargedCredits;
    request.chargeBasis = 'published_rate_estimate';
    request.status = 'complete';
    request.returnedCount = count;
    request.responseFile = `provider-responses/${request.id}.json`;
    request.responseHash = hash(JSON.stringify(data));
    await writeJson(path.join(privateDir, request.responseFile), { endpoint, params, receivedAt: new Date().toISOString(), data });
    await writeJson(ledgerFile, ledger);
    await settleRemoteBudget(config.projectRef, reservationId, chargedCredits, 'succeeded');
    return data;
  } catch (error) {
    request.status = 'unknown_charge';
    request.chargedCredits = maximumCredits;
    await writeJson(ledgerFile, ledger);
    await settleRemoteBudget(config.projectRef, reservationId, maximumCredits, 'unknown').catch(() => {});
    throw error;
  }
}

export async function usageSummary() {
  const budgetConfig = await readJson(budgetConfigFile, null);
  if (budgetConfig) {
    const config = validateBudgetConfig(budgetConfig);
    const value = await remoteField(`select json_build_object(
      'requests', ${config.baselineRequests} + (select count(*) from public.performance_automation_budget_ledger where not (provider = 'twitterapi' and endpoint = 'historical' and query_hash = 'seeded-exposure-3771-credits-2026-11-02')),
      'exposureCredits', settled_credits + reserved_credits,
      'estimatedUsd', round(((settled_credits + reserved_credits)::numeric / 100000), 6),
      'confirmedBilling', false,
      'stopLineUsd', 0.9
    ) as usage from public.performance_automation_budget where id = true`, config.projectRef, 'usage');
    return typeof value === 'string' ? JSON.parse(value) : value;
  }
  const ledger = await readJson(path.join(privateDir, 'ledger.json'), { requests: [] });
  const credits = ledger.requests.reduce((sum, request) => sum + (request.chargedCredits ?? request.reservedCredits), 0);
  return { requests: ledger.requests.length, exposureCredits: credits, estimatedUsd: Number((credits / 100000).toFixed(6)), confirmedBilling: false, stopLineUsd: 0.9 };
}
