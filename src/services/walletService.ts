import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  serverTimestamp,
  Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isFirestoreTransientNetworkError,
  OperationType,
} from './firebase';
import {
  ExchangeTransferRecord,
  PaymentMethodType,
  PaymentWalletMethod,
  TransferDirection,
  WalletCurrency,
} from '../types/trading';

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export function subscribeToUserWallets(
  uid: string,
  onData: (wallets: PaymentWalletMethod[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanUid = sanitizeId(uid);
  const path = `users/${cleanUid}/wallets`;
  const q = query(
    collection(db, path),
    where('uid', '==', cleanUid),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: PaymentWalletMethod[] = [];
      snapshot.forEach((docSnap) => {
        items.push(docSnap.data() as PaymentWalletMethod);
      });
      onData(items);
    },
    (error) => {
      if (isFirestoreTransientNetworkError(error)) return;
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError) onError(e as Error);
      }
    }
  );
}

export function subscribeToUserTransfers(
  uid: string,
  onData: (transfers: ExchangeTransferRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanUid = sanitizeId(uid);
  const path = `users/${cleanUid}/transfers`;
  const q = query(
    collection(db, path),
    where('uid', '==', cleanUid),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: ExchangeTransferRecord[] = [];
      snapshot.forEach((docSnap) => {
        items.push(docSnap.data() as ExchangeTransferRecord);
      });
      onData(items);
    },
    (error) => {
      if (isFirestoreTransientNetworkError(error)) return;
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError) onError(e as Error);
      }
    }
  );
}

export async function addPaymentWallet(params: {
  uid: string;
  label: string;
  methodType: PaymentMethodType;
  networkOrProvider: string;
  addressOrNumber: string;
  currency: WalletCurrency;
  isDefault: boolean;
  existingWallets?: PaymentWalletMethod[];
}): Promise<PaymentWalletMethod> {
  const cleanUid = sanitizeId(params.uid);
  const walletId = sanitizeId(`wal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `users/${cleanUid}/wallets/${walletId}`;

  if (params.isDefault && params.existingWallets) {
    for (const w of params.existingWallets) {
      if (w.isDefault) {
        await updateDoc(doc(db, `users/${cleanUid}/wallets/${sanitizeId(w.walletId)}`), {
          isDefault: false,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    }
  }

  const payload: PaymentWalletMethod = {
    walletId,
    uid: cleanUid,
    label: params.label.trim().slice(0, 80) || 'Primary Wallet',
    methodType: params.methodType,
    networkOrProvider: params.networkOrProvider.trim().slice(0, 60) || 'TRC20',
    addressOrNumber: params.addressOrNumber.trim().slice(0, 160),
    currency: params.currency,
    isDefault: Boolean(params.isDefault),
    isVerified: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    ...payload,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function setDefaultPaymentWallet(
  uid: string,
  targetWalletId: string,
  allWallets: PaymentWalletMethod[]
): Promise<void> {
  const cleanUid = sanitizeId(uid);
  const cleanTarget = sanitizeId(targetWalletId);

  for (const w of allWallets) {
    const wid = sanitizeId(w.walletId);
    const shouldBeDefault = wid === cleanTarget;
    if (w.isDefault !== shouldBeDefault) {
      const path = `users/${cleanUid}/wallets/${wid}`;
      try {
        await updateDoc(doc(db, path), {
          isDefault: shouldBeDefault,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }
}

export async function removePaymentWallet(uid: string, walletId: string): Promise<void> {
  const cleanUid = sanitizeId(uid);
  const cleanWid = sanitizeId(walletId);
  const path = `users/${cleanUid}/wallets/${cleanWid}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordExchangeTransfer(params: {
  uid: string;
  direction: TransferDirection;
  fromAccount: string;
  toAccount: string;
  walletId?: string;
  asset: 'USDT' | 'BTC' | 'ETH' | 'USDC';
  network: string;
  amount: number;
  fee: number;
  note?: string;
}): Promise<ExchangeTransferRecord> {
  const cleanUid = sanitizeId(params.uid);
  const transferId = sanitizeId(`tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `users/${cleanUid}/transfers/${transferId}`;
  const txHash = `0x${Math.random().toString(16).slice(2, 14)}${Date.now().toString(16)}`.slice(0, 66);

  const payload: ExchangeTransferRecord = {
    transferId,
    uid: cleanUid,
    direction: params.direction,
    fromAccount: params.fromAccount.trim().slice(0, 80),
    toAccount: params.toAccount.trim().slice(0, 80),
    walletId: params.walletId ? sanitizeId(params.walletId) : '',
    asset: params.asset,
    network: params.network.trim().slice(0, 40) || 'INTERNAL',
    amount: Math.min(100000000, Math.max(0.01, Number(params.amount.toFixed(4)))),
    fee: Math.min(100000, Math.max(0, Number(params.fee.toFixed(4)))),
    txHash,
    status: 'COMPLETED',
    note: (params.note || '').trim().slice(0, 240),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    ...payload,
    createdAt: new Date().toISOString(),
  };
}
