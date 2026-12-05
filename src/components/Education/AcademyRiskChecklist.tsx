import React, { useState } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  Circle,
  RotateCcw,
  AlertTriangle,
  MessageSquare,
} from 'lucide-react';
import { Language } from '../../services/languageService';
import {
  AcademyChecklistState,
  loadAcademyChecklist,
  PRE_TRADE_CHECKLIST_ITEMS,
  saveAcademyChecklist,
} from '../../services/academyStorageService';
import { pickLocalizedText } from '../../services/educationService';

interface AcademyRiskChecklistProps {
  language: Language;
  onAskTutor: (prompt: string) => void;
}

export const AcademyRiskChecklist: React.FC<AcademyRiskChecklistProps> = ({
  language,
  onAskTutor,
}) => {
  const [state, setState] = useState<AcademyChecklistState>(() => loadAcademyChecklist());

  const toggleItem = (id: string) => {
    setState((prev) => {
      const exists = prev.checkedIds.includes(id);
      const checkedIds = exists
        ? prev.checkedIds.filter((item) => item !== id)
        : [...prev.checkedIds, id];
      const next = { ...prev, checkedIds };
      saveAcademyChecklist(next);
      return next;
    });
  };

  const resetAll = () => {
    const next: AcademyChecklistState = {
      checkedIds: [],
      lastResetAt: new Date().toISOString(),
    };
    saveAcademyChecklist(next);
    setState(next);
  };

  const completedCount = state.checkedIds.length;
  const totalCount = PRE_TRADE_CHECKLIST_ITEMS.length;
  const allReady = completedCount === totalCount;

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Interactive Pre-Trade Checklist */}
      <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-mono text-slate-400">
              {language === 'ta'
                ? 'ஒவ்வொரு Trade எடுப்பதற்கு முன்னும் சரிபார்க்கவும்'
                : '6-Point Entry Verification · Prevent Emotional Losses'}
            </div>
            <h2 className="text-lg font-bold text-white mt-0.5">
              {language === 'ta' ? 'Pre-Trade Safety Checklist' : 'Pre-Trade Risk Checklist'}
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`text-xs font-mono font-bold tabular-nums ${
                allReady ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {completedCount} / {totalCount} READY
            </span>
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-300 hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{language === 'ta' ? 'மீட்டமை' : 'Reset'}</span>
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          {PRE_TRADE_CHECKLIST_ITEMS.map((item) => {
            const checked = state.checkedIds.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleItem(item.id)}
                className={`w-full text-left p-3.5 rounded-xl border flex items-start gap-3 transition-colors cursor-pointer ${
                  checked
                    ? 'bg-emerald-500/10 border-emerald-500/40'
                    : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {checked ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-500" />
                  )}
                </div>
                <div className="space-y-0.5">
                  <div className="text-xs sm:text-sm font-bold text-white">
                    {pickLocalizedText(item.title, language)}
                  </div>
                  <div className="text-xs text-slate-400 leading-relaxed">
                    {pickLocalizedText(item.detail, language)}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div
          className={`rounded-xl p-3.5 border flex items-center gap-2.5 text-xs ${
            allReady
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : 'bg-slate-950 border-slate-800 text-slate-300'
          }`}
        >
          <ShieldCheck
            className={`w-4 h-4 shrink-0 ${allReady ? 'text-emerald-400' : 'text-slate-400'}`}
          />
          <span>
            {allReady
              ? language === 'ta'
                ? 'அனைத்து 6 விதிகளும் சரி! இப்போது கட்டுப்பாட்டுடன் Trade தொடங்கலாம்.'
                : 'All 6 safety conditions verified. Safe to execute within your risk cap.'
              : language === 'ta'
              ? 'அவசரப்பட வேண்டாம் — அனைத்து 6 விதிகளையும் Tick செய்த பிறகே Trade செய்யவும்.'
              : 'Complete every check above before opening any Futures, Spot, MT5, or Binary trade.'}
          </span>
        </div>
      </div>

      {/* Why "Start Profit -> End Loss" & "9 Wins / 6 Losses" Happens */}
      <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-bold text-white">
                {language === 'ta'
                  ? 'ஏன் 9 Win, 6 Loss இருந்தாலும் மொத்த கணக்கு Loss ஆகிறது?'
                  : 'Why 9 Wins & 6 Losses Can Still Lose Money'}
              </h3>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                {language === 'ta'
                  ? 'லாபம் வரும்போது சீக்கிரம் மூடிவிட்டு, நஷ்டம் வரும்போது Stop-Loss இல்லாமல் காத்திருப்பதே முக்கிய காரணம்.'
                  : 'Taking small quick wins while letting 6 losing trades run without strict SL + TP1 breakeven flips net PnL negative.'}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto bg-slate-950 border border-slate-800 rounded-xl">
            <table className="w-full text-xs font-mono">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 text-left">
                  <th className="p-3">Scenario (15 Trades)</th>
                  <th className="p-3 text-right">Avg Win</th>
                  <th className="p-3 text-right">Avg Loss</th>
                  <th className="p-3 text-right">Net Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 tabular-nums">
                <tr>
                  <td className="p-3 text-rose-300">9W / 6L (No SL)</td>
                  <td className="p-3 text-right text-emerald-400">+$8</td>
                  <td className="p-3 text-right text-rose-400">-$25</td>
                  <td className="p-3 text-right font-bold text-rose-400">-$78</td>
                </tr>
                <tr>
                  <td className="p-3 text-emerald-300">9W / 6L (TP1+SL)</td>
                  <td className="p-3 text-right text-emerald-400">+$18</td>
                  <td className="p-3 text-right text-rose-400">-$10</td>
                  <td className="p-3 text-right font-bold text-emerald-400">+$102</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2 text-xs text-slate-300 leading-relaxed">
            <div className="font-mono font-bold text-cyan-300">
              {language === 'ta' ? 'Start Profit → End Loss தீர்வு:' : 'Stop "Start Profit → End Loss":'}
            </div>
            <p>
              {language === 'ta'
                ? '1. TP1 அடித்தவுடன் 40% லாபத்தை Book செய்யவும். 2. உடனே Stop-Loss-ஐ Entry விலைக்கு (Breakeven) நகர்த்தவும். 3. TP2 & TP3 வரை Trailing SL மூலம் லாபத்தைத் தொடரவும்.'
                : '1. Close 40% at TP1. 2. Move Stop-Loss immediately to Entry (Breakeven). 3. Trail TP2 & TP3 risk-free so winning trades never turn red.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            onAskTutor(
              language === 'ta'
                ? 'எனக்கு 9 Win மற்றும் 6 Loss வருகிறது, ஆனால் மொத்தமாக Loss தான் அதிகம் உள்ளது. Start Profit -> End Loss பிரச்சனையை சரி செய்ய எனக்கு ஒரு Step-by-Step TP1/TP2/TP3 & SL திட்டம் கொடுங்கள்.'
                : 'I have 9 wins and 6 losses, yet net PnL is negative because trades start in profit and end in loss. Give me a concrete TP1/TP2/TP3 + Breakeven Stop-Loss recovery plan.'
            )
          }
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>
            {language === 'ta'
              ? 'என் Win/Loss ரிஸ்க் திட்டத்தை AI Tutor-இடம் கேள்'
              : 'Get Personal Risk Recovery Plan in AI Tutor'}
          </span>
        </button>
      </div>
    </section>
  );
};
