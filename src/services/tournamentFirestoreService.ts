import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Mode,
  TournamentEntryRecord,
  TournamentMarketScope,
  TournamentRecord,
  TournamentScoringMetric,
  TournamentStatus,
} from '../types/trading';
import { db, handleFirestoreError, OperationType } from './firebase';
import { extractEpochMs, sanitizeCommunityId } from './communityFirestoreService';
import { isBrowserOffline, isOfflineOrUnavailableError } from './tradingFirestoreService';
import { TraderBaselineSnapshot, TraderTournamentLiveMetrics } from './tournamentService';

function clampNum(val: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function subscribeToTournaments(
  onData: (tournaments: TournamentRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'tournaments';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(60));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: TournamentRecord[] = [];
      snapshot.forEach((docSnap) => {
        const raw = docSnap.data() as TournamentRecord;
        items.push({
          ...raw,
          tournamentId: raw.tournamentId || docSnap.id,
          participantCount: Math.max(0, Number(raw.participantCount || 0)),
          maxParticipants: Math.max(2, Number(raw.maxParticipants || 100)),
          minTradesToQualify: Math.max(0, Number(raw.minTradesToQualify || 0)),
        });
      });

      const orderRank: Record<TournamentStatus, number> = {
        ACTIVE: 0,
        UPCOMING: 1,
        ENDED: 2,
      };
      items.sort((a, b) => {
        if (orderRank[a.status] !== orderRank[b.status]) {
          return orderRank[a.status] - orderRank[b.status];
        }
        return (
          extractEpochMs(b.createdAt, b.createdAtIso) -
          extractEpochMs(a.createdAt, a.createdAtIso)
        );
      });
      onData(items);
    },
    (error) => {
      if (isOfflineOrUnavailableError(error)) return;
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        if (onError) onError(err as Error);
      }
    }
  );
}

export function subscribeToTournamentEntries(
  tournamentId: string,
  onData: (entries: TournamentEntryRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanId = sanitizeCommunityId(tournamentId, 'tour');
  const path = `tournaments/${cleanId}/entries`;
  const q = query(
    collection(db, 'tournaments', cleanId, 'entries'),
    where('isPublic', '==', true),
    limit(250)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: TournamentEntryRecord[] = [];
      snapshot.forEach((docSnap) => {
        const raw = docSnap.data() as TournamentEntryRecord;
        items.push({
          ...raw,
          entryUid: raw.entryUid || docSnap.id,
          tournamentId: raw.tournamentId || cleanId,
        });
      });
      onData(items);
    },
    (error) => {
      if (isOfflineOrUnavailableError(error)) return;
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        if (onError) onError(err as Error);
      }
    }
  );
}

