import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PLATFORM_CONFIG,
  normalizeLoadedPlatformConfig,
  PLATFORM_CONFIG_BOUNDS,
  sanitizePlatformConfigDraft,
} from './platformConfigService';

test('sanitizePlatformConfigDraft enforces blueprint bounds and trims text fields', () => {
  const result = sanitizePlatformConfigDraft(
    {
      referralEnabled: false,
      pointsPerReferral: 999999,
      bonusUsdtPerReferral: -25,
      redeemPointsCost: 10,
      redeemBonusUsdt: 8000,
      referralPromoText: '  ' + 'A'.repeat(400) + '  ',
      offerActive: true,
      planName: '   ',
      billingCycleLabel: 'Y'.repeat(80),
      regularPriceUsd: 150.567,
      offerPriceUsd: -12,
      offerBadge: 'B'.repeat(100),
      offerDescription: 'D'.repeat(800),
      paymentInstructions: 'P'.repeat(800),
      paymentContact: 'C'.repeat(250),
    },
    '  admin@auvyq.io  '
  );

  assert.equal(result.configId, 'main');
  assert.equal(result.referralEnabled, false);
  assert.equal(result.pointsPerReferral, PLATFORM_CONFIG_BOUNDS.pointsPerReferral.max);
  assert.equal(result.bonusUsdtPerReferral, PLATFORM_CONFIG_BOUNDS.bonusUsdtPerReferral.min);
  assert.equal(result.redeemPointsCost, PLATFORM_CONFIG_BOUNDS.redeemPointsCost.min);
  assert.equal(result.redeemBonusUsdt, PLATFORM_CONFIG_BOUNDS.redeemBonusUsdt.max);
  assert.equal(result.referralPromoText.length, PLATFORM_CONFIG_BOUNDS.referralPromoTextMaxLen);
  assert.equal(result.planName, DEFAULT_PLATFORM_CONFIG.planName);
  assert.equal(result.billingCycleLabel.length, PLATFORM_CONFIG_BOUNDS.billingCycleLabelMaxLen);
  assert.equal(result.regularPriceUsd, 150.57);
  assert.equal(result.offerPriceUsd, 0);
  assert.equal(result.offerBadge.length, PLATFORM_CONFIG_BOUNDS.offerBadgeMaxLen);
  assert.equal(result.offerDescription.length, PLATFORM_CONFIG_BOUNDS.offerDescriptionMaxLen);
  assert.equal(result.paymentInstructions.length, PLATFORM_CONFIG_BOUNDS.paymentInstructionsMaxLen);
  assert.equal(result.paymentContact.length, PLATFORM_CONFIG_BOUNDS.paymentContactMaxLen);
  assert.equal(result.updatedByEmail, 'admin@auvyq.io');
});

test('normalizeLoadedPlatformConfig merges partial snapshots cleanly with defaults', () => {
  const loaded = normalizeLoadedPlatformConfig({
    pointsPerReferral: 400,
    offerPriceUsd: 39,
    planName: 'VIP Pro Bots',
  });

  assert.equal(loaded.configId, 'main');
  assert.equal(loaded.pointsPerReferral, 400);
  assert.equal(loaded.offerPriceUsd, 39);
  assert.equal(loaded.planName, 'VIP Pro Bots');
  assert.equal(loaded.redeemPointsCost, DEFAULT_PLATFORM_CONFIG.redeemPointsCost);
  assert.equal(loaded.paymentContact, DEFAULT_PLATFORM_CONFIG.paymentContact);
});
