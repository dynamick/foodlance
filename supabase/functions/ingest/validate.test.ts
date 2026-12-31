// Run with: npm run test:functions (Node test runner, TypeScript stripped).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { MAX_EVENTS, isAcceptedDay, parseIngest } from './validate.ts';

const today = new Date('2026-12-31T10:00:00Z');
const installId = '3f2b8c1e-9a4d-4c7e-8b1a-2d5e6f708192';
const app = { platform: 'android', version: '1.0.0', os: '15', locale: 'it-IT' };

test('accepts a valid batch and keeps only known fields', () => {
  const r = parseIngest(
    {
      installId,
      app: { ...app, deviceId: 'abc' },
      events: [
        { name: 'app_open', day: '2026-12-31', kcal: 500 },
        { name: 'dish_logged', day: '2026-12-30', detail: 'list', dish: 'Pizza' },
      ],
    },
    today,
  );
  assert.deepEqual(r, {
    ok: true,
    value: {
      kind: 'events',
      installId,
      app,
      events: [
        { name: 'app_open', day: '2026-12-31' },
        { name: 'dish_logged', day: '2026-12-30', detail: 'list' },
      ],
    },
  });
});

test('drops detail on events other than dish_logged', () => {
  const r = parseIngest({ installId, app, events: [{ name: 'weigh_in', day: '2026-12-31', detail: 'list' }] }, today);
  assert.ok(r.ok && r.value.kind === 'events');
  assert.deepEqual(r.value.events, [{ name: 'weigh_in', day: '2026-12-31' }]);
});

test('rejects a bad envelope', () => {
  assert.equal(parseIngest(null, today).ok, false);
  assert.equal(parseIngest({ installId: 'not-a-uuid', app, events: [] }, today).ok, false);
  assert.equal(parseIngest({ installId, app: { ...app, platform: 'web' }, events: [{ name: 'app_open', day: '2026-12-31' }] }, today).ok, false);
  assert.equal(parseIngest({ installId, app, events: [] }, today).ok, false);
  const many = Array.from({ length: MAX_EVENTS + 1 }, () => ({ name: 'app_open', day: '2026-12-31' }));
  assert.deepEqual(parseIngest({ installId, app, events: many }, today), { ok: false, error: 'tooManyEvents' });
});

test('drops unknown events and days outside the window', () => {
  const r = parseIngest(
    {
      installId,
      app,
      events: [
        { name: 'photo_taken', day: '2026-12-31' },
        { name: 'app_open', day: '2026-12-20' },
        { name: 'app_open', day: '2027-01-02' },
      ],
    },
    today,
  );
  assert.deepEqual(r, { ok: false, error: 'noValidEvents' });
});

test('accepts forget requests with only the install id', () => {
  assert.deepEqual(parseIngest({ installId, forget: true }, today), { ok: true, value: { kind: 'forget', installId } });
});

test('day window: today - 7 to today + 1, real calendar days only', () => {
  assert.equal(isAcceptedDay('2026-12-24', today), true);
  assert.equal(isAcceptedDay('2026-12-23', today), false);
  assert.equal(isAcceptedDay('2027-01-01', today), true);
  assert.equal(isAcceptedDay('2027-01-02', today), false);
  assert.equal(isAcceptedDay('2026-02-30', today), false);
  assert.equal(isAcceptedDay('31/12/2026', today), false);
});
