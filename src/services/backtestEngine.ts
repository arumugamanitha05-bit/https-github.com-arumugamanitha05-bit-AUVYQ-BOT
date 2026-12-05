import {
  BacktestDataSource,
  BacktestInterval,
  BacktestPeriod,
  BacktestResult,
  BacktestRunInput,
  BacktestTradeRecord,
  BotConfig,
  Candle,
  StrategyType,
  TimeframeOption,
} from '../types/trading';
import { fetchRealCandles } from './marketData';
import {
  analyzeRealMarket,
  computeEMA,
  computeMACD,
  computeRSI,
} from './realMarketAnalysisEngine';

export function getCandleCountForPeriod(
  period: BacktestPeriod,
  interval: BacktestInterval
): number {
  const days = period === '7D' ? 7 : period === '30D' ? 30 : period === '90D' ? 90 : 180;
  const barsPerDay =
    interval === '15m' ? 96 : interval === '1h' ? 24 : interval === '4h' ? 6 : 1;
  // Add 30 bars for indicator warmup, clamped to Binance's 1000-candle single-call cap and >= 60 bars minimum
  return Math.max(60, Math.min(1000, days * barsPerDay + 30));
}

export function getPeriodsPerYear(interval: BacktestInterval): number {
  switch (interval) {
    case '15m':
      return 365 * 96;
    case '1h':
      return 365 * 24;
    case '4h':
      return 365 * 6;
    case '1d':
      return 365;
    default:
      return 365 * 24;
  }
}

export function buildAutoGridBounds(
  candles: Candle[],
  fallbackPrice?: number
): { lowerPrice: number; upperPrice: number } {
  const sample = candles.slice(-Math.min(candles.length, 60));
  if (sample.length === 0) {
    const p = fallbackPrice && fallbackPrice > 0 ? fallbackPrice : 100;
    return {
      lowerPrice: Number((p * 0.92).toFixed(p < 1 ? 5 : p < 20 ? 3 : 2)),
      upperPrice: Number((p * 1.08).toFixed(p < 1 ? 5 : p < 20 ? 3 : 2)),
    };
  }
  const lows = sample.map((c) => c.low);
  const highs = sample.map((c) => c.high);
  const minLow = Math.min(...lows);
  const maxHigh = Math.max(...highs);
  const decimals = minLow < 0.1 ? 6 : minLow < 10 ? 4 : 2;
  const padLow = minLow * 0.99;
  const padHigh = maxHigh * 1.01;
  return {
    lowerPrice: Number(padLow.toFixed(decimals)),
    upperPrice: Number(Math.max(padLow * 1.02, padHigh).toFixed(decimals)),
  };
}

function buildGridLevels(
  lowerPrice: number,
  upperPrice: number,
  gridCount: number,
  spacing: 'ARITHMETIC' | 'GEOMETRIC' = 'ARITHMETIC'
): number[] {
  const count = Math.max(2, Math.min(50, Math.round(gridCount)));
  const low = Math.max(1e-9, lowerPrice);
  const high = Math.max(low * 1.005, upperPrice);
  const levels: number[] = [];

  if (spacing === 'GEOMETRIC') {
    const ratio = Math.pow(high / low, 1 / count);
    for (let i = 0; i <= count; i++) {
      levels.push(low * Math.pow(ratio, i));
    }
  } else {
    const step = (high - low) / count;
    for (let i = 0; i <= count; i++) {
      levels.push(low + i * step);
    }
  }
  return levels;
}

function formatCandleTime(timestamp: number, interval: BacktestInterval): string {
  const d = new Date(timestamp);
  if (interval === '1d') {
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: '2-digit' });
  }
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export async function fetchBacktestCandles(
  pair: string,
  period: BacktestPeriod,
  interval: BacktestInterval,
  strategy: StrategyType
): Promise<{ candles: Candle[]; source: BacktestDataSource }> {
  const count = getCandleCountForPeriod(period, interval);
  const marketType = strategy === 'FUTURES_GRID' ? 'FUTURES' : 'SPOT';
  const res = await fetchRealCandles(pair, interval as TimeframeOption, count, marketType);
  return { candles: res.candles, source: res.source };
}

