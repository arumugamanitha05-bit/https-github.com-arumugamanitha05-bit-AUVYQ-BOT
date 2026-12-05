import React, { useState } from 'react';
import {
  CandlestickChart,
  TrendingUp,
  TrendingDown,
  Zap,
  MessageSquare,
  AlertTriangle,
} from 'lucide-react';
import { AiBotDraft, Mode } from '../../types/trading';
import { Language } from '../../services/languageService';
import { CHART_PATTERNS_LIBRARY } from '../../services/academyStorageService';
import { pickLocalizedText } from '../../services/educationService';

interface AcademyChartPatternsProps {
  language: Language;
  mode: Mode;
  onAskTutor: (prompt: string) => void;
  onDeploySetup?: (draft: AiBotDraft) => void;
}

export const AcademyChartPatterns: React.FC<AcademyChartPatternsProps> = ({
  language,
  mode,
  onAskTutor,
  onDeploySetup,
}) => {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const pattern = CHART_PATTERNS_LIBRARY[selectedIdx] || CHART_PATTERNS_LIBRARY[0];

  const svgWidth = 540;
  const svgHeight = 230;
  const padX = 36;
  const padY = 24;
  const priceToY = (p: number) =>
    svgHeight - padY - ((p - 20) / 75) * (svgHeight - padY * 2);

  const stepX = (svgWidth - padX * 2) / Math.max(1, pattern.candles.length);

  return (
    <section className="space-y-4">
      {/* Selector Row */}
      <div className="flex flex-wrap items-center gap-2">
        {CHART_PATTERNS_LIBRARY.map((item, idx) => {
          const active = idx === selectedIdx;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              {item.bias === 'BULLISH' ? (
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
              )}
              <span>{pickLocalizedText(item.name, language)}</span>
            </button>
          );
        })}
      </div>

      {/* Main Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Visual SVG Candlestick Canvas */}
        <div className="lg:col-span-6 bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-mono text-slate-400">
                {pattern.timeframe} · {pattern.reliability}
              </div>
              <h2 className="text-lg font-bold text-white mt-0.5">
                {pickLocalizedText(pattern.name, language)}
              </h2>
            </div>

            <span
              className={`inline-flex items-center gap-1 text-xs font-mono font-bold whitespace-nowrap shrink-0 ${
                pattern.bias === 'BULLISH' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              <CandlestickChart className="w-4 h-4" />
              <span>{pattern.bias}</span>
            </span>
          </div>

          <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-3 overflow-hidden">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full h-56 select-none"
              role="img"
              aria-label={pickLocalizedText(pattern.name, language)}
            >
              {/* Entry, SL, TP1, TP2, TP3 Reference Lines */}
              {[
                { level: pattern.tp3Level, label: 'TP3', color: '#34d399' },
                { level: pattern.tp2Level, label: 'TP2', color: '#10b981' },
                { level: pattern.tp1Level, label: 'TP1', color: '#22d3ee' },
                { level: pattern.entryLevel, label: 'ENTRY', color: '#f8fafc' },
                { level: pattern.stopLossLevel, label: 'SL', color: '#fb7185' },
              ].map((line) => {
                const y = priceToY(line.level);
                return (
                  <g key={line.label}>
                    <line
                      x1={padX}
                      x2={svgWidth - padX}
                      y1={y}
                      y2={y}
                      stroke={line.color}
                      strokeOpacity={0.45}
                      strokeDasharray="4 4"
                    />
                    <text
                      x={svgWidth - padX + 4}
                      y={y + 3}
                      fill={line.color}
                      fontSize="9"
                      fontFamily="monospace"
                    >
                      {line.label}
                    </text>
                  </g>
                );
              })}

              {/* OHLC Candles */}
              {pattern.candles.map((c, idx) => {
                const cx = padX + idx * stepX + stepX * 0.5;
                const isGreen = c.close >= c.open;
                const color = isGreen ? '#10b981' : '#f43f5e';
                const topY = priceToY(Math.max(c.open, c.close));
                const botY = priceToY(Math.min(c.open, c.close));
                const highY = priceToY(c.high);
                const lowY = priceToY(c.low);
                const bodyH = Math.max(4, botY - topY);

                return (
                  <g key={idx}>
                    <line x1={cx} x2={cx} y1={highY} y2={lowY} stroke={color} strokeWidth={2} />
                    <rect
                      x={cx - 10}
                      y={topY}
                      width={20}
                      height={bodyH}
                      rx={2}
                      fill={color}
                    />
                    {c.label && (
                      <text
                        x={cx}
                        y={Math.min(svgHeight - 6, lowY + 12)}
                        textAnchor="middle"
                        fill="#cbd5e1"
                        fontSize="9"
                        fontFamily="monospace"
                      >
                        {c.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            {pickLocalizedText(pattern.summary, language)}
          </p>
        </div>

        {/* Actionable Execution Rules */}
        <div className="lg:col-span-6 bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-4 space-y-1">
              <div className="text-xs font-mono font-bold text-cyan-300">
                01. {language === 'ta' ? 'Entry விதி' : 'Exact Entry Trigger'}
              </div>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                {pickLocalizedText(pattern.entryRule, language)}
              </p>
            </div>

            <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-4 space-y-1">
              <div className="text-xs font-mono font-bold text-rose-400">
                02. {language === 'ta' ? 'Stop-Loss பாதுகாப்பு' : 'Stop-Loss Placement'}
              </div>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                {pickLocalizedText(pattern.stopLossRule, language)}
              </p>
            </div>

            <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-4 space-y-1">
              <div className="text-xs font-mono font-bold text-emerald-400">
                03. {language === 'ta' ? 'TP1, TP2, TP3 இலக்குகள்' : 'TP1 / TP2 / TP3 Scaling'}
              </div>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed tabular-nums">
                {pickLocalizedText(pattern.takeProfitPlan, language)}
              </p>
            </div>

            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
              <div className="text-xs text-amber-200 leading-relaxed">
                <span className="font-bold text-amber-300">
                  {language === 'ta' ? 'பொதுவான தவறு: ' : 'Common Trap: '}
                </span>
                {pickLocalizedText(pattern.commonTrap, language)}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() =>
                onAskTutor(
                  language === 'ta'
                    ? `${pattern.name.ta} chart pattern-ஐ ஒரு real example உடன் விளக்கி, False Breakout-ஐ எப்படி அடையாளம் காண்பது என்று சொல்லுங்கள்.`
                    : `Explain ${pattern.name.en} with a real crypto/gold example and how to spot a fakeout.`
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{language === 'ta' ? 'AI Tutor-இல் கேள்' : 'Ask Tutor About Pattern'}</span>
            </button>

            {onDeploySetup && (
              <button
                type="button"
                onClick={() =>
                  onDeploySetup({
                    name: `${pattern.name.en.split(' ')[0]} Practice Bot`,
                    symbol: 'BTC/USDT',
                    strategy: pattern.recommendedStrategy,
                    investmentAmount: 250,
                    takeProfitPercent: 2.5,
                    stopLossPercent: 2.2,
                    trailingStopEnabled: true,
                    trailingStopPercent: 0.9,
                    futuresSide: pattern.bias === 'BEARISH' ? 'SHORT' : 'LONG',
                    multiTpEnabled: true,
                    tp1Percent: 1.2,
                    tp2Percent: 2.4,
                    tp3Percent: 4.0,
                    moveSlOnTp1: true,
                    rationale: `Practiced ${pattern.name.en} pattern (${mode} Mode)`,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{language === 'ta' ? 'Paper Bot-இல் பயன்படுத்து' : 'Practice in Bot'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
