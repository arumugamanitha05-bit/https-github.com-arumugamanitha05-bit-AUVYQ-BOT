import {
  BotModel,
  CryptoTicker,
  DailyLossProtection,
  Mode,
  Order,
  StrategyType,
} from '../types/trading';

export interface TodayBotRowReport {
  botId: string;
  name: string;
  pair: string;
  strategy: StrategyType;
  mode: Mode;
  status: BotModel['status'];
  pausedBy?: BotModel['pausedBy'];
  pauseReason?: string;
  investmentAmount: number;
  todayTradesCount: number;
  todayBuyEntries: number;
  todayWins: number;
  todayLosses: number;
  todayRealizedPnl: number;
  todayFees: number;
  allTimeTrades: number;
  allTimePnL: number;
  hasOpenPosition: boolean;
  openPosition?: {
    quantity: number;
    entryPrice: number;
    currentPrice: number;
    unrealizedPnl: number;
  };
  activeOrdersCount: number;
  lastLogMessage?: string;
  lastLogTime?: string;
}

export interface TodayBotRunningReport {
  todayKey: string;
  generatedAtIso: string;
  modeScope: Mode | 'ALL';
  totalBots: number;
  runningBotsCount: number;
  pausedBotsCount: number;
  stoppedBotsCount: number;
  createdTodayCount: number;
  openPositionsCount: number;
  todayTotalExecutions: number;
  todayBuyEntries: number;
  todayWins: number;
  todayLosses: number;
  todayWinRatePercent: number | null;
  todayRealizedPnl: number;
  totalUnrealizedPnl: number;
  todayFeesPaid: number;
  netTodayPlusOpenPnl: number;
  circuitBreaker: {
    enabled: boolean;
    currentDayLosses: number;
    maxLossesPerDay: number;
    consecutiveLosses: number;
    consecutiveLossLimit: number;
    isTripped: boolean;
    pausedByBreakerCount: number;
  };
  botRows: TodayBotRowReport[];
}

export function extractUtcDateKey(rawTimestamp?: string): string {
  if (!rawTimestamp) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(rawTimestamp)) {
    return rawTimestamp.slice(0, 10);
  }
  const parsed = Date.parse(rawTimestamp);
  if (!Number.isFinite(parsed)) return '';
  return new Date(parsed).toISOString().split('T')[0];
}

