import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAdminUsersCsv } from './adminUserDetailsService';
import { FirebaseUserAccount } from '../types/trading';

test('buildAdminUsersCsv formats headers, balances, and safely quotes commas/quotes', () => {
  const users: FirebaseUserAccount[] = [
    {
      uid: 'u_1',
      displayName: 'Arumugan, Pro',
      email: 'trader@example.com',
      emailVerified: true,
      authProvider: 'google',
      role: 'USER',
      accountStatus: 'APPROVED',
      statusReason: 'Verified "Tier 1"',
      referralCode: 'AUV-12345',
      referredByCode: 'AUV-ADMIN',
      referralPoints: 500,
      paperBalance: 25000,
      demoBalance: 32450.25,
      liveBalance: 1200,
      createdAt: null,
      updatedAt: null,
    },
  ];

  const csv = buildAdminUsersCsv(users);
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('UID,Display Name,Email'));
  assert.ok(lines[1].includes('"Arumugan, Pro"'));
  assert.ok(lines[1].includes('25000.00,32450.25,1200.00'));
  assert.ok(lines[1].includes('"Verified ""Tier 1"""'));
});
