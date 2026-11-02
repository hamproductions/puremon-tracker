import path from 'node:path';
import { args, hash, privateDir, readJson, withLock, writeJson } from './state.mjs';

const options = args();
const allowedOptions = new Set(['apply', 'max-retries', 'now']);
for (const option of Object.keys(options)) {
  if (!allowedOptions.has(option)) throw new Error(`Unsupported option: --${option}`);
}

const apply = options.apply === true;
const maxRetries = Number(options['max-retries'] ?? 2);
const now = options.now ? new Date(options.now) : new Date();
const eventsFile = path.join(privateDir, 'discovery/events.json');
const planFile = path.join(privateDir, 'jobs.json');
const retryDelaysHours = [24, 72];

function normalize(value) {
  return String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('ja-JP');
}

function eventStatus(event) {
  const status = normalize(event.status ?? event.eventStatus ?? event.cancelStatus);
  if (event.cancelled === true || /cancelled|canceled|中止|キャンセル/.test(status) || /中止|キャンセル/.test(normalize(event.title))) {
    return 'cancelled';
  }
  if (event.postponed === true || /postponed|延期/.test(status) || /延期/.test(normalize(event.title))) {
    return 'postponed';
  }
  if (/rescheduled|日程変更|振替/.test(status)) return 'rescheduled';
  return 'scheduled';
}

function fingerprint(event, status) {
  return hash(JSON.stringify({
    id: String(event.id),
    title: normalize(event.title),
    date: event.date ?? null,
    venue: normalize(event.venue),
    doorsTime: event.doorsTime ?? null,
    startTime: event.startTime ?? null,
    endTime: event.endTime ?? null,
    endDate: event.endDate ?? null,
    overnight: event.overnight === true,
    status,
    detailUrl: event.detailUrl ?? null,
    officialUrl: event.officialUrl ?? null
  }));
}

function parseDate(value) {
  const match = String(value ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date;
}

function parseTime(value) {
  const match = String(value ?? '').match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute, total: hour * 60 + minute };
}

function jstIso(date, time) {
  return new Date(Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    time.hour - 9,
    time.minute
  )).toISOString();
}

function nextDate(date, days = 1) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));
}

function dueTime(event) {
  const eventDate = parseDate(event.date);
  if (!eventDate) return { status: 'review_needed', reason: 'Event date is missing or invalid.' };

  const startValue = event.startTime ?? event.startsAt;
  const endValue = event.endTime ?? event.endsAt;
  const start = parseTime(startValue);
  const end = parseTime(endValue);
  if ((startValue != null && startValue !== '' && !start) || (endValue != null && endValue !== '' && !end)) {
    return { status: 'review_needed', reason: 'Event start or end time is invalid.' };
  }
  if (!end && start && start.total >= 22 * 60) {
    return { status: 'review_needed', reason: 'Late start with no known end time; overnight timing is ambiguous.' };
  }
  if (!end && event.overnight === true) {
    return { status: 'review_needed', reason: 'Overnight event has no known end time.' };
  }
  if (end && end.total < 7 * 60 && !start && !event.endDate) {
    return { status: 'review_needed', reason: 'Early end time has no start or end date to establish overnight timing.' };
  }

  let endDate = event.endDate ? parseDate(event.endDate) : eventDate;
  if (!endDate) return { status: 'review_needed', reason: 'Event end date is invalid.' };
  if (endDate < eventDate || (event.endDate && endDate.getTime() === eventDate.getTime() && start && end && end.total <= start.total)) {
    return { status: 'review_needed', reason: 'Event end precedes or contradicts its start.' };
  }
  if (!event.endDate && start && end && end.total <= start.total) endDate = nextDate(eventDate);

  const at = end && end.total < 7 * 60 ? endDate : nextDate(endDate);
  return { status: 'pending', dueAtUtc: jstIso(at, { hour: 7, minute: 0 }) };
}

function createDefaultPlan() {
  return {
    version: 1,
    executionEnabled: false,
    dispatchEnabled: false,
    events: {},
    jobs: [],
    outbox: []
  };
}

function validatePlan(plan) {
  if (!plan || plan.version !== 1 || !plan.events || typeof plan.events !== 'object' || Array.isArray(plan.events) || !Array.isArray(plan.jobs) || !Array.isArray(plan.outbox)) {
    throw new Error('Private jobs plan has an unsupported shape; preserve it and inspect before migration.');
  }
  return plan;
}

function addOutbox(plan, item) {
  if (plan.outbox.some((record) => record.deliveryKey === item.deliveryKey)) return false;
  plan.outbox.push(item);
  return true;
}

