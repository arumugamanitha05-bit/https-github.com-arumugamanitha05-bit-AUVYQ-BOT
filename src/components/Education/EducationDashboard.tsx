import React, { useEffect, useMemo, useState } from 'react';
import {
  GraduationCap,
  Sliders,
  BookOpen,
  HelpCircle,
  Search,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  RotateCcw,
  ShieldCheck,
  TrendingUp,
  Layers,
  ChevronRight,
  Award,
  Newspaper,
  Upload,
  MessageSquare,
  CandlestickChart,
  Cpu,
} from 'lucide-react';
import {
  AiBotDraft,
  BotModel,
  CryptoNewsItem,
  CryptoTicker,
  Mode,
  Order,
  StrategyType,
} from '../../types/trading';
import { Language } from '../../services/languageService';
import { AcademyNewsStudy } from './AcademyNewsStudy';
import { AcademyUploadVault } from './AcademyUploadVault';
import { AcademyTutorChat } from './AcademyTutorChat';
import { AcademyChartPatterns } from './AcademyChartPatterns';
import { AcademyRiskChecklist } from './AcademyRiskChecklist';
import { AcademySmartIntelligence } from './AcademySmartIntelligence';
import {
  calculatePositionSizing,
  EDUCATION_GLOSSARY,
  EDUCATION_LESSONS,
  EDUCATION_QUIZ,
  EducationProgressState,
  FuturesDirection,
  loadEducationProgress,
  MarketRegimeId,
  pickLocalizedText,
  saveEducationProgress,
  simulateFuturesLiquidation,
  simulateGridRegime,
} from '../../services/educationService';

interface EducationDashboardProps {
  language?: Language;
  mode: Mode;
  news?: CryptoNewsItem[];
  tickers?: CryptoTicker[];
  bots?: BotModel[];
  orders?: Order[];
  isRefreshingNews?: boolean;
  onRefreshNews?: () => void;
  onNavigateToBots?: () => void;
  onDeployFromAcademy?: (draft: AiBotDraft) => void;
}

type AcademySection =
  | 'labs'
  | 'intelligence'
  | 'curriculum'
  | 'news'
  | 'uploads'
  | 'chat'
  | 'patterns'
  | 'checklist'
  | 'quiz'
  | 'glossary';
type ActiveLab = 'futures' | 'grid' | 'sizing';

const UI_COPY = {
  en: {
    headerKicker: 'AUVYQ Trading Academy',
    headerSubtitle: 'Interactive Sandboxes · 60 Smart Trading Skills · Risk & Bot Mastery',
    headerTitle: 'Crypto & Algorithmic Bot Education Center',
    lessonsCompleted: 'Lessons Completed',
    bestQuizScore: 'Best Quiz Score',
    labsTab: 'Interactive Labs',
    intelligenceTab: 'Smart Intelligence (60)',
    curriculumTab: 'Curriculum',
    newsTab: 'News Study',
    uploadsTab: 'Uploads & Notes',
    chatTab: 'AI Tutor Chat',
    patternsTab: 'Chart Patterns',
    checklistTab: 'Risk Checklist',
    quizTab: 'Practice Quiz',
    glossaryTab: 'Glossary',
    futuresLabTab: 'Leverage & Liquidation Lab',
    gridLabTab: 'Grid Bot Regime Lab',
    sizingLabTab: 'Position Sizing Calculator',
    applyInBots: 'Try Setup in Bots',
    openBotTab: 'Go to Bots Hub',
    markComplete: 'Mark Lesson Completed',
    completedLabel: 'Completed',
    nextLesson: 'Next Lesson',
    prevLesson: 'Previous',
    resetQuiz: 'Retake Quiz',
    searchGlossaryPlaceholder: 'Search crypto, grid, margin, RSI...',
  },
  ta: {
    headerKicker: 'AUVYQ வர்த்தகக் கல்வி மையம்',
    headerSubtitle: 'நேரடி சிமுலேட்டர்கள் · 6 பாடங்கள் · News · AI Tutor · Patterns',
    headerTitle: 'கிரிப்டோ & அல்காரிதம் பாட் கல்விப் பகுதி',
    lessonsCompleted: 'முடித்த பாடங்கள்',
    bestQuizScore: 'சிறந்த வினாடி வினா மதிப்பெண்',
    labsTab: 'நேரடி பயிற்சி Labs',
    intelligenceTab: 'Smart Intelligence (60)',
    curriculumTab: 'பாடத்திட்டம் (6)',
    newsTab: 'செய்திப் பாடம்',
    uploadsTab: 'பதிவேற்றம் & குறிப்புகள்',
    chatTab: 'AI பயிற்சி Chat',
    patternsTab: 'Chart Patterns',
    checklistTab: 'Risk Checklist',
    quizTab: 'பயிற்சித் தேர்வு',
    glossaryTab: 'சொல் அகராதி',
    futuresLabTab: 'Leverage & Liquidation ஆய்வகம்',
    gridLabTab: 'Grid Bot சந்தை ஆய்வகம்',
    sizingLabTab: 'Position Sizing கணக்கீடு',
    applyInBots: 'Bots-இல் முயற்சி செய்க',
    openBotTab: 'Bots பகுதிக்குச் செல்',
    markComplete: 'பாடத்தை முடித்ததாகக் குறி',
    completedLabel: 'முடிந்தது',
    nextLesson: 'அடுத்த பாடம்',
    prevLesson: 'முந்தையது',
    resetQuiz: 'மீண்டும் எழுதுக',
    searchGlossaryPlaceholder: 'சொல் தேடுக (Grid, Margin, RSI)...',
  },
  si: {
    headerKicker: 'AUVYQ වෙළඳ අධ්‍යාපන මධ්‍යස්ථානය',
    headerSubtitle: 'අන්තර්ක්‍රියාකාරී අනුකරණ · පාඩම් 6 · පුවත් · AI Tutor',
    headerTitle: 'ක්‍රිප්ටෝ සහ බොට් වෙළඳ අධ්‍යාපන අංශය',
    lessonsCompleted: 'සම්පූර්ණ කළ පාඩම්',
    bestQuizScore: 'හොඳම ප්‍රශ්නාවලි ලකුණු',
    labsTab: 'අන්තර්ක්‍රියාකාරී Labs',
    intelligenceTab: 'Smart Intelligence (60)',
    curriculumTab: 'පාඩම් මාලාව',
    newsTab: 'පුවත් අධ්‍යයනය',
    uploadsTab: 'ගොනු සහ සටහන්',
    chatTab: 'AI උපදේශක Chat',
    patternsTab: 'Chart Patterns',
    checklistTab: 'අවදානම් පිරික්සුම',
    quizTab: 'පුහුණු පරීක්ෂණය',
    glossaryTab: 'පාරිභාෂික ශබ්දකෝෂය',
    futuresLabTab: 'Leverage & Liquidation Lab',
    gridLabTab: 'Grid Bot වෙළඳපොළ Lab',
    sizingLabTab: 'Position Sizing ගණනය',
    applyInBots: 'Bots තුළ අත්හදා බලන්න',
    openBotTab: 'Bots වෙත යන්න',
    markComplete: 'පාඩම සම්පූර්ණ ලෙස සලකුණු කරන්න',
    completedLabel: 'සම්පූර්ණයි',
    nextLesson: 'ඊළඟ පාඩම',
    prevLesson: 'පෙර පාඩම',
    resetQuiz: 'නැවත ආරම්භ කරන්න',
    searchGlossaryPlaceholder: 'වචන සොයන්න (Grid, Margin, RSI)...',
  },
};

