import React from 'react';
import { BarChart3, Play, Sliders } from 'lucide-react';
import { DailyLossProtection } from '../../types/trading';
import { Language } from '../../services/languageService';

interface CircuitBreakerAlertBannerProps {
  protection: DailyLossProtection;
  onResumeBots: () => void;
  onOpenSettings?: () => void;
  onViewLossAnalysis?: () => void;
  language?: Language;
}

export const CircuitBreakerAlertBanner: React.FC<CircuitBreakerAlertBannerProps> = ({
  protection,
  onResumeBots,
  onOpenSettings,
  onViewLossAnalysis,
  language = 'en',
}) => {
  if (!protection.isCircuitBreakerTripped) return null;

  const analysisLabel =
    language === 'ta'
      ? 'நஷ்ட அறிக்கை'
      : language === 'si'
      ? 'පාඩු වාර්තාව'
      : 'Loss Analysis';

  return (
    <div className="relative overflow-hidden bg-gradient-to-r from-red-950 via-slate-900 to-red-950 border-y sm:border sm:rounded-xl border-red-500/80 p-4 sm:p-5 shadow-2xl shadow-red-950/60 mb-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 bg-red-500/20 text-red-400 rounded-xl border border-red-500/40 mt-0.5 sm:mt-0">
            <span className="text-2xl">🫷</span>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 bg-red-500 text-slate-950 text-[10px] font-mono font-extrabold rounded tracking-wider uppercase">
                CIRCUIT BREAKER TRIGGERED
              </span>
              <span className="text-xs font-mono text-red-400 font-bold tabular-nums">
                {protection.currentDayLosses} / {protection.maxLossesPerDay} Daily Losses Hit
              </span>
            </div>
            <h3 className="text-base font-extrabold text-white mt-1">
              Bot Trader Automatically Paused for Today
            </h3>
            <p className="text-xs text-red-200/90 mt-0.5 max-w-2xl leading-relaxed">
              Your Daily Loss Protection rule stopped all running bots to prevent emotional revenge trading and protect your capital after reaching {protection.maxLossesPerDay} losses today.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {onViewLossAnalysis && (
            <button
              type="button"
              onClick={onViewLossAnalysis}
              className="flex-1 sm:flex-none px-3.5 py-2 bg-slate-950 hover:bg-slate-800 text-amber-300 hover:text-amber-200 text-xs font-mono font-semibold rounded-lg border border-amber-500/40 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>{analysisLabel}</span>
            </button>
          )}

          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex-1 sm:flex-none px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-mono font-semibold rounded-lg border border-slate-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-cyan-400" />
              <span>Adjust Limit</span>
            </button>
          )}

          <button
            type="button"
            onClick={onResumeBots}
            className="flex-1 sm:flex-none px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-mono font-bold rounded-lg shadow-lg shadow-emerald-950/50 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Resume All Bots</span>
          </button>
        </div>

      </div>
    </div>
  );
};

