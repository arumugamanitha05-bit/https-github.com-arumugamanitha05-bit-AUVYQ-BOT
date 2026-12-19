import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Bot,
  CandlestickChart,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Candle, CryptoTicker, MarketAnalysisVerdict } from '../../types/trading';
import { Language } from '../../services/languageService';
import {
  formatChartTimestamp,
  getActiveTimeZone,
  getTimeZoneOffsetLabel,
  subscribeActiveTimeZoneChange,
} from '../../services/dateTimeService';
import {
  CHART_ANALYSIS_TIMEFRAMES,
  ChartAnalysisTimeframe,
  MultiTimeframeAnalysisBundle,
  fetchMultiTimeframeChartAnalysis,
} from '../../services/realMarketFeedService';
import { TradingViewBotPreset, TradingViewChart } from './TradingViewChart';

interface LiveChartAnalysisSectionProps {
  selectedSymbol: string;
  tickers: CryptoTicker[];
  language: Language;
  onSelectSymbol?: (symbol: string) => void;
  onOpenQuickTrade: (symbol: string) => void;
  onOpenCreateBot: (symbol: string, preset?: TradingViewBotPreset) => void;
  onOpenAutoSpotLauncher?: () => void;
  onOpenAutoFuturesLauncher?: () => void;
  onNavigateToBots?: () => void;
}

function formatPriceValue(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0.00';
  if (price < 0.001) return `$${price.toFixed(7)}`;
  if (price < 0.1) return `$${price.toFixed(5)}`;
  if (price < 10) return `$${price.toFixed(4)}`;
  return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function computeEmaSeries(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const series: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    series.push(values[i] * k + series[i - 1] * (1 - k));
  }
  return series;
}

function formatCandleTime(
  timestampMs: number,
  tf: ChartAnalysisTimeframe,
  timeZone: string = getActiveTimeZone(),
  compact: boolean = false
): string {
  return formatChartTimestamp(timestampMs, {
    includeDate: tf === '1h' || tf === '15m',
    compact,
    timeZone,
  });
}

function getVerdictLabel(verdict: MarketAnalysisVerdict, language: Language): string {
  if (language === 'ta') {
    switch (verdict) {
      case 'STRONG_BUY':
        return 'STRONG BUY (வலுவான ஏற்றம்)';
      case 'BUY':
        return 'BUY (ஏற்றம்)';
      case 'STRONG_SELL':
        return 'STRONG SELL (வலுவான இறக்கம்)';
      case 'SELL':
        return 'SELL (இறக்கம்)';
      default:
        return 'NEUTRAL (சமநிலை)';
    }
  }
  return verdict.replace('_', ' ');
}

function getVerdictTextClass(verdict: MarketAnalysisVerdict): string {
  switch (verdict) {
    case 'STRONG_BUY':
    case 'BUY':
      return 'text-emerald-400';
    case 'STRONG_SELL':
    case 'SELL':
      return 'text-rose-400';
    default:
      return 'text-amber-300';
  }
}