export const EducationDashboard: React.FC<EducationDashboardProps> = ({
  language = 'en',
  mode,
  news = [],
  tickers = [],
  bots = [],
  orders = [],
  isRefreshingNews = false,
  onRefreshNews,
  onNavigateToBots,
  onDeployFromAcademy,
}) => {
  const copy = UI_COPY[language] || UI_COPY.en;

  const [section, setSection] = useState<AcademySection>('labs');
  const [activeLab, setActiveLab] = useState<ActiveLab>('futures');
  const [progress, setProgress] = useState<EducationProgressState>(() => loadEducationProgress());
  const [pendingTutorPrompt, setPendingTutorPrompt] = useState<string | null>(null);

  const handleAskTutorFromAcademy = (prompt: string) => {
    setPendingTutorPrompt(prompt);
    setSection('chat');
  };

  // Lab 1: Futures Leverage & Liquidation Simulator State
  const [futEntryPrice, setFutEntryPrice] = useState<number>(95000);
  const [futMargin, setFutMargin] = useState<number>(300);
  const [futLeverage, setFutLeverage] = useState<number>(5);
  const [futSide, setFutSide] = useState<FuturesDirection>('LONG');
  const [futMovePct, setFutMovePct] = useState<number>(-8);

  const futuresSim = useMemo(
    () =>
      simulateFuturesLiquidation({
        entryPrice: futEntryPrice,
        marginUsdt: futMargin,
        leverage: futLeverage,
        side: futSide,
        priceChangePercent: futMovePct,
      }),
    [futEntryPrice, futMargin, futLeverage, futSide, futMovePct]
  );

  // Lab 2: Grid Bot & Regime Simulator State
  const [gridInvestment, setGridInvestment] = useState<number>(1000);
  const [gridCount, setGridCount] = useState<number>(8);
  const [gridWidthPct, setGridWidthPct] = useState<number>(12);
  const [gridRegime, setGridRegime] = useState<MarketRegimeId>('SIDEWAYS');

  const gridSim = useMemo(
    () =>
      simulateGridRegime({
        basePrice: 100,
        investmentUsdt: gridInvestment,
        gridCount,
        rangeWidthPercent: gridWidthPct,
        regime: gridRegime,
      }),
    [gridInvestment, gridCount, gridWidthPct, gridRegime]
  );

  // Lab 3: Position Sizing State
  const [accountCapital, setAccountCapital] = useState<number>(2000);
  const [riskPerTradePct, setRiskPerTradePct] = useState<number>(1.0);
  const [stopLossPct, setStopLossPct] = useState<number>(4.0);
  const [sizingLeverage, setSizingLeverage] = useState<number>(2);
  const [dailyLossCap, setDailyLossCap] = useState<number>(3);

  const sizingSim = useMemo(
    () =>
      calculatePositionSizing({
        accountCapitalUsdt: accountCapital,
        riskPerTradePercent: riskPerTradePct,
        stopLossPercent: stopLossPct,
        leverage: sizingLeverage,
        dailyLossLimitCount: dailyLossCap,
      }),
    [accountCapital, riskPerTradePct, stopLossPct, sizingLeverage, dailyLossCap]
  );

  // Curriculum State
  const [selectedLessonIdx, setSelectedLessonIdx] = useState<number>(0);
  const [lessonFilter, setLessonFilter] = useState<'ALL' | 'FOUNDATIONS' | 'BOTS' | 'FUTURES' | 'RISK'>('ALL');

  const filteredLessons = useMemo(() => {
    if (lessonFilter === 'ALL') return EDUCATION_LESSONS;
    return EDUCATION_LESSONS.filter((l) => l.category === lessonFilter);
  }, [lessonFilter]);

  const activeLesson = filteredLessons[selectedLessonIdx] || filteredLessons[0] || EDUCATION_LESSONS[0];

  useEffect(() => {
    if (selectedLessonIdx >= filteredLessons.length) {
      setSelectedLessonIdx(0);
    }
  }, [filteredLessons.length, selectedLessonIdx]);

  // Quiz State
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState<boolean>(false);

  // Glossary State
  const [glossarySearch, setGlossarySearch] = useState<string>('');
  const [glossaryCategory, setGlossaryCategory] = useState<'ALL' | 'SPOT' | 'FUTURES' | 'BOTS' | 'RISK'>('ALL');

  const filteredGlossary = useMemo(() => {
    const q = glossarySearch.trim().toLowerCase();
    return EDUCATION_GLOSSARY.filter((item) => {
      if (glossaryCategory !== 'ALL' && item.category !== glossaryCategory) return false;
      if (!q) return true;
      const def = pickLocalizedText(item.definition, language).toLowerCase();
      return item.term.toLowerCase().includes(q) || def.includes(q);
    });
  }, [glossarySearch, glossaryCategory, language]);

  const updateProgress = (updater: (prev: EducationProgressState) => EducationProgressState) => {
    setProgress((prev) => {
      const next = updater(prev);
      saveEducationProgress(next);
      return next;
    });
  };

  const handleToggleLessonComplete = (lessonId: string) => {
    updateProgress((prev) => {
      const exists = prev.completedLessonIds.includes(lessonId);
      const completedLessonIds = exists
        ? prev.completedLessonIds.filter((id) => id !== lessonId)
        : [...prev.completedLessonIds, lessonId];
      return {
        ...prev,
        completedLessonIds,
        lastUpdatedAt: new Date().toISOString(),
      };
    });
  };

  const quizScore = useMemo(() => {
    return EDUCATION_QUIZ.reduce((sum, q) => {
      return sum + (quizAnswers[q.id] === q.correctIndex ? 1 : 0);
    }, 0);
  }, [quizAnswers]);

  const handleSubmitQuiz = () => {
    setQuizSubmitted(true);
    updateProgress((prev) => ({
      ...prev,
      bestQuizScore: Math.max(prev.bestQuizScore, quizScore),
      quizAttempts: prev.quizAttempts + 1,
      lastUpdatedAt: new Date().toISOString(),
    }));
  };

  const handleResetQuiz = () => {
    setQuizAnswers({});
    setQuizSubmitted(false);
  };

  const handleDeploySetup = (strategy: StrategyType, overrides?: Partial<AiBotDraft>) => {
    if (onDeployFromAcademy) {
      onDeployFromAcademy({
        name: `Academy ${strategy.replace(/_/g, ' ')}`,
        symbol: 'BTC/USDT',
        strategy,
        investmentAmount: overrides?.investmentAmount ?? 300,
        takeProfitPercent: overrides?.takeProfitPercent ?? 2.4,
        stopLossPercent: overrides?.stopLossPercent ?? 4.0,
        trailingStopEnabled: true,
        trailingStopPercent: 1.0,
        gridCount: overrides?.gridCount ?? 6,
        leverage: overrides?.leverage,
        marginType: strategy === 'FUTURES_GRID' ? 'ISOLATED' : undefined,
        futuresSide: overrides?.futuresSide,
        rationale: `Configured from AUVYQ Education Lab (${mode} Mode)`,
      });
    } else if (onNavigateToBots) {
      onNavigateToBots();
    }
  };

  const masteryPct = Math.round(
    ((progress.completedLessonIds.length / EDUCATION_LESSONS.length) * 0.65 +
      (progress.bestQuizScore / EDUCATION_QUIZ.length) * 0.35) *
      100
  );

  // Compute SVG geometry for Grid Simulator
  const gridChartData = useMemo(() => {
    const prices = [...gridSim.points.map((p) => p.price), gridSim.lowerBound, gridSim.upperBound];
    const minP = Math.min(...prices) * 0.992;
    const maxP = Math.max(...prices) * 1.008;
    const span = Math.max(0.01, maxP - minP);
    const width = 560;
    const height = 220;
    const padX = 28;
    const padY = 20;

    const toX = (idx: number) =>
      padX + (idx / Math.max(1, gridSim.points.length - 1)) * (width - padX * 2);
    const toY = (price: number) =>
      height - padY - ((price - minP) / span) * (height - padY * 2);

    const polyline = gridSim.points
      .map((p, idx) => `${toX(idx).toFixed(1)},${toY(p.price).toFixed(1)}`)
      .join(' ');

    return { width, height, padX, padY, minP, maxP, toX, toY, polyline };
  }, [gridSim]);

  // Compute SVG positions for Futures Liquidation Thermometer
  const futuresLadder = useMemo(() => {
    const prices = [
      futuresSim.entryPrice,
      futuresSim.simulatedPrice,
      futuresSim.liquidationPrice > 0 ? futuresSim.liquidationPrice : futuresSim.entryPrice * 0.5,
      futuresSim.entryPrice * (futSide === 'LONG' ? 1.2 : 0.8),
    ];
    const minP = Math.min(...prices) * 0.96;
    const maxP = Math.max(...prices) * 1.04;
    const span = Math.max(0.01, maxP - minP);
    const toPct = (p: number) => Math.max(4, Math.min(96, ((p - minP) / span) * 100));

    return {
      minP,
      maxP,
      entryPct: toPct(futuresSim.entryPrice),
      currentPct: toPct(futuresSim.simulatedPrice),
      liqPct: toPct(futuresSim.liquidationPrice),
    };
  }, [futuresSim, futSide]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400">
              <span className="text-emerald-400 font-semibold">{copy.headerKicker}</span>
              <span aria-hidden="true">·</span>
              <span>{copy.headerSubtitle}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight text-balance">
              {copy.headerTitle}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-6 bg-slate-950/70 border border-slate-800/80 rounded-xl px-4 py-3">
            <div>
              <div className="text-[11px] font-mono text-slate-400">{copy.lessonsCompleted}</div>
              <div className="text-lg font-bold font-mono tabular-nums text-white">
                {progress.completedLessonIds.length} / {EDUCATION_LESSONS.length}
              </div>
            </div>
            <div className="h-8 w-px bg-slate-800" aria-hidden="true" />
            <div>
              <div className="text-[11px] font-mono text-slate-400">{copy.bestQuizScore}</div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-400">
                {progress.bestQuizScore} / {EDUCATION_QUIZ.length}
              </div>
            </div>
            <div className="h-8 w-px bg-slate-800" aria-hidden="true" />
            <div className="min-w-[110px]">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-1">
                <span>Mastery</span>
                <span className="text-cyan-400 font-semibold tabular-nums">{masteryPct}%</span>
              </div>
              <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-300"
                  style={{ width: `${masteryPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Section Navigation Tabs */}
        <div className="mt-5 pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
            {(
              [
                { id: 'labs', label: copy.labsTab, icon: Sliders },
                { id: 'intelligence', label: copy.intelligenceTab, icon: Cpu },
                { id: 'curriculum', label: copy.curriculumTab, icon: BookOpen },
                { id: 'news', label: copy.newsTab, icon: Newspaper },
                { id: 'uploads', label: copy.uploadsTab, icon: Upload },
                { id: 'chat', label: copy.chatTab, icon: MessageSquare },
                { id: 'patterns', label: copy.patternsTab, icon: CandlestickChart },
                { id: 'checklist', label: copy.checklistTab, icon: ShieldCheck },
                { id: 'quiz', label: copy.quizTab, icon: HelpCircle },
                { id: 'glossary', label: copy.glossaryTab, icon: GraduationCap },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = section === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSection(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-slate-800 text-white border border-slate-700'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-emerald-400' : 'text-slate-400'}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {onNavigateToBots && (
            <button
              type="button"
              onClick={onNavigateToBots}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{copy.openBotTab}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </section>

      {/* SECTION 1: INTERACTIVE SANDBOX LABS */}
      {section === 'labs' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'futures', label: copy.futuresLabTab },
                { id: 'grid', label: copy.gridLabTab },
                { id: 'sizing', label: copy.sizingLabTab },
              ] as const
            ).map((lab) => {
              const active = activeLab === lab.id;
              return (
                <button
                  key={lab.id}
                  type="button"
                  onClick={() => setActiveLab(lab.id)}
                  className={`px-4 py-2 rounded-lg text-xs font-mono font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {lab.label}
                </button>
              );
            })}
          </div>

          {/* LAB 1: FUTURES LEVERAGE & LIQUIDATION SIMULATOR */}
          {activeLab === 'futures' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Left Zone: Live Visual Stage */}
              <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono text-slate-400">
                      01 · Isolated Futures Stress Tester · BTC/USDT Benchmark
                    </div>
                    <h2 className="text-lg font-bold text-white mt-0.5">
                      {futSide} {futLeverage}x Isolated · Notional ${futuresSim.notionalUsdt.toLocaleString()}
                    </h2>
                  </div>

                  {/* Dual-coded status indicator (color + icon + text) */}
                  <div
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-mono font-bold border whitespace-nowrap shrink-0 ${
                      futuresSim.riskStatus === 'LIQUIDATED'
                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                        : futuresSim.riskStatus === 'ELEVATED'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    }`}
                  >
                    {futuresSim.riskStatus === 'LIQUIDATED' ? (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    ) : futuresSim.riskStatus === 'ELEVATED' ? (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {futuresSim.riskStatus === 'LIQUIDATED'
                        ? 'LIQUIDATED (-100% MARGIN)'
                        : futuresSim.riskStatus === 'ELEVATED'
                        ? 'ELEVATED RISK'
                        : 'NOMINAL MARGIN'}
                    </span>
                  </div>
                </div>

                {/* Live Price Ladder Visualization */}
                <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-4 space-y-4">
                  <div className="flex items-center justify-between text-xs font-mono text-slate-400">
                    <span>
                      {language === 'ta'
                        ? 'விலை மற்றும் Liquidation தூர வரைபடம்'
                        : 'Price vs. Isolated Liquidation Ladder'}
                    </span>
                    <span className="tabular-nums text-slate-300">
                      Move: {futMovePct >= 0 ? '+' : ''}{futMovePct}%
                    </span>
                  </div>

                  <div className="relative h-28 flex items-center px-3">
                    {/* Horizontal axis track */}
                    <div className="w-full h-2.5 bg-slate-800 rounded-full relative overflow-hidden">
                      {/* Safe green segment vs Danger zone */}
                      <div
                        className={`h-full transition-all duration-150 ${
                          futuresSim.isLiquidated
                            ? 'bg-rose-500'
                            : futuresSim.netPnl >= 0
                            ? 'bg-emerald-500'
                            : 'bg-amber-500'
                        }`}
                        style={{ width: `${futuresLadder.currentPct}%` }}
                      />
                    </div>

                    {/* Liquidation Marker */}
                    {futLeverage > 1 && (
                      <div
                        className="absolute top-2 flex flex-col items-center -translate-x-1/2"
                        style={{ left: `${futuresLadder.liqPct}%` }}
                      >
                        <span className="text-[10px] font-mono font-bold text-rose-400 whitespace-nowrap">
                          LIQ ${futuresSim.liquidationPrice.toLocaleString()}
                        </span>
                        <div className="w-0.5 h-8 bg-rose-500/80 mt-1" />
                      </div>
                    )}

                    {/* Entry Marker */}
                    <div
                      className="absolute bottom-2 flex flex-col items-center -translate-x-1/2"
                      style={{ left: `${futuresLadder.entryPct}%` }}
                    >
                      <div className="w-0.5 h-8 bg-cyan-400 mb-1" />
                      <span className="text-[10px] font-mono font-semibold text-cyan-300 whitespace-nowrap">
                        ENTRY ${futuresSim.entryPrice.toLocaleString()}
                      </span>
                    </div>

                    {/* Current Simulated Marker */}
                    <div
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 flex flex-col items-center z-10"
                      style={{ left: `${futuresLadder.currentPct}%` }}
                    >
                      <div
                        className={`w-4 h-4 rounded-full border-2 border-slate-950 shadow ${
                          futuresSim.isLiquidated
                            ? 'bg-rose-500'
                            : futuresSim.netPnl >= 0
                            ? 'bg-emerald-400'
                            : 'bg-amber-400'
                        }`}
                      />
                    </div>
                  </div>

                  {/* 4-column quantitative readout */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80">
                    <div>
                      <div className="text-[11px] font-mono text-slate-400">Simulated Price</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-white mt-0.5">
                        ${futuresSim.simulatedPrice.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-mono text-slate-400">Est. Liquidation</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-rose-400 mt-0.5">
                        {futLeverage === 1 ? 'None (1x Spot)' : `$${futuresSim.liquidationPrice.toLocaleString()}`}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-mono text-slate-400">Net PnL (After Fees)</div>
                      <div
                        className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                          futuresSim.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {futuresSim.netPnl >= 0 ? '+' : ''}${futuresSim.netPnl.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-mono text-slate-400">Margin ROI</div>
                      <div
                        className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                          futuresSim.marginRoiPercent >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {futuresSim.marginRoiPercent >= 0 ? '+' : ''}{futuresSim.marginRoiPercent.toFixed(1)}%
                      </div>
                    </div>
                  </div>
                </div>

                {/* Contextual Bite-Sized Concept Callout */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-300 bg-slate-950/60 border border-slate-800/80 rounded-xl p-3.5">
                  <p className="leading-relaxed">
                    {language === 'ta'
                      ? `1/${futLeverage}x = ${(100 / futLeverage).toFixed(1)}% எதிர் நகர்வில் முழு $${futMargin} margin காலியாகும். AUVYQ போட்கள் 2x–10x Isolated வரம்பில் Stop-Loss உடன் இயங்கும்.`
                      : `At ${futLeverage}x leverage, a ${(100 / futLeverage - 0.5).toFixed(1)}% adverse price move liquidates your entire $${futMargin} isolated margin. Always place your Stop-Loss well ahead of liquidation.`}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      handleDeploySetup('FUTURES_GRID', {
                        investmentAmount: futMargin,
                        leverage: Math.max(2, Math.min(10, futLeverage)),
                        futuresSide: futSide,
                        takeProfitPercent: 4,
                        stopLossPercent: 3,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 text-emerald-300 border border-emerald-500/30 font-mono font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <span>{copy.applyInBots}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Right Zone: Controls */}
              <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">Simulation Parameters</h3>
                  <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
                    {(['LONG', 'SHORT'] as const).map((dir) => (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => setFutSide(dir)}
                        className={`px-3 py-1 rounded-md text-xs font-mono font-bold transition-colors cursor-pointer ${
                          futSide === dir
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

                {/* Labeled Slider: Leverage */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Leverage Multiplier</span>
                    <span className="text-cyan-300 font-bold tabular-nums">{futLeverage}x</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={20}
                    step={1}
                    value={futLeverage}
                    onChange={(e) => setFutLeverage(Number(e.target.value))}
                    className="w-full accent-cyan-400 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] font-mono text-slate-500">
                    <span>1x Spot</span>
                    <span>5x Safe</span>
                    <span>10x AUVYQ Cap</span>
                    <span>20x Danger</span>
                  </div>
                </div>

                {/* Labeled Slider: Market Move */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Simulated Market Price Move</span>
                    <span
                      className={`font-bold tabular-nums ${
                        futMovePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {futMovePct >= 0 ? '+' : ''}{futMovePct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-30}
                    max={30}
                    step={1}
                    value={futMovePct}
                    onChange={(e) => setFutMovePct(Number(e.target.value))}
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>

                {/* Labeled Slider: Margin */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Isolated Margin Collateral</span>
                    <span className="text-white font-bold tabular-nums">${futMargin} USDT</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={3000}
                    step={50}
                    value={futMargin}
                    onChange={(e) => setFutMargin(Number(e.target.value))}
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>

                {/* Labeled Slider: Entry Price */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Entry Asset Price</span>
                    <span className="text-white font-bold tabular-nums">${futEntryPrice.toLocaleString()}</span>
                  </div>
                  <input
                    type="range"
                    min={500}
                    max={120000}
                    step={500}
                    value={futEntryPrice}
                    onChange={(e) => setFutEntryPrice(Number(e.target.value))}
                    className="w-full accent-slate-400 cursor-pointer"
                  />
                </div>

                {/* Quick Presets */}
                <div className="pt-2 border-t border-slate-800 space-y-2">
                  <div className="text-[11px] font-mono text-slate-400">Quick Learning Scenarios</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFutSide('LONG');
                        setFutLeverage(10);
                        setFutMovePct(-12);
                      }}
                      className="px-3 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-rose-300 text-left cursor-pointer"
                    >
                      10x Crash (-12%)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFutSide('LONG');
                        setFutLeverage(3);
                        setFutMovePct(-12);
                      }}
                      className="px-3 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-emerald-300 text-left cursor-pointer"
                    >
                      3x Survival (-12%)
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* LAB 2: GRID BOT & REGIME PLAYGROUND */}
          {activeLab === 'grid' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono text-slate-400">
                      02 · Grid Range & Market Regime Simulator
                    </div>
                    <h2 className="text-lg font-bold text-white mt-0.5">
                      {gridCount} Grid Levels · ${gridSim.lowerBound} – ${gridSim.upperBound} ({gridRegime})
                    </h2>
                  </div>
                  <span className="text-xs font-mono font-bold text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-1 rounded-lg whitespace-nowrap shrink-0">
                    Best Fit: {gridSim.recommendedStrategy}
                  </span>
                </div>

                {/* Live Interactive SVG Grid Chart */}
                <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-3">
                  <svg
                    viewBox={`0 0 ${gridChartData.width} ${gridChartData.height}`}
                    className="w-full h-56 overflow-visible"
                    role="img"
                    aria-label="Simulated grid trading price path and fills"
                  >
                    {/* Grid Level Lines */}
                    {gridSim.gridLevels.map((lvl, idx) => {
                      const y = gridChartData.toY(lvl);
                      return (
                        <g key={idx}>
                          <line
                            x1={gridChartData.padX}
                            y1={y}
                            x2={gridChartData.width - gridChartData.padX}
                            y2={y}
                            stroke="rgba(148, 163, 184, 0.18)"
                            strokeDasharray="4 4"
                            strokeWidth="1"
                          />
                          <text
                            x={gridChartData.padX - 4}
                            y={y + 3}
                            textAnchor="end"
                            fill="rgba(148, 163, 184, 0.55)"
                            fontSize="9"
                            fontFamily="monospace"
                          >
                            {lvl.toFixed(0)}
                          </text>
                        </g>
                      );
                    })}

                    {/* Price Path Line */}
                    <polyline
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={gridChartData.polyline}
                    />

                    {/* Fill Markers */}
                    {gridSim.points.map((pt, idx) => {
                      const cx = gridChartData.toX(idx);
                      const cy = gridChartData.toY(pt.price);
                      if (pt.action === 'HOLD') {
                        return (
                          <circle
                            key={pt.step}
                            cx={cx}
                            cy={cy}
                            r="2.5"
                            fill="#64748b"
                          />
                        );
                      }
                      const isBuy = pt.action === 'BUY';
                      return (
                        <g key={pt.step}>
                          <circle
                            cx={cx}
                            cy={cy}
                            r="6.5"
                            fill={isBuy ? '#10b981' : '#f59e0b'}
                            stroke="#020617"
                            strokeWidth="1.5"
                          />
                          <text
                            x={cx}
                            y={cy + 3}
                            textAnchor="middle"
                            fill="#020617"
                            fontSize="8"
                            fontWeight="bold"
                            fontFamily="monospace"
                          >
                            {isBuy ? 'B' : 'S'}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800/80">
                    <div>
                      <div className="text-[11px] font-mono text-slate-400">Grid Fills (Buy / Sell)</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-white mt-0.5">
                        {gridSim.buyFills}B / {gridSim.sellFills}S
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-mono text-slate-400">Realized Grid Cash</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-emerald-400 mt-0.5">
                        +${gridSim.realizedGridProfitUsdt.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-mono text-slate-400">Inventory Floating</div>
                      <div
                        className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                          gridSim.unrealizedInventoryPnlUsdt >= 0 ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        {gridSim.unrealizedInventoryPnlUsdt >= 0 ? '+' : ''}$
                        {gridSim.unrealizedInventoryPnlUsdt.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-mono text-slate-400">Net Outcome</div>
                      <div
                        className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                          gridSim.totalNetPnlUsdt >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {gridSim.totalNetPnlUsdt >= 0 ? '+' : ''}${gridSim.totalNetPnlUsdt.toFixed(2)} ({gridSim.roiPercent >= 0 ? '+' : ''}{gridSim.roiPercent}%)
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-300 bg-slate-950/60 border border-slate-800/80 rounded-xl p-3.5">
                  <p className="leading-relaxed">
                    {gridRegime === 'SIDEWAYS'
                      ? 'Sideways ranges let Grid bots repeatedly buy lower levels (B) and harvest profit on bounces (S).'
                      : gridRegime === 'DOWNTREND'
                      ? 'Notice how Grid bots accumulate losing inventory in one-way downtrends—switch to DCA + Stop-Loss or wait for RSI stabilization.'
                      : 'Strong trends break above grid bounds; Trend Following or Trailing Buy captures full upside without capping sells.'}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      handleDeploySetup(gridSim.recommendedStrategy, {
                        investmentAmount: gridInvestment,
                        gridCount,
                        takeProfitPercent: 2.5,
                        stopLossPercent: 5,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 text-emerald-300 border border-emerald-500/30 font-mono font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <span>Deploy {gridSim.recommendedStrategy}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Right Zone: Grid Controls */}
              <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
                <h3 className="text-sm font-bold text-white">Market Regime & Grid Controls</h3>

                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'SIDEWAYS', label: 'Sideways Chop' },
                      { id: 'UPTREND', label: 'Strong Uptrend' },
                      { id: 'DOWNTREND', label: 'Sharp Downtrend' },
                      { id: 'VOLATILE', label: 'Volatile Swings' },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setGridRegime(r.id)}
                      className={`px-3 py-2 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                        gridRegime === r.id
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                          : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Grid Levels Count</span>
                    <span className="text-cyan-300 font-bold tabular-nums">{gridCount} levels</span>
                  </div>
                  <input
                    type="range"
                    min={3}
                    max={20}
                    step={1}
                    value={gridCount}
                    onChange={(e) => setGridCount(Number(e.target.value))}
                    className="w-full accent-cyan-400 cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Price Range Width</span>
                    <span className="text-white font-bold tabular-nums">±{(gridWidthPct / 2).toFixed(1)}% ({gridWidthPct}% total)</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={30}
                    step={2}
                    value={gridWidthPct}
                    onChange={(e) => setGridWidthPct(Number(e.target.value))}
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Allocated Capital</span>
                    <span className="text-white font-bold tabular-nums">${gridInvestment} USDT</span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={5000}
                    step={100}
                    value={gridInvestment}
                    onChange={(e) => setGridInvestment(Number(e.target.value))}
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}

          {/* LAB 3: POSITION SIZING & CIRCUIT BREAKER CALCULATOR */}
          {activeLab === 'sizing' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono text-slate-400">
                      03 · Institutional Position Sizing & Daily Circuit Breaker
                    </div>
                    <h2 className="text-lg font-bold text-white mt-0.5">
                      Recommended Notional: ${sizingSim.recommendedNotionalUsdt.toLocaleString()} USDT
                    </h2>
                  </div>

                  <span
                    className={`px-3 py-1 rounded-lg text-xs font-mono font-bold border whitespace-nowrap shrink-0 ${
                      sizingSim.safetyGrade === 'CONSERVATIVE'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : sizingSim.safetyGrade === 'BALANCED'
                        ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                        : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                    }`}
                  >
                    {sizingSim.safetyGrade} PROFILE
                  </span>
                </div>

                <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-4 space-y-4">
                  <div className="text-xs font-mono text-slate-400">
                    Capital Allocation & Worst-Case Daily Drawdown
                  </div>

                  {/* Visual Allocation Bar */}
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs font-mono tabular-nums">
                      <span className="text-slate-300">
                        Required Margin: ${sizingSim.requiredMarginUsdt.toLocaleString()} ({sizingSim.portfolioMarginSharePercent}% of account)
                      </span>
                      <span className="text-emerald-400">
                        Reserve Free: ${(accountCapital - sizingSim.requiredMarginUsdt).toFixed(0)}
                      </span>
                    </div>
                    <div className="h-3.5 bg-slate-800 rounded-full overflow-hidden flex">
                      <div
                        className="bg-cyan-500 transition-all duration-200"
                        style={{ width: `${Math.min(100, sizingSim.portfolioMarginSharePercent)}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80">
                    <div>
                      <div className="text-[11px] font-mono text-slate-400">Max Risk / Trade</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-amber-300 mt-0.5">
                        ${sizingSim.maxRiskPerTradeUsdt.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-mono text-slate-400">Position Size</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-white mt-0.5">
                        ${sizingSim.recommendedNotionalUsdt.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-mono text-slate-400">Daily Loss Cap</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-rose-400 mt-0.5">
                        -${sizingSim.maxDailyDrawdownUsdt.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-mono text-slate-400">Max Daily Drawdown</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-rose-300 mt-0.5">
                        -{sizingSim.maxDailyDrawdownPercent.toFixed(2)}%
                      </div>
                    </div>
                  </div>
                </div>

                <div className="text-xs font-mono text-slate-400 bg-slate-950/60 border border-slate-800/80 rounded-xl p-3.5">
                  Formula: Position Size = (${accountCapital} × {riskPerTradePct}%) / {stopLossPct}% Stop-Loss ={' '}
                  <span className="text-emerald-300 font-bold">${sizingSim.recommendedNotionalUsdt.toLocaleString()} USDT</span>
                </div>
              </div>

              <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
                <h3 className="text-sm font-bold text-white">Risk Rule Inputs</h3>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Total Account Capital</span>
                    <span className="text-white font-bold tabular-nums">${accountCapital.toLocaleString()} USDT</span>
                  </div>
                  <input
                    type="range"
                    min={200}
                    max={25000}
                    step={200}
                    value={accountCapital}
                    onChange={(e) => setAccountCapital(Number(e.target.value))}
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Risk Per Trade</span>
                    <span className="text-cyan-300 font-bold tabular-nums">{riskPerTradePct.toFixed(2)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={5}
                    step={0.25}
                    value={riskPerTradePct}
                    onChange={(e) => setRiskPerTradePct(Number(e.target.value))}
                    className="w-full accent-cyan-400 cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Bot Stop-Loss Distance</span>
                    <span className="text-amber-300 font-bold tabular-nums">{stopLossPct.toFixed(1)}%</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={15}
                    step={0.5}
                    value={stopLossPct}
                    onChange={(e) => setStopLossPct(Number(e.target.value))}
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Leverage (1x = Spot)</span>
                    <span className="text-white font-bold tabular-nums">{sizingLeverage}x</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    step={1}
                    value={sizingLeverage}
                    onChange={(e) => setSizingLeverage(Number(e.target.value))}
                    className="w-full accent-slate-400 cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Circuit Breaker Daily Loss Limit</span>
                    <span className="text-rose-300 font-bold tabular-nums">{dailyLossCap} losses</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={6}
                    step={1}
                    value={dailyLossCap}
                    onChange={(e) => setDailyLossCap(Number(e.target.value))}
                    className="w-full accent-rose-400 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* SECTION 2: STRUCTURED CURRICULUM (6 LESSONS) */}
      {section === 'curriculum' && (
        <section className="space-y-4">
          {/* Category Filters */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'FOUNDATIONS', 'BOTS', 'FUTURES', 'RISK'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setLessonFilter(cat);
                  setSelectedLessonIdx(0);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lessonFilter === cat
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Chapter List */}
            <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl divide-y divide-slate-800/80 overflow-hidden">
              {filteredLessons.map((lesson, idx) => {
                const isSelected = activeLesson.id === lesson.id;
                const isDone = progress.completedLessonIds.includes(lesson.id);
                return (
                  <button
                    key={lesson.id}
                    type="button"
                    onClick={() => setSelectedLessonIdx(idx)}
                    className={`w-full text-left p-4 flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-slate-800/70' : 'hover:bg-slate-800/35'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
                        <span className="text-cyan-400 font-semibold">Chapter {lesson.chapterNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span>{lesson.level}</span>
                        <span aria-hidden="true">·</span>
                        <span>{lesson.durationMinutes} min</span>
                      </div>
                      <div className="text-sm font-bold text-white leading-snug">
                        {pickLocalizedText(lesson.title, language)}
                      </div>
                    </div>
                    <div className="shrink-0 mt-1">
                      {isDone ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ChevronRight className={`w-4 h-4 ${isSelected ? 'text-cyan-400' : 'text-slate-600'}`} />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Lesson Reader */}
            <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
                  <span>
                    Chapter {activeLesson.chapterNumber} · {activeLesson.category} · {activeLesson.durationMinutes} min read
                  </span>
                  {progress.completedLessonIds.includes(activeLesson.id) && (
                    <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{copy.completedLabel}</span>
                    </span>
                  )}
                </div>

                <h2 className="text-xl font-bold text-white leading-tight text-balance">
                  {pickLocalizedText(activeLesson.title, language)}
                </h2>

                <p className="text-sm text-slate-300 leading-relaxed">
                  {pickLocalizedText(activeLesson.summary, language)}
                </p>

                {/* Formula / Core Rule */}
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 font-mono text-xs text-cyan-300">
                  {activeLesson.keyFormula}
                </div>

                {/* Key Takeaways */}
                <div className="space-y-2.5">
                  <div className="text-xs font-mono font-bold text-slate-300">Key Rules & Concepts</div>
                  <ul className="space-y-2">
                    {(activeLesson.keyTakeaways[language] || activeLesson.keyTakeaways.en).map((point, i) => (
                      <li key={i} className="flex items-start gap-2.5 text-sm text-slate-300 leading-relaxed">
                        <span className="font-mono text-xs font-bold text-emerald-400 mt-1 shrink-0 tabular-nums">
                          0{i + 1}.
                        </span>
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* AUVYQ Pro Tip */}
                <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-4 flex items-start gap-3">
                  <TrendingUp className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div className="text-xs text-emerald-200 leading-relaxed">
                    <span className="font-bold text-emerald-300">AUVYQ Workflow Tip: </span>
                    {pickLocalizedText(activeLesson.auvyqTip, language)}
                  </div>
                </div>
              </div>

              {/* Reader Footer Controls */}
              <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={selectedLessonIdx === 0}
                    onClick={() => setSelectedLessonIdx((i) => Math.max(0, i - 1))}
                    className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                  >
                    {copy.prevLesson}
                  </button>
                  <button
                    type="button"
                    disabled={selectedLessonIdx >= filteredLessons.length - 1}
                    onClick={() => setSelectedLessonIdx((i) => Math.min(filteredLessons.length - 1, i + 1))}
                    className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                  >
                    {copy.nextLesson}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleToggleLessonComplete(activeLesson.id)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    progress.completedLessonIds.includes(activeLesson.id)
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/25'
                      : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {progress.completedLessonIds.includes(activeLesson.id)
                      ? copy.completedLabel
                      : copy.markComplete}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SECTION 3: INTERACTIVE MASTERY QUIZ */}
      {section === 'quiz' && (
        <section className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs font-mono text-slate-400">
                Practical Scenarios · 8 Questions
              </div>
              <h2 className="text-lg font-bold text-white mt-0.5">
                {quizSubmitted
                  ? `Score: ${quizScore} / ${EDUCATION_QUIZ.length} (${Math.round((quizScore / EDUCATION_QUIZ.length) * 100)}%)`
                  : 'Test Your Crypto, Bot & Risk Knowledge'}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              {quizSubmitted ? (
                <button
                  type="button"
                  onClick={handleResetQuiz}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{copy.resetQuiz}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={Object.keys(quizAnswers).length < EDUCATION_QUIZ.length}
                  onClick={handleSubmitQuiz}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-bold transition-colors cursor-pointer"
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>
                    Submit Answers ({Object.keys(quizAnswers).length}/{EDUCATION_QUIZ.length})
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {EDUCATION_QUIZ.map((q, qIdx) => {
              const selected = quizAnswers[q.id];
              const options = q.options[language] || q.options.en;
              const isCorrect = selected === q.correctIndex;

              return (
                <div
                  key={q.id}
                  className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs font-mono text-slate-400">
                      <span>
                        Question 0{qIdx + 1} · {q.topic}
                      </span>
                      {quizSubmitted && (
                        <span
                          className={`font-bold ${isCorrect ? 'text-emerald-400' : 'text-rose-400'}`}
                        >
                          {isCorrect ? 'CORRECT' : 'REVIEW'}
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-white leading-snug">
                      {pickLocalizedText(q.question, language)}
                    </h3>

                    <div className="space-y-2">
                      {options.map((opt, optIdx) => {
                        const isChosen = selected === optIdx;
                        const isRightOpt = optIdx === q.correctIndex;
                        let btnStyle = 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700';

                        if (quizSubmitted) {
                          if (isRightOpt) {
                            btnStyle = 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200';
                          } else if (isChosen && !isRightOpt) {
                            btnStyle = 'bg-rose-500/15 border-rose-500/50 text-rose-200';
                          } else {
                            btnStyle = 'bg-slate-950/50 border-slate-800/70 text-slate-500';
                          }
                        } else if (isChosen) {
                          btnStyle = 'bg-cyan-500/15 border-cyan-500/50 text-cyan-200';
                        }

                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={quizSubmitted}
                            onClick={() =>
                              setQuizAnswers((prev) => ({
                                ...prev,
                                [q.id]: optIdx,
                              }))
                            }
                            className={`w-full text-left px-3.5 py-2.5 rounded-lg border text-xs leading-relaxed transition-colors cursor-pointer ${btnStyle}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {quizSubmitted && (
                    <div className="pt-3 border-t border-slate-800 text-xs text-slate-300 leading-relaxed">
                      <span className="font-mono font-bold text-cyan-300">Why: </span>
                      {pickLocalizedText(q.explanation, language)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SECTION 4: SEARCHABLE GLOSSARY */}
      {section === 'glossary' && (
        <section className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={glossarySearch}
                onChange={(e) => setGlossarySearch(e.target.value)}
                placeholder={copy.searchGlossaryPlaceholder}
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(['ALL', 'SPOT', 'FUTURES', 'BOTS', 'RISK'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setGlossaryCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    glossaryCategory === cat
                      ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {filteredGlossary.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center text-xs font-mono text-slate-400">
              No matching trading terms found.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredGlossary.map((entry) => (
                <div
                  key={entry.term}
                  className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Layers className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span>{entry.term}</span>
                    </h3>
                    <span className="text-[11px] font-mono text-slate-400">{entry.category}</span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {pickLocalizedText(entry.definition, language)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
      {/* SECTION 5: NEWS STUDY */}
      {section === 'news' && (
        <AcademyNewsStudy
          language={language}
          mode={mode}
          news={news}
          isRefreshingNews={isRefreshingNews}
          onRefreshNews={onRefreshNews}
          onAskTutor={handleAskTutorFromAcademy}
          onDeploySetup={onDeployFromAcademy}
        />
      )}

      {/* SECTION 6: UPLOADED GUIDES & STRATEGY NOTES */}
      {section === 'uploads' && (
        <AcademyUploadVault
          language={language}
          onAskTutor={handleAskTutorFromAcademy}
        />
      )}

      {/* SECTION 7: AI STUDY TUTOR CHAT */}
      {section === 'chat' && (
        <AcademyTutorChat
          language={language}
          mode={mode}
          tickers={tickers}
          bots={bots}
          orders={orders}
          pendingPrompt={pendingTutorPrompt}
          onConsumePendingPrompt={() => setPendingTutorPrompt(null)}
          onDeploySetup={onDeployFromAcademy}
        />
      )}

      {/* SECTION 8: VISUAL CHART & CANDLESTICK PATTERNS */}
      {section === 'patterns' && (
        <AcademyChartPatterns
          language={language}
          mode={mode}
          onAskTutor={handleAskTutorFromAcademy}
          onDeploySetup={onDeployFromAcademy}
        />
      )}

      {/* SECTION 9: PRE-TRADE RISK CHECKLIST & MISTAKE SHIELD */}
      {section === 'checklist' && (
        <AcademyRiskChecklist
          language={language}
          onAskTutor={handleAskTutorFromAcademy}
        />
      )}

      {/* SECTION 10: SMART TRADING INTELLIGENCE (60 SKILLS) */}
      {section === 'intelligence' && (
        <AcademySmartIntelligence
          language={language}
          tickers={tickers}
          onAskTutor={handleAskTutorFromAcademy}
        />
      )}
    </div>
  );
};
