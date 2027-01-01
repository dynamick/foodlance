// Node tests for the admin panel data: `npm run test:functions` from the repo root.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  authorLabel,
  barScale,
  eventTotals,
  formatCount,
  formatSum,
  parseAdminStats,
  parseFlagHistory,
  parseFlags,
  recognitionRate,
  shortDay,
} from './panelData.ts';

const RAW = {
  generated_at: '2027-01-02T10:00:00Z',
  active: { day: null, week: 12, month: 40 },
  installs_total: 55,
  daily: [
    { day: '2027-01-02', active: 9, new: null, events: { app_open: 9, dish_logged: 20 }, recognition: { recognized: 15, list: 5 } },
    { day: '2027-01-01', active: null, new: 5, events: { app_open: null }, recognition: {} },
    { nope: true },
  ],
  retention: { d1: { cohort: 20, returned_pct: 45 }, d7: { cohort: null, returned_pct: null }, d30: 'x' },
  platforms: { android: 30, ios: null },
  versions: { '0.1.0': 40 },
};

test('admin_stats is parsed defensively and sorted by day', () => {
  const s = parseAdminStats(RAW);
  assert.equal(s.active.day, null);
  assert.equal(s.active.week, 12);
  assert.deepEqual(
    s.daily.map((d) => d.day),
    ['2027-01-01', '2027-01-02'],
  );
  assert.equal(s.daily[0]?.newInstalls, 5);
  assert.deepEqual(s.retention.d1, { cohort: 20, returnedPct: 45 });
  assert.deepEqual(s.retention.d30, { cohort: null, returnedPct: null });
  assert.deepEqual(s.platforms, { android: 30, ios: null });
  const empty = parseAdminStats('garbage');
  assert.deepEqual(empty.daily, []);
  assert.equal(empty.installsTotal, null);
});

test('hidden counts read as "meno di 5" and make sums lower bounds', () => {
  assert.equal(formatCount(null), 'meno di 5');
  assert.equal(formatCount(1234), '1.234');
  assert.equal(formatSum([3, null]), 'almeno 3');
  assert.equal(formatSum([null, null]), 'meno di 5 al giorno');
  assert.equal(formatSum([2, 3]), '5');
  const totals = eventTotals(parseAdminStats(RAW).daily);
  assert.deepEqual(totals.app_open, { total: 9, partial: true });
  assert.deepEqual(totals.dish_logged, { total: 20, partial: false });
});

test('recognition rate needs every part visible', () => {
  const s = parseAdminStats(RAW);
  assert.equal(recognitionRate(s.daily), 75);
  assert.equal(recognitionRate([]), null);
  assert.equal(
    recognitionRate([{ day: 'x', active: 1, newInstalls: 1, events: {}, recognition: { recognized: 9, list: null } }]),
    null,
  );
});

test('bars scale to the max and keep hidden days apart', () => {
  assert.deepEqual(barScale([5, 10, null]), [
    { ratio: 0.5, hidden: false },
    { ratio: 1, hidden: false },
    { ratio: 0, hidden: true },
  ]);
  assert.deepEqual(barScale([]), []);
});

test('flags and history drop malformed rows; authors are never shown as ids', () => {
  const flags = parseFlags([
    { key: 'b_flag', enabled: true, description: 'B', updated_at: '2027-01-01T00:00:00Z', updated_by: 'u1' },
    { key: 'a_flag', enabled: 'yes' },
    { key: 'a_ok', enabled: false },
  ]);
  assert.deepEqual(
    flags.map((f) => f.key),
    ['a_ok', 'b_flag'],
  );
  const history = parseFlagHistory([
    { flag_key: 'ads_banner', old_enabled: false, new_enabled: true, changed_by: 'u1', changed_at: '2027-01-01T10:00:00Z' },
    { flag_key: 'ads_banner', new_enabled: 'on', changed_at: 'x' },
  ]);
  assert.equal(history.length, 1);
  assert.equal(authorLabel('u1', 'u1'), 'tu');
  assert.equal(authorLabel('u2', 'u1'), 'un altro admin');
  assert.equal(authorLabel(null, 'u1'), 'sistema');
  assert.equal(shortDay('2027-01-02'), '2 gen');
});
