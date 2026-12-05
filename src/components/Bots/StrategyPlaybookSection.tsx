import React, { useMemo, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, ArrowRight, ShieldAlert, TrendingUp } from 'lucide-react';
import { AiBotDraft, Mode, StrategyType } from '../../types/trading';
import { Language } from '../../services/languageService';
import {
  listStrategyPlaybookEntries,
  LocalizedStrategyPlaybook,
} from '../../services/strategyPlaybook';

interface StrategyPlaybookSectionProps {
  language?: Language;
  mode: Mode;
  defaultSymbol?: string;
  onUseStrategy?: (draft: AiBotDraft) => void;
  onFilterByStrategy?: (strategy: StrategyType) => void;
}

export const StrategyPlaybookSection: React.FC<StrategyPlaybookSectionProps> = ({
  language = 'en',
  mode,
  defaultSymbol = 'BTC/USDT',
  onUseStrategy,
  onFilterByStrategy,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  const entries = useMemo(() => listStrategyPlaybookEntries(language), [language]);

  const handleLaunchFromPlaybook = (entry: LocalizedStrategyPlaybook) => {
    if (!onUseStrategy) return;
    const baseAsset = defaultSymbol.split('/')[0] || 'BTC';
    onUseStrategy({
      name: `${baseAsset} ${entry.strategy.replace(/_/g, ' ')}`,
      symbol: defaultSymbol,
      strategy: entry.strategy,
      investmentAmount: entry.recommended.investmentAmount,
      takeProfitPercent: entry.recommended.takeProfitPercent,
      stopLossPercent: entry.recommended.stopLossPercent,
      trailingStopEnabled: entry.recommended.trailingStopEnabled,
      trailingStopPercent: entry.recommended.trailingStopPercent,
      gridCount: entry.recommended.gridCount,
      trailingUpGridEnabled: entry.recommended.trailingUpGridEnabled,
      leverage: entry.recommended.leverage,
      marginType: entry.strategy === 'FUTURES_GRID' ? 'ISOLATED' : undefined,
      futuresSide: undefined,
      rationale: `${entry.title}: ${entry.bestRegime}`,
    });
  };

  return (
    <section
      aria-label="Strategy Market-Fit Playbook"
      className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setIsExpanded((v) => !v)}
        aria-expanded={isExpanded}
        className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-slate-800/35 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center text-cyan-400 shrink-0">
            <BookOpen className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400">
              <span className="text-cyan-400 font-semibold">
                {language === 'ta'
                  ? 'கல்விப் பகுதி · Strategy Playbook'
                  : language === 'si'
                  ? 'Strategy Playbook'
                  : 'Strategy Playbook'}
              </span>
              <span aria-hidden="true">·</span>
              <span>8 Architectures</span>
              <span aria-hidden="true">·</span>
              <span>
                {language === 'ta'
                  ? 'எந்தச் சந்தைக்கு எது சிறந்தது & TP/SL வழிகாட்டி'
                  : 'Market Regime Fit & Optimal Defaults'}
              </span>
            </div>
            <h3 className="text-sm font-bold text-white truncate">
              {language === 'ta'
                ? 'ஒவ்வொரு போட் உத்திக்கும் ஏற்ற சந்தை சூழல் & ரிஸ்க் வழிகாட்டி'
                : language === 'si'
                ? 'සෑම බොට් උපාය මාර්ගයක් සඳහාම වෙළඳපොළ මාර්ගෝපදේශය'
                : 'Which Bot Fits Which Market? Interactive Strategy Guide'}
            </h3>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-cyan-300 whitespace-nowrap shrink-0">
          <span>{isExpanded ? (language === 'ta' ? 'சுருக்குக' : 'Hide Guide') : (language === 'ta' ? 'வழிகாட்டியைப் பார்' : 'Open Guide')}</span>
          {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </span>
      </button>

      {isExpanded && (
        <div className="border-t border-slate-800 divide-y divide-slate-800/70">
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-800/70">
            {entries.map((entry) => {
              const riskTextClass =
                entry.riskLevel === 'HIGH'
                  ? 'text-rose-400'
                  : entry.riskLevel === 'MEDIUM'
                  ? 'text-amber-300'
                  : 'text-emerald-400';

              return (
                <div
                  key={entry.strategy}
                  className="p-4 border-b border-slate-800/70 flex flex-col justify-between gap-3 bg-slate-950/30 hover:bg-slate-900/50 transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-white">{entry.title}</div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-400 mt-0.5 tabular-nums">
                          <span className={`font-semibold ${riskTextClass}`}>{entry.riskLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>TP +{entry.recommended.takeProfitPercent}%</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {entry.recommended.stopLossPercent === 0
                              ? 'SL 0% (Spot Hold)'
                              : `SL -${entry.recommended.stopLossPercent}%`}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.recommended.timeframeLabel}</span>
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed">{entry.howItWorks}</p>

                    <div className="space-y-1.5 pt-1 text-xs">
                      <div className="flex items-start gap-1.5 text-emerald-300/95">
                        <TrendingUp className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-400" />
                        <span>
                          <strong className="font-semibold text-emerald-300">
                            {language === 'ta' ? 'சிறந்த சந்தை: ' : 'Best Fit: '}
                          </strong>
                          <span className="text-slate-300">{entry.bestRegime}</span>
                        </span>
                      </div>
                      <div className="flex items-start gap-1.5 text-amber-300/95">
                        <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-400" />
                        <span>
                          <strong className="font-semibold text-amber-300">
                            {language === 'ta' ? 'தவிர்க்க வேண்டியது: ' : 'Avoid When: '}
                          </strong>
                          <span className="text-slate-400">{entry.avoidWhen}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/60">
                    {onFilterByStrategy ? (
                      <button
                        type="button"
                        onClick={() => onFilterByStrategy(entry.strategy)}
                        className="text-[11px] font-mono text-slate-400 hover:text-white transition-colors cursor-pointer"
                      >
                        {language === 'ta' ? 'இந்த வகை போட்களைப் பார்' : `Filter ${entry.strategy}`}
                      </button>
                    ) : (
                      <span />
                    )}

                    {onUseStrategy && (
                      <button
                        type="button"
                        onClick={() => handleLaunchFromPlaybook(entry)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 text-emerald-300 border border-emerald-500/30 rounded-lg text-xs font-mono font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>
                          {language === 'ta'
                            ? 'Backtest & தொடங்கு'
                            : 'Configure & Backtest'}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
