import React, { useEffect, useMemo, useState } from 'react';
import {
  Trophy,
  Plus,
  Users,
  Clock,
  Crown,
  Sparkles,
  CheckCircle2,
  RefreshCw,
  Trash2,
  Play,
  Flag,
  HelpCircle,
  X,
  TrendingUp,
  TrendingDown,
  Award,
  ShieldCheck,
  Hand,
  Bot,
  Zap,
} from 'lucide-react';
import {
  BotModel,
  CryptoTicker,
  FirebaseUserAccount,
  Mode,
  Order,
  OrderSide,
  SpotAssetBalance,
  TournamentEntryRecord,
  TournamentMarketScope,
  TournamentRecord,
  TournamentScoringMetric,
  TournamentStatus,
  TournamentTradingType,
  UserProfile,
} from '../../types/trading';
import { Language } from '../../services/languageService';
import {
  captureTraderBaselineSnapshot,
  computeTraderTournamentPerformance,
  formatTournamentCountdown,
  rankTournamentEntries,
  TOURNAMENT_PRESETS,
  TournamentPresetTemplate,
} from '../../services/tournamentService';
import {
  createTournamentInFirestore,
  deleteTournamentInFirestore,
  joinTournamentInFirestore,
  leaveTournamentInFirestore,
  subscribeToTournamentEntries,
  syncTournamentEntryScoreInFirestore,
  updateTournamentStatusInFirestore,
} from '../../services/tournamentFirestoreService';

interface TournamentHubProps {
  tournaments: TournamentRecord[];
  currentUser: FirebaseUserAccount | null;
  profile: UserProfile;
  bots: BotModel[];
  orders: Order[];
  tickers?: CryptoTicker[];
  mode: Mode;
  language?: Language;
  onOpenQuickTrade?: (symbol?: string, targetMode?: Mode, initialSide?: OrderSide) => void;
  onNotify: (msg: string) => void;
}

const STATUS_BADGE: Record<TournamentStatus, string> = {
  ACTIVE: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  UPCOMING: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  ENDED: 'bg-slate-800 text-slate-400 border-slate-700',
};

const MODE_BADGE: Record<Mode, string> = {
  PAPER: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
  DEMO: 'bg-purple-500/10 text-purple-300 border-purple-500/30',
  LIVE: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
};

const TRADING_TYPE_BADGE: Record<TournamentTradingType, string> = {
  MANUAL_ONLY: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
  BOT_ONLY: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
  ALL: 'bg-slate-800 text-slate-300 border-slate-700',
};

const TRADING_TYPE_LABELS: Record<TournamentTradingType, { en: string; ta: string }> = {
  MANUAL_ONLY: { en: 'MANUAL ONLY', ta: 'MANUAL மட்டும்' },
  BOT_ONLY: { en: 'BOTS ONLY', ta: 'BOTS மட்டும்' },
  ALL: { en: 'MANUAL + BOTS', ta: 'MANUAL + BOTS' },
};

const METRIC_LABELS: Record<TournamentScoringMetric, { en: string; ta: string; si: string }> = {
  ROI_PCT: { en: 'ROI %', ta: 'ROI %', si: 'ROI %' },
  NET_PNL: { en: 'Net Profit ($)', ta: 'நிகர லாபம் ($)', si: 'ශුද්ධ ලාභය ($)' },
  WIN_RATE: { en: 'Win Rate %', ta: 'வெற்றி விகிதம் %', si: 'ජයග්‍රහණ %' },
};

const MARKET_LABELS: Record<TournamentMarketScope, { en: string; ta: string }> = {
  ALL: { en: 'All Markets (Spot + Futures)', ta: 'அனைத்தும் (Spot + Futures)' },
  FUTURES: { en: 'Futures Perpetual Only', ta: 'Futures மட்டும்' },
  SPOT: { en: 'Spot Trading Only', ta: 'Spot Trading மட்டும்' },
  FOREX: { en: 'Forex Pairs Only', ta: 'Forex மட்டும்' },
  BINARY_OTC: { en: 'Binary OTC Only', ta: 'Binary OTC மட்டும்' },
  CURRENCIES: { en: 'Global Currencies Only', ta: 'கரன்சிகள் மட்டும்' },
  LOCAL_SHARES: { en: 'Local Share Markets Only', ta: 'உள்ளூர் பங்குச்சந்தை மட்டும்' },
};

