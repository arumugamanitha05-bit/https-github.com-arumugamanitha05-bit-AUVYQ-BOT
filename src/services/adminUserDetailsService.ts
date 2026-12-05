import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, isFirestoreTransientNetworkError, OperationType } from './firebase';
import {
  BotModel,
  ExchangeTransferRecord,
  FirebaseUserAccount,
  FirestoreReferralRecord,
  Order,
  PaymentWalletMethod,
} from '../types/trading';

export interface AdminInspectedUserDetails {
  wallets: PaymentWalletMethod[];
  transfers: ExchangeTransferRecord[];
  bots: (BotModel & { uid?: string; createdAt?: unknown; updatedAt?: unknown })[];
  orders: (Order & { uid?: string; createdAt?: unknown; updatedAt?: unknown })[];
  referrals: FirestoreReferralRecord[];
}

function sanitizeUid(raw: string): string {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function extractTimeMs(ts: unknown, fallbackIso?: string): number {
  if (ts && typeof (ts as { toMillis?: unknown }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (fallbackIso) {
    const parsed = Date.parse(fallbackIso);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export async function fetchUserFullDetailsForAdmin(
  targetUid: string
): Promise<AdminInspectedUserDetails> {
  const cleanUid = sanitizeUid(targetUid);
  if (!cleanUid) {
    throw new Error('Invalid user ID.');
  }

  const walletsPath = `users/${cleanUid}/wallets`;
  const transfersPath = `users/${cleanUid}/transfers`;
  const botsPath = `users/${cleanUid}/tradingBots`;
  const ordersPath = `users/${cleanUid}/tradingOrders`;
  const referralsPath = 'referrals';

  const fetchCollection = async <T>(
    qRef: ReturnType<typeof query>,
    opPath: string
  ): Promise<T[]> => {
    try {
      const snap = await getDocs(qRef);
      const rows: T[] = [];
      snap.forEach((d) => rows.push(d.data() as T));
      return rows;
    } catch (error) {
      if (isFirestoreTransientNetworkError(error)) {
        return [];
      }
      handleFirestoreError(error, OperationType.LIST, opPath);
    }
  };

  const [wallets, transfers, bots, orders, referrals] = await Promise.all([
    fetchCollection<PaymentWalletMethod>(
      query(collection(db, 'users', cleanUid, 'wallets'), limit(30)),
      walletsPath
    ),
    fetchCollection<ExchangeTransferRecord>(
      query(collection(db, 'users', cleanUid, 'transfers'), limit(50)),
      transfersPath
    ),
    fetchCollection<BotModel & { uid?: string; createdAt?: unknown; updatedAt?: unknown }>(
      query(collection(db, 'users', cleanUid, 'tradingBots'), limit(60)),
      botsPath
    ),
    fetchCollection<Order & { uid?: string; createdAt?: unknown; updatedAt?: unknown }>(
      query(collection(db, 'users', cleanUid, 'tradingOrders'), limit(80)),
      ordersPath
    ),
    fetchCollection<FirestoreReferralRecord>(
      query(collection(db, 'referrals'), where('referrerUid', '==', cleanUid), limit(50)),
      referralsPath
    ),
  ]);

  transfers.sort((a, b) => extractTimeMs(b.createdAt) - extractTimeMs(a.createdAt));
  orders.sort(
    (a, b) =>
      extractTimeMs(b.createdAt, b.timestamp) - extractTimeMs(a.createdAt, a.timestamp)
  );
  bots.sort((a, b) => extractTimeMs(b.updatedAt) - extractTimeMs(a.updatedAt));
  referrals.sort((a, b) => extractTimeMs(b.createdAt) - extractTimeMs(a.createdAt));

  return { wallets, transfers, bots, orders, referrals };
}

export async function adminUpdateUserBalances(params: {
  targetUid: string;
  paperBalance: number;
  demoBalance: number;
  liveBalance: number;
  referralPoints: number;
}): Promise<void> {
  const cleanUid = sanitizeUid(params.targetUid);
  if (!cleanUid) throw new Error('Invalid user ID.');
  const path = `users/${cleanUid}`;

  const clampUsd = (v: number) =>
    Math.max(0, Math.min(100_000_000, Math.round(Number(v || 0) * 100) / 100));
  const clampPts = (v: number) =>
    Math.max(0, Math.min(10_000_000, Math.round(Number(v || 0))));

  try {
    await updateDoc(doc(db, 'users', cleanUid), {
      paperBalance: clampUsd(params.paperBalance),
      demoBalance: clampUsd(params.demoBalance),
      liveBalance: clampUsd(params.liveBalance),
      referralPoints: clampPts(params.referralPoints),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildAdminUsersCsv(users: FirebaseUserAccount[]): string {
  const headers = [
    'UID',
    'Display Name',
    'Email',
    'Email Verified',
    'Role',
    'Account Status',
    'Auth Provider',
    'Paper Balance (USD)',
    'Demo Balance (USD)',
    'Live Balance (USD)',
    'Referral Code',
    'Referred By Code',
    'Referral Points',
    'Status Reason',
  ];

  const rows = users.map((u) =>
    [
      u.uid,
      u.displayName,
      u.email,
      u.emailVerified ? 'Yes' : 'No',
      u.role,
      u.accountStatus,
      u.authProvider,
      Number(u.paperBalance || 0).toFixed(2),
      Number(u.demoBalance || 0).toFixed(2),
      Number(u.liveBalance || 0).toFixed(2),
      u.referralCode,
      u.referredByCode || '',
      Number(u.referralPoints || 0),
      u.statusReason || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}