export function buildTodayBotReport(params: {
  bots: BotModel[];
  orders: Order[];
  tickers: CryptoTicker[];
  modeScope: Mode | 'ALL';
  dailyLossProtection?: DailyLossProtection;
  now?: Date;
}): TodayBotRunningReport {
  const now = params.now ?? new Date();
  const todayKey = now.toISOString().split('T')[0];

  const scopedBots = (params.bots || []).filter(
    (b) => params.modeScope === 'ALL' || (b.mode || 'PAPER') === params.modeScope
  );
  const scopedBotIds = new Set(scopedBots.map((b) => b.id));

  const priceBySymbol = new Map<string, number>();
  for (const ticker of params.tickers || []) {
    if (ticker?.symbol && Number.isFinite(ticker.price)) {
      priceBySymbol.set(ticker.symbol, ticker.price);
    }
  }

  const todayOrders = (params.orders || []).filter((ord) => {
    if (!ord) return false;
    if (params.modeScope !== 'ALL' && (ord.mode || 'PAPER') !== params.modeScope) {
      return false;
    }
    if (!ord.botId || !scopedBotIds.has(ord.botId)) {
      return false;
    }
    return extractUtcDateKey(ord.timestamp) === todayKey;
  });

  const ordersByBotId = new Map<string, Order[]>();
  for (const ord of todayOrders) {
    if (!ord.botId) continue;
    const list = ordersByBotId.get(ord.botId) || [];
    list.push(ord);
    ordersByBotId.set(ord.botId, list);
  }

  let runningBotsCount = 0;
  let pausedBotsCount = 0;
  let stoppedBotsCount = 0;
  let createdTodayCount = 0;
  let openPositionsCount = 0;
  let pausedByBreakerCount = 0;

  let todayTotalExecutions = 0;
  let todayBuyEntries = 0;
  let todayWins = 0;
  let todayLosses = 0;
  let todayRealizedPnl = 0;
  let totalUnrealizedPnl = 0;
  let todayFeesPaid = 0;

  const botRows: TodayBotRowReport[] = scopedBots.map((bot) => {
    if (bot.status === 'RUNNING') runningBotsCount += 1;
    else if (bot.status === 'PAUSED') pausedBotsCount += 1;
    else stoppedBotsCount += 1;

    if (bot.pausedBy === 'CIRCUIT_BREAKER' || bot.pausedBy === 'BOT_LOSS_LIMIT') {
      pausedByBreakerCount += 1;
    }
    if (extractUtcDateKey(bot.createdTime) === todayKey) {
      createdTodayCount += 1;
    }

    const botTodayOrders = ordersByBotId.get(bot.id) || [];
    let botTodayTrades = 0;
    let botBuyEntries = 0;
    let botWins = 0;
    let botLosses = 0;
    let botRealizedPnl = 0;
    let botFees = 0;

    for (const ord of botTodayOrders) {
      const isExecuted = ord.status === 'FILLED' || ord.status === 'PARTIALLY_FILLED';
      if (!isExecuted) continue;

      botTodayTrades += 1;
      botFees += Number(ord.fee || 0);

      if (ord.side === 'BUY') {
        botBuyEntries += 1;
      } else if (ord.side === 'SELL') {
        const pnl = Number(ord.pnl || 0);
        botRealizedPnl += pnl;
        if (ord.outcome === 'WIN' || (!ord.outcome && pnl > 0)) {
          botWins += 1;
        } else if (ord.outcome === 'LOSS' || (!ord.outcome && pnl < 0)) {
          botLosses += 1;
        }
      }
    }

    todayTotalExecutions += botTodayTrades;
    todayBuyEntries += botBuyEntries;
    todayWins += botWins;
    todayLosses += botLosses;
    todayRealizedPnl += botRealizedPnl;
    todayFeesPaid += botFees;

    let openPosSummary: TodayBotRowReport['openPosition'];
    const hasOpenPosition = Boolean(bot.openPosition && bot.openPosition.quantity > 0);
    if (hasOpenPosition && bot.openPosition) {
      openPositionsCount += 1;
      const livePrice =
        priceBySymbol.get(bot.pair) ??
        priceBySymbol.get(bot.openPosition.symbol) ??
        bot.openPosition.entryPrice;
      const unrealizedPnl =
        (livePrice - bot.openPosition.entryPrice) * bot.openPosition.quantity -
        Number(bot.openPosition.entryFee || 0);
      totalUnrealizedPnl += unrealizedPnl;
      openPosSummary = {
        quantity: bot.openPosition.quantity,
        entryPrice: bot.openPosition.entryPrice,
        currentPrice: livePrice,
        unrealizedPnl,
      };
    }

    const latestLog = Array.isArray(bot.logs) && bot.logs.length > 0 ? bot.logs[0] : undefined;

    return {
      botId: bot.id,
      name: bot.name,
      pair: bot.pair,
      strategy: bot.strategy,
      mode: bot.mode || 'PAPER',
      status: bot.status,
      pausedBy: bot.pausedBy,
      pauseReason: bot.pauseReason,
      investmentAmount: Number(bot.config?.investmentAmount || 0),
      todayTradesCount: botTodayTrades,
      todayBuyEntries: botBuyEntries,
      todayWins: botWins,
      todayLosses: botLosses,
      todayRealizedPnl: botRealizedPnl,
      todayFees: botFees,
      allTimeTrades: Number(bot.tradesExecuted || 0),
      allTimePnL: Number(bot.totalPnL || 0),
      hasOpenPosition,
      openPosition: openPosSummary,
      activeOrdersCount: Number(bot.activeOrdersCount || 0),
      lastLogMessage: latestLog?.message,
      lastLogTime: latestLog?.timestamp,
    };
  });

  // Sort: RUNNING first, then open positions, then most today trades
  botRows.sort((a, b) => {
    const rank = (r: TodayBotRowReport) =>
      (r.status === 'RUNNING' ? 100 : r.status === 'PAUSED' ? 10 : 0) +
      (r.hasOpenPosition ? 50 : 0) +
      Math.min(40, r.todayTradesCount);
    return rank(b) - rank(a);
  });

  const closedTodayCount = todayWins + todayLosses;
  const todayWinRatePercent =
    closedTodayCount > 0 ? (todayWins / closedTodayCount) * 100 : null;

  const prot = params.dailyLossProtection;
  const isTodayLossDate = prot?.lastLossDate === todayKey;

  return {
    todayKey,
    generatedAtIso: now.toISOString(),
    modeScope: params.modeScope,
    totalBots: scopedBots.length,
    runningBotsCount,
    pausedBotsCount,
    stoppedBotsCount,
    createdTodayCount,
    openPositionsCount,
    todayTotalExecutions,
    todayBuyEntries,
    todayWins,
    todayLosses,
    todayWinRatePercent,
    todayRealizedPnl,
    totalUnrealizedPnl,
    todayFeesPaid,
    netTodayPlusOpenPnl: todayRealizedPnl + totalUnrealizedPnl,
    circuitBreaker: {
      enabled: Boolean(prot?.enabled ?? true),
      currentDayLosses: isTodayLossDate ? Number(prot?.currentDayLosses || 0) : 0,
      maxLossesPerDay: Number(prot?.maxLossesPerDay || 3),
      consecutiveLosses: Number(prot?.consecutiveLosses || 0),
      consecutiveLossLimit: Number(prot?.consecutiveLossLimit || 3),
      isTripped: Boolean(prot?.isCircuitBreakerTripped),
      pausedByBreakerCount,
    },
    botRows,
  };
}

function fmtUsd(val: number, signed = false): string {
  const abs = Math.abs(val).toFixed(2);
  if (!signed) return `$${abs}`;
  return val >= 0 ? `+$${abs}` : `-$${abs}`;
}

