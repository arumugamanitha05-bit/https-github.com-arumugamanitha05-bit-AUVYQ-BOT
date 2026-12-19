import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Bot,
  ChevronDown,
  ExternalLink,
  Flame,
  Grid,
  LayoutDashboard,
  Maximize2,
  Minimize2,
  PenTool,
  RotateCw,
  SlidersHorizontal,
  X,
  Zap,
} from 'lucide-react';
import { Language } from '../../services/languageService';
import {
  getActiveTimeZone,
  getTimeZoneOffsetLabel,
  subscribeActiveTimeZoneChange,
} from '../../services/dateTimeService';
import { StrategyType } from '../../types/trading';
import {
  TradingViewIndicatorPreset,
  buildTradingViewIframeSrcDoc,
  formatTradingViewIntervalLabel,
  formatTradingViewSymbol,
  getTradingViewExternalUrl,
  getTradingViewStudiesForPreset,
  mapTimeframeToTradingViewInterval,
} from '../../services/tradingViewService';

export interface TradingViewBotPreset {
  strategy?: StrategyType;
  marketType?: 'SPOT' | 'FUTURES';
  futuresSide?: 'LONG' | 'SHORT';
}

interface TradingViewChartProps {
  symbol: string;
  marketType: 'SPOT' | 'FUTURES';
  timeframe: string;
  timezone?: string;
  language?: Language;
  defaultHeightClass?: string;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  onFallbackToSignalChart?: () => void;
  onOpenQuickTrade?: (symbol: string) => void;
  onOpenCreateBot?: (symbol: string, preset?: TradingViewBotPreset) => void;
  onOpenAutoSpotLauncher?: () => void;
  onOpenAutoFuturesLauncher?: () => void;
  onNavigateToBots?: () => void;
  onBeforeNavigate?: () => void;
}

const INDICATOR_PRESETS: Array<{ id: TradingViewIndicatorPreset; label: string; taLabel: string }> = [
  { id: 'EMA_RSI', label: 'EMA + RSI', taLabel: 'EMA + RSI' },
  { id: 'TREND_MACD', label: 'EMA + MACD + RSI', taLabel: 'EMA + MACD + RSI' },
  { id: 'BOLLINGER_RSI', label: 'Bollinger + RSI', taLabel: 'Bollinger + RSI' },
  { id: 'CLEAN', label: 'Price Only', taLabel: 'விலை மட்டும்' },
];

