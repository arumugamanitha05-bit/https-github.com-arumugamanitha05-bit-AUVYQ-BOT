import React, { useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
  ScatterChart,
  Scatter,
  ZAxis,
} from 'recharts';
import { Flame, TrendingUp, TrendingDown, ArrowUpRight, Zap } from 'lucide-react';
import { CryptoTicker } from '../../types/trading';
import { Language } from '../../services/languageService';

interface MarketHeatmapSectionProps {
  tickers: CryptoTicker[];
  language: Language;
  onSelectSymbol?: (symbol: string) => void;
  onOpenQuickTrade: (symbol: string) => void;
  onOpenCreateBot: (symbol: string) => void;
}

type HeatmapViewMode = 'grid' | 'scatter' | 'bars';

export const MarketHeatmapSection: React.FC<MarketHeatmapSectionProps> = ({
  tickers,
  language,
  onSelectSymbol,
  onOpenQuickTrade,
  onOpenCreateBot,
}) => {
  const [viewMode, setViewMode] = useState<HeatmapViewMode>('grid');

  const sortedTickers = [...tickers].sort((a, b) => b.volume24h - a.volume24h);
  const topGainers = [...tickers].sort((a, b) => b.change24h - a.change24h).slice(0, 6);
  const topLosers = [...tickers].sort((a, b) => a.change24h - b.change24h).slice(0, 6);

  const getIntensityColor = (change: number) => {
    if (change >= 5) return 'bg-emerald-600 text-white border-emerald-500';
    if (change >= 2) return 'bg-emerald-700/80 text-emerald-100 border-emerald-600/60';
    if (change > 0) return 'bg-emerald-950/70 text-emerald-300 border-emerald-800/50';
    if (change === 0) return 'bg-slate-900 text-slate-300 border-slate-800';
    if (change > -2) return 'bg-rose-950/70 text-rose-300 border-rose-800/50';
    if (change > -5) return 'bg-rose-700/80 text-rose-100 border-rose-600/60';
    return 'bg-rose-600 text-white border-rose-500';
  };

  const getBarColor = (change: number) => {
    return change >= 0 ? '#10b981' : '#f43f5e';
  };

  // Prepare scatter data: x = 24h change %, y = price, z = volume (scaled)
  const scatterData = sortedTickers.map((t) => ({
    symbol: t.symbol,
    change24h: t.change24h,
    price: t.price,
    volumeMillions: Number((t.volume24h / 1e6).toFixed(1)),
    name: t.name,
  }));

  return (
    <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
      {/* Header with View Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Flame className="w-5 h-5 text-amber-400" />
          <div>
            <h3 className="text-base font-bold text-white">
              {language === 'ta' ? 'மார்க்கெட் ஹீட்மேப் & தீவிரம்' : 'Market Heatmap & Volume Intensity'}
            </h3>
            <p className="text-xs text-slate-400">
              {language === 'ta'
                ? 'டிரெண்டிங் காயின்களின் விலை மாற்றம் மற்றும் 24h வால்யூம் வரைபடம்'
                : 'Visualizing gainers, losers, and capital volume intensity across active crypto pairs'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
          {(
            [
              { id: 'grid', label: language === 'ta' ? 'ஹீட்மேப் கட்டம்' : 'Intensity Grid' },
              { id: 'scatter', label: language === 'ta' ? 'வால்யூம் Scatter' : 'Volume Scatter' },
              { id: 'bars', label: language === 'ta' ? 'Gainers / Losers' : 'Gainers / Losers' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setViewMode(mode.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === mode.id
                  ? 'bg-slate-800 text-white border border-slate-700'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* VIEW 1: INTENSITY GRID HEATMAP */}
      {viewMode === 'grid' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {sortedTickers.map((t) => {
            const isProfit = t.change24h >= 0;
            return (
              <div
                key={t.symbol}
                onClick={() => {
                  if (onSelectSymbol) onSelectSymbol(t.symbol);
                }}
                className={`rounded-xl p-3.5 border transition-all duration-150 flex flex-col justify-between gap-3 cursor-pointer hover:scale-[1.02] shadow-sm ${getIntensityColor(
                  t.change24h
                )}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold font-mono tracking-tight">{t.symbol}</span>
                  <span className="text-[10px] font-mono opacity-80 tabular-nums">
                    {isProfit ? '+' : ''}{t.change24h.toFixed(2)}%
                  </span>
                </div>

                <div>
                  <div className="text-sm font-extrabold font-mono tabular-nums">
                    ${t.price >= 1 ? t.price.toLocaleString() : t.price.toFixed(4)}
                  </div>
                  <div className="text-[10px] font-mono opacity-70 truncate mt-0.5">
                    Vol: ${(t.volume24h / 1e6).toFixed(1)}M
                  </div>
                </div>

                <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenQuickTrade(t.symbol);
                    }}
                    className="px-2 py-1 rounded bg-black/30 hover:bg-black/50 text-[10px] font-mono font-bold text-white transition-colors cursor-pointer"
                  >
                    Trade
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenCreateBot(t.symbol);
                    }}
                    className="px-2 py-1 rounded bg-white/20 hover:bg-white/30 text-[10px] font-mono font-bold text-white transition-colors cursor-pointer"
                  >
                    Bot
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* VIEW 2: RECHARTS SCATTER VOLUME & INTENSITY */}
      {viewMode === 'scatter' && (
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 h-72">
          <div className="text-xs font-mono text-slate-400 mb-2">
            {language === 'ta'
              ? 'X-அச்சு: 24h விலை மாற்றம் (%) · Y-அச்சு: விலை ($) · புள்ளி அளவு: 24h வால்யூம்'
              : 'Scatter Analysis: X-Axis = 24h Price Change (%) | Y-Axis = Asset Price ($)'}
          </div>
          <ResponsiveContainer width="100%" height="84%">
            <ScatterChart margin={{ top: 10, right: 20, bottom: 10, left: 10 }}>
              <XAxis
                type="number"
                dataKey="change24h"
                name="Change 24h"
                unit="%"
                stroke="#64748b"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
              />
              <YAxis
                type="number"
                dataKey="price"
                name="Price"
                unit="$"
                stroke="#64748b"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
              />
              <ZAxis type="number" dataKey="volumeMillions" range={[60, 320]} name="Volume ($M)" />
              <Tooltip
                cursor={{ strokeDasharray: '3 3' }}
                content={({ payload }) => {
                  if (!payload || payload.length === 0) return null;
                  const data = payload[0].payload;
                  return (
                    <div className="bg-slate-900 border border-slate-700 p-2.5 rounded-lg text-xs font-mono shadow-xl space-y-1">
                      <div className="font-bold text-white">{data.symbol} ({data.name})</div>
                      <div className="text-cyan-300">Price: ${data.price.toLocaleString()}</div>
                      <div className={data.change24h >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        24h Change: {data.change24h >= 0 ? '+' : ''}{data.change24h}%
                      </div>
                      <div className="text-slate-300">24h Vol: ${data.volumeMillions}M</div>
                    </div>
                  );
                }}
              />
              <Scatter data={scatterData} fill="#38bdf8" />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* VIEW 3: RECHARTS GAINERS & LOSERS BAR CHART */}
      {viewMode === 'bars' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Top Gainers Bar */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-mono text-emerald-400 font-bold">
              <span className="flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4" />
                <span>{language === 'ta' ? 'சிறந்த Gainers' : 'Top Gainers (24h)'}</span>
              </span>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topGainers} layout="vertical" margin={{ top: 5, right: 20, bottom: 5, left: 10 }}>
                  <XAxis type="number" stroke="#64748b" tick={{ fill: '#94a3b8', fontSize: 11 }} unit="%" />
                  <YAxis type="category" dataKey="symbol" stroke="#64748b" tick={{ fill: '#e2e8f0', fontSize: 11, fontFamily: 'monospace' }} width={70} />
                  <Tooltip
                    content={({ payload }) => {
                      if (!payload || payload.length === 0) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="bg-slate-900 border border-slate-700 p-2.5 rounded-lg text-xs font-mono shadow-xl">
                          <div className="font-bold text-white">{d.symbol}</div>
                          <div className="text-emerald-400">+{d.change24h}%</div>
                          <div className="text-slate-300">Vol: ${(d.volume24h / 1e6).toFixed(1)}M</div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="change24h" radius={[0, 4, 4, 0]}>
                    {topGainers.map((entry, index) => (
                      <Cell key={`gainer-${index}`} fill="#10b981" />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Top Losers Bar */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-mono text-rose-400 font-bold">
              <span className="flex items-center gap-1.5">
                <TrendingDown className="w-4 h-4" />
                <span>{language === 'ta' ? 'அதிக Loss காயின்கள்' : 'Top Losers (24h)'}</span>
              </span>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topLosers} layout="vertical" margin={{ top: 5, right: 20, bottom: 5, left: 10 }}>
                  <XAxis type="number" stroke="#64748b" tick={{ fill: '#94a3b8', fontSize: 11 }} unit="%" />
                  <YAxis type="category" dataKey="symbol" stroke="#64748b" tick={{ fill: '#e2e8f0', fontSize: 11, fontFamily: 'monospace' }} width={70} />
                  <Tooltip
                    content={({ payload }) => {
                      if (!payload || payload.length === 0) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="bg-slate-900 border border-slate-700 p-2.5 rounded-lg text-xs font-mono shadow-xl">
                          <div className="font-bold text-white">{d.symbol}</div>
                          <div className="text-rose-400">{d.change24h}%</div>
                          <div className="text-slate-300">Vol: ${(d.volume24h / 1e6).toFixed(1)}M</div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="change24h" radius={[0, 4, 4, 0]}>
                    {topLosers.map((entry, index) => (
                      <Cell key={`loser-${index}`} fill="#f43f5e" />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
