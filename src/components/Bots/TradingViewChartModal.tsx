import React, { useEffect, useState } from 'react';
import { CandlestickChart, X } from 'lucide-react';
import { BotModel, CryptoTicker, TimeframeOption } from '../../types/trading';
import { Language } from '../../services/languageService';
import { getActiveTimeZone, subscribeActiveTimeZoneChange } from '../../services/dateTimeService';
import { TradingViewBotPreset, TradingViewChart } from '../Home/TradingViewChart';

const MODAL_TIMEFRAMES: TimeframeOption[] = ['1m', '3m', '5m', '15m', '30m', '1h', '4h', '1d'];

interface TradingViewChartModalProps {
  bot: BotModel | null;
  tickers: CryptoTicker[];
  language?: Language;
  onClose: () => void;
  onOpenQuickTrade?: (symbol?: string) => void;
  onOpenCreateBot?: (symbol?: string, preset?: TradingViewBotPreset) => void;
  onOpenAutoSpotLauncher?: () => void;
  onOpenAutoFuturesLauncher?: () => void;
}

function formatPrice(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0.00';
  if (price < 0.001) return `$${price.toFixed(7)}`;
  if (price < 0.1) return `$${price.toFixed(5)}`;
  if (price < 10) return `$${price.toFixed(4)}`;
  return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const TradingViewChartModal: React.FC<TradingViewChartModalProps> = ({
  bot,
  tickers,
  language = 'en',
  onClose,
  onOpenQuickTrade,
  onOpenCreateBot,
  onOpenAutoSpotLauncher,
  onOpenAutoFuturesLauncher,
}) => {
  const isFuturesDefault = Boolean(
    bot &&
      (bot.strategy === 'FUTURES_GRID' ||
        bot.futuresPosition ||
        (bot.config?.leverage && bot.config.leverage > 1))
  );
  const [timeframe, setTimeframe] = useState<TimeframeOption>(() =>
    isFuturesDefault ? '15m' : '5m'
  );
  const [activeTimeZone, setActiveTimeZone] = useState<string>(() => getActiveTimeZone());

  useEffect(() => {
    if (bot) {
      const futuresBot =
        bot.strategy === 'FUTURES_GRID' ||
        Boolean(bot.futuresPosition) ||
        Boolean(bot.config?.leverage && bot.config.leverage > 1);
      setTimeframe(futuresBot ? '15m' : '5m');
    }
  }, [bot?.id]);

  useEffect(() => {
    const initialTz = getActiveTimeZone();
    setActiveTimeZone((prev) => (prev === initialTz ? prev : initialTz));
    return subscribeActiveTimeZoneChange((nextTz) => {
      setActiveTimeZone((prev) => (prev === nextTz ? prev : nextTz));
    });
  }, []);

  if (!bot) return null;

  const isTa = language === 'ta';
  const marketType: 'SPOT' | 'FUTURES' =
    bot.strategy === 'FUTURES_GRID' ||
    Boolean(bot.futuresPosition) ||
    Boolean(bot.config?.leverage && bot.config.leverage > 1)
      ? 'FUTURES'
      : 'SPOT';
  const liveTicker = tickers.find((t) => t.symbol === bot.pair);
  const entryPrice =
    marketType === 'FUTURES'
      ? bot.futuresPosition?.entryPrice ?? bot.lastEntryPrice
      : bot.openPosition?.entryPrice ?? bot.lastEntryPrice ?? bot.averageCostBasis;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/95 backdrop-blur-sm p-0 sm:p-2"
      role="dialog"
      aria-modal="true"
      aria-label={`TradingView chart for ${bot.name}`}
      onClick={onClose}
    >
      <div
        className="w-screen h-[100dvh] sm:w-[98vw] sm:h-[96dvh] bg-slate-900 border-0 sm:border sm:border-slate-800 rounded-none sm:rounded-xl p-2 sm:p-4 flex flex-col gap-2.5 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-start justify-between gap-3 pb-2.5 border-b border-slate-800 shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400 tabular-nums">
              <CandlestickChart className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{bot.pair}</span>
              <span aria-hidden="true">·</span>
              <span>{marketType}</span>
              <span aria-hidden="true">·</span>
              <span>{bot.strategy}</span>
              {liveTicker && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-white font-semibold">Mark {formatPrice(liveTicker.price)}</span>
                </>
              )}
              {entryPrice && entryPrice > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-cyan-300">Entry {formatPrice(entryPrice)}</span>
                </>
              )}
            </div>
            <h3 className="text-base sm:text-lg font-bold text-white truncate">
              {bot.name} — {isTa ? 'TradingView நேரடி சார்ட்' : 'TradingView Live Chart'}
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center p-0.5 bg-slate-950 border border-slate-800 rounded-lg overflow-x-auto max-w-[70vw]">
              {MODAL_TIMEFRAMES.map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`px-2 py-1 rounded text-[11px] font-mono font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    timeframe === tf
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
              onClick={onClose}
              aria-label="Close TradingView chart modal"
              className="p-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col">
          <TradingViewChart
            symbol={bot.pair}
            marketType={marketType}
            timeframe={timeframe}
            timezone={activeTimeZone}
            language={language}
            defaultHeightClass="flex-1 min-h-0"
            onOpenQuickTrade={onOpenQuickTrade}
            onOpenCreateBot={onOpenCreateBot}
            onOpenAutoSpotLauncher={onOpenAutoSpotLauncher}
            onOpenAutoFuturesLauncher={onOpenAutoFuturesLauncher}
          />
        </div>
      </div>
    </div>
  );
};