export const TradingViewChart: React.FC<TradingViewChartProps> = ({
  symbol,
  marketType,
  timeframe,
  timezone,
  language = 'en',
  defaultHeightClass = 'h-[62dvh] min-h-[420px] sm:h-[68dvh] lg:h-[74dvh] lg:min-h-[560px]',
  isExpanded = false,
  onToggleExpand,
  onFallbackToSignalChart,
  onOpenQuickTrade,
  onOpenCreateBot,
  onOpenAutoSpotLauncher,
  onOpenAutoFuturesLauncher,
  onNavigateToBots,
  onBeforeNavigate,
}) => {
  const isTa = language === 'ta';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const botMenuRef = useRef<HTMLDivElement | null>(null);

  const [subscribedTz, setSubscribedTz] = useState<string>(() => getActiveTimeZone());
  useEffect(() => {
    const initialTz = getActiveTimeZone();
    setSubscribedTz((prev) => (prev === initialTz ? prev : initialTz));
    return subscribeActiveTimeZoneChange((nextTz) => {
      setSubscribedTz((prev) => (prev === nextTz ? prev : nextTz));
    });
  }, []);
  const activeTimeZone = timezone || subscribedTz;

  const [preset, setPreset] = useState<TradingViewIndicatorPreset>('EMA_RSI');
  const [showDrawingTools, setShowDrawingTools] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [iframeLoaded, setIframeLoaded] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isLandscapeLocked, setIsLandscapeLocked] = useState<boolean>(false);
  const [botMenuOpen, setBotMenuOpen] = useState<boolean>(false);
  const [viewportDims, setViewportDims] = useState<{ w: number; h: number }>(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1280, h: 720 }
  );

  const isViewportLandscape = viewportDims.w > viewportDims.h;
  const isCompactLandscape = isViewportLandscape && viewportDims.h < 560;
  const isCssRotatedLandscape = isFullscreen && isLandscapeLocked && !isViewportLandscape;
  const isLandscapeActive = isViewportLandscape || isCssRotatedLandscape;

  const baseAsset = useMemo(
    () => (symbol.split('/')[0] || symbol || 'BTC').trim().toUpperCase(),
    [symbol]
  );

  const tvSymbol = useMemo(
    () => formatTradingViewSymbol(symbol, marketType),
    [symbol, marketType]
  );
  const tvInterval = useMemo(
    () => mapTimeframeToTradingViewInterval(timeframe),
    [timeframe]
  );
  const intervalLabel = useMemo(
    () => formatTradingViewIntervalLabel(tvInterval, timeframe),
    [tvInterval, timeframe]
  );
  const tzBadgeLabel = useMemo(
    () => getTimeZoneOffsetLabel(activeTimeZone),
    [activeTimeZone]
  );
  const studies = useMemo(() => getTradingViewStudiesForPreset(preset), [preset]);
  const externalChartUrl = useMemo(
    () => getTradingViewExternalUrl(tvSymbol, tvInterval),
    [tvSymbol, tvInterval]
  );

  const srcDoc = useMemo(
    () =>
      buildTradingViewIframeSrcDoc({
        symbol,
        marketType,
        interval: timeframe,
        studies,
        hideSideToolbar: !showDrawingTools,
        timezone: activeTimeZone,
        locale: 'en',
      }),
    [symbol, marketType, timeframe, studies, showDrawingTools, activeTimeZone]
  );

  const widgetKey = `${tvSymbol}_${tvInterval}_${activeTimeZone}_${preset}_${showDrawingTools ? 'tools' : 'clean'}_${
    isFullscreen ? 'fs' : 'inline'
  }_${isCssRotatedLandscape ? 'rot' : 'std'}`;

  useEffect(() => {
    setIframeLoaded(false);
    const loadTimeout = setTimeout(() => {
      setIframeLoaded(true);
    }, 3200);
    return () => clearTimeout(loadTimeout);
  }, [widgetKey]);

  useEffect(() => {
    const updateViewport = () => {
      setViewportDims({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
    };
  }, []);

  useEffect(() => {
    if (!botMenuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (botMenuRef.current && botMenuRef.current.contains(target)) return;
      if (target && target.closest('[data-tv-bot-toggle="true"]')) return;
      setBotMenuOpen(false);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBotMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [botMenuOpen]);

  const tryLockLandscapeOrientation = async () => {
    try {
      const orientationObj = (screen as unknown as { orientation?: { lock?: (o: string) => Promise<void> } }).orientation;
      if (orientationObj && typeof orientationObj.lock === 'function') {
        await orientationObj.lock('landscape');
      }
    } catch {
      // Fallback: CSS 90-degree full-viewport landscape stage handles portrait-locked phones & iframes
    }
  };

  const tryUnlockOrientation = () => {
    try {
      const orientationObj = (screen as unknown as { orientation?: { unlock?: () => void } }).orientation;
      if (orientationObj && typeof orientationObj.unlock === 'function') {
        orientationObj.unlock();
      }
    } catch {
      // Ignore if unsupported
    }
  };

  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !botMenuOpen) {
        setIsFullscreen(false);
        setIsLandscapeLocked(false);
        tryUnlockOrientation();
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
      }
    };

    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
        setIsLandscapeLocked(false);
        tryUnlockOrientation();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, [isFullscreen, botMenuOpen]);

  const enterFullscreen = async (withLandscape = false) => {
    setIsFullscreen(true);
    if (withLandscape) {
      setIsLandscapeLocked(true);
    }
    const el = document.documentElement;
    if (el && typeof el.requestFullscreen === 'function') {
      try {
        await el.requestFullscreen();
      } catch {
        // Portal full-viewport overlay remains active cleanly inside iframes & mobile browsers
      }
    }
    if (withLandscape) {
      await tryLockLandscapeOrientation();
    }
  };

  const exitFullscreen = () => {
    setIsFullscreen(false);
    setIsLandscapeLocked(false);
    setBotMenuOpen(false);
    tryUnlockOrientation();
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  };

  const handleToggleLandscape = async () => {
    if (!isFullscreen) {
      await enterFullscreen(true);
      return;
    }
    const next = !isLandscapeLocked;
    setIsLandscapeLocked(next);
    if (next) {
      await tryLockLandscapeOrientation();
    } else {
      tryUnlockOrientation();
    }
  };

  const prepareForModalAction = () => {
    setBotMenuOpen(false);
    if (isCssRotatedLandscape) {
      setIsLandscapeLocked(false);
      tryUnlockOrientation();
    }
  };

  const hasBotOptions = Boolean(
    onOpenCreateBot || onOpenAutoSpotLauncher || onOpenAutoFuturesLauncher || onNavigateToBots
  );

  const heightClass = isFullscreen
    ? 'flex-1 min-h-0 w-full'
    : isCompactLandscape
    ? 'h-[78dvh] min-h-[290px]'
    : isExpanded
    ? 'h-[66dvh] min-h-[450px] sm:h-[72dvh] lg:h-[78dvh] lg:min-h-[600px]'
    : defaultHeightClass;

  const fullscreenContainerClass = isCssRotatedLandscape
    ? 'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rotate-90 origin-center z-[55] w-[100dvh] h-[100dvw] bg-slate-950 p-1.5 flex flex-col gap-1 min-w-0'
    : `fixed inset-0 z-[55] w-screen h-[100dvh] bg-slate-950 ${
        isCompactLandscape ? 'p-1 sm:p-2 gap-1' : 'p-1.5 sm:p-2.5 gap-1.5'
      } flex flex-col min-w-0`;

  const chartNode = (
    <div
      ref={containerRef}
      className={
        isFullscreen ? fullscreenContainerClass : 'flex flex-col gap-2.5 min-w-0 h-full'
      }
    >
      {/* TradingView Toolbar (adapts smoothly to Mobile Portrait, Landscape, & Desktop) */}
      <div
        className={`flex items-center justify-between gap-2 border-b border-slate-800/80 text-xs shrink-0 px-0.5 ${
          isFullscreen && isLandscapeActive
            ? 'flex-nowrap py-1 overflow-x-auto'
            : 'flex-wrap pb-2'
        }`}
      >
        <div className="flex items-center gap-1.5 sm:gap-2 font-mono text-slate-400 tabular-nums min-w-0 shrink-0">
          <span className="font-bold text-white whitespace-nowrap">{tvSymbol}</span>
          <span aria-hidden="true">·</span>
          <span
            className="whitespace-nowrap"
            title={
              timeframe.trim().toLowerCase() === '2m' && tvInterval === '3'
                ? 'TradingView widget does not offer 2m natively and displays nearest 3m bars; Signal Chart computes exact 2m candles.'
                : undefined
            }
          >
            {intervalLabel}
          </span>
          {!isLandscapeActive && (
            <>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="hidden sm:inline whitespace-nowrap" title={activeTimeZone}>
                {tzBadgeLabel}
              </span>
            </>
          )}
        </div>

        <div
          className={`flex items-center gap-1.5 sm:gap-2 shrink-0 ${
            isFullscreen && isLandscapeActive ? 'flex-nowrap' : 'flex-wrap'
          }`}
        >
          {/* Direct Quick Trade Action */}
          {onOpenQuickTrade && (
            <button
              type="button"
              onClick={() => {
                prepareForModalAction();
                onOpenQuickTrade(symbol);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-mono font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              title={isTa ? `${symbol} உடனடி Trade செய்` : `Open Quick Trade for ${symbol}`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
              <span>{isTa ? `Trade ${baseAsset}` : `Trade ${baseAsset}`}</span>
            </button>
          )}

          {/* Direct Bot Create & Auto-Bot Options Menu */}
          {hasBotOptions && (
            <button
              type="button"
              data-tv-bot-toggle="true"
              onClick={() => setBotMenuOpen((prev) => !prev)}
              aria-expanded={botMenuOpen}
              aria-haspopup="menu"
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                botMenuOpen
                  ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                  : 'bg-slate-900 hover:bg-slate-800 border-cyan-500/40 text-cyan-300'
              }`}
              title={isTa ? 'Bot Create விருப்பங்களைத் திற' : 'Open Bot Create options'}
            >
              <Bot className="w-3.5 h-3.5 shrink-0" />
              <span>{isTa ? 'Bot உருவாக்கு' : 'Create Bot'}</span>
              <ChevronDown className={`w-3 h-3 transition-transform ${botMenuOpen ? 'rotate-180' : ''}`} />
            </button>
          )}

          {/* Indicator Preset Selector */}
          <label className="inline-flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] font-mono text-slate-300 shrink-0">
            <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <select
              aria-label="TradingView indicator preset"
              value={preset}
              onChange={(e) => setPreset(e.target.value as TradingViewIndicatorPreset)}
              className="bg-transparent text-slate-100 focus:outline-none cursor-pointer max-w-[105px] sm:max-w-none"
            >
              {INDICATOR_PRESETS.map((opt) => (
                <option key={opt.id} value={opt.id} className="bg-slate-900 text-slate-100">
                  {isTa ? opt.taLabel : opt.label}
                </option>
              ))}
            </select>
          </label>

          {/* Toggle Left Drawing Toolbar */}
          <button
            type="button"
            onClick={() => setShowDrawingTools((prev) => !prev)}
            className={`px-2 sm:px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              showDrawingTools
                ? 'bg-slate-800 border-cyan-500/40 text-cyan-300'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
            }`}
            title={isTa ? 'Drawing Tools காட்டு / மறை' : 'Toggle TradingView drawing tools'}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isTa ? 'Tools' : 'Draw Tools'}</span>
            <span className="sm:hidden">Draw</span>
          </button>

          {/* Expand / Split View Toggle on Desktop (hidden while Full Screen) */}
          {!isFullscreen && onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              className="hidden lg:inline-flex px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 text-[11px] font-mono font-semibold transition-colors items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              title={isExpanded ? 'Show Signal Panel beside chart' : 'Full width TradingView'}
            >
              {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{isExpanded ? (isTa ? 'Split பார்வை' : 'Split View') : (isTa ? 'அகலப்பார்வை' : 'Full Width')}</span>
            </button>
          )}

          {/* Landscape Mode Toggle (auto-locks OS landscape or rotates view on portrait phones) */}
          <button
            type="button"
            onClick={() => void handleToggleLandscape()}
            className={`px-2 sm:px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              isLandscapeLocked || (isFullscreen && isViewportLandscape)
                ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-500/40 text-amber-200'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white'
            }`}
            title={
              isLandscapeLocked
                ? isTa
                  ? 'Portrait நிலைக்குத் திரும்பு'
                  : 'Switch back to Portrait view'
                : isTa
                ? 'Landscape முழுத் திரைக்கு மாறு'
                : 'Open Full Screen in Landscape orientation'
            }
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>
              {isLandscapeLocked
                ? isTa
                  ? 'Portrait'
                  : 'Portrait'
                : isTa
                ? 'Landscape'
                : 'Landscape'}
            </span>
          </button>

          {/* True Edge-to-Edge Full Screen Toggle (Mobile & Desktop) */}
          <button
            type="button"
            onClick={() => (isFullscreen ? exitFullscreen() : void enterFullscreen(false))}
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              isFullscreen
                ? 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-500/40 text-rose-200'
                : 'bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-500/40 text-cyan-200'
            }`}
            title={isFullscreen ? 'Exit Full Screen (Esc)' : 'Open TradingView in Full Screen'}
          >
            {isFullscreen ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>{isTa ? 'வெளியேறு' : 'Exit Full'}</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span>{isTa ? 'முழுத் திரை' : 'Full Screen'}</span>
              </>
            )}
          </button>

          {/* Direct link to TradingView */}
          <a
            href={externalChartUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2 sm:px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-[11px] font-mono font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            title={isTa ? 'TradingView-ல் முழுப் பக்கத்தில் திற' : 'Open full chart on TradingView'}
          >
            <ExternalLink className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden md:inline">TradingView</span>
          </a>
        </div>
      </div>

      {/* TradingView Embedded Widget Frame */}
      <div className={`relative w-full ${heightClass} rounded-lg overflow-hidden border border-slate-800 bg-slate-950`}>
        {/* Bot Create Options Menu Overlay (never clipped by compact landscape toolbar) */}
        {botMenuOpen && hasBotOptions && (
          <div
            ref={botMenuRef}
            role="menu"
            aria-label="Bot Create Options"
            className="absolute top-2 right-2 z-30 w-64 sm:w-72 max-h-[85%] overflow-y-auto bg-slate-900/95 backdrop-blur-md border border-slate-700 rounded-xl shadow-2xl divide-y divide-slate-800"
          >
            {onOpenCreateBot && (
              <div className="py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    prepareForModalAction();
                    onOpenCreateBot(symbol, {
                      strategy: marketType === 'FUTURES' ? 'FUTURES_GRID' : 'REAL_SMART_CONFLUENCE',
                      marketType,
                    });
                  }}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-slate-800/80 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Bot className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span>
                        {isTa
                          ? `${baseAsset} ${marketType === 'FUTURES' ? 'Futures' : 'Spot'} Bot உருவாக்கு`
                          : `Create ${baseAsset} ${marketType === 'FUTURES' ? 'Futures' : 'Spot'} Bot`}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {isTa ? 'முழு Bot Create அமைப்புகளுடன் திற' : 'Open Create Bot modal with current pair'}
                    </div>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    prepareForModalAction();
                    onOpenCreateBot(symbol, {
                      strategy: 'FUTURES_GRID',
                      marketType: 'FUTURES',
                      futuresSide: 'LONG',
                    });
                  }}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-slate-800/80 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isTa ? `${baseAsset} Futures Long (3×)` : `Futures Long Bot · ${baseAsset} 3×`}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {isTa ? '3× Isolated Long Futures Bot' : '3× Isolated margin uptrend setup'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    prepareForModalAction();
                    onOpenCreateBot(symbol, {
                      strategy: 'FUTURES_GRID',
                      marketType: 'FUTURES',
                      futuresSide: 'SHORT',
                    });
                  }}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-slate-800/80 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-rose-400 flex items-center gap-1.5">
                      <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isTa ? `${baseAsset} Futures Short (3×)` : `Futures Short Bot · ${baseAsset} 3×`}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {isTa ? '3× Isolated Short Futures Bot' : '3× Isolated margin downtrend setup'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    prepareForModalAction();
                    onOpenCreateBot(symbol, {
                      strategy: 'GRID',
                      marketType: 'SPOT',
                    });
                  }}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-slate-800/80 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                      <Grid className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{isTa ? `${baseAsset} Spot Grid Bot` : `Spot Grid Bot · ${baseAsset}`}</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {isTa ? 'தானியங்கி Grid வர்த்தகம்' : 'Automated Spot range grid levels'}
                    </div>
                  </div>
                </button>
              </div>
            )}

            {(onOpenAutoSpotLauncher || onOpenAutoFuturesLauncher) && (
              <div className="py-1">
                {onOpenAutoSpotLauncher && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      prepareForModalAction();
                      onOpenAutoSpotLauncher();
                    }}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-800/80 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 shrink-0" />
                        <span>{isTa ? 'Auto Spot Pilot (3,700+ Coins)' : 'Auto Spot Pilot Launcher'}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {isTa ? 'சிறந்த ஏற்ற நாணயங்களை தானாக தேர்ந்தெடு' : 'Auto-scan & launch uptrend spot bots'}
                      </div>
                    </div>
                  </button>
                )}

                {onOpenAutoFuturesLauncher && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      prepareForModalAction();
                      onOpenAutoFuturesLauncher();
                    }}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-800/80 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5 shrink-0" />
                        <span>{isTa ? 'Auto Futures Pilot (3×)' : 'Auto Futures Pilot Launcher'}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {isTa ? 'தானியங்கி 3× Futures Bot Launcher' : 'Auto-scan & launch 3× isolated futures'}
                      </div>
                    </div>
                  </button>
                )}
              </div>
            )}

            {onNavigateToBots && (
              <div className="py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    exitFullscreen();
                    onBeforeNavigate?.();
                    onNavigateToBots();
                  }}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-slate-800/80 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                    <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                    <span>{isTa ? 'Trading Bots பகுதிக்குச் செல்' : 'Go to Trading Bots Page'}</span>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                </button>
              </div>
            )}
          </div>
        )}

        {!iframeLoaded && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-950 text-center px-4">
            <div className="w-6 h-6 rounded-full border-2 border-emerald-500/30 border-t-emerald-400 animate-spin" />
            <div className="text-xs font-mono text-slate-300">
              {isTa
                ? `${tvSymbol} TradingView சார்ட் ஏற்றப்படுகிறது...`
                : `Loading live TradingView chart for ${tvSymbol}...`}
            </div>
            {onFallbackToSignalChart && !isFullscreen && (
              <button
                type="button"
                onClick={onFallbackToSignalChart}
                className="mt-1 text-[11px] font-mono text-cyan-400 hover:text-cyan-300 underline cursor-pointer"
              >
                {isTa ? 'AUVYQ Signal சார்ட்டுக்கு மாறு' : 'Switch to built-in Signal Chart'}
              </button>
            )}
          </div>
        )}

        <iframe
          key={widgetKey}
          title={`TradingView Advanced Chart ${tvSymbol}`}
          srcDoc={srcDoc}
          allowFullScreen
          onLoad={() => setIframeLoaded(true)}
          className="w-full h-full border-0 block"
          sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>
    </div>
  );

  if (isFullscreen && typeof document !== 'undefined') {
    return createPortal(chartNode, document.body);
  }

  return chartNode;
};
