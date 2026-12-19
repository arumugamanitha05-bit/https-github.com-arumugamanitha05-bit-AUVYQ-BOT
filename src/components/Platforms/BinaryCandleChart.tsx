import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { Candle } from '../../types/trading';
import { BinaryTechnicalAnalysis } from '../../services/binarySignalEngine';
import { formatChartTimestamp, getActiveTimeZone, subscribeActiveTimeZoneChange } from '../../services/dateTimeService';
import { ExternalTradeRecord } from '../../types/navigation';

interface BinaryCandleChartProps {
  symbol: string;
  candles: Candle[];
  analysis: BinaryTechnicalAnalysis;
  openTrades: ExternalTradeRecord[];
  decimals: number;
  dataSource: string;
  interval: '1m' | '5m' | '15m';
}

function fmtPx(price: number, decimals: number): string {
  if (!Number.isFinite(price)) return '0';
  return price.toFixed(decimals);
}

export const BinaryCandleChart: React.FC<BinaryCandleChartProps> = ({
  symbol,
  candles,
  analysis,
  openTrades,
  decimals,
  dataSource,
  interval,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [activeTz, setActiveTz] = useState<string>(() => getActiveTimeZone());

  useEffect(() => {
    const initialTz = getActiveTimeZone();
    setActiveTz((prev) => (prev === initialTz ? prev : initialTz));
    return subscribeActiveTimeZoneChange((nextTz) => {
      setActiveTz((prev) => (prev === nextTz ? prev : nextTz));
    });
  }, []);

  const visibleCandles = useMemo(() => candles.slice(-55), [candles]);
  const offset = Math.max(0, candles.length - visibleCandles.length);

  const inspectedIdx = useMemo(() => {
    if (visibleCandles.length === 0) return -1;
    if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < visibleCandles.length) {
      return hoverIdx;
    }
    return visibleCandles.length - 1;
  }, [hoverIdx, visibleCandles.length]);

  const inspectedCandle = inspectedIdx >= 0 ? visibleCandles[inspectedIdx] : null;
  const inspectedGlobalIdx = inspectedIdx >= 0 ? offset + inspectedIdx : -1;
  const inspectedEma9 = inspectedGlobalIdx >= 0 ? analysis.ema9Series[inspectedGlobalIdx] : undefined;
  const inspectedEma21 = inspectedGlobalIdx >= 0 ? analysis.ema21Series[inspectedGlobalIdx] : undefined;
  const inspectedRsi = inspectedGlobalIdx >= 0 ? analysis.rsiSeries[inspectedGlobalIdx] : undefined;

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || visibleCandles.length < 2) return;

    const width = 880;
    const height = 400;
    const margin = { top: 20, right: 68, bottom: 26, left: 12 };
    const innerW = width - margin.left - margin.right;

    const priceTop = 0;
    const priceH = 248;
    const rsiGap = 22;
    const rsiTop = priceH + rsiGap;
    const rsiH = 84;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('role', 'img')
      .attr('aria-label', `${symbol} ${interval} Candlestick, EMA, Trendline and RSI chart`);

    const root = svg
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    const n = visibleCandles.length;
    const xStep = innerW / Math.max(n, 1);
    const candleW = Math.max(3, Math.min(11, xStep * 0.62));
    const xCenter = (i: number) => i * xStep + xStep / 2;

    // Price Y-scale
    const lowMin = d3.min(visibleCandles, (c) => c.low) ?? 0;
    const highMax = d3.max(visibleCandles, (c) => c.high) ?? 1;
    const pad = Math.max((highMax - lowMin) * 0.12, highMax * 0.0002);
    const yPrice = d3
      .scaleLinear()
      .domain([lowMin - pad, highMax + pad])
      .range([priceTop + priceH, priceTop]);

    // RSI Y-scale
    const yRsi = d3.scaleLinear().domain([0, 100]).range([rsiTop + rsiH, rsiTop]);

    // Price gridlines
    const pTicks = yPrice.ticks(5);
    root
      .append('g')
      .selectAll('line')
      .data(pTicks)
      .join('line')
      .attr('x1', 0)
      .attr('x2', innerW)
      .attr('y1', (d) => yPrice(d))
      .attr('y2', (d) => yPrice(d))
      .attr('stroke', '#1e293b')
      .attr('stroke-dasharray', '2,3');

    // Right price axis
    root
      .append('g')
      .attr('transform', `translate(${innerW},0)`)
      .call(
        d3
          .axisRight(yPrice)
          .ticks(5)
          .tickFormat((d) => fmtPx(Number(d), decimals))
      )
      .call((g) => g.select('.domain').attr('stroke', '#334155'))
      .call((g) => g.selectAll('.tick line').attr('stroke', '#334155'))
      .call((g) =>
        g
          .selectAll('.tick text')
          .attr('fill', '#94a3b8')
          .attr('font-size', '10px')
          .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      );

    // Trendline (linear regression across recent bars)
    if (analysis.trendLine) {
      const sIdx = Math.max(0, analysis.trendLine.startIndex - offset);
      const eIdx = Math.min(n - 1, analysis.trendLine.endIndex - offset);
      if (eIdx > sIdx) {
        const trendColor =
          analysis.trend === 'UPTREND'
            ? '#34d399'
            : analysis.trend === 'DOWNTREND'
            ? '#fb7185'
            : '#94a3b8';
        root
          .append('line')
          .attr('x1', xCenter(sIdx))
          .attr('y1', yPrice(analysis.trendLine.startPrice))
          .attr('x2', xCenter(eIdx))
          .attr('y2', yPrice(analysis.trendLine.endPrice))
          .attr('stroke', trendColor)
          .attr('stroke-width', 1.6)
          .attr('stroke-dasharray', '6,4')
          .attr('opacity', 0.9);
      }
    }

    // Candlesticks (wicks + bodies)
    const candleGroup = root.append('g');
    visibleCandles.forEach((c, i) => {
      const cx = xCenter(i);
      const isUp = c.close >= c.open;
      const color = isUp ? '#10b981' : '#f43f5e';
      const yHigh = yPrice(c.high);
      const yLow = yPrice(c.low);
      const yOpen = yPrice(c.open);
      const yClose = yPrice(c.close);
      const bodyTop = Math.min(yOpen, yClose);
      const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));

      candleGroup
        .append('line')
        .attr('x1', cx)
        .attr('x2', cx)
        .attr('y1', yHigh)
        .attr('y2', yLow)
        .attr('stroke', color)
        .attr('stroke-width', 1.2);

      candleGroup
        .append('rect')
        .attr('x', cx - candleW / 2)
        .attr('y', bodyTop)
        .attr('width', candleW)
        .attr('height', bodyH)
        .attr('rx', 1)
        .attr('fill', color);
    });

    // Moving Averages: EMA 9 (cyan) & EMA 21 (amber)
    const ema9Slice = analysis.ema9Series.slice(offset);
    const ema21Slice = analysis.ema21Series.slice(offset);

    const emaLine = d3
      .line<number>()
      .x((_, i) => xCenter(i))
      .y((d) => yPrice(d))
      .curve(d3.curveMonotoneX);

    if (ema9Slice.length === n) {
      root
        .append('path')
        .datum(ema9Slice)
        .attr('d', emaLine)
        .attr('fill', 'none')
        .attr('stroke', '#22d3ee')
        .attr('stroke-width', 1.6);
    }

    if (ema21Slice.length === n) {
      root
        .append('path')
        .datum(ema21Slice)
        .attr('d', emaLine)
        .attr('fill', 'none')
        .attr('stroke', '#f59e0b')
        .attr('stroke-width', 1.6);
    }

    // Candlestick Pattern Markers
    const visiblePatterns = analysis.patternMarkers.filter(
      (m) => m.index >= offset && m.index < candles.length
    );
    visiblePatterns.slice(-6).forEach((m) => {
      const localIdx = m.index - offset;
      const c = visibleCandles[localIdx];
      if (!c) return;
      const cx = xCenter(localIdx);
      const isBull = m.bias === 'BULLISH';
      const isBear = m.bias === 'BEARISH';
      const yPos = isBull ? yPrice(c.low) + 12 : yPrice(c.high) - 6;
      root
        .append('text')
        .attr('x', cx)
        .attr('y', Math.max(10, Math.min(priceH - 4, yPos)))
        .attr('text-anchor', 'middle')
        .attr('fill', isBull ? '#34d399' : isBear ? '#fb7185' : '#cbd5e1')
        .attr('font-size', '8px')
        .attr('font-weight', '700')
        .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
        .text(m.shortTag);
    });

    // Open Binary Trade Horizontal Strike & Vertical Entry Lines
    openTrades.forEach((tr) => {
      const yStrike = yPrice(tr.entryPrice);
      const strikeColor = tr.direction === 'CALL' ? '#34d399' : '#fb7185';
      if (yStrike >= priceTop && yStrike <= priceTop + priceH) {
        root
          .append('line')
          .attr('x1', 0)
          .attr('x2', innerW)
          .attr('y1', yStrike)
          .attr('y2', yStrike)
          .attr('stroke', strikeColor)
          .attr('stroke-width', 1.2)
          .attr('stroke-dasharray', '3,3');

        root
          .append('text')
          .attr('x', 6)
          .attr('y', Math.max(11, yStrike - 4))
          .attr('fill', strikeColor)
          .attr('font-size', '9px')
          .attr('font-weight', '700')
          .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
          .text(`${tr.direction} Strike ${fmtPx(tr.entryPrice, decimals)}`);
      }

      const openTs = new Date(tr.openedAt).getTime();
      const matchIdx = visibleCandles.findIndex((c, idx) => {
        const nextTs = visibleCandles[idx + 1]?.timestamp ?? Infinity;
        return openTs >= c.timestamp && openTs < nextTs;
      });
      if (matchIdx >= 0) {
        const vx = xCenter(matchIdx);
        root
          .append('line')
          .attr('x1', vx)
          .attr('x2', vx)
          .attr('y1', priceTop)
          .attr('y2', rsiTop + rsiH)
          .attr('stroke', strikeColor)
          .attr('stroke-width', 1.4)
          .attr('stroke-dasharray', '4,3');
      }
    });

    // RSI(14) Sub-Pane
    root
      .append('rect')
      .attr('x', 0)
      .attr('y', rsiTop)
      .attr('width', innerW)
      .attr('height', rsiH)
      .attr('fill', '#020617')
      .attr('stroke', '#1e293b');

    // RSI 30-70 band
    root
      .append('rect')
      .attr('x', 0)
      .attr('y', yRsi(70))
      .attr('width', innerW)
      .attr('height', yRsi(30) - yRsi(70))
      .attr('fill', '#8b5cf6')
      .attr('fill-opacity', 0.06);

    [70, 50, 30].forEach((lvl) => {
      root
        .append('line')
        .attr('x1', 0)
        .attr('x2', innerW)
        .attr('y1', yRsi(lvl))
        .attr('y2', yRsi(lvl))
        .attr('stroke', lvl === 50 ? '#1e293b' : '#475569')
        .attr('stroke-dasharray', lvl === 50 ? '2,2' : '4,3');
    });

    const rsiSlice = analysis.rsiSeries.slice(offset);
    if (rsiSlice.length === n) {
      const rsiPath = d3
        .line<number>()
        .x((_, i) => xCenter(i))
        .y((d) => yRsi(d))
        .curve(d3.curveMonotoneX);

      root
        .append('path')
        .datum(rsiSlice)
        .attr('d', rsiPath)
        .attr('fill', 'none')
        .attr('stroke', '#a78bfa')
        .attr('stroke-width', 1.6);
    }

    // RSI Right Axis
    root
      .append('g')
      .attr('transform', `translate(${innerW},0)`)
      .call(d3.axisRight(yRsi).tickValues([30, 50, 70]))
      .call((g) => g.select('.domain').attr('stroke', '#334155'))
      .call((g) => g.selectAll('.tick line').attr('stroke', '#334155'))
      .call((g) =>
        g
          .selectAll('.tick text')
          .attr('fill', '#94a3b8')
          .attr('font-size', '9px')
          .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      );

    root
      .append('text')
      .attr('x', 6)
      .attr('y', rsiTop + 11)
      .attr('fill', '#c4b5fd')
      .attr('font-size', '9px')
      .attr('font-weight', '700')
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .text(`RSI(14): ${analysis.rsi14.toFixed(1)}`);

    // Time Axis (bottom)
    const tickIndices = [0, Math.floor(n * 0.25), Math.floor(n * 0.5), Math.floor(n * 0.75), n - 1];
    tickIndices.forEach((idx) => {
      const c = visibleCandles[idx];
      if (!c) return;
      const label = formatChartTimestamp(c.timestamp, {
        compact: true,
        timeZone: activeTz,
      });
      root
        .append('text')
        .attr('x', xCenter(idx))
        .attr('y', rsiTop + rsiH + 15)
        .attr('text-anchor', idx === 0 ? 'start' : idx === n - 1 ? 'end' : 'middle')
        .attr('fill', '#64748b')
        .attr('font-size', '9px')
        .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
        .text(label);
    });

    // Interactive Vertical Line Crosshair across Candlestick + RSI panes
    const activeVIdx = inspectedIdx >= 0 ? inspectedIdx : n - 1;
    const vx = xCenter(activeVIdx);
    root
      .append('line')
      .attr('x1', vx)
      .attr('x2', vx)
      .attr('y1', priceTop)
      .attr('y2', rsiTop + rsiH)
      .attr('stroke', '#38bdf8')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '3,3')
      .attr('opacity', 0.85);

    // Mouse / Touch interaction overlay
    root
      .append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('width', innerW)
      .attr('height', rsiTop + rsiH)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('mousemove touchmove', function (event) {
        const [mx] = d3.pointer(event);
        const idx = Math.max(0, Math.min(n - 1, Math.floor(mx / xStep)));
        setHoverIdx(idx);
      })
      .on('mouseleave', () => setHoverIdx(null));
  }, [visibleCandles, analysis, openTrades, decimals, offset, inspectedIdx, symbol, interval, activeTz]);

  return (
    <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2">
      {/* Top Indicator Legend + Inspected Candle Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-bold text-white">
            {symbol} · {interval}
          </span>
          <span className="text-cyan-400">
            EMA9: {inspectedEma9 ? fmtPx(inspectedEma9, decimals) : '—'}
          </span>
          <span className="text-amber-400">
            EMA21: {inspectedEma21 ? fmtPx(inspectedEma21, decimals) : '—'}
          </span>
          <span className="text-violet-300">
            RSI(14): {inspectedRsi !== undefined ? inspectedRsi.toFixed(1) : '—'}
          </span>
          <span
            className={
              analysis.trend === 'UPTREND'
                ? 'text-emerald-400 font-bold'
                : analysis.trend === 'DOWNTREND'
                ? 'text-rose-400 font-bold'
                : 'text-slate-400'
            }
          >
            {analysis.trend === 'UPTREND'
              ? '📈 Uptrend'
              : analysis.trend === 'DOWNTREND'
              ? '📉 Downtrend'
              : '↔️ Sideways'}
          </span>
        </div>
        <span className="text-slate-400">Feed: {dataSource}</span>
      </div>

      {inspectedCandle && (
        <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-slate-400 tabular-nums border-b border-slate-800/80 pb-1.5">
          <span>{new Date(inspectedCandle.timestamp).toLocaleTimeString()}</span>
          <span>O: {fmtPx(inspectedCandle.open, decimals)}</span>
          <span>H: {fmtPx(inspectedCandle.high, decimals)}</span>
          <span>L: {fmtPx(inspectedCandle.low, decimals)}</span>
          <span className="text-white font-bold">
            C: {fmtPx(inspectedCandle.close, decimals)}
          </span>
          {analysis.latestPattern && (
            <span className="text-cyan-300">
              Pattern: {analysis.latestPattern.name}
            </span>
          )}
        </div>
      )}

      {visibleCandles.length >= 2 ? (
        <svg ref={svgRef} className="w-full h-auto block select-none" />
      ) : (
        <div className="py-16 text-center text-xs font-mono text-slate-400">
          Loading real {symbol} candlesticks...
        </div>
      )}
    </div>
  );
};
