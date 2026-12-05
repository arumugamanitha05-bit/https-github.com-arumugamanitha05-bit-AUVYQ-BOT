import { BotModel, Mode, Order } from '../types/trading';
import { classifyTradeOutcome } from './botExecutionEngine';

export type CalendarBotScope = 'ALL_BOTS' | 'ALL_TRADES' | string;

export interface BotDayBreakdownItem {
  botId: string;
  botName: string;
  pair: string;
  netPnl: number;
  tradesCount: number;
  winCount: number;
  lossCount: number;
}

export interface BotCalendarDayCell {
  dateKey: string; // YYYY-MM-DD
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  netPnl: number;
  grossProfit: number;
  grossLoss: number;
  feesPaid: number;
  tradesCount: number;
  settledCount: number;
  buyEntryCount: number;
  winCount: number;
  lossCount: number;
  winRatePercent: number | null;
  intensity: 0 | 1 | 2 | 3 | 4;
  status: 'PROFIT' | 'LOSS' | 'BREAKEVEN' | 'NONE';
  botBreakdown: BotDayBreakdownItem[];
  orders: Order[];
}

export interface BotCalendarMonthSummary {
  monthKey: string; // YYYY-MM
  year: number;
  monthIndex: number; // 0..11
  totalNetPnl: number;
  grossProfit: number;
  grossLoss: number;
  totalTrades: number;
  settledTrades: number;
  profitableDays: number;
  losingDays: number;
  breakevenDays: number;
  activeDays: number;
  winRatePercent: number | null;
  maxAbsDailyPnl: number;
  bestDay: { dateKey: string; netPnl: number } | null;
  worstDay: { dateKey: string; netPnl: number } | null;
}

