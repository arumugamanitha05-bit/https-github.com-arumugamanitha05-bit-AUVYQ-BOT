import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { AlertTriangle, CheckCircle2, Layers, RefreshCw, ShieldAlert } from 'lucide-react';
import { BotModel, CryptoTicker, OrderBookSnapshot } from '../../types/trading';
import { Language } from '../../services/languageService';
import { fetchLiveOrderBook } from '../../services/realMarketFeedService';
import {
  BotLiquidityImpact,
  DepthCurvePoint,
  TOP_OF_BOOK_THRESHOLD_PCT,
  buildD3DepthChartModel,
  evaluateBotLiquidityImpact,
} from '../../services/liquidityDepthService';

interface LiquidityDepthMonitorProps {
  bots: BotModel[];
  tickers: CryptoTicker[];
  initialOrderBooks?: Map<string, OrderBookSnapshot>;
  language?: Language;
  focusedBotId?: string | null;
  onSelectBotForDrawer?: (bot: BotModel) => void;
}

function formatUsdCompact(value: number): string {
  if (!Number.isFinite(value)) return '$0';
  if (Math.abs(value) >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (Math.abs(value) >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

function formatPricePrecise(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0.00';
  if (price >= 1000) return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (price >= 1) return `$${price.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 4 })}`;
  return `$${price.toLocaleString('en-US', { minimumFractionDigits: 5, maximumFractionDigits: 6 })}`;
}

export const LiquidityDepthMonitor: React.FC<LiquidityDepthMonitorProps> = ({
  bots,
  tickers,
  initialOrderBooks,
  language = 'en',
  focusedBotId = null,
  onSelectBotForDrawer,
}) => {
  const [booksByKey, setBooksByKey] = useState<Record<string, OrderBookSnapshot>>(() => {
    const seed: Record<string, OrderBookSnapshot> = {};
    if (initialOrderBooks) {
      initialOrderBooks.forEach((snap, pair) => {
        seed[`SPOT:${pair}`] = snap;
      });
    }
    return seed;
  });
  const [selectedBotId, setSelectedBotId] = useState<string>('');
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [hoverPoint, setHoverPoint] = useState<{
    point: DepthCurvePoint;
    xPx: number;
    yPx: number;
  } | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);

  const safeBots = useMemo(() => (Array.isArray(bots) ? bots.filter(Boolean) : []), [bots]);

  const targetPairs = useMemo(() => {
    const seen = new Map<string, { pair: string; marketType: 'SPOT' | 'FUTURES' }>();
    for (const b of safeBots) {
      if (!b.pair) continue;
      const marketType: 'SPOT' | 'FUTURES' = b.strategy === 'FUTURES_GRID' ? 'FUTURES' : 'SPOT';
      const key = `${marketType}:${b.pair}`;
      if (!seen.has(key)) {
        seen.set(key, { pair: b.pair, marketType });
      }
    }
    if (seen.size === 0) {
      const fallbackPair = tickers[0]?.symbol || 'BTC/USDT';
      seen.set(`SPOT:${fallbackPair}`, { pair: fallbackPair, marketType: 'SPOT' });
    }
    return Array.from(seen.entries()).map(([key, val]) => ({ key, ...val }));
  }, [safeBots, tickers]);

  const refreshOrderBooks = async () => {
    if (targetPairs.length === 0) return;
    setIsRefreshing(true);
    try {
      const batch = targetPairs.slice(0, 10);
      const results = await Promise.allSettled(
        batch.map(async (item) => {
          const snap = await fetchLiveOrderBook(item.pair, 20, item.marketType);
          return { key: item.key, snap };
        })
      );

      setBooksByKey((prev) => {
        const next = { ...prev };
        for (const r of results) {
          if (r.status === 'fulfilled' && r.value.snap) {
            next[r.value.key] = r.value.snap;
          }
        }
        return next;
      });
      setLastUpdatedAt(Date.now());
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    void refreshOrderBooks();
    const timer = setInterval(() => {
      void refreshOrderBooks();
    }, 10_000);
    return () => clearInterval(timer);
  }, [targetPairs.map((p) => p.key).join('|')]);

  const botImpacts = useMemo<BotLiquidityImpact[]>(() => {
    return safeBots.map((bot) => {
      const marketType: 'SPOT' | 'FUTURES' = bot.strategy === 'FUTURES_GRID' ? 'FUTURES' : 'SPOT';
      const bookKey = `${marketType}:${bot.pair}`;
      const orderBook = booksByKey[bookKey] ?? (marketType === 'SPOT' ? initialOrderBooks?.get(bot.pair) : undefined) ?? null;
      const livePrice = tickers.find((tk) => tk.symbol === bot.pair)?.price;
      return evaluateBotLiquidityImpact({
        bot,
        orderBook,
        livePrice,
        thresholdPct: TOP_OF_BOOK_THRESHOLD_PCT,
      });
    });
  }, [safeBots, booksByKey, initialOrderBooks, tickers]);

  const flaggedImpacts = useMemo(
    () =>
      botImpacts
        .filter((imp) => imp.exceedsThreshold)
        .sort((a, b) => b.topOfBookRatioPct - a.topOfBookRatioPct),
    [botImpacts]
  );

  // Focus bot automatically if requested externally, or default to worst flagged bot -> first bot
  useEffect(() => {
    if (focusedBotId && safeBots.some((b) => b.id === focusedBotId)) {
      setSelectedBotId(focusedBotId);
      return;
    }
    if (selectedBotId && safeBots.some((b) => b.id === selectedBotId)) {
      return;
    }
    if (flaggedImpacts.length > 0) {
      setSelectedBotId(flaggedImpacts[0].botId);
    } else if (safeBots.length > 0) {
      setSelectedBotId(safeBots[0].id);
    } else {
      setSelectedBotId('');
    }
  }, [focusedBotId, safeBots, flaggedImpacts, selectedBotId]);

  const activeImpact = useMemo(
    () => botImpacts.find((imp) => imp.botId === selectedBotId) || botImpacts[0] || null,
    [botImpacts, selectedBotId]
  );

  const activeOrderBook = useMemo<OrderBookSnapshot | null>(() => {
    if (activeImpact) {
      const k = `${activeImpact.marketType}:${activeImpact.pair}`;
      return booksByKey[k] ?? (activeImpact.marketType === 'SPOT' ? initialOrderBooks?.get(activeImpact.pair) : undefined) ?? null;
    }
    const firstKey = targetPairs[0]?.key;
    return firstKey ? booksByKey[firstKey] ?? null : null;
  }, [activeImpact, booksByKey, initialOrderBooks, targetPairs]);

  const depthModel = useMemo(
    () => (activeOrderBook ? buildD3DepthChartModel(activeOrderBook) : null),
    [activeOrderBook]
  );

  // Render D3 Order Book Depth Chart
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || !depthModel || depthModel.bids.length === 0 || depthModel.asks.length === 0) {
      return;
    }

    const width = 880;
    const height = 290;
    const margin = { top: 24, right: 24, bottom: 38, left: 68 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('role', 'img')
      .attr('aria-label', `Order book liquidity depth chart for ${depthModel.symbol}`);

    const minPrice = depthModel.bids[0].price;
    const maxPrice = depthModel.asks[depthModel.asks.length - 1].price;
    const botNotional = activeImpact?.positionNotionalUsdt ?? 0;
    const safeLimit = activeImpact?.topOfBookSafeLimitUsdt ?? 0;
    const yMax = Math.max(depthModel.maxCumulativeUsdt, botNotional * 1.12, safeLimit * 1.2, 100);

    const xScale = d3.scaleLinear().domain([minPrice, maxPrice]).range([0, innerWidth]);
    const yScale = d3.scaleLinear().domain([0, yMax]).nice().range([innerHeight, 0]);

    const root = svg
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    // Subtle horizontal gridlines
    const yTicks = yScale.ticks(5);
    root
      .append('g')
      .selectAll('line')
      .data(yTicks)
      .join('line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', (d) => yScale(d))
      .attr('y2', (d) => yScale(d))
      .attr('stroke', '#1e293b')
      .attr('stroke-dasharray', '2,3');

    // Bid cumulative area & line (stepBefore so L1 wall drops crisply at bestBid)
    const bidArea = d3
      .area<DepthCurvePoint>()
      .x((d) => xScale(d.price))
      .y0(innerHeight)
      .y1((d) => yScale(d.cumulativeUsdt))
      .curve(d3.curveStepBefore);

    const bidLine = d3
      .line<DepthCurvePoint>()
      .x((d) => xScale(d.price))
      .y((d) => yScale(d.cumulativeUsdt))
      .curve(d3.curveStepBefore);

    root
      .append('path')
      .datum(depthModel.bids)
      .attr('d', bidArea)
      .attr('fill', '#10b981')
      .attr('fill-opacity', 0.22);

    root
      .append('path')
      .datum(depthModel.bids)
      .attr('d', bidLine)
      .attr('fill', 'none')
      .attr('stroke', '#34d399')
      .attr('stroke-width', 2);

    // Ask cumulative area & line
    const askArea = d3
      .area<DepthCurvePoint>()
      .x((d) => xScale(d.price))
      .y0(innerHeight)
      .y1((d) => yScale(d.cumulativeUsdt))
      .curve(d3.curveStepAfter);

    const askLine = d3
      .line<DepthCurvePoint>()
      .x((d) => xScale(d.price))
      .y((d) => yScale(d.cumulativeUsdt))
      .curve(d3.curveStepAfter);

    root
      .append('path')
      .datum(depthModel.asks)
      .attr('d', askArea)
      .attr('fill', '#f43f5e')
      .attr('fill-opacity', 0.22);

    root
      .append('path')
      .datum(depthModel.asks)
      .attr('d', askLine)
      .attr('fill', 'none')
      .attr('stroke', '#fb7185')
      .attr('stroke-width', 2);

    // Highlight consumed liquidity zone when bot position > 0
    if (activeImpact && botNotional > 0) {
      const targetSidePoints =
        activeImpact.relevantBookSide === 'BIDS'
          ? [...depthModel.bids].sort((a, b) => b.price - a.price)
          : depthModel.asks;
      const sweptPoints = targetSidePoints.filter(
        (pt, idx) => idx === 0 || targetSidePoints[idx - 1].cumulativeUsdt < botNotional
      );
      if (sweptPoints.length > 0) {
        const minSweptX = d3.min(sweptPoints, (d) => xScale(d.price)) ?? 0;
        const maxSweptX = d3.max(sweptPoints, (d) => xScale(d.price)) ?? 0;
        const bandX = Math.min(minSweptX, maxSweptX);
        const bandW = Math.max(4, Math.abs(maxSweptX - minSweptX));
        root
          .append('rect')
          .attr('x', bandX)
          .attr('y', 0)
          .attr('width', bandW)
          .attr('height', innerHeight)
          .attr('fill', activeImpact.exceedsThreshold ? '#f59e0b' : '#38bdf8')
          .attr('fill-opacity', activeImpact.exceedsThreshold ? 0.12 : 0.08);
      }
    }

    // Mid-Price reference line
    const midX = xScale(depthModel.midPrice);
    root
      .append('line')
      .attr('x1', midX)
      .attr('x2', midX)
      .attr('y1', 0)
      .attr('y2', innerHeight)
      .attr('stroke', '#64748b')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '4,4');

    root
      .append('text')
      .attr('x', midX)
      .attr('y', -8)
      .attr('text-anchor', 'middle')
      .attr('fill', '#cbd5e1')
      .attr('font-size', '10px')
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .text(`Mid ${formatPricePrecise(depthModel.midPrice)} · Spread ${depthModel.spreadPct.toFixed(3)}%`);

    // 10% Top-of-Book Safe Limit Line
    if (safeLimit > 0) {
      const limitY = yScale(safeLimit);
      root
        .append('line')
        .attr('x1', 0)
        .attr('x2', innerWidth)
        .attr('y1', limitY)
        .attr('y2', limitY)
        .attr('stroke', '#d97706')
        .attr('stroke-width', 1.5)
        .attr('stroke-dasharray', '5,4');

      root
        .append('text')
        .attr('x', 6)
        .attr('y', Math.max(12, limitY - 5))
        .attr('fill', '#fbbf24')
        .attr('font-size', '10px')
        .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
        .text(`10% Top-of-Book Limit (${formatUsdCompact(safeLimit)})`);
    }

    // Bot Position Size Reference Line
    if (activeImpact && botNotional > 0) {
      const posY = yScale(botNotional);
      const posColor = activeImpact.exceedsThreshold ? '#f43f5e' : '#38bdf8';
      root
        .append('line')
        .attr('x1', 0)
        .attr('x2', innerWidth)
        .attr('y1', posY)
        .attr('y2', posY)
        .attr('stroke', posColor)
        .attr('stroke-width', 2);

      root
        .append('text')
        .attr('x', innerWidth - 6)
        .attr('y', Math.max(12, posY - 5))
        .attr('text-anchor', 'end')
        .attr('fill', posColor)
        .attr('font-size', '10px')
        .attr('font-weight', '700')
        .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
        .text(
          `Bot Position: ${formatUsdCompact(botNotional)} (${activeImpact.topOfBookRatioPct.toFixed(1)}% L1)`
        );
    }

    // Axes
    const xAxis = d3
      .axisBottom(xScale)
      .ticks(6)
      .tickFormat((d) => formatPricePrecise(Number(d)));
    const yAxis = d3
      .axisLeft(yScale)
      .ticks(5)
      .tickFormat((d) => formatUsdCompact(Number(d)));

    root
      .append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(xAxis)
      .call((g) => g.select('.domain').attr('stroke', '#334155'))
      .call((g) => g.selectAll('.tick line').attr('stroke', '#334155'))
      .call((g) =>
        g
          .selectAll('.tick text')
          .attr('fill', '#94a3b8')
          .attr('font-size', '10px')
          .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      );

    root
      .append('g')
      .call(yAxis)
      .call((g) => g.select('.domain').attr('stroke', '#334155'))
      .call((g) => g.selectAll('.tick line').attr('stroke', '#334155'))
      .call((g) =>
        g
          .selectAll('.tick text')
          .attr('fill', '#94a3b8')
          .attr('font-size', '10px')
          .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      );

    // Interactive hover overlay
    const allPoints = [...depthModel.bids, ...depthModel.asks].sort((a, b) => a.price - b.price);
    const bisectPrice = d3.bisector<DepthCurvePoint, number>((d) => d.price).center;

    const hoverLine = root
      .append('line')
      .attr('y1', 0)
      .attr('y2', innerHeight)
      .attr('stroke', '#94a3b8')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '2,2')
      .style('opacity', 0);

    const hoverDot = root
      .append('circle')
      .attr('r', 4)
      .attr('stroke', '#020617')
      .attr('stroke-width', 1.5)
      .style('opacity', 0);

    root
      .append('rect')
      .attr('width', innerWidth)
      .attr('height', innerHeight)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('mousemove', function (event) {
        const [mx] = d3.pointer(event);
        const hoveredPrice = xScale.invert(mx);
        const idx = bisectPrice(allPoints, hoveredPrice);
        const pt = allPoints[Math.max(0, Math.min(allPoints.length - 1, idx))];
        if (!pt) return;

        const cx = xScale(pt.price);
        const cy = yScale(pt.cumulativeUsdt);
        hoverLine.attr('x1', cx).attr('x2', cx).style('opacity', 1);
        hoverDot
          .attr('cx', cx)
          .attr('cy', cy)
          .attr('fill', pt.side === 'BID' ? '#34d399' : '#fb7185')
          .style('opacity', 1);

        setHoverPoint({ point: pt, xPx: cx + margin.left, yPx: cy + margin.top });
      })
      .on('mouseleave', () => {
        hoverLine.style('opacity', 0);
        hoverDot.style('opacity', 0);
        setHoverPoint(null);
      });
  }, [depthModel, activeImpact]);

  const titleText =
    language === 'ta'
      ? 'D3 ஆர்டர் புக் Liquidity Depth & Top-of-Book எச்சரிக்கை'
      : 'Order Book Liquidity Depth Monitor';

  return (
    <section
      aria-label={titleText}
      className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
            <span>Binance L2 Depth</span>
            <span aria-hidden="true">·</span>
            <span>Top-of-Book Alert Threshold: {TOP_OF_BOOK_THRESHOLD_PCT}%</span>
            {lastUpdatedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  Synced {new Date(lastUpdatedAt).toLocaleTimeString()}
                </span>
              </>
            )}
          </div>
          <h2 className="text-base font-bold text-white mt-0.5">{titleText}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {botImpacts.length > 0 && (
            <select
              value={activeImpact?.botId || ''}
              onChange={(e) => setSelectedBotId(e.target.value)}
              aria-label="Select bot to inspect liquidity depth"
              className="bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-1.5 text-xs font-mono text-white focus:outline-none"
            >
              {botImpacts.map((imp) => (
                <option key={imp.botId} value={imp.botId}>
                  {imp.exceedsThreshold ? '[ALERT >10%] ' : ''}
                  {imp.botName} ({imp.pair} · {imp.marketType})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => void refreshOrderBooks()}
            disabled={isRefreshing}
            className="px-3 py-1.5 bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-mono font-medium rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh Book</span>
          </button>
        </div>
      </div>

      {/* UI Alert Banner when any bot exceeds 10% of top-of-book depth */}
      {flaggedImpacts.length > 0 ? (
        <div
          role="alert"
          className="bg-rose-950/35 border border-rose-500/40 rounded-lg p-3.5 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-rose-300">
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                Liquidity Depth Warning: {flaggedImpacts.length} bot
                {flaggedImpacts.length > 1 ? 's exceed' : ' exceeds'} 10% of Top-of-Book (L1) depth
              </span>
            </div>
            <span className="text-[11px] font-mono text-rose-300/90 tabular-nums">
              Risk of slippage &amp; partial fills on market exit
            </span>
          </div>

          <div className="divide-y divide-rose-500/20">
            {flaggedImpacts.map((imp) => (
              <div
                key={imp.botId}
                className="py-2 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3 text-xs font-mono"
              >
                <div className="flex flex-wrap items-center gap-2 text-slate-200">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="font-bold text-white">{imp.botName}</span>
                  <span className="text-slate-400">
                    {imp.pair} · {imp.marketType} {imp.side}
                  </span>
                  <span className="text-rose-300 font-bold tabular-nums">
                    {formatUsdCompact(imp.positionNotionalUsdt)} vs {formatUsdCompact(imp.relevantTopDepthUsdt)} L1 ({imp.topOfBookRatioPct.toFixed(1)}%)
                  </span>
                  <span className="text-amber-300 tabular-nums">
                    Sweeps {imp.levelsSwept} lvl{imp.levelsSwept > 1 ? 's' : ''} · Est. Slippage {imp.estimatedSlippagePct.toFixed(3)}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedBotId(imp.botId)}
                    className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                      activeImpact?.botId === imp.botId
                        ? 'bg-rose-500 text-slate-950 border-rose-400'
                        : 'bg-slate-950 text-rose-200 border-rose-500/40 hover:bg-rose-900/40'
                    }`}
                  >
                    Inspect Chart
                  </button>
                  {onSelectBotForDrawer && (
                    <button
                      type="button"
                      onClick={() => {
                        const botObj = safeBots.find((b) => b.id === imp.botId);
                        if (botObj) onSelectBotForDrawer(botObj);
                      }}
                      className="px-2.5 py-1 rounded text-[11px] font-mono bg-slate-950 text-slate-300 border border-slate-700 hover:text-white cursor-pointer"
                    >
                      Adjust Size
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : activeImpact && activeImpact.severity !== 'UNAVAILABLE' ? (
        <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-300 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              All evaluated bot positions are within the 10% Top-of-Book liquidity threshold.
            </span>
          </div>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            Selected: {activeImpact.topOfBookRatioPct.toFixed(2)}% of L1 {activeImpact.relevantBookSide}
          </span>
        </div>
      ) : null}

      {/* D3 Chart Viewport */}
      {depthModel ? (
        <div className="relative bg-slate-950 border border-slate-800 rounded-lg p-3">
          <svg ref={svgRef} className="w-full h-auto block select-none" />

          {hoverPoint && (
            <div className="mt-2 pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono tabular-nums text-slate-300">
              <span>
                <strong className={hoverPoint.point.side === 'BID' ? 'text-emerald-400' : 'text-rose-400'}>
                  {hoverPoint.point.side}
                </strong>{' '}
                @ {formatPricePrecise(hoverPoint.point.price)} ({hoverPoint.point.distanceFromMidPct >= 0 ? '+' : ''}
                {hoverPoint.point.distanceFromMidPct.toFixed(3)}% from mid)
              </span>
              <span>
                Level Size: <strong className="text-white">{formatUsdCompact(hoverPoint.point.levelUsdt)}</strong>
                <span className="mx-2 text-slate-600">·</span>
                Cumulative Depth: <strong className="text-cyan-300">{formatUsdCompact(hoverPoint.point.cumulativeUsdt)}</strong>
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-slate-950 border border-slate-800 rounded-lg py-12 px-4 text-center space-y-2">
          <p className="text-xs font-mono text-slate-400">
            {isRefreshing
              ? 'Loading live Binance L2 order book depth...'
              : 'Live order book depth snapshot unavailable for this pair right now.'}
          </p>
          <button
            type="button"
            onClick={() => void refreshOrderBooks()}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono rounded-lg cursor-pointer"
          >
            Retry Order Book Sync
          </button>
        </div>
      )}

      {/* Clean 4-Metric Tabular Footer Strip */}
      {activeImpact && activeImpact.severity !== 'UNAVAILABLE' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-3">
            <span className="text-[11px] text-slate-400 block">Bot Position Size</span>
            <span className="text-sm font-bold text-white mt-0.5 block">
              {formatUsdCompact(activeImpact.positionNotionalUsdt)} ({activeImpact.side})
            </span>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-3">
            <span className="text-[11px] text-slate-400 block">
              Top-of-Book L1 ({activeImpact.relevantBookSide})
            </span>
            <span className="text-sm font-bold text-cyan-300 mt-0.5 block">
              {formatUsdCompact(activeImpact.relevantTopDepthUsdt)}
            </span>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-3">
            <span className="text-[11px] text-slate-400 block">L1 Depth Utilization</span>
            <span
              className={`text-sm font-bold mt-0.5 block ${
                activeImpact.severity === 'CRITICAL'
                  ? 'text-rose-400'
                  : activeImpact.severity === 'WARNING'
                  ? 'text-amber-400'
                  : 'text-emerald-400'
              }`}
            >
              {activeImpact.topOfBookRatioPct.toFixed(1)}% · {activeImpact.severity}
            </span>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-3">
            <span className="text-[11px] text-slate-400 block">Est. Sweep / Slippage</span>
            <span className="text-sm font-bold text-slate-200 mt-0.5 block">
              {activeImpact.levelsSwept} lvl{activeImpact.levelsSwept === 1 ? '' : 's'} ·{' '}
              {activeImpact.estimatedSlippagePct.toFixed(3)}%
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
