// Node tests for the admin sign-in steps: `npm run test:functions` from the repo root.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_SESSION_MAX_MS,
  groupSecret,
  isSessionTooOld,
  nextAdminStep,
  normalizeTotpCode,
  staleTotp,
} from './adminFlow.ts';

const verified = { id: 'a', factorType: 'totp', status: 'verified' };
const pending = { id: 'b', factorType: 'totp', status: 'unverified' };

test('no session → sign in; aal2 → ready', () => {
  assert.equal(nextAdminStep(false, null, [verified]), 'signedOut');
  assert.equal(nextAdminStep(true, 'aal2', [verified]), 'ready');
});

test('aal1 asks the code when a factor is verified, otherwise enrolment', () => {
  assert.equal(nextAdminStep(true, 'aal1', [verified]), 'verify');
  assert.equal(nextAdminStep(true, 'aal1', [pending]), 'enroll');
  assert.equal(nextAdminStep(true, 'aal1', []), 'enroll');
  assert.deepEqual(staleTotp([verified, pending]), [pending]);
});

test('sessions expire after the limit, and a missing or future time counts as expired', () => {
  const now = 1_800_000_000_000;
  assert.equal(isSessionTooOld(now - 1000, now), false);
  assert.equal(isSessionTooOld(now - ADMIN_SESSION_MAX_MS - 1, now), true);
  assert.equal(isSessionTooOld(null, now), true);
  assert.equal(isSessionTooOld(Number.NaN, now), true);
  assert.equal(isSessionTooOld(now + 60_000, now), true);
});

test('codes are six digits, spaces allowed', () => {
  assert.equal(normalizeTotpCode('123 456'), '123456');
  assert.equal(normalizeTotpCode('12345'), null);
  assert.equal(normalizeTotpCode('12a456'), null);
  assert.equal(groupSecret('ABCDEFGHIJ'), 'ABCD EFGH IJ');
});
