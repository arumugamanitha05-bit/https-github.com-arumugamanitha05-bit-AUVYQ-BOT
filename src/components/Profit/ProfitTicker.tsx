import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { BotModel, Mode } from '../../types/trading';
import { Language } from '../../services/languageService';
import {
  calculateActiveBotsRealizedPnl,
  formatSignedUsd,
  ProfitTrend,
} from '../../services/profitTickerService';

interface ProfitTickerProps {
  bots: BotModel[];
  mode: Mode;
  language?: Language;
  netProfitUsd?: number;
  pnlScope?: 'ALL' | Mode;
  onClick?: () => void;
}

const MODE_ACCENTS: Record<Mode, { badge: string; label: string; short: string }> = {
  PAPER: {
    badge: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10',
    label: 'PAPER',
    short: 'P',
  },
  DEMO: {
    badge: 'text-purple-300 border-purple-500/30 bg-purple-500/10',
    label: 'DEMO',
    short: 'D',
  },
  LIVE: {
    badge: 'text-amber-300 border-amber-500/35 bg-amber-500/10',
    label: 'LIVE',
    short: 'L',
  },
};

export const ProfitTicker: React.FC<ProfitTickerProps> = ({
  bots,
  mode,
  language = 'en',
  netProfitUsd,
  pnlScope,
  onClick,
}) => {
  const snapshot = useMemo(
    () => calculateActiveBotsRealizedPnl(bots, mode),
    [bots, mode]
  );

  const effectivePnl = netProfitUsd !== undefined && Number.isFinite(netProfitUsd)
    ? netProfitUsd
    : snapshot.cumulativeRealizedPnl;

  const formattedPnl = formatSignedUsd(effectivePnl);
  const trend: ProfitTrend =
    effectivePnl > 0 ? 'POSITIVE' : effectivePnl < 0 ? 'NEGATIVE' : 'FLAT';

  const prevRef = useRef<{ mode: Mode; pnl: number } | null>(null);
  const [recentDelta, setRecentDelta] = useState<number | null>(null);

  useEffect(() => {
    const previous = prevRef.current;
    prevRef.current = { mode, pnl: effectivePnl };

    // Only pulse a delta when live PnL changes within the same selected mode.
    if (!previous || previous.mode !== mode) {
      setRecentDelta(null);
      return;
    }

    const diff = Math.round((effectivePnl - previous.pnl) * 100) / 100;
    if (Math.abs(diff) >= 0.01) {
      setRecentDelta(diff);
      const timer = window.setTimeout(() => {
        setRecentDelta(null);
      }, 1800);
      return () => window.clearTimeout(timer);
    }
  }, [mode, effectivePnl]);

  const modeStyle = MODE_ACCENTS[mode];

  const pnlColorClass =
    trend === 'POSITIVE'
      ? 'text-emerald-400'
      : trend === 'NEGATIVE'
      ? 'text-rose-400'
      : 'text-slate-300';

  const containerFlashClass =
    recentDelta !== null
      ? recentDelta > 0
        ? 'border-emerald-500/60 bg-emerald-950/35'
        : 'border-rose-500/60 bg-rose-950/35'
      : 'border-slate-800 hover:border-slate-700 bg-slate-950/90 hover:bg-slate-900';

  const hasCustomPnl = netProfitUsd !== undefined && Number.isFinite(netProfitUsd);
  const isAllScope = hasCustomPnl && (pnlScope === 'ALL' || !pnlScope);
  const resolvedScopeStyle = isAllScope
    ? {
        badge: 'text-cyan-300 border-cyan-500/30 bg-cyan-500/10',
        label: 'ALL',
        short: 'ALL',
      }
    : MODE_ACCENTS[pnlScope && pnlScope !== 'ALL' ? pnlScope : mode];
  const badgeStyle = resolvedScopeStyle.badge;
  const badgeLabel = resolvedScopeStyle.label;
  const shortBadgeLabel = resolvedScopeStyle.short;

  const titleLabel = hasCustomPnl
    ? language === 'ta'
      ? `${badgeLabel} Net Realized Profit: ${formattedPnl}`
      : language === 'si'
      ? `${badgeLabel} මුළු Net Realized Profit: ${formattedPnl}`
      : `${badgeLabel} Net Realized Profit: ${formattedPnl}`
    : language === 'ta'
    ? `${modeStyle.label} செயல்படும் பாட்கள் (${snapshot.activeBotCount}) · மொத்த Realized PnL: ${formattedPnl}`
    : language === 'si'
    ? `${modeStyle.label} සක්‍රීය බොට් (${snapshot.activeBotCount}) · මුළු Realized PnL: ${formattedPnl}`
    : `${modeStyle.label} Active Bots (${snapshot.activeBotCount}) · Cumulative Realized PnL: ${formattedPnl}`;

  const shortTitle = isAllScope
    ? language === 'ta'
      ? 'மொத்த லாபம்'
      : language === 'si'
      ? 'මුළු ලාභය'
      : 'NET PNL'
    : language === 'ta'
    ? 'லாபம்'
    : language === 'si'
    ? 'ලාභය'
    : 'PNL';

  return (
    <button
      type="button"
      onClick={onClick}
      title={titleLabel}
      aria-label={titleLabel}
      data-testid="profit-ticker"
      className={`group flex items-center gap-1 sm:gap-2.5 px-1.5 sm:px-3 py-1 sm:py-1.5 rounded-lg border transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500/30 ${containerFlashClass}`}
    >
      {/* Mode indicator (compact on mobile so users always see which mode's PnL is shown) */}
      <span
        data-testid="profit-ticker-scope-mobile"
        className={`inline-flex sm:hidden items-center px-1 py-0.5 rounded text-[9px] font-mono font-bold tracking-tight border ${badgeStyle}`}
      >
        {shortBadgeLabel}
      </span>
      <span
        data-testid="profit-ticker-scope"
        className={`hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-bold tracking-wider border ${badgeStyle}`}
      >
        {badgeLabel}
      </span>

      <span className="hidden lg:inline text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-400">
        {shortTitle}
      </span>

      {/* Directional trend icon + tabular cumulative realized PnL */}
      <span className={`inline-flex items-center gap-1 font-mono tabular-nums font-bold text-[11px] sm:text-sm ${pnlColorClass}`}>
        {trend === 'POSITIVE' ? (
          <TrendingUp className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
        ) : trend === 'NEGATIVE' ? (
          <TrendingDown className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
        ) : (
          <Minus className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 text-slate-500" />
        )}
        <span data-testid="profit-ticker-value">{formattedPnl}</span>
      </span>

      {/* Live fill delta flash (visible on md+ when a real-time fill updates PnL) */}
      {recentDelta !== null && (
        <span
          className={`hidden md:inline font-mono tabular-nums text-[10px] font-bold ${
            recentDelta > 0 ? 'text-emerald-300' : 'text-rose-300'
          }`}
        >
          ({formatSignedUsd(recentDelta)})
        </span>
      )}

      {/* Active running bots count */}
      <span
        data-testid="profit-ticker-active-count"
        className="hidden md:inline-flex items-center pl-2 border-l border-slate-800 text-[10px] font-mono tabular-nums text-slate-400 group-hover:text-slate-200 transition-colors"
      >
        {snapshot.activeBotCount} ACTIVE
      </span>
    </button>
  );
};