export interface BotCalendarHeatmapResult {
  monthKey: string;
  todayKey: string;
  cells: BotCalendarDayCell[];
  summary: BotCalendarMonthSummary;
  latestActiveMonthKey: string | null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getDateKey(date: Date, timeZone: 'local' | 'utc' = 'local'): string {
  if (timeZone === 'utc') {
    return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
  }
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getMonthKeyFromDate(date: Date, timeZone: 'local' | 'utc' = 'local'): string {
  return getDateKey(date, timeZone).slice(0, 7);
}

export function extractOrderCalendarDateKey(
  rawTimestamp?: string,
  timeZone: 'local' | 'utc' = 'local'
): string {
  if (!rawTimestamp) return '';
  const trimmed = rawTimestamp.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed)) {
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
    return '';
  }
  return getDateKey(new Date(parsed), timeZone);
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const monthIdx = (Number(mStr) || 1) - 1;
  const shifted = new Date(Date.UTC(year, monthIdx + deltaMonths, 1));
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}`;
}

function computeColorIntensity(netPnl: number, maxAbsDailyPnl: number): 0 | 1 | 2 | 3 | 4 {
  const abs = Math.abs(netPnl);
  if (abs < 0.005 || maxAbsDailyPnl <= 0) return 0;
  const ratio = abs / maxAbsDailyPnl;
  if (ratio >= 0.72) return 4;
  if (ratio >= 0.42) return 3;
  if (ratio >= 0.18) return 2;
  return 1;
}

export function buildBotCalendarHeatmap(params: {
  orders: Order[];
  bots: BotModel[];
  monthKey?: string;
  botScope?: CalendarBotScope;
  modeFilter?: 'ALL' | Mode;
  timeZone?: 'local' | 'utc';
  now?: Date;
}): BotCalendarHeatmapResult {
  const {
    orders = [],
    bots = [],
    botScope = 'ALL_BOTS',
    modeFilter = 'ALL',
    timeZone = 'local',
    now = new Date(),
  } = params;

  const todayKey = getDateKey(now, timeZone);
  const targetMonthKey =
    params.monthKey && /^\d{4}-\d{2}$/.test(params.monthKey)
      ? params.monthKey
      : getMonthKeyFromDate(now, timeZone);

  const [yearStr, monthStr] = targetMonthKey.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;

  const botById = new Map<string, BotModel>();
  for (const b of bots) {
    botById.set(b.id, b);
  }

  // Filter executed/filled orders matching selected bot & mode scope
  const scopedOrders: Array<{ ord: Order; dateKey: string }> = [];
  let latestDateKey = '';

  for (const ord of orders) {
    if (ord.status !== 'FILLED' && ord.status !== 'PARTIALLY_FILLED') continue;
    const ordMode: Mode = ord.mode || (ord.isDemo ? 'PAPER' : 'LIVE');
    if (modeFilter !== 'ALL' && ordMode !== modeFilter) continue;

    if (botScope === 'ALL_BOTS') {
      if (!ord.botId) continue;
    } else if (botScope !== 'ALL_TRADES') {
      if (ord.botId !== botScope) continue;
    }

    const dateKey = extractOrderCalendarDateKey(ord.timestamp, timeZone);
    if (!dateKey) continue;
    scopedOrders.push({ ord, dateKey });
    if (!latestDateKey || dateKey > latestDateKey) {
      latestDateKey = dateKey;
    }
  }

  const latestActiveMonthKey = latestDateKey ? latestDateKey.slice(0, 7) : null;

  // Group into daily buckets across the requested month (and adjacent padding dates)
  interface DayAccum {
    netPnl: number;
    grossProfit: number;
    grossLoss: number;
    feesPaid: number;
    tradesCount: number;
    settledCount: number;
    buyEntryCount: number;
    winCount: number;
    lossCount: number;
    orders: Order[];
    perBot: Map<string, BotDayBreakdownItem>;
  }

  const dayMap = new Map<string, DayAccum>();
  const ensureDay = (dateKey: string): DayAccum => {
    let entry = dayMap.get(dateKey);
    if (!entry) {
      entry = {
        netPnl: 0,
        grossProfit: 0,
        grossLoss: 0,
        feesPaid: 0,
        tradesCount: 0,
        settledCount: 0,
        buyEntryCount: 0,
        winCount: 0,
        lossCount: 0,
        orders: [],
        perBot: new Map(),
      };
      dayMap.set(dateKey, entry);
    }
    return entry;
  };

  for (const { ord, dateKey } of scopedOrders) {
    const day = ensureDay(dateKey);
    const outcome = classifyTradeOutcome(ord);
    const rawPnl = typeof ord.pnl === 'number' && Number.isFinite(ord.pnl) ? ord.pnl : 0;

    day.tradesCount += 1;
    day.feesPaid += Number(ord.fee || 0);
    day.orders.push(ord);

    const botIdKey = ord.botId || 'manual';
    const ownerBot = ord.botId ? botById.get(ord.botId) : undefined;
    let botItem = day.perBot.get(botIdKey);
    if (!botItem) {
      botItem = {
        botId: botIdKey,
        botName: ownerBot ? ownerBot.name : ord.botId ? `Bot (${ord.symbol})` : 'Manual Trade',
        pair: ownerBot ? ownerBot.pair : ord.symbol,
        netPnl: 0,
        tradesCount: 0,
        winCount: 0,
        lossCount: 0,
      };
      day.perBot.set(botIdKey, botItem);
    }
    botItem.tradesCount += 1;

    if (outcome === 'WIN') {
      day.settledCount += 1;
      day.winCount += 1;
      day.netPnl += rawPnl;
      if (rawPnl > 0) day.grossProfit += rawPnl;
      botItem.winCount += 1;
      botItem.netPnl += rawPnl;
    } else if (outcome === 'LOSS') {
      day.settledCount += 1;
      day.lossCount += 1;
      day.netPnl += rawPnl;
      if (rawPnl < 0) day.grossLoss += Math.abs(rawPnl);
      botItem.lossCount += 1;
      botItem.netPnl += rawPnl;
    } else if (outcome === 'ENTRY') {
      day.buyEntryCount += 1;
    }
  }

  // Build Monday-first calendar grid covering the entire month
  const firstOfMonthUtc = new Date(Date.UTC(year, monthIndex, 1));
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  // Convert Sunday(0)..Saturday(6) to Monday(0)..Sunday(6)
  const firstWeekdayMonStart = (firstOfMonthUtc.getUTCDay() + 6) % 7;
  const totalSlots = Math.ceil((firstWeekdayMonStart + daysInMonth) / 7) * 7;

  // Compute maxAbsDailyPnl within the target month for color scaling
  let maxAbsDailyPnl = 0;
  let totalNetPnl = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let totalTrades = 0;
  let settledTrades = 0;
  let totalWins = 0;
  let totalLosses = 0;
  let profitableDays = 0;
  let losingDays = 0;
  let breakevenDays = 0;
  let activeDays = 0;
  let bestDay: { dateKey: string; netPnl: number } | null = null;
  let worstDay: { dateKey: string; netPnl: number } | null = null;

  for (let d = 1; d <= daysInMonth; d++) {
    const dateKey = `${yearStr}-${pad2(monthIndex + 1)}-${pad2(d)}`;
    const acc = dayMap.get(dateKey);
    if (!acc) continue;
    const dayNet = Number(acc.netPnl.toFixed(2));
    if (acc.tradesCount > 0) {
      activeDays += 1;
    }
    if (acc.settledCount > 0 || Math.abs(dayNet) >= 0.01) {
      maxAbsDailyPnl = Math.max(maxAbsDailyPnl, Math.abs(dayNet));
      if (dayNet > 0.004) {
        profitableDays += 1;
        if (!bestDay || dayNet > bestDay.netPnl) {
          bestDay = { dateKey, netPnl: dayNet };
        }
      } else if (dayNet < -0.004) {
        losingDays += 1;
        if (!worstDay || dayNet < worstDay.netPnl) {
          worstDay = { dateKey, netPnl: dayNet };
        }
      } else if (acc.settledCount > 0) {
        breakevenDays += 1;
      }
    }
    totalNetPnl += acc.netPnl;
    grossProfit += acc.grossProfit;
    grossLoss += acc.grossLoss;
    totalTrades += acc.tradesCount;
    settledTrades += acc.settledCount;
    totalWins += acc.winCount;
    totalLosses += acc.lossCount;
  }

  const cells: BotCalendarDayCell[] = [];
  for (let idx = 0; idx < totalSlots; idx++) {
    const dayOffset = idx - firstWeekdayMonStart;
    const cellDate = new Date(Date.UTC(year, monthIndex, 1 + dayOffset));
    const cYear = cellDate.getUTCFullYear();
    const cMonthIdx = cellDate.getUTCMonth();
    const cDay = cellDate.getUTCDate();
    const dateKey = `${cYear}-${pad2(cMonthIdx + 1)}-${pad2(cDay)}`;
    const inCurrentMonth = cYear === year && cMonthIdx === monthIndex;
    const acc = dayMap.get(dateKey);

    const netPnl = acc ? Number(acc.netPnl.toFixed(2)) : 0;
    const settled = acc ? acc.winCount + acc.lossCount : 0;
    const status: BotCalendarDayCell['status'] =
      !acc || (acc.settledCount === 0 && Math.abs(netPnl) < 0.005)
        ? 'NONE'
        : netPnl > 0.004
        ? 'PROFIT'
        : netPnl < -0.004
        ? 'LOSS'
        : 'BREAKEVEN';

    const botBreakdown = acc
      ? Array.from(acc.perBot.values())
          .map((item) => ({ ...item, netPnl: Number(item.netPnl.toFixed(2)) }))
          .sort((a, b) => Math.abs(b.netPnl) - Math.abs(a.netPnl))
      : [];

    cells.push({
      dateKey,
      dayOfMonth: cDay,
      inCurrentMonth,
      isToday: dateKey === todayKey,
      netPnl,
      grossProfit: acc ? Number(acc.grossProfit.toFixed(2)) : 0,
      grossLoss: acc ? Number(acc.grossLoss.toFixed(2)) : 0,
      feesPaid: acc ? Number(acc.feesPaid.toFixed(4)) : 0,
      tradesCount: acc ? acc.tradesCount : 0,
      settledCount: acc ? acc.settledCount : 0,
      buyEntryCount: acc ? acc.buyEntryCount : 0,
      winCount: acc ? acc.winCount : 0,
      lossCount: acc ? acc.lossCount : 0,
      winRatePercent: settled > 0 ? Number(((acc!.winCount / settled) * 100).toFixed(1)) : null,
      intensity: inCurrentMonth && status !== 'NONE' ? computeColorIntensity(netPnl, maxAbsDailyPnl) : 0,
      status,
      botBreakdown,
      orders: acc ? acc.orders : [],
    });
  }

  const totalSettledWL = totalWins + totalLosses;

  return {
    monthKey: targetMonthKey,
    todayKey,
    cells,
    summary: {
      monthKey: targetMonthKey,
      year,
      monthIndex,
      totalNetPnl: Number(totalNetPnl.toFixed(2)),
      grossProfit: Number(grossProfit.toFixed(2)),
      grossLoss: Number(grossLoss.toFixed(2)),
      totalTrades,
      settledTrades,
      profitableDays,
      losingDays,
      breakevenDays,
      activeDays,
      winRatePercent: totalSettledWL > 0 ? Number(((totalWins / totalSettledWL) * 100).toFixed(1)) : null,
      maxAbsDailyPnl: Number(maxAbsDailyPnl.toFixed(2)),
      bestDay,
      worstDay,
    },
    latestActiveMonthKey,
  };
}
