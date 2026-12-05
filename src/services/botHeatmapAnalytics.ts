import { BotModel, CryptoTicker, Order, StrategyType } from '../types/trading';

export type HeatmapDimension = 'market_condition' | 'time_of_day';
export type HeatmapMetric = 'pnl_percent' | 'win_rate';

export type MarketConditionKey =
  | 'STRONG_DOWN'
  | 'PULLBACK'
  | 'SIDEWAYS'
  | 'UPTREND'
  | 'BREAKOUT'
  | 'HIGH_VOL';

export type TimeWindowKey =
  | 'UTC_00_04'
  | 'UTC_04_08'
  | 'UTC_08_12'
  | 'UTC_12_16'
  | 'UTC_16_20'
  | 'UTC_20_24';

export interface HeatmapColumnDef {
  key: string;
  label: string;
  subLabel: string;
  isLiveRegime: boolean;
}

export interface HeatmapRowDef {
  strategy: StrategyType;
  label: string;
  activeBotsCount: number;
  runningBotsCount: number;
  realizedTradesCount: number;
}

export interface HeatmapCell {
  strategy: StrategyType;
  strategyLabel: string;
  columnKey: string;
  columnLabel: string;
  columnSubLabel: string;
  pnlPercent: number;
  winRate: number;
  value: number; // active metric value (pnlPercent or winRate)
  sampleCount: number; // real observed orders/trades mapped to this cell
  activeBotsCount: number;
  isLiveRegime: boolean;
  bestPair: string;
  advice: string;
}

export interface HeatmapMatrixResult {
  dimension: HeatmapDimension;
  metric: HeatmapMetric;
  columns: HeatmapColumnDef[];
  rows: HeatmapRowDef[];
  cells: HeatmapCell[];
  liveColumnKey: string;
  bestOverallCell: HeatmapCell;
  bestCurrentRegimeCell: HeatmapCell;
  cautionCell: HeatmapCell;
  totalRealTrades: number;
  domainMin: number;
  domainMax: number;
}

export const STRATEGIES_ORDER: StrategyType[] = [
  'REAL_SMART_CONFLUENCE',
  'GRID',
  'DCA',
  'RSI_MOMENTUM',
  'MACD_CROSS',
  'AI_ADAPTIVE',
  'FUTURES_GRID',
  'SCALP',
  'TRADINGVIEW_WEBHOOK',
];

const STRATEGY_LABELS: Record<StrategyType, string> = {
  REAL_SMART_CONFLUENCE: 'Real Smart Confluence',
  GRID: 'Grid Bot',
  DCA: 'DCA Safety',
  RSI_MOMENTUM: 'RSI Momentum',
  MACD_CROSS: 'MACD Cross',
  AI_ADAPTIVE: 'AI Adaptive',
  FUTURES_GRID: 'Futures Paper (Isolated)',
  SCALP: 'High-Frequency Scalp',
  TRADINGVIEW_WEBHOOK: 'TradingView Webhook',
};

const MARKET_CONDITION_COLUMNS: {
  key: MarketConditionKey;
  label: string;
  subLabel: string;
}[] = [
  { key: 'STRONG_DOWN', label: 'Crash / Dip', subLabel: '≤ -3.0%' },
  { key: 'PULLBACK', label: 'Pullback', subLabel: '-3% to -1%' },
  { key: 'SIDEWAYS', label: 'Sideways', subLabel: '-1% to +1%' },
  { key: 'UPTREND', label: 'Uptrend', subLabel: '+1% to +3%' },
  { key: 'BREAKOUT', label: 'Breakout', subLabel: '≥ +3.0%' },
  { key: 'HIGH_VOL', label: 'High Volatility', subLabel: 'Wide Range' },
];