export function formatTodayBotReportText(
  report: TodayBotRunningReport,
  lang: 'ta' | 'en' | 'si' = 'ta'
): string {
  if (lang === 'ta') {
    const lines = [
      `📊 AUVYQ — இன்றைய பாட் செயல்பாட்டு அறிக்கை (${report.todayKey})`,
      `பிரிவு (Mode): ${report.modeScope} | Spot Paper Trading`,
      `────────────────────────────────────`,
      `🤖 பாட்கள் நிலை: மொத்தம் ${report.totalBots} | இயங்கும் (RUNNING): ${report.runningBotsCount} | நிறுத்தப்பட்டவை (PAUSED): ${report.pausedBotsCount} | Open Positions: ${report.openPositionsCount}`,
      `📈 இன்றைய வர்த்தகங்கள்: ${report.todayTotalExecutions} (Buy Entries: ${report.todayBuyEntries} | வெற்றி: ${report.todayWins} | நஷ்டம்: ${report.todayLosses}${report.todayWinRatePercent !== null ? ` | Win Rate: ${report.todayWinRatePercent.toFixed(1)}%` : ''})`,
      `💰 இன்றைய Realized PnL: ${fmtUsd(report.todayRealizedPnl, true)} | Open Unrealized PnL: ${fmtUsd(report.totalUnrealizedPnl, true)} | கட்டணம் (Fees): ${fmtUsd(report.todayFeesPaid)}`,
      `🛡️ Daily Loss Circuit Breaker: ${report.circuitBreaker.currentDayLosses}/${report.circuitBreaker.maxLossesPerDay} (${report.circuitBreaker.isTripped ? 'நிறுத்தப்பட்டது / TRIPPED' : 'பாதுகாப்பாக உள்ளது / OK'})`,
      ``,
      `📋 பாட் வாரியான விவரம்:`,
    ];

    if (report.botRows.length === 0) {
      lines.push(`• இந்தப் பிரிவில் இன்று பாட்கள் எதுவும் இல்லை.`);
    } else {
      report.botRows.forEach((b, idx) => {
        const statusTa =
          b.status === 'RUNNING'
            ? 'இயங்குகிறது (RUNNING)'
            : b.status === 'PAUSED'
            ? 'நிறுத்தப்பட்டது (PAUSED)'
            : 'முடிந்தது (STOPPED)';
        lines.push(
          `${idx + 1}. ${b.name} (${b.pair} · ${b.strategy} · ${b.mode}) — ${statusTa}`
        );
        lines.push(
          `   முதலீடு: ${fmtUsd(b.investmentAmount)} | இன்று: ${b.todayTradesCount} வர்த்தகம் (${b.todayWins}W/${b.todayLosses}L) | இன்றைய PnL: ${fmtUsd(b.todayRealizedPnl, true)} | மொத்த PnL: ${fmtUsd(b.allTimePnL, true)}`
        );
        if (b.openPosition) {
          lines.push(
            `   Open Position: ${b.openPosition.quantity.toFixed(6)} @ ${fmtUsd(b.openPosition.entryPrice)} → ${fmtUsd(b.openPosition.currentPrice)} (${fmtUsd(b.openPosition.unrealizedPnl, true)})`
          );
        }
        if (b.lastLogMessage) {
          lines.push(`   கடைசி பதிவு: ${b.lastLogMessage}`);
        }
      });
    }
    return lines.join('\n');
  }

  const lines = [
    `AUVYQ — Today's Bot Running Report (${report.todayKey})`,
    `Mode Scope: ${report.modeScope}`,
    `Bots: ${report.totalBots} total | ${report.runningBotsCount} RUNNING | ${report.pausedBotsCount} PAUSED | ${report.openPositionsCount} Open Positions`,
    `Today's Executions: ${report.todayTotalExecutions} (Buys: ${report.todayBuyEntries} | Wins: ${report.todayWins} | Losses: ${report.todayLosses}${report.todayWinRatePercent !== null ? ` | Win Rate: ${report.todayWinRatePercent.toFixed(1)}%` : ''})`,
    `Today Realized PnL: ${fmtUsd(report.todayRealizedPnl, true)} | Open Unrealized PnL: ${fmtUsd(report.totalUnrealizedPnl, true)} | Fees: ${fmtUsd(report.todayFeesPaid)}`,
    `Circuit Breaker: ${report.circuitBreaker.currentDayLosses}/${report.circuitBreaker.maxLossesPerDay} (${report.circuitBreaker.isTripped ? 'TRIPPED' : 'ARMED'})`,
    '',
    'Per-Bot Breakdown:',
  ];
  report.botRows.forEach((b, idx) => {
    lines.push(
      `${idx + 1}. ${b.name} (${b.pair} · ${b.strategy} · ${b.mode}) — ${b.status} | Today: ${b.todayTradesCount} trades (${b.todayWins}W/${b.todayLosses}L), PnL ${fmtUsd(b.todayRealizedPnl, true)} | All-time PnL ${fmtUsd(b.allTimePnL, true)}`
    );
  });
  return lines.join('\n');
}
