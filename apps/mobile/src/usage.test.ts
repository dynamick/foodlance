// Node tests for the pure usage helpers: `npm run test:functions` from the repo root.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_QUEUE,
  enqueue,
  isInstallId,
  postUsage,
  pruneQueue,
  sanitizeIds,
  sanitizeQueue,
  usageLocale,
  usageVersion,
  type QueuedEvent,
} from './usage.ts';

const NOW = new Date(2027, 0, 10, 12, 0, 0);

test('enqueue adds local-day events and keeps detail only for dishes', () => {
  let q: QueuedEvent[] = [];
  q = enqueue(q, 'dish_logged', NOW, 'list');
  q = enqueue(q, 'app_open', NOW, 'list');
  assert.deepEqual(q, [
    { name: 'dish_logged', day: '2027-01-10', detail: 'list' },
    { name: 'app_open', day: '2027-01-10' },
  ]);
});

test('a full queue ignores new events instead of dropping old ones', () => {
  const full = Array.from({ length: MAX_QUEUE }, () => ({ name: 'app_open' as const, day: '2027-01-09' }));
  const next = enqueue(full, 'weigh_in', NOW);
  assert.equal(next.length, MAX_QUEUE);
  assert.equal(next[0]?.day, '2027-01-09');
  assert.ok(next.every((e) => e.name === 'app_open'));
});

test('pruneQueue keeps today-7 .. today+1', () => {
  const q: QueuedEvent[] = [
    { name: 'app_open', day: '2027-01-02' },
    { name: 'app_open', day: '2027-01-03' },
    { name: 'app_open', day: '2027-01-11' },
    { name: 'app_open', day: '2027-01-12' },
  ];
  assert.deepEqual(
    pruneQueue(q, NOW).map((e) => e.day),
    ['2027-01-03', '2027-01-11'],
  );
});

test('sanitizeQueue drops unknown names, bad days and stray details', () => {
  const q = sanitizeQueue([
    { name: 'app_open', day: '2027-01-10', extra: 'x' },
    { name: 'dish_logged', day: '2027-01-10', detail: 'candidate' },
    { name: 'app_open', day: '2027-01-10', detail: 'list' },
    { name: 'dish_name', day: '2027-01-10' },
    { name: 'weigh_in', day: 'yesterday' },
    null,
  ]);
  assert.deepEqual(q, [
    { name: 'app_open', day: '2027-01-10' },
    { name: 'dish_logged', day: '2027-01-10', detail: 'candidate' },
  ]);
  assert.deepEqual(sanitizeQueue('nope'), []);
});

test('install ids must be v4 UUIDs', () => {
  assert.ok(isInstallId('3b241101-e2bb-4255-8caf-4136c566a962'));
  assert.ok(!isInstallId('3b241101-e2bb-1255-8caf-4136c566a962'));
  assert.deepEqual(sanitizeIds(['x', '3b241101-e2bb-4255-8caf-4136c566a962']), ['3b241101-e2bb-4255-8caf-4136c566a962']);
});

test('locale and version are reduced to what the server accepts', () => {
  assert.equal(usageLocale('it-IT'), 'it-IT');
  assert.equal(usageLocale('it_it'), 'it-IT');
  assert.equal(usageLocale('zh-Hant-TW'), 'zh-TW');
  assert.equal(usageLocale('en'), 'en');
  assert.equal(usageLocale(undefined), 'und');
  assert.equal(usageLocale('!!'), 'und');
  assert.equal(usageVersion('0.1.0'), '0.1.0');
  assert.equal(usageVersion(34), '34');
  assert.equal(usageVersion('17.2 beta'), '0');
});

test('postUsage sends only the apikey header and maps statuses', async () => {
  const config = { url: 'https://example.supabase.co', publishableKey: 'sb_publishable_test' };
  let seen: { url: string; init: RequestInit } | null = null;
  const reply = (status: number) =>
    (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(null, { status });
    }) as unknown as typeof fetch;

  assert.equal(await postUsage(config, { a: 1 }, reply(204)), 'sent');
  assert.equal(seen!.url, 'https://example.supabase.co/functions/v1/ingest');
  const headers = seen!.init.headers as Record<string, string>;
  assert.equal(headers.apikey, 'sb_publishable_test');
  assert.equal(headers.Authorization, undefined);
  assert.equal(await postUsage(config, {}, reply(400)), 'rejected');
  assert.equal(await postUsage(config, {}, reply(401)), 'failed');
  assert.equal(await postUsage(config, {}, reply(429)), 'failed');
  assert.equal(await postUsage(config, {}, reply(503)), 'failed');
  const boom = (async () => {
    throw new Error('offline');
  }) as unknown as typeof fetch;
  assert.equal(await postUsage(config, {}, boom), 'failed');
});