function planJobs(events, initialPlan) {
  const plan = structuredClone(initialPlan);
  const operations = [];
  const sortedEvents = Object.values(events).sort((left, right) => String(left.id).localeCompare(String(right.id)));

  for (const event of sortedEvents) {
    if (!event?.id) continue;
    const eventId = String(event.id);
    const status = eventStatus(event);
    const nextFingerprint = fingerprint(event, status);
    const previous = plan.events[eventId];
    const changed = !previous || previous.fingerprint !== nextFingerprint;
    const version = previous ? previous.version + Number(changed) : 1;

    if (changed) {
      const terminalStatus = status === 'cancelled' || status === 'postponed' ? 'cancelled' : 'superseded';
      for (const job of plan.jobs) {
        if (job.externalEventId === eventId && job.eventVersion < version && ['pending', 'running', 'review_needed'].includes(job.status)) {
          job.status = terminalStatus;
          job.updatedAt = now.toISOString();
          operations.push({ action: terminalStatus, jobId: job.id, eventId });
        }
      }
      for (const item of plan.outbox) {
        if (item.externalEventId === eventId && item.eventVersion < version && item.status === 'pending') {
          item.status = 'cancelled';
          item.updatedAt = now.toISOString();
        }
      }
    }

    const schedule = dueTime(event);
    plan.events[eventId] = {
      fingerprint: nextFingerprint,
      version,
      status,
      snapshot: {
        id: eventId,
        title: event.title ?? '',
        date: event.date ?? null,
        venue: event.venue ?? null,
        detailUrl: event.detailUrl ?? null
      },
      updatedAt: changed ? now.toISOString() : previous.updatedAt
    };

    if (changed) operations.push({ action: previous ? 'event_version_changed' : 'event_discovered', eventId, version });

    if (status === 'cancelled' || status === 'postponed') {
      const outboxStatus = status === 'cancelled' ? 'cancelled' : 'postponed';
      const deliveryKey = `${eventId}:${version}:setlist:${outboxStatus}`;
      if (addOutbox(plan, {
        deliveryKey,
        externalEventId: eventId,
        eventVersion: version,
        kind: 'setlist',
        status: 'pending',
        action: outboxStatus,
        createdAt: now.toISOString()
      })) operations.push({ action: 'outbox_queued', deliveryKey });
      continue;
    }

    const jobId = `${eventId}:${version}:setlist`;
    if (!plan.jobs.some((job) => job.id === jobId)) {
      const reviewNeeded = schedule.status === 'review_needed';
      plan.jobs.push({
        id: jobId,
        externalEventId: eventId,
        eventVersion: version,
        kind: 'setlist',
        dueAtUtc: reviewNeeded ? null : schedule.dueAtUtc,
        status: reviewNeeded ? 'review_needed' : 'pending',
        reviewReason: reviewNeeded ? schedule.reason : null,
        attempts: 0,
        maxAttempts: maxRetries + 1,
        retryDelaysHours: retryDelaysHours.slice(0, maxRetries),
        leaseUntil: null,
        lastError: '',
        inputHash: nextFingerprint,
        outputRevisionId: null,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString()
      });
      operations.push({ action: reviewNeeded ? 'review_needed' : 'job_queued', jobId, dueAtUtc: schedule.dueAtUtc ?? null });

      const deliveryKey = `${eventId}:${version}:setlist:pending_review`;
      if (addOutbox(plan, {
        deliveryKey,
        externalEventId: eventId,
        eventVersion: version,
        kind: 'setlist',
        status: 'pending',
        action: reviewNeeded ? 'review_needed' : 'pending_review',
        createdAt: now.toISOString()
      })) operations.push({ action: 'outbox_queued', deliveryKey });
    }
  }

  return { plan, operations };
}

async function run() {
  if (!Number.isInteger(maxRetries) || maxRetries < 0 || maxRetries > 2) {
    throw new Error('--max-retries must be 0, 1, or 2.');
  }
  if (!Number.isFinite(now.getTime())) throw new Error('--now must be a valid ISO timestamp.');

  const events = await readJson(eventsFile, null);
  if (!events || typeof events !== 'object' || Array.isArray(events)) {
    throw new Error('No cached Eventernote events found. Run discover.mjs first.');
  }

  const reconcile = async () => {
    const initialPlan = validatePlan(await readJson(planFile, createDefaultPlan()));
    const result = planJobs(events, initialPlan);
    if (apply && result.operations.length) await writeJson(planFile, result.plan);
    return result;
  };
  const { plan, operations } = apply ? await withLock('eventernote-jobs', reconcile) : await reconcile();
  const changedJobs = operations
    .filter((operation) => ['superseded', 'cancelled', 'review_needed'].includes(operation.action))
    .map((operation) => operation.jobId ?? operation.eventId);
  const result = {
    mode: apply ? 'apply-local-plan' : 'dry-run',
    executionEnabled: false,
    dispatchEnabled: false,
    eventsRead: Object.keys(events).length,
    jobs: plan.jobs.length,
    pendingJobs: plan.jobs.filter((job) => job.status === 'pending').length,
    reviewNeededJobs: plan.jobs.filter((job) => job.status === 'review_needed').length,
    outboxItems: plan.outbox.length,
    changes: [...new Set(changedJobs)],
    plannedJobs: plan.jobs.map(({ id, status, dueAtUtc, reviewReason, maxAttempts, retryDelaysHours }) => ({ id, status, dueAtUtc, reviewReason, maxAttempts, retryDelaysHours })),
    planFile: apply ? planFile : undefined
  };

  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

try {
  await run();
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
