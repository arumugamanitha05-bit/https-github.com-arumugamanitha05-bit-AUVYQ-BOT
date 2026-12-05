import React, { useMemo } from 'react';
import {
  Activity,
  Brain,
  ChevronRight,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Unlock,
} from 'lucide-react';
import {
  CryptoNewsItem,
  CryptoTicker,
  DailyLossProtection,
  EmotionalFilterConfig,
  EmotionalFilterSensitivity,
} from '../../types/trading';
import {
  assessMarketPanicState,
  normalizeEmotionalFilterConfig,
} from '../../services/emotionalFilterService';
import { Language } from '../../services/languageService';

interface EmotionalFilterCardProps {
  tickers: CryptoTicker[];
  news?: CryptoNewsItem[];
  protection?: DailyLossProtection;
  config?: EmotionalFilterConfig;
  language?: Language;
  onUpdateConfig: (patch: Partial<EmotionalFilterConfig>) => void;
}

function getLevelColors(
  level: 'CALM' | 'CAUTION' | 'PANIC' | 'EXTREME_PANIC',
  enabled: boolean
): {
  border: string;
  badge: string;
  score: string;
  bar: string;
} {
  if (!enabled) {
    return {
      border: 'border-slate-800',
      badge: 'bg-slate-800 text-slate-400 border-slate-700',
      score: 'text-slate-400',
      bar: 'bg-slate-600',
    };
  }
  switch (level) {
    case 'EXTREME_PANIC':
      return {
        border: 'border-red-500/55',
        badge: 'bg-red-500/15 text-red-300 border-red-500/40',
        score: 'text-red-400',
        bar: 'bg-red-500',
      };
    case 'PANIC':
      return {
        border: 'border-amber-500/50',
        badge: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
        score: 'text-amber-400',
        bar: 'bg-amber-500',
      };
    case 'CAUTION':
      return {
        border: 'border-yellow-500/35',
        badge: 'bg-yellow-500/10 text-yellow-300 border-yellow-500/30',
        score: 'text-yellow-300',
        bar: 'bg-yellow-400',
      };
    default:
      return {
        border: 'border-slate-800',
        badge: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
        score: 'text-emerald-400',
        bar: 'bg-emerald-500',
      };
  }
}

