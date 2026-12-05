import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Unsubscribe,
} from 'firebase/firestore';
import { PlatformProgramConfig } from '../types/trading';
import {
  db,
  handleFirestoreError,
  isFirestoreTransientNetworkError,
  OperationType,
} from './firebase';

const PLATFORM_CONFIG_COLLECTION = 'platformConfig';
const MAIN_CONFIG_ID = 'main';

export const PLATFORM_CONFIG_BOUNDS = {
  pointsPerReferral: { min: 0, max: 5000 },
  bonusUsdtPerReferral: { min: 0, max: 1000 },
  redeemPointsCost: { min: 50, max: 100000 },
  redeemBonusUsdt: { min: 1, max: 5000 },
  regularPriceUsd: { min: 0, max: 100000 },
  offerPriceUsd: { min: 0, max: 100000 },
  referralPromoTextMaxLen: 300,
  planNameMaxLen: 100,
  billingCycleLabelMaxLen: 40,
  offerBadgeMaxLen: 60,
  offerDescriptionMaxLen: 600,
  paymentInstructionsMaxLen: 600,
  paymentContactMaxLen: 160,
  copyTradeProfitSplitMaxLen: 30,
  updatedByEmailMaxLen: 160,
  updatedAtIsoMaxLen: 64,
} as const;

export const DEFAULT_PLATFORM_CONFIG: PlatformProgramConfig = {
  configId: 'main',
  referralEnabled: true,
  pointsPerReferral: 250,
  bonusUsdtPerReferral: 25,
  redeemPointsCost: 500,
  redeemBonusUsdt: 50,
  referralPromoText:
    'Invite friends and earn bonus points + trading balance upon verified signup.',
  offerActive: true,
  planName: 'AUVYQ Full Premium Plan',
  billingCycleLabel: 'Monthly Access',
  regularPriceUsd: 99,
  offerPriceUsd: 49,
  offerBadge: '50% LAUNCH OFFER',
  offerDescription:
    'Full access to Spot & Futures Algorithmic Bots, Auto Scanner, Copy Trading & AI Copilot.',
  paymentInstructions:
    'Send USDT (TRC20 / Binance Pay) and share your payment screenshot & registered email with Admin for instant approval.',
  paymentContact: 'arumugamanitha05@gmail.com',
  copyTradeProfitSplit: '20:80',
  updatedByEmail: 'arumugamanitha05@gmail.com',
  updatedAtIso: '2026-11-28T00:00:00.000Z',
};

function clampNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
  roundInt: boolean = false
): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.max(min, Math.min(max, num));
  return roundInt ? Math.round(clamped) : Number(clamped.toFixed(2));
}

function clampString(
  value: unknown,
  fallback: string,
  maxLen: number,
  requireNonEmpty: boolean = false
): string {
  const str = typeof value === 'string' ? value.trim() : '';
  if (requireNonEmpty && str.length === 0) {
    return fallback.slice(0, maxLen);
  }
  return str.slice(0, maxLen);
}

