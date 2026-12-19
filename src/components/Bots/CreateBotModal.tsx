import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Bot,
  Sparkles,
  Sliders,
  ShieldCheck,
  Key,
  Radar,
  Search,
  BookOpen,
  BarChart2,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import {
  StrategyType,
  CryptoTicker,
  Mode,
  BotModel,
  AiBotDraft,
  BacktestInterval,
  BacktestPeriod,
  BacktestResult,
} from '../../types/trading';
import { Language } from '../../services/languageService';
import { fetchAutoSpotOpportunities } from '../../services/spotAutoScanner';
import { fetchAllBinancePairs, validateAndFetchBinancePair } from '../../services/marketData';
import { fetchBacktestCandles, runConfiguredBacktest } from '../../services/backtestEngine';
import { evaluatePreLaunchBacktest, getStrategyPlaybookEntry } from '../../services/strategyPlaybook';
import { getOptionalFirebaseAuthHeaders } from '../../services/firebase';

interface CreateBotModalProps {
  isOpen: boolean;
  onClose: () => void;
  tickers: CryptoTicker[];
  selectedSymbol?: string;
  mode: Mode;
  paperBalance: number;
  futuresPaperBalance?: number;
  connectedExchangeName?: string | null;
  onOpenExchangeSettings?: () => void;
  language?: Language;
  initialDraft?: AiBotDraft | null;
  existingBots?: BotModel[];
  onEnsureTicker?: (ticker: CryptoTicker) => void;
  onCreateBot: (bot: Partial<BotModel>) => void;
}

