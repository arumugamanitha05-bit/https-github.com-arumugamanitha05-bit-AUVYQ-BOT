import React from 'react';
import { 
  ShieldAlert, 
  AlertTriangle, 
  RotateCcw, 
  CheckCircle2, 
  Pause, 
  Play, 
  Sliders, 
  Zap, 
  Activity,
  Hand
} from 'lucide-react';
import { DailyLossProtection } from '../../types/trading';

interface DailyLossCircuitBreakerCardProps {
  protection: DailyLossProtection;
  runningBotsCount: number;
  onUpdateProtection: (updated: Partial<DailyLossProtection>) => void;
  onResetLosses: () => void;
  onSimulateLoss: () => void;
  onResumeBots: () => void;
}

export const DailyLossCircuitBreakerCard: React.FC<DailyLossCircuitBreakerCardProps> = ({
  protection,
  runningBotsCount,
  onUpdateProtection,
  onResetLosses,
  onSimulateLoss,
  onResumeBots,
}) => {
  const isTripped = protection.isCircuitBreakerTripped;
  const currentLosses = protection.currentDayLosses;
  const maxLosses = protection.maxLossesPerDay || 3;

  return (
    <div className={`relative overflow-hidden rounded-xl border transition-all ${
      isTripped 
        ? 'bg-gradient-to-br from-red-950/70 via-slate-900 to-slate-950 border-red-500/80 shadow-2xl shadow-red-950/50' 
        : 'bg-slate-900/90 border-slate-800 hover:border-slate-700 shadow-md'
    }`}>
      
      {/* Glow highlight for tripped state */}
      {isTripped && (
        <div className="absolute -top-12 -right-12 w-48 h-48 bg-red-500/20 rounded-full blur-3xl pointer-events-none animate-pulse" />
      )}

      <div className="p-5 space-y-4">
        
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div className="flex items-center gap-2.5">
            <div className={`p-2 rounded-lg ${isTripped ? 'bg-red-500/20 text-red-400 animate-bounce' : 'bg-emerald-500/10 text-emerald-400'}`}>
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white tracking-wide flex items-center gap-1.5">
                  <span>Daily Loss Auto-Pause Circuit Breaker</span>
                  <span className="text-base">🫷</span>
                </h3>
                <span className={`px-2 py-0.5 text-[10px] font-mono font-bold rounded-full uppercase tracking-wider ${
                  isTripped 
                    ? 'bg-red-500 text-slate-950 animate-pulse' 
                    : protection.enabled 
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
                      : 'bg-slate-800 text-slate-400'
                }`}>
                  {isTripped ? 'TRIPPED & PAUSED 🫷' : protection.enabled ? 'ACTIVE PROTECTION' : 'DISABLED'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Automatically halts bots on 2–5 daily losses or max daily % equity drop — auto-renews &amp; resumes daily at 00:00
              </p>
            </div>
          </div>

          {/* Quick Enable Toggle */}
          <div className="flex items-center gap-2 bg-slate-950/80 px-3 py-1.5 rounded-lg border border-slate-800">
            <span className="text-xs text-slate-300 font-medium">Protection:</span>
            <button
              onClick={() => onUpdateProtection({ enabled: !protection.enabled })}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                protection.enabled ? 'bg-emerald-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                  protection.enabled ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Status Callout if Tripped */}
        {isTripped && (
          <div className="p-3.5 bg-red-950/80 border border-red-500/70 rounded-xl flex items-center justify-between gap-3 text-red-200 text-xs">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl">🫷</span>
              <div>
                <span className="font-extrabold text-white block">
                  CIRCUIT BREAKER TRIGGERED: {currentLosses} DAILY LOSSES REACHED!
                </span>
                <span className="text-[11px] text-red-300">
                  All active strategy bots have been automatically paused. Take a break to prevent revenge trading.
                </span>
              </div>
            </div>
            <button
              onClick={onResumeBots}
              className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold rounded-lg shadow-lg flex items-center gap-1.5 whitespace-nowrap transition-all"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Resume All Bots</span>
            </button>
          </div>
        )}

        {/* Meter & Controls Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          
          {/* Card 1: Today's Loss Gauge */}
          <div className="p-3.5 bg-slate-950/90 border border-slate-800 rounded-lg space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono text-slate-400 uppercase">Today's Loss Count</span>
              <span className="text-[10px] text-slate-500 font-mono">Date: {protection.lastLossDate}</span>
            </div>
            
            <div className="flex items-baseline gap-2">
              <span className={`text-2xl font-black font-mono tabular-nums ${
                currentLosses >= maxLosses ? 'text-red-400' : currentLosses > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}>
                {currentLosses}
              </span>
              <span className="text-xs text-slate-500 font-mono">/ {maxLosses} Max Losses</span>
              {currentLosses >= maxLosses && (
                <span className="text-[11px] font-bold text-red-400 font-mono ml-auto">LIMIT HIT</span>
              )}
            </div>

            {/* Visual Segments / Dots */}
            <div className="flex items-center gap-1.5 pt-1">
              {Array.from({ length: maxLosses }).map((_, idx) => {
                const isFilled = idx < currentLosses;
                const isLast = idx === maxLosses - 1;
                return (
                  <div
                    key={idx}
                    className={`h-2.5 flex-1 rounded-sm transition-all flex items-center justify-center ${
                      isFilled
                        ? isLast 
                          ? 'bg-red-500 shadow-sm shadow-red-500' 
                          : 'bg-amber-500'
                        : 'bg-slate-800'
                    }`}
                    title={`Loss #${idx + 1}`}
                  />
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[10px] text-slate-400 font-mono">
                {currentLosses === 0 
                  ? '🟢 Zero losses today' 
                  : currentLosses < maxLosses 
                    ? `⚠️ ${maxLosses - currentLosses} loss remaining before pause` 
                    : '🛑 Daily limit reached'}
              </span>
              <button
                onClick={onResetLosses}
                className="text-[10px] text-cyan-400 hover:text-cyan-300 font-mono flex items-center gap-1 transition-colors"
                title="Reset counter for today"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Count</span>
              </button>
            </div>
          </div>

          {/* Card 2: Preset Limit Selector (2 or 3 Losses) */}
          <div className="p-3.5 bg-slate-950/90 border border-slate-800 rounded-lg space-y-2">
            <span className="text-[11px] font-mono text-slate-400 uppercase block">Daily Loss Threshold</span>
            
            <div className="flex items-center gap-1.5">
              {[2, 3, 4, 5].map((count) => (
                <button
                  key={count}
                  onClick={() => onUpdateProtection({ maxLossesPerDay: count, consecutiveLossLimit: count })}
                  className={`flex-1 py-1.5 px-2 text-xs font-mono font-bold rounded-lg border transition-all ${
                    maxLosses === count
                      ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/60 shadow-sm'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {count} Losses
                </button>
              ))}
            </div>

            <div className="text-[11px] text-slate-400 pt-1 leading-relaxed">
              {maxLosses === 2 ? (
                <span className="text-amber-400 font-mono">🛡️ Strict Mode: Pauses after 2 consecutive or daily losses.</span>
              ) : maxLosses === 3 ? (
                <span className="text-emerald-400 font-mono">⚖️ Recommended: Pauses after 3 daily losses (Standard Rule).</span>
              ) : (
                <span className="text-slate-400 font-mono">🎯 Custom threshold: {maxLosses} losses allowed per day.</span>
              )}
            </div>
          </div>

          {/* Card 3: Auto-Pause Action & Test Trigger */}
          <div className="p-3.5 bg-slate-950/90 border border-slate-800 rounded-lg space-y-2 flex flex-col justify-between">
            <div>
              <span className="text-[11px] font-mono text-slate-400 uppercase block mb-1">Bot Action When Tripped</span>
              <div className="flex items-center gap-2">
                <span className="text-xs text-white font-semibold flex items-center gap-1.5">
                  <Pause className="w-3.5 h-3.5 text-amber-400" />
                  <span>Auto-Pause All Active Bots ({runningBotsCount})</span>
                </span>
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Halts all grid loops, cancels pending fills, and logs circuit-breaker event
              </p>
            </div>

            <div className="pt-2 border-t border-slate-900 flex items-center justify-between gap-2">
              <button
                onClick={onSimulateLoss}
                className="flex-1 py-1 px-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-mono rounded border border-slate-700 transition-colors flex items-center justify-center gap-1"
                title="Simulate a loss trade to test the auto-pause function"
              >
                <Zap className="w-3 h-3 text-amber-400" />
                <span>Test Simulate Loss</span>
              </button>
              {isTripped && (
                <button
                  onClick={onResetLosses}
                  className="py-1 px-2.5 bg-red-950/60 hover:bg-red-900 text-red-300 text-[11px] font-mono rounded border border-red-800 transition-colors"
                >
                  Clear Trip
                </button>
              )}
            </div>
          </div>

        </div>

      </div>

    </div>
  );
};