export function sanitizePlatformConfigDraft(
  input: Partial<PlatformProgramConfig>,
  actorEmail: string
): PlatformProgramConfig {
  const cleanEmail = clampString(
    actorEmail,
    DEFAULT_PLATFORM_CONFIG.updatedByEmail,
    PLATFORM_CONFIG_BOUNDS.updatedByEmailMaxLen,
    true
  );
  const safeEmail =
    cleanEmail.length >= 3 ? cleanEmail : DEFAULT_PLATFORM_CONFIG.updatedByEmail;

  const nowIso = new Date().toISOString().slice(0, PLATFORM_CONFIG_BOUNDS.updatedAtIsoMaxLen);

  return {
    configId: 'main',
    referralEnabled:
      typeof input.referralEnabled === 'boolean'
        ? input.referralEnabled
        : DEFAULT_PLATFORM_CONFIG.referralEnabled,
    pointsPerReferral: clampNumber(
      input.pointsPerReferral,
      DEFAULT_PLATFORM_CONFIG.pointsPerReferral,
      PLATFORM_CONFIG_BOUNDS.pointsPerReferral.min,
      PLATFORM_CONFIG_BOUNDS.pointsPerReferral.max,
      true
    ),
    bonusUsdtPerReferral: clampNumber(
      input.bonusUsdtPerReferral,
      DEFAULT_PLATFORM_CONFIG.bonusUsdtPerReferral,
      PLATFORM_CONFIG_BOUNDS.bonusUsdtPerReferral.min,
      PLATFORM_CONFIG_BOUNDS.bonusUsdtPerReferral.max,
      false
    ),
    redeemPointsCost: clampNumber(
      input.redeemPointsCost,
      DEFAULT_PLATFORM_CONFIG.redeemPointsCost,
      PLATFORM_CONFIG_BOUNDS.redeemPointsCost.min,
      PLATFORM_CONFIG_BOUNDS.redeemPointsCost.max,
      true
    ),
    redeemBonusUsdt: clampNumber(
      input.redeemBonusUsdt,
      DEFAULT_PLATFORM_CONFIG.redeemBonusUsdt,
      PLATFORM_CONFIG_BOUNDS.redeemBonusUsdt.min,
      PLATFORM_CONFIG_BOUNDS.redeemBonusUsdt.max,
      false
    ),
    referralPromoText: clampString(
      input.referralPromoText,
      '',
      PLATFORM_CONFIG_BOUNDS.referralPromoTextMaxLen,
      false
    ),
    offerActive:
      typeof input.offerActive === 'boolean'
        ? input.offerActive
        : DEFAULT_PLATFORM_CONFIG.offerActive,
    planName: clampString(
      input.planName,
      DEFAULT_PLATFORM_CONFIG.planName,
      PLATFORM_CONFIG_BOUNDS.planNameMaxLen,
      true
    ),
    billingCycleLabel: clampString(
      input.billingCycleLabel,
      DEFAULT_PLATFORM_CONFIG.billingCycleLabel,
      PLATFORM_CONFIG_BOUNDS.billingCycleLabelMaxLen,
      true
    ),
    regularPriceUsd: clampNumber(
      input.regularPriceUsd,
      DEFAULT_PLATFORM_CONFIG.regularPriceUsd,
      PLATFORM_CONFIG_BOUNDS.regularPriceUsd.min,
      PLATFORM_CONFIG_BOUNDS.regularPriceUsd.max,
      false
    ),
    offerPriceUsd: clampNumber(
      input.offerPriceUsd,
      DEFAULT_PLATFORM_CONFIG.offerPriceUsd,
      PLATFORM_CONFIG_BOUNDS.offerPriceUsd.min,
      PLATFORM_CONFIG_BOUNDS.offerPriceUsd.max,
      false
    ),
    offerBadge: clampString(
      input.offerBadge,
      '',
      PLATFORM_CONFIG_BOUNDS.offerBadgeMaxLen,
      false
    ),
    offerDescription: clampString(
      input.offerDescription,
      '',
      PLATFORM_CONFIG_BOUNDS.offerDescriptionMaxLen,
      false
    ),
    paymentInstructions: clampString(
      input.paymentInstructions,
      '',
      PLATFORM_CONFIG_BOUNDS.paymentInstructionsMaxLen,
      false
    ),
    paymentContact: clampString(
      input.paymentContact,
      '',
      PLATFORM_CONFIG_BOUNDS.paymentContactMaxLen,
      false
    ),
    copyTradeProfitSplit: clampString(
      input.copyTradeProfitSplit,
      DEFAULT_PLATFORM_CONFIG.copyTradeProfitSplit,
      PLATFORM_CONFIG_BOUNDS.copyTradeProfitSplitMaxLen,
      true
    ),
    updatedByEmail: safeEmail,
    updatedAtIso: nowIso,
  };
}

export function normalizeLoadedPlatformConfig(
  raw: Partial<PlatformProgramConfig> | null | undefined
): PlatformProgramConfig {
  if (!raw) return { ...DEFAULT_PLATFORM_CONFIG };
  return {
    ...DEFAULT_PLATFORM_CONFIG,
    ...raw,
    configId: 'main',
    referralEnabled:
      typeof raw.referralEnabled === 'boolean'
        ? raw.referralEnabled
        : DEFAULT_PLATFORM_CONFIG.referralEnabled,
    pointsPerReferral: clampNumber(
      raw.pointsPerReferral,
      DEFAULT_PLATFORM_CONFIG.pointsPerReferral,
      PLATFORM_CONFIG_BOUNDS.pointsPerReferral.min,
      PLATFORM_CONFIG_BOUNDS.pointsPerReferral.max,
      true
    ),
    bonusUsdtPerReferral: clampNumber(
      raw.bonusUsdtPerReferral,
      DEFAULT_PLATFORM_CONFIG.bonusUsdtPerReferral,
      PLATFORM_CONFIG_BOUNDS.bonusUsdtPerReferral.min,
      PLATFORM_CONFIG_BOUNDS.bonusUsdtPerReferral.max,
      false
    ),
    redeemPointsCost: clampNumber(
      raw.redeemPointsCost,
      DEFAULT_PLATFORM_CONFIG.redeemPointsCost,
      PLATFORM_CONFIG_BOUNDS.redeemPointsCost.min,
      PLATFORM_CONFIG_BOUNDS.redeemPointsCost.max,
      true
    ),
    redeemBonusUsdt: clampNumber(
      raw.redeemBonusUsdt,
      DEFAULT_PLATFORM_CONFIG.redeemBonusUsdt,
      PLATFORM_CONFIG_BOUNDS.redeemBonusUsdt.min,
      PLATFORM_CONFIG_BOUNDS.redeemBonusUsdt.max,
      false
    ),
    offerActive:
      typeof raw.offerActive === 'boolean'
        ? raw.offerActive
        : DEFAULT_PLATFORM_CONFIG.offerActive,
    regularPriceUsd: clampNumber(
      raw.regularPriceUsd,
      DEFAULT_PLATFORM_CONFIG.regularPriceUsd,
      PLATFORM_CONFIG_BOUNDS.regularPriceUsd.min,
      PLATFORM_CONFIG_BOUNDS.regularPriceUsd.max,
      false
    ),
    offerPriceUsd: clampNumber(
      raw.offerPriceUsd,
      DEFAULT_PLATFORM_CONFIG.offerPriceUsd,
      PLATFORM_CONFIG_BOUNDS.offerPriceUsd.min,
      PLATFORM_CONFIG_BOUNDS.offerPriceUsd.max,
      false
    ),
    copyTradeProfitSplit: clampString(
      raw.copyTradeProfitSplit,
      DEFAULT_PLATFORM_CONFIG.copyTradeProfitSplit,
      PLATFORM_CONFIG_BOUNDS.copyTradeProfitSplitMaxLen,
      true
    ),
  };
}