export const CreateBotModal: React.FC<CreateBotModalProps> = ({
  isOpen,
  onClose,
  tickers,
  selectedSymbol = 'BTC/USDT',
  mode,
  paperBalance,
  futuresPaperBalance = 5000,
  connectedExchangeName = null,
  onOpenExchangeSettings,
  language = 'en',
  initialDraft = null,
  existingBots = [],
  onEnsureTicker,
  onCreateBot,
}) => {
  const [botName, setBotName] = useState('My Automated Bot');
  const [strategy, setStrategy] = useState<StrategyType>('GRID');
  const [symbol, setSymbol] = useState(selectedSymbol);
  const [investment, setInvestment] = useState<string>(mode === 'PAPER' ? '5000' : '');

  const initialTicker = tickers.find((t) => t.symbol === selectedSymbol) || tickers[0];
  const initialPrice = initialTicker?.price && initialTicker.price > 0 ? initialTicker.price : 0;
  const [lowerPrice, setLowerPrice] = useState<string>(initialPrice > 0 ? (initialPrice * 0.94).toFixed(2) : '');
  const [upperPrice, setUpperPrice] = useState<string>(initialPrice > 0 ? (initialPrice * 1.06).toFixed(2) : '');
  const [gridCount, setGridCount] = useState<number>(8);

  // DCA params
  const [baseOrder, setBaseOrder] = useState<string>(mode === 'PAPER' ? '500' : '');
  const [safetyOrder, setSafetyOrder] = useState<string>(mode === 'PAPER' ? '1000' : '');
  const [maxSafety, setMaxSafety] = useState<number>(3);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // RSI params
  const [rsiBuy, setRsiBuy] = useState<number>(44);
  const [rsiSell, setRsiSell] = useState<number>(58);

  // Take profit / Stop loss & Trailing Profit Protection
  const [takeProfit, setTakeProfit] = useState<number>(3.5);
  const [stopLoss, setStopLoss] = useState<number>(2.0);
  const [trailingStopEnabled, setTrailingStopEnabled] = useState<boolean>(true);
  const [trailingStopPercent, setTrailingStopPercent] = useState<number>(1.0);
  const [trailingUpGridEnabled, setTrailingUpGridEnabled] = useState<boolean>(false);
  const [autoPauseOnTradeClose, setAutoPauseOnTradeClose] = useState<boolean>(true);

  // Futures params (Isolated Margin Paper / Demo / Live)
  const [futuresLeverage, setFuturesLeverage] = useState<number>(3);
  const [futuresSide, setFuturesSide] = useState<'AUTO' | 'LONG' | 'SHORT'>('AUTO');
  const [marginType, setMarginType] = useState<'CROSS' | 'ISOLATED'>('ISOLATED');
  const [multiTpEnabled, setMultiTpEnabled] = useState<boolean>(true);
  const [tp1Percent, setTp1Percent] = useState<number>(3.0);
  const [tp2Percent, setTp2Percent] = useState<number>(6.0);
  const [tp3Percent, setTp3Percent] = useState<number>(10.0);
  const [tp1ClosePercent, setTp1ClosePercent] = useState<number>(35);
  const [tp2ClosePercent, setTp2ClosePercent] = useState<number>(35);
  const [moveSlOnTp1, setMoveSlOnTp1] = useState<boolean>(true);

  // AI State
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiAnalysisText, setAiAnalysisText] = useState<string | null>(null);
  const [isPickingBestPair, setIsPickingBestPair] = useState(false);
  const [autoPickedReason, setAutoPickedReason] = useState<string | null>(null);

  // Full Binance Coin Catalog & Search State
  const [catalogPairs, setCatalogPairs] = useState<CryptoTicker[]>([]);
  const [isLoadingPairs, setIsLoadingPairs] = useState(false);
  const [pairSearch, setPairSearch] = useState('');
  const [pairLookupError, setPairLookupError] = useState<string | null>(null);

  // Pre-Launch Quick Backtest State
  const [quickBacktestPeriod, setQuickBacktestPeriod] = useState<'7D' | '30D'>('7D');
  const [isRunningBacktest, setIsRunningBacktest] = useState(false);
  const [quickBacktestResult, setQuickBacktestResult] = useState<BacktestResult | null>(null);
  const [quickBacktestSignature, setQuickBacktestSignature] = useState<string>('');
  const [quickBacktestError, setQuickBacktestError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const targetSym = initialDraft?.symbol || selectedSymbol;
      setSymbol(targetSym);
      setPairSearch('');
      setPairLookupError(null);
      setSubmitError(null);
      const t = tickers.find((tk) => tk.symbol === targetSym) || tickers[0];

      if (initialDraft) {
        if (initialDraft.name) setBotName(initialDraft.name);
        if (initialDraft.strategy) setStrategy(initialDraft.strategy);
        if (initialDraft.investmentAmount) {
          setInvestment(String(initialDraft.investmentAmount));
        } else {
          setInvestment(
            mode === 'PAPER'
              ? initialDraft.strategy === 'FUTURES_GRID'
                ? '300'
                : '5000'
              : ''
          );
        }
        if (initialDraft.lowerPrice) {
          setLowerPrice(String(initialDraft.lowerPrice));
        } else if (t && t.price > 0) {
          setLowerPrice((t.price * 0.94).toFixed(2));
        } else {
          setLowerPrice('');
        }
        if (initialDraft.upperPrice) {
          setUpperPrice(String(initialDraft.upperPrice));
        } else if (t && t.price > 0) {
          setUpperPrice((t.price * 1.06).toFixed(2));
        } else {
          setUpperPrice('');
        }
        if (initialDraft.gridCount) setGridCount(initialDraft.gridCount);
        if (initialDraft.baseOrderSize !== undefined) {
          setBaseOrder(String(initialDraft.baseOrderSize));
        } else if (mode !== 'PAPER') {
          setBaseOrder('');
        }
        if (initialDraft.safetyOrderSize !== undefined) {
          setSafetyOrder(String(initialDraft.safetyOrderSize));
        } else if (mode !== 'PAPER') {
          setSafetyOrder('');
        }
        if (initialDraft.maxSafetyOrders !== undefined) setMaxSafety(initialDraft.maxSafetyOrders);
        if (initialDraft.rsiBuyThreshold !== undefined) setRsiBuy(initialDraft.rsiBuyThreshold);
        if (initialDraft.rsiSellThreshold !== undefined) setRsiSell(initialDraft.rsiSellThreshold);
        if (initialDraft.takeProfitPercent !== undefined) setTakeProfit(initialDraft.takeProfitPercent);
        if (initialDraft.stopLossPercent !== undefined) setStopLoss(initialDraft.stopLossPercent);
        if (initialDraft.trailingStopEnabled !== undefined) setTrailingStopEnabled(initialDraft.trailingStopEnabled);
        if (initialDraft.trailingStopPercent !== undefined) setTrailingStopPercent(initialDraft.trailingStopPercent);
        if (initialDraft.trailingUpGridEnabled !== undefined) setTrailingUpGridEnabled(initialDraft.trailingUpGridEnabled);
        setAutoPauseOnTradeClose(initialDraft.autoPauseOnTradeClose ?? true);
        if (initialDraft.leverage !== undefined) setFuturesLeverage(Math.max(1, Math.min(10, initialDraft.leverage)));
        setFuturesSide(initialDraft.futuresSide || 'AUTO');
        setMarginType(initialDraft.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED');
        setMultiTpEnabled(initialDraft.multiTpEnabled ?? true);
        setMoveSlOnTp1(initialDraft.moveSlOnTp1 ?? true);
        if (initialDraft.tp1ClosePercent !== undefined) setTp1ClosePercent(initialDraft.tp1ClosePercent);
        else setTp1ClosePercent(35);
        if (initialDraft.tp2ClosePercent !== undefined) setTp2ClosePercent(initialDraft.tp2ClosePercent);
        else setTp2ClosePercent(35);
        if (initialDraft.strategy === 'FUTURES_GRID') {
          const baseTp3 = initialDraft.tp3Percent ?? initialDraft.takeProfitPercent ?? 10.0;
          setTp3Percent(baseTp3);
          setTp2Percent(initialDraft.tp2Percent ?? Number((baseTp3 * 0.6).toFixed(1)));
          setTp1Percent(initialDraft.tp1Percent ?? Number((baseTp3 * 0.3).toFixed(1)));
          if (initialDraft.takeProfitPercent === undefined) setTakeProfit(baseTp3);
          if (initialDraft.stopLossPercent === undefined || initialDraft.stopLossPercent < 1.5) setStopLoss(4.0);
          if (initialDraft.trailingStopPercent === undefined) setTrailingStopPercent(0.6);
        }
        setAiAnalysisText(initialDraft.rationale || 'Loaded strategy parameters from Backtest / AUVYQ AI.');
      } else {
        setAiAnalysisText(null);
        setAutoPickedReason(null);
        setInvestment(mode === 'PAPER' ? (strategy === 'FUTURES_GRID' ? '300' : '5000') : '');
        setBaseOrder(mode === 'PAPER' ? '500' : '');
        setSafetyOrder(mode === 'PAPER' ? '1000' : '');
        setStopLoss(strategy === 'FUTURES_GRID' ? 4.0 : 2.0);
        setTakeProfit(strategy === 'FUTURES_GRID' ? 10.0 : strategy === 'SCALP' ? 1.4 : 3.5);
        setMultiTpEnabled(true);
        setTp1Percent(3.0);
        setTp2Percent(6.0);
        setTp3Percent(10.0);
        setTp1ClosePercent(35);
        setTp2ClosePercent(35);
        setMoveSlOnTp1(true);
        setTrailingStopPercent(strategy === 'FUTURES_GRID' ? 0.6 : 1.0);
        setTrailingUpGridEnabled(false);
        setAutoPauseOnTradeClose(true);
        setMarginType('ISOLATED');
        if (t && t.price > 0) {
          setLowerPrice((t.price * 0.94).toFixed(2));
          setUpperPrice((t.price * 1.06).toFixed(2));
        } else {
          setLowerPrice('');
          setUpperPrice('');
        }
      }
      setQuickBacktestResult(null);
      setQuickBacktestSignature('');
      setQuickBacktestError(null);
    }
  }, [isOpen, selectedSymbol, initialDraft, mode]);

  const handleAutoPickBestPair = async () => {
    setIsPickingBestPair(true);
    setAutoPickedReason(null);
    try {
      const res = await fetchAutoSpotOpportunities({
        fallbackTickers: tickers,
        limit: 10,
        strategyPreference: 'AUTO',
      });
      const activeModePairs = new Set(
        existingBots
          .filter((b) => (b.mode || 'PAPER') === mode && b.status === 'RUNNING')
          .map((b) => b.pair)
      );
      const best =
        res.candidates.find((c) => !activeModePairs.has(c.symbol)) ||
        res.candidates[0];
      if (!best) return;

      const decimals = best.price < 0.1 ? 6 : best.price < 10 ? 4 : 2;
      const newTickerObj: CryptoTicker = {
        symbol: best.symbol,
        name: best.baseAsset,
        baseAsset: best.baseAsset,
        quoteAsset: 'USDT',
        price: Number(best.price.toFixed(decimals)),
        change24h: best.change24h,
        high24h: Number((best.price * 1.03).toFixed(decimals)),
        low24h: Number((best.price * 0.97).toFixed(decimals)),
        volume24h: best.volume24h,
        sparkline: Array.from({ length: 7 }, () => Number(best.price.toFixed(decimals))),
        timestamp: Date.now(),
        source: 'SYNTHETIC',
        isSynthetic: true,
      };
      if (onEnsureTicker && !tickers.some((t) => t.symbol === best.symbol)) {
        onEnsureTicker(newTickerObj);
      }

      setSymbol(best.symbol);
      if (strategy !== 'FUTURES_GRID') {
        setStrategy(best.recommendedStrategy);
      }
      setBotName(`Auto ${best.baseAsset} ${strategy === 'FUTURES_GRID' ? 'Futures' : best.recommendedStrategy.replace('_', ' ')}`);
      setLowerPrice((best.price * 0.94).toFixed(decimals));
      setUpperPrice((best.price * 1.06).toFixed(decimals));
      setAutoPickedReason(
        `Auto-Selected ${best.symbol} (Score ${best.score} · ${best.reason || `24h ${best.change24h >= 0 ? '+' : ''}${best.change24h.toFixed(2)}%`})`
      );
    } finally {
      setIsPickingBestPair(false);
    }
  };

  const marketCatalogType = 'SPOT';

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setIsLoadingPairs(true);
    fetchAllBinancePairs(marketCatalogType, '', 1000)
      .then((res) => {
        if (!cancelled && res.tickers.length > 0) {
          setCatalogPairs(res.tickers);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingPairs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, marketCatalogType]);

  const allAvailableTickers = useMemo(() => {
    const map = new Map<string, CryptoTicker>();
    for (const t of tickers) map.set(t.symbol, t);
    for (const c of catalogPairs) {
      if (!map.has(c.symbol)) {
        map.set(c.symbol, c);
      } else {
        // Keep fresher live catalog price if present
        const existing = map.get(c.symbol)!;
        if (c.price > 0) {
          map.set(c.symbol, { ...existing, ...c });
        }
      }
    }
    return Array.from(map.values());
  }, [tickers, catalogPairs]);

  const filteredPairs = useMemo(() => {
    const q = pairSearch.trim().toUpperCase();
    if (!q) return allAvailableTickers;
    const norm = q.replace(/[^A-Z0-9]/g, '');
    return allAvailableTickers.filter(
      (t) =>
        t.symbol.toUpperCase().includes(q) ||
        t.baseAsset.toUpperCase().includes(norm) ||
        t.name.toUpperCase().includes(q)
    );
  }, [allAvailableTickers, pairSearch]);

  if (!isOpen) return null;

  const selectedTicker =
    allAvailableTickers.find((t) => t.symbol === symbol) || allAvailableTickers[0] || tickers[0];

  const selectTickerWithDefaults = (sel: CryptoTicker) => {
    setSymbol(sel.symbol);
    setAutoPickedReason(null);
    setPairLookupError(null);
    const dec = sel.price < 0.001 ? 8 : sel.price < 0.1 ? 6 : sel.price < 10 ? 4 : 2;
    setLowerPrice((sel.price * 0.93).toFixed(dec));
    setUpperPrice((sel.price * 1.07).toFixed(dec));
    if (onEnsureTicker && !tickers.some((t) => t.symbol === sel.symbol)) {
      onEnsureTicker(sel);
    }
  };

  const handleLookupCustomPair = async () => {
    const raw = pairSearch.trim();
    if (!raw) return;
    setPairLookupError(null);
    try {
      const found = await validateAndFetchBinancePair(raw);
      setCatalogPairs((prev) =>
        prev.some((p) => p.symbol === found.symbol) ? prev : [found, ...prev]
      );
      selectTickerWithDefaults(found);
      setPairSearch('');
    } catch (err: any) {
      setPairLookupError(err?.message || `Pair "${raw}" not found on Binance.`);
    }
  };

  const handleAiOptimize = async () => {
    setIsAiLoading(true);
    setAiAnalysisText(null);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 18000);
    try {
      const authHeaders = await getOptionalFirebaseAuthHeaders();
      const res = await fetch('/api/ai/analyze-strategy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        signal: controller.signal,
        body: JSON.stringify({
          symbol,
          strategyType: strategy,
          currentPrice: selectedTicker.price,
          language,
          userNotes: `Optimize parameters for current market price $${selectedTicker.price} (24h change: ${selectedTicker.change24h}%)${strategy === 'FUTURES_GRID' ? ` with ${safeFuturesLev}x ISOLATED Futures margin` : ''}`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          throw new Error(
            language === 'ta'
              ? 'AI உத்தி ஆலோசனைக்கு சரிபார்க்கப்பட்ட கணக்கில் உள்நுழையவும் (அல்லது மேலே உள்ள Apply Optimal Defaults பயன்படுத்தவும்).'
              : 'Sign in with a verified account to run AI Optimizer (or use Apply Optimal Defaults above).'
          );
        }
        throw new Error(data.error || 'Failed to analyze strategy');
      }
      if (data.analysis) {
        setAiAnalysisText(data.analysis);
      }
      if (data.recommendedConfig) {
        if (data.recommendedConfig.lowerPrice) setLowerPrice(String(data.recommendedConfig.lowerPrice));
        if (data.recommendedConfig.upperPrice) setUpperPrice(String(data.recommendedConfig.upperPrice));
        if (data.recommendedConfig.gridCount) setGridCount(data.recommendedConfig.gridCount);
        if (data.recommendedConfig.takeProfitPercent) {
          const nextTp = Number(data.recommendedConfig.takeProfitPercent);
          setTakeProfit(nextTp);
          if (strategy === 'FUTURES_GRID' && Number.isFinite(nextTp) && nextTp > 0) {
            setTp3Percent(nextTp);
            setTp2Percent(Number((nextTp * 0.6).toFixed(1)));
            setTp1Percent(Number((nextTp * 0.3).toFixed(1)));
          }
        }
        if (data.recommendedConfig.stopLossPercent) setStopLoss(Number(data.recommendedConfig.stopLossPercent));
      }
    } catch (err: any) {
      console.error(err);
      setAiAnalysisText(
        err?.name === 'AbortError'
          ? language === 'ta'
            ? 'AI பகுப்பாய்வு நேரம் முடிந்தது. மீண்டும் முயற்சிக்கவும்.'
            : 'AI optimization timed out. Please retry.'
          : err?.message || 'Unable to optimize strategy right now. Please try again.'
      );
    } finally {
      window.clearTimeout(timeoutId);
      setIsAiLoading(false);
    }
  };

  const requiresExchangeKey = mode === 'LIVE' || mode === 'DEMO';
  const missingExchangeKey = requiresExchangeKey && !connectedExchangeName;
  const safeFuturesLev = Math.max(1, Math.min(10, Math.round(futuresLeverage || 3)));
  const estLiqMovePct = (85 / safeFuturesLev).toFixed(1);

  const playbookEntry = getStrategyPlaybookEntry(strategy, language);
  const currentConfigSignature = `${symbol}|${strategy}|${investment}|${takeProfit}|${stopLoss}|${trailingStopEnabled}|${trailingStopPercent}|${gridCount}|${lowerPrice}|${upperPrice}|${baseOrder}|${safetyOrder}|${maxSafety}|${safeFuturesLev}|${futuresSide}|${quickBacktestPeriod}`;

  const handleApplyPlaybookDefaults = () => {
    const rec = playbookEntry.recommended;
    setTakeProfit(rec.takeProfitPercent);
    setStopLoss(rec.stopLossPercent);
    setTrailingStopEnabled(rec.trailingStopEnabled);
    setTrailingStopPercent(rec.trailingStopPercent);
    if (rec.gridCount !== undefined) setGridCount(rec.gridCount);
    if (rec.trailingUpGridEnabled !== undefined) setTrailingUpGridEnabled(rec.trailingUpGridEnabled);
    if (rec.leverage !== undefined && strategy === 'FUTURES_GRID') {
      setFuturesLeverage(rec.leverage);
    }
    setQuickBacktestPeriod(rec.quickBacktestPeriod === '30D' ? '30D' : '7D');
  };

  const handleRunQuickBacktest = async (overridePeriod?: '7D' | '30D') => {
    const targetPeriod: BacktestPeriod = overridePeriod || quickBacktestPeriod;
    const targetInterval: BacktestInterval = targetPeriod === '7D' ? '15m' : '1h';
    if (overridePeriod) setQuickBacktestPeriod(overridePeriod);
    setIsRunningBacktest(true);
    setQuickBacktestError(null);

    try {
      const isFutures = strategy === 'FUTURES_GRID';
      const invAmount = Math.max(50, parseFloat(investment) || (isFutures ? 300 : 1000));
      const { candles, source } = await fetchBacktestCandles(
        symbol,
        targetPeriod,
        targetInterval,
        strategy
      );

      if (!candles || candles.length < 15) {
        throw new Error(
          language === 'ta'
            ? `${symbol} ஜோடிக்கு போதுமான வரலாற்று தரவு கிடைக்கவில்லை.`
            : `Not enough historical candle data available for ${symbol}.`
        );
      }

      const simResult = runConfiguredBacktest(
        {
          pair: symbol,
          strategy,
          period: targetPeriod,
          interval: targetInterval,
          initialBalance: invAmount,
          config: {
            investmentAmount: invAmount,
            lowerPrice: parseFloat(lowerPrice) || undefined,
            upperPrice: parseFloat(upperPrice) || undefined,
            gridCount,
            leverage: isFutures ? safeFuturesLev : undefined,
            futuresSide: isFutures ? (futuresSide === 'AUTO' ? undefined : futuresSide) : undefined,
            marginType: isFutures ? marginType : undefined,
            baseOrderSize: parseFloat(baseOrder) || undefined,
            safetyOrderSize: parseFloat(safetyOrder) || undefined,
            maxSafetyOrders: maxSafety,
            rsiBuyThreshold: rsiBuy,
            rsiSellThreshold: rsiSell,
            takeProfitPercent: isFutures ? Math.max(1.5, takeProfit || 6) : takeProfit,
            stopLossPercent: isFutures ? Math.max(1.5, stopLoss || 3) : stopLoss,
            trailingStopEnabled,
            trailingStopPercent,
            trailingUpGridEnabled: strategy === 'GRID' ? trailingUpGridEnabled : false,
          },
        },
        candles,
        source
      );

      setQuickBacktestResult(simResult);
      setQuickBacktestSignature(
        `${symbol}|${strategy}|${investment}|${takeProfit}|${stopLoss}|${trailingStopEnabled}|${trailingStopPercent}|${gridCount}|${lowerPrice}|${upperPrice}|${baseOrder}|${safetyOrder}|${maxSafety}|${safeFuturesLev}|${futuresSide}|${marginType}|${targetPeriod}`
      );
    } catch (err: any) {
      setQuickBacktestError(
        err?.message ||
          (language === 'ta'
            ? 'Backtest இயக்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.'
            : 'Unable to run pre-launch backtest right now.')
      );
    } finally {
      setIsRunningBacktest(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (missingExchangeKey) {
      return;
    }
    const isFutures = strategy === 'FUTURES_GRID';
    const rawInv = parseFloat(investment);
    const invAmount = Number.isFinite(rawInv) && rawInv > 0 ? rawInv : 0;
    if (invAmount <= 0) {
      setSubmitError(
        isFutures
          ? 'Enter a valid Isolated Margin amount (> $0 USDT).'
          : 'Enter a valid Capital Investment amount (> $0 USDT).'
      );
      return;
    }
    if ((mode === 'DEMO' || mode === 'LIVE') && invAmount > paperBalance + 0.01) {
      setSubmitError(
        `Insufficient ${mode} balance ($${paperBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })} USDT available).`
      );
      return;
    }
    const safeTp = isFutures
      ? Math.max(2.0, (multiTpEnabled ? tp3Percent : takeProfit) || 6.0)
      : takeProfit;
    const safeSl = isFutures ? Math.max(1.5, stopLoss || 3) : stopLoss;
    const safeTp1 = Number(Math.max(0.8, Math.min(safeTp - 0.8, tp1Percent || 2.0)).toFixed(2));
    const safeTp2 = Number(Math.max(safeTp1 + 0.4, Math.min(safeTp - 0.4, tp2Percent || 4.0)).toFixed(2));

    const nowIso = new Date().toISOString();
    const newBot: Partial<BotModel> = {
      name: botName || `${symbol} ${strategy} Bot`,
      pair: symbol,
      strategy,
      mode,
      status: 'RUNNING',
      createdTime: nowIso,
      startedAt: nowIso,
      lastActivityAt: nowIso,
      totalPnL: 0,
      pnlPercent: 0,
      winCount: 0,
      lossCount: 0,
      tradesExecuted: 0,
      activeOrdersCount: strategy === 'GRID' ? gridCount : isFutures ? 1 : 2,
      config: {
        investmentAmount: invAmount,
        lowerPrice: parseFloat(lowerPrice),
        upperPrice: parseFloat(upperPrice),
        gridCount,
        leverage: isFutures ? safeFuturesLev : undefined,
        futuresSide: isFutures ? (futuresSide === 'AUTO' ? undefined : futuresSide) : undefined,
        marginType: isFutures ? marginType : undefined,
        multiTpEnabled: isFutures ? multiTpEnabled : undefined,
        tp1Percent: isFutures && multiTpEnabled ? safeTp1 : undefined,
        tp2Percent: isFutures && multiTpEnabled ? safeTp2 : undefined,
        tp3Percent: isFutures && multiTpEnabled ? safeTp : undefined,
        tp1ClosePercent: isFutures && multiTpEnabled ? tp1ClosePercent : undefined,
        tp2ClosePercent: isFutures && multiTpEnabled ? tp2ClosePercent : undefined,
        moveSlOnTp1: isFutures && multiTpEnabled ? moveSlOnTp1 : undefined,
        baseOrderSize: parseFloat(baseOrder),
        safetyOrderSize: parseFloat(safetyOrder),
        maxSafetyOrders: maxSafety,
        rsiBuyThreshold: rsiBuy,
        rsiSellThreshold: rsiSell,
        takeProfitPercent: safeTp,
        stopLossPercent: safeSl,
        trailingStopEnabled,
        trailingStopPercent,
        trailingProfitBufferPercent: 0.15,
        estimatedSlippagePercent: 0.04,
        bearishConfirmationTicks: 2,
        trailingUpGridEnabled: strategy === 'GRID' ? trailingUpGridEnabled : false,
        autoPauseOnTradeClose,
      },
      logs: [
        {
          id: 'log_init_' + Date.now(),
          timestamp: nowIso,
          level: 'INFO',
          message: isFutures
            ? `${mode} Futures bot initialized (${safeFuturesLev}x ISOLATED · ${futuresSide} · $${invAmount} ${mode === 'PAPER' ? 'Virtual ' : ''}Margin · ${multiTpEnabled ? `TP1 +${safeTp1}% / TP2 +${safeTp2}% / TP3 +${safeTp}%` : `TP +${safeTp}%`} · SL -${safeSl}%).`
            : `Bot initialized in ${mode} Spot mode with $${invAmount} USDT capital.`
        }
      ]
    };

    onCreateBot(newBot);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-2xl w-full shadow-2xl max-h-[90vh] flex flex-col my-auto">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-900/60 shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white">Create Strategy Bot</h2>
                <span className={`px-2 py-0.5 text-[10px] font-mono rounded font-bold ${
                  mode === 'LIVE'
                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                    : mode === 'DEMO'
                    ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                    : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                }`}>
                  {mode} MODE
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {strategy === 'FUTURES_GRID' && mode === 'PAPER'
                  ? `Futures Paper Margin Available: $${futuresPaperBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })} Virtual USDT (Isolated)`
                  : `Available ${mode} balance: $${paperBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })} USDT${connectedExchangeName ? ` · ${connectedExchangeName}` : ''}`}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white p-1 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto flex-1">
          {mode === 'LIVE' && !missingExchangeKey && (
            <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/40 flex items-start gap-2.5 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>REAL-MONEY LIVE MODE ({connectedExchangeName}):</strong> Orders placed by this bot will submit signed Market/Limit orders to your live Mainnet exchange account.
              </span>
            </div>
          )}

          {/* Strategy Picker Cards */}
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-2">Select Strategy Architecture</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {[
                { id: 'GRID', name: 'Grid Trading', desc: 'Captures sideways range volatility' },
                { id: 'DCA', name: 'Martingale DCA', desc: 'Dollar-Cost Average dip buyer' },
                { id: 'RSI_MOMENTUM', name: 'RSI Momentum', desc: 'Oversold buy & overbought sell' },
                { id: 'MACD_CROSS', name: 'MACD Crossover', desc: 'Trend reversal EMA cross' },
                { id: 'AI_ADAPTIVE', name: 'AI Adaptive', desc: 'Gemini intelligent dynamic grid' },
                { id: 'REAL_SMART_CONFLUENCE', name: 'Smart Confluence', desc: 'Multi-factor RSI + EMA active scalping' },
                {
                  id: 'FUTURES_GRID',
                  name: mode === 'PAPER' ? 'Futures Paper (2x–10x)' : `${mode} Futures (2x–10x)`,
                  desc:
                    mode === 'PAPER'
                      ? 'Isolated Margin LONG/SHORT · Virtual USDT'
                      : `Isolated Margin LONG/SHORT · ${mode === 'DEMO' ? 'Testnet' : 'Live'} Exchange`,
                },
                { id: 'SCALP', name: 'High-Frequency Scalp', desc: 'Fee-aware Spot micro-gains (1.0% TP / 1x Spot)' },
              ].map((st) => {
                return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    const nextStrat = st.id as StrategyType;
                    setStrategy(nextStrat);
                    setBotName(`${selectedTicker.baseAsset} ${st.name}`);
                    if (nextStrat === 'FUTURES_GRID') {
                      setTakeProfit(10.0);
                      setStopLoss(4.0);
                      setMultiTpEnabled(true);
                      setTp1Percent(3.0);
                      setTp2Percent(6.0);
                      setTp3Percent(10.0);
                      setTp1ClosePercent(35);
                      setTp2ClosePercent(35);
                      setMoveSlOnTp1(true);
                      setTrailingStopPercent(0.6);
                      setFuturesLeverage(3);
                      setMarginType('ISOLATED');
                      setFuturesSide('AUTO');
                      if (mode === 'PAPER') {
                        setInvestment('300');
                      } else if (investment === '5000' || investment === '300') {
                        setInvestment('');
                      }
                    } else {
                      setTakeProfit(nextStrat === 'SCALP' ? 1.4 : 3.5);
                      setStopLoss(2.0);
                      setTrailingStopPercent(1.0);
                      setTrailingUpGridEnabled(false);
                    }
                  }}
                  className={`p-3 rounded-lg border text-left transition-all ${
                    strategy === st.id
                      ? st.id === 'FUTURES_GRID'
                        ? 'bg-amber-950/30 border-amber-500 text-white shadow-md'
                        : 'bg-slate-800 border-emerald-500 text-white shadow-md'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="text-xs font-bold text-white mb-0.5">{st.name}</div>
                  <div className="text-[10px] text-slate-400 leading-tight">{st.desc}</div>
                </button>
                );
              })}
            </div>
          </div>

          {/* Strategy Market-Fit Playbook Strip (Tamil / English / Sinhala) */}
          <div className="p-4 bg-slate-950/90 border border-slate-800 rounded-xl space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen className="w-4 h-4 text-cyan-400 shrink-0" />
                <div className="text-xs font-bold text-white truncate">{playbookEntry.title}</div>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span
                  className={`text-[11px] font-mono font-semibold ${
                    playbookEntry.riskLevel === 'HIGH'
                      ? 'text-rose-400'
                      : playbookEntry.riskLevel === 'MEDIUM'
                      ? 'text-amber-300'
                      : 'text-emerald-400'
                  }`}
                >
                  {playbookEntry.riskLabel}
                </span>
              </div>

              <button
                type="button"
                onClick={handleApplyPlaybookDefaults}
                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/35 rounded-lg text-[11px] font-mono font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {language === 'ta'
                  ? `சிறந்த அமைப்பைப் பொருத்து (+${playbookEntry.recommended.takeProfitPercent}% TP)`
                  : `Apply Optimal Defaults (+${playbookEntry.recommended.takeProfitPercent}% TP)`}
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">{playbookEntry.howItWorks}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-800/80 text-[11px]">
              <div>
                <span className="font-semibold text-emerald-400 block mb-0.5">
                  {language === 'ta' ? 'எந்தச் சந்தைக்கு ஏற்றது (Best Fit)' : 'Best Market Regime'}
                </span>
                <span className="text-slate-300">{playbookEntry.bestRegime}</span>
              </div>
              <div>
                <span className="font-semibold text-amber-300 block mb-0.5">
                  {language === 'ta' ? 'எப்போது தவிர்க்க வேண்டும் (Avoid)' : 'When to Avoid'}
                </span>
                <span className="text-slate-400">{playbookEntry.avoidWhen}</span>
              </div>
            </div>
          </div>

          {/* AI Copilot Suggestion Box */}
          <div className="p-3.5 bg-gradient-to-r from-cyan-950/40 via-slate-900 to-slate-900 border border-cyan-800/60 rounded-xl flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Sparkles className="w-5 h-5 text-cyan-400 shrink-0 animate-pulse" />
              <div>
                <div className="text-xs font-bold text-cyan-300">Gemini AI Strategy Optimizer</div>
                <div className="text-[11px] text-slate-400">
                  Analyze current {symbol} market regime & auto-adjust grid ranges
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleAiOptimize}
              disabled={isAiLoading}
              className="px-3 py-1.5 bg-cyan-900/80 hover:bg-cyan-800 text-cyan-200 border border-cyan-700/80 rounded-lg text-xs font-medium whitespace-nowrap transition-colors flex items-center gap-1.5"
            >
              {isAiLoading ? <span className="animate-spin">🌀</span> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{isAiLoading ? 'Analyzing...' : 'AI Optimize'}</span>
            </button>
          </div>

          {aiAnalysisText && (
            <div className="p-3 bg-slate-950 border border-cyan-900/80 rounded-lg text-xs text-cyan-200 font-mono">
              <span className="text-cyan-400 font-bold block mb-1">🤖 Gemini Analysis Verdict:</span>
              {aiAnalysisText}
            </div>
          )}

          {/* Bot Name & Asset Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Bot Name</label>
              <input
                type="text"
                value={botName}
                onChange={(e) => setBotName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-medium text-slate-400">
                  Target Crypto Pair ({isLoadingPairs ? 'Loading...' : `${allAvailableTickers.length} Coins`})
                </label>
                <div className="flex items-center gap-2">
                  {selectedTicker && (
                    <span className="text-[11px] font-mono text-emerald-400 tabular-nums">
                      ${selectedTicker.price.toLocaleString()}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleAutoPickBestPair}
                    disabled={isPickingBestPair}
                    className="px-2 py-0.5 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 rounded text-[10px] font-mono font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    title="Scan live Binance Spot pairs and automatically pick the best pair"
                  >
                    <Radar className={`w-3 h-3 ${isPickingBestPair ? 'animate-spin' : ''}`} />
                    <span>{isPickingBestPair ? 'Scanning...' : 'Auto-Pick Pair'}</span>
                  </button>
                </div>
              </div>

              {/* Quick Currency / Asset Selector Pills */}
              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                {['EUR/USD', 'GBP/USD', 'USD/JPY', 'XAU/USD', 'BTC/USDT', 'ETH/USDT', 'SOL/USDT'].map((quickSym) => {
                  const isSel = symbol === quickSym;
                  return (
                    <button
                      key={quickSym}
                      type="button"
                      onClick={() => {
                        const found = allAvailableTickers.find((t) => t.symbol === quickSym);
                        if (found) {
                          selectTickerWithDefaults(found);
                        } else {
                          setSymbol(quickSym);
                        }
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold transition-colors cursor-pointer ${
                        isSel
                          ? 'bg-emerald-500 text-slate-950 font-bold'
                          : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800'
                      }`}
                    >
                      {quickSym}
                    </button>
                  );
                })}
              </div>

              {/* Search across all Binance pairs */}
              <div className="flex items-center gap-1.5 mb-1.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={pairSearch}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPairSearch(val);
                      setPairLookupError(null);
                      const q = val.trim().toUpperCase();
                      if (q) {
                        const match = allAvailableTickers.find(
                          (t) =>
                            t.baseAsset.toUpperCase() === q ||
                            t.symbol.toUpperCase() === q ||
                            t.symbol.replace('/', '').toUpperCase() === q
                        );
                        if (match) {
                          selectTickerWithDefaults(match);
                        }
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (filteredPairs.length > 0) {
                          selectTickerWithDefaults(filteredPairs[0]);
                        } else {
                          void handleLookupCustomPair();
                        }
                      }
                    }}
                    placeholder={
                      language === 'ta'
                        ? 'நாணயம் தேடுக (PEPE, DOGE, SUI, TON...)'
                        : 'Search any coin (PEPE, DOGE, SUI, TON...)'
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-7 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                  {pairSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setPairSearch('');
                        setPairLookupError(null);
                      }}
                      aria-label="Clear coin search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 rounded cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {pairSearch.trim() && filteredPairs.length === 0 && (
                  <button
                    type="button"
                    onClick={() => void handleLookupCustomPair()}
                    className="px-2.5 py-1.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 rounded-lg text-[11px] font-mono font-bold whitespace-nowrap cursor-pointer"
                  >
                    Find Pair
                  </button>
                )}
              </div>
              {pairSearch.trim() && (
                <div className="mb-1 text-[10px] font-mono text-slate-400">
                  {filteredPairs.length} matching Spot pair{filteredPairs.length === 1 ? '' : 's'}
                </div>
              )}

              {/* Custom Searchable Currency / Asset List Box (replacing native select) */}
              <div className="max-h-56 overflow-y-auto space-y-1 bg-slate-950 border border-slate-800 rounded-lg p-1.5">
                {filteredPairs.length === 0 ? (
                  <div className="p-3 text-center text-xs font-mono text-slate-500">
                    No matching pairs found. Click "Find Pair" to lookup.
                  </div>
                ) : (
                  filteredPairs.map((t) => {
                    const isSelected = symbol === t.symbol;
                    const isPositive = t.change24h >= 0;
                    return (
                      <button
                        key={t.symbol}
                        type="button"
                        onClick={() => selectTickerWithDefaults(t)}
                        className={`w-full flex items-center justify-between p-2 rounded-lg text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-500/15 border border-emerald-500/40 text-white'
                            : 'bg-slate-900/60 hover:bg-slate-900 text-slate-300 border border-transparent'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="text-xs font-bold font-mono text-white truncate">
                            {t.symbol}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 truncate">
                            {t.name}
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <div className="text-xs font-mono font-bold text-white tabular-nums">
                              ${t.price < 0.01 ? t.price.toFixed(6) : t.price >= 1000 ? t.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : t.price.toFixed(4)}
                            </div>
                            <div
                              className={`text-[10px] font-mono tabular-nums font-semibold ${
                                isPositive ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {isPositive ? '+' : ''}{t.change24h.toFixed(2)}%
                            </div>
                          </div>

                          {/* Radio Selection Circle matching user screenshot */}
                          <div
                            className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'border-emerald-400 bg-emerald-500/20'
                                : 'border-slate-700 bg-slate-900'
                            }`}
                          >
                            {isSelected && <div className="w-2 h-2 rounded-full bg-emerald-400" />}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
              {pairLookupError && (
                <div className="mt-1 text-[10px] font-mono text-red-400">
                  {pairLookupError}
                </div>
              )}
              {autoPickedReason && (
                <div className="mt-1.5 text-[10px] font-mono text-emerald-300 bg-emerald-950/40 border border-emerald-500/30 rounded px-2 py-1">
                  ⚡ {autoPickedReason}
                </div>
              )}
            </div>
          </div>

          {/* Futures Margin Configuration (Isolated or Cross Margin) */}
          {strategy === 'FUTURES_GRID' && (
            <div className="p-4 bg-slate-950 rounded-xl border border-amber-500/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-amber-400" />
                  <span>{mode === 'PAPER' ? 'Paper Futures Margin Settings' : `${mode} Futures Margin Settings`}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {(['ISOLATED', 'CROSS'] as const).map((mType) => (
                    <button
                      key={mType}
                      type="button"
                      onClick={() => setMarginType(mType)}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border transition-colors cursor-pointer ${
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
                  <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800 text-[10px] font-mono font-bold">
                    {mode === 'PAPER' ? 'VIRTUAL WALLET' : `${mode} EXCHANGE`}
                  </span>
                </div>
              </div>
              {marginType === 'CROSS' && (
                <div className="text-[10px] font-mono text-cyan-300 bg-cyan-950/30 border border-cyan-500/30 rounded px-2.5 py-1.5">
                  ⚖️ Cross Margin active: shared Futures wallet margin backs this position against liquidation; losses above initial allocation debit shared collateral.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1.5">
                    Leverage ({safeFuturesLev}x · Safe 1x–3x, Max 10x)
                  </label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 5, 10].map((lev) => (
                      <button
                        key={lev}
                        type="button"
                        onClick={() => setFuturesLeverage(lev)}
                        className={`py-1.5 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer ${
                          safeFuturesLev === lev
                            ? 'bg-amber-500 text-slate-950 border-amber-400'
                            : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        {lev}x
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1.5">Position Direction</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['AUTO', 'LONG', 'SHORT'] as const).map((dir) => (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => setFuturesSide(dir)}
                        className={`py-1.5 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer ${
                          futuresSide === dir
                            ? dir === 'SHORT'
                              ? 'bg-rose-500/25 text-rose-300 border-rose-500/50'
                              : dir === 'LONG'
                              ? 'bg-emerald-500/25 text-emerald-300 border-emerald-500/50'
                              : 'bg-cyan-500/25 text-cyan-300 border-cyan-500/50'
                            : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                        }`}
                      >
                        {dir}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Futures Multi-Target TP 1 · TP 2 · TP 3 + Auto Stop-Loss */}
              <div className="p-3 bg-slate-900/90 border border-slate-800 rounded-lg space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold text-emerald-300">
                      🎯 Futures TP 1, 2, 3 &amp; Auto Stop-Loss
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {language === 'ta'
                        ? 'TP1-ல் 40% லாபம் எடுத்து SL-ஐ Breakeven-க்கும், TP2-ல் 35% எடுத்து SL-ஐ TP1-க்கும் தானாக நகர்த்தும்'
                        : 'Books 40% @ TP1 (+BE SL), 35% @ TP2 (+TP1 SL), and lets 25% runner hit TP3'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMultiTpEnabled(true);
                        setTp1Percent(3.0);
                        setTp2Percent(6.0);
                        setTp3Percent(10.0);
                        setTakeProfit(10.0);
                        setStopLoss(4.0);
                        setTp1ClosePercent(35);
                        setTp2ClosePercent(35);
                        setTrailingStopPercent(0.6);
                        setFuturesLeverage(3);
                        setFuturesSide('AUTO');
                        setMoveSlOnTp1(true);
                      }}
                      className="px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 text-[10px] font-mono font-bold cursor-pointer"
                    >
                      3/6/10 · SL 4% (Pro)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMultiTpEnabled(true);
                        setTp1Percent(2.0);
                        setTp2Percent(4.0);
                        setTp3Percent(6.0);
                        setTakeProfit(6.0);
                        setStopLoss(3.0);
                        setTp1ClosePercent(40);
                        setTp2ClosePercent(35);
                        setMoveSlOnTp1(true);
                      }}
                      className="px-2 py-1 rounded bg-slate-950 hover:bg-slate-800 text-amber-300 border border-amber-500/35 text-[10px] font-mono font-bold cursor-pointer"
                    >
                      2/4/6 · SL 3%
                    </button>
                    <button
                      type="button"
                      onClick={() => setMultiTpEnabled((v) => !v)}
                      className={`px-2.5 py-1 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                        multiTpEnabled
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-slate-950 text-slate-400 border-slate-700'
                      }`}
                    >
                      {multiTpEnabled ? 'TP 1·2·3 ON' : 'SINGLE TP'}
                    </button>
                  </div>
                </div>

                {multiTpEnabled && (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <label className="block text-[10px] text-emerald-400 font-mono mb-1">TP1 ROI % ({tp1ClosePercent}%)</label>
                        <input
                          type="number"
                          step="0.5"
                          min="0.8"
                          max="50"
                          value={tp1Percent}
                          onChange={(e) => {
                            const v = Math.max(0.8, parseFloat(e.target.value) || 2.0);
                            setTp1Percent(v);
                            if (tp2Percent <= v) setTp2Percent(Number((v + 1.5).toFixed(1)));
                            if (tp3Percent <= v + 1) {
                              const nextTp3 = Number((v + 3.0).toFixed(1));
                              setTp3Percent(nextTp3);
                              setTakeProfit(nextTp3);
                            }
                          }}
                          className="w-full bg-slate-950 border border-slate-800 rounded px-2 py-1.5 text-xs text-emerald-300 font-mono focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-emerald-400 font-mono mb-1">TP2 ROI % ({tp2ClosePercent}%)</label>
                        <input
                          type="number"
                          step="0.5"
                          min="1.2"
                          max="80"
                          value={tp2Percent}
                          onChange={(e) => {
                            const v = Math.max(tp1Percent + 0.4, parseFloat(e.target.value) || 4.0);
                            setTp2Percent(v);
                            if (tp3Percent <= v) {
                              const nextTp3 = Number((v + 1.5).toFixed(1));
                              setTp3Percent(nextTp3);
                              setTakeProfit(nextTp3);
                            }
                          }}
                          className="w-full bg-slate-950 border border-slate-800 rounded px-2 py-1.5 text-xs text-emerald-300 font-mono focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-cyan-300 font-mono mb-1">
                          TP3 Final ({Math.max(10, 100 - tp1ClosePercent - tp2ClosePercent)}%)
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min="2.0"
                          max="150"
                          value={tp3Percent}
                          onChange={(e) => {
                            const v = Math.max(tp2Percent + 0.4, parseFloat(e.target.value) || 6.0);
                            setTp3Percent(v);
                            setTakeProfit(v);
                          }}
                          className="w-full bg-slate-950 border border-slate-800 rounded px-2 py-1.5 text-xs text-cyan-300 font-mono focus:outline-none focus:border-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-rose-400 font-mono mb-1">Stop-Loss ROI %</label>
                        <input
                          type="number"
                          step="0.5"
                          min="1.5"
                          max="50"
                          value={stopLoss}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            setStopLoss(Number.isFinite(v) && v >= 1.5 ? v : 1.5);
                          }}
                          className="w-full bg-slate-950 border border-slate-800 rounded px-2 py-1.5 text-xs text-rose-400 font-mono focus:outline-none focus:border-rose-500"
                        />
                      </div>
                    </div>

                    {selectedTicker && selectedTicker.price > 0 && (() => {
                      const p = selectedTicker.price;
                      const dec = p < 0.01 ? 6 : p < 10 ? 4 : 2;
                      const dir = futuresSide === 'SHORT' ? -1 : 1;
                      const pxFor = (roi: number, sign: 1 | -1) =>
                        (p * (1 + sign * dir * (roi / safeFuturesLev / 100))).toFixed(dec);
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80 text-[10px] font-mono">
                          <span className="text-slate-400">
                            {futuresSide === 'SHORT' ? 'SHORT Est:' : 'LONG Est:'}{' '}
                            <span className="text-emerald-300">TP1 ${pxFor(tp1Percent, 1)}</span> ·{' '}
                            <span className="text-emerald-300">TP2 ${pxFor(tp2Percent, 1)}</span> ·{' '}
                            <span className="text-cyan-300">TP3 ${pxFor(tp3Percent, 1)}</span> ·{' '}
                            <span className="text-rose-400">SL ${pxFor(Math.max(1.5, stopLoss), -1)}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setMoveSlOnTp1((v) => !v)}
                            className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                              moveSlOnTp1
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                : 'bg-slate-950 text-slate-400 border-slate-700'
                            }`}
                          >
                            {moveSlOnTp1 ? '🛡️ Auto SL → BE on TP1: ON' : 'Auto SL → BE: OFF'}
                          </button>
                        </div>
                      );
                    })()}
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] font-mono text-slate-400 border-t border-slate-800/80">
                <span>Est. Liquidation Guard: ~{estLiqMovePct}% adverse move</span>
                <span className="text-amber-300/90">
                  {mode === 'PAPER'
                    ? `Isolated to $${futuresPaperBalance.toLocaleString()} Virtual Futures Wallet`
                    : `Executed via ${connectedExchangeName || `${mode} Futures API`} ($${paperBalance.toLocaleString()} Avail)`}
                </span>
              </div>
            </div>
          )}

          {strategy === 'GRID' && (
            <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-3">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-emerald-400" />
                <span>Grid Trading Parameters</span>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Lower Price (USDT)</label>
                  <input
                    type="number"
                    value={lowerPrice}
                    onChange={(e) => setLowerPrice(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Upper Price (USDT)</label>
                  <input
                    type="number"
                    value={upperPrice}
                    onChange={(e) => setUpperPrice(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Grid Levels Count</label>
                  <input
                    type="number"
                    min="2"
                    max="50"
                    value={gridCount}
                    onChange={(e) => setGridCount(parseInt(e.target.value) || 8)}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-white font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {strategy === 'DCA' && (
            <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-3">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-cyan-400" />
                <span>Martingale DCA Parameters</span>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Base Order Size ($)</label>
                  <input
                    type="number"
                    value={baseOrder}
                    onChange={(e) => setBaseOrder(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Safety Order Size ($)</label>
                  <input
                    type="number"
                    value={safetyOrder}
                    onChange={(e) => setSafetyOrder(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Max Safety Orders</label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={maxSafety}
                    onChange={(e) => setMaxSafety(parseInt(e.target.value) || 3)}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-white font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Investment & Risk controls */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                {strategy === 'FUTURES_GRID' ? 'Isolated Margin ($)' : 'Capital Investment ($)'}
              </label>
              <input
                type="number"
                step="any"
                min={mode === 'PAPER' ? (strategy === 'FUTURES_GRID' ? 50 : 10) : 0}
                value={investment}
                onChange={(e) => {
                  setInvestment(e.target.value);
                  setSubmitError(null);
                }}
                placeholder={mode === 'PAPER' ? (strategy === 'FUTURES_GRID' ? '300' : '5000') : '0.00'}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
              />
              {strategy === 'FUTURES_GRID' && (
                <span className="block text-[10px] text-amber-300/80 font-mono mt-0.5">
                  Notional: ${(((parseFloat(investment) || (mode === 'PAPER' ? 300 : 0)) * safeFuturesLev)).toLocaleString()} ({safeFuturesLev}x)
                </span>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                {strategy === 'FUTURES_GRID' ? 'Take Profit ROI (%)' : 'Take Profit Target (%)'}
              </label>
              <input
                type="number"
                step="0.5"
                min={strategy === 'FUTURES_GRID' ? 1.5 : 0.4}
                value={takeProfit}
                onChange={(e) => setTakeProfit(parseFloat(e.target.value) || 2.0)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-emerald-400 font-mono focus:outline-none focus:border-emerald-500"
              />
              <span className="block text-[10px] text-emerald-400/80 font-mono mt-0.5">
                {strategy === 'FUTURES_GRID'
                  ? `Target ROI +${takeProfit.toFixed(1)}% on margin (~${(takeProfit / safeFuturesLev).toFixed(2)}% move)`
                  : `Est. Net: ${takeProfit - 0.24 >= 0 ? '+' : ''}${(takeProfit - 0.24).toFixed(2)}% (after ~0.24% fees/slip)`}
              </span>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                {strategy === 'FUTURES_GRID' ? 'Mandatory SL ROI (%)' : 'Stop Loss Limit (%)'}{' '}
                {strategy !== 'FUTURES_GRID' && stopLoss === 0 && (
                  <span className="text-emerald-400 font-mono">· Spot Hold</span>
                )}
              </label>
              <input
                type="number"
                step="0.5"
                min={strategy === 'FUTURES_GRID' ? '1.5' : '0'}
                value={stopLoss}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  const minVal = strategy === 'FUTURES_GRID' ? 1.5 : 0;
                  setStopLoss(Number.isFinite(v) && v >= minVal ? v : minVal);
                }}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-red-400 font-mono focus:outline-none focus:border-emerald-500"
              />
              <span className="block text-[10px] text-slate-500 mt-0.5">
                {strategy === 'FUTURES_GRID'
                  ? `Required min 1.5% ROI SL (~${(Math.max(1.5, stopLoss) / safeFuturesLev).toFixed(2)}% move)`
                  : stopLoss === 0
                  ? '0% = Never sell at a loss (waits for profit)'
                  : `Cuts loss at -${stopLoss}% dip`}
              </span>
            </div>
          </div>

          {stopLoss > 0 && takeProfit < stopLoss * 1.5 && (
            <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-amber-200">
              <span>
                {language === 'ta'
                  ? `⚠️ எச்சரிக்கை: Take-Profit (${takeProfit}%) Stop-Loss-ஐ (${stopLoss}%) விட 1.5x குறைவாக உள்ளது — வெற்றி அதிகமானாலும் நஷ்டம் கூடும்!`
                  : `⚠️ Risk:Reward (${takeProfit}:${stopLoss}) is under 1.5:1 — losses can outweigh wins even at a 60% win rate.`}
              </span>
              <button
                type="button"
                onClick={() => {
                  const baseSl = strategy === 'FUTURES_GRID' ? Math.min(3.0, Math.max(1.5, stopLoss)) : Math.min(2.0, stopLoss);
                  setStopLoss(baseSl);
                  setTakeProfit(Number(Math.max(strategy === 'FUTURES_GRID' ? 6.0 : 3.0, baseSl * 2).toFixed(1)));
                  setTrailingStopEnabled(true);
                }}
                className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg transition-colors cursor-pointer"
              >
                {language === 'ta' ? '2:1 R:R அமைக்க' : 'Set 2:1 R:R'}
              </button>
            </div>
          )}

          {/* Trailing Stop-Loss & Trailing Up-Grid Controls */}
          <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Trailing Stop-Loss (Profit Lock-In)</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Ratchets stop floor upward as price rallies so gains lock in automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTrailingStopEnabled((v) => !v)}
                className={`px-3 py-1 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer ${
                  trailingStopEnabled
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-900 text-slate-400 border-slate-700'
                }`}
              >
                {trailingStopEnabled ? 'ENABLED' : 'OFF'}
              </button>
            </div>

            {trailingStopEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800/80">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Trailing Callback (%)</label>
                  <input
                    type="number"
                    step="0.2"
                    min="0.4"
                    max="10"
                    value={trailingStopPercent}
                    onChange={(e) => setTrailingStopPercent(Math.max(0.4, Math.min(10, parseFloat(e.target.value) || 0.8)))}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-cyan-300 font-mono"
                  />
                </div>
                {strategy === 'GRID' && (
                  <div className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded px-3 py-1.5">
                    <div>
                      <span className="text-[11px] font-semibold text-white block">Trailing Up-Grid</span>
                      <span className="text-[10px] text-slate-400">Auto-shift range on breakout</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTrailingUpGridEnabled((v) => !v)}
                      className={`px-2.5 py-1 rounded text-[11px] font-mono font-bold border transition-colors cursor-pointer ${
                        trailingUpGridEnabled
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                          : 'bg-slate-950 text-slate-400 border-slate-700'
                      }`}
                    >
                      {trailingUpGridEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800/80">
              <div>
                <div className="text-xs font-bold text-white">
                  {language === 'ta'
                    ? 'Profit அல்லது Loss எடுத்தவுடன் Auto-Pause'
                    : 'Auto-Pause After Profit or Loss'}
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {language === 'ta'
                    ? 'ஒரு வர்த்தகம் Profit அல்லது Loss-ல் முடிந்ததும் Bot தானாக Pause ஆகும் (மீண்டும் உடனே நுழையாது).'
                    : 'Automatically pauses this bot once a trade fully closes in Profit or Loss.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAutoPauseOnTradeClose((v) => !v)}
                className={`px-3 py-1 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer ${
                  autoPauseOnTradeClose
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                    : 'bg-slate-900 text-slate-400 border-slate-700'
                }`}
              >
                {autoPauseOnTradeClose ? 'ENABLED' : 'OFF'}
              </button>
            </div>
          </div>

          {missingExchangeKey && (
            <div className="p-3.5 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200 text-xs space-y-2">
              <div className="flex items-start gap-2 font-mono">
                <Key className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                <span>
                  {mode === 'DEMO'
                    ? 'Demo Mode requires a connected Demo/Testnet Exchange API Key & Secret Key before creating a bot or confirming trades.'
                    : 'Real (Live) Mode requires a connected Mainnet Exchange API Key & Secret Key before creating a bot.'}
                </span>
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
                  Add {mode === 'DEMO' ? 'Demo/Testnet' : 'Live'} API Key & Secret Key →
                </button>
              )}
            </div>
          )}

          {/* Pre-Launch Quick Backtest Verification Module */}
          <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-white">
                    {language === 'ta'
                      ? 'தொடங்கும் முன் Quick Backtest சரிபார்ப்பு'
                      : 'Pre-Launch Quick Backtest'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {language === 'ta'
                      ? `${symbol} கடந்த கால தரவுகளில் உங்கள் தற்போதைய TP/SL அமைப்பைச் சோதிக்கவும்`
                      : `Simulate these exact ${symbol} parameters against real historical candles before launching`}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="inline-flex items-center p-0.5 bg-slate-900 border border-slate-800 rounded-lg text-[11px] font-mono">
                  {(['7D', '30D'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setQuickBacktestPeriod(p);
                        if (quickBacktestResult) {
                          void handleRunQuickBacktest(p);
                        }
                      }}
                      className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                        quickBacktestPeriod === p
                          ? 'bg-amber-500/20 text-amber-300 font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {p} · {p === '7D' ? '15m' : '1h'}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => void handleRunQuickBacktest()}
                  disabled={isRunningBacktest}
                  className="px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-50 text-amber-200 border border-amber-500/40 rounded-lg text-xs font-mono font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {isRunningBacktest ? (
                    <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <TrendingUp className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isRunningBacktest
                      ? language === 'ta'
                        ? 'சோதிக்கிறது...'
                        : 'Testing...'
                      : quickBacktestResult
                      ? language === 'ta'
                        ? 'மீண்டும் சோதி'
                        : 'Re-Run Test'
                      : language === 'ta'
                      ? 'Quick Backtest பார்'
                      : 'Run Quick Backtest'}
                  </span>
                </button>
              </div>
            </div>

            {quickBacktestError && (
              <div className="text-xs font-mono text-rose-400 pt-1">
                {quickBacktestError}
              </div>
            )}

            {quickBacktestResult && (() => {
              const verdict = evaluatePreLaunchBacktest(quickBacktestResult, strategy, language);
              const isStale = quickBacktestSignature !== '' && quickBacktestSignature !== currentConfigSignature;
              const curve = quickBacktestResult.equityCurve || [];
              let sparkPath = '';
              if (curve.length >= 2) {
                const equities = curve.map((pt) => pt.equity);
                const minEq = Math.min(...equities);
                const maxEq = Math.max(...equities);
                const span = Math.max(maxEq - minEq, 1e-6);
                sparkPath = curve
                  .map((pt, idx) => {
                    const x = (idx / (curve.length - 1)) * 220;
                    const y = 34 - ((pt.equity - minEq) / span) * 28;
                    return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ');
              }

              return (
                <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 font-mono font-bold">
                      {verdict.tier === 'STRONG_FIT' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : verdict.tier === 'HIGH_RISK' ? (
                        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                      <span
                        className={
                          verdict.tier === 'STRONG_FIT'
                            ? 'text-emerald-400'
                            : verdict.tier === 'HIGH_RISK'
                            ? 'text-rose-400'
                            : 'text-amber-300'
                        }
                      >
                        {verdict.label}
                      </span>
                    </div>

                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                      <span>{quickBacktestResult.pair}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{quickBacktestResult.timeframe} ({quickBacktestResult.interval})</span>
                      <span aria-hidden="true"> · </span>
                      <span>{quickBacktestResult.dataSource}</span>
                      {isStale && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="text-amber-300">
                            {language === 'ta' ? 'அமைப்பு மாறியுள்ளது — Re-Run செய்யவும்' : 'Params changed — click Re-Run'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-300 leading-relaxed">{verdict.summary}</p>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 font-mono tabular-nums">
                    <div>
                      <span className="text-[10px] text-slate-500 block">
                        {language === 'ta' ? 'நிகர லாபம் (NET ROI)' : 'NET RETURN / ROI'}
                      </span>
                      <span
                        className={`text-xs font-bold ${
                          quickBacktestResult.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {quickBacktestResult.netProfit >= 0 ? '+' : '-'}$
                        {Math.abs(quickBacktestResult.netProfit).toFixed(2)} (
                        {quickBacktestResult.roiPercent >= 0 ? '+' : ''}
                        {quickBacktestResult.roiPercent.toFixed(2)}%)
                      </span>
                    </div>

                    <div>
                      <span className="text-[10px] text-slate-500 block">WIN RATE / TRADES</span>
                      <span className="text-xs font-bold text-cyan-300">
                        {quickBacktestResult.winRate.toFixed(0)}% · {quickBacktestResult.winCount}W/
                        {quickBacktestResult.lossCount}L ({quickBacktestResult.totalTrades})
                      </span>
                    </div>

                    <div>
                      <span className="text-[10px] text-slate-500 block">MAX DRAWDOWN</span>
                      <span className="text-xs font-bold text-rose-400">
                        -{quickBacktestResult.maxDrawdown.toFixed(2)}%
                      </span>
                    </div>

                    <div>
                      <span className="text-[10px] text-slate-500 block">ALPHA / PROFIT FACTOR</span>
                      <span className="text-xs font-bold text-slate-200">
                        {(quickBacktestResult.alphaPercent ?? 0) >= 0 ? '+' : ''}
                        {(quickBacktestResult.alphaPercent ?? 0).toFixed(1)}% · PF{' '}
                        {quickBacktestResult.profitFactor === Infinity
                          ? '∞'
                          : quickBacktestResult.profitFactor.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {sparkPath && (
                    <div className="flex items-center justify-between gap-3 pt-1 text-[10px] font-mono text-slate-500">
                      <span>Equity Curve ({quickBacktestResult.candleCount} candles)</span>
                      <svg
                        viewBox="0 0 220 38"
                        className="w-44 h-8 overflow-visible shrink-0"
                        aria-label="Quick backtest equity curve"
                      >
                        <path
                          d={sparkPath}
                          fill="none"
                          stroke={quickBacktestResult.netProfit >= 0 ? '#34d399' : '#fb7185'}
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {submitError && (
            <div className="p-3 rounded-lg bg-red-950/60 border border-red-500/40 text-red-300 text-xs font-mono">
              {submitError}
            </div>
          )}

          {/* Submit Action */}
          <button
            type="submit"
            disabled={missingExchangeKey}
            className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-bold text-sm rounded-lg shadow-lg shadow-emerald-950/50 transition-all flex items-center justify-center gap-2"
          >
            <Bot className="w-4 h-4" />
            <span>
              {missingExchangeKey
                ? `Add ${mode === 'DEMO' ? 'Demo/Testnet' : 'Live'} API & Secret Key Required`
                : strategy === 'FUTURES_GRID'
                ? `Launch ${mode === 'PAPER' ? 'Paper' : mode} Futures Bot (${safeFuturesLev}x ISOLATED)`
                : `Launch Bot in ${mode} Mode`}
            </span>
          </button>
        </form>

      </div>
    </div>
  );
};
