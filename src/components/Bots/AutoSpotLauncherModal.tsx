import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Radar,
  Zap,
  RefreshCw,
  Check,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  Bot,
  Key,
  Sparkles,
  Search,
} from 'lucide-react';
import {
  AutoSpotCandidate,
  AutoSpotPilotConfig,
  BotModel,
  CryptoTicker,
  Mode,
} from '../../types/trading';
import { Language } from '../../services/languageService';
import { fetchAutoSpotOpportunities, scoreLocalTickersForAutoSpot } from '../../services/spotAutoScanner';
import { validateAndFetchBinancePair } from '../../services/marketData';

interface AutoSpotLauncherModalProps {
  isOpen: boolean;
  onClose: () => void;
  tickers: CryptoTicker[];
  bots: BotModel[];
  mode: Mode;
  availableBalance: number;
  connectedExchangeName?: string | null;
  onOpenExchangeSettings?: () => void;
  language?: Language;
  pilotConfig?: AutoSpotPilotConfig;
  onSavePilotConfig: (cfg: AutoSpotPilotConfig) => void;
  onDeployAutoBots: (params: {
    selectedCandidates: AutoSpotCandidate[];
    capitalPerBot: number;
    strategyPreference: AutoSpotPilotConfig['strategyPreference'];
  }) => void;
}

const COPY = {
  en: {
    title: 'Auto Spot Pair Scanner & Bot Launcher',
    subtitle: 'Scans live Binance Spot USDT liquidity & volatility to auto-pick pairs, create bots & trade',
    rescan: 'Re-Scan Live Market',
    scanning: 'Scanning Binance Spot pairs...',
    botCount: 'Bots to Create',
    capitalPerBot: 'Capital / Bot (USDT)',
    strategy: 'Strategy Mode',
    autoBest: 'Auto Best Match',
    autoPilotLabel: 'Continuous Auto-Pilot',
    autoPilotHint: 'Auto-picks fresh top Spot pairs & launches bots whenever active bots < cap',
    launchCta: 'Create & Trade',
    spotsSelected: 'Spot Bots',
    alreadyRunning: 'Running',
    score: 'Score',
    vol24h: '24h Vol',
    volatility: '24h Swing',
    needApiKey: 'requires a connected Spot Exchange API Key & Secret in Settings first.',
    connectSettings: 'Connect Exchange',
    insufficientBal: 'Available USDT is below $50 minimum for launching a new bot.',
  },
  ta: {
    title: 'Auto Spot நாணயத் தேர்வு & பாட் உருவாக்கி',
    subtitle: 'நேரடி Binance Spot சந்தையை ஆய்வு செய்து சிறந்த நாணயங்களை தானாகத் தேர்ந்து பாட் அமைத்து Trade செய்யும்',
    rescan: 'மீண்டும் Scan செய்',
    scanning: 'Binance Spot சந்தை ஆய்வு செய்யப்படுகிறது...',
    botCount: 'உருவாக்கும் பாட்கள்',
    capitalPerBot: 'ஒரு பாட் முதலீடு (USDT)',
    strategy: 'உத்தி (Strategy)',
    autoBest: 'தானியங்கி சிறந்த உத்தி',
    autoPilotLabel: 'தொடர் Auto-Pilot',
    autoPilotHint: 'இயங்கும் Spot பாட்கள் குறையும்போது தானாக புதிய சிறந்த நாணயத்தில் பாட் உருவாக்கும்',
    launchCta: 'உருவாக்கி Trade தொடங்கு',
    spotsSelected: 'Spot பாட்கள்',
    alreadyRunning: 'இயங்குகிறது',
    score: 'மதிப்பெண்',
    vol24h: '24h அளவு',
    volatility: '24h ஏற்ற இறக்கம்',
    needApiKey: 'முதலில் Settings-ல் Spot Exchange API Key & Secret இணைக்கவும்.',
    connectSettings: 'Exchange இணைக்கவும்',
    insufficientBal: 'புதிய பாட் தொடங்க குறைந்தது $50 USDT இருப்பு தேவை.',
  },
  si: {
    title: 'Auto Spot යුගල ස්කෑනරය සහ බොට් සාදන්නා',
    subtitle: 'සජීවී Binance Spot වෙළඳපොළ පරීක්ෂා කර ස්වයංක්‍රීයව හොඳම යුගල තෝරා බොට් සාදා Trade කරයි',
    rescan: 'නැවත Scan කරන්න',
    scanning: 'Binance Spot වෙළඳපොළ පරීක්ෂා වෙමින් පවතී...',
    botCount: 'බොට් ගණන',
    capitalPerBot: 'එක් බොට් එකකට (USDT)',
    strategy: 'උපායමාර්ගය',
    autoBest: 'ස්වයංක්‍රීය හොඳම තේරීම',
    autoPilotLabel: 'අඛණ්ඩ Auto-Pilot',
    autoPilotHint: 'ක්‍රියාත්මක Spot බොට් අඩු වන විට ස්වයංක්‍රීයව නව යුගලයක බොට් එකක් සාදයි',
    launchCta: 'සාදා Trade අරඹන්න',
    spotsSelected: 'Spot බොට්ස්',
    alreadyRunning: 'ක්‍රියාත්මකයි',
    score: 'ලකුණු',
    vol24h: '24h පරිමාව',
    volatility: '24h වෙනස',
    needApiKey: 'පළමුව Settings හි Spot Exchange API Key & Secret සම්බන්ධ කරන්න.',
    connectSettings: 'Exchange සම්බන්ධ කරන්න',
    insufficientBal: 'නව බොට් එකක් සෑදීමට අවම වශයෙන් $50 USDT අවශ්‍යයි.',
  },
};

