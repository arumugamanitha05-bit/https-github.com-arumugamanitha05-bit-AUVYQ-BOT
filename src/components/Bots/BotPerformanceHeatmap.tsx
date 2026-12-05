import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { Clock, Layers, Plus, TrendingUp } from 'lucide-react';
import { BotModel, CryptoTicker, Order, StrategyType } from '../../types/trading';
import { Language } from '../../services/languageService';
import {
  buildBotPerformanceHeatmap,
  HeatmapCell,
  HeatmapDimension,
  HeatmapMetric,
} from '../../services/botHeatmapAnalytics';

interface BotPerformanceHeatmapProps {
  bots: BotModel[];
  orders?: Order[];
  tickers: CryptoTicker[];
  language?: Language;
  onDeployRecommended?: (symbol: string, strategy: StrategyType, rationale: string) => void;
}

const COPY: Record<
  Language,
  {
    kicker: string;
    title: string;
    subtitle: string;
    byMarket: string;
    byTime: string;
    metricReturn: string;
    metricWinRate: string;
    liveNow: string;
    optimalNow: string;
    peakSlot: string;
    cautionSlot: string;
    deployBtn: string;
    realTradesLabel: string;
    activeBotsSuffix: string;
    selectedCell: string;
  }
> = {
  en: {
    kicker: 'Strategy Deployment Matrix',
    title: 'Bot Performance Heatmap',
    subtitle: 'Evaluate strategy expectancy across live market regimes and UTC trading sessions.',
    byMarket: 'Market Conditions',
    byTime: 'Time of Day (UTC)',
    metricReturn: 'Avg Return (%)',
    metricWinRate: 'Win Rate (%)',
    liveNow: 'LIVE',
    optimalNow: 'Optimal Now',
    peakSlot: 'Peak Expectancy',
    cautionSlot: 'Avoid / Tighten SL',
    deployBtn: 'Deploy Optimal Bot',
    realTradesLabel: 'executed trades blended',
    activeBotsSuffix: 'active',
    selectedCell: 'Inspected Cell',
  },
  ta: {
    kicker: 'உத்தி செயல்பாட்டு அணி',
    title: 'பாட் செயல்திறன் வெப்ப வரைபடம்',
    subtitle: 'சந்தை நிலைமைகள் மற்றும் UTC வர்த்தக நேரங்களில் பாட் உத்தி செயல்திறனை ஒப்பிடுக.',
    byMarket: 'சந்தை நிலைமை',
    byTime: 'நேரம் (UTC)',
    metricReturn: 'சராசரி லாபம் (%)',
    metricWinRate: 'வெற்றி விகிதம் (%)',
    liveNow: 'நேரடி',
    optimalNow: 'தற்போதைய சிறந்த உத்தி',
    peakSlot: 'அதிகபட்ச செயல்திறன்',
    cautionSlot: 'கவனம் / SL குறைக்க',
    deployBtn: 'சிறந்த பாட் இயக்குக',
    realTradesLabel: 'வர்த்தகங்கள் இணைக்கப்பட்டது',
    activeBotsSuffix: 'செயலில்',
    selectedCell: 'தேர்ந்தெடுத்த கட்டம்',
  },
  si: {
    kicker: 'උපායමාර්ග කාර්යසාධන අනුකෘතිය',
    title: 'බොට් කාර්යසාධන තාප සිතියම',
    subtitle: 'වෙළඳපොළ තත්ත්වයන් සහ UTC වේලා කලාප හරහා බොට් උපායමාර්ග සසඳන්න.',
    byMarket: 'වෙළඳපොළ තත්ත්වය',
    byTime: 'දිනයේ වේලාව (UTC)',
    metricReturn: 'සාමාන්‍ය ලාභය (%)',
    metricWinRate: 'ජයග්‍රාහී අනුපාතය (%)',
    liveNow: 'සජීවී',
    optimalNow: 'දැන් හොඳම උපාය',
    peakSlot: 'උපරිම කාර්යසාධනය',
    cautionSlot: 'අවදානම් කලාපය',
    deployBtn: 'හොඳම බොට් ස්ථාපනය',
    realTradesLabel: 'ගනුදෙනු ඇතුළත්',
    activeBotsSuffix: 'සක්‍රීය',
    selectedCell: 'තෝරාගත් කොටුව',
  },
};