export const EmotionalFilterCard: React.FC<EmotionalFilterCardProps> = ({
  tickers,
  news = [],
  protection,
  config: rawConfig,
  language = 'en',
  onUpdateConfig,
}) => {
  const config = useMemo(
    () => normalizeEmotionalFilterConfig(rawConfig),
    [rawConfig]
  );

  const assessment = useMemo(
    () =>
      assessMarketPanicState({
        tickers,
        news,
        currentDayLosses: protection?.currentDayLosses ?? 0,
        maxLossesPerDay: protection?.maxLossesPerDay ?? 3,
        config,
        language,
      }),
    [tickers, news, protection?.currentDayLosses, protection?.maxLossesPerDay, config, language]
  );

  const colors = getLevelColors(assessment.level, config.enabled);

  const labels = useMemo(() => {
    if (language === 'ta') {
      return {
        title: 'AI எமோஷனல் பில்டர் & சந்தை பீதி பாதுகாப்பு',
        subtitle:
          'சந்தையில் கடுமையான சரிவு அல்லது பீதி (Panic) ஏற்படும்போது தானாகவே புதிய Buy-களைத் தடுத்து Stop-Loss-ஐ இறுக்கும் ஏஐ மோட்',
        enabled: 'AI பில்டர்:',
        panicIndex: 'சந்தை பீதி குறியீடு (Panic Index)',
        sensitivity: 'பாதுகாப்பு உணர்திறன் (Sensitivity)',
        driversTitle: 'நேரடி சந்தை பீதி குறிகாட்டிகள்',
        rulesTitle: 'தானியங்கி பாதுகாப்பு விதிகள்',
        blockEntries: 'பீதியில் புதிய Buy/Long Entry தடுப்பு',
        tightenSl: 'Panic-இல் Stop-Loss தானாக இறுக்கு',
        pauseFutures: 'Extreme Panic-இல் Futures பாட்களை நிறுத்து',
        telegramAlert: 'Panic நிலைக்கு Telegram எச்சரிக்கை',
        overrideBtn: '30 நிமிடம் Override செய்',
        rearmBtn: 'பாதுகாப்பை உடனே இயக்கு',
        strict: 'கடுமை (50+)',
        balanced: 'சமநிலை (60+)',
        conservative: 'மிதம் (70+)',
      };
    }
    if (language === 'si') {
      return {
        title: 'AI හැඟීම් පෙරහන සහ වෙළඳපොළ භීතිකා ආරක්ෂාව',
        subtitle:
          'වෙළඳපොළ භීතිකා (Panic) අවස්ථාවලදී ස්වයංක්‍රීයව නව ඇතුළත්වීම් නවතා අමතර ආරක්ෂාව සපයන AI මාදිලිය',
        enabled: 'AI පෙරහන:',
        panicIndex: 'වෙළඳපොළ භීතිකා දර්ශකය',
        sensitivity: 'සංවේදීතාවය',
        driversTitle: 'සජීවී වෙළඳපොළ දත්ත සංඥා',
        rulesTitle: 'ස්වයංක්‍රීය ආරක්ෂක නීති',
        blockEntries: 'Panic හිදී නව Buy/Long අවහිර කරන්න',
        tightenSl: 'Panic හිදී Stop-Loss දැඩි කරන්න',
        pauseFutures: 'Extreme Panic හිදී Futures නවතන්න',
        telegramAlert: 'Panic Telegram අනතුරු ඇඟවීම්',
        overrideBtn: 'මිනිත්තු 30ක් Override කරන්න',
        rearmBtn: 'නැවත සක්‍රීය කරන්න',
        strict: 'දැඩි (50+)',
        balanced: 'සමබර (60+)',
        conservative: 'මධ්‍යස්ථ (70+)',
      };
    }
    return {
      title: 'AI Emotional Filter & Market Panic Guard',
      subtitle:
        'Detects real-time crypto sell-off panic across BTC, market breadth, volatility & news — automatically shields entries and tightens Stop-Loss',
      enabled: 'AI Filter:',
      panicIndex: 'Live Panic Index',
      sensitivity: 'Trigger Sensitivity',
      driversTitle: 'Real-Time Panic Signals',
      rulesTitle: 'Automated Defense Actions',
      blockEntries: 'Block New Buy / Long Entries in Panic',
      tightenSl: 'Auto-Tighten Stop-Loss Caps in Panic',
      pauseFutures: 'Pause Futures Bots in Extreme Panic',
      telegramAlert: 'Dispatch Telegram Alert on Panic',
      overrideBtn: '30m Manual Override',
      rearmBtn: 'Re-Arm Filter',
      strict: 'Strict (50+)',
      balanced: 'Balanced (60+)',
      conservative: 'Conservative (70+)',
    };
  }, [language]);

  const sensitivities: Array<{ id: EmotionalFilterSensitivity; label: string }> = [
    { id: 'CONSERVATIVE', label: labels.conservative },
    { id: 'BALANCED', label: labels.balanced },
    { id: 'STRICT', label: labels.strict },
  ];

  const ruleToggles: Array<{
    key: keyof Pick<
      EmotionalFilterConfig,
      | 'blockNewEntriesInPanic'
      | 'autoTightenStopLossInPanic'
      | 'pauseFuturesInExtremePanic'
      | 'telegramPanicAlertEnabled'
    >;
    label: string;
    checked: boolean;
  }> = [
    {
      key: 'blockNewEntriesInPanic',
      label: labels.blockEntries,
      checked: config.blockNewEntriesInPanic,
    },
    {
      key: 'autoTightenStopLossInPanic',
      label: labels.tightenSl,
      checked: config.autoTightenStopLossInPanic,
    },
    {
      key: 'pauseFuturesInExtremePanic',
      label: labels.pauseFutures,
      checked: config.pauseFuturesInExtremePanic,
    },
    {
      key: 'telegramPanicAlertEnabled',
      label: labels.telegramAlert,
      checked: config.telegramPanicAlertEnabled,
    },
  ];

  return (
    <section
      id="emotional-filter-panel"
      aria-label={labels.title}
      className={`bg-slate-900 border ${colors.border} rounded-xl transition-colors`}
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`p-2 rounded-lg shrink-0 mt-0.5 ${
              assessment.isProtectionActive
                ? 'bg-amber-500/15 text-amber-400'
                : config.enabled
                ? 'bg-cyan-500/10 text-cyan-400'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            <Brain className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-white tracking-tight">
                {labels.title}
              </h3>
              <span
                className={`text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded border tabular-nums ${colors.badge}`}
              >
                {assessment.level.replace('_', ' ')} · {assessment.panicScore}/100
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">{labels.subtitle}</p>
          </div>
        </div>

        {/* Enable Switch */}
        <div className="flex items-center gap-2 bg-slate-950/90 px-3 py-1.5 rounded-lg border border-slate-800 shrink-0">
          <span className="text-xs text-slate-300 font-medium">{labels.enabled}</span>
          <button
            type="button"
            onClick={() => onUpdateConfig({ enabled: !config.enabled })}
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
              config.enabled ? 'bg-emerald-500' : 'bg-slate-700'
            }`}
            aria-pressed={config.enabled}
          >
            <span
              className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                config.enabled ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Live Status & Diagnosis */}
      <div className="px-5 py-3.5 bg-slate-950/55 border-b border-slate-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          {assessment.isProtectionActive ? (
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0">
            <p className="text-xs sm:text-[13px] font-semibold text-slate-100">
              {assessment.headline}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {assessment.actionSummary}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {assessment.isManualOverrideActive ? (
            <button
              type="button"
              onClick={() => onUpdateConfig({ manualPanicOverrideUntil: undefined })}
              className="px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 rounded-lg text-[11px] font-mono font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{labels.rearmBtn}</span>
            </button>
          ) : assessment.isProtectionActive ? (
            <button
              type="button"
              onClick={() =>
                onUpdateConfig({ manualPanicOverrideUntil: Date.now() + 30 * 60_000 })
              }
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded-lg text-[11px] font-mono font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Unlock className="w-3.5 h-3.5 text-amber-400" />
              <span>{labels.overrideBtn}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Body Grid */}
      <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left: Panic Meter + Real Market Drivers */}
        <div className="bg-slate-950/85 border border-slate-800 rounded-lg p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
                {labels.panicIndex}
              </span>
              <div className="flex items-baseline gap-2 mt-0.5 tabular-nums">
                <span className={`text-2xl font-black font-mono ${colors.score}`}>
                  {assessment.panicScore}
                </span>
                <span className="text-xs font-mono text-slate-500">/ 100</span>
              </div>
            </div>
            <Activity className="w-4 h-4 text-slate-500" />
          </div>

          <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${colors.bar}`}
              style={{ width: `${Math.max(4, assessment.panicScore)}%` }}
            />
          </div>

          <div className="pt-1 border-t border-slate-800/80 space-y-2.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
              {labels.driversTitle}
            </span>
            {assessment.drivers.map((drv) => {
              const pct = drv.maxPoints > 0 ? (drv.points / drv.maxPoints) * 100 : 0;
              return (
                <div key={drv.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="text-slate-200 font-medium truncate">
                      {drv.label}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                      {drv.valueLabel} ·{' '}
                      <strong
                        className={
                          drv.severity === 'CRITICAL'
                            ? 'text-red-300'
                            : drv.severity === 'ELEVATED'
                            ? 'text-amber-300'
                            : 'text-slate-300'
                        }
                      >
                        {drv.points.toFixed(1)}/{drv.maxPoints}
                      </strong>
                    </span>
                  </div>
                  <div className="h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        drv.severity === 'CRITICAL'
                          ? 'bg-red-500'
                          : drv.severity === 'ELEVATED'
                          ? 'bg-amber-400'
                          : 'bg-cyan-500'
                      }`}
                      style={{ width: `${Math.max(3, Math.min(100, pct))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Sensitivity + Automated Rules */}
        <div className="bg-slate-950/85 border border-slate-800 rounded-lg p-4 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-cyan-400" />
                <span>{labels.sensitivity}</span>
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {sensitivities.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateConfig({ sensitivity: opt.id })}
                  className={`py-2 px-2 text-[11px] font-mono font-bold rounded-lg border transition-colors cursor-pointer ${
                    config.sensitivity === opt.id
                      ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/60'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800/80 space-y-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
              {labels.rulesTitle}
            </span>
            <div className="divide-y divide-slate-800/70">
              {ruleToggles.map((rule) => (
                <label
                  key={rule.key}
                  className="py-2.5 first:pt-1 last:pb-0 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <span className="text-xs text-slate-200 flex items-center gap-1.5">
                    <ChevronRight className="w-3 h-3 text-slate-500 shrink-0" />
                    <span>{rule.label}</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={rule.checked}
                    onChange={(e) =>
                      onUpdateConfig({ [rule.key]: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-0 cursor-pointer shrink-0"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