export const TournamentHub: React.FC<TournamentHubProps> = ({
  tournaments,
  currentUser,
  profile,
  bots,
  orders,
  tickers = [],
  language = 'en',
  onOpenQuickTrade,
  onNotify,
}) => {
  const isTa = language === 'ta';
  const isSi = language === 'si';

  const [statusFilter, setStatusFilter] = useState<'ALL' | TournamentStatus>('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | Mode>('ALL');
  const [tradingTypeFilter, setTradingTypeFilter] = useState<'ALL_TYPES' | TournamentTradingType>('ALL_TYPES');
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);
  const [entries, setEntries] = useState<TournamentEntryRecord[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [showGuide, setShowGuide] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Create form state (defaults to Manual Trading Sprint preset)
  const [title, setTitle] = useState(TOURNAMENT_PRESETS[0].titleEn);
  const [description, setDescription] = useState(TOURNAMENT_PRESETS[0].descriptionEn);
  const [formMode, setFormMode] = useState<Mode>('PAPER');
  const [marketScope, setMarketScope] = useState<TournamentMarketScope>(TOURNAMENT_PRESETS[0].marketScope);
  const [tradingType, setTradingType] = useState<TournamentTradingType>(TOURNAMENT_PRESETS[0].tradingType);
  const [scoringMetric, setScoringMetric] = useState<TournamentScoringMetric>('ROI_PCT');
  const [durationHours, setDurationHours] = useState<number>(24);
  const [startDelayHours, setStartDelayHours] = useState<number>(0);
  const [prizeLabel, setPrizeLabel] = useState(TOURNAMENT_PRESETS[0].prizeLabel);
  const [minTrades, setMinTrades] = useState<number>(1);
  const [maxParticipants, setMaxParticipants] = useState<number>(100);
  const [officialFlag, setOfficialFlag] = useState<boolean>(
    currentUser?.role === 'SUPER_ADMIN'
  );

  const isApproved = currentUser?.accountStatus === 'APPROVED';
  const isAdmin = currentUser?.role === 'SUPER_ADMIN';

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const filteredTournaments = useMemo(() => {
    return tournaments.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (modeFilter !== 'ALL' && t.mode !== modeFilter) return false;
      const tType: TournamentTradingType = t.tradingType || 'ALL';
      if (tradingTypeFilter !== 'ALL_TYPES' && tType !== tradingTypeFilter) return false;
      return true;
    });
  }, [tournaments, statusFilter, modeFilter, tradingTypeFilter]);

  useEffect(() => {
    if (filteredTournaments.length === 0) {
      setSelectedTournamentId(null);
      return;
    }
    if (
      !selectedTournamentId ||
      !filteredTournaments.some((t) => t.tournamentId === selectedTournamentId)
    ) {
      setSelectedTournamentId(filteredTournaments[0].tournamentId);
    }
  }, [filteredTournaments, selectedTournamentId]);

  const selectedTournament = useMemo(
    () =>
      filteredTournaments.find((t) => t.tournamentId === selectedTournamentId) ||
      tournaments.find((t) => t.tournamentId === selectedTournamentId) ||
      null,
    [filteredTournaments, tournaments, selectedTournamentId]
  );

  useEffect(() => {
    if (!selectedTournamentId) {
      setEntries([]);
      return;
    }
    setEntriesLoading(true);
    const unsub = subscribeToTournamentEntries(
      selectedTournamentId,
      (list) => {
        setEntries(list);
        setEntriesLoading(false);
      },
      (err) => {
        setEntriesLoading(false);
        onNotify(`⚠️ Tournament leaderboard error: ${err.message}`);
      }
    );
    return () => unsub();
  }, [selectedTournamentId, onNotify]);

  const rankedEntries = useMemo(() => {
    if (!selectedTournament) return [];
    return rankTournamentEntries(
      entries,
      selectedTournament.scoringMetric,
      selectedTournament.minTradesToQualify
    );
  }, [entries, selectedTournament]);

  const myEntry = useMemo(
    () => (currentUser ? entries.find((e) => e.uid === currentUser.uid) || null : null),
    [entries, currentUser]
  );

  const activeCount = useMemo(
    () => tournaments.filter((t) => t.status === 'ACTIVE').length,
    [tournaments]
  );

  const totalEntriesAcrossAll = useMemo(
    () => tournaments.reduce((sum, t) => sum + (t.participantCount || 0), 0),
    [tournaments]
  );

  const applyPreset = (preset: TournamentPresetTemplate) => {
    setTitle(isTa ? preset.titleTa : preset.titleEn);
    setDescription(isTa ? preset.descriptionTa : preset.descriptionEn);
    setFormMode(preset.mode);
    setMarketScope(preset.marketScope);
    setTradingType(preset.tradingType);
    setScoringMetric(preset.scoringMetric);
    setDurationHours(preset.durationHours);
    setStartDelayHours(0);
    setPrizeLabel(preset.prizeLabel);
    setMinTrades(preset.minTradesToQualify);
    setMaxParticipants(preset.maxParticipants);
  };

  const getBalanceForMode = (targetMode: Mode): number => {
    if (targetMode === 'LIVE') return Number(profile.liveBalance ?? 1000);
    if (targetMode === 'DEMO') return Number(profile.demoBalance ?? 1000);
    return Number(profile.paperBalance ?? 10000);
  };

  const handleCreateTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !isApproved) {
      onNotify(
        isTa
          ? '⚠️ Tournament உருவாக்க Approved Firebase கணக்கு தேவை.'
          : '⚠️ Sign in with an approved account to host a tournament.'
      );
      return;
    }

    setBusyAction('create');
    try {
      const startMs = Date.now() + Math.max(0, startDelayHours) * 3600000;
      const endMs = startMs + Math.max(1, durationHours) * 3600000;
      const newId = await createTournamentInFirestore({
        hostUid: currentUser.uid,
        hostName: currentUser.displayName || profile.name || 'AUVYQ Trader',
        isOfficial: isAdmin && officialFlag,
        title,
        description,
        mode: formMode,
        marketScope,
        tradingType,
        scoringMetric,
        status: startDelayHours > 0 ? 'UPCOMING' : 'ACTIVE',
        prizeLabel,
        maxParticipants,
        minTradesToQualify: minTrades,
        startAtIso: new Date(startMs).toISOString(),
        endAtIso: new Date(endMs).toISOString(),
      });
      setSelectedTournamentId(newId);
      setShowCreateModal(false);
      onNotify(
        isTa
          ? '🏆 புதிய Trading Tournament வெற்றிகரமாக தொடங்கப்பட்டது!'
          : '🏆 Trading Tournament created and published!'
      );
    } catch (err) {
      onNotify(
        `⚠️ ${err instanceof Error ? err.message : 'Unable to create tournament.'}`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinTournament = async (tour: TournamentRecord) => {
    if (!currentUser || !isApproved) {
      onNotify(
        isTa
          ? '⚠️ Tournament-இல் சேர Approved கணக்கில் sign in செய்யுங்கள்.'
          : '⚠️ Please sign in with an approved account to join.'
      );
      return;
    }

    setBusyAction(`join:${tour.tournamentId}`);
    try {
      const baseline = captureTraderBaselineSnapshot({
        bots,
        orders,
        mode: tour.mode,
        marketScope: tour.marketScope,
        tradingType: tour.tradingType || 'ALL',
        modeBalance: getBalanceForMode(tour.mode),
      });

      await joinTournamentInFirestore({
        tournamentId: tour.tournamentId,
        uid: currentUser.uid,
        displayName: currentUser.displayName || profile.name || 'AUVYQ Trader',
        baseline,
      });

      setSelectedTournamentId(tour.tournamentId);
      const isManualTour = (tour.tradingType || 'ALL') === 'MANUAL_ONLY';
      onNotify(
        isTa
          ? isManualTour
            ? `✅ "${tour.title}" Manual போட்டியில் இணைந்துவிட்டீர்கள்! Instant Trade மூலம் BUY/SELL செய்யும்போது உங்கள் Leaderboard தானாக Update ஆகும்.`
            : `✅ "${tour.title}" போட்டியில் இணைந்துவிட்டீர்கள்! இனி உங்கள் ${tour.mode} Bot-கள் மற்றும் Trades மூலம் தரவரிசை தானாக உயரும்.`
          : isManualTour
          ? `✅ Joined "${tour.title}" Manual Tournament! Place manual BUY/SELL trades via Instant Trade to climb the live leaderboard.`
          : `✅ Joined "${tour.title}"! Your ${tour.mode} trades & bots will now automatically update your live rank.`
      );
    } catch (err) {
      onNotify(
        `⚠️ ${err instanceof Error ? err.message : 'Unable to join tournament.'}`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleLeaveTournament = async (tour: TournamentRecord) => {
    if (!currentUser) return;
    setBusyAction(`leave:${tour.tournamentId}`);
    try {
      await leaveTournamentInFirestore(tour.tournamentId, currentUser.uid);
      onNotify(
        isTa ? 'போட்டியில் இருந்து வெளியேறினீர்கள்.' : 'Left tournament.'
      );
    } catch (err) {
      onNotify(
        `⚠️ ${err instanceof Error ? err.message : 'Unable to leave tournament.'}`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncMyScore = async () => {
    if (!currentUser || !selectedTournament || !myEntry) return;
    setBusyAction('sync');
    try {
      const metrics = computeTraderTournamentPerformance({
        bots,
        orders,
        mode: selectedTournament.mode,
        marketScope: selectedTournament.marketScope,
        tradingType: selectedTournament.tradingType || 'ALL',
        baseline: myEntry,
      });
      await syncTournamentEntryScoreInFirestore({
        tournamentId: selectedTournament.tournamentId,
        uid: currentUser.uid,
        displayName: currentUser.displayName || profile.name || myEntry.displayName,
        metrics,
      });
      onNotify(
        isTa
          ? `🔄 உங்கள் மதிப்பெண் புதுப்பிக்கப்பட்டது (${metrics.realizedPnl >= 0 ? '+' : '-'}$${Math.abs(metrics.realizedPnl).toFixed(2)})`
          : `🔄 Score synced (${metrics.realizedPnl >= 0 ? '+' : '-'}$${Math.abs(metrics.realizedPnl).toFixed(2)})`
      );
    } catch (err) {
      onNotify(`⚠️ ${err instanceof Error ? err.message : 'Sync failed.'}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleActivateTournament = async (tour: TournamentRecord) => {
    setBusyAction(`start:${tour.tournamentId}`);
    try {
      await updateTournamentStatusInFirestore(tour.tournamentId, {
        status: 'ACTIVE',
      });
      onNotify(isTa ? '🚀 Tournament இப்போது Live ஆகிவிட்டது!' : '🚀 Tournament is now ACTIVE!');
    } catch (err) {
      onNotify(`⚠️ ${err instanceof Error ? err.message : 'Failed to start.'}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleFinalizeTournament = async (tour: TournamentRecord) => {
    setBusyAction(`end:${tour.tournamentId}`);
    try {
      const topQualified = rankedEntries.find((e) => e.isQualified) || rankedEntries[0] || null;
      await updateTournamentStatusInFirestore(tour.tournamentId, {
        status: 'ENDED',
        winnerUid: topQualified?.uid || '',
        winnerName: topQualified?.displayName || '',
      });
      onNotify(
        topQualified
          ? isTa
            ? `🏆 போட்டி முடிந்தது! வெற்றியாளர்: ${topQualified.displayName}`
            : `🏆 Tournament ended! Winner: ${topQualified.displayName}`
          : isTa
          ? '🏁 போட்டி முடிவுக்கு வந்தது.'
          : '🏁 Tournament finalized.'
      );
    } catch (err) {
      onNotify(`⚠️ ${err instanceof Error ? err.message : 'Failed to finalize.'}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteTournament = async (tour: TournamentRecord) => {
    setBusyAction(`delete:${tour.tournamentId}`);
    try {
      await deleteTournamentInFirestore(tour.tournamentId);
      onNotify(isTa ? '🗑️ Tournament நீக்கப்பட்டது.' : '🗑️ Tournament deleted.');
    } catch (err) {
      onNotify(`⚠️ ${err instanceof Error ? err.message : 'Unable to delete tournament.'}`);
    } finally {
      setBusyAction(null);
    }
  };

  const canManageSelected =
    Boolean(selectedTournament && currentUser) &&
    (isAdmin || selectedTournament?.hostUid === currentUser?.uid);

  return (
    <div className="space-y-5 pb-10">
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-amber-400">
            <Trophy className="w-4 h-4" />
            <span>
              {isTa
                ? 'வர்த்தகப் போட்டிகள் & நேரடித் தரவரிசை'
                : isSi
                ? 'වෙළඳ තරඟාවලි'
                : 'TRADING TOURNAMENTS ARENA'}
            </span>
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight mt-0.5">
            {isTa ? 'AUVYQ Trading Tournaments' : 'AUVYQ Trading Tournaments'}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {isTa
              ? '1-Click-இல் புதிய Tournament உருவாக்கலாம் அல்லது நடக்கும் போட்டியில் சேர்ந்து உங்கள் Bot-களின் உண்மையான PnL மூலம் முதலிடம் பிடிக்கலாம்.'
              : 'Host a tournament in 1 click using a preset template, or join active competitions ranked by real bot & trade performance.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="px-3 py-2 rounded-lg text-xs font-mono font-semibold bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 flex items-center gap-1.5 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5 text-cyan-400" />
            <span>{isTa ? 'எப்படி வேலை செய்கிறது?' : 'How It Works'}</span>
          </button>

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => {
                  applyPreset(TOURNAMENT_PRESETS[0]);
                  setShowCreateModal(true);
                }}
                disabled={!isApproved}
                className="px-3.5 py-2 rounded-lg text-xs font-mono font-bold bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 flex items-center gap-1.5 cursor-pointer shadow"
              >
                <Hand className="w-3.5 h-3.5" />
                <span>{isTa ? '+ Manual போட்டி நடத்து' : '+ Host Manual Tournament'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                disabled={!isApproved}
                className="px-4 py-2 rounded-lg text-xs font-mono font-bold bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 flex items-center gap-1.5 cursor-pointer shadow"
              >
                <Plus className="w-4 h-4" />
                <span>{isTa ? 'புதிய Tournament உருவாக்கு' : 'Host Tournament'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Beginner 3-Step Guide */}
      {showGuide && (
        <div className="bg-slate-900/90 border border-cyan-500/30 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              {isTa
                ? 'எளிய 3 படிகள் — Manual Trading & Bot போட்டிகள் நடத்தலாம் & பங்கேற்கலாம்'
                : 'Simple 3-Step Guide — Manual Trading & Bot Tournaments'}
            </span>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="text-slate-500 hover:text-slate-300 p-1 cursor-pointer"
              aria-label="Hide guide"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="bg-slate-950 border border-slate-800 rounded-lg p-3">
              <div className="font-bold text-emerald-400 font-mono mb-1">
                {isTa ? '1. Manual அல்லது Bot வகை தேர்வு' : '1. Host Manual or Bot Arena'}
              </div>
              <p className="text-slate-400 leading-relaxed">
                {isTa
                  ? '"+ Manual போட்டி நடத்து" அழுத்தி 24H Manual Trading Sprint தேர்ந்தெடுத்தால் போதும் — அதில் Bot-கள் கணக்கிடப்படாது, கைமுறை வர்த்தகம் (Manual) மட்டுமே!'
                  : 'Click "+ Host Manual Tournament" for a pure Manual Trading competition (bots excluded), or pick Hybrid / Bot presets.'}
              </p>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-lg p-3">
              <div className="font-bold text-amber-400 font-mono mb-1">
                {isTa ? '2. "Join" அழுத்தி BUY & SELL செய்யவும்' : '2. Join & Place Manual Trades'}
              </div>
              <p className="text-slate-400 leading-relaxed">
                {isTa
                  ? '"Join" அழுத்திய பின் இங்கிருந்தே "⚡ Place Manual Trade" மூலம் BUY செய்து, லாபத்தில் SELL செய்யும்போது உண்மையான PnL கணக்கில் சேரும்.'
                  : 'After clicking "Join", use "⚡ Place Manual Trade" right here or on charts to BUY & SELL manually. Closed SELL orders record real PnL.'}
              </p>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-lg p-3">
              <div className="font-bold text-cyan-400 font-mono mb-1">
                {isTa ? '3. நேரடி Leaderboard & வெற்றியாளர்' : '3. Auto Live Rank & Crown Winner'}
              </div>
              <p className="text-slate-400 leading-relaxed">
                {isTa
                  ? 'உங்கள் உண்மையான லாபம் / ROI % / Win Rate அடிப்படையில் Leaderboard நேரலையாக Update ஆகும். Host/Admin "Crown Winner" அறிவிக்கலாம்.'
                  : 'Your real realized PnL, ROI %, and Win Rate sync automatically to the live leaderboard. Host/Admin crowns the top qualified trader.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* KPI Strip + Filters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] font-mono text-slate-400 block">
            {isTa ? 'மொத்த போட்டிகள்' : 'Total Tournaments'}
          </span>
          <span className="text-xl font-extrabold font-mono tabular-nums text-white">
            {tournaments.length}
          </span>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] font-mono text-slate-400 block">
            {isTa ? 'இப்போது நடப்பவை' : 'Live Active Now'}
          </span>
          <span className="text-xl font-extrabold font-mono tabular-nums text-emerald-400">
            {activeCount}
          </span>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] font-mono text-slate-400 block">
            {isTa ? 'மொத்தப் பங்கேற்பாளர்கள்' : 'Total Entries'}
          </span>
          <span className="text-xl font-extrabold font-mono tabular-nums text-cyan-300">
            {totalEntriesAcrossAll}
          </span>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] font-mono text-slate-400 block">
            {isTa ? 'உங்கள் நிலை' : 'Account Eligibility'}
          </span>
          <span
            className={`text-sm font-bold font-mono ${
              isApproved ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {isApproved
              ? isTa
                ? 'Approved · தயார் ✓'
                : 'Approved · Ready ✓'
              : isTa
              ? 'Sign in / Approval தேவை'
              : 'Sign in / Approval Required'}
          </span>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 border border-slate-800 rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['ALL', 'ACTIVE', 'UPCOMING', 'ENDED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'bg-slate-800 text-white border border-slate-700'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
            {([
              { id: 'ALL_TYPES', label: isTa ? 'அனைத்தும்' : 'All Styles' },
              { id: 'MANUAL_ONLY', label: isTa ? 'Manual மட்டும்' : 'Manual Only' },
              { id: 'BOT_ONLY', label: isTa ? 'Bots மட்டும்' : 'Bots Only' },
              { id: 'ALL', label: 'Hybrid' },
            ] as const).map((tp) => (
              <button
                key={tp.id}
                type="button"
                onClick={() => setTradingTypeFilter(tp.id)}
                className={`px-2 py-1 rounded text-[11px] font-mono font-bold transition-colors cursor-pointer ${
                  tradingTypeFilter === tp.id
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {tp.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {(['ALL', 'PAPER', 'DEMO', 'LIVE'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setModeFilter(m)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-bold transition-colors cursor-pointer ${
                  modeFilter === m
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Master-Detail Grid */}
      {filteredTournaments.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center space-y-3">
          <Trophy className="w-10 h-10 text-amber-400 mx-auto opacity-80" />
          <h2 className="text-lg font-bold text-white">
            {isTa
              ? 'இப்போது எந்த Tournament-உம் இல்லை'
              : 'No Tournaments Yet'}
          </h2>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {isTa
              ? 'முதல் Trading Tournament-ஐ நீங்களே 1-Click-இல் உருவாக்குங்கள். 24H Paper Sprint template தயாராக உள்ளது!'
              : 'Launch the very first Trading Tournament in 1 click using a ready-made template.'}
          </p>
          <button
            type="button"
            onClick={() => {
              applyPreset(TOURNAMENT_PRESETS[0]);
              setShowCreateModal(true);
            }}
            disabled={!isApproved}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-mono font-bold text-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>
              {isTa ? 'முதல் Tournament உருவாக்கு' : 'Launch First Tournament'}
            </span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Tournament List */}
          <div className="xl:col-span-5 space-y-3">
            {filteredTournaments.map((tour) => {
              const isSelected = selectedTournament?.tournamentId === tour.tournamentId;
              const countdown = formatTournamentCountdown(
                tour.startAtIso,
                tour.endAtIso,
                tour.status,
                nowMs,
                language
              );
              return (
                <div
                  key={tour.tournamentId}
                  onClick={() => setSelectedTournamentId(tour.tournamentId)}
                  className={`rounded-xl border p-4 transition-colors cursor-pointer space-y-2.5 ${
                    isSelected
                      ? 'bg-slate-900 border-amber-500/60 shadow-lg shadow-amber-500/5'
                      : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                            STATUS_BADGE[tour.status]
                          }`}
                        >
                          {tour.status}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                            MODE_BADGE[tour.mode]
                          }`}
                        >
                          {tour.mode}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border inline-flex items-center gap-1 ${
                            TRADING_TYPE_BADGE[tour.tradingType || 'ALL']
                          }`}
                        >
                          {(tour.tradingType || 'ALL') === 'MANUAL_ONLY' && <Hand className="w-2.5 h-2.5" />}
                          {(tour.tradingType || 'ALL') === 'BOT_ONLY' && <Bot className="w-2.5 h-2.5" />}
                          {TRADING_TYPE_LABELS[tour.tradingType || 'ALL'][isTa ? 'ta' : 'en']}
                        </span>
                        {tour.isOfficial && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/35 inline-flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" />
                            OFFICIAL
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-white truncate">{tour.title}</h3>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0 flex items-center gap-1">
                      <Clock className="w-3 h-3 text-cyan-400" />
                      {countdown}
                    </span>
                  </div>

                  {tour.description && (
                    <p className="text-xs text-slate-400 line-clamp-2">{tour.description}</p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[11px] font-mono">
                    <span className="text-amber-300 flex items-center gap-1 truncate">
                      <Award className="w-3.5 h-3.5 shrink-0" />
                      {tour.prizeLabel}
                    </span>
                    <span className="text-slate-300 tabular-nums flex items-center gap-1 shrink-0">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      {tour.participantCount}/{tour.maxParticipants}
                    </span>
                  </div>

                  {tour.status === 'ENDED' && tour.winnerName && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs font-mono text-amber-300 flex items-center gap-1.5">
                      <Crown className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isTa ? 'வெற்றியாளர்' : 'Winner'}: <strong>{tour.winnerName}</strong>
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Selected Tournament Detail + Live Leaderboard */}
          {selectedTournament && (
            <div className="xl:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-800">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                        STATUS_BADGE[selectedTournament.status]
                      }`}
                    >
                      {selectedTournament.status}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border inline-flex items-center gap-1 ${
                        TRADING_TYPE_BADGE[selectedTournament.tradingType || 'ALL']
                      }`}
                    >
                      {(selectedTournament.tradingType || 'ALL') === 'MANUAL_ONLY' && <Hand className="w-2.5 h-2.5" />}
                      {(selectedTournament.tradingType || 'ALL') === 'BOT_ONLY' && <Bot className="w-2.5 h-2.5" />}
                      {TRADING_TYPE_LABELS[selectedTournament.tradingType || 'ALL'][isTa ? 'ta' : 'en']}
                    </span>
                    <span className="text-xs font-mono text-slate-400">
                      {MARKET_LABELS[selectedTournament.marketScope][isTa ? 'ta' : 'en']}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="text-xs font-mono text-cyan-300">
                      {isTa ? 'மதிப்பீடு' : 'Ranked by'}:{' '}
                      {METRIC_LABELS[selectedTournament.scoringMetric][language] ||
                        METRIC_LABELS[selectedTournament.scoringMetric].en}
                    </span>
                  </div>
                  <h2 className="text-xl font-extrabold text-white">
                    {selectedTournament.title}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {isTa ? 'நடத்துநர்' : 'Hosted by'}:{' '}
                    <span className="text-slate-200 font-semibold">
                      {selectedTournament.hostName}
                    </span>{' '}
                    · {isTa ? 'குறைந்தபட்ச Trades' : 'Min Trades'}:{' '}
                    <span className="font-mono text-slate-200">
                      {selectedTournament.minTradesToQualify}
                    </span>
                  </p>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {selectedTournament.status !== 'ENDED' && !myEntry && (
                    <button
                      type="button"
                      disabled={!isApproved || busyAction === `join:${selectedTournament.tournamentId}`}
                      onClick={() => handleJoinTournament(selectedTournament)}
                      className="px-4 py-2 rounded-lg text-xs font-mono font-bold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 cursor-pointer flex items-center gap-1.5 shadow"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {busyAction === `join:${selectedTournament.tournamentId}`
                          ? 'Joining...'
                          : isTa
                          ? 'போட்டியில் சேர் (Join)'
                          : 'Join Tournament'}
                      </span>
                    </button>
                  )}

                  {myEntry && selectedTournament.status !== 'ENDED' && (
                    <>
                      {(selectedTournament.tradingType || 'ALL') !== 'BOT_ONLY' && onOpenQuickTrade && (
                        <button
                          type="button"
                          onClick={() => onOpenQuickTrade('BTC/USDT', selectedTournament.mode, 'BUY')}
                          className="px-3.5 py-2 rounded-lg text-xs font-mono font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer flex items-center gap-1.5 shadow"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          <span>{isTa ? 'கைமுறை Trade செய்' : 'Place Manual Trade'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busyAction === 'sync'}
                        onClick={handleSyncMyScore}
                        className="px-3 py-2 rounded-lg text-xs font-mono font-bold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/35 cursor-pointer flex items-center gap-1.5"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'sync' ? 'animate-spin' : ''}`} />
                        <span>{isTa ? 'Score Update' : 'Sync My Score'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyAction === `leave:${selectedTournament.tournamentId}`}
                        onClick={() => handleLeaveTournament(selectedTournament)}
                        className="px-3 py-2 rounded-lg text-xs font-mono font-semibold bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 cursor-pointer"
                      >
                        {isTa ? 'வெளியேறு' : 'Leave'}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Manual Trading Holdings Strip when participating in MANUAL_ONLY */}
              {myEntry &&
                selectedTournament.status !== 'ENDED' &&
                (selectedTournament.tradingType || 'ALL') === 'MANUAL_ONLY' && (() => {
                  const holdingsMap: Record<string, SpotAssetBalance> =
                    profile.wallets?.[selectedTournament.mode]?.holdings ||
                    profile.spotHoldings?.[selectedTournament.mode] ||
                    {};
                  const openAssets = Object.entries(holdingsMap)
                    .map(([assetKey, h]) => ({
                      assetName: (h?.asset || assetKey).toUpperCase(),
                      holding: h,
                    }))
                    .filter((item) => item.holding && (item.holding.freeQuantity ?? item.holding.available ?? 0) > 1e-6);
                  return (
                    <div className="rounded-xl bg-cyan-950/20 border border-cyan-500/30 p-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-mono font-bold text-cyan-300 flex items-center gap-1.5">
                          <Hand className="w-3.5 h-3.5" />
                          {isTa
                            ? 'Manual Trading விதி: Bot-கள் சேர்க்கப்படாது — BUY செய்த பின் SELL செய்யும்போது லாபம் Leaderboard-இல் சேரும்'
                            : 'Manual Only Rule: Bots are excluded. Close (SELL) your manual Spot buys to lock realized PnL on leaderboard.'}
                        </span>
                        {onOpenQuickTrade && (
                          <button
                            type="button"
                            onClick={() => onOpenQuickTrade('BTC/USDT', selectedTournament.mode, 'BUY')}
                            className="px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-[11px] font-mono font-bold cursor-pointer"
                          >
                            {isTa ? '+ BUY / SELL திற' : '+ Open Quick Trade'}
                          </button>
                        )}
                      </div>

                      {openAssets.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {openAssets.slice(0, 6).map(({ assetName, holding: h }) => {
                            const qty = h.freeQuantity ?? h.available ?? 0;
                            const pair = `${assetName}/USDT`;
                            const liveTk = tickers.find((tk) => tk.symbol === pair);
                            const avgCost = h.averageCostBasis ?? h.averageCost ?? 0;
                            const unreal =
                              liveTk && avgCost > 0 ? (liveTk.price - avgCost) * qty : null;
                            return (
                              <div
                                key={assetName}
                                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono"
                              >
                                <span className="text-white font-bold">{assetName}</span>
                                <span className="text-slate-400 tabular-nums">{qty.toFixed(4)}</span>
                                {unreal !== null && (
                                  <span
                                    className={`tabular-nums font-bold ${
                                      unreal >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                    }`}
                                  >
                                    {unreal >= 0 ? '+' : '-'}${Math.abs(unreal).toFixed(2)}
                                  </span>
                                )}
                                {onOpenQuickTrade && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenQuickTrade(pair, selectedTournament.mode, 'SELL')}
                                    className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 text-[10px] font-bold cursor-pointer"
                                  >
                                    {isTa ? 'விற்கவும் (SELL)' : 'Sell'}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}

              {/* Host / Admin Management Controls */}
              {canManageSelected && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs">
                  <span className="font-mono text-slate-400 font-semibold">
                    {isTa ? 'Host / Admin கட்டுப்பாடுகள்:' : 'Host / Admin Controls:'}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedTournament.status === 'UPCOMING' && (
                      <button
                        type="button"
                        disabled={busyAction === `start:${selectedTournament.tournamentId}`}
                        onClick={() => handleActivateTournament(selectedTournament)}
                        className="px-2.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 font-mono font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        {isTa ? 'இப்போதே தொடங்கு' : 'Start Now'}
                      </button>
                    )}

                    {selectedTournament.status !== 'ENDED' && (
                      <button
                        type="button"
                        disabled={busyAction === `end:${selectedTournament.tournamentId}`}
                        onClick={() => handleFinalizeTournament(selectedTournament)}
                        className="px-2.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 font-mono font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Flag className="w-3 h-3" />
                        {isTa ? 'முடித்து வெற்றியாளர் அறிவி' : 'End & Crown Winner'}
                      </button>
                    )}

                    {(isAdmin || selectedTournament.participantCount === 0) && (
                      <button
                        type="button"
                        disabled={busyAction === `delete:${selectedTournament.tournamentId}`}
                        onClick={() => handleDeleteTournament(selectedTournament)}
                        className="px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/35 font-mono font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        {isTa ? 'நீக்கு' : 'Delete'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Live Leaderboard Table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      {isTa ? 'நேரடித் தரவரிசை (Live Leaderboard)' : 'Live Leaderboard'}
                    </span>
                  </h3>
                  <span className="text-[11px] font-mono text-slate-500">
                    {rankedEntries.length}{' '}
                    {rankedEntries.length === 1 ? 'trader' : 'traders'}
                  </span>
                </div>

                {entriesLoading ? (
                  <div className="p-6 text-center text-xs font-mono text-slate-400">
                    Loading live leaderboard...
                  </div>
                ) : rankedEntries.length === 0 ? (
                  <div className="p-6 text-center rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400">
                    {isTa
                      ? 'இன்னும் யாரும் சேரவில்லை. "போட்டியில் சேர் (Join)" அழுத்தி முதல் இடத்தைப் பிடியுங்கள்!'
                      : 'No participants yet. Click "Join Tournament" above to take Rank #1!'}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-950 text-[10px] font-mono uppercase tracking-wider text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="py-2.5 px-3">Rank</th>
                          <th className="py-2.5 px-3">{isTa ? 'வர்த்தகர்' : 'Trader'}</th>
                          <th className="py-2.5 px-3 text-right">Realized PnL</th>
                          <th className="py-2.5 px-3 text-right">ROI %</th>
                          <th className="py-2.5 px-3 text-right">Win Rate</th>
                          <th className="py-2.5 px-3 text-right">Trades</th>
                          <th className="py-2.5 px-3 text-right">Best Pair</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80 bg-slate-900/50">
                        {rankedEntries.map((row) => {
                          const isMe = currentUser?.uid === row.uid;
                          const isWinner =
                            selectedTournament.status === 'ENDED' &&
                            selectedTournament.winnerUid === row.uid;

                          return (
                            <tr
                              key={row.uid}
                              className={isMe ? 'bg-emerald-500/5' : 'hover:bg-slate-800/40'}
                            >
                              <td className="py-2.5 px-3 font-mono font-bold tabular-nums">
                                <span
                                  className={
                                    row.rank === 1
                                      ? 'text-amber-400'
                                      : row.rank === 2
                                      ? 'text-slate-200'
                                      : row.rank === 3
                                      ? 'text-amber-600'
                                      : 'text-slate-400'
                                  }
                                >
                                  #{row.rank}
                                </span>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-white">
                                    {row.displayName}
                                  </span>
                                  {isMe && (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                      YOU
                                    </span>
                                  )}
                                  {isWinner && (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/35 inline-flex items-center gap-0.5">
                                      <Crown className="w-2.5 h-2.5" />
                                      WINNER
                                    </span>
                                  )}
                                  {!row.isQualified && (
                                    <span className="text-[10px] font-mono text-slate-500">
                                      ({row.tradesCount}/{selectedTournament.minTradesToQualify})
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                                  row.realizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                <span className="inline-flex items-center justify-end gap-1">
                                  {row.realizedPnl >= 0 ? (
                                    <TrendingUp className="w-3 h-3" />
                                  ) : (
                                    <TrendingDown className="w-3 h-3" />
                                  )}
                                  {row.realizedPnl >= 0 ? '+' : '-'}$
                                  {Math.abs(row.realizedPnl).toFixed(2)}
                                </span>
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                                  row.roiPercent >= 0 ? 'text-emerald-300' : 'text-rose-300'
                                }`}
                              >
                                {row.roiPercent >= 0 ? '+' : ''}
                                {row.roiPercent.toFixed(2)}%
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-cyan-300">
                                {row.winRate.toFixed(1)}%
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                                {row.tradesCount}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-slate-400">
                                {row.bestPair || '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Host / Create Tournament Modal */}
      {showCreateModal && isAdmin && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-400" />
                <h2 className="text-base font-bold text-white">
                  {isTa ? 'புதிய Trading Tournament உருவாக்கு' : 'Host a Trading Tournament'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTournament} className="p-5 space-y-4 overflow-y-auto">
              {/* 1-Click Quick Templates */}
              <div className="space-y-2">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-cyan-300 block">
                  {isTa ? '1-Click Quick Templates (ஒன்றைத் தேர்ந்தெடுக்கவும்):' : '1-Click Quick Templates:'}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {TOURNAMENT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className="p-2.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/50 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white truncate">
                          {isTa ? preset.titleTa : preset.titleEn}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border shrink-0 ${
                            TRADING_TYPE_BADGE[preset.tradingType]
                          }`}
                        >
                          {preset.tradingType === 'MANUAL_ONLY'
                            ? 'MANUAL'
                            : preset.tradingType === 'BOT_ONLY'
                            ? 'BOTS'
                            : 'HYBRID'}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-amber-400 mt-0.5">
                        {preset.mode} · {preset.marketScope} · {preset.durationHours}h
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-mono text-slate-400 block mb-1">
                    {isTa ? 'Tournament பெயர்' : 'Tournament Title'}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={100}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-[11px] font-mono text-slate-400 block mb-1">
                    {isTa ? 'விளக்கம் (விருப்பம்)' : 'Description (optional)'}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={400}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-[11px] font-mono text-slate-400 block mb-1">
                    {isTa ? 'வர்த்தக விதி (Trading Style)' : 'Competition Trading Rule'}
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      {
                        id: 'MANUAL_ONLY',
                        title: isTa ? 'Manual மட்டும்' : 'Manual Only',
                        sub: isTa ? 'Bot-கள் இல்லை' : 'No Bots Allowed',
                      },
                      {
                        id: 'ALL',
                        title: isTa ? 'Manual + Bots' : 'Manual + Bots',
                        sub: isTa ? 'இரண்டும் சேரும்' : 'Both Count',
                      },
                      {
                        id: 'BOT_ONLY',
                        title: isTa ? 'Bots மட்டும்' : 'Bots Only',
                        sub: isTa ? 'Auto Bots' : 'Automated Only',
                      },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setTradingType(opt.id);
                          if (opt.id === 'MANUAL_ONLY') setMarketScope('SPOT');
                        }}
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          tradingType === opt.id
                            ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-200'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        <div className="text-xs font-bold font-mono">{opt.title}</div>
                        <div className="text-[10px] opacity-80">{opt.sub}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-slate-400 block mb-1">Mode</label>
                  <select
                    value={formMode}
                    onChange={(e) => setFormMode(e.target.value as Mode)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="PAPER">PAPER (Simulated · Zero Risk)</option>
                    <option value="DEMO">DEMO (Exchange Testnet)</option>
                    <option value="LIVE">LIVE (Real Exchange)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-slate-400 block mb-1">
                    {isTa ? 'சந்தை வகை (Market Scope)' : 'Market Scope'}
                  </label>
                  <select
                    value={marketScope}
                    onChange={(e) => setMarketScope(e.target.value as TournamentMarketScope)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="SPOT">Crypto Spot Trading</option>
                    <option value="FUTURES">Crypto Futures Perpetual</option>
                    <option value="FOREX">Forex Currency Pairs</option>
                    <option value="BINARY_OTC">Binary OTC Markets</option>
                    <option value="CURRENCIES">Global Currencies & Fiat</option>
                    <option value="LOCAL_SHARES">Local & Global Share Markets</option>
                    <option value="ALL" disabled={tradingType === 'MANUAL_ONLY'}>
                      All Markets (Spot + Futures)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-slate-400 block mb-1">
                    {isTa ? 'வெற்றியாளர் அளவுகோல்' : 'Winner Metric'}
                  </label>
                  <select
                    value={scoringMetric}
                    onChange={(e) => setScoringMetric(e.target.value as TournamentScoringMetric)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="ROI_PCT">Highest ROI % (Fair for all balances)</option>
                    <option value="NET_PNL">Highest Net Profit ($)</option>
                    <option value="WIN_RATE">Highest Win Rate %</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-slate-400 block mb-1">
                    {isTa ? 'கால அளவு' : 'Duration'}
                  </label>
                  <select
                    value={durationHours}
                    onChange={(e) => setDurationHours(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value={6}>6 Hours (Quick Sprint)</option>
                    <option value={24}>24 Hours (1 Day)</option>
                    <option value={72}>3 Days (72 Hours)</option>
                    <option value={168}>7 Days (Weekly)</option>
                    <option value={720}>30 Days (Monthly)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-slate-400 block mb-1">
                    {isTa ? 'பரிசு / Trophy பெயர்' : 'Prize / Reward Label'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={prizeLabel}
                    onChange={(e) => setPrizeLabel(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-mono text-slate-400 block mb-1">
                      Min Trades
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={minTrades}
                      onChange={(e) => setMinTrades(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-mono text-slate-400 block mb-1">
                      Max Players
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={500}
                      value={maxParticipants}
                      onChange={(e) => setMaxParticipants(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-slate-400 block mb-1">
                    {isTa ? 'தொடங்கும் நேரம்' : 'Start Schedule'}
                  </label>
                  <select
                    value={startDelayHours}
                    onChange={(e) => setStartDelayHours(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value={0}>Start Immediately (ACTIVE)</option>
                    <option value={1}>In 1 Hour (UPCOMING)</option>
                    <option value={6}>In 6 Hours (UPCOMING)</option>
                    <option value={24}>Tomorrow / 24h (UPCOMING)</option>
                  </select>
                </div>

                {isAdmin && (
                  <label className="flex items-center gap-2 text-xs font-mono text-amber-300 pt-5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={officialFlag}
                      onChange={(e) => setOfficialFlag(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-950 text-amber-500"
                    />
                    <span>Mark as Official Platform Tournament</span>
                  </label>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-lg text-xs font-mono font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                >
                  {isTa ? 'ரத்து செய்' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={busyAction === 'create'}
                  className="px-4 py-2 rounded-lg text-xs font-mono font-bold bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 cursor-pointer"
                >
                  {busyAction === 'create'
                    ? 'Creating...'
                    : isTa
                    ? 'Tournament தொடங்கு'
                    : 'Publish Tournament'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
