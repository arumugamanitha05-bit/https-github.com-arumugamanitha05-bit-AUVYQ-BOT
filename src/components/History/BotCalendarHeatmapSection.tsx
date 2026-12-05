import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Filter,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { BotModel, Mode, Order } from '../../types/trading';
import { Language } from '../../services/languageService';
import {
  BotCalendarDayCell,
  buildBotCalendarHeatmap,
  CalendarBotScope,
  getMonthKeyFromDate,
  shiftMonthKey,
} from '../../services/botCalendarHeatmapService';

interface BotCalendarHeatmapSectionProps {
  orders: Order[];
  bots: BotModel[];
  language?: Language;
  modeFilter?: 'ALL' | Mode;
  selectedDateKey?: string | null;
  onSelectDateKey?: (dateKey: string | null) => void;
}

const WEEKDAY_LABELS: Record<Language, string[]> = {
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  ta: ['திங்', 'செவ்', 'புத', 'வியா', 'வெள்', 'சனி', 'ஞாயி'],
  si: ['සඳු', 'අඟ', 'බදා', 'බ්‍රහ', 'සිකු', 'සෙන', 'ඉරි'],
};

const COPY: Record<
  Language,
  {
    kicker: string;
    title: string;
    subtitle: string;
    allBots: string;
    allTrades: string;
    today: string;
    netMonthlyPnl: string;
    profitDays: string;
    lossDays: string;
    winRate: string;
    bestWorst: string;
    lossLegend: string;
    noTradesLegend: string;
    profitLegend: string;
    tradesShort: string;
    emptyMonth: string;
    jumpLatest: string;
    filterTableDay: string;
    clearDayFilter: string;
    noBotTradesOnDay: string;
    feesLabel: string;
  }
> = {
  en: {
    kicker: 'Daily Bot Performance Calendar',
    title: 'Profit & Loss Heatmap Calendar',
    subtitle: 'Green days indicate net bot profit and red days indicate net bot loss.',
    allBots: 'All Bots',
    allTrades: 'All Trades (Bots + Manual)',
    today: 'Today',
    netMonthlyPnl: 'Month Net PnL',
    profitDays: 'Profit Days',
    lossDays: 'Loss Days',
    winRate: 'Win Rate',
    bestWorst: 'Best / Worst Day',
    lossLegend: 'Net Loss',
    noTradesLegend: 'No Closed Trades',
    profitLegend: 'Net Profit',
    tradesShort: 'trades',
    emptyMonth: 'No closed bot trades recorded in this month yet.',
    jumpLatest: 'Jump to latest active month',
    filterTableDay: 'Filter History Table to Day',
    clearDayFilter: 'Show All Days',
    noBotTradesOnDay: 'No executed bot trades on this date.',
    feesLabel: 'Fees',
  },
  ta: {
    kicker: 'தினசரி பாட் செயல்திறன் நாள்காட்டி',
    title: 'லாபம் & நஷ்டம் வெப்ப வரைபட நாள்காட்டி',
    subtitle: 'பச்சை நாட்கள் நிகர லாபத்தையும், சிவப்பு நாட்கள் நிகர நஷ்டத்தையும் காட்டும்.',
    allBots: 'அனைத்து பாட்கள்',
    allTrades: 'அனைத்து வர்த்தகங்கள் (பாட் + மேனுவல்)',
    today: 'இன்று',
    netMonthlyPnl: 'மாத நிகர PnL',
    profitDays: 'லாப நாட்கள்',
    lossDays: 'நஷ்ட நாட்கள்',
    winRate: 'வெற்றி விகிதம்',
    bestWorst: 'சிறந்த / மோசமான நாள்',
    lossLegend: 'நிகர நஷ்டம்',
    noTradesLegend: 'வர்த்தகம் இல்லை',
    profitLegend: 'நிகர லாபம்',
    tradesShort: 'வர்த்தகம்',
    emptyMonth: 'இந்த மாதத்தில் பாட் வர்த்தகங்கள் எதுவும் பதிவு செய்யப்படவில்லை.',
    jumpLatest: 'சமீபத்திய வர்த்தக மாதத்திற்குச் செல்க',
    filterTableDay: 'இந்த நாளின் வரலாற்றை வடிகட்டுக',
    clearDayFilter: 'அனைத்து நாட்களும் காட்டு',
    noBotTradesOnDay: 'இந்தத் தேதியில் பாட் வர்த்தகங்கள் இல்லை.',
    feesLabel: 'கட்டணம்',
  },
  si: {
    kicker: 'දෛනික බොට් කාර්යසාධන දින දර්ශනය',
    title: 'ලාභ සහ අලාභ තාප සිතියම් දින දර්ශනය',
    subtitle: 'කොළ දින ශුද්ධ ලාභයත් රතු දින ශුද්ධ අලාභයත් පෙන්වයි.',
    allBots: 'සියලු බොට්ස්',
    allTrades: 'සියලු ගනුදෙනු',
    today: 'අද',
    netMonthlyPnl: 'මාසික ශුද්ධ PnL',
    profitDays: 'ලාභ දින',
    lossDays: 'අලාභ දින',
    winRate: 'ජයග්‍රාහී අනුපාතය',
    bestWorst: 'හොඳම / නරකම දිනය',
    lossLegend: 'ශුද්ධ අලාභය',
    noTradesLegend: 'ගනුදෙනු නැත',
    profitLegend: 'ශුද්ධ ලාභය',
    tradesShort: 'ගනුදෙනු',
    emptyMonth: 'මෙම මාසයේ සම්පූර්ණ වූ බොට් ගනුදෙනු නොමැත.',
    jumpLatest: 'නවතම ක්‍රියාකාරී මාසයට යන්න',
    filterTableDay: 'මෙම දිනයට වගුව පෙරන්න',
    clearDayFilter: 'සියලු දින පෙන්වන්න',
    noBotTradesOnDay: 'මෙම දිනයේ බොට් ගනුදෙනු නොමැත.',
    feesLabel: 'ගාස්තු',
  },
};

