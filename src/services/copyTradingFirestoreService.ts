import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { SharedBotStrategy } from '../types/trading';
import { isBrowserOffline, isOfflineOrUnavailableError, stripUndefinedDeep } from './tradingFirestoreService';
import { sanitizeShareId } from './copyTradingService';

export interface SharedStrategyFirestoreDoc extends SharedBotStrategy {
  createdAt?: unknown;
  updatedAt?: unknown;
}

function toFirestoreSharedStrategyDoc(
  strategy: SharedBotStrategy
): Omit<SharedStrategyFirestoreDoc, 'createdAt' | 'updatedAt'> {
  return stripUndefinedDeep(
    {
      shareId: sanitizeShareId(strategy.shareId, 'share'),
      ownerUid: sanitizeShareId(strategy.ownerUid, 'user'),
      ownerDisplayName: String(strategy.ownerDisplayName || 'AUVYQ Trader').slice(0, 60),
      sourceBotId: sanitizeShareId(strategy.sourceBotId, 'bot'),
      title: String(strategy.title || strategy.pair).slice(0, 120),
      description: String(strategy.description || '').slice(0, 400),
      pair: String(strategy.pair || 'BTC/USDT').slice(0, 32),
      strategy: strategy.strategy,
      marketType: strategy.marketType === 'FUTURES' ? 'FUTURES' : 'SPOT',
      mode: 'PAPER' as const,
      pnlPercent: Number(strategy.pnlPercent || 0),
      totalPnL: Number(strategy.totalPnL || 0),
      winRate: Number(strategy.winRate || 0),
      tradesExecuted: Math.max(0, Math.round(Number(strategy.tradesExecuted || 0))),
      config: stripUndefinedDeep(strategy.config || { investmentAmount: 500 }, 24),
      copyCount: Math.max(0, Math.round(Number(strategy.copyCount || 0))),
      isPublic: Boolean(strategy.isPublic),
      createdAtIso: String(strategy.createdAtIso || new Date().toISOString()).slice(0, 64),
      updatedAtIso: String(strategy.updatedAtIso || new Date().toISOString()).slice(0, 64),
    },
    24
  );
}

export function subscribeToPublicSharedStrategies(
  onData: (strategies: SharedBotStrategy[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'sharedStrategies';
  const q = query(
    collection(db, path),
    where('isPublic', '==', true),
    limit(80)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: SharedBotStrategy[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as SharedStrategyFirestoreDoc;
        items.push({
          ...data,
          sourceKind: 'COMMUNITY',
        });
      });
      onData(items);
    },
    (error) => {
      if (isOfflineOrUnavailableError(error)) return;
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError) onError(e as Error);
      }
    }
  );
}

export async function publishSharedStrategyToFirestore(
  strategy: SharedBotStrategy
): Promise<void> {
  if (isBrowserOffline()) {
    throw new Error('Offline: connect to internet to publish shared strategy.');
  }
  const cleanPayload = toFirestoreSharedStrategyDoc(strategy);
  const path = `sharedStrategies/${cleanPayload.shareId}`;
  const docRef = doc(db, path);

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      await setDoc(docRef, {
        ...cleanPayload,
        copyCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        ownerDisplayName: cleanPayload.ownerDisplayName,
        title: cleanPayload.title,
        description: cleanPayload.description,
        pnlPercent: cleanPayload.pnlPercent,
        totalPnL: cleanPayload.totalPnL,
        winRate: cleanPayload.winRate,
        tradesExecuted: cleanPayload.tradesExecuted,
        config: cleanPayload.config,
        isPublic: cleanPayload.isPublic,
        updatedAtIso: cleanPayload.updatedAtIso,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function unpublishSharedStrategyFromFirestore(shareId: string): Promise<void> {
  if (isBrowserOffline()) return;
  const cleanId = sanitizeShareId(shareId, 'share');
  const path = `sharedStrategies/${cleanId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function incrementSharedStrategyCopyCountInFirestore(
  strategy: SharedBotStrategy
): Promise<void> {
  if (isBrowserOffline()) return;
  if (strategy.sourceKind === 'BACKTEST_TEMPLATE' || strategy.sourceKind === 'MY_BOT') {
    return;
  }
  const cleanId = sanitizeShareId(strategy.shareId, 'share');
  const path = `sharedStrategies/${cleanId}`;
  const docRef = doc(db, path);
  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) return;
    const currentCount = Number((snap.data() as SharedStrategyFirestoreDoc).copyCount || 0);
    await updateDoc(docRef, {
      copyCount: currentCount + 1,
      updatedAtIso: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) return;
    // Non-fatal if counter increment fails (e.g. pending user permissions)
    console.warn('Copy count increment skipped:', error);
  }
}
