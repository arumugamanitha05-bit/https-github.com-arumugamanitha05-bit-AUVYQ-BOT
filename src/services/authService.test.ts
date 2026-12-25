import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  computeEmailLockKey,
  evaluateEmailApprovalEligibility,
  isFirebasePopupAssertionError,
  normalizeEmailAddress,
  parseAuthError,
  selectPrimaryUserForEmail,
} from './authService';
import { EmailRegistrationLockRecord, FirebaseUserAccount } from '../types/trading';

function makeUser(overrides: Partial<FirebaseUserAccount> & { uid: string; email: string }): FirebaseUserAccount {
  return {
    displayName: 'Trader',
    emailVerified: true,
    authProvider: 'google',
    role: 'USER',
    accountStatus: 'PENDING_APPROVAL',
    statusReason: '',
    referralCode: 'AUV-12345',
    referredByCode: '',
    referralPoints: 0,
    paperBalance: 25000,
    demoBalance: 0,
    liveBalance: 0,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

test('normalizeEmailAddress & computeEmailLockKey match canonical SHA-256 lower-trimmed hash', async () => {
  assert.equal(normalizeEmailAddress('  Trader.One@Example.COM '), 'trader.one@example.com');
  const expected = createHash('sha256').update('trader.one@example.com', 'utf8').digest('hex').toLowerCase();
  const actual = await computeEmailLockKey('  Trader.One@Example.COM ');
  assert.equal(actual, expected);
  assert.match(actual, /^[a-f0-9]{64}$/);
});

test('selectPrimaryUserForEmail prioritizes APPROVED > non-BLOCKED > earliest registration', () => {
  const newerApproved = makeUser({
    uid: 'uid_b',
    email: 'same@example.com',
    accountStatus: 'APPROVED',
    createdAt: '2026-12-05T10:00:00.000Z',
  });
  const olderPending = makeUser({
    uid: 'uid_a',
    email: 'same@example.com',
    accountStatus: 'PENDING_APPROVAL',
    createdAt: '2026-12-01T10:00:00.000Z',
  });
  const oldestBlocked = makeUser({
    uid: 'uid_c',
    email: 'same@example.com',
    accountStatus: 'BLOCKED',
    createdAt: '2026-11-20T10:00:00.000Z',
  });

  assert.equal(selectPrimaryUserForEmail([oldestBlocked, olderPending, newerApproved])?.uid, 'uid_b');
  assert.equal(selectPrimaryUserForEmail([oldestBlocked, olderPending])?.uid, 'uid_a');
});

test('evaluateEmailApprovalEligibility allows only one approval per email and locks duplicates & DELETED tombstones', () => {
  const primaryPending = makeUser({
    uid: 'uid_p1',
    email: 'Alpha@Example.com',
    accountStatus: 'PENDING_APPROVAL',
    createdAt: '2026-12-01T10:00:00.000Z',
  });
  const duplicatePending = makeUser({
    uid: 'uid_p2',
    email: 'alpha@example.com',
    accountStatus: 'PENDING_APPROVAL',
    createdAt: '2026-12-02T10:00:00.000Z',
  });
  const singleApproved = makeUser({
    uid: 'uid_b1',
    email: 'beta@example.com',
    accountStatus: 'APPROVED',
    createdAt: '2026-12-01T10:00:00.000Z',
  });
  const rogueSecondBeta = makeUser({
    uid: 'uid_b2',
    email: 'beta@example.com',
    accountStatus: 'PENDING_APPROVAL',
    createdAt: '2026-12-03T10:00:00.000Z',
  });
  const orphanWithDeletedLock = makeUser({
    uid: 'uid_g2',
    email: 'gamma@example.com',
    accountStatus: 'PENDING_APPROVAL',
    createdAt: '2026-12-04T10:00:00.000Z',
  });
  const cleanUser = makeUser({
    uid: 'uid_d1',
    email: 'delta@example.com',
    accountStatus: 'PENDING_APPROVAL',
  });

  const locks: EmailRegistrationLockRecord[] = [
    {
      emailKey: createHash('sha256').update('gamma@example.com').digest('hex'),
      normalizedEmail: 'gamma@example.com',
      ownerUid: 'uid_g1_deleted',
      approvedUid: 'uid_g1_deleted',
      accountStatus: 'DELETED',
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ];

  const decisions = evaluateEmailApprovalEligibility(
    [primaryPending, duplicatePending, singleApproved, rogueSecondBeta, orphanWithDeletedLock, cleanUser],
    locks
  );

  assert.equal(decisions.uid_p1.allowedToApprove, true);
  assert.equal(decisions.uid_p1.isPrimaryRegistration, true);
  assert.equal(decisions.uid_p1.duplicateCount, 2);

  assert.equal(decisions.uid_p2.allowedToApprove, false);
  assert.equal(decisions.uid_p2.isPrimaryRegistration, false);

  assert.equal(decisions.uid_b1.allowedToApprove, true);
  assert.equal(decisions.uid_b2.allowedToApprove, false);
  assert.equal(decisions.uid_b2.approvedElsewhereUid, 'uid_b1');

  assert.equal(decisions.uid_g2.allowedToApprove, false);
  assert.equal(decisions.uid_d1.allowedToApprove, true);
});

test('isFirebasePopupAssertionError matches only the Firebase Auth pending-promise popup assertion', () => {
  assert.equal(
    isFirebasePopupAssertionError(new Error('INTERNAL ASSERTION FAILED: Pending promise was never set')),
    true
  );
  assert.equal(
    isFirebasePopupAssertionError('@firebase/auth: Auth (13.3.0): INTERNAL ASSERTION FAILED: Pending promise was never set'),
    true
  );
  assert.equal(isFirebasePopupAssertionError(new Error('Network request failed')), false);
  assert.equal(isFirebasePopupAssertionError({ code: 'auth/popup-closed-by-user', message: 'Closed' }), false);
  assert.equal(isFirebasePopupAssertionError(null), false);
});

test('parseAuthError maps popup cancellation, blocked popup, storage errors, and assertion race to clean messages', () => {
  const assertion = parseAuthError(new Error('INTERNAL ASSERTION FAILED: Pending promise was never set'));
  assert.equal(assertion.code, 'auth/cancelled-popup-request');
  assert.doesNotMatch(assertion.message, /INTERNAL ASSERTION/i);

  const cancelled = parseAuthError({ code: 'auth/cancelled-popup-request', message: 'raw' });
  assert.equal(cancelled.code, 'auth/cancelled-popup-request');
  assert.match(cancelled.message, /Continue with Google/i);

  const blocked = parseAuthError({ code: 'auth/popup-blocked', message: 'raw' });
  assert.equal(blocked.code, 'auth/popup-blocked');
  assert.match(blocked.message, /Allow popups/i);

  const storage = parseAuthError({ code: 'auth/web-storage-unsupported', message: 'raw' });
  assert.equal(storage.code, 'auth/web-storage-unsupported');
  assert.match(storage.message, /storage/i);
});

