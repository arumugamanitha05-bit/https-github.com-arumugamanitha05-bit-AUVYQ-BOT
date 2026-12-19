import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Flame,
  Zap,
  RefreshCw,
  Check,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  Key,
  Sparkles,
} from 'lucide-react';
import {
  AutoFuturesCandidate,
  AutoFuturesPilotConfig,
  BotModel,
  CryptoTicker,
  Mode,
} from '../../types/trading';
import { Language } from '../../services/languageService';
import { fetchAutoFuturesOpportunities } from '../../services/futuresAutoScanner';

interface AutoFuturesLauncherModalProps {
  isOpen: boolean;
  onClose: () => void;
  tickers: CryptoTicker[];
  bots: BotModel[];
  mode: Mode;
  availableBalance: number;
  connectedFuturesExchangeName?: string | null;
  onOpenExchangeSettings?: () => void;
  language?: Language;
  pilotConfig?: AutoFuturesPilotConfig;
  onSavePilotConfig: (cfg: AutoFuturesPilotConfig) => void;
  onDeployAutoFuturesBots: (params: {
    selectedCandidates: AutoFuturesCandidate[];
    capitalPerBot: number;
    leverage: number;
    marginType: 'ISOLATED' | 'CROSS';
    sidePreference: AutoFuturesPilotConfig['sidePreference'];
  }) => void;
}

const COPY = {
  en: {
    title: 'Auto Futures Scanner & Bot Launcher',
    subtitle: 'Scans Binance USD-M perpetual coins & deploys Isolated Futures bots across Paper, Demo Testnet, or Live Mainnet',
    rescan: 'Re-Scan Futures',
    scanning: 'Scanning live Binance USD-M Futures contracts...',
    botCount: 'Futures Bots',
    capitalPerBot: 'Isolated Margin / Bot',
    leverage: 'Leverage & Margin',
    sideBias: 'Side Bias',
    autoBest: 'Auto Trend Bias',
    autoPilotLabel: 'Continuous Auto-Futures Pilot',
    autoPilotHint: 'Automatically picks top active Binance perpetual prices & runs isolated Futures bots',
    launchCta: 'Launch Futures Bots',
    futuresSelected: 'Futures Bots',
    alreadyRunning: 'Running',
    score: 'Score',
    vol24h: 'Perp Vol',
    funding: 'Funding',
    missingKeyNotice: 'Connect a Futures Exchange API Key & Secret Key in Settings before deploying Futures bots in this mode.',
    insufficientBal: 'Available Futures margin is below $50 minimum for launching a bot.',
  },
  ta: {
    title: 'Auto Futures பாட் உருவாக்கி',
    subtitle: 'Isolated Margin & Stop-Loss பாதுகாப்புடன் Paper, Demo Testnet அல்லது Live Mainnet Futures இயங்கும்',
    rescan: 'மீண்டும் Scan செய்',
    scanning: 'Binance USD-M Futures சந்தை ஆய்வு செய்யப்படுகிறது...',
    botCount: 'Futures பாட்கள்',
    capitalPerBot: 'ஒரு பாட் Margin (USDT)',
    leverage: 'Leverage & Margin',
    sideBias: 'திசை (Side)',
    autoBest: 'தானியங்கி சிறந்த திசை',
    autoPilotLabel: 'தொடர் Auto-Futures Pilot',
    autoPilotHint: 'நேரடி Binance Futures விலைகளில் தானாக Futures bots உருவாக்கி வர்த்தகம் செய்யும்',
    launchCta: 'Futures பாட் தொடங்கு',
    futuresSelected: 'Futures பாட்கள்',
    alreadyRunning: 'இயங்குகிறது',
    score: 'மதிப்பெண்',
    vol24h: 'Perp அளவு',
    funding: 'Funding',
    missingKeyNotice: 'இந்த mode-ல் Futures bots தொடங்க Settings-ல் Futures API Key & Secret Key இணைக்கவும்.',
    insufficientBal: 'புதிய Futures பாட் தொடங்க குறைந்தது $50 USDT இருப்பு தேவை.',
  },
  si: {
    title: 'Auto Futures ස්කෑනරය සහ බොට්',
    subtitle: 'Isolated Margin සහ Stop-Loss සමඟ Paper, Demo Testnet හෝ Live Mainnet Futures ධාවනය වේ',
    rescan: 'නැවත Scan කරන්න',
    scanning: 'Binance USD-M Futures වෙළඳපොළ පරීක්ෂා වෙමින් පවතී...',
    botCount: 'Futures බොට් ගණන',
    capitalPerBot: 'Isolated Margin / බොට්',
    leverage: 'Leverage & Margin',
    sideBias: 'දිශාව',
    autoBest: 'ස්වයංක්‍රීය දිශාව',
    autoPilotLabel: 'අඛණ්ඩ Auto-Futures Pilot',
    autoPilotHint: 'සජීවී Binance Perpetual මිල ගණන් මත ස්වයංක්‍රීයව Futures බොට් ක්‍රියාත්මක කරයි',
    launchCta: 'Futures අරඹන්න',
    futuresSelected: 'Futures බොට්ස්',
    alreadyRunning: 'ක්‍රියාත්මකයි',
    score: 'ලකුණු',
    vol24h: 'Perp පරිමාව',
    funding: 'Funding',
    missingKeyNotice: 'මෙම mode හි Futures බොට් දියත් කිරීමට Settings හි Futures API Key සහ Secret එක් කරන්න.',
    insufficientBal: 'නව Futures බොට් එකක් සෑදීමට අවම වශයෙන් $50 USDT අවශ්‍යයි.',
  },
};