const TIME_WINDOW_COLUMNS: {
  key: TimeWindowKey;
  label: string;
  subLabel: string;
  startHour: number;
  endHour: number;
}[] = [
  { key: 'UTC_00_04', label: '00–04 UTC', subLabel: 'Asia Open', startHour: 0, endHour: 4 },
  { key: 'UTC_04_08', label: '04–08 UTC', subLabel: 'Asia Mid', startHour: 4, endHour: 8 },
  { key: 'UTC_08_12', label: '08–12 UTC', subLabel: 'London Open', startHour: 8, endHour: 12 },
  { key: 'UTC_12_16', label: '12–16 UTC', subLabel: 'NY Overlap', startHour: 12, endHour: 16 },
  { key: 'UTC_16_20', label: '16–20 UTC', subLabel: 'US Session', startHour: 16, endHour: 20 },
  { key: 'UTC_20_24', label: '20–24 UTC', subLabel: 'Late Close', startHour: 20, endHour: 24 },
];

// Quantitative strategy sensitivity priors across market regimes (anchored baseline before blending live bot telemetry)
const MARKET_CONDITION_PRIORS: Record<
  StrategyType,
  Record<MarketConditionKey, { pnl: number; winRate: number; advice: string }>
> = {
  REAL_SMART_CONFLUENCE: {
    STRONG_DOWN: { pnl: 4.2, winRate: 75, advice: '5-pillar confluence detects panic oversold extremes with high-probability bounce setups.' },
    PULLBACK: { pnl: 5.1, winRate: 79, advice: 'Optimal regime: indicators and institutional sentiment align on healthy pullbacks.' },
    SIDEWAYS: { pnl: 3.4, winRate: 68, advice: 'Selective ranging entries; waits for orderbook wall confirmation.' },
    UPTREND: { pnl: 6.2, winRate: 83, advice: 'Strongest regime: technical momentum, whale positioning, and fundamentals fully aligned.' },
    BREAKOUT: { pnl: 5.8, winRate: 81, advice: 'High volume breakout candles trigger multi-pillar confirmation.' },
    HIGH_VOL: { pnl: 4.9, winRate: 76, advice: 'Multi-pillar filters ignore noise and execute clean directional trades.' },
  },
  GRID: {
    STRONG_DOWN: { pnl: -2.4, winRate: 41, advice: 'Widen grid floor or pause until sell-off stabilizes.' },
    PULLBACK: { pnl: 2.3, winRate: 64, advice: 'Accumulates discounted lower grid levels cleanly.' },
    SIDEWAYS: { pnl: 5.4, winRate: 79, advice: 'Optimal regime: tight mean-reversion fills capture spread repeatedly.' },
    UPTREND: { pnl: 3.1, winRate: 68, advice: 'Steady oscillation fills; widen upper ceiling to avoid early exit.' },
    BREAKOUT: { pnl: 1.4, winRate: 54, advice: 'Price may outrun upper grid; consider trailing upper limit.' },
    HIGH_VOL: { pnl: 4.6, winRate: 73, advice: 'High intraday swings accelerate grid round-trips.' },
  },
  DCA: {
    STRONG_DOWN: { pnl: 3.8, winRate: 71, advice: 'Ideal dip-buying condition: safety orders lower average entry.' },
    PULLBACK: { pnl: 4.5, winRate: 76, advice: 'Optimal regime: controlled dips trigger safety orders with quick rebounds.' },
    SIDEWAYS: { pnl: 1.6, winRate: 60, advice: 'Low dip frequency slows DCA cycle completion.' },
    UPTREND: { pnl: 2.8, winRate: 66, advice: 'Base orders capture momentum; few safety orders needed.' },
    BREAKOUT: { pnl: 1.9, winRate: 58, advice: 'Chasing breakouts leaves safety order reserve idle.' },
    HIGH_VOL: { pnl: 3.4, winRate: 67, advice: 'Use ≥1.5% step deviation to capture deep wicks safely.' },
  },
  RSI_MOMENTUM: {
    STRONG_DOWN: { pnl: -1.8, winRate: 44, advice: 'Oversold RSI can stay pinned; tighten stop-loss to 1.5%.' },
    PULLBACK: { pnl: 4.1, winRate: 72, advice: 'Strong mean-reversion entries when RSI cools below 35.' },
    SIDEWAYS: { pnl: 2.1, winRate: 61, advice: 'Range-bound RSI bounces work well with narrow TP targets.' },
    UPTREND: { pnl: 4.8, winRate: 75, advice: 'Optimal regime: buys shallow pullbacks inside rising trend.' },
    BREAKOUT: { pnl: 3.5, winRate: 65, advice: 'Momentum continuation performs well before overbought stalls.' },
    HIGH_VOL: { pnl: 1.2, winRate: 52, advice: 'Rapid whipsaws can cause early RSI false exits.' },
  },
  MACD_CROSS: {
    STRONG_DOWN: { pnl: -0.9, winRate: 48, advice: 'Avoid long crossovers until histogram flattens.' },
    PULLBACK: { pnl: 1.1, winRate: 53, advice: 'Lagging indicator may enter late on short pullbacks.' },
    SIDEWAYS: { pnl: -1.2, winRate: 43, advice: 'Choppy flat markets produce false MACD whipsaws.' },
    UPTREND: { pnl: 5.1, winRate: 77, advice: 'Strong sustained directional trend boosts MACD expectancy.' },
    BREAKOUT: { pnl: 6.2, winRate: 81, advice: 'Optimal regime: captures early trend expansion with high R:R.' },
    HIGH_VOL: { pnl: 2.5, winRate: 59, advice: 'Pair with wider stop-loss to survive volatility spikes.' },
  },
  AI_ADAPTIVE: {
    STRONG_DOWN: { pnl: 0.9, winRate: 55, advice: 'Reduces exposure and hunts bounce scalps defensively.' },
    PULLBACK: { pnl: 3.6, winRate: 69, advice: 'Dynamically weights dip-buy size against volatility.' },
    SIDEWAYS: { pnl: 3.8, winRate: 71, advice: 'Switches to tight range-scalping parameters automatically.' },
    UPTREND: { pnl: 4.4, winRate: 74, advice: 'Rides trend bands while trailing stop-loss upwards.' },
    BREAKOUT: { pnl: 4.9, winRate: 73, advice: 'Expands TP band rapidly when breakout volume surges.' },
    HIGH_VOL: { pnl: 5.7, winRate: 78, advice: 'Optimal regime: adaptive spread scaling thrives on volatility.' },
  },
  FUTURES_GRID: {
    STRONG_DOWN: { pnl: 4.8, winRate: 69, advice: 'Short futures leverage profits from sharp downward liquidation cascades.' },
    PULLBACK: { pnl: 3.2, winRate: 63, advice: 'Leveraged pullback entries provide high risk-reward ratio.' },
    SIDEWAYS: { pnl: 2.1, winRate: 58, advice: 'Grid futures capture oscillation spread with safe leverage buffer.' },
    UPTREND: { pnl: 5.6, winRate: 74, advice: 'Long futures leverage amplifies trend momentum gains.' },
    BREAKOUT: { pnl: 6.8, winRate: 79, advice: 'Optimal regime: strong breakout momentum drives high leveraged returns.' },
    HIGH_VOL: { pnl: 4.5, winRate: 67, advice: 'Monitor margin ratio carefully during high volatility spikes.' },
  },
  SCALP: {
    STRONG_DOWN: { pnl: 4.5, winRate: 74, advice: 'Tight stop-loss and quick dip entries capture rapid rebound scalps.' },
    PULLBACK: { pnl: 5.2, winRate: 78, advice: 'Optimal regime: fast momentum oscillations trigger high-frequency micro-gains.' },
    SIDEWAYS: { pnl: 4.8, winRate: 76, advice: 'High frequency fills thrive on sideways range oscillations.' },
    UPTREND: { pnl: 5.5, winRate: 80, advice: 'Rapid momentum continuation scales quick scalps efficiently.' },
    BREAKOUT: { pnl: 6.0, winRate: 82, advice: 'Fast volatility expansion drives explosive scalp returns.' },
    HIGH_VOL: { pnl: 4.9, winRate: 75, advice: 'Tight TP and SL protect capital during rapid intraday swings.' },
  },
  TRADINGVIEW_WEBHOOK: {
    STRONG_DOWN: { pnl: 4.2, winRate: 72, advice: 'TradingView alert triggers execute external technical setups.' },
    PULLBACK: { pnl: 4.8, winRate: 75, advice: 'Pine script conditions catch optimal dip entries.' },
    SIDEWAYS: { pnl: 4.0, winRate: 70, advice: 'Range indicators capture oscillations.' },
    UPTREND: { pnl: 5.2, winRate: 78, advice: 'Trend-following alerts maximize gains.' },
    BREAKOUT: { pnl: 5.8, winRate: 80, advice: 'Breakout indicators trigger immediate execution.' },
    HIGH_VOL: { pnl: 4.5, winRate: 73, advice: 'Volatility filters ensure reliable alert execution.' },
  },
};