function getReadableTextColor(bgColorHex: string): string {
  const c = d3.color(bgColorHex)?.rgb();
  if (!c) return '#f8fafc';
  // Relative luminance (sRGB)
  const luminance = (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
  return luminance > 0.56 ? '#020617' : '#f8fafc';
}

export const BotPerformanceHeatmap: React.FC<BotPerformanceHeatmapProps> = React.memo(({
  bots,
  orders = [],
  tickers,
  language = 'en',
  onDeployRecommended,
}) => {
  const copy = COPY[language] || COPY.en;
  const [dimension, setDimension] = useState<HeatmapDimension>('market_condition');
  const [metric, setMetric] = useState<HeatmapMetric>('pnl_percent');
  const [inspectedKey, setInspectedKey] = useState<string | null>(null);
  const [hoverTooltip, setHoverTooltip] = useState<{
    cell: HeatmapCell;
    x: number;
    y: number;
  } | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const lastRenderSigRef = useRef<string>('');

  const matrix = useMemo(
    () =>
      buildBotPerformanceHeatmap({
        bots,
        orders,
        tickers,
        dimension,
        metric,
      }),
    [bots, orders, tickers, dimension, metric]
  );

  // Resolve inspected cell (defaults to best cell in current live regime/session)
  const activeCell = useMemo(() => {
    if (inspectedKey) {
      const found = matrix.cells.find((c) => `${c.strategy}__${c.columnKey}` === inspectedKey);
      if (found) return found;
    }
    return matrix.bestCurrentRegimeCell || matrix.cells[0];
  }, [inspectedKey, matrix]);

  const d3RenderSignature = useMemo(() => {
    const activeKey = activeCell ? `${activeCell.strategy}__${activeCell.columnKey}` : 'none';
    const cellSig = matrix.cells
      .map((c) => `${c.strategy}:${c.columnKey}:${c.value.toFixed(2)}:${c.sampleCount}:${c.isLiveRegime ? 1 : 0}`)
      .join('|');
    const rowSig = matrix.rows.map((r) => `${r.activeBotsCount}:${r.runningBotsCount}`).join(',');
    return `${language}::${dimension}::${metric}::${activeKey}::${matrix.liveColumnKey}::${rowSig}::${cellSig}`;
  }, [matrix, activeCell, dimension, metric, language]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || !activeCell || matrix.cells.length === 0) return;
    if (lastRenderSigRef.current === d3RenderSignature) return;
    lastRenderSigRef.current = d3RenderSignature;
    try {

    const svgWidth = 880;
    const svgHeight = 355;
    const margin = { top: 56, right: 24, bottom: 58, left: 158 };
    const innerWidth = svgWidth - margin.left - margin.right;
    const innerHeight = svgHeight - margin.top - margin.bottom;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const transitionMs = prefersReducedMotion ? 0 : 200;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg
      .attr('viewBox', `0 0 ${svgWidth} ${svgHeight}`)
      .attr('role', 'img')
      .attr('aria-label', `${copy.title} (${dimension === 'market_condition' ? copy.byMarket : copy.byTime})`);

    const defs = svg.append('defs');

    // Scales
    const xScale = d3
      .scaleBand<string>()
      .domain(matrix.columns.map((c) => c.key))
      .range([0, innerWidth])
      .padding(0.08);

    const yScale = d3
      .scaleBand<StrategyType>()
      .domain(matrix.rows.map((r) => r.strategy))
      .range([0, innerHeight])
      .padding(0.12);

    const colorInterpolator =
      metric === 'pnl_percent'
        ? d3.interpolateRgbBasis(['#9f1239', '#b45309', '#1e293b', '#0f766e', '#10b981'])
        : d3.interpolateRgbBasis(['#881337', '#b45309', '#0284c7', '#10b981']);

    const colorScale = d3
      .scaleLinear<string>()
      .domain(
        metric === 'pnl_percent'
          ? [matrix.domainMin, -0.8, 1.4, 3.8, matrix.domainMax]
          : [matrix.domainMin, 50, 66, matrix.domainMax]
      )
      .range(
        metric === 'pnl_percent'
          ? ['#9f1239', '#b45309', '#1e293b', '#0f766e', '#10b981']
          : ['#881337', '#b45309', '#0284c7', '#10b981']
      )
      .clamp(true);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    // Column Headers (Top)
    const colHeaderGroup = g.append('g').attr('class', 'heatmap-x-headers');
    matrix.columns.forEach((col) => {
      const cx = (xScale(col.key) || 0) + xScale.bandwidth() / 2;
      const colG = colHeaderGroup.append('g').attr('transform', `translate(${cx}, -12)`);

      if (col.isLiveRegime) {
        colG
          .append('text')
          .attr('y', -26)
          .attr('text-anchor', 'middle')
          .attr('fill', '#22d3ee')
          .attr('font-size', '9.5px')
          .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
          .attr('font-weight', '700')
          .text(copy.liveNow);
      }

      colG
        .append('text')
        .attr('y', -12)
        .attr('text-anchor', 'middle')
        .attr('fill', col.isLiveRegime ? '#ecfeff' : '#e2e8f0')
        .attr('font-size', '11.5px')
        .attr('font-weight', col.isLiveRegime ? '700' : '600')
        .text(col.label);

      colG
        .append('text')
        .attr('y', 2)
        .attr('text-anchor', 'middle')
        .attr('fill', col.isLiveRegime ? '#67e8f9' : '#64748b')
        .attr('font-size', '10px')
        .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
        .text(col.subLabel);
    });

    // Row Headers (Left)
    const rowHeaderGroup = g.append('g').attr('class', 'heatmap-y-headers');
    matrix.rows.forEach((row) => {
      const ry = (yScale(row.strategy) || 0) + yScale.bandwidth() / 2;
      const rowG = rowHeaderGroup.append('g').attr('transform', `translate(-14, ${ry})`);

      rowG
        .append('text')
        .attr('y', row.activeBotsCount > 0 ? -3 : 3)
        .attr('text-anchor', 'end')
        .attr('fill', row.runningBotsCount > 0 ? '#f8fafc' : '#cbd5e1')
        .attr('font-size', '12px')
        .attr('font-weight', '600')
        .text(row.label);

      if (row.activeBotsCount > 0) {
        rowG
          .append('text')
          .attr('y', 11)
          .attr('text-anchor', 'end')
          .attr('fill', row.runningBotsCount > 0 ? '#34d399' : '#94a3b8')
          .attr('font-size', '10px')
          .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
          .text(`${row.activeBotsCount} ${copy.activeBotsSuffix}`);
      }
    });

    // Subtle highlight column backdrop behind active live condition/session
    const liveX = xScale(matrix.liveColumnKey);
    if (liveX !== undefined) {
      g.append('rect')
        .attr('x', liveX - 3)
        .attr('y', -4)
        .attr('width', xScale.bandwidth() + 6)
        .attr('height', innerHeight + 8)
        .attr('rx', 9)
        .attr('fill', 'rgba(34, 211, 238, 0.05)')
        .attr('stroke', 'rgba(34, 211, 238, 0.28)')
        .attr('stroke-width', 1)
        .attr('pointer-events', 'none');
    }

    // Cells
    const activeCellId = `${activeCell.strategy}__${activeCell.columnKey}`;

    const cellGroups = g
      .selectAll<SVGGElement, HeatmapCell>('.heatmap-cell')
      .data(matrix.cells, (d) => `${d.strategy}__${d.columnKey}`)
      .join('g')
      .attr('class', 'heatmap-cell')
      .attr(
        'transform',
        (d) => `translate(${xScale(d.columnKey) || 0}, ${yScale(d.strategy) || 0})`
      )
      .style('cursor', 'pointer')
      .on('mouseenter', function (event, d) {
        d3.select(this).select('rect.cell-bg').attr('stroke', '#f8fafc').attr('stroke-width', 1.75);
        if (wrapperRef.current) {
          const rect = wrapperRef.current.getBoundingClientRect();
          setHoverTooltip({
            cell: d,
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
          });
        }
      })
      .on('mousemove', function (event, d) {
        if (wrapperRef.current) {
          const rect = wrapperRef.current.getBoundingClientRect();
          setHoverTooltip({
            cell: d,
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
          });
        }
      })
      .on('mouseleave', function (_event, d) {
        const isCurrentSelected = `${d.strategy}__${d.columnKey}` === activeCellId;
        d3.select(this)
          .select('rect.cell-bg')
          .attr('stroke', isCurrentSelected ? '#f8fafc' : d.isLiveRegime ? 'rgba(34,211,238,0.45)' : 'rgba(15,23,42,0.7)')
          .attr('stroke-width', isCurrentSelected ? 1.75 : 1);
        setHoverTooltip(null);
      })
      .on('click', (_event, d) => {
        setInspectedKey(`${d.strategy}__${d.columnKey}`);
      });

    cellGroups
      .append('rect')
      .attr('class', 'cell-bg')
      .attr('width', xScale.bandwidth())
      .attr('height', yScale.bandwidth())
      .attr('rx', 6)
      .attr('fill', (d) => colorScale(d.value))
      .attr('stroke', (d) => {
        const isSelected = `${d.strategy}__${d.columnKey}` === activeCellId;
        if (isSelected) return '#f8fafc';
        if (d.isLiveRegime) return 'rgba(34,211,238,0.45)';
        return 'rgba(15,23,42,0.7)';
      })
      .attr('stroke-width', (d) => (`${d.strategy}__${d.columnKey}` === activeCellId ? 1.75 : 1))
      .style('opacity', transitionMs > 0 ? 0.35 : 1)
      .transition()
      .duration(transitionMs)
      .style('opacity', 1);

    // Primary numeric value label inside cell
    cellGroups
      .append('text')
      .attr('x', xScale.bandwidth() / 2)
      .attr('y', (d) => (d.sampleCount > 0 ? yScale.bandwidth() / 2 - 1 : yScale.bandwidth() / 2 + 4))
      .attr('text-anchor', 'middle')
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .attr('font-size', '12.5px')
      .attr('font-weight', '700')
      .attr('fill', (d) => getReadableTextColor(colorScale(d.value)))
      .attr('pointer-events', 'none')
      .text((d) =>
        metric === 'pnl_percent'
          ? `${d.value >= 0 ? '+' : ''}${d.value.toFixed(1)}%`
          : `${d.value.toFixed(0)}%`
      );

    // Secondary sample indicator when live/historical trades exist in bucket
    cellGroups
      .filter((d) => d.sampleCount > 0)
      .append('text')
      .attr('x', xScale.bandwidth() / 2)
      .attr('y', yScale.bandwidth() / 2 + 12)
      .attr('text-anchor', 'middle')
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .attr('font-size', '9px')
      .attr('font-weight', '600')
      .attr('fill', (d) => getReadableTextColor(colorScale(d.value)))
      .attr('fill-opacity', 0.85)
      .attr('pointer-events', 'none')
      .text((d) => `${d.sampleCount} trades`);

    // Continuous D3 Legend Bar in footer
    const legendWidth = 240;
    const legendHeight = 10;
    const legendX = innerWidth - legendWidth;
    const legendY = innerHeight + 22;

    const gradId = `heatmap-legend-grad-${metric}`;
    const linearGrad = defs
      .append('linearGradient')
      .attr('id', gradId)
      .attr('x1', '0%')
      .attr('x2', '100%')
      .attr('y1', '0%')
      .attr('y2', '0%');

    const stops = d3.range(0, 1.01, 0.25);
    stops.forEach((t) => {
      const domainVal = matrix.domainMin + t * (matrix.domainMax - matrix.domainMin);
      linearGrad
        .append('stop')
        .attr('offset', `${Math.round(t * 100)}%`)
        .attr('stop-color', colorScale(domainVal));
    });

    const legendG = g.append('g').attr('transform', `translate(${legendX}, ${legendY})`);

    legendG
      .append('text')
      .attr('x', -10)
      .attr('y', 8)
      .attr('text-anchor', 'end')
      .attr('fill', '#94a3b8')
      .attr('font-size', '10px')
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .text(metric === 'pnl_percent' ? copy.metricReturn : copy.metricWinRate);

    legendG
      .append('rect')
      .attr('width', legendWidth)
      .attr('height', legendHeight)
      .attr('rx', 3)
      .attr('fill', `url(#${gradId})`);

    const legendAxisScale = d3
      .scaleLinear()
      .domain([matrix.domainMin, matrix.domainMax])
      .range([0, legendWidth]);

    const legendAxis = d3
      .axisBottom(legendAxisScale)
      .ticks(4)
      .tickSize(4)
      .tickFormat((val) => {
        const n = Number(val);
        return metric === 'pnl_percent' ? `${n > 0 ? '+' : ''}${n}%` : `${n}%`;
      });

    const axisG = legendG
      .append('g')
      .attr('transform', `translate(0, ${legendHeight})`)
      .call(legendAxis);

    axisG.select('.domain').remove();
    axisG.selectAll('line').attr('stroke', '#475569');
    axisG
      .selectAll('text')
      .attr('fill', '#94a3b8')
      .attr('font-size', '9.5px')
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace');

    // Suppress unused variable warning for fallback interpolator reference
    void colorInterpolator;
    } catch (err) {
      console.error('BotPerformanceHeatmap D3 render error:', err);
    }
  }, [d3RenderSignature]);

  if (!activeCell) return null;

  return (
    <section
      aria-label={copy.title}
      className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-5"
    >
      {/* Header Row: Title + Segmented Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400 mb-1">
            <span className="text-cyan-400 font-semibold">{copy.kicker}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {matrix.totalRealTrades} {copy.realTradesLabel}
            </span>
          </div>
          <h2 className="text-lg font-bold text-white tracking-tight">{copy.title}</h2>
          <p className="text-xs text-slate-400 mt-0.5">{copy.subtitle}</p>
        </div>

        {/* Interactive Controls */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Dimension Switcher */}
          <div
            role="group"
            aria-label="Heatmap Dimension"
            className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg"
          >
            <button
              type="button"
              onClick={() => {
                setDimension('market_condition');
                setInspectedKey(null);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors flex items-center gap-1.5 cursor-pointer ${
                dimension === 'market_condition'
                  ? 'bg-slate-800 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              <span>{copy.byMarket}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDimension('time_of_day');
                setInspectedKey(null);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors flex items-center gap-1.5 cursor-pointer ${
                dimension === 'time_of_day'
                  ? 'bg-slate-800 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              <span>{copy.byTime}</span>
            </button>
          </div>

          {/* Metric Switcher */}
          <div
            role="group"
            aria-label="Heatmap Metric"
            className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg"
          >
            <button
              type="button"
              onClick={() => setMetric('pnl_percent')}
              className={`px-3 py-1.5 rounded-md text-xs font-mono whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                metric === 'pnl_percent'
                  ? 'bg-emerald-500/20 text-emerald-300 font-semibold border border-emerald-500/30'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {copy.metricReturn}
            </button>
            <button
              type="button"
              onClick={() => setMetric('win_rate')}
              className={`px-3 py-1.5 rounded-md text-xs font-mono whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                metric === 'win_rate'
                  ? 'bg-cyan-500/20 text-cyan-300 font-semibold border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {copy.metricWinRate}
            </button>
          </div>
        </div>
      </div>

      {/* D3 Heatmap Canvas */}
      <div ref={wrapperRef} className="relative overflow-x-auto pb-1">
        <svg ref={svgRef} className="w-full min-w-[680px] h-auto select-none block" />

        {/* Floating Cursor Tooltip */}
        {hoverTooltip && (
          <div
            className="pointer-events-none absolute z-20 bg-slate-950/95 border border-slate-700 rounded-lg px-3 py-2.5 shadow-xl text-xs max-w-[260px]"
            style={{
              left: Math.min(Math.max(hoverTooltip.x + 14, 12), 560),
              top: Math.max(hoverTooltip.y - 84, 8),
            }}
          >
            <div className="font-semibold text-white">
              {hoverTooltip.cell.strategyLabel} · {hoverTooltip.cell.columnLabel}
            </div>
            <div className="mt-1 flex items-center gap-3 font-mono tabular-nums text-[11px]">
              <span
                className={
                  hoverTooltip.cell.pnlPercent >= 0 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'
                }
              >
                {hoverTooltip.cell.pnlPercent >= 0 ? '+' : ''}
                {hoverTooltip.cell.pnlPercent.toFixed(1)}% Return
              </span>
              <span className="text-slate-600">/</span>
              <span className="text-cyan-400 font-semibold">
                {hoverTooltip.cell.winRate.toFixed(0)}% Win
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400 leading-snug">
              {hoverTooltip.cell.advice}
            </p>
          </div>
        )}
      </div>

      {/* Hairline Footer: Quantitative Highlights & Deployment Action */}
      <div className="pt-4 border-t border-slate-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1 text-xs">
          {/* Inspected Cell Detail */}
          <div className="space-y-1">
            <span className="text-[11px] font-mono text-slate-400 block">{copy.selectedCell}</span>
            <div className="font-semibold text-white flex items-center gap-1.5">
              <span>{activeCell.strategyLabel}</span>
              <span className="text-slate-500">/</span>
              <span className="text-cyan-300">{activeCell.columnLabel}</span>
            </div>
            <div className="font-mono tabular-nums text-[11px] text-slate-300">
              <span className={activeCell.pnlPercent >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {activeCell.pnlPercent >= 0 ? '+' : ''}
                {activeCell.pnlPercent.toFixed(1)}%
              </span>
              <span className="text-slate-600 mx-1.5">·</span>
              <span className="text-cyan-400">{activeCell.winRate.toFixed(0)}% win</span>
              <span className="text-slate-600 mx-1.5">·</span>
              <span className="text-slate-400">{activeCell.bestPair}</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">{activeCell.advice}</p>
          </div>

          {/* Optimal Right Now */}
          <div className="space-y-1">
            <span className="text-[11px] font-mono text-emerald-400 block">{copy.optimalNow}</span>
            <div className="font-semibold text-white">
              {matrix.bestCurrentRegimeCell.strategyLabel} on {matrix.bestCurrentRegimeCell.bestPair}
            </div>
            <div className="font-mono tabular-nums text-[11px] text-slate-300">
              <span>{matrix.bestCurrentRegimeCell.columnLabel}</span>
              <span className="text-slate-600 mx-1.5">·</span>
              <span className="text-emerald-400">
                +{matrix.bestCurrentRegimeCell.pnlPercent.toFixed(1)}% / {matrix.bestCurrentRegimeCell.winRate.toFixed(0)}% win
              </span>
            </div>
          </div>

          {/* Peak & Caution Summary */}
          <div className="space-y-1">
            <span className="text-[11px] font-mono text-slate-400 block">
              {copy.peakSlot} / {copy.cautionSlot}
            </span>
            <div className="font-mono tabular-nums text-[11px] text-emerald-400 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
              <span>
                Best: {matrix.bestOverallCell.strategyLabel} ({matrix.bestOverallCell.columnLabel} ·{' '}
                {matrix.bestOverallCell.pnlPercent >= 0 ? '+' : ''}
                {matrix.bestOverallCell.pnlPercent.toFixed(1)}%)
              </span>
            </div>
            <div className="font-mono tabular-nums text-[11px] text-rose-400">
              Caution: {matrix.cautionCell.strategyLabel} ({matrix.cautionCell.columnLabel} ·{' '}
              {matrix.cautionCell.pnlPercent >= 0 ? '+' : ''}
              {matrix.cautionCell.pnlPercent.toFixed(1)}%)
            </div>
          </div>
        </div>

        {onDeployRecommended && (
          <button
            type="button"
            onClick={() => {
              onDeployRecommended(
                activeCell.bestPair,
                activeCell.strategy,
                `Heatmap Optimization (${activeCell.columnLabel} · ${activeCell.columnSubLabel}): ${activeCell.advice}`
              );
            }}
            className="px-4 py-2 font-bold text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 self-start lg:self-center bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>
              {activeCell.strategy === 'FUTURES_GRID'
                ? 'Deploy Paper Futures Bot'
                : `${copy.deployBtn} (${activeCell.strategyLabel})`}
            </span>
          </button>
        )}
      </div>
    </section>
  );
});
