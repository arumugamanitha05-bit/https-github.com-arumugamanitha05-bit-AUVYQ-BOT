import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Lock,
  MessageSquare,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { CryptoTicker } from '../../types/trading';
import { Language } from '../../services/languageService';
import { pickLocalizedText } from '../../services/educationService';
import {
  EducationalSetupInput,
  evaluateEducationalSetup,
  filterSmartSkills,
  loadSmartSkillsProgress,
  saveSmartSkillsProgress,
  SetupRegime,
  SMART_SKILL_DOMAINS,
  SMART_TRADING_SKILLS,
  SmartSkillDomain,
  SmartSkillsProgressState,
  SmartTradingSkill,
} from '../../services/smartTradingIntelligenceService';
import { SkillDiagramSvg } from './SkillDiagramSvg';

interface AcademySmartIntelligenceProps {
  language: Language;
  tickers?: CryptoTicker[];
  onAskTutor: (prompt: string) => void;
}

type IntelligenceViewMode = 'skills' | 'sandbox';

export const AcademySmartIntelligence: React.FC<AcademySmartIntelligenceProps> = ({
  language,
  tickers = [],
  onAskTutor,
}) => {
  const [viewMode, setViewMode] = useState<IntelligenceViewMode>('skills');
  const [progress, setProgress] = useState<SmartSkillsProgressState>(() =>
    loadSmartSkillsProgress()
  );

  // Selected Skill for Deep-Dive Diagram + Explanation + Example Inspector
  const [selectedSkillNumber, setSelectedSkillNumber] = useState<number>(1);
  const inspectorRef = useRef<HTMLElement | null>(null);

  // Interactive Read-Only Setup Evaluator State (Zero real-money/bot execution)
  const [simInput, setSimInput] = useState<EducationalSetupInput>({
    track: progress.lastTrack || 'SPOT_PAPER',
    regime: 'TRENDING_UP',
    direction: 'LONG',
    higherTimeframeAligned: true,
    riskPercent: 1.0,
    rewardToRisk: 2.0,
    stopLossDefined: true,
    hasMacroNewsWithin30m: false,
    consecutiveLossesToday: 0,
    spreadAndFeeVerified: true,
  });

  // 60-Skill Library Filter State
  const [domainFilter, setDomainFilter] = useState<SmartSkillDomain | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const evaluation = useMemo(() => evaluateEducationalSetup(simInput), [simInput]);

  const filteredSkills = useMemo(
    () =>
      filterSmartSkills(SMART_TRADING_SKILLS, {
        domain: domainFilter,
        query: searchQuery,
        language,
      }),
    [domainFilter, searchQuery, language]
  );

  const selectedSkill: SmartTradingSkill = useMemo(() => {
    return (
      SMART_TRADING_SKILLS.find((s) => s.number === selectedSkillNumber) ||
      SMART_TRADING_SKILLS[0]
    );
  }, [selectedSkillNumber]);

  const toggleSkillMastered = (skillId: string) => {
    setProgress((prev) => {
      const exists = prev.masteredSkillIds.includes(skillId);
      const masteredSkillIds = exists
        ? prev.masteredSkillIds.filter((id) => id !== skillId)
        : [...prev.masteredSkillIds, skillId];
      const next: SmartSkillsProgressState = {
        ...prev,
        masteredSkillIds,
        lastUpdatedAt: new Date().toISOString(),
      };
      saveSmartSkillsProgress(next);
      return next;
    });
  };

  const handleTrackSwitch = (track: 'SPOT_PAPER' | 'FUTURES_PAPER') => {
    setSimInput((prev) => ({
      ...prev,
      track,
      direction: track === 'SPOT_PAPER' ? 'LONG' : prev.direction,
    }));
    setProgress((prev) => {
      const next: SmartSkillsProgressState = {
        ...prev,
        lastTrack: track,
        lastUpdatedAt: new Date().toISOString(),
      };
      saveSmartSkillsProgress(next);
      return next;
    });
  };

  const handleInspectSkill = (num: number) => {
    setSelectedSkillNumber(num);
    setViewMode('skills');
    inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const resetEvaluator = () => {
    setSimInput({
      track: 'SPOT_PAPER',
      regime: 'TRENDING_UP',
      direction: 'LONG',
      higherTimeframeAligned: true,
      riskPercent: 1.0,
      rewardToRisk: 2.0,
      stopLossDefined: true,
      hasMacroNewsWithin30m: false,
      consecutiveLossesToday: 0,
      spreadAndFeeVerified: true,
    });
  };

  const masteredCount = progress.masteredSkillIds.length;
  const totalSkills = SMART_TRADING_SKILLS.length;
  const masteryPercent = Math.round((masteredCount / totalSkills) * 100);
  const selectedIsMastered = progress.masteredSkillIds.includes(selectedSkill.id);
  const selectedNumLabel = String(selectedSkill.number).padStart(2, '0');

  return (
    <div className="space-y-6">
      {/* Header & Read-Only Safety Boundary */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400">
              <span className="text-cyan-400 font-semibold">
                AUVYQ SMART TRADING INTELLIGENCE
              </span>
              <span aria-hidden="true">·</span>
              <span>6 Categories × 10 Skills = 60</span>
              <span aria-hidden="true">·</span>
              <span>{language === 'ta' ? 'விளக்கம் + படம் + உதாரணம்' : 'Explanations · Diagrams · Examples'}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
              {language === 'ta'
                ? '60 வர்த்தகத் திறன்கள் — முழு விளக்கங்கள், விளக்கப் படங்கள் & உதாரணங்கள்'
                : '60 Professional Trading Skills — Explanations, Visual Diagrams & Examples'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {language === 'ta'
                ? '100% Read-Only கல்விப் பகுதி: ஏற்கனவே உள்ள Strategies, Bots, Orders, Wallets, LocalStorage தரவுகளில் எந்த மாற்றமும் இல்லை; Spot Paper மற்றும் Futures Paper முற்றிலும் தனித்தனியாகப் பிரிக்கப்பட்டுள்ளன.'
                : '100% Read-Only educational study: Zero changes to strategies, bots, orders, wallets, or existing localStorage; Spot Paper and Futures Paper remain strictly separated.'}
            </p>
          </div>

          <div className="flex items-center gap-5 bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 shrink-0">
            <div>
              <div className="text-[11px] font-mono text-slate-400">
                {language === 'ta' ? 'கற்ற திறன்கள்' : 'Skills Studied'}
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-white">
                {masteredCount} / {totalSkills}
              </div>
            </div>
            <div className="h-8 w-px bg-slate-800" aria-hidden="true" />
            <div className="min-w-[110px]">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-1">
                <span>{language === 'ta' ? 'தேர்ச்சி' : 'Progress'}</span>
                <span className="text-cyan-400 font-semibold tabular-nums">{masteryPercent}%</span>
              </div>
              <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                  style={{ width: `${masteryPercent}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Sub-view switcher + Read-only Market Context Strip */}
        <div className="pt-3 border-t border-slate-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('skills')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer ${
                viewMode === 'skills'
                  ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>
                {language === 'ta'
                  ? '60 திறன்கள் (விளக்கம் · படம் · உதாரணம்)'
                  : '60 Skills Library (Diagrams & Examples)'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('sandbox')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer ${
                viewMode === 'sandbox'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>
                {language === 'ta'
                  ? 'Spot vs Futures Paper தகுதிச் சோதனை'
                  : 'Spot vs Futures Paper Readiness Lab'}
              </span>
            </button>
          </div>

          {tickers.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono">
              <span className="text-slate-400 inline-flex items-center gap-1">
                <Lock className="w-3 h-3 text-emerald-400" />
                <span>Read-Only:</span>
              </span>
              {tickers.slice(0, 3).map((t) => (
                <span key={t.symbol} className="tabular-nums text-slate-200">
                  {t.symbol}{' '}
                  <span className="text-white font-semibold">${t.price.toLocaleString()}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* VIEW A: 60 SKILLS LIBRARY WITH DEEP-DIVE VISUAL DIAGRAM INSPECTOR */}
      {viewMode === 'skills' && (
        <>
          {/* Selected Skill Deep-Dive Inspector (Two-Zone Visual + Details) */}
          <section
            ref={inspectorRef}
            className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-mono text-cyan-400 font-semibold">
                  SKILL #{selectedNumLabel} OF 60 · CATEGORY {selectedSkill.categoryNumber} ·{' '}
                  {selectedSkill.timeframe} · {selectedSkill.level}
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-white mt-0.5">
                  {pickLocalizedText(selectedSkill.title, language)}
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={selectedSkill.number <= 1}
                  onClick={() => setSelectedSkillNumber((n) => Math.max(1, n - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={selectedSkill.number >= 60}
                  onClick={() => setSelectedSkillNumber((n) => Math.min(60, n + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => toggleSkillMastered(selectedSkill.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-mono font-bold cursor-pointer ${
                    selectedIsMastered
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  {selectedIsMastered ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <Circle className="w-3.5 h-3.5" />
                  )}
                  <span>{selectedIsMastered ? 'Studied' : 'Mark Studied'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Left Zone: Interactive Visual Diagram (விளக்கப் படம்) */}
              <div className="lg:col-span-6 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="text-xs font-mono text-slate-400">
                    {language === 'ta' ? 'விளக்கப் படம் (Visual Diagram)' : 'Visual Diagram'}
                  </div>
                  <SkillDiagramSvg
                    type={selectedSkill.diagramType}
                    title={pickLocalizedText(selectedSkill.title, language)}
                  />
                  <div className="text-xs font-mono text-cyan-300 text-center">
                    {pickLocalizedText(selectedSkill.diagramCaption, language)}
                  </div>
                </div>

                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-1">
                  <div className="text-[11px] font-mono text-slate-400">
                    {language === 'ta' ? 'முக்கிய விதி / சூத்திரம்' : 'Verification Rule / Formula'}
                  </div>
                  <div className="text-xs font-mono font-semibold text-emerald-300">
                    {selectedSkill.formulaOrCheck}
                  </div>
                </div>
              </div>

              {/* Right Zone: Full Explanation + Concrete Example + Common Trap */}
              <div className="lg:col-span-6 flex flex-col justify-between gap-3">
                <div className="space-y-3">
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1">
                    <div className="text-xs font-mono font-bold text-cyan-300">
                      {language === 'ta' ? '01. முழு விளக்கம் (Explanation)' : '01. Detailed Explanation'}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      {pickLocalizedText(selectedSkill.explanation, language)}
                    </p>
                  </div>

                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1">
                    <div className="text-xs font-mono font-bold text-emerald-400">
                      {language === 'ta' ? '02. நேரடி உதாரணம் (Practical Example)' : '02. Concrete Example'}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      {pickLocalizedText(selectedSkill.example, language)}
                    </p>
                  </div>

                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-1">
                    <div className="text-[11px] font-mono font-bold text-slate-400">
                      {language === 'ta'
                        ? 'Spot Paper vs Futures Paper தனி வழிகாட்டி'
                        : 'Spot Paper vs. Futures Paper Separation'}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {pickLocalizedText(selectedSkill.paperSeparationNote, language)}
                    </p>
                  </div>

                  <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3.5 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                    <div className="text-xs text-amber-200 leading-relaxed">
                      <span className="font-bold text-amber-300">
                        {language === 'ta' ? 'தவிர்க்க வேண்டிய தவறு: ' : 'Common Mistake: '}
                      </span>
                      {pickLocalizedText(selectedSkill.commonMistake, language)}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onAskTutor(
                      language === 'ta'
                        ? `Skill #${selectedNumLabel} (${selectedSkill.title.ta}) பற்றி இன்னும் விரிவாக ஒரு Chart உதாரணம் மற்றும் கேள்வி-பதில் மூலம் கற்றுக்கொடுங்கள்.`
                        : `Teach me Skill #${selectedNumLabel} (${selectedSkill.title.en}) with an extra practical crypto example and quick self-check.`
                    )
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>
                    {language === 'ta'
                      ? 'இந்தத் திறனை AI Tutor-இடம் விளக்கமாகக் கேள்'
                      : 'Ask AI Tutor for Extra Examples on This Skill'}
                  </span>
                </button>
              </div>
            </div>
          </section>

          {/* 6 Categories Filter & Search Bar */}
          <section className="space-y-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      language === 'ta'
                        ? '60 திறன்களில் தேடுக (எ.கா. 19, Sweep, Funded, Buffer, Replay)...'
                        : 'Search all 60 skills (e.g. 19, Sweep, Funded, Buffer, Replay)...'
                    }
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div className="text-xs font-mono text-slate-400 tabular-nums">
                  {language === 'ta'
                    ? `காட்டப்படுபவை: ${filteredSkills.length} / 60 திறன்கள்`
                    : `Showing ${filteredSkills.length} of 60 skills`}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => setDomainFilter('ALL')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                    domainFilter === 'ALL'
                      ? 'bg-slate-800 text-white border-slate-700'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  All 60
                </button>
                {SMART_SKILL_DOMAINS.map((dom) => (
                  <button
                    key={dom.id}
                    type="button"
                    onClick={() => setDomainFilter(dom.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                      domainFilter === dom.id
                        ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    {pickLocalizedText(dom.label, language)} ({dom.skillRange})
                  </button>
                ))}
              </div>
            </div>

            {/* 60 Skills Grid Cards (Each card shows Diagram Preview + Explanation + Example) */}
            {filteredSkills.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center text-xs font-mono text-slate-400">
                No matching skills found. Clear search or switch category.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredSkills.map((item) => {
                  const isMastered = progress.masteredSkillIds.includes(item.id);
                  const isSelected = selectedSkillNumber === item.number;
                  const numLabel = String(item.number).padStart(2, '0');
                  const domainMeta = SMART_SKILL_DOMAINS.find((d) => d.id === item.domain);

                  return (
                    <article
                      key={item.id}
                      className={`bg-slate-900 border rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3.5 transition-colors ${
                        isSelected
                          ? 'border-cyan-400/70'
                          : isMastered
                          ? 'border-emerald-500/40'
                          : 'border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="space-y-3">
                        {/* Unboxed Metadata Header */}
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                          <span className="truncate">
                            <span className="text-cyan-400 font-bold">{numLabel}.</span>{' '}
                            {domainMeta ? pickLocalizedText(domainMeta.label, language) : item.categoryNumber}{' '}
                            · {item.timeframe}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleSkillMastered(item.id)}
                            className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                              isMastered ? 'text-emerald-400' : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {isMastered ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : (
                              <Circle className="w-3.5 h-3.5" />
                            )}
                            <span>{isMastered ? 'Studied' : 'Mark Studied'}</span>
                          </button>
                        </div>

                        <h4 className="text-base font-bold text-white leading-snug">
                          {pickLocalizedText(item.title, language)}
                        </h4>

                        {/* Compact Visual Diagram Inside Card */}
                        <SkillDiagramSvg
                          type={item.diagramType}
                          compact
                          title={pickLocalizedText(item.title, language)}
                        />

                        {/* Explanation */}
                        <div className="space-y-1">
                          <div className="text-[11px] font-mono font-semibold text-cyan-300">
                            {language === 'ta' ? 'விளக்கம்:' : 'Explanation:'}
                          </div>
                          <p className="text-xs text-slate-300 leading-relaxed">
                            {pickLocalizedText(item.explanation, language)}
                          </p>
                        </div>

                        {/* Example */}
                        <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-1">
                          <div className="text-[11px] font-mono font-semibold text-emerald-400">
                            {language === 'ta' ? 'உதாரணம்:' : 'Example:'}
                          </div>
                          <p className="text-xs text-slate-200 leading-relaxed">
                            {pickLocalizedText(item.example, language)}
                          </p>
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleInspectSkill(item.number)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-cyan-500/50 text-xs font-mono font-semibold text-cyan-300 cursor-pointer"
                        >
                          <span>
                            {language === 'ta' ? 'பெரிய படம் & முழு விபரம்' : 'Inspect Full Diagram'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onAskTutor(
                              language === 'ta'
                                ? `Skill #${numLabel} (${item.title.ta}) பற்றி ஒரு நடைமுறை உதாரணத்துடன் விளக்குங்கள்.`
                                : `Explain Skill #${numLabel} (${item.title.en}) with an educational example.`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-emerald-500/40 text-[11px] font-mono text-emerald-300 cursor-pointer"
                        >
                          <Brain className="w-3 h-3" />
                          <span>Ask Tutor</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* VIEW B: SEPARATED SPOT PAPER VS FUTURES PAPER READINESS LAB */}
      {viewMode === 'sandbox' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left Zone: Evaluation Output */}
          <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs font-mono text-slate-400">
                  {simInput.track === 'SPOT_PAPER'
                    ? 'TRACK A · SPOT PAPER STUDY (1X CASH-ONLY · NO MARGIN)'
                    : 'TRACK B · FUTURES PAPER STUDY (ISOLATED RISK · SEPARATED)'}
                </div>
                <h3 className="text-lg font-bold text-white mt-0.5">
                  {language === 'ta'
                    ? '60 திறன்கள் அடிப்படையில் திட்டத் தகுதிச் சோதனை'
                    : '60-Skill Educational Setup Readiness Score'}
                </h3>
              </div>

              <div
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-mono font-bold whitespace-nowrap shrink-0 ${
                  evaluation.verdict === 'READY_FOR_PAPER_STUDY'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : evaluation.verdict === 'CAUTION_REFINE_PLAN'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                    : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                }`}
              >
                {evaluation.verdict === 'READY_FOR_PAPER_STUDY' ? (
                  <ShieldCheck className="w-4 h-4" />
                ) : evaluation.verdict === 'CAUTION_REFINE_PLAN' ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : (
                  <ShieldAlert className="w-4 h-4" />
                )}
                <span>
                  {evaluation.verdict === 'READY_FOR_PAPER_STUDY'
                    ? 'READY FOR PAPER STUDY'
                    : evaluation.verdict === 'CAUTION_REFINE_PLAN'
                    ? 'CAUTION · REFINE PLAN'
                    : 'STAND DOWN · NO TRADE'}
                </span>
              </div>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <div className="text-[11px] font-mono text-slate-400">Confluence & Risk Score</div>
                  <div className="text-3xl font-bold font-mono tabular-nums text-white mt-0.5">
                    {evaluation.score}
                    <span className="text-sm text-slate-400 font-normal"> / 100</span>
                  </div>
                </div>
                <div className="text-right text-xs font-mono text-slate-400 tabular-nums">
                  <div>
                    Track:{' '}
                    <span className="text-cyan-300 font-semibold">
                      {simInput.track === 'SPOT_PAPER' ? 'SPOT PAPER' : 'FUTURES PAPER'}
                    </span>
                  </div>
                  <div>
                    Regime: <span className="text-slate-200">{simInput.regime}</span>
                  </div>
                </div>
              </div>

              <div className="h-2.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-200 ${
                    evaluation.verdict === 'READY_FOR_PAPER_STUDY'
                      ? 'bg-emerald-500'
                      : evaluation.verdict === 'CAUTION_REFINE_PLAN'
                      ? 'bg-amber-400'
                      : 'bg-rose-500'
                  }`}
                  style={{ width: `${evaluation.score}%` }}
                />
              </div>
            </div>

            <div className="space-y-2">
              {evaluation.checks.map((chk) => (
                <div
                  key={chk.id}
                  className={`rounded-xl border p-3 flex items-start justify-between gap-3 ${
                    chk.status === 'PASS'
                      ? 'bg-slate-950 border-slate-800'
                      : chk.status === 'WARN'
                      ? 'bg-amber-500/10 border-amber-500/30'
                      : 'bg-rose-500/10 border-rose-500/35'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-white flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleInspectSkill(chk.skillNumber)}
                        className="font-mono text-cyan-300 hover:underline cursor-pointer"
                      >
                        Skill #{String(chk.skillNumber).padStart(2, '0')}
                      </button>
                      <span aria-hidden="true">·</span>
                      <span>{pickLocalizedText(chk.label, language)}</span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {pickLocalizedText(chk.reason, language)}
                    </p>
                  </div>

                  <span
                    className={`text-[11px] font-mono font-bold whitespace-nowrap shrink-0 ${
                      chk.status === 'PASS'
                        ? 'text-emerald-400'
                        : chk.status === 'WARN'
                        ? 'text-amber-300'
                        : 'text-rose-400'
                    }`}
                  >
                    {chk.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Right Zone: Control Deck */}
          <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">Scenario Parameters (Read-Only)</h3>
                <button
                  type="button"
                  onClick={resetEvaluator}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono text-slate-300 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-mono text-slate-400">
                  Separated Study Track (Never Mixed)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleTrackSwitch('SPOT_PAPER')}
                    className={`px-3 py-2 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer ${
                      simInput.track === 'SPOT_PAPER'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    Spot Paper (1x)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTrackSwitch('FUTURES_PAPER')}
                    className={`px-3 py-2 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer ${
                      simInput.track === 'FUTURES_PAPER'
                        ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    Futures Paper
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-xs font-mono block">
                  <span className="text-slate-400 block">Market Regime</span>
                  <select
                    value={simInput.regime}
                    onChange={(e) =>
                      setSimInput((prev) => ({
                        ...prev,
                        regime: e.target.value as SetupRegime,
                      }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
                  >
                    <option value="TRENDING_UP">Uptrend</option>
                    <option value="TRENDING_DOWN">Downtrend</option>
                    <option value="SIDEWAYS">Sideways Range</option>
                    <option value="HIGH_VOLATILITY">High Volatility</option>
                  </select>
                </label>

                <div className="space-y-1 text-xs font-mono">
                  <span className="text-slate-400 block">Study Bias</span>
                  <div className="grid grid-cols-2 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
                    {(['LONG', 'SHORT'] as const).map((dir) => (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => setSimInput((prev) => ({ ...prev, direction: dir }))}
                        className={`py-1 rounded text-xs font-bold cursor-pointer ${
                          simInput.direction === dir
                            ? dir === 'LONG'
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-rose-500 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {dir}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs font-mono">
                  <span className="text-slate-400">Risk Per Trade</span>
                  <span className="text-cyan-300 font-bold tabular-nums">
                    {simInput.riskPercent.toFixed(1)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={3.5}
                  step={0.5}
                  value={simInput.riskPercent}
                  onChange={(e) =>
                    setSimInput((prev) => ({ ...prev, riskPercent: Number(e.target.value) }))
                  }
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs font-mono">
                  <span className="text-slate-400">Risk to Reward (R:R)</span>
                  <span className="text-emerald-400 font-bold tabular-nums">
                    {simInput.rewardToRisk.toFixed(1)}:1
                  </span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={4.0}
                  step={0.2}
                  value={simInput.rewardToRisk}
                  onChange={(e) =>
                    setSimInput((prev) => ({ ...prev, rewardToRisk: Number(e.target.value) }))
                  }
                  className="w-full accent-emerald-400 cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs font-mono">
                  <span className="text-slate-400">Losses Today</span>
                  <span className="text-white font-bold tabular-nums">
                    {simInput.consecutiveLossesToday}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={1}
                  value={simInput.consecutiveLossesToday}
                  onChange={(e) =>
                    setSimInput((prev) => ({
                      ...prev,
                      consecutiveLossesToday: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                {(
                  [
                    { key: 'higherTimeframeAligned', label: 'HTF 4H/1D Aligned' },
                    { key: 'stopLossDefined', label: 'Stop Before Click' },
                    { key: 'spreadAndFeeVerified', label: '3x Fee Cleared' },
                    { key: 'hasMacroNewsWithin30m', label: 'Macro News <30m' },
                  ] as const
                ).map((item) => {
                  const active = simInput[item.key];
                  const isAlertFlag = item.key === 'hasMacroNewsWithin30m';
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        setSimInput((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                      }
                      className={`px-3 py-2 rounded-lg border text-left text-xs font-mono transition-colors cursor-pointer ${
                        active
                          ? isAlertFlag
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {active ? '✓ ' : '○ '}
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                onAskTutor(
                  language === 'ta'
                    ? `என் ${simInput.track === 'SPOT_PAPER' ? 'Spot Paper' : 'Futures Paper'} பயிற்சித் திட்டம் (${simInput.regime}, ${simInput.direction}, Risk ${simInput.riskPercent}%, R:R ${simInput.rewardToRisk}:1) Score ${evaluation.score}/100 பெற்றுள்ளது. இதை மேம்படுத்த 60 திறன்களில் எவற்றில் கவனம் செலுத்த வேண்டும்?`
                    : `Review my ${simInput.track === 'SPOT_PAPER' ? 'Spot Paper' : 'Futures Paper'} educational plan (${simInput.regime}, ${simInput.direction}, Risk ${simInput.riskPercent}%, R:R ${simInput.rewardToRisk}:1, Score ${evaluation.score}/100) using the 60 trading skills framework.`
                )
              }
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>
                {language === 'ta'
                  ? 'இந்தத் திட்டத்தை AI Tutor-இல் ஆய்வு செய்'
                  : 'Review This Plan in AI Tutor'}
              </span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