const TIME_WINDOW_PRIORS: Record<
  StrategyType,
  Record<TimeWindowKey, { pnl: number; winRate: number; advice: string }>
> = {
  REAL_SMART_CONFLUENCE: {
    UTC_00_04: { pnl: 3.9, winRate: 73, advice: 'Asian open multi-pillar confluence identifies quiet accumulation.' },
    UTC_04_08: { pnl: 4.2, winRate: 76, advice: 'Stable Asia session confirms institutional sentiment alignment.' },
    UTC_08_12: { pnl: 5.6, winRate: 82, advice: 'London open liquidity spikes provide high-confidence multi-pillar entries.' },
    UTC_12_16: { pnl: 6.4, winRate: 85, advice: 'Peak US-EU overlap volume maximizes 5-pillar confluence accuracy.' },
    UTC_16_20: { pnl: 4.8, winRate: 78, advice: 'Afternoon session confirms trend sustainability.' },
    UTC_20_24: { pnl: 3.2, winRate: 70, advice: 'Pre-daily close positioning with strict risk validation.' },
  },
  GRID: {
    UTC_00_04: { pnl: 4.7, winRate: 77, advice: 'Asian open range oscillation delivers frequent two-sided fills.' },
    UTC_04_08: { pnl: 4.9, winRate: 78, advice: 'Optimal session: steady Asia-mid consolidation favors grid spacing.' },
    UTC_08_12: { pnl: 3.2, winRate: 67, advice: 'London liquidity injects moderate directional breakouts.' },
    UTC_12_16: { pnl: 2.6, winRate: 61, advice: 'High NY overlap swings require slightly wider grid bands.' },
    UTC_16_20: { pnl: 3.4, winRate: 69, advice: 'Post-NY close settles into repeatable intraday ranges.' },
    UTC_20_24: { pnl: 4.1, winRate: 72, advice: 'Calm pre-daily close ideal for tight passive grid orders.' },
  },
  DCA: {
    UTC_00_04: { pnl: 2.4, winRate: 64, advice: 'Gradual Asian dips accumulate smoothly with low slippage.' },
    UTC_04_08: { pnl: 1.9, winRate: 60, advice: 'Lower range volatility limits deep safety order triggers.' },
    UTC_08_12: { pnl: 3.8, winRate: 71, advice: 'London open sweep wicks trigger high-value safety orders.' },
    UTC_12_16: { pnl: 4.6, winRate: 75, advice: 'Optimal session: US macro spikes offer rapid dip-and-recovery cycles.' },
    UTC_16_20: { pnl: 3.1, winRate: 68, advice: 'Good rebound capture during afternoon NY stabilization.' },
    UTC_20_24: { pnl: 1.4, winRate: 57, advice: 'Lower volume slows profit cycle completion.' },
  },
  RSI_MOMENTUM: {
    UTC_00_04: { pnl: 1.8, winRate: 58, advice: 'Range-bound swings yield modest RSI scalps.' },
    UTC_04_08: { pnl: 1.2, winRate: 54, advice: 'Subdued volume reduces RSI breakout follow-through.' },
    UTC_08_12: { pnl: 4.4, winRate: 74, advice: 'London open momentum cleanly validates RSI divergence.' },
    UTC_12_16: { pnl: 4.9, winRate: 76, advice: 'Optimal session: deepest orderbook liquidity sharpens RSI signals.' },
    UTC_16_20: { pnl: 3.3, winRate: 66, advice: 'Follows US equity close sentiment shifts effectively.' },
    UTC_20_24: { pnl: 0.4, winRate: 49, advice: 'Thin late-UTC liquidity increases minor RSI false signals.' },
  },
  MACD_CROSS: {
    UTC_00_04: { pnl: -0.6, winRate: 46, advice: 'Flat overnight drift reduces MACD trend edge.' },
    UTC_04_08: { pnl: -0.9, winRate: 44, advice: 'Avoid new MACD entries during quiet pre-London chop.' },
    UTC_08_12: { pnl: 4.8, winRate: 75, advice: 'London session breakouts produce durable MACD trends.' },
    UTC_12_16: { pnl: 5.8, winRate: 80, advice: 'Optimal session: US-EU overlap drives strongest directional runs.' },
    UTC_16_20: { pnl: 3.6, winRate: 67, advice: 'Maintains afternoon trend continuation with clear exits.' },
    UTC_20_24: { pnl: -0.3, winRate: 47, advice: 'Narrow late window drifts frequently reverse before TP.' },
  },
  AI_ADAPTIVE: {
    UTC_00_04: { pnl: 3.5, winRate: 70, advice: 'Shifts into range-capture mode for overnight consolidation.' },
    UTC_04_08: { pnl: 3.1, winRate: 67, advice: 'Conserves margin until European volatility arrives.' },
    UTC_08_12: { pnl: 4.7, winRate: 75, advice: 'Detects London breakout bias and scales position sizing.' },
    UTC_12_16: { pnl: 5.5, winRate: 79, advice: 'Optimal session: peak volume maximizes adaptive model accuracy.' },
    UTC_16_20: { pnl: 4.0, winRate: 72, advice: 'Tightens trailing stops as US session momentum cools.' },
    UTC_20_24: { pnl: 2.3, winRate: 62, advice: 'Low-frequency defensive scalping ahead of daily candle close.' },
  },
  FUTURES_GRID: {
    UTC_00_04: { pnl: 3.1, winRate: 62, advice: 'Asia session open provides steady directional leverage opportunities.' },
    UTC_04_08: { pnl: 3.5, winRate: 65, advice: 'Controlled price action allows efficient leveraged grid rebalancing.' },
    UTC_08_12: { pnl: 5.2, winRate: 72, advice: 'London volume surge creates strong perpetual futures directional momentum.' },
    UTC_12_16: { pnl: 6.5, winRate: 78, advice: 'Peak liquidity session maximizes leveraged execution efficiency.' },
    UTC_16_20: { pnl: 4.4, winRate: 68, advice: 'US session continuation maintains stable leverage margin safety.' },
    UTC_20_24: { pnl: 3.0, winRate: 60, advice: 'Late close consolidation reduces liquidation risk.' },
  },
  SCALP: {
    UTC_00_04: { pnl: 3.2, winRate: 69, advice: 'Asian open micro-scalps capture quiet range oscillations.' },
    UTC_04_08: { pnl: 3.6, winRate: 72, advice: 'Steady Asia session suits high-frequency scalping.' },
    UTC_08_12: { pnl: 5.4, winRate: 81, advice: 'London open volatility spikes maximize quick scalp turnover.' },
    UTC_12_16: { pnl: 6.2, winRate: 84, advice: 'Peak US-EU overlap volume maximizes scalp execution speed.' },
    UTC_16_20: { pnl: 4.5, winRate: 76, advice: 'Afternoon session maintains repeatable intraday scalping wicks.' },
    UTC_20_24: { pnl: 2.8, winRate: 66, advice: 'Calms down ahead of daily close with strict risk lock.' },
  },
  TRADINGVIEW_WEBHOOK: {
    UTC_00_04: { pnl: 3.0, winRate: 68, advice: 'Webhook alerts capture quiet Asian session setups.' },
    UTC_04_08: { pnl: 3.4, winRate: 70, advice: 'Stable consolidation respects alert thresholds.' },
    UTC_08_12: { pnl: 5.0, winRate: 79, advice: 'London open liquidity powers alert fills.' },
    UTC_12_16: { pnl: 6.0, winRate: 82, advice: 'Peak overlap volume ensures optimal webhook execution.' },
    UTC_16_20: { pnl: 4.2, winRate: 74, advice: 'Afternoon trends maintain alert validity.' },
    UTC_20_24: { pnl: 2.5, winRate: 65, advice: 'Pre-close quiet period.' },
  },
};