export const AutoFuturesLauncherModal: React.FC<AutoFuturesLauncherModalProps> = ({
  isOpen,
  onClose,
  tickers = [],
  bots = [],
  mode,
  availableBalance,
  connectedFuturesExchangeName = null,
  onOpenExchangeSettings,
  language = 'en',
  pilotConfig,
  onSavePilotConfig,
  onDeployAutoFuturesBots,
}) => {
  const copy = COPY[language] || COPY.en;
  const [candidates, setCandidates] = useState<AutoFuturesCandidate[]>([]);
  const [scanSource, setScanSource] = useState<'BINANCE_FUTURES_SCANNER' | 'LOCAL_FUTURES_FALLBACK'>('BINANCE_FUTURES_SCANNER');
  const [scannedContractsCount, setScannedContractsCount] = useState<number>(0);
  const [isScanning, setIsScanning] = useState<boolean>(false);

  const [desiredCount, setDesiredCount] = useState<number>(pilotConfig?.maxConcurrentBots || 2);
  const [capitalPerBot, setCapitalPerBot] = useState<number>(() => {
    if (mode !== 'PAPER' && availableBalance <= 0) return 0;
    if (pilotConfig?.capitalPerBot && (mode === 'PAPER' || availableBalance >= pilotConfig.capitalPerBot)) {
      return pilotConfig.capitalPerBot;
    }
    return mode === 'PAPER' ? 300 : Math.min(300, Math.floor(availableBalance / 2));
  });
  const [leverage, setLeverage] = useState<number>(Math.max(1, Math.min(10, pilotConfig?.leverage || 3)));
  const [marginType, setMarginType] = useState<'ISOLATED' | 'CROSS'>(
    pilotConfig?.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED'
  );
  const [sidePreference, setSidePreference] = useState<AutoFuturesPilotConfig['sidePreference']>(
    pilotConfig?.sidePreference || 'AUTO'
  );
  const [pilotEnabled, setPilotEnabled] = useState<boolean>(Boolean(pilotConfig?.enabled));
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>([]);

  const runningFuturesPairs = useMemo(
    () =>
      new Set(
        (Array.isArray(bots) ? bots : [])
          .filter(
            (b) =>
              b &&
              (b.mode || 'PAPER') === mode &&
              b.status === 'RUNNING' &&
              b.strategy === 'FUTURES_GRID'
          )
          .map((b) => b.pair)
      ),
    [bots, mode]
  );

  const runScan = async (
    sidePref: AutoFuturesPilotConfig['sidePreference'] = sidePreference,
    levVal: number = leverage,
    countToPick: number = desiredCount
  ) => {
    setIsScanning(true);
    try {
      const res = await fetchAutoFuturesOpportunities({
        fallbackTickers: tickers,
        limit: 16,
        sidePreference: sidePref,
        leverage: levVal,
      });
      setCandidates(res.candidates);
      setScanSource(res.source);
      setScannedContractsCount(res.scannedContracts);

      const effectiveCap = mode === 'PAPER' ? Math.max(50, capitalPerBot || 300) : Math.max(50, capitalPerBot || 0);
      const maxAffordable = availableBalance > 0 ? Math.floor(availableBalance / effectiveCap) : 0;
      const autoLimit =
        mode !== 'PAPER' && availableBalance < 50
          ? 0
          : Math.min(countToPick, Math.max(1, maxAffordable || countToPick));
      const autoPicked = autoLimit > 0
        ? res.candidates
            .filter((c) => !runningFuturesPairs.has(c.symbol))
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
      setPilotEnabled(Boolean(pilotConfig?.enabled));
      if (mode !== 'PAPER' && availableBalance <= 0) {
        setCapitalPerBot(0);
      } else if (pilotConfig?.capitalPerBot) {
        setCapitalPerBot(pilotConfig.capitalPerBot);
      } else if (mode === 'PAPER' && capitalPerBot <= 0) {
        setCapitalPerBot(300);
      }
      if (pilotConfig?.maxConcurrentBots) setDesiredCount(pilotConfig.maxConcurrentBots);
      if (pilotConfig?.leverage) setLeverage(Math.max(1, Math.min(10, pilotConfig.leverage)));
      setMarginType(pilotConfig?.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED');
      if (pilotConfig?.sidePreference) setSidePreference(pilotConfig.sidePreference);
      void runScan(
        pilotConfig?.sidePreference || sidePreference,
        Math.max(1, Math.min(10, pilotConfig?.leverage || leverage)),
        pilotConfig?.maxConcurrentBots || desiredCount
      );
    }
  }, [isOpen, mode, availableBalance]);

  if (!isOpen) return null;

  const safeCapital =
    mode === 'PAPER'
      ? Math.max(50, Number(capitalPerBot) || 300)
      : Math.max(0, Number(capitalPerBot) || 0);
  const safeLeverage = Math.max(1, Math.min(10, Math.round(leverage || 3)));
  const requiresFuturesKey = mode === 'DEMO' || mode === 'LIVE';
  const missingFuturesKey = requiresFuturesKey && !connectedFuturesExchangeName;
  const totalRequiredUsdt = selectedSymbols.length * safeCapital;
  const insufficientBalance =
    availableBalance < 50 || safeCapital < 50 || totalRequiredUsdt > availableBalance + 0.01;

  const handleDesiredCountChange = (count: number) => {
    setDesiredCount(count);
    const eligible = candidates.filter((c) => !runningFuturesPairs.has(c.symbol));
    setSelectedSymbols(eligible.slice(0, count).map((c) => c.symbol));
  };

  const toggleSymbol = (sym: string) => {
    if (runningFuturesPairs.has(sym)) return;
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
      leverage: safeLeverage,
      marginType,
      sidePreference,
      userSetLeverage: true,
    });
  };

  const handleLaunch = () => {
    if (missingFuturesKey || selectedSymbols.length === 0 || insufficientBalance) return;
    const picked = candidates.filter((c) => selectedSymbols.includes(c.symbol));
    onSavePilotConfig({
      enabled: pilotEnabled,
      maxConcurrentBots: desiredCount,
      capitalPerBot: safeCapital,
      leverage: safeLeverage,
      marginType,
      sidePreference,
      lastAutoLaunchAt: Date.now(),
      userSetLeverage: true,
    });
    onDeployAutoFuturesBots({
      selectedCandidates: picked,
      capitalPerBot: safeCapital,
      leverage: safeLeverage,
      marginType,
      sidePreference,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full shadow-2xl overflow-hidden my-4 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/90 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <Flame className="w-5 h-5" />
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
                  {mode === 'PAPER'
                    ? 'PAPER USD-M FUTURES (VIRTUAL)'
                    : connectedFuturesExchangeName
                    ? `${mode} FUTURES · ${connectedFuturesExchangeName}`
                    : `${mode} · FUTURES API KEY REQUIRED`}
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
          {missingFuturesKey && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
              <div className="flex items-center gap-2">
                <Key className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{copy.missingKeyNotice}</span>
              </div>
              {onOpenExchangeSettings && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenExchangeSettings();
                  }}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg transition-colors cursor-pointer"
                >
                  Add {mode === 'DEMO' ? 'Demo/Testnet' : 'Live'} Futures Key →
                </button>
              )}
            </div>
          )}

          {/* Controls Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1.5">{copy.botCount}</label>
              <div className="grid grid-cols-4 gap-1.5">
                {[1, 2, 3, 4].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => handleDesiredCountChange(cnt)}
                    className={`py-1.5 rounded-lg text-xs font-mono font-bold border transition-all ${
                      desiredCount === cnt
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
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
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white font-bold focus:outline-none focus:border-amber-500"
                />
                {[200, 300, 500].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCapitalPerBot(preset)}
                    className={`px-2 py-1.5 rounded-lg text-[10px] font-mono font-bold border ${
                      capitalPerBot === preset
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    ${preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-[11px] font-mono text-slate-400 mb-1.5">Leverage (1x–10x)</label>
                <select
                  value={safeLeverage}
                  onChange={(e) => {
                    const nextLev = Math.max(1, Math.min(10, Number(e.target.value) || 3));
                    setLeverage(nextLev);
                    onSavePilotConfig({
                      enabled: pilotEnabled,
                      maxConcurrentBots: desiredCount,
                      capitalPerBot: safeCapital,
                      leverage: nextLev,
                      marginType,
                      sidePreference,
                      userSetLeverage: true,
                    });
                  }}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-amber-300 font-bold focus:outline-none focus:border-amber-500"
                >
                  {[1, 2, 3, 4, 5, 6, 8, 10].map((lev) => (
                    <option key={lev} value={lev}>{lev}x</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-mono text-slate-400 mb-1.5">Margin Mode</label>
                <div className="grid grid-cols-2 gap-1">
                  {(['ISOLATED', 'CROSS'] as const).map((mType) => (
                    <button
                      key={mType}
                      type="button"
                      onClick={() => {
                        setMarginType(mType);
                        onSavePilotConfig({
                          enabled: pilotEnabled,
                          maxConcurrentBots: desiredCount,
                          capitalPerBot: safeCapital,
                          leverage: safeLeverage,
                          marginType: mType,
                          sidePreference,
                          userSetLeverage: true,
                        });
                      }}
                      className={`py-1.5 rounded-lg text-[10px] font-mono font-bold border transition-colors cursor-pointer ${
                        marginType === mType
                          ? mType === 'CROSS'
                            ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      {mType}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Side Bias & Continuous Auto-Futures Pilot Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-amber-950/20 border border-amber-700/40">
            <div className="flex items-center gap-2.5 min-w-0">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-amber-200">{copy.autoPilotLabel}</div>
                <div className="text-[11px] text-slate-400 truncate">{copy.autoPilotHint}</div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <select
                value={sidePreference}
                onChange={(e) => setSidePreference(e.target.value as AutoFuturesPilotConfig['sidePreference'])}
                className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-mono text-white"
              >
                <option value="AUTO">{copy.autoBest}</option>
                <option value="LONG">LONG Only</option>
                <option value="SHORT">SHORT Only</option>
              </select>
              <button
                type="button"
                onClick={() => handleTogglePilot(!pilotEnabled)}
                className={`px-3 py-1 rounded-full text-[11px] font-mono font-bold border transition-all ${
                  pilotEnabled
                    ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                    : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
                }`}
              >
                {pilotEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          {/* Scan Toolbar */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-400 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold">
                {scanSource === 'BINANCE_FUTURES_SCANNER' ? 'BINANCE USD-M FUTURES LIVE' : 'LOCAL TRACKED PERPS'}
              </span>
              {scannedContractsCount > 0 && <span>{scannedContractsCount} real perpetual contracts verified</span>}
            </div>
            <button
              type="button"
              onClick={() => runScan()}
              disabled={isScanning}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold text-[11px] flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
              <span>{copy.rescan}</span>
            </button>
          </div>

          {/* Candidates List */}
          {isScanning && candidates.length === 0 ? (
            <div className="py-12 text-center text-xs text-amber-300 font-mono flex flex-col items-center gap-2">
              <RefreshCw className="w-6 h-6 animate-spin" />
              <span>{copy.scanning}</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {candidates.map((c) => {
                const isRunning = runningFuturesPairs.has(c.symbol);
                const isSelected = selectedSymbols.includes(c.symbol);
                const effectiveSide = sidePreference === 'AUTO' ? c.recommendedSide : sidePreference;
                return (
                  <button
                    key={c.contractSymbol}
                    type="button"
                    disabled={isRunning}
                    onClick={() => toggleSymbol(c.symbol)}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      isRunning
                        ? 'bg-slate-950/40 border-slate-800/70 opacity-60 cursor-not-allowed'
                        : isSelected
                        ? 'bg-amber-500/10 border-amber-500/60 shadow-md shadow-amber-950/30'
                        : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2">
                        <div className={`w-4 h-4 rounded flex items-center justify-center border ${
                          isRunning
                            ? 'bg-slate-800 border-slate-700 text-slate-500'
                            : isSelected
                            ? 'bg-amber-500 border-amber-400 text-slate-950'
                            : 'bg-slate-900 border-slate-700'
                        }`}>
                          {(isSelected || isRunning) && <Check className="w-3 h-3" />}
                        </div>
                        <span className="font-bold text-sm text-white">{c.contractSymbol}</span>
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
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-mono font-bold">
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
                      <span className="text-slate-400">{copy.funding}: {c.fundingRatePct >= 0 ? '+' : ''}{c.fundingRatePct}%</span>
                      <span className="text-slate-400">{copy.vol24h}: ${Math.round(c.volume24h / 1_000_000)}M</span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] font-mono text-amber-300 font-bold">
                        {isRunning ? copy.alreadyRunning : `${safeLeverage}x ${effectiveSide}`}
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
            <ShieldCheck className="w-4 h-4 text-amber-400" />
            <span>
              {selectedSymbols.length} {copy.futuresSelected} ({safeLeverage}x {marginType}) · Margin:{' '}
              <strong className="text-white">${totalRequiredUsdt.toLocaleString()} USDT</strong>
            </span>
          </div>

          <button
            type="button"
            disabled={missingFuturesKey || selectedSymbols.length === 0 || insufficientBalance}
            onClick={handleLaunch}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold text-xs flex items-center gap-2 shadow-lg transition-all"
          >
            <Zap className="w-4 h-4" />
            <span>
              {copy.launchCta} ({selectedSymbols.length} {copy.futuresSelected})
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
