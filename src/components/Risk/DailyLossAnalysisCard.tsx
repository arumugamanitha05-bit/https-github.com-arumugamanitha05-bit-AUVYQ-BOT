import React, { useMemo, useState, useEffect } from 'react';
import {
  AlertTriangle,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  Play,
  RotateCcw,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react';
import {
  BotModel,
  DailyLossProtection,
  Mode,
  Order,
} from '../../types/trading';
import {
  buildDailyLossAnalysis,
  LossRootCauseCategory,
} from '../../services/dailyLossAnalysisService';
import { Language } from '../../services/languageService';

interface DailyLossAnalysisCardProps {
  bots: BotModel[];
  orders: Order[];
  protection: DailyLossProtection;
  mode?: Mode | 'ALL';
  language?: Language;
  onResumeBots?: () => void;
  onResetLosses?: () => void;
  onOpenSettings?: () => void;
}

function getCauseBarColor(category: LossRootCauseCategory): string {
  switch (category) {
    case 'LIQUIDATION':
      return 'bg-red-500';
    case 'STOP_LOSS_HIT':
    case 'MAX_DRAWDOWN':
      return 'bg-rose-500';
    case 'FEE_SLIPPAGE_DRAG':
      return 'bg-amber-500';
    case 'SIGNAL_REVERSAL':
      return 'bg-orange-400';
    case 'MANUAL_QUICK_SELL':
      return 'bg-cyan-500';
    default:
      return 'bg-slate-500';
  }
}

function formatUtcTime(isoTimestamp: string): string {
  const parsed = Date.parse(isoTimestamp);
  if (!Number.isFinite(parsed)) return isoTimestamp;
  return new Date(parsed).toISOString().slice(11, 16) + ' UTC';
}

export const DailyLossAnalysisCard: React.FC<DailyLossAnalysisCardProps> = ({
  bots,
  orders,
  protection,
  mode = 'PAPER',
  language = 'en',
  onResumeBots,
  onResetLosses,
  onOpenSettings,
}) => {
  const report = useMemo(
    () =>
      buildDailyLossAnalysis({
        bots,
        orders,
        dailyLossProtection: protection,
        mode,
        language,
      }),
    [bots, orders, protection, mode, language]
  );

  const hasLosses =
    report.isCircuitBreakerTripped ||
    report.currentDayLosses > 0 ||
    report.losingOrdersCount > 0;

  const [expanded, setExpanded] = useState<boolean>(hasLosses);
  const [entityTab, setEntityTab] = useState<'pairs' | 'bots'>('pairs');

  useEffect(() => {
    if (report.isCircuitBreakerTripped) {
      setExpanded(true);
    }
  }, [report.isCircuitBreakerTripped]);

  const labels = useMemo(() => {
    if (language === 'ta') {
      return {
        title: 'தினசரி நஷ்டத்திற்கான காரண அறிக்கை (Daily Loss Analysis)',
        subtitle: 'நஷ்டம் எதனால் ஏற்பட்டது, எந்த பாட் & நாணயங்கள் பாதித்தன என்பதற்கான உடனடி பகுப்பாய்வு',
        trippedStatus: 'வரம்பு எட்டப்பட்டது',
        warningStatus: 'எச்சரிக்கை நிலை',
        healthyStatus: 'பாதுகாப்பான நிலை',
        realizedLoss: 'இன்றைய மொத்த நஷ்டம்',
        lossLimit: 'தினசரி நஷ்ட வரம்பு',
        costDrag: 'கட்டணம் & Slippage',
        primaryDriver: 'முதன்மை காரணம்',
        rootCauses: 'நஷ்டத்திற்கான முக்கிய காரணங்கள்',
        impactedEntities: 'அதிகம் பாதித்தவை',
        byPair: 'நாணயங்கள்',
        byBot: 'பாட்கள்',
        recentExits: 'இன்றைய நஷ்ட வெளியேற்றங்கள்',
        recommendations: 'அடுத்தகட்ட பாதுகாப்பு பரிந்துரைகள்',
        resumeBots: 'பாட்களை மீண்டும் இயக்கு',
        resetCount: 'இன்றைய எண்ணிக்கையை Reset செய்',
        adjustLimit: 'வரம்பை மாற்று',
        noLossMessage: 'இன்று எந்த நஷ்ட வர்த்தகமும் நடைபெறவில்லை. உங்கள் Stop-Loss மற்றும் Risk விதிகள் பாதுகாப்பாக உள்ளன.',
        peakHour: 'அதிக நஷ்ட நேரம்',
        worstExit: 'மிகப்பெரிய ஒற்றை நஷ்டம்',
        simulatedNote: 'சோதனை முறை: உண்மையான பாட் ஆர்டர்கள் எதுவும் நஷ்டத்தில் முடியவில்லை (Test Simulate Loss / Manual Counter).',
        tradesUnit: 'முறை',
        ofLoss: 'நஷ்டத்தில்',
      };
    }
    if (language === 'si') {
      return {
        title: 'දෛනික පාඩු හේතු විශ්ලේෂණය (Daily Loss Analysis)',
        subtitle: 'පාඩු සිදුවූ හේතු, බලපෑමට ලක්වූ බොට් සහ කාසි පිළිබඳ සාරාංශ වාර්තාව',
        trippedStatus: 'සීමාව සම්පූර්ණයි',
        warningStatus: 'අවදානම් අනතුරු ඇඟවීම',
        healthyStatus: 'සාමාන්‍ය තත්ත්වය',
        realizedLoss: 'අද මුළු පාඩුව',
        lossLimit: 'දෛනික පාඩු සීමාව',
        costDrag: 'ගාස්තු සහ Slippage',
        primaryDriver: 'ප්‍රධාන හේතුව',
        rootCauses: 'ප්‍රධාන පාඩු හේතු',
        impactedEntities: 'වැඩිම බලපෑම',
        byPair: 'කාසි යුගල',
        byBot: 'බොට්',
        recentExits: 'අද පාඩු ගනුදෙනු',
        recommendations: 'ඊළඟ ආරක්ෂක පියවර',
        resumeBots: 'බොට් නැවත අරඹන්න',
        resetCount: 'ගණනය Reset කරන්න',
        adjustLimit: 'සීමාව සකසන්න',
        noLossMessage: 'අද පාඩු ගනුදෙනු වාර්තා වී නොමැත. සියලුම අවදානම් පාලන නීති සාමාන්‍යයෙන් ක්‍රියාත්මක වේ.',
        peakHour: 'වැඩිම පාඩු පැය',
        worstExit: 'විශාලතම තනි පාඩුව',
        simulatedNote: 'පරීක්ෂණ මාදිලිය: සැබෑ බොට් ඇණවුම් කිසිවක් පාඩුවෙන් අවසන් වී නොමැත.',
        tradesUnit: 'වාර',
        ofLoss: 'පාඩුවෙන්',
      };
    }
    return {
      title: 'Daily Loss Root-Cause Analysis',
      subtitle: 'Concise breakdown of why daily losses happened, which bots & pairs drove them, and what to adjust',
      trippedStatus: 'LIMIT TRIGGERED',
      warningStatus: 'ACTIVE LOSSES',
      healthyStatus: 'ALL CLEAR',
      realizedLoss: 'Realized Loss Today',
      lossLimit: 'Daily Loss Trigger',
      costDrag: 'Fees & Slippage Drag',
      primaryDriver: 'Primary Cause',
      rootCauses: 'Root-Cause Breakdown',
      impactedEntities: 'Highest Impact Exposure',
      byPair: 'Pairs',
      byBot: 'Bots',
      recentExits: 'Today’s Losing Exits',
      recommendations: 'Recommended Risk Adjustments',
      resumeBots: 'Resume All Bots',
      resetCount: 'Reset Count',
      adjustLimit: 'Adjust Limit',
      noLossMessage: 'No losing trades have been recorded today. Daily risk limits and automated guards remain clear.',
      peakHour: 'Peak Loss Window',
      worstExit: 'Largest Single Exit',
      simulatedNote: 'Triggered via Test Simulate Loss / manual counter — no real strategy order losses recorded.',
      tradesUnit: 'exits',
      ofLoss: 'of loss',
    };
  }, [language]);

  const primaryCauseLabel = report.causes[0]?.label || '—';
  const worstPairLabel = report.impactedPairs[0]?.label || '';
  const totalCostDrag = report.totalFeesUsd + report.totalSlippageUsd;
  const activeEntityList =
    entityTab === 'pairs' ? report.impactedPairs : report.impactedBots;

  return (
    <section
      id="daily-loss-analysis-panel"
      aria-label={labels.title}
      className={`rounded-xl border transition-colors bg-slate-900 ${
        report.isCircuitBreakerTripped
          ? 'border-red-500/50'
          : hasLosses
          ? 'border-amber-500/35'
          : 'border-slate-800'
      }`}
    >
      {/* Card Header */}
      <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`p-2 rounded-lg shrink-0 mt-0.5 ${
              report.isCircuitBreakerTripped
                ? 'bg-red-500/15 text-red-400'
                : hasLosses
                ? 'bg-amber-500/15 text-amber-400'
                : 'bg-emerald-500/10 text-emerald-400'
            }`}
          >
            {hasLosses ? (
              <BarChart3 className="w-5 h-5" />
            ) : (
              <ShieldCheck className="w-5 h-5" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-white tracking-tight">
                {labels.title}
              </h3>
              <span
                className={`text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
                  report.isCircuitBreakerTripped
                    ? 'bg-red-500/15 text-red-300 border-red-500/40'
                    : hasLosses
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                    : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                }`}
              >
                {report.isCircuitBreakerTripped
                  ? labels.trippedStatus
                  : hasLosses
                  ? labels.warningStatus
                  : labels.healthyStatus}
              </span>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                {report.analyzedMode} · {report.todayKey} UTC
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">{labels.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {report.isCircuitBreakerTripped && onResumeBots && (
            <button
              type="button"
              onClick={onResumeBots}
              className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{labels.resumeBots}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="px-2.5 py-1.5 bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 rounded-lg text-xs font-mono flex items-center gap-1 transition-colors cursor-pointer"
            aria-expanded={expanded}
          >
            <span>{expanded ? 'Hide' : 'Details'}</span>
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Headline Summary Row — always visible */}
      <div className="px-5 py-3.5 bg-slate-950/55 border-b border-slate-800/70">
        <div className="flex items-start gap-2.5">
          {hasLosses ? (
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                report.isCircuitBreakerTripped ? 'text-red-400' : 'text-amber-400'
              }`}
            />
          ) : (
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
          )}
          <div className="space-y-1 min-w-0">
            <p className="text-xs sm:text-[13px] font-medium text-slate-100 leading-relaxed">
              {hasLosses ? report.headline : labels.noLossMessage}
            </p>
            {(report.peakLossHourUtc || report.worstTrade) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-400 tabular-nums">
                {report.worstTrade && (
                  <span className="flex items-center gap-1">
                    <TrendingDown className="w-3 h-3 text-red-400" />
                    <span>
                      {labels.worstExit}:{' '}
                      <strong className="text-red-300">
                        -${report.worstTrade.lossUsd.toFixed(2)}
                      </strong>{' '}
                      ({report.worstTrade.symbol} · {report.worstTrade.causeLabel})
                    </span>
                  </span>
                )}
                {report.peakLossHourUtc && (
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-500" />
                    <span>
                      {labels.peakHour}:{' '}
                      <strong className="text-slate-200">
                        {report.peakLossHourUtc.hourLabel}
                      </strong>{' '}
                      (-${report.peakLossHourUtc.lossUsd.toFixed(2)})
                    </span>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {expanded && (
        <div className="p-5 space-y-5">
          {/* 4 Tabular KPI Cells */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-3.5">
              <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wide">
                {labels.realizedLoss}
              </div>
              <div
                className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                  report.totalRealizedLossUsd > 0 ? 'text-red-400' : 'text-emerald-400'
                }`}
              >
                {report.totalRealizedLossUsd > 0
                  ? `-$${report.totalRealizedLossUsd.toFixed(2)}`
                  : '$0.00'}
              </div>
              <div className="text-[11px] text-slate-500 font-mono mt-0.5 tabular-nums">
                {report.losingOrdersCount} {labels.tradesUnit}
              </div>
            </div>

            <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-3.5">
              <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wide">
                {labels.lossLimit}
              </div>
              <div
                className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                  report.isCircuitBreakerTripped
                    ? 'text-red-400'
                    : report.currentDayLosses > 0
                    ? 'text-amber-300'
                    : 'text-slate-200'
                }`}
              >
                {report.currentDayLosses} / {report.maxLossesPerDay}
              </div>
              <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                {report.isCircuitBreakerTripped
                  ? labels.trippedStatus
                  : `${Math.max(0, report.maxLossesPerDay - report.currentDayLosses)} left`}
              </div>
            </div>

            <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-3.5">
              <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wide">
                {labels.costDrag}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-amber-300 mt-1">
                ${totalCostDrag.toFixed(2)}
              </div>
              <div className="text-[11px] text-slate-500 font-mono mt-0.5 tabular-nums">
                {report.totalRealizedLossUsd > 0
                  ? `${report.feeAndSlippageSharePercent.toFixed(1)}% ${labels.ofLoss}`
                  : `Fees $${report.totalFeesUsd.toFixed(2)}`}
              </div>
            </div>

            <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-3.5">
              <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wide">
                {labels.primaryDriver}
              </div>
              <div className="text-sm font-bold text-white mt-1.5 truncate" title={primaryCauseLabel}>
                {primaryCauseLabel}
              </div>
              <div className="text-[11px] text-slate-400 font-mono mt-0.5 truncate">
                {worstPairLabel ? `Top Pair: ${worstPairLabel}` : report.analyzedMode}
              </div>
            </div>
          </div>

          {hasLosses && (
            <>
              {/* Root Causes + Impacted Pairs/Bots */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Left: Root Causes */}
                <div className="bg-slate-950/85 border border-slate-800 rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                    <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300">
                      {labels.rootCauses}
                    </h4>
                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {report.causes.length} factor(s)
                    </span>
                  </div>

                  <div className="space-y-3">
                    {report.causes.map((cause) => (
                      <div key={cause.category} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-100 truncate">
                            {cause.label}
                          </span>
                          <span className="font-mono tabular-nums text-slate-300 shrink-0">
                            {cause.count}x ·{' '}
                            <span className="text-red-300 font-bold">
                              {cause.totalLossUsd > 0
                                ? `-$${cause.totalLossUsd.toFixed(2)}`
                                : 'Test'}
                            </span>{' '}
                            <span className="text-slate-500">({cause.sharePercent.toFixed(0)}%)</span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${getCauseBarColor(cause.category)}`}
                            style={{ width: `${Math.max(6, Math.min(100, cause.sharePercent))}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug">
                          {cause.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right: Impacted Coins & Bots */}
                <div className="bg-slate-950/85 border border-slate-800 rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2 gap-2">
                    <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-cyan-400" />
                      <span>{labels.impactedEntities}</span>
                    </h4>
                    <div className="inline-flex bg-slate-900 border border-slate-800 rounded-md p-0.5">
                      <button
                        type="button"
                        onClick={() => setEntityTab('pairs')}
                        className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors cursor-pointer ${
                          entityTab === 'pairs'
                            ? 'bg-slate-800 text-white font-semibold'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {labels.byPair}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEntityTab('bots')}
                        className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors cursor-pointer ${
                          entityTab === 'bots'
                            ? 'bg-slate-800 text-white font-semibold'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {labels.byBot}
                      </button>
                    </div>
                  </div>

                  {activeEntityList.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400 leading-relaxed">
                      {labels.simulatedNote}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-800/70">
                      {activeEntityList.slice(0, 5).map((item) => (
                        <div
                          key={item.key}
                          className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-100 truncate">
                              {item.label}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {item.pair && entityTab === 'bots' ? `${item.pair} · ` : ''}
                              {item.strategy ? `${item.strategy} · ` : ''}
                              {item.count} {labels.tradesUnit}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="text-red-300 font-bold">
                              -${item.totalLossUsd.toFixed(2)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {item.sharePercent.toFixed(0)}%
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Recent Losing Exits Table */}
              {report.recentLossEvents.length > 0 && (
                <div className="bg-slate-950/85 border border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
                    <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300">
                      {labels.recentExits}
                    </h4>
                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                      Latest {report.recentLossEvents.length}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-800/70">
                    {report.recentLossEvents.map((ev) => (
                      <div
                        key={ev.orderId}
                        className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                              {formatUtcTime(ev.timestamp)}
                            </span>
                            <span className="font-bold text-slate-100">{ev.symbol}</span>
                            <span className="text-slate-400 truncate">{ev.botName}</span>
                            <span className="text-[10px] font-mono text-amber-300 bg-amber-500/10 border border-amber-500/25 px-1.5 py-0.5 rounded">
                              {ev.causeLabel}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 truncate" title={ev.reason}>
                            {ev.reason}
                          </p>
                        </div>

                        <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 sm:gap-0.5 font-mono tabular-nums shrink-0">
                          <span className="text-red-400 font-bold">
                            -${ev.lossUsd.toFixed(2)}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            Fee+Slip ${(ev.feeUsd + ev.slippageUsd).toFixed(2)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Actionable Recommendations */}
              {report.recommendations.length > 0 && (
                <div className="bg-slate-950/85 border border-slate-800 rounded-lg p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                    <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300">
                      {labels.recommendations}
                    </h4>
                    <div className="flex items-center gap-2">
                      {onOpenSettings && (
                        <button
                          type="button"
                          onClick={onOpenSettings}
                          className="text-[11px] font-mono text-slate-300 hover:text-white underline cursor-pointer"
                        >
                          {labels.adjustLimit}
                        </button>
                      )}
                      {onResetLosses && (
                        <button
                          type="button"
                          onClick={onResetLosses}
                          className="inline-flex items-center gap-1 text-[11px] font-mono text-cyan-400 hover:text-cyan-300 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{labels.resetCount}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {report.recommendations.map((rec) => (
                      <div
                        key={rec.id}
                        className="p-3 bg-slate-900 border border-slate-800 rounded-lg space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">
                            {rec.title}
                          </span>
                          <span
                            className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded uppercase ${
                              rec.priority === 'HIGH'
                                ? 'bg-red-500/15 text-red-300 border border-red-500/30'
                                : 'bg-cyan-500/10 text-cyan-300 border border-cyan-500/25'
                            }`}
                          >
                            {rec.priority}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                          {rec.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
};