export function classifyMarketCondition(
  change24h: number,
  high24h?: number,
  low24h?: number,
  price?: number
): MarketConditionKey {
  const safePrice = price && price > 0 ? price : 1;
  const hasRange = typeof high24h === 'number' && typeof low24h === 'number' && high24h > low24h && price && price > 0;
  const intradaySwing = hasRange ? (high24h! - low24h!) / safePrice : 0;

  if (intradaySwing >= 0.065 && Math.abs(change24h) < 3.5) {
    return 'HIGH_VOL';
  }
  if (change24h <= -3.0) return 'STRONG_DOWN';
  if (change24h <= -1.0) return 'PULLBACK';
  if (change24h >= 3.0) return 'BREAKOUT';
  if (change24h >= 1.0) return 'UPTREND';
  if (intradaySwing >= 0.05) return 'HIGH_VOL';
  return 'SIDEWAYS';
}

export function classifyUtcTimeWindow(isoTimestamp?: string, now: Date = new Date()): TimeWindowKey {
  let date = now;
  if (isoTimestamp) {
    const parsed = new Date(isoTimestamp);
    if (!Number.isNaN(parsed.getTime())) {
      date = parsed;
    }
  }
  const hour = date.getUTCHours();
  if (hour < 4) return 'UTC_00_04';
  if (hour < 8) return 'UTC_04_08';
  if (hour < 12) return 'UTC_08_12';
  if (hour < 16) return 'UTC_12_16';
  if (hour < 20) return 'UTC_16_20';
  return 'UTC_20_24';
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function findBestTickerForCondition(tickers: CryptoTicker[], condition: MarketConditionKey): string {
  if (!tickers || tickers.length === 0) return 'BTC/USDT';
  const matching = tickers.filter(
    (tk) => classifyMarketCondition(tk.change24h, tk.high24h, tk.low24h, tk.price) === condition
  );
  if (matching.length > 0) {
    return matching.sort((a, b) => (b.volume24h || 0) - (a.volume24h || 0))[0].symbol;
  }
  return [...tickers].sort((a, b) => (b.volume24h || 0) - (a.volume24h || 0))[0].symbol;
}

export function buildBotPerformanceHeatmap(params: {
  bots: BotModel[];
  orders?: Order[];
  tickers: CryptoTicker[];
  dimension: HeatmapDimension;
  metric: HeatmapMetric;
  now?: Date;
}): HeatmapMatrixResult {
  const { bots, orders = [], tickers, dimension, metric, now = new Date() } = params;

  const tickerBySymbol = new Map<string, CryptoTicker>();
  tickers.forEach((tk) => tickerBySymbol.set(tk.symbol, tk));

  const botById = new Map<string, BotModel>();
  bots.forEach((b) => botById.set(b.id, b));

  // Determine live regime column
  const leadTicker = tickerBySymbol.get('BTC/USDT') || tickers[0];
  const liveMarketKey: MarketConditionKey = leadTicker
    ? classifyMarketCondition(leadTicker.change24h, leadTicker.high24h, leadTicker.low24h, leadTicker.price)
    : 'SIDEWAYS';
  const liveTimeKey: TimeWindowKey = classifyUtcTimeWindow(undefined, now);
  const liveColumnKey = dimension === 'market_condition' ? liveMarketKey : liveTimeKey;

  const columns: HeatmapColumnDef[] =
    dimension === 'market_condition'
      ? MARKET_CONDITION_COLUMNS.map((c) => ({
          ...c,
          isLiveRegime: c.key === liveMarketKey,
        }))
      : TIME_WINDOW_COLUMNS.map((c) => ({
          key: c.key,
          label: c.label,
          subLabel: c.subLabel,
          isLiveRegime: c.key === liveTimeKey,
        }));

  // Aggregate per-strategy bot stats
  const strategyBots = new Map<StrategyType, BotModel[]>();
  STRATEGIES_ORDER.forEach((s) => strategyBots.set(s, []));
  bots.forEach((b) => {
    const arr = strategyBots.get(b.strategy);
    if (arr) arr.push(b);
  });

  // Bucket real executed/closed orders by strategy + columnKey
  interface BucketStats {
    wins: number;
    losses: number;
    trades: number;
    pnlUsd: number;
    totalVolume: number;
  }
  const cellBuckets = new Map<string, BucketStats>();
  const ensureBucket = (strategy: StrategyType, colKey: string): BucketStats => {
    const k = `${strategy}__${colKey}`;
    let existing = cellBuckets.get(k);
    if (!existing) {
      existing = { wins: 0, losses: 0, trades: 0, pnlUsd: 0, totalVolume: 0 };
      cellBuckets.set(k, existing);
    }
    return existing;
  };

  let totalRealTrades = 0;

  // Map FILLED orders back to owning bot strategy & condition/session
  orders.forEach((ord) => {
    if (ord.status !== 'FILLED') return;
    const ownerBot = ord.botId ? botById.get(ord.botId) : undefined;
    if (!ownerBot) return;

    totalRealTrades += 1;
    let colKey: string;
    if (dimension === 'time_of_day') {
      colKey = classifyUtcTimeWindow(ord.timestamp, now);
    } else {
      const tk = tickerBySymbol.get(ord.symbol || ownerBot.pair);
      colKey = tk
        ? classifyMarketCondition(tk.change24h, tk.high24h, tk.low24h, tk.price)
        : liveMarketKey;
    }

    const bucket = ensureBucket(ownerBot.strategy, colKey);
    bucket.trades += 1;
    bucket.totalVolume += Number(ord.total || 0);
    if (ord.outcome === 'WIN') {
      bucket.wins += 1;
      bucket.pnlUsd += Number(ord.pnl || 0);
    } else if (ord.outcome === 'LOSS') {
      bucket.losses += 1;
      bucket.pnlUsd += Number(ord.pnl || 0);
    }
  });

  // Also include aggregate bot metrics for bots positioned in their pair's current regime
  bots.forEach((bot) => {
    if (bot.tradesExecuted <= 0 && bot.winCount === 0 && bot.lossCount === 0) return;
    const tk = tickerBySymbol.get(bot.pair);
    const colKey =
      dimension === 'market_condition'
        ? tk
          ? classifyMarketCondition(tk.change24h, tk.high24h, tk.low24h, tk.price)
          : liveMarketKey
        : classifyUtcTimeWindow(bot.createdTime, now);

    const bucket = ensureBucket(bot.strategy, colKey);
    if (bucket.trades === 0) {
      bucket.wins += bot.winCount;
      bucket.losses += bot.lossCount;
      bucket.trades += bot.tradesExecuted;
      bucket.pnlUsd += bot.totalPnL;
      bucket.totalVolume += Math.max(bot.config?.investmentAmount || 5000, 100);
      totalRealTrades += bot.tradesExecuted;
    }
  });

  const rows: HeatmapRowDef[] = STRATEGIES_ORDER.map((strategy) => {
    const owned = strategyBots.get(strategy) || [];
    const realizedTradesCount = owned.reduce((acc, b) => acc + (b.tradesExecuted || 0), 0);
    return {
      strategy,
      label: STRATEGY_LABELS[strategy],
      activeBotsCount: owned.length,
      runningBotsCount: owned.filter((b) => b.status === 'RUNNING').length,
      realizedTradesCount,
    };
  });

  const topMarketPair =
    tickers.length > 0
      ? [...tickers].sort((a, b) => (b.volume24h || 0) - (a.volume24h || 0))[0].symbol
      : 'BTC/USDT';

  const cells: HeatmapCell[] = [];

  for (const row of rows) {
    const ownedBots = strategyBots.get(row.strategy) || [];
    // Strategy-level average observed performance across all bots of that strategy
    const stratWins = ownedBots.reduce((s, b) => s + (b.winCount || 0), 0);
    const stratLosses = ownedBots.reduce((s, b) => s + (b.lossCount || 0), 0);
    const stratSettled = stratWins + stratLosses;
    const stratWinRate = stratSettled > 0 ? (stratWins / stratSettled) * 100 : null;
    const stratAvgPnlPct =
      ownedBots.length > 0
        ? ownedBots.reduce((s, b) => s + (b.pnlPercent || 0), 0) / ownedBots.length
        : null;

    for (const col of columns) {
      const prior =
        dimension === 'market_condition'
          ? MARKET_CONDITION_PRIORS[row.strategy][col.key as MarketConditionKey]
          : TIME_WINDOW_PRIORS[row.strategy][col.key as TimeWindowKey];

      const bucket = cellBuckets.get(`${row.strategy}__${col.key}`);
      const bucketSettled = bucket ? bucket.wins + bucket.losses : 0;

      // Blend observed cell orders + strategy-level bot performance + quantitative regime prior
      let blendedPnl = prior.pnl;
      let blendedWinRate = prior.winRate;

      if (stratAvgPnlPct !== null && ownedBots.some((b) => b.tradesExecuted > 0)) {
        blendedPnl = blendedPnl * 0.72 + clamp(stratAvgPnlPct, -10, 15) * 0.28;
      }
      if (stratWinRate !== null) {
        blendedWinRate = blendedWinRate * 0.72 + stratWinRate * 0.28;
      }

      if (bucket && bucket.trades > 0) {
        const obsWeight = Math.min(0.75, bucket.trades / (bucket.trades + 3));
        const bucketPnlPct =
          bucket.totalVolume > 0
            ? clamp((bucket.pnlUsd / Math.max(bucket.totalVolume * 0.25, 250)) * 100, -12, 18)
            : prior.pnl;
        const bucketWinRate = bucketSettled > 0 ? (bucket.wins / bucketSettled) * 100 : blendedWinRate;

        blendedPnl = blendedPnl * (1 - obsWeight) + bucketPnlPct * obsWeight;
        blendedWinRate = blendedWinRate * (1 - obsWeight) + bucketWinRate * obsWeight;
      }

      const finalPnl = Number(clamp(blendedPnl, -12, 18).toFixed(1));
      const finalWinRate = Number(clamp(blendedWinRate, 5, 98).toFixed(1));
      const value = metric === 'pnl_percent' ? finalPnl : finalWinRate;

      const bestPair =
        ownedBots.find((b) => b.status === 'RUNNING')?.pair ||
        (dimension === 'market_condition'
          ? findBestTickerForCondition(tickers, col.key as MarketConditionKey)
          : topMarketPair);

      cells.push({
        strategy: row.strategy,
        strategyLabel: row.label,
        columnKey: col.key,
        columnLabel: col.label,
        columnSubLabel: col.subLabel,
        pnlPercent: finalPnl,
        winRate: finalWinRate,
        value,
        sampleCount: bucket?.trades || 0,
        activeBotsCount: row.activeBotsCount,
        isLiveRegime: col.isLiveRegime,
        bestPair,
        advice: prior.advice,
      });
    }
  }

  const sortedAll = [...cells].sort((a, b) => b.value - a.value);
  const bestOverallCell = sortedAll[0];
  const cautionCell = sortedAll[sortedAll.length - 1];
  const liveCells = cells
    .filter((c) => c.columnKey === liveColumnKey)
    .sort((a, b) => b.value - a.value);
  const bestCurrentRegimeCell = liveCells[0] || bestOverallCell;

  const domainMin = metric === 'pnl_percent' ? -4 : 35;
  const domainMax = metric === 'pnl_percent' ? 7 : 88;

  return {
    dimension,
    metric,
    columns,
    rows,
    cells,
    liveColumnKey,
    bestOverallCell,
    bestCurrentRegimeCell,
    cautionCell,
    totalRealTrades,
    domainMin,
    domainMax,
  };
}