export function runConfiguredBacktest(
  input: BacktestRunInput,
  candles: Candle[],
  dataSource: BacktestDataSource = 'BINANCE_LIVE'
): BacktestResult {
  const initialBalance = Math.max(50, Number(input.initialBalance) || 10000);
  const config: BotConfig = input.config || { investmentAmount: initialBalance };
  const allocatedBudget = Math.max(50, Math.min(initialBalance, Number(config.investmentAmount) || initialBalance));
  const feeRate = Math.max(
    0,
    Number(
      input.feeRatePct !== undefined
        ? input.feeRatePct
        : input.strategy === 'FUTURES_GRID'
        ? 0.04
        : 0.1
    ) / 100
  );
  const slippageRate = Math.max(0, Number(input.slippagePct ?? 0.05) / 100);

  if (candles.length < 15) {
    return {
      pair: input.pair,
      strategy: input.strategy,
      timeframe: input.period,
      interval: input.interval,
      dataSource,
      candleCount: candles.length,
      startTime: candles[0]?.timestamp,
      endTime: candles[candles.length - 1]?.timestamp,
      initialBalance,
      finalBalance: initialBalance,
      netProfit: 0,
      roiPercent: 0,
      buyAndHoldRoiPercent: 0,
      alphaPercent: 0,
      winRate: 0,
      winCount: 0,
      lossCount: 0,
      sharpeRatio: 0,
      sortinoRatio: 0,
      profitFactor: 0,
      maxDrawdown: 0,
      maxDrawdownUsd: 0,
      totalTrades: 0,
      totalFeesPaid: 0,
      avgTradePnl: 0,
      bestTradePnl: 0,
      worstTradePnl: 0,
      avgHoldBars: 0,
      equityCurve: candles.map((c) => ({
        timestamp: c.timestamp,
        time: formatCandleTime(c.timestamp, input.interval),
        price: c.close,
        equity: initialBalance,
        buyHoldEquity: initialBalance,
        drawdownPct: 0,
      })),
      trades: [],
    };
  }

  const warmupBars = Math.min(26, Math.max(8, Math.floor(candles.length * 0.15)));
  const startPrice = Math.max(1e-9, candles[warmupBars].close);
  const buyHoldQty = (initialBalance / (1 + feeRate)) / startPrice;

  // Risk & execution parameters
  const tpPct = Math.max(0.2, Number(config.takeProfitPercent) || 2.5);
  const slPct = config.stopLossPercent !== undefined ? Math.max(0, Number(config.stopLossPercent)) : 3.0;
  const trailingEnabled = Boolean(config.trailingStopEnabled);
  const trailingPct = Math.max(0.2, Number(config.trailingStopPercent) || 1.2);

  // Spot position state
  let cash = initialBalance;
  let spotQty = 0;
  let avgCostBasis = 0;
  let spotEntryCostInclFee = 0;
  let highWatermark = 0;
  let activePositionEntryBar = -1;
  let lastSpotExitBar = -10;
  let lastSpotExitWasSl = false;
  let dcaSafetyOrdersFilled = 0;
  let lastDcaEntryPrice = 0;

  // Grid state
  const autoBounds = buildAutoGridBounds(candles.slice(0, Math.max(warmupBars + 1, 20)), startPrice);
  let gridLow = Number(config.lowerPrice) > 0 ? Number(config.lowerPrice) : autoBounds.lowerPrice;
  let gridHigh = Number(config.upperPrice) > gridLow ? Number(config.upperPrice) : Math.max(gridLow * 1.05, autoBounds.upperPrice);
  const gridCount = Math.max(2, Math.min(50, Number(config.gridCount) || 8));
  const gridSpacing = config.spacing || 'ARITHMETIC';
  let gridLevels = buildGridLevels(gridLow, gridHigh, gridCount, gridSpacing);
  let lastGridLevelIndex: number | null = null;

  // Futures position state
  const isFutures = input.strategy === 'FUTURES_GRID';
  const leverage = Math.max(1, Math.min(50, Number(config.leverage) || 3));
  const configuredFuturesSide: 'AUTO' | 'LONG' | 'SHORT' =
    config.futuresSide === 'LONG' ? 'LONG' : config.futuresSide === 'SHORT' ? 'SHORT' : 'AUTO';
  let activeFuturesSide: 'LONG' | 'SHORT' = configuredFuturesSide === 'SHORT' ? 'SHORT' : 'LONG';
  let futuresQty = 0;
  let futuresEntryPrice = 0;
  let futuresMarginLocked = 0;
  let futuresEntryFee = 0;
  let futuresBestPrice = 0;
  let futuresEntryBar = -1;
  let lastFuturesExitBar = -10;
  let lastFuturesExitWasSl = false;

  // Metrics & history
  const trades: BacktestTradeRecord[] = [];
  const closedTradePnls: number[] = [];
  const holdBarsList: number[] = [];
  let winCount = 0;
  let lossCount = 0;
  let grossProfitSum = 0;
  let grossLossSum = 0;
  let totalFeesPaid = 0;
  let peakEquity = initialBalance;
  let maxDrawdown = 0;
  let maxDrawdownUsd = 0;
  let prevEquity = initialBalance;
  const barReturns: number[] = [];
  const equityCurve: BacktestResult['equityCurve'] = [];

  const closePricesAll = candles.map((c) => c.close);

  const recordTrade = (
    barIndex: number,
    candle: Candle,
    side: BacktestTradeRecord['side'],
    price: number,
    quantity: number,
    fee: number,
    pnl: number | null,
    pnlPct: number | null,
    equityAfter: number,
    reason: string
  ) => {
    trades.push({
      id: `bt_${barIndex}_${trades.length + 1}`,
      barIndex,
      timestamp: candle.timestamp,
      time: formatCandleTime(candle.timestamp, input.interval),
      side,
      price: Number(price.toFixed(price < 0.1 ? 6 : price < 10 ? 4 : 2)),
      quantity: Number(quantity.toFixed(6)),
      notional: Number((price * quantity).toFixed(2)),
      fee: Number(fee.toFixed(2)),
      pnl: pnl !== null ? Number(pnl.toFixed(2)) : null,
      pnlPct: pnlPct !== null ? Number(pnlPct.toFixed(2)) : null,
      equityAfter: Number(equityAfter.toFixed(2)),
      reason,
    });
  };

  const executeSpotBuyOrder = (barIndex: number, candle: Candle, rawPrice: number, budgetUsd: number, reason: string) => {
    const execPrice = rawPrice * (1 + slippageRate);
    const maxSpend = Math.min(cash, budgetUsd);
    if (maxSpend < 15) return false;
    const grossNotional = maxSpend / (1 + feeRate);
    const fee = grossNotional * feeRate;
    const qty = grossNotional / execPrice;
    if (qty <= 0) return false;

    const prevCost = spotQty * avgCostBasis;
    spotQty += qty;
    avgCostBasis = (prevCost + qty * execPrice) / spotQty;
    spotEntryCostInclFee += grossNotional + fee;
    cash = Math.max(0, cash - (grossNotional + fee));
    totalFeesPaid += fee;
    if (activePositionEntryBar < 0) activePositionEntryBar = barIndex;
    highWatermark = Math.max(highWatermark, execPrice);
    lastDcaEntryPrice = execPrice;

    const equityNow = cash + spotQty * candle.close;
    recordTrade(barIndex, candle, 'BUY', execPrice, qty, fee, null, null, equityNow, reason);
    return true;
  };

  const executeSpotSellOrder = (barIndex: number, candle: Candle, rawPrice: number, fraction: number, reason: string) => {
    if (spotQty <= 1e-9) return false;
    const sellFraction = Math.max(0.05, Math.min(1, fraction));
    const sellQty = sellFraction >= 0.999 ? spotQty : spotQty * sellFraction;
    const execPrice = rawPrice * (1 - slippageRate);
    const grossProceeds = sellQty * execPrice;
    const fee = grossProceeds * feeRate;
    const netProceeds = grossProceeds - fee;

    const costBasisShare = spotEntryCostInclFee * (sellQty / spotQty);
    const realizedPnl = netProceeds - costBasisShare;
    const realizedPnlPct = costBasisShare > 0 ? (realizedPnl / costBasisShare) * 100 : 0;

    cash += netProceeds;
    totalFeesPaid += fee;
    spotQty = sellFraction >= 0.999 ? 0 : Math.max(0, spotQty - sellQty);
    spotEntryCostInclFee = spotFractionRemaining(spotEntryCostInclFee, sellFraction);

    if (realizedPnl >= 0) {
      winCount++;
      grossProfitSum += realizedPnl;
    } else {
      lossCount++;
      grossLossSum += Math.abs(realizedPnl);
    }
    closedTradePnls.push(realizedPnl);
    if (activePositionEntryBar >= 0) {
      holdBarsList.push(Math.max(1, barIndex - activePositionEntryBar));
    }

    if (spotQty <= 1e-9) {
      spotQty = 0;
      avgCostBasis = 0;
      spotEntryCostInclFee = 0;
      highWatermark = 0;
      activePositionEntryBar = -1;
      dcaSafetyOrdersFilled = 0;
      lastDcaEntryPrice = 0;
    }

    lastSpotExitBar = barIndex;
    lastSpotExitWasSl = reason.startsWith('Stop Loss');
    const equityNow = cash + spotQty * candle.close;
    recordTrade(barIndex, candle, 'SELL', execPrice, sellQty, fee, realizedPnl, realizedPnlPct, equityNow, reason);
    return true;
  };

  const closeFuturesPosition = (barIndex: number, candle: Candle, rawExitPrice: number, reason: string, liquidated = false) => {
    if (futuresQty <= 1e-9) return false;
    const dir = activeFuturesSide === 'LONG' ? 1 : -1;
    const execPrice = activeFuturesSide === 'LONG' ? rawExitPrice * (1 - slippageRate) : rawExitPrice * (1 + slippageRate);
    const exitNotional = futuresQty * execPrice;
    const exitFee = exitNotional * feeRate;
    const rawPricePnl = dir * futuresQty * (execPrice - futuresEntryPrice);
    const netPnl = liquidated
      ? -futuresMarginLocked
      : rawPricePnl - futuresEntryFee - exitFee;
    const pnlPct = futuresMarginLocked > 0 ? (netPnl / futuresMarginLocked) * 100 : 0;

    cash = Math.max(0, cash + Math.max(0, futuresMarginLocked + rawPricePnl - exitFee));
    totalFeesPaid += exitFee;

    if (netPnl >= 0) {
      winCount++;
      grossProfitSum += netPnl;
    } else {
      lossCount++;
      grossLossSum += Math.abs(netPnl);
    }
    closedTradePnls.push(netPnl);
    if (futuresEntryBar >= 0) {
      holdBarsList.push(Math.max(1, barIndex - futuresEntryBar));
    }

    const exitSide: BacktestTradeRecord['side'] = activeFuturesSide === 'LONG' ? 'LONG_EXIT' : 'SHORT_EXIT';
    const qtyClosed = futuresQty;
    futuresQty = 0;
    futuresEntryPrice = 0;
    futuresMarginLocked = 0;
    futuresEntryFee = 0;
    futuresBestPrice = 0;
    futuresEntryBar = -1;
    lastFuturesExitBar = barIndex;
    lastFuturesExitWasSl = reason.startsWith('Stop Loss');

    recordTrade(barIndex, candle, exitSide, execPrice, qtyClosed, exitFee, netPnl, pnlPct, cash, reason);
    return true;
  };

  for (let i = warmupBars; i < candles.length; i++) {
    const candle = candles[i];
    const prevCandle = candles[i - 1];
    const price = candle.close;
    const closesWindow = closePricesAll.slice(0, i + 1);

    // ---------------------------------------------------------
    // 1. RISK MANAGEMENT EXITS FIRST (TP / SL / Trailing / Liq)
    // ---------------------------------------------------------
    if (isFutures) {
      if (futuresQty > 0) {
        const dir = activeFuturesSide === 'LONG' ? 1 : -1;
        const adversePrice = activeFuturesSide === 'LONG' ? candle.low : candle.high;
        const favorablePrice = activeFuturesSide === 'LONG' ? candle.high : candle.low;
        const priorBestPrice = futuresBestPrice;
        futuresBestPrice = activeFuturesSide === 'LONG'
          ? Math.max(futuresBestPrice, favorablePrice)
          : Math.min(futuresBestPrice, favorablePrice);

        // Liquidation check (~90% margin loss)
        const worstMovePct = dir * ((adversePrice - futuresEntryPrice) / futuresEntryPrice) * 100;
        const worstMarginRoiPct = worstMovePct * leverage;
        if (worstMarginRoiPct <= -90) {
          closeFuturesPosition(i, candle, adversePrice, `Liquidation Guard (${leverage}x ${activeFuturesSide})`, true);
        } else {
          // Stop loss check (price move %, or margin-adjusted)
          const slPriceMovePct = slPct / leverage;
          const tpPriceMovePct = tpPct / leverage;
          const slTriggerPrice = activeFuturesSide === 'LONG'
            ? futuresEntryPrice * (1 - slPriceMovePct / 100)
            : futuresEntryPrice * (1 + slPriceMovePct / 100);
          const tpTriggerPrice = activeFuturesSide === 'LONG'
            ? futuresEntryPrice * (1 + tpPriceMovePct / 100)
            : futuresEntryPrice * (1 - tpPriceMovePct / 100);

          const hitSL = slPct > 0 && (activeFuturesSide === 'LONG' ? candle.low <= slTriggerPrice : candle.high >= slTriggerPrice);
          const hitTP = activeFuturesSide === 'LONG' ? candle.high >= tpTriggerPrice : candle.low <= tpTriggerPrice;

          let hitTrailing = false;
          let trailingTriggerPrice = 0;
          if (trailingEnabled && i > futuresEntryBar) {
            // Use prior bar's best price to prevent impossible intrabar high-then-low assumptions on the same candle
            const peakMovePct = dir * ((priorBestPrice - futuresEntryPrice) / futuresEntryPrice) * 100;
            const peakRoiPct = peakMovePct * leverage;
            const isHighTargetRunner = tpPct >= 8.0;
            const breakevenArmRoi = isHighTargetRunner
              ? Math.max(4.8, tpPct * 0.48)
              : Math.max(1.25, tpPct * 0.22);
            const activationRoi = isHighTargetRunner
              ? Math.max(6.2, tpPct * 0.62)
              : Math.max(2.0, tpPct * 0.35);

            if (peakRoiPct >= breakevenArmRoi) {
              const lockMarginFraction = isHighTargetRunner ? 0.02 : 0.005;
              const feeMove = feeRate * 2 + slippageRate * 2 + lockMarginFraction / Math.max(1, leverage);
              const breakevenFloorPx =
                activeFuturesSide === 'LONG'
                  ? futuresEntryPrice * (1 + feeMove)
                  : futuresEntryPrice * (1 - feeMove);

              if (peakRoiPct >= activationRoi) {
                const baseRoiCallback = isHighTargetRunner
                  ? Math.max(2.4, Math.min(tpPct * 0.35, trailingPct * Math.min(4.0, leverage * 0.95)))
                  : Math.max(0.85, Math.min(tpPct * 0.32, trailingPct * Math.min(2.5, leverage * 0.45)));
                const effRoiCallback =
                  peakRoiPct >= tpPct * 0.7
                    ? Math.min(baseRoiCallback, Math.max(isHighTargetRunner ? 1.6 : 0.75, peakRoiPct * 0.3))
                    : baseRoiCallback;
                const priceCallbackRatio = effRoiCallback / (100 * Math.max(1, leverage));
                const rawTrailPx =
                  activeFuturesSide === 'LONG'
                    ? priorBestPrice * (1 - priceCallbackRatio)
                    : priorBestPrice * (1 + priceCallbackRatio);
                trailingTriggerPrice =
                  activeFuturesSide === 'LONG'
                    ? Math.max(breakevenFloorPx, rawTrailPx)
                    : Math.min(breakevenFloorPx, rawTrailPx);
              } else {
                trailingTriggerPrice = breakevenFloorPx;
              }

              hitTrailing =
                activeFuturesSide === 'LONG'
                  ? candle.low <= trailingTriggerPrice
                  : candle.high >= trailingTriggerPrice;
            }
          }

          if (hitSL) {
            closeFuturesPosition(i, candle, slTriggerPrice, `Stop Loss (-${slPct}% ROI)`);
          } else if (hitTrailing) {
            closeFuturesPosition(i, candle, trailingTriggerPrice, `Trailing / Breakeven Profit Lock (${trailingPct}% callback)`);
          } else if (hitTP) {
            closeFuturesPosition(i, candle, tpTriggerPrice, `Take Profit (+${tpPct}% ROI)`);
          }
        }
      }
    } else if (spotQty > 0) {
      const priorHighWatermark = highWatermark;
      highWatermark = Math.max(highWatermark, candle.high);
      const slPrice = avgCostBasis * (1 - slPct / 100);
      const tpPrice = avgCostBasis * (1 + tpPct / 100);

      // Trailing stop & Breakeven Shield: check against prior bar's highWatermark on bars after entry
      // so a single bar's candle high-low wick doesn't create unrealistic $0.12 micro-scalps.
      let hitTrailing = false;
      let trailStopPrice = 0;
      const isSpotRunner = tpPct >= 3.0;
      const minTrailingActivation = isSpotRunner
        ? Math.max(1.4, Math.min(2.2, tpPct * 0.48))
        : Math.max(0.6, Math.min(0.85, trailingPct * 0.35 + 0.35));
      const beArmPct = isSpotRunner ? Math.max(1.1, tpPct * 0.36) : 0.55;
      const beFloorMult = isSpotRunner ? 1.0045 : 1.003;
      if (trailingEnabled && i > activePositionEntryBar && priorHighWatermark >= avgCostBasis * (1 + minTrailingActivation / 100)) {
        trailStopPrice = Math.max(avgCostBasis * beFloorMult, priorHighWatermark * (1 - trailingPct / 100));
        if (candle.low <= trailStopPrice && (slPct > 0 || trailStopPrice >= avgCostBasis * 1.003)) {
          hitTrailing = true;
        }
      } else if (trailingEnabled && i > activePositionEntryBar && slPct > 0 && priorHighWatermark >= avgCostBasis * (1 + beArmPct / 100)) {
        trailStopPrice = avgCostBasis * beFloorMult;
        if (candle.low <= trailStopPrice) {
          hitTrailing = true;
        }
      }

      if (slPct > 0 && candle.low <= slPrice) {
        executeSpotSellOrder(i, candle, slPrice, 1, `Stop Loss (-${slPct}%)`);
      } else if (hitTrailing) {
        executeSpotSellOrder(i, candle, trailStopPrice, 1, `Trailing / Breakeven Profit Lock (${trailingPct}% callback)`);
      } else if (input.strategy !== 'GRID' && candle.high >= tpPrice) {
        executeSpotSellOrder(i, candle, tpPrice, 1, `Take Profit (+${tpPct}%)`);
      }
    }

    // ---------------------------------------------------------
    // 2. STRATEGY ENTRY & SIGNAL EVALUATION
    // ---------------------------------------------------------
    if (input.strategy === 'GRID') {
      // Trailing Up-Grid breakout shift
      if (config.trailingUpGridEnabled && price > gridHigh) {
        const width = gridHigh - gridLow;
        gridLow = Number((gridHigh - width * 0.35).toFixed(4));
        gridHigh = Number((gridLow + width).toFixed(4));
        gridLevels = buildGridLevels(gridLow, gridHigh, gridCount, gridSpacing);
        lastGridLevelIndex = null;
      }

      // Find nearest grid level index
      let nearestIdx = 0;
      let bestDist = Infinity;
      for (let g = 0; g < gridLevels.length; g++) {
        const d = Math.abs(price - gridLevels[g]);
        if (d < bestDist) {
          bestDist = d;
          nearestIdx = g;
        }
      }

      const inRange = price >= gridLow * 0.985 && price <= gridHigh * 1.015;
      const lotBudget = Math.max(50, allocatedBudget / Math.max(2, Math.floor(gridCount / 2)));

      if (inRange) {
        if (lastGridLevelIndex === null) {
          // Initial grid buy if price is in lower 65% of grid range
          if (price <= gridLow + (gridHigh - gridLow) * 0.65 && cash >= lotBudget) {
            executeSpotBuyOrder(i, candle, price, lotBudget, `Grid Entry Level #${nearestIdx + 1}`);
          }
          lastGridLevelIndex = nearestIdx;
        } else if (nearestIdx < lastGridLevelIndex && cash >= Math.min(lotBudget, 50)) {
          // Crossed downward into lower buy level(s)
          const steps = Math.min(2, lastGridLevelIndex - nearestIdx);
          for (let s = 0; s < steps; s++) {
            const fillLvl = gridLevels[Math.max(0, lastGridLevelIndex - s - 1)];
            executeSpotBuyOrder(i, candle, Math.min(price, fillLvl), lotBudget, `Grid Buy Fill @ Level #${lastGridLevelIndex - s}`);
          }
          lastGridLevelIndex = nearestIdx;
        } else if (nearestIdx > lastGridLevelIndex && spotQty > 0) {
          // Crossed upward into sell level
          const sellLvl = gridLevels[nearestIdx];
          if (sellLvl > avgCostBasis * 1.0025 || price > avgCostBasis * 1.0025) {
            const frac = Math.min(1, (nearestIdx - lastGridLevelIndex) / Math.max(2, Math.floor(gridCount / 2)));
            executeSpotSellOrder(i, candle, Math.max(price, sellLvl), frac, `Grid Sell Fill @ Level #${nearestIdx + 1}`);
          }
          lastGridLevelIndex = nearestIdx;
        }
      }
    } else if (input.strategy === 'FUTURES_GRID') {
      const futuresCooldownReady =
        i > lastFuturesExitBar && (!lastFuturesExitWasSl || i - lastFuturesExitBar >= 2);
      if (futuresQty === 0 && futuresCooldownReady && cash >= 50) {
        const rsi = computeRSI(closesWindow, 14);
        const ema9 = computeEMA(closesWindow, 9);
        const ema21 = computeEMA(closesWindow, 21);
        const ema50 = computeEMA(closesWindow, 50);
        const macd = computeMACD(closesWindow);
        const emaFast = ema9[ema9.length - 1];
        const emaSlow = ema21[ema21.length - 1];
        const emaMacro = ema50[ema50.length - 1] ?? emaSlow;
        const emaMacroPrev = ema50.length >= 7 ? ema50[ema50.length - 7] : emaMacro;
        const emaMacroNonFalling = emaMacro >= emaMacroPrev * 0.999;
        const emaMacroNonRising = emaMacro <= emaMacroPrev * 1.001;

        const macroBullOk =
          configuredFuturesSide === 'AUTO'
            ? emaSlow >= emaMacro * 0.998 && price >= emaMacro * 0.998 && emaMacroNonFalling
            : emaSlow >= emaMacro * 0.997;
        const macroBearOk =
          configuredFuturesSide === 'AUTO'
            ? emaSlow <= emaMacro * 1.002 && price <= emaMacro * 1.002 && emaMacroNonRising
            : emaSlow <= emaMacro * 1.003;

        const longReady =
          (configuredFuturesSide === 'AUTO' || configuredFuturesSide === 'LONG') &&
          macroBullOk &&
          emaFast > emaSlow &&
          macd.histogram > 0 &&
          rsi >= 38 &&
          rsi <= 62;
        const shortReady =
          (configuredFuturesSide === 'AUTO' || configuredFuturesSide === 'SHORT') &&
          macroBearOk &&
          emaFast < emaSlow &&
          macd.histogram < 0 &&
          rsi >= 38 &&
          rsi <= 62;

        let chosenSide: 'LONG' | 'SHORT' | null = null;
        if (configuredFuturesSide === 'LONG' && longReady) chosenSide = 'LONG';
        else if (configuredFuturesSide === 'SHORT' && shortReady) chosenSide = 'SHORT';
        else if (configuredFuturesSide === 'AUTO') {
          if (longReady && !shortReady) chosenSide = 'LONG';
          else if (shortReady && !longReady) chosenSide = 'SHORT';
        }

        if (chosenSide) {
          activeFuturesSide = chosenSide;
          const marginToUse = Math.min(cash * 0.95, allocatedBudget);
          const execPrice = chosenSide === 'LONG' ? price * (1 + slippageRate) : price * (1 - slippageRate);
          const notional = marginToUse * leverage;
          const entryFee = notional * feeRate;
          if (marginToUse > entryFee + 10) {
            const netMargin = marginToUse - entryFee;
            const qty = (netMargin * leverage) / execPrice;
            cash -= marginToUse;
            totalFeesPaid += entryFee;
            futuresQty = qty;
            futuresEntryPrice = execPrice;
            futuresMarginLocked = netMargin;
            futuresEntryFee = entryFee;
            futuresBestPrice = execPrice;
            futuresEntryBar = i;

            const entrySide: BacktestTradeRecord['side'] = chosenSide === 'LONG' ? 'LONG_ENTRY' : 'SHORT_ENTRY';
            recordTrade(
              i,
              candle,
              entrySide,
              execPrice,
              qty,
              entryFee,
              null,
              null,
              cash + futuresMarginLocked,
              `Futures ${chosenSide} ${leverage}x Entry`
            );
          }
        }
      }
    } else if (input.strategy === 'DCA') {
      const spotCooldownReady = i > lastSpotExitBar && (!lastSpotExitWasSl || i - lastSpotExitBar >= 2);
      const baseSize = Math.max(25, Number(config.baseOrderSize) || allocatedBudget * 0.25);
      const safetySize = Math.max(25, Number(config.safetyOrderSize) || allocatedBudget * 0.25);
      const maxSafety = Math.max(1, Math.min(10, Number(config.maxSafetyOrders) || 3));
      const deviationPct = Math.max(0.4, Number(config.priceDeviation) || 2.0);
      const rsi = computeRSI(closesWindow, 14);

      if (spotQty === 0) {
        if (spotCooldownReady && (rsi <= 62 || price < prevCandle.close)) {
          if (executeSpotBuyOrder(i, candle, price, Math.min(baseSize, cash), `DCA Base Order`)) {
            dcaSafetyOrdersFilled = 0;
          }
        }
      } else if (dcaSafetyOrdersFilled < maxSafety) {
        const triggerDropPrice = lastDcaEntryPrice * (1 - deviationPct / 100);
        if (candle.low <= triggerDropPrice && cash >= Math.min(safetySize, 25)) {
          if (executeSpotBuyOrder(i, candle, triggerDropPrice, Math.min(safetySize, cash), `DCA Safety Order #${dcaSafetyOrdersFilled + 1} (-${deviationPct}%)`)) {
            dcaSafetyOrdersFilled++;
          }
        }
      }
    } else if (input.strategy === 'RSI_MOMENTUM') {
      const spotCooldownReady = i > lastSpotExitBar && (!lastSpotExitWasSl || i - lastSpotExitBar >= 2);
      const rsiPeriod = Math.max(4, Math.min(30, Number(config.rsiPeriod) || 14));
      const rsiBuy = Math.max(10, Math.min(60, Number(config.rsiBuyThreshold) || 38));
      const rsiSell = Math.max(50, Math.min(90, Number(config.rsiSellThreshold) || 66));
      const rsi = computeRSI(closesWindow, rsiPeriod);

      if (spotQty === 0 && spotCooldownReady && rsi <= rsiBuy && cash >= 25) {
        executeSpotBuyOrder(i, candle, price, Math.min(allocatedBudget, cash), `RSI(${rsiPeriod}) Oversold (${rsi.toFixed(1)} ≤ ${rsiBuy})`);
      } else if (spotQty > 0 && rsi >= rsiSell && price >= avgCostBasis * 1.003) {
        executeSpotSellOrder(i, candle, price, 1, `RSI(${rsiPeriod}) Overbought (${rsi.toFixed(1)} ≥ ${rsiSell})`);
      }
    } else if (input.strategy === 'MACD_CROSS') {
      const spotCooldownReady = i > lastSpotExitBar && (!lastSpotExitWasSl || i - lastSpotExitBar >= 2);
      const macd = computeMACD(closesWindow);
      const ema9 = computeEMA(closesWindow, 9);
      const ema21 = computeEMA(closesWindow, 21);
      const emaFast = ema9[ema9.length - 1];
      const emaSlow = ema21[ema21.length - 1];

      if (spotQty === 0 && spotCooldownReady && (macd.crossover === 'BULLISH_CROSS' || (macd.histogram > 0 && emaFast > emaSlow)) && cash >= 25) {
        executeSpotBuyOrder(i, candle, price, Math.min(allocatedBudget, cash), `MACD Bullish Signal (Hist +${macd.histogram.toFixed(4)})`);
      } else if (spotQty > 0 && (macd.crossover === 'BEARISH_CROSS' || (macd.histogram < 0 && emaFast < emaSlow)) && price >= avgCostBasis * 1.003) {
        executeSpotSellOrder(i, candle, price, 1, `MACD Bearish Cross`);
      }
    } else if (input.strategy === 'SCALP') {
      const spotCooldownReady = i > lastSpotExitBar && (!lastSpotExitWasSl || i - lastSpotExitBar >= 2);
      const rsi = computeRSI(closesWindow, 9);
      const ema5 = computeEMA(closesWindow, 5);
      const ema13 = computeEMA(closesWindow, 13);
      const fastUp = ema5[ema5.length - 1] > ema13[ema13.length - 1];

      if (spotQty === 0 && spotCooldownReady && (rsi <= 46 || (fastUp && rsi <= 54 && price < prevCandle.close)) && cash >= 25) {
        executeSpotBuyOrder(i, candle, price, Math.min(allocatedBudget, cash), `Scalp Pullback Entry (RSI ${rsi.toFixed(1)})`);
      } else if (
        spotQty > 0 &&
        price >= avgCostBasis * 1.003 &&
        (rsi >= 60 || price >= avgCostBasis * (1 + Math.max(0.005, tpPct / 100)))
      ) {
        executeSpotSellOrder(i, candle, price, 1, `Scalp Quick Take-Profit (RSI ${rsi.toFixed(1)})`);
      }
    } else {
      // REAL_SMART_CONFLUENCE or AI_ADAPTIVE
      const spotCooldownReady =
        i > lastSpotExitBar && (!lastSpotExitWasSl || i - lastSpotExitBar >= 2);
      const windowSlice = candles.slice(Math.max(0, i - 60), i + 1);
      const analysis = analyzeRealMarket({
        symbol: input.pair,
        timeframe: input.interval as TimeframeOption,
        candles: windowSlice,
      });
      const ind = analysis.indicators;
      const ema50Series = computeEMA(closesWindow, 50);
      const ema50Prev = ema50Series.length >= 7 ? ema50Series[ema50Series.length - 7] : ind.ema50;
      const ema50NonFalling = !ind.ema50 || !ema50Prev || ind.ema50 >= ema50Prev * 0.9992;
      const macroBullOk =
        slPct <= 0 ||
        !ind.ema50 ||
        (ind.ema21 >= ind.ema50 * 0.999 && price >= ind.ema50 && ema50NonFalling);

      if (input.strategy === 'REAL_SMART_CONFLUENCE') {
        if (spotQty === 0 && spotCooldownReady && macroBullOk && ind.ema9 > ind.ema21 && analysis.overallScore >= 18 && cash >= 25) {
          executeSpotBuyOrder(i, candle, price, Math.min(allocatedBudget, cash), `Smart Confluence Entry (Score +${analysis.overallScore})`);
        } else if (spotQty > 0 && analysis.overallScore <= -14 && price >= avgCostBasis * 1.003) {
          executeSpotSellOrder(i, candle, price, 1, `Smart Confluence Exit (Score ${analysis.overallScore})`);
        }
      } else {
        // AI_ADAPTIVE: regime-aware mean reversion + breakout
        const isTrending = ind.adx14 >= 22;
        const entryCond = isTrending
          ? macroBullOk && ind.ema9 > ind.ema21 && analysis.overallScore >= 14
          : macroBullOk && ind.bollingerPercentB <= 0.32 && ind.rsi14 <= 46;
        const exitCond = isTrending
          ? analysis.overallScore <= -12 || ind.rsi14 >= 72
          : ind.bollingerPercentB >= 0.85 || ind.rsi14 >= 66;

        if (spotQty === 0 && spotCooldownReady && entryCond && cash >= 25) {
          executeSpotBuyOrder(i, candle, price, Math.min(allocatedBudget, cash), isTrending ? `AI Adaptive Trend Entry (ADX ${ind.adx14.toFixed(0)})` : `AI Adaptive Mean-Reversion Entry`);
        } else if (spotQty > 0 && exitCond && price >= avgCostBasis * 1.003) {
          executeSpotSellOrder(i, candle, price, 1, `AI Adaptive Exit`);
        }
      }
    }

    // ---------------------------------------------------------
    // 3. MARK-TO-MARKET EQUITY & DRAWDOWN SNAPSHOT
    // ---------------------------------------------------------
    let currentEquity = cash;
    if (isFutures) {
      if (futuresQty > 0) {
        const dir = activeFuturesSide === 'LONG' ? 1 : -1;
        const uPnl = dir * futuresQty * (price - futuresEntryPrice);
        currentEquity = Math.max(0, cash + Math.max(0, futuresMarginLocked + uPnl));
      }
    } else {
      currentEquity = cash + spotQty * price;
    }

    if (prevEquity > 0) {
      barReturns.push((currentEquity - prevEquity) / prevEquity);
    }
    prevEquity = currentEquity;
    if (currentEquity > peakEquity) peakEquity = currentEquity;
    const ddUsd = Math.max(0, peakEquity - currentEquity);
    const ddPct = peakEquity > 0 ? (ddUsd / peakEquity) * 100 : 0;
    if (ddPct > maxDrawdown) maxDrawdown = ddPct;
    if (ddUsd > maxDrawdownUsd) maxDrawdownUsd = ddUsd;

    const buyHoldEquity = buyHoldQty * price;
    equityCurve.push({
      timestamp: candle.timestamp,
      time: formatCandleTime(candle.timestamp, input.interval),
      price: Number(price.toFixed(price < 0.1 ? 6 : price < 10 ? 4 : 2)),
      equity: Number(currentEquity.toFixed(2)),
      buyHoldEquity: Number(buyHoldEquity.toFixed(2)),
      drawdownPct: Number(ddPct.toFixed(2)),
    });
  }

  // Final mark-to-market balance
  const lastCandle = candles[candles.length - 1];
  const lastPrice = lastCandle.close;
  let finalBalance = cash;
  if (isFutures && futuresQty > 0) {
    const dir = activeFuturesSide === 'LONG' ? 1 : -1;
    const uPnl = dir * futuresQty * (lastPrice - futuresEntryPrice);
    finalBalance = Math.max(0, cash + Math.max(0, futuresMarginLocked + uPnl));
  } else if (!isFutures) {
    finalBalance = cash + spotQty * lastPrice;
  }

  const netProfit = finalBalance - initialBalance;
  const roiPercent = initialBalance > 0 ? (netProfit / initialBalance) * 100 : 0;
  const finalBuyHold = buyHoldQty * lastPrice;
  const buyAndHoldRoiPercent = initialBalance > 0 ? ((finalBuyHold - initialBalance) / initialBalance) * 100 : 0;
  const alphaPercent = roiPercent - buyAndHoldRoiPercent;

  const settled = winCount + lossCount;
  const winRate = settled > 0 ? (winCount / settled) * 100 : 0;
  const profitFactor =
    grossLossSum > 0
      ? Number((grossProfitSum / grossLossSum).toFixed(2))
      : grossProfitSum > 0
      ? 3.0
      : 0;

  const periodsPerYear = getPeriodsPerYear(input.interval);
  const meanRet = barReturns.length > 0 ? barReturns.reduce((a, b) => a + b, 0) / barReturns.length : 0;
  const stdRet =
    barReturns.length > 1
      ? Math.sqrt(barReturns.reduce((a, r) => a + Math.pow(r - meanRet, 2), 0) / barReturns.length)
      : 0;
  const sharpeRatio = stdRet > 0 ? Number(((meanRet / stdRet) * Math.sqrt(periodsPerYear)).toFixed(2)) : 0;

  const negReturns = barReturns.filter((r) => r < 0);
  const downsideDev =
    negReturns.length > 0
      ? Math.sqrt(negReturns.reduce((a, r) => a + r * r, 0) / barReturns.length)
      : 0;
  const sortinoRatio =
    downsideDev > 0 ? Number(((meanRet / downsideDev) * Math.sqrt(periodsPerYear)).toFixed(2)) : sharpeRatio;

  const avgTradePnl =
    closedTradePnls.length > 0
      ? closedTradePnls.reduce((a, b) => a + b, 0) / closedTradePnls.length
      : 0;
  const bestTradePnl = closedTradePnls.length > 0 ? Math.max(...closedTradePnls) : 0;
  const worstTradePnl = closedTradePnls.length > 0 ? Math.min(...closedTradePnls) : 0;
  const avgHoldBars =
    holdBarsList.length > 0
      ? holdBarsList.reduce((a, b) => a + b, 0) / holdBarsList.length
      : 0;

  return {
    pair: input.pair,
    strategy: input.strategy,
    timeframe: input.period,
    interval: input.interval,
    dataSource,
    candleCount: candles.length,
    startTime: candles[warmupBars].timestamp,
    endTime: lastCandle.timestamp,
    initialBalance,
    finalBalance: Number(finalBalance.toFixed(2)),
    netProfit: Number(netProfit.toFixed(2)),
    roiPercent: Number(roiPercent.toFixed(2)),
    buyAndHoldRoiPercent: Number(buyAndHoldRoiPercent.toFixed(2)),
    alphaPercent: Number(alphaPercent.toFixed(2)),
    winRate: Number(winRate.toFixed(1)),
    winCount,
    lossCount,
    sharpeRatio,
    sortinoRatio,
    profitFactor,
    maxDrawdown: Number(maxDrawdown.toFixed(2)),
    maxDrawdownUsd: Number(maxDrawdownUsd.toFixed(2)),
    totalTrades: trades.length,
    totalFeesPaid: Number(totalFeesPaid.toFixed(2)),
    avgTradePnl: Number(avgTradePnl.toFixed(2)),
    bestTradePnl: Number(bestTradePnl.toFixed(2)),
    worstTradePnl: Number(worstTradePnl.toFixed(2)),
    avgHoldBars: Number(avgHoldBars.toFixed(1)),
    equityCurve,
    trades,
  };
}

function spotFractionRemaining(totalCost: number, soldFraction: number): number {
  if (soldFraction >= 0.999) return 0;
  return Math.max(0, totalCost * (1 - soldFraction));
}

export function formatBacktestTradesCsv(result: BacktestResult): string {
  const headers = ['Trade #', 'Timestamp', 'Time', 'Side', 'Price', 'Quantity', 'Notional (USDT)', 'Fee (USDT)', 'Realized PnL (USDT)', 'PnL %', 'Equity After', 'Reason'];
  const rows = (result.trades || []).map((t, idx) => [
    String(idx + 1),
    new Date(t.timestamp).toISOString(),
    `"${t.time.replace(/"/g, '""')}"`,
    t.side,
    String(t.price),
    String(t.quantity),
    String(t.notional),
    String(t.fee),
    t.pnl !== null ? String(t.pnl) : '',
    t.pnlPct !== null ? `${t.pnlPct}%` : '',
    String(t.equityAfter),
    `"${t.reason.replace(/"/g, '""')}"`,
  ]);
  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}