export async function getPlatformConfigOnce(): Promise<PlatformProgramConfig> {
  const path = `${PLATFORM_CONFIG_COLLECTION}/${MAIN_CONFIG_ID}`;
  try {
    const snap = await getDoc(doc(db, PLATFORM_CONFIG_COLLECTION, MAIN_CONFIG_ID));
    if (!snap.exists()) {
      return { ...DEFAULT_PLATFORM_CONFIG };
    }
    return normalizeLoadedPlatformConfig(snap.data() as Partial<PlatformProgramConfig>);
  } catch (error) {
    if (isFirestoreTransientNetworkError(error)) {
      return { ...DEFAULT_PLATFORM_CONFIG };
    }
    try {
      handleFirestoreError(error, OperationType.GET, path);
    } catch {
      return { ...DEFAULT_PLATFORM_CONFIG };
    }
  }
}

export function subscribeToPlatformConfig(
  onData: (config: PlatformProgramConfig) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const path = `${PLATFORM_CONFIG_COLLECTION}/${MAIN_CONFIG_ID}`;
  return onSnapshot(
    doc(db, PLATFORM_CONFIG_COLLECTION, MAIN_CONFIG_ID),
    (snap) => {
      if (!snap.exists()) {
        onData({ ...DEFAULT_PLATFORM_CONFIG });
        return;
      }
      onData(normalizeLoadedPlatformConfig(snap.data() as Partial<PlatformProgramConfig>));
    },
    (error) => {
      if (isFirestoreTransientNetworkError(error)) {
        onData({ ...DEFAULT_PLATFORM_CONFIG });
        return;
      }
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        if (onError) onError(wrapped as Error);
      }
    }
  );
}

export async function savePlatformConfig(
  configDraft: Partial<PlatformProgramConfig>,
  actorEmail: string
): Promise<PlatformProgramConfig> {
  const sanitized = sanitizePlatformConfigDraft(configDraft, actorEmail);
  const path = `${PLATFORM_CONFIG_COLLECTION}/${MAIN_CONFIG_ID}`;
  try {
    await setDoc(doc(db, PLATFORM_CONFIG_COLLECTION, MAIN_CONFIG_ID), {
      configId: 'main',
      referralEnabled: sanitized.referralEnabled,
      pointsPerReferral: sanitized.pointsPerReferral,
      bonusUsdtPerReferral: sanitized.bonusUsdtPerReferral,
      redeemPointsCost: sanitized.redeemPointsCost,
      redeemBonusUsdt: sanitized.redeemBonusUsdt,
      referralPromoText: sanitized.referralPromoText,
      offerActive: sanitized.offerActive,
      planName: sanitized.planName,
      billingCycleLabel: sanitized.billingCycleLabel,
      regularPriceUsd: sanitized.regularPriceUsd,
      offerPriceUsd: sanitized.offerPriceUsd,
      offerBadge: sanitized.offerBadge,
      offerDescription: sanitized.offerDescription,
      paymentInstructions: sanitized.paymentInstructions,
      paymentContact: sanitized.paymentContact,
      copyTradeProfitSplit: sanitized.copyTradeProfitSplit,
      updatedByEmail: sanitized.updatedByEmail,
      updatedAtIso: sanitized.updatedAtIso,
      updatedAt: serverTimestamp(),
    });
    return sanitized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