export const AutoSpotLauncherModal: React.FC<AutoSpotLauncherModalProps> = ({
  isOpen,
  onClose,
  tickers,
  bots,
  mode,
  availableBalance,
  connectedExchangeName = null,
  onOpenExchangeSettings,
  language = 'en',
  pilotConfig,
  onSavePilotConfig,
  onDeployAutoBots,
}) => {
  const copy = COPY[language] || COPY.en;
  const [candidates, setCandidates] = useState<AutoSpotCandidate[]>([]);
  const [scanSource, setScanSource] = useState<'BINANCE_SPOT_SCANNER' | 'LOCAL_MARKET_SCANNER'>('BINANCE_SPOT_SCANNER');
  const [scannedPairsCount, setScannedPairsCount] = useState<number>(0);
  const [isScanning, setIsScanning] = useState<boolean>(false);

  const [desiredCount, setDesiredCount] = useState<number>(pilotConfig?.maxConcurrentBots || 3);
  const [capitalPerBot, setCapitalPerBot] = useState<number>(() => {
    if (mode !== 'PAPER' && availableBalance <= 0) return 0;
    if (pilotConfig?.capitalPerBot && (mode === 'PAPER' || availableBalance >= pilotConfig.capitalPerBot)) {
      return pilotConfig.capitalPerBot;
    }
    return availableBalance > 0
      ? Math.min(1000, Math.max(50, Math.floor(availableBalance / 4)))
      : mode === 'PAPER'
      ? 500
      : 0;
  });
  const [strategyPreference, setStrategyPreference] = useState<AutoSpotPilotConfig['strategyPreference']>(
    pilotConfig?.strategyPreference || 'AUTO'
  );
  const [pilotEnabled, setPilotEnabled] = useState<boolean>(Boolean(pilotConfig?.enabled));
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>([]);
  const [coinSearch, setCoinSearch] = useState<string>('');
  const [isLookingUpCoin, setIsLookingUpCoin] = useState<boolean>(false);
  const [coinLookupError, setCoinLookupError] = useState<string | null>(null);

  const runningSpotPairs = useMemo(
    () =>
      new Set(
        bots
          .filter(
            (b) =>
              (b.mode || 'PAPER') === mode &&
              b.status === 'RUNNING' &&
              b.strategy !== 'FUTURES_GRID'
          )
          .map((b) => b.pair)
      ),
    [bots, mode]
  );

  const runScan = async (pref: AutoSpotPilotConfig['strategyPreference'] = strategyPreference, countToPick = desiredCount) => {
    setIsScanning(true);
    try {
      const res = await fetchAutoSpotOpportunities({
        fallbackTickers: tickers,
        limit: 12,
        strategyPreference: pref,
      });
      setCandidates(res.candidates);
      setScanSource(res.source);
      setScannedPairsCount(res.scannedPairs);

      const effectiveCap = mode === 'PAPER' ? Math.max(50, capitalPerBot || 500) : Math.max(50, capitalPerBot || 0);
      const maxAffordable = availableBalance > 0 ? Math.floor(availableBalance / effectiveCap) : 0;
      const autoLimit =
        mode !== 'PAPER' && availableBalance < 50
          ? 0
          : Math.min(countToPick, Math.max(1, maxAffordable || countToPick));
      const autoPicked = autoLimit > 0
        ? res.candidates
            .filter((c) => !runningSpotPairs.has(c.symbol))
            .slice(0, autoLimit)
            .map((c) => c.symbol)
        : [];
      setSelectedSymbols(autoPicked);
    } finally {
      setIsScanning(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setCoinSearch('');
      setCoinLookupError(null);
      setPilotEnabled(Boolean(pilotConfig?.enabled));
      if (mode !== 'PAPER' && availableBalance <= 0) {
        setCapitalPerBot(0);
      } else if (pilotConfig?.capitalPerBot) {
        setCapitalPerBot(pilotConfig.capitalPerBot);
      } else if (mode === 'PAPER' && capitalPerBot <= 0) {
        setCapitalPerBot(Math.min(1000, Math.max(100, Math.floor((availableBalance || 1000) / 4))));
      }
      if (pilotConfig?.maxConcurrentBots) setDesiredCount(pilotConfig.maxConcurrentBots);
      if (pilotConfig?.strategyPreference) setStrategyPreference(pilotConfig.strategyPreference);
      runScan(pilotConfig?.strategyPreference || strategyPreference, pilotConfig?.maxConcurrentBots || desiredCount);
    }
  }, [isOpen, mode, availableBalance]);

  if (!isOpen) return null;

  const safeCapital =
    mode === 'PAPER'
      ? Math.max(50, Number(capitalPerBot) || 500)
      : Math.max(0, Number(capitalPerBot) || 0);
  const requiresExchangeKey = mode === 'LIVE' || mode === 'DEMO';
  const missingExchangeKey = requiresExchangeKey && !connectedExchangeName;
  const totalRequiredUsdt = selectedSymbols.length * safeCapital;
  const insufficientBalance =
    availableBalance < 50 || safeCapital < 50 || totalRequiredUsdt > availableBalance + 0.01;

  const handleDesiredCountChange = (count: number) => {
    setDesiredCount(count);
    const eligible = candidates.filter((c) => !runningSpotPairs.has(c.symbol));
    setSelectedSymbols(eligible.slice(0, count).map((c) => c.symbol));
  };

  const handleStrategyChange = (nextPref: AutoSpotPilotConfig['strategyPreference']) => {
    setStrategyPreference(nextPref);
    setCandidates((prev) =>
      prev.map((c) => ({
        ...c,
        recommendedStrategy:
          nextPref === 'AUTO'
            ? c.recommendedStrategy
            : nextPref,
      }))
    );
  };

  const toggleSymbol = (sym: string) => {
    if (runningSpotPairs.has(sym)) return;
    setSelectedSymbols((prev) =>
      prev.includes(sym) ? prev.filter((s) => s !== sym) : [...prev, sym]
    );
  };

  const handleTogglePilot = (nextVal: boolean) => {
    setPilotEnabled(nextVal);
    onSavePilotConfig({
      enabled: nextVal,
      maxConcurrentBots: desiredCount,
      capitalPerBot: safeCapital,
      strategyPreference,
    });
  };

  const handleLaunch = () => {
    if (missingExchangeKey || selectedSymbols.length === 0 || insufficientBalance) return;
    const picked = candidates.filter((c) => selectedSymbols.includes(c.symbol));
    onSavePilotConfig({
      enabled: pilotEnabled,
      maxConcurrentBots: desiredCount,
      capitalPerBot: safeCapital,
      strategyPreference,
      lastAutoLaunchAt: Date.now(),
    });
    onDeployAutoBots({
      selectedCandidates: picked,
      capitalPerBot: safeCapital,
      strategyPreference,
    });
    onClose();
  };

  const normalizedSearch = coinSearch.trim().toUpperCase();
  const strippedSearch = normalizedSearch.replace(/[^A-Z0-9]/g, '');
  const filteredCandidates = candidates.filter((c) => {
    if (!normalizedSearch) return true;
    return (
      c.symbol.toUpperCase().includes(normalizedSearch) ||
      c.symbol.toUpperCase().replace('/', '').includes(strippedSearch) ||
      c.baseAsset.toUpperCase().includes(strippedSearch) ||
      (c.name || '').toUpperCase().includes(normalizedSearch)
    );
  });

  const handleLookupSpotCoin = async () => {
    const raw = coinSearch.trim();
    if (!raw || isLookingUpCoin) return;
    setIsLookingUpCoin(true);
    setCoinLookupError(null);
    try {
      const ticker = await validateAndFetchBinancePair(raw);
      const scored = scoreLocalTickersForAutoSpot([ticker], strategyPreference);
      const nextCandidate = scored[0];
      if (!nextCandidate) {
        setCoinLookupError(`"${raw.toUpperCase()}" is not an eligible Spot USDT pair.`);
        return;
      }
      setCandidates((prev) => {
        if (prev.some((p) => p.symbol === nextCandidate.symbol)) return prev;
        return [nextCandidate, ...prev];
      });
      if (!runningSpotPairs.has(nextCandidate.symbol)) {
        setSelectedSymbols((prev) =>
          prev.includes(nextCandidate.symbol) ? prev : [...prev, nextCandidate.symbol]
        );
      }
    } catch (err: any) {
      setCoinLookupError(err?.message || `Pair "${raw.toUpperCase()}" not found on Binance Spot.`);
    } finally {
      setIsLookingUpCoin(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full shadow-2xl overflow-hidden my-4 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/90 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Radar className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold text-white truncate">{copy.title}</h2>
                <span className={`px-2 py-0.5 text-[10px] font-mono rounded font-bold border ${
                  mode === 'LIVE'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : mode === 'DEMO'
                    ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                }`}>
                  {mode} SPOT
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">{copy.subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* Missing API Key Banner for DEMO / LIVE */}
          {missingExchangeKey && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-200">
              <div className="flex items-center gap-2">
                <Key className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  <strong className="font-bold">{mode} Mode</strong> {copy.needApiKey}
                </span>
              </div>
              {onOpenExchangeSettings && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenExchangeSettings();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] whitespace-nowrap"
                >
                  {copy.connectSettings}
                </button>
              )}
            </div>
          )}

          {/* Controls Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1.5">{copy.botCount}</label>
              <div className="grid grid-cols-4 gap-1.5">
                {[1, 2, 3, 5].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => handleDesiredCountChange(cnt)}
                    className={`py-1.5 rounded-lg text-xs font-mono font-bold border transition-all ${
                      desiredCount === cnt
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1.5">
                {copy.capitalPerBot} <span className="text-emerald-400">(Avail: ${availableBalance.toLocaleString('en-US', { maximumFractionDigits: 0 })})</span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={mode === 'PAPER' ? 50 : 0}
                  step={50}
                  value={capitalPerBot}
                  onChange={(e) =>
                    setCapitalPerBot(Math.max(mode === 'PAPER' ? 50 : 0, Number(e.target.value) || 0))
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white font-bold focus:outline-none focus:border-emerald-500"
                />
                {[250, 500, 1000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCapitalPerBot(preset)}
                    className={`px-2 py-1.5 rounded-lg text-[10px] font-mono font-bold border ${
                      capitalPerBot === preset
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    ${preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1.5">{copy.strategy}</label>
              <select
                value={strategyPreference}
                onChange={(e) => handleStrategyChange(e.target.value as AutoSpotPilotConfig['strategyPreference'])}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="AUTO">{copy.autoBest}</option>
                <option value="REAL_SMART_CONFLUENCE">Smart Confluence</option>
                <option value="MACD_CROSS">MACD Uptrend Cross</option>
                <option value="GRID">Grid Trading</option>
                <option value="DCA">DCA Dip Buyer</option>
                <option value="RSI_MOMENTUM">RSI Momentum</option>
              </select>
            </div>
          </div>

          {/* Continuous Auto-Pilot Toggle Row */}
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-cyan-950/25 border border-cyan-800/40">
            <div className="flex items-center gap-2.5 min-w-0">
              <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-cyan-200">{copy.autoPilotLabel}</div>
                <div className="text-[11px] text-slate-400 truncate">{copy.autoPilotHint}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleTogglePilot(!pilotEnabled)}
              className={`px-3 py-1 rounded-full text-[11px] font-mono font-bold border transition-all shrink-0 ${
                pilotEnabled
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow'
                  : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
              }`}
            >
              {pilotEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Scan & Coin Search Toolbar */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-slate-400 font-mono text-[11px]">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 font-bold">
                  {scanSource === 'BINANCE_SPOT_SCANNER' ? 'BINANCE LIVE SCAN' : 'LOCAL TRACKED SCAN'}
                </span>
                {scannedPairsCount > 0 && <span>{scannedPairsCount} USDT pairs analyzed</span>}
              </div>

              <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
                <div className="relative flex-1 sm:w-52">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={coinSearch}
                    onChange={(e) => {
                      setCoinSearch(e.target.value);
                      setCoinLookupError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (filteredCandidates.length === 0) {
                          void handleLookupSpotCoin();
                        }
                      }
                    }}
                    placeholder={
                      language === 'ta'
                        ? 'நாணயம் தேடுக (DOGE, SOL...)'
                        : 'Search coin (BTC, SOL, DOGE...)'
                    }
                    aria-label="Search scanned Spot coins"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-lg pl-8 pr-7 py-1.5 text-xs text-white font-mono placeholder-slate-500 focus:outline-none"
                  />
                  {coinSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setCoinSearch('');
                        setCoinLookupError(null);
                      }}
                      aria-label="Clear coin search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 rounded cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => runScan()}
                  disabled={isScanning}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 font-bold text-[11px] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
                  <span>{copy.rescan}</span>
                </button>
              </div>
            </div>

            {coinLookupError && (
              <div className="text-[11px] font-mono text-red-400">{coinLookupError}</div>
            )}
          </div>

          {/* Candidates List */}
          {isScanning && candidates.length === 0 ? (
            <div className="py-12 text-center text-xs text-cyan-300 font-mono flex flex-col items-center gap-2">
              <RefreshCw className="w-6 h-6 animate-spin" />
              <span>{copy.scanning}</span>
            </div>
          ) : filteredCandidates.length === 0 ? (
            <div className="py-8 px-4 text-center bg-slate-950/60 border border-slate-800 rounded-xl space-y-2.5">
              <div className="text-xs text-slate-400 font-mono">
                No scanned candidate matches "{coinSearch.trim().toUpperCase()}"
              </div>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                {coinSearch.trim() && (
                  <button
                    type="button"
                    onClick={() => void handleLookupSpotCoin()}
                    disabled={isLookingUpCoin}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs font-mono cursor-pointer"
                  >
                    {isLookingUpCoin
                      ? 'Searching Binance...'
                      : `Find "${coinSearch.trim().toUpperCase()}" on Binance Spot`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setCoinSearch('');
                    setCoinLookupError(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-mono cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredCandidates.map((c) => {
                const isRunning = runningSpotPairs.has(c.symbol);
                const isSelected = selectedSymbols.includes(c.symbol);
                const effectiveStrategy =
                  strategyPreference === 'AUTO' ? c.recommendedStrategy : strategyPreference;
                return (
                  <button
                    key={c.symbol}
                    type="button"
                    disabled={isRunning}
                    onClick={() => toggleSymbol(c.symbol)}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      isRunning
                        ? 'bg-slate-950/40 border-slate-800/70 opacity-60 cursor-not-allowed'
                        : isSelected
                        ? 'bg-emerald-500/10 border-emerald-500/60 shadow-md shadow-emerald-950/30'
                        : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2">
                        <div className={`w-4 h-4 rounded flex items-center justify-center border ${
                          isRunning
                            ? 'bg-slate-800 border-slate-700 text-slate-500'
                            : isSelected
                            ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                            : 'bg-slate-900 border-slate-700'
                        }`}>
                          {(isSelected || isRunning) && <Check className="w-3 h-3" />}
                        </div>
                        <span className="font-bold text-sm text-white">{c.symbol}</span>
                        <span className="text-xs font-mono text-slate-300 tabular-nums">
                          ${c.price.toLocaleString()}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {c.isUptrend && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[9px] font-mono font-bold">
                            UPTREND
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-[10px] font-mono font-bold">
                          {copy.score}: {c.score}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono mb-1.5">
                      <span className={`inline-flex items-center gap-0.5 font-bold ${
                        c.change24h >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}>
                        {c.change24h >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                        {c.change24h >= 0 ? '+' : ''}{c.change24h}%
                      </span>
                      <span className="text-slate-400">{copy.volatility}: {c.volatilityPct}%</span>
                      <span className="text-slate-400">{copy.vol24h}: ${Math.round(c.volume24h / 1_000_000)}M</span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] font-mono text-emerald-300 font-bold">
                        {isRunning ? copy.alreadyRunning : effectiveStrategy}
                      </span>
                      <span className="text-[10px] text-slate-400 truncate">{c.reason}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {insufficientBalance && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 font-mono">
              ⚠️ {copy.insufficientBal} (Needed: ${totalRequiredUsdt.toLocaleString()} USDT)
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-900/95 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs font-mono text-slate-400 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>
              {selectedSymbols.length} {copy.spotsSelected} · Total Allocation:{' '}
              <strong className="text-white">${totalRequiredUsdt.toLocaleString()} USDT</strong>
            </span>
          </div>

          <button
            type="button"
            disabled={missingExchangeKey || selectedSymbols.length === 0 || insufficientBalance}
            onClick={handleLaunch}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold text-xs flex items-center gap-2 shadow-lg transition-all"
          >
            <Zap className="w-4 h-4" />
            <span>
              {copy.launchCta} ({selectedSymbols.length} {copy.spotsSelected})
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