function formatCompactUsd(val: number): string {
  const abs = Math.abs(val);
  const sign = val > 0 ? '+' : val < 0 ? '-' : '';
  if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(1)}k`;
  if (abs >= 100) return `${sign}$${abs.toFixed(0)}`;
  return `${sign}$${abs.toFixed(2)}`;
}

function formatMonthTitle(year: number, monthIndex: number, language: Language): string {
  const d = new Date(Date.UTC(year, monthIndex, 15));
  const locale = language === 'ta' ? 'ta-IN' : language === 'si' ? 'si-LK' : 'en-US';
  try {
    return d.toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  } catch {
    return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  }
}

function getDayCellClasses(cell: BotCalendarDayCell, isSelected: boolean): string {
  const selectionRing = isSelected
    ? 'ring-2 ring-cyan-400 ring-offset-1 ring-offset-slate-900'
    : 'hover:border-slate-500';

  if (!cell.inCurrentMonth) {
    return `bg-slate-950/35 border-slate-800/40 text-slate-600 ${selectionRing}`;
  }

  if (cell.status === 'PROFIT') {
    switch (cell.intensity) {
      case 4:
        return `bg-emerald-500/85 border-emerald-400 text-slate-950 ${selectionRing}`;
      case 3:
        return `bg-emerald-600/70 border-emerald-500/80 text-white ${selectionRing}`;
      case 2:
        return `bg-emerald-800/65 border-emerald-600/70 text-emerald-50 ${selectionRing}`;
      default:
        return `bg-emerald-950/75 border-emerald-700/60 text-emerald-200 ${selectionRing}`;
    }
  }

  if (cell.status === 'LOSS') {
    switch (cell.intensity) {
      case 4:
        return `bg-red-600/85 border-red-400 text-white ${selectionRing}`;
      case 3:
        return `bg-red-700/70 border-red-500/80 text-white ${selectionRing}`;
      case 2:
        return `bg-red-800/65 border-red-600/70 text-red-50 ${selectionRing}`;
      default:
        return `bg-red-950/75 border-red-800/60 text-red-200 ${selectionRing}`;
    }
  }

  if (cell.tradesCount > 0) {
    return `bg-slate-800/70 border-slate-700 text-slate-200 ${selectionRing}`;
  }

  return `bg-slate-950/75 border-slate-800/80 text-slate-400 ${selectionRing}`;
}

export const BotCalendarHeatmapSection: React.FC<BotCalendarHeatmapSectionProps> = ({
  orders,
  bots,
  language = 'en',
  modeFilter = 'ALL',
  selectedDateKey = null,
  onSelectDateKey,
}) => {
  const copy = COPY[language] || COPY.en;
  const weekdays = WEEKDAY_LABELS[language] || WEEKDAY_LABELS.en;
  const currentMonthKey = getMonthKeyFromDate(new Date(), 'local');

  const [monthKey, setMonthKey] = useState<string>(currentMonthKey);
  const [botScope, setBotScope] = useState<CalendarBotScope>('ALL_BOTS');
  const [inspectedDateKey, setInspectedDateKey] = useState<string | null>(null);

  const heatmap = useMemo(
    () =>
      buildBotCalendarHeatmap({
        orders,
        bots,
        monthKey,
        botScope,
        modeFilter,
        timeZone: 'local',
      }),
    [orders, bots, monthKey, botScope, modeFilter]
  );

  const activeInspectedCell = useMemo(() => {
    const targetKey = selectedDateKey || inspectedDateKey || heatmap.summary.bestDay?.dateKey || heatmap.todayKey;
    return heatmap.cells.find((c) => c.dateKey === targetKey) || null;
  }, [heatmap, inspectedDateKey, selectedDateKey]);

  const monthTitle = formatMonthTitle(heatmap.summary.year, heatmap.summary.monthIndex, language);

  return (
    <section
      aria-label={copy.title}
      className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-5"
    >
      {/* Header Row: Title & Navigation / Bot Scope Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400 mb-1">
            <CalendarDays className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="text-emerald-400 font-semibold">{copy.kicker}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {heatmap.summary.activeDays}d / {heatmap.summary.totalTrades} {copy.tradesShort}
            </span>
          </div>
          <h2 className="text-lg font-bold text-white tracking-tight">{copy.title}</h2>
          <p className="text-xs text-slate-400 mt-0.5">{copy.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Bot Scope Filter */}
          <select
            aria-label="Select bot for performance calendar"
            value={botScope}
            onChange={(e) => setBotScope(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 max-w-[220px]"
          >
            <option value="ALL_BOTS">{copy.allBots}</option>
            <option value="ALL_TRADES">{copy.allTrades}</option>
            {bots.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.pair})
              </option>
            ))}
          </select>

          {/* Month Navigation Controls */}
          <div className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setMonthKey((prev) => shiftMonthKey(prev, -1))}
              aria-label="Previous month"
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-xs font-mono font-semibold text-white whitespace-nowrap min-w-[132px] text-center">
              {monthTitle}
            </span>
            <button
              type="button"
              onClick={() => setMonthKey((prev) => shiftMonthKey(prev, 1))}
              aria-label="Next month"
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {monthKey !== currentMonthKey && (
            <button
              type="button"
              onClick={() => setMonthKey(currentMonthKey)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono font-semibold text-slate-200 border border-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copy.today}
            </button>
          )}
        </div>
      </div>

      {/* Monthly Summary Strip (Hairline Divided, Zero Card-in-Card Nesting) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-3.5 border-y border-slate-800/80">
        <div>
          <span className="text-[11px] font-mono text-slate-400 block">{copy.netMonthlyPnl}</span>
          <span
            className={`text-base font-extrabold font-mono tabular-nums mt-0.5 block ${
              heatmap.summary.totalNetPnl > 0
                ? 'text-emerald-400'
                : heatmap.summary.totalNetPnl < 0
                ? 'text-red-400'
                : 'text-slate-200'
            }`}
          >
            {heatmap.summary.totalNetPnl >= 0 ? '+' : '-'}$
            {Math.abs(heatmap.summary.totalNetPnl).toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </span>
        </div>

        <div>
          <span className="text-[11px] font-mono text-slate-400 block">
            {copy.profitDays} / {copy.lossDays}
          </span>
          <div className="text-base font-extrabold font-mono tabular-nums mt-0.5 flex items-center gap-2">
            <span className="text-emerald-400 inline-flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5" />
              {heatmap.summary.profitableDays}
            </span>
            <span className="text-slate-600">/</span>
            <span className="text-red-400 inline-flex items-center gap-1">
              <TrendingDown className="w-3.5 h-3.5" />
              {heatmap.summary.losingDays}
            </span>
          </div>
        </div>

        <div>
          <span className="text-[11px] font-mono text-slate-400 block">{copy.winRate}</span>
          <span className="text-base font-extrabold font-mono tabular-nums text-white mt-0.5 block">
            {heatmap.summary.winRatePercent !== null
              ? `${heatmap.summary.winRatePercent.toFixed(1)}%`
              : '—'}
            <span className="text-[11px] font-normal text-slate-400 ml-1.5">
              ({heatmap.summary.settledTrades} settled)
            </span>
          </span>
        </div>

        <div>
          <span className="text-[11px] font-mono text-slate-400 block">{copy.bestWorst}</span>
          <div className="text-xs font-mono tabular-nums mt-1 flex flex-wrap items-center gap-2">
            <span className="text-emerald-400 font-bold">
              {heatmap.summary.bestDay
                ? `${heatmap.summary.bestDay.dateKey.slice(5)} (+$${heatmap.summary.bestDay.netPnl.toFixed(2)})`
                : '—'}
            </span>
            <span className="text-slate-600">/</span>
            <span className="text-red-400 font-bold">
              {heatmap.summary.worstDay
                ? `${heatmap.summary.worstDay.dateKey.slice(5)} (-$${Math.abs(heatmap.summary.worstDay.netPnl).toFixed(2)})`
                : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* 7-Column Heatmap Calendar Grid */}
      <div className="space-y-2">
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2 text-center">
          {weekdays.map((day) => (
            <div
              key={day}
              className="text-[11px] font-mono font-semibold text-slate-400 py-1"
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {heatmap.cells.map((cell) => {
            const isSelected =
              (selectedDateKey && selectedDateKey === cell.dateKey) ||
              (!selectedDateKey && activeInspectedCell?.dateKey === cell.dateKey);
            const hasActivity = cell.tradesCount > 0;
            const ariaPnl =
              cell.status === 'PROFIT'
                ? `Net profit +$${cell.netPnl.toFixed(2)}`
                : cell.status === 'LOSS'
                ? `Net loss -$${Math.abs(cell.netPnl).toFixed(2)}`
                : cell.tradesCount > 0
                ? `${cell.tradesCount} entry trades`
                : 'No trades';

            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() => {
                  setInspectedDateKey(cell.dateKey);
                  if (!cell.inCurrentMonth) {
                    setMonthKey(cell.dateKey.slice(0, 7));
                  }
                }}
                aria-label={`${cell.dateKey}: ${ariaPnl}`}
                className={`min-h-[64px] sm:min-h-[76px] p-1.5 sm:p-2 rounded-lg border text-left flex flex-col justify-between transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${getDayCellClasses(
                  cell,
                  Boolean(isSelected)
                )}`}
              >
                <div className="flex items-center justify-between gap-1 w-full">
                  <span
                    className={`text-[11px] font-mono font-bold tabular-nums ${
                      cell.isToday ? 'underline decoration-cyan-400 underline-offset-2' : ''
                    }`}
                  >
                    {cell.dayOfMonth}
                  </span>
                  {cell.inCurrentMonth && hasActivity && (
                    <span className="text-[9px] font-mono opacity-85 tabular-nums hidden sm:inline">
                      {cell.tradesCount}t
                    </span>
                  )}
                </div>

                {cell.inCurrentMonth && (
                  <div className="w-full mt-1">
                    {cell.status === 'PROFIT' || cell.status === 'LOSS' ? (
                      <div className="font-mono font-extrabold text-[10px] sm:text-xs tabular-nums leading-tight truncate">
                        {formatCompactUsd(cell.netPnl)}
                      </div>
                    ) : cell.buyEntryCount > 0 ? (
                      <div className="font-mono text-[9px] sm:text-[10px] text-cyan-300/90 tabular-nums truncate">
                        {cell.buyEntryCount} entry
                      </div>
                    ) : (
                      <div className="font-mono text-[10px] opacity-30">—</div>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Empty-month jump helper when data exists in another month */}
        {heatmap.summary.totalTrades === 0 && (
          <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono">
            <span>{copy.emptyMonth}</span>
            {heatmap.latestActiveMonthKey && heatmap.latestActiveMonthKey !== monthKey && (
              <button
                type="button"
                onClick={() => setMonthKey(heatmap.latestActiveMonthKey!)}
                className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 text-xs font-mono font-semibold cursor-pointer"
              >
                {copy.jumpLatest} ({heatmap.latestActiveMonthKey})
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bottom Row: Day Inspector & Color Intensity Legend */}
      <div className="pt-4 border-t border-slate-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Selected Day Breakdown */}
        <div className="space-y-1.5 flex-1 min-w-0">
          {activeInspectedCell ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span className="font-bold text-white">{activeInspectedCell.dateKey}</span>
                <span className="text-slate-600">·</span>
                <span
                  className={`font-bold tabular-nums ${
                    activeInspectedCell.status === 'PROFIT'
                      ? 'text-emerald-400'
                      : activeInspectedCell.status === 'LOSS'
                      ? 'text-red-400'
                      : 'text-slate-300'
                  }`}
                >
                  {activeInspectedCell.netPnl >= 0 ? '+' : '-'}$
                  {Math.abs(activeInspectedCell.netPnl).toFixed(2)} USDT
                </span>
                {activeInspectedCell.tradesCount > 0 && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-300 tabular-nums">
                      {activeInspectedCell.winCount}W / {activeInspectedCell.lossCount}L
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-400 tabular-nums">
                      {copy.feesLabel}: ${activeInspectedCell.feesPaid.toFixed(2)}
                    </span>
                  </>
                )}
              </div>

              {activeInspectedCell.botBreakdown.length > 0 ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-300">
                  {activeInspectedCell.botBreakdown.slice(0, 4).map((b) => (
                    <span key={b.botId} className="inline-flex items-center gap-1.5">
                      <span className="text-slate-200 font-semibold">{b.botName}</span>
                      <span className="text-slate-500">({b.pair})</span>
                      <span
                        className={
                          b.netPnl > 0
                            ? 'text-emerald-400 font-bold'
                            : b.netPnl < 0
                            ? 'text-red-400 font-bold'
                            : 'text-slate-400'
                        }
                      >
                        {b.netPnl >= 0 ? '+' : '-'}${Math.abs(b.netPnl).toFixed(2)}
                      </span>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] font-mono text-slate-500">{copy.noBotTradesOnDay}</p>
              )}

              {onSelectDateKey && activeInspectedCell.tradesCount > 0 && (
                <div className="pt-1 flex items-center gap-2">
                  {selectedDateKey === activeInspectedCell.dateKey ? (
                    <button
                      type="button"
                      onClick={() => onSelectDateKey(null)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-mono font-semibold border border-slate-700 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      <span>{copy.clearDayFilter}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSelectDateKey(activeInspectedCell.dateKey)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 text-[11px] font-mono font-semibold border border-cyan-500/35 cursor-pointer"
                    >
                      <Filter className="w-3 h-3" />
                      <span>{copy.filterTableDay}</span>
                    </button>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Heatmap Color Legend */}
        <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400 shrink-0 self-start lg:self-center">
          <span className="text-red-400">{copy.lossLegend}</span>
          <div className="flex items-center gap-1" aria-hidden="true">
            <span className="w-3.5 h-3.5 rounded bg-red-600/85 border border-red-400" />
            <span className="w-3.5 h-3.5 rounded bg-red-800/70 border border-red-600/70" />
            <span className="w-3.5 h-3.5 rounded bg-red-950/80 border border-red-800/60" />
            <span className="w-3.5 h-3.5 rounded bg-slate-950 border border-slate-800" title={copy.noTradesLegend} />
            <span className="w-3.5 h-3.5 rounded bg-emerald-950/80 border border-emerald-700/60" />
            <span className="w-3.5 h-3.5 rounded bg-emerald-800/70 border border-emerald-600/70" />
            <span className="w-3.5 h-3.5 rounded bg-emerald-500/85 border border-emerald-400" />
          </div>
          <span className="text-emerald-400">{copy.profitLegend}</span>
        </div>
      </div>
    </section>
  );
};