export const LiveChartAnalysisSection: React.FC<LiveChartAnalysisSectionProps> = ({
  selectedSymbol,
  tickers,
  language,
  onSelectSymbol,
  onOpenQuickTrade,
  onOpenCreateBot,
  onOpenAutoSpotLauncher,
  onOpenAutoFuturesLauncher,
  onNavigateToBots,
}) => {
  const [activeTimeframe, setActiveTimeframe] = useState<ChartAnalysisTimeframe>('5m');
  const [marketType, setMarketType] = useState<'SPOT' | 'FUTURES'>('SPOT');
  const [bundle, setBundle] = useState<MultiTimeframeAnalysisBundle | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [chartEngine, setChartEngine] = useState<'TRADINGVIEW' | 'SIGNAL'>('TRADINGVIEW');
  const [isTvExpanded, setIsTvExpanded] = useState<boolean>(true);
  const [activeTimeZone, setActiveTimeZone] = useState<string>(() => getActiveTimeZone());

  useEffect(() => {
    const initialTz = getActiveTimeZone();
    setActiveTimeZone((prev) => (prev === initialTz ? prev : initialTz));
    return subscribeActiveTimeZoneChange((nextTz) => {
      setActiveTimeZone((prev) => (prev === nextTz ? prev : nextTz));
    });
  }, []);

  const selectedTicker = useMemo(
    () => tickers.find((t) => t.symbol === selectedSymbol) || tickers[0],
    [tickers, selectedSymbol]
  );
  const activeSymbol = selectedTicker?.symbol || selectedSymbol || 'BTC/USDT';

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setErrorMsg(null);
    setHoveredIdx(null);

    fetchMultiTimeframeChartAnalysis(activeSymbol, marketType)
      .then((res) => {
        if (!cancelled) {
          setBundle(res);
          setIsLoading(false);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setErrorMsg(err?.message || 'Unable to load multi-timeframe chart data.');
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeSymbol, marketType, refreshNonce]);

  const activeSnap = bundle?.snapshots[activeTimeframe];
  const activeAnalysis = activeSnap?.analysis;
  const displayCandles: Candle[] = useMemo(
    () => (activeSnap?.candles || []).slice(-60),
    [activeSnap]
  );

  const chartGeometry = useMemo(() => {
    if (displayCandles.length === 0) return null;
    const width = 920;
    const height = 286;
    const padLeft = 10;
    const padRight = 72;
    const padTop = 14;
    const axisBottomH = 18;
    const volHeight = 42;
    const priceHeight = height - padTop - volHeight - axisBottomH - 12;

    const closes = displayCandles.map((c) => c.close);
    const ema9 = computeEmaSeries(closes, 9);
    const ema21 = computeEmaSeries(closes, 21);

    const minCandleLow = Math.min(...displayCandles.map((c) => c.low), ...ema9, ...ema21);
    const maxCandleHigh = Math.max(...displayCandles.map((c) => c.high), ...ema9, ...ema21);
    const range = Math.max(maxCandleHigh - minCandleLow, maxCandleHigh * 0.001, 1e-8);
    const minY = minCandleLow - range * 0.08;
    const maxY = maxCandleHigh + range * 0.08;
    const spanY = Math.max(maxY - minY, 1e-8);

    const maxVol = Math.max(...displayCandles.map((c) => c.volume), 1e-8);
    const plotWidth = width - padLeft - padRight;
    const stepX = plotWidth / Math.max(displayCandles.length, 1);
    const candleBodyW = Math.max(3, Math.min(11, stepX * 0.62));

    const toY = (price: number) => padTop + ((maxY - price) / spanY) * priceHeight;
    const toX = (idx: number) => padLeft + idx * stepX + stepX / 2;

    const ema9Points = ema9.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');
    const ema21Points = ema21.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      axisBottomH,
      priceHeight,
      volHeight,
      minY,
      maxY,
      maxVol,
      stepX,
      candleBodyW,
      toY,
      toX,
      ema9,
      ema21,
      ema9Points,
      ema21Points,
    };
  }, [displayCandles]);

  const inspectedIndex =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < displayCandles.length
      ? hoveredIdx
      : displayCandles.length - 1;
  const inspectedCandle = displayCandles[inspectedIndex];

  const isTa = language === 'ta';

  return (
    <section
      aria-label="Live Multi-Timeframe Chart Analysis"
      className="bg-slate-900 border border-slate-800 rounded-xl p-2.5 sm:p-5 space-y-4 sm:space-y-5"
    >
      {/* Top Header & Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono">
            <CandlestickChart className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{isTa ? 'நேரடி சார்ட் பகுப்பாய்வு' : 'Live Multi-Timeframe Chart Analysis'}</span>
            <span aria-hidden="true">·</span>
            <span>{activeSymbol}</span>
            <span aria-hidden="true">·</span>
            <span>{marketType === 'FUTURES' ? 'USD-M Futures' : 'Spot Market'}</span>
            {activeSnap && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {activeSnap.source === 'FALLBACK' ? 'Preview Candles' : 'Binance Live Candles'}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="text-lg font-bold text-white tracking-tight">
              {isTa
                ? `${activeSymbol} · 1m, 2m, 5m, 15m, 1h சார்ட் பகுப்பாய்வு`
                : `${activeSymbol} Multi-Timeframe Technical Chart`}
            </h2>
            {selectedTicker && (
              <div className="flex items-center gap-2 text-sm font-mono tabular-nums">
                <span className="font-bold text-white">{formatPriceValue(selectedTicker.price)}</span>
                <span className={selectedTicker.change24h >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {selectedTicker.change24h >= 0 ? '+' : ''}
                  {selectedTicker.change24h.toFixed(2)}%
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Interactive Controls: Coin Quick Select, Spot/Futures, Timeframes, Refresh */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Quick Coin Switcher for Top Pairs */}
          {onSelectSymbol && tickers.length > 1 && (
            <select
              aria-label="Select symbol for chart analysis"
              value={activeSymbol}
              onChange={(e) => onSelectSymbol(e.target.value)}
              className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono font-semibold text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
            >
              {tickers.slice(0, 20).map((tk) => (
                <option key={tk.symbol} value={tk.symbol}>
                  {tk.symbol}
                </option>
              ))}
            </select>
          )}

          {/* TradingView vs Built-in Signal Chart Toggle */}
          <div className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setChartEngine('TRADINGVIEW')}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                chartEngine === 'TRADINGVIEW'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              TradingView
            </button>
            <button
              type="button"
              onClick={() => {
                setChartEngine('SIGNAL');
                setIsTvExpanded(false);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                chartEngine === 'SIGNAL'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {isTa ? 'Signal சார்ட்' : 'Signal Chart'}
            </button>
          </div>

          {/* Spot vs Futures Feed Segmented Control */}
          <div className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg">
            {(['SPOT', 'FUTURES'] as const).map((mk) => (
              <button
                key={mk}
                type="button"
                onClick={() => setMarketType(mk)}
                className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  marketType === mk
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {mk === 'SPOT' ? 'Spot' : 'Futures'}
              </button>
            ))}
          </div>

          {/* 1m / 2m / 5m / 15m / 1h Timeframe Segmented Control */}
          <div className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg">
            {CHART_ANALYSIS_TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setActiveTimeframe(tf)}
                className={`px-3 py-1.5 rounded-md text-xs font-mono font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTimeframe === tf
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setRefreshNonce((n) => n + 1)}
            disabled={isLoading}
            className="px-3 py-2 bg-slate-950 hover:bg-slate-800 disabled:opacity-50 border border-slate-800 rounded-lg text-xs font-mono font-semibold text-slate-200 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            title={isTa ? 'சார்ட் தகவலை புதுப்பிக்கவும்' : 'Refresh multi-timeframe analysis'}
          >
            <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isTa ? 'புதுப்பி' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* All-5 Timeframe Confluence Matrix (1m, 2m, 5m, 15m, 1h) */}
      {bundle && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-mono text-slate-300 flex flex-wrap items-center gap-2">
              <span className="font-semibold text-white">
                {isTa ? '5-Timeframe ஒருங்கிணைந்த முடிவு:' : '5-Timeframe Consensus:'}
              </span>
              <span className={`font-bold ${getVerdictTextClass(bundle.consensus.verdict)}`}>
                {getVerdictLabel(bundle.consensus.verdict, language)}
              </span>
              <span className="text-slate-500" aria-hidden="true">·</span>
              <span className="tabular-nums text-slate-300">
                Score {bundle.consensus.avgScore >= 0 ? '+' : ''}
                {bundle.consensus.avgScore}
              </span>
              <span className="text-slate-500" aria-hidden="true">·</span>
              <span className="text-emerald-400 tabular-nums">
                {bundle.consensus.bullishCount}/5 Bullish
              </span>
              <span className="text-slate-500" aria-hidden="true">·</span>
              <span className="text-rose-400 tabular-nums">
                {bundle.consensus.bearishCount}/5 Bearish
              </span>
            </div>

            <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-2">
              <span>
                {isTa ? 'குறுகிய காலம் (1m–5m):' : 'Scalp (1m–5m):'}{' '}
                <strong
                  className={
                    bundle.consensus.shortTermBias === 'BULLISH'
                      ? 'text-emerald-400'
                      : bundle.consensus.shortTermBias === 'BEARISH'
                      ? 'text-rose-400'
                      : 'text-amber-300'
                  }
                >
                  {bundle.consensus.shortTermBias}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isTa ? 'நடுத்தர டிரெண்ட் (15m–1h):' : 'Swing (15m–1h):'}{' '}
                <strong
                  className={
                    bundle.consensus.swingBias === 'BULLISH'
                      ? 'text-emerald-400'
                      : bundle.consensus.swingBias === 'BEARISH'
                      ? 'text-rose-400'
                      : 'text-amber-300'
                  }
                >
                  {bundle.consensus.swingBias}
                </strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {CHART_ANALYSIS_TIMEFRAMES.map((tf) => {
              const snap = bundle.snapshots[tf];
              const a = snap.analysis;
              const isSelected = activeTimeframe === tf;
              const emaBull = a.indicators.ema9 >= a.indicators.ema21;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setActiveTimeframe(tf)}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-slate-800 border-emerald-500/60'
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-mono">
                    <span className="font-bold text-white">{tf}</span>
                    <span className={`font-bold tabular-nums ${getVerdictTextClass(a.verdict)}`}>
                      {a.overallScore >= 0 ? '+' : ''}
                      {a.overallScore}
                    </span>
                  </div>
                  <div className={`mt-1 text-[11px] font-mono font-semibold truncate ${getVerdictTextClass(a.verdict)}`}>
                    {a.verdict.replace('_', ' ')}
                  </div>
                  <div className="mt-1.5 text-[11px] font-mono text-slate-400 tabular-nums flex items-center justify-between gap-1">
                    <span>RSI {a.indicators.rsi14.toFixed(1)}</span>
                    <span className={emaBull ? 'text-emerald-400' : 'text-rose-400'}>
                      {emaBull ? 'EMA ↑' : 'EMA ↓'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Content: TradingView / Candlestick Chart + Technical Readout */}
      {chartEngine === 'SIGNAL' && isLoading && !bundle ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 h-72 bg-slate-950/80 border border-slate-800 rounded-lg animate-pulse flex items-center justify-center text-xs font-mono text-slate-400">
            {isTa
              ? `${activeSymbol} (1m, 2m, 5m, 15m, 1h) நேரடி மெழுகுவர்த்தி தரவு ஏற்றப்படுகிறது...`
              : `Loading live 1m, 2m, 5m, 15m & 1h candles for ${activeSymbol}...`}
          </div>
          <div className="lg:col-span-4 h-72 bg-slate-950/80 border border-slate-800 rounded-lg animate-pulse" />
        </div>
      ) : chartEngine === 'SIGNAL' && errorMsg ? (
        <div className="p-6 bg-slate-950 border border-rose-500/30 rounded-lg flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-mono text-rose-300">{errorMsg}</div>
          <button
            type="button"
            onClick={() => setRefreshNonce((n) => n + 1)}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-mono font-semibold rounded-lg cursor-pointer"
          >
            {isTa ? 'மீண்டும் முயற்சி' : 'Retry'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left Chart Column: TradingView Live Chart OR Built-in Signal SVG Chart */}
          <div
            className={`${
              chartEngine === 'TRADINGVIEW' && isTvExpanded ? 'lg:col-span-12' : 'lg:col-span-8'
            } bg-slate-950 border border-slate-800 rounded-lg p-2 sm:p-4 flex flex-col justify-between gap-3`}
          >
            {chartEngine === 'TRADINGVIEW' ? (
              <TradingViewChart
                symbol={activeSymbol}
                marketType={marketType}
                timeframe={activeTimeframe}
                timezone={activeTimeZone}
                language={language}
                isExpanded={isTvExpanded}
                onToggleExpand={() => setIsTvExpanded((prev) => !prev)}
                onFallbackToSignalChart={() => {
                  setChartEngine('SIGNAL');
                  setIsTvExpanded(false);
                }}
                onOpenQuickTrade={onOpenQuickTrade}
                onOpenCreateBot={onOpenCreateBot}
                onOpenAutoSpotLauncher={onOpenAutoSpotLauncher}
                onOpenAutoFuturesLauncher={onOpenAutoFuturesLauncher}
                onNavigateToBots={onNavigateToBots}
              />
            ) : (
              <>
                {/* OHLC Crosshair Legend Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums border-b border-slate-800/80 pb-2.5">
                  {inspectedCandle ? (
                    <div className="flex flex-wrap items-center gap-3 text-slate-300">
                      <span className="font-bold text-white" title={getTimeZoneOffsetLabel(activeTimeZone)}>
                        {activeTimeframe} · {formatCandleTime(inspectedCandle.timestamp, activeTimeframe, activeTimeZone)} · {getTimeZoneOffsetLabel(activeTimeZone)}
                      </span>
                      <span>
                        O <strong className="text-slate-100">{formatPriceValue(inspectedCandle.open)}</strong>
                      </span>
                      <span>
                        H <strong className="text-emerald-400">{formatPriceValue(inspectedCandle.high)}</strong>
                      </span>
                      <span>
                        L <strong className="text-rose-400">{formatPriceValue(inspectedCandle.low)}</strong>
                      </span>
                      <span>
                        C{' '}
                        <strong
                          className={
                            inspectedCandle.close >= inspectedCandle.open ? 'text-emerald-400' : 'text-rose-400'
                          }
                        >
                          {formatPriceValue(inspectedCandle.close)}
                        </strong>
                      </span>
                      <span>
                        Vol <strong className="text-slate-200">{inspectedCandle.volume.toFixed(2)}</strong>
                      </span>
                    </div>
                  ) : (
                    <span className="text-slate-500">No candles available</span>
                  )}

                  <div className="flex items-center gap-3 text-[10px] text-slate-400">
                    <span className="text-amber-300">EMA 9</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-cyan-300">EMA 21</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-400">Support</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-rose-400">Resistance</span>
                  </div>
                </div>

                {/* Interactive SVG Candlestick Canvas */}
                {chartGeometry && activeAnalysis ? (
                  <div className="w-full overflow-hidden">
                <svg
                  viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
                  className="w-full h-64 sm:h-72 select-none"
                  onMouseLeave={() => setHoveredIdx(null)}
                >
                  {/* Horizontal Grid & Right Price Axis */}
                  {[0.15, 0.4, 0.65, 0.9].map((ratio) => {
                    const priceAtTick = chartGeometry.maxY - ratio * (chartGeometry.maxY - chartGeometry.minY);
                    const y = chartGeometry.toY(priceAtTick);
                    return (
                      <g key={ratio}>
                        <line
                          x1={chartGeometry.padLeft}
                          y1={y}
                          x2={chartGeometry.width - chartGeometry.padRight}
                          y2={y}
                          stroke="#1e293b"
                          strokeDasharray="3 3"
                          strokeWidth="1"
                        />
                        <text
                          x={chartGeometry.width - chartGeometry.padRight + 6}
                          y={y + 3}
                          fill="#94a3b8"
                          fontSize="10"
                          fontFamily="monospace"
                        >
                          {formatPriceValue(priceAtTick).replace('$', '')}
                        </text>
                      </g>
                    );
                  })}

                  {/* Nearest Support & Resistance Lines (if within visible range) */}
                  {activeAnalysis.technicalStructure.nearestSupport >= chartGeometry.minY &&
                    activeAnalysis.technicalStructure.nearestSupport <= chartGeometry.maxY && (
                      <line
                        x1={chartGeometry.padLeft}
                        y1={chartGeometry.toY(activeAnalysis.technicalStructure.nearestSupport)}
                        x2={chartGeometry.width - chartGeometry.padRight}
                        y2={chartGeometry.toY(activeAnalysis.technicalStructure.nearestSupport)}
                        stroke="#10b981"
                        strokeOpacity="0.55"
                        strokeDasharray="5 4"
                        strokeWidth="1.2"
                      />
                    )}
                  {activeAnalysis.technicalStructure.nearestResistance >= chartGeometry.minY &&
                    activeAnalysis.technicalStructure.nearestResistance <= chartGeometry.maxY && (
                      <line
                        x1={chartGeometry.padLeft}
                        y1={chartGeometry.toY(activeAnalysis.technicalStructure.nearestResistance)}
                        x2={chartGeometry.width - chartGeometry.padRight}
                        y2={chartGeometry.toY(activeAnalysis.technicalStructure.nearestResistance)}
                        stroke="#f43f5e"
                        strokeOpacity="0.55"
                        strokeDasharray="5 4"
                        strokeWidth="1.2"
                      />
                    )}

                  {/* Volume Histogram at Bottom */}
                  {displayCandles.map((c, idx) => {
                    const isUp = c.close >= c.open;
                    const x = chartGeometry.toX(idx);
                    const barH = (c.volume / chartGeometry.maxVol) * chartGeometry.volHeight;
                    const barY = chartGeometry.height - chartGeometry.axisBottomH - barH - 2;
                    return (
                      <rect
                        key={`vol_${c.timestamp}_${idx}`}
                        x={x - chartGeometry.candleBodyW / 2}
                        y={barY}
                        width={chartGeometry.candleBodyW}
                        height={Math.max(1.5, barH)}
                        fill={isUp ? '#10b981' : '#f43f5e'}
                        fillOpacity={inspectedIndex === idx ? 0.55 : 0.25}
                      />
                    );
                  })}

                  {/* OHLC Candlesticks */}
                  {displayCandles.map((c, idx) => {
                    const isUp = c.close >= c.open;
                    const color = isUp ? '#10b981' : '#f43f5e';
                    const x = chartGeometry.toX(idx);
                    const highY = chartGeometry.toY(c.high);
                    const lowY = chartGeometry.toY(c.low);
                    const openY = chartGeometry.toY(c.open);
                    const closeY = chartGeometry.toY(c.close);
                    const bodyTop = Math.min(openY, closeY);
                    const bodyHeight = Math.max(1.5, Math.abs(closeY - openY));

                    return (
                      <g
                        key={`candle_${c.timestamp}_${idx}`}
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onClick={() => setHoveredIdx(idx)}
                        className="cursor-crosshair"
                      >
                        {/* Invisible wide hit target for smooth hover */}
                        <rect
                          x={x - chartGeometry.stepX / 2}
                          y={chartGeometry.padTop}
                          width={chartGeometry.stepX}
                          height={chartGeometry.height - chartGeometry.padTop - chartGeometry.axisBottomH}
                          fill="transparent"
                        />
                        {hoveredIdx === idx && (
                          <line
                            x1={x}
                            y1={chartGeometry.padTop}
                            x2={x}
                            y2={chartGeometry.height - chartGeometry.axisBottomH - 2}
                            stroke="#475569"
                            strokeDasharray="2 2"
                            strokeWidth="1"
                          />
                        )}
                        <line
                          x1={x}
                          y1={highY}
                          x2={x}
                          y2={lowY}
                          stroke={color}
                          strokeWidth="1.2"
                        />
                        <rect
                          x={x - chartGeometry.candleBodyW / 2}
                          y={bodyTop}
                          width={chartGeometry.candleBodyW}
                          height={bodyHeight}
                          fill={color}
                          rx="0.75"
                        />
                      </g>
                    );
                  })}

                  {/* EMA 9 & EMA 21 Overlays */}
                  <polyline
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="1.5"
                    strokeOpacity="0.9"
                    points={chartGeometry.ema9Points}
                  />
                  <polyline
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth="1.5"
                    strokeOpacity="0.85"
                    points={chartGeometry.ema21Points}
                  />

                  {/* Bottom Time Axis Ticks in Active Timezone */}
                  {Array.from(
                    new Set([
                      0,
                      Math.floor(displayCandles.length * 0.25),
                      Math.floor(displayCandles.length * 0.5),
                      Math.floor(displayCandles.length * 0.75),
                      Math.max(0, displayCandles.length - 1),
                    ])
                  ).map((tickIdx) => {
                    const tickCandle = displayCandles[tickIdx];
                    if (!tickCandle) return null;
                    const tx = chartGeometry.toX(tickIdx);
                    const anchor =
                      tickIdx === 0
                        ? 'start'
                        : tickIdx === displayCandles.length - 1
                        ? 'end'
                        : 'middle';
                    return (
                      <text
                        key={`x_tick_${tickIdx}`}
                        x={tx}
                        y={chartGeometry.height - 4}
                        textAnchor={anchor}
                        fill="#64748b"
                        fontSize="10"
                        fontFamily="monospace"
                      >
                        {formatCandleTime(tickCandle.timestamp, activeTimeframe, activeTimeZone, true)}
                      </text>
                    );
                  })}
                </svg>
              </div>
            ) : (
              <div className="h-64 flex items-center justify-center text-xs font-mono text-slate-400">
                No candle series available for {activeTimeframe}.
              </div>
            )}
              </>
            )}

            {/* Quick Action Footer inside Chart Panel */}
            <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-mono text-slate-400">
                {activeAnalysis && (
                  <span>
                    {activeAnalysis.candleCount} Candles ({activeTimeframe}) · Confidence{' '}
                    <strong className="text-white tabular-nums">{activeAnalysis.confidence}%</strong> · Structure{' '}
                    <strong className="text-slate-200">{activeAnalysis.technicalStructure.trend}</strong>
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenQuickTrade(activeSymbol)}
                  className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isTa ? `Trade ${selectedTicker?.baseAsset || ''}` : `Quick Trade ${selectedTicker?.baseAsset || ''}`}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenCreateBot(activeSymbol, {
                      strategy: marketType === 'FUTURES' ? 'FUTURES_GRID' : 'REAL_SMART_CONFLUENCE',
                      marketType,
                    })
                  }
                  className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>{isTa ? 'Bot உருவாக்கு' : 'Create Bot'}</span>
                </button>
                {onOpenAutoSpotLauncher && (
                  <button
                    type="button"
                    onClick={onOpenAutoSpotLauncher}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-slate-700 font-semibold text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isTa ? 'Auto Spot' : 'Auto Spot'}
                  </button>
                )}
                {onOpenAutoFuturesLauncher && (
                  <button
                    type="button"
                    onClick={onOpenAutoFuturesLauncher}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-amber-300 border border-slate-700 font-semibold text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isTa ? 'Auto Futures 3×' : 'Auto Futures 3×'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right 4 Columns (or full width below when TradingView is expanded): Technical Diagnostics */}
          {activeAnalysis ? (
            <div
              className={`${
                chartEngine === 'TRADINGVIEW' && isTvExpanded ? 'lg:col-span-12' : 'lg:col-span-4'
              } bg-slate-950 border border-slate-800 rounded-lg p-4 flex flex-col justify-between gap-4`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-800">
                  <div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {activeTimeframe} {isTa ? 'தொழில்நுட்ப நிலை' : 'Technical Signal'}
                    </div>
                    <div className={`text-base font-bold font-mono ${getVerdictTextClass(activeAnalysis.verdict)}`}>
                      {getVerdictLabel(activeAnalysis.verdict, language)}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-[10px] text-slate-400">SCORE</div>
                    <div className={`text-lg font-extrabold ${getVerdictTextClass(activeAnalysis.verdict)}`}>
                      {activeAnalysis.overallScore >= 0 ? '+' : ''}
                      {activeAnalysis.overallScore}
                    </div>
                  </div>
                </div>

                {/* Key Indicators Table */}
                <div className="divide-y divide-slate-800/70 text-xs font-mono tabular-nums">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-400">RSI (14)</span>
                    <span
                      className={`font-bold ${
                        activeAnalysis.indicators.rsi14 <= 35
                          ? 'text-emerald-400'
                          : activeAnalysis.indicators.rsi14 >= 68
                          ? 'text-rose-400'
                          : 'text-slate-100'
                      }`}
                    >
                      {activeAnalysis.indicators.rsi14.toFixed(1)}{' '}
                      <span className="text-[10px] font-normal text-slate-400">
                        {activeAnalysis.indicators.rsi14 <= 35
                          ? '(Oversold)'
                          : activeAnalysis.indicators.rsi14 >= 68
                          ? '(Overbought)'
                          : '(Balanced)'}
                      </span>
                    </span>
                  </div>

                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-400">MACD / Hist</span>
                    <span
                      className={`font-bold ${
                        activeAnalysis.indicators.macdHistogram >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {activeAnalysis.indicators.macdHistogram >= 0 ? '+' : ''}
                      {activeAnalysis.indicators.macdHistogram.toFixed(4)}
                      {activeAnalysis.indicators.macdCrossover !== 'NONE' && (
                        <span className="text-[10px] ml-1 text-amber-300">
                          ({activeAnalysis.indicators.macdCrossover.replace('_CROSS', '')})
                        </span>
                      )}
                    </span>
                  </div>

                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-400">EMA 9 / EMA 21</span>
                    <span
                      className={`font-bold flex items-center gap-1 ${
                        activeAnalysis.indicators.ema9 >= activeAnalysis.indicators.ema21
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {activeAnalysis.indicators.ema9 >= activeAnalysis.indicators.ema21 ? (
                        <TrendingUp className="w-3.5 h-3.5" />
                      ) : (
                        <TrendingDown className="w-3.5 h-3.5" />
                      )}
                      {activeAnalysis.indicators.ema9 >= activeAnalysis.indicators.ema21 ? 'Bullish' : 'Bearish'}
                    </span>
                  </div>

                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-400">Bollinger %B</span>
                    <span className="font-bold text-slate-200">
                      {(activeAnalysis.indicators.bollingerPercentB * 100).toFixed(0)}% · BW{' '}
                      {activeAnalysis.indicators.bollingerBandwidthPct.toFixed(2)}%
                    </span>
                  </div>

                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-400">ADX (14) / ATR%</span>
                    <span className="font-bold text-slate-200">
                      {activeAnalysis.indicators.adx14.toFixed(1)}{' '}
                      <span className="text-slate-400 font-normal">
                        ({activeAnalysis.indicators.adx14 < 15 ? 'Chop' : 'Trend'})
                      </span>{' '}
                      · {activeAnalysis.indicators.atrPct.toFixed(2)}%
                    </span>
                  </div>

                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-400">Support / Resist</span>
                    <span className="font-bold text-slate-200">
                      <span className="text-emerald-400">
                        {formatPriceValue(activeAnalysis.technicalStructure.nearestSupport)}
                      </span>{' '}
                      /{' '}
                      <span className="text-rose-400">
                        {formatPriceValue(activeAnalysis.technicalStructure.nearestResistance)}
                      </span>
                    </span>
                  </div>

                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-400">Fib 0.618 / Orderbook</span>
                    <span className="font-bold text-slate-200">
                      {formatPriceValue(activeAnalysis.technicalStructure.fib618)} ·{' '}
                      <span
                        className={
                          activeAnalysis.technicalStructure.orderbookImbalancePct >= 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }
                      >
                        {activeAnalysis.technicalStructure.orderbookImbalancePct >= 0 ? '+' : ''}
                        {activeAnalysis.technicalStructure.orderbookImbalancePct.toFixed(0)}% OB
                      </span>
                    </span>
                  </div>
                </div>

                {/* Candlestick Patterns */}
                {activeAnalysis.candlestickPatterns.length > 0 && (
                  <div className="pt-2 border-t border-slate-800 space-y-1">
                    <div className="text-[11px] font-mono text-slate-400">
                      {isTa ? 'கண்டறியப்பட்ட மெழுகுவர்த்தி அமைப்பு:' : 'Detected Candlestick Pattern:'}
                    </div>
                    {activeAnalysis.candlestickPatterns.slice(0, 2).map((pat, i) => (
                      <div key={`${pat.name}_${i}`} className="text-xs font-mono flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">{pat.name}</span>
                        <span
                          className={
                            pat.bias === 'BULLISH'
                              ? 'text-emerald-400'
                              : pat.bias === 'BEARISH'
                              ? 'text-rose-400'
                              : 'text-slate-400'
                          }
                        >
                          {pat.bias}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Top Signal Reasons */}
              <div className="pt-2.5 border-t border-slate-800 space-y-1.5">
                <div className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{isTa ? `${activeTimeframe} முக்கிய சிக்னல் காரணங்கள்:` : `${activeTimeframe} Key Signal Drivers:`}</span>
                </div>
                <ul className="space-y-1 text-[11px] font-sans text-slate-300 leading-snug">
                  {activeAnalysis.reasons.slice(0, 4).map((reason, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      {activeAnalysis.overallScore >= 0 ? (
                        <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <ArrowDownRight className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                      )}
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div
              className={`${
                chartEngine === 'TRADINGVIEW' && isTvExpanded ? 'lg:col-span-12' : 'lg:col-span-4'
              } bg-slate-950 border border-slate-800 rounded-lg p-4 flex items-center justify-center text-xs font-mono text-slate-400`}
            >
              {isLoading
                ? isTa
                  ? 'தொழில்நுட்ப சிக்னல்கள் கணக்கிடப்படுகின்றன...'
                  : 'Computing 5-timeframe technical signals...'
                : errorMsg || 'Technical diagnostics ready on refresh.'}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