export async function createTournamentInFirestore(input: {
  hostUid: string;
  hostName: string;
  isOfficial: boolean;
  title: string;
  description: string;
  mode: Mode;
  marketScope: TournamentMarketScope;
  tradingType?: 'ALL' | 'MANUAL_ONLY' | 'BOT_ONLY';
  scoringMetric: TournamentScoringMetric;
  status: 'UPCOMING' | 'ACTIVE';
  prizeLabel: string;
  maxParticipants: number;
  minTradesToQualify: number;
  startAtIso: string;
  endAtIso: string;
}): Promise<string> {
  if (isBrowserOffline()) {
    throw new Error('Offline: connect to internet to create a tournament.');
  }

  const cleanHostUid = sanitizeCommunityId(input.hostUid, 'user');
  const tournamentId = sanitizeCommunityId(
    `tour_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    'tour'
  );
  const safeTitle = String(input.title || '').trim().slice(0, 100);
  if (safeTitle.length < 3) {
    throw new Error('Tournament title must be at least 3 characters.');
  }

  const safeHostName = String(input.hostName || 'AUVYQ Trader').trim().slice(0, 60) || 'AUVYQ Trader';
  const safeDescription = String(input.description || '').trim().slice(0, 400);
  const safePrize = String(input.prizeLabel || 'Champion Trophy').trim().slice(0, 80) || 'Champion Trophy';
  const safeMax = Math.round(clampNum(input.maxParticipants, 2, 500));
  const safeMinTrades = Math.round(clampNum(input.minTradesToQualify, 0, 100));
  const nowIso = new Date().toISOString();
  const path = `tournaments/${tournamentId}`;
  const safeTradingType =
    input.tradingType === 'MANUAL_ONLY' || input.tradingType === 'BOT_ONLY'
      ? input.tradingType
      : 'ALL';

  try {
    await setDoc(doc(db, 'tournaments', tournamentId), {
      tournamentId,
      hostUid: cleanHostUid,
      hostName: safeHostName,
      isOfficial: Boolean(input.isOfficial),
      title: safeTitle,
      description: safeDescription,
      mode: ['PAPER', 'DEMO', 'LIVE'].includes(input.mode) ? input.mode : 'PAPER',
      marketScope: ['ALL', 'FUTURES', 'SPOT', 'FOREX', 'BINARY_OTC', 'CURRENCIES', 'LOCAL_SHARES'].includes(input.marketScope)
        ? input.marketScope
        : 'ALL',
      tradingType: safeTradingType,
      scoringMetric: ['ROI_PCT', 'NET_PNL', 'WIN_RATE'].includes(input.scoringMetric)
        ? input.scoringMetric
        : 'ROI_PCT',
      status: input.status === 'UPCOMING' ? 'UPCOMING' : 'ACTIVE',
      prizeLabel: safePrize,
      maxParticipants: safeMax,
      participantCount: 0,
      minTradesToQualify: safeMinTrades,
      startAtIso: String(input.startAtIso || nowIso).slice(0, 64),
      endAtIso: String(input.endAtIso || nowIso).slice(0, 64),
      winnerUid: '',
      winnerName: '',
      isPublic: true,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return tournamentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function joinTournamentInFirestore(input: {
  tournamentId: string;
  uid: string;
  displayName: string;
  baseline: TraderBaselineSnapshot;
}): Promise<void> {
  if (isBrowserOffline()) {
    throw new Error('Offline: connect to internet to join a tournament.');
  }

  const cleanTournamentId = sanitizeCommunityId(input.tournamentId, 'tour');
  const cleanUid = sanitizeCommunityId(input.uid, 'user');
  const tourRef = doc(db, 'tournaments', cleanTournamentId);
  const entryRef = doc(db, 'tournaments', cleanTournamentId, 'entries', cleanUid);
  const path = `tournaments/${cleanTournamentId}/entries/${cleanUid}`;
  const safeName = String(input.displayName || 'AUVYQ Trader').trim().slice(0, 60) || 'AUVYQ Trader';
  const nowIso = new Date().toISOString();

  try {
    await runTransaction(db, async (tx) => {
      const [tourSnap, entrySnap] = await Promise.all([tx.get(tourRef), tx.get(entryRef)]);
      if (!tourSnap.exists()) {
        throw new Error('Tournament no longer exists.');
      }
      const tour = tourSnap.data() as TournamentRecord;
      if (tour.status === 'ENDED') {
        throw new Error('This tournament has already ended.');
      }
      if (entrySnap.exists()) {
        return;
      }
      const currentCount = Math.max(0, Number(tour.participantCount || 0));
      const maxCount = Math.max(2, Number(tour.maxParticipants || 100));
      if (currentCount >= maxCount) {
        throw new Error('Tournament is already full.');
      }

      tx.set(entryRef, {
        entryUid: cleanUid,
        tournamentId: cleanTournamentId,
        uid: cleanUid,
        displayName: safeName,
        isPublic: true,
        joinedAtIso: nowIso,
        baselineRealizedPnl: clampNum(input.baseline.baselineRealizedPnl, -100000000, 100000000),
        baselineTradesCount: Math.round(clampNum(input.baseline.baselineTradesCount, 0, 1000000)),
        baselineWinCount: Math.round(clampNum(input.baseline.baselineWinCount, 0, 1000000)),
        baselineLossCount: Math.round(clampNum(input.baseline.baselineLossCount, 0, 1000000)),
        capitalBase: clampNum(input.baseline.capitalBase, 1, 100000000),
        realizedPnl: 0,
        roiPercent: 0,
        winRate: 0,
        tradesCount: 0,
        winCount: 0,
        lossCount: 0,
        activeBotsCount: Math.round(clampNum(input.baseline.activeBotsCount, 0, 500)),
        bestPair: String(input.baseline.bestPair || '').slice(0, 32),
        lastSyncedAtIso: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(tourRef, {
        participantCount: currentCount + 1,
        updatedAtIso: nowIso,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function leaveTournamentInFirestore(
  tournamentId: string,
  uid: string
): Promise<void> {
  if (isBrowserOffline()) {
    throw new Error('Offline: connect to internet to leave tournament.');
  }

  const cleanTournamentId = sanitizeCommunityId(tournamentId, 'tour');
  const cleanUid = sanitizeCommunityId(uid, 'user');
  const tourRef = doc(db, 'tournaments', cleanTournamentId);
  const entryRef = doc(db, 'tournaments', cleanTournamentId, 'entries', cleanUid);
  const path = `tournaments/${cleanTournamentId}/entries/${cleanUid}`;
  const nowIso = new Date().toISOString();

  try {
    await runTransaction(db, async (tx) => {
      const [tourSnap, entrySnap] = await Promise.all([tx.get(tourRef), tx.get(entryRef)]);
      if (!tourSnap.exists() || !entrySnap.exists()) return;
      const tour = tourSnap.data() as TournamentRecord;
      if (tour.status === 'ENDED') {
        throw new Error('Cannot leave an ended tournament.');
      }
      const currentCount = Math.max(0, Number(tour.participantCount || 0));
      tx.delete(entryRef);
      tx.update(tourRef, {
        participantCount: Math.max(0, currentCount - 1),
        updatedAtIso: nowIso,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncTournamentEntryScoreInFirestore(input: {
  tournamentId: string;
  uid: string;
  displayName: string;
  metrics: TraderTournamentLiveMetrics;
}): Promise<void> {
  if (isBrowserOffline()) return;
  const cleanTournamentId = sanitizeCommunityId(input.tournamentId, 'tour');
  const cleanUid = sanitizeCommunityId(input.uid, 'user');
  const path = `tournaments/${cleanTournamentId}/entries/${cleanUid}`;
  const safeName = String(input.displayName || 'AUVYQ Trader').trim().slice(0, 60) || 'AUVYQ Trader';
  const nowIso = new Date().toISOString();

  try {
    await updateDoc(doc(db, 'tournaments', cleanTournamentId, 'entries', cleanUid), {
      displayName: safeName,
      realizedPnl: clampNum(input.metrics.realizedPnl, -100000000, 100000000),
      roiPercent: clampNum(input.metrics.roiPercent, -100000, 1000000),
      winRate: clampNum(input.metrics.winRate, 0, 100),
      tradesCount: Math.round(clampNum(input.metrics.tradesCount, 0, 1000000)),
      winCount: Math.round(clampNum(input.metrics.winCount, 0, 1000000)),
      lossCount: Math.round(clampNum(input.metrics.lossCount, 0, 1000000)),
      activeBotsCount: Math.round(clampNum(input.metrics.activeBotsCount, 0, 500)),
      bestPair: String(input.metrics.bestPair || '').slice(0, 32),
      lastSyncedAtIso: nowIso,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) return;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTournamentStatusInFirestore(
  tournamentId: string,
  patch: {
    status: TournamentStatus;
    winnerUid?: string;
    winnerName?: string;
  }
): Promise<void> {
  if (isBrowserOffline()) {
    throw new Error('Offline: cannot update tournament status.');
  }
  const cleanTournamentId = sanitizeCommunityId(tournamentId, 'tour');
  const path = `tournaments/${cleanTournamentId}`;
  const nowIso = new Date().toISOString();

  try {
    await updateDoc(doc(db, 'tournaments', cleanTournamentId), {
      status: patch.status,
      winnerUid: String(patch.winnerUid || '').slice(0, 128),
      winnerName: String(patch.winnerName || '').slice(0, 60),
      updatedAtIso: nowIso,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTournamentInFirestore(tournamentId: string): Promise<void> {
  if (isBrowserOffline()) {
    throw new Error('Offline: cannot delete tournament.');
  }
  const cleanTournamentId = sanitizeCommunityId(tournamentId, 'tour');
  const path = `tournaments/${cleanTournamentId}`;
  try {
    await deleteDoc(doc(db, 'tournaments', cleanTournamentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserTournamentEntry(
  tournamentId: string,
  uid: string
): Promise<TournamentEntryRecord | null> {
  if (isBrowserOffline()) return null;
  const cleanTournamentId = sanitizeCommunityId(tournamentId, 'tour');
  const cleanUid = sanitizeCommunityId(uid, 'user');
  const path = `tournaments/${cleanTournamentId}/entries/${cleanUid}`;
  try {
    const snap = await getDoc(doc(db, 'tournaments', cleanTournamentId, 'entries', cleanUid));
    if (!snap.exists()) return null;
    const raw = snap.data() as TournamentEntryRecord;
    return {
      ...raw,
      entryUid: raw.entryUid || snap.id,
      tournamentId: raw.tournamentId || cleanTournamentId,
    };
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) return null;
    handleFirestoreError(error, OperationType.GET, path);
  }
}
