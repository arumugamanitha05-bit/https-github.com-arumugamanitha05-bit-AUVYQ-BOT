import {
  AutoSpotCandidate,
  AutoSpotPilotConfig,
  BotModel,
  CryptoTicker,
  Mode,
} from '../types/trading';

function getPriceDecimals(price: number): number {
  if (price < 0.001) return 8;
  if (price < 0.1) return 6;
  if (price < 10) return 4;
  return 2;
}

export const SPOT_MAX_VOLATILITY_PCT = 22;
export const SPOT_MIN_VOLATILITY_PCT = 1.0;
export const SPOT_MAX_CRASH_CHANGE_24H = -10;
export const SPOT_MAX_PUMP_CHANGE_24H = 18;

export function isSafeSpotVolatilityCandidate(candidate: {
  volatilityPct: number;
  change24h: number;
}): boolean {
  if (!Number.isFinite(candidate.volatilityPct) || !Number.isFinite(candidate.change24h)) {
    return false;
  }
  if (candidate.volatilityPct < SPOT_MIN_VOLATILITY_PCT || candidate.volatilityPct > SPOT_MAX_VOLATILITY_PCT) {
    return false;
  }
  if (candidate.change24h < SPOT_MAX_CRASH_CHANGE_24H || candidate.change24h > SPOT_MAX_PUMP_CHANGE_24H) {
    return false;
  }
  return true;
}

export function scoreLocalTickersForAutoSpot(
  tickers: CryptoTicker[],
  strategyPreference: AutoSpotPilotConfig['strategyPreference'] = 'AUTO'
): AutoSpotCandidate[] {
  const scored: AutoSpotCandidate[] = [];

  for (const t of tickers) {
    if (!t || !t.symbol.endsWith('/USDT') || t.price <= 0) continue;
    const high24h = t.high24h > t.low24h ? t.high24h : t.price * 1.03;
    const low24h = t.low24h > 0 && t.high24h > t.low24h ? t.low24h : t.price * 0.97;
    const volatilityPct = ((high24h - low24h) / low24h) * 100;
    if (!isSafeSpotVolatilityCandidate({ volatilityPct, change24h: t.change24h })) {
      continue;
    }
    const rangePositionPct = Math.max(
      0,
      Math.min(100, ((t.price - low24h) / Math.max(high24h - low24h, 1e-9)) * 100)
    );
    const isConfirmedUptrend = t.change24h >= 1.2 && t.change24h <= 10.5 && rangePositionPct >= 42 && rangePositionPct <= 84;
    const volSweetSpot = Math.max(0, 26 - Math.abs(volatilityPct - 6.5) * 2.2);
    const entryZoneScore =
      isConfirmedUptrend && rangePositionPct >= 45 && rangePositionPct <= 80
        ? 34
        : rangePositionPct >= 40 && rangePositionPct <= 84 && t.change24h > 0
        ? 27
        : rangePositionPct >= 18 && rangePositionPct <= 55
        ? 22
        : 6;
    const liquidityScore = Math.min(22, Math.log10(Math.max(1, (t.volume24h || 20_000_000) / 1_000_000)) * 8.5);
    const momentumBonus =
      t.change24h >= 1.5 && t.change24h <= 9.5
        ? 18
        : t.change24h >= 0.5 && t.change24h < 1.5
        ? 13
        : t.change24h >= -2.5 && t.change24h < 0.5
        ? 7
        : 1;
    const overextensionPenalty =
      t.change24h > 11 || rangePositionPct > 86
        ? 14
        : t.change24h < -6 && rangePositionPct < 20
        ? 10
        : 0;
    const score = Math.max(
      35,
      Math.min(99, Math.round(volSweetSpot + entryZoneScore + liquidityScore + momentumBonus - overextensionPenalty))
    );

    let recommendedStrategy: AutoSpotCandidate['recommendedStrategy'] = 'REAL_SMART_CONFLUENCE';
    let reason = `Tracked Spot liquidity ($${Math.round((t.volume24h || 0) / 1_000_000)}M vol) & ${volatilityPct.toFixed(1)}% swing`;

    if (strategyPreference !== 'AUTO') {
      recommendedStrategy = strategyPreference;
    } else if (isConfirmedUptrend && t.change24h >= 3.0) {
      recommendedStrategy = 'MACD_CROSS';
      reason = `Strong Uptrend (+${t.change24h.toFixed(1)}% 24h · ${rangePositionPct.toFixed(0)}% upper band) — Trend Follow`;
    } else if (isConfirmedUptrend) {
      recommendedStrategy = 'REAL_SMART_CONFLUENCE';
      reason = `Confirmed Uptrend (+${t.change24h.toFixed(1)}% 24h · ${rangePositionPct.toFixed(0)}% of 24h range)`;
    } else if (volatilityPct >= 3.2 && rangePositionPct >= 22 && rangePositionPct <= 70 && Math.abs(t.change24h) <= 4.5) {
      recommendedStrategy = 'GRID';
      reason = `Optimal ${volatilityPct.toFixed(1)}% intraday band (${rangePositionPct.toFixed(0)}% position) for active Grid scalping`;
    } else if (t.change24h <= -2.2 && rangePositionPct <= 38) {
      recommendedStrategy = 'DCA';
      reason = `Dip near 24h support (${t.change24h.toFixed(1)}%) suits DCA accumulation`;
    } else if (rangePositionPct <= 32) {
      recommendedStrategy = 'RSI_MOMENTUM';
      reason = `Lower range support (${rangePositionPct.toFixed(0)}%) favors RSI rebound`;
    }

    const dec = getPriceDecimals(t.price);
    scored.push({
      symbol: t.symbol,
      name: t.name || t.baseAsset,
      baseAsset: t.baseAsset || t.symbol.split('/')[0],
      quoteAsset: t.quoteAsset || 'USDT',
      price: Number(t.price.toFixed(dec)),
      change24h: Number(t.change24h.toFixed(2)),
      high24h: Number(high24h.toFixed(dec)),
      low24h: Number(low24h.toFixed(dec)),
      volume24h: t.volume24h || 25_000_000,
      volatilityPct: Number(volatilityPct.toFixed(2)),
      rangePositionPct: Number(rangePositionPct.toFixed(1)),
      score,
      isUptrend: isConfirmedUptrend,
      recommendedStrategy,
      lowerPrice: Number((t.price * 0.965).toFixed(dec)),
      upperPrice: Number((t.price * 1.035).toFixed(dec)),
      gridCount: 8,
      takeProfitPercent: 3.5,
      stopLossPercent: 2.0,
      reason,
      source: 'LOCAL_MARKET_SCANNER',
    });
  }

  return scored.sort((a, b) => b.score - a.score);
}

export async function fetchAutoSpotOpportunities(params: {
  fallbackTickers: CryptoTicker[];
  limit?: number;
  strategyPreference?: AutoSpotPilotConfig['strategyPreference'];
}): Promise<{
  candidates: AutoSpotCandidate[];
  source: 'BINANCE_SPOT_SCANNER' | 'LOCAL_MARKET_SCANNER';
  scannedPairs: number;
  uptrendCount: number;
}> {
  const limit = params.limit ?? 12;
  const pref = params.strategyPreference ?? 'AUTO';

  try {
    const res = await fetch(`/api/market/spot-scanner?limit=${limit}`, {
      signal: AbortSignal.timeout(7500),
    });
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.data) && json.data.length > 0) {
        const normalized: AutoSpotCandidate[] = json.data
          .filter((c: AutoSpotCandidate) =>
            isSafeSpotVolatilityCandidate({
              volatilityPct: Number(c.volatilityPct),
              change24h: Number(c.change24h),
            })
          )
          .map((c: AutoSpotCandidate) => ({
            ...c,
            recommendedStrategy: pref === 'AUTO' ? c.recommendedStrategy : pref,
            takeProfitPercent: 3.5,
            stopLossPercent: 2.0,
          }));
        if (normalized.length > 0) {
          return {
            candidates: normalized,
            source: 'BINANCE_SPOT_SCANNER',
            scannedPairs: Number(json.scannedPairs || normalized.length),
            uptrendCount: Number(json.uptrendCount ?? normalized.filter((c) => c.isUptrend || c.change24h >= 1.2).length),
          };
        }
      }
    }
  } catch {
    // Fallback cleanly to tracked Spot tickers
  }

  const local = scoreLocalTickersForAutoSpot(params.fallbackTickers, pref).slice(0, limit);
  return {
    candidates: local,
    source: 'LOCAL_MARKET_SCANNER',
    scannedPairs: params.fallbackTickers.length,
    uptrendCount: local.filter((c) => c.isUptrend || c.change24h >= 1.2).length,
  };
}

export function candidateToCryptoTicker(candidate: AutoSpotCandidate): CryptoTicker {
  const p = candidate.price;
  const dec = getPriceDecimals(p);
  const round = (v: number) => Number(v.toFixed(dec));
  const sparkline =
    candidate.change24h >= 0
      ? [
          round(p * 0.991),
          round(p * 0.993),
          round(p * 0.995),
          round(p * 0.996),
          round(p * 0.998),
          round(p * 0.999),
          round(p),
        ]
      : [
          round(p * 1.006),
          round(p * 1.004),
          round(p * 1.002),
          round(p * 1.001),
          round(p * 0.999),
          round(p * 0.998),
          round(p),
        ];

  return {
    symbol: candidate.symbol,
    name: candidate.name || candidate.baseAsset,
    price: round(p),
    change24h: candidate.change24h,
    high24h: round(candidate.high24h),
    low24h: round(candidate.low24h),
    volume24h: candidate.volume24h,
    sparkline,
    baseAsset: candidate.baseAsset,
    quoteAsset: candidate.quoteAsset || 'USDT',
    timestamp: Date.now(),
    source: 'SYNTHETIC',
    isSynthetic: true,
  };
}

export function selectAutoSpotDeploymentBatch(params: {
  candidates: AutoSpotCandidate[];
  existingBots: BotModel[];
  mode: Mode;
  availableUsdt: number;
  desiredCount: number;
  capitalPerBot: number;
  strategyPreference?: AutoSpotPilotConfig['strategyPreference'];
}): {
  selected: AutoSpotCandidate[];
  botDrafts: Array<Partial<BotModel>>;
  tickersToRegister: CryptoTicker[];
  skippedReason?: string;
} {
  const safeCapital = Math.max(50, Math.round(params.capitalPerBot || 500));
  const maxAffordable = Math.floor(Math.max(0, params.availableUsdt) / safeCapital);
  const targetCount = Math.min(Math.max(1, params.desiredCount), maxAffordable);

  if (targetCount <= 0) {
    return {
      selected: [],
      botDrafts: [],
      tickersToRegister: [],
      skippedReason: `Insufficient ${params.mode} USDT balance ($${params.availableUsdt.toFixed(2)}) for $${safeCapital} per bot.`,
    };
  }

  const runningSpotPairsInMode = new Set(
    params.existingBots
      .filter(
        (b) =>
          (b.mode || 'PAPER') === params.mode &&
          b.status === 'RUNNING' &&
          b.strategy !== 'FUTURES_GRID'
      )
      .map((b) => b.pair)
  );

  const eligible = params.candidates.filter((c) => !runningSpotPairsInMode.has(c.symbol));
  const selected = eligible.slice(0, targetCount);

  if (selected.length === 0) {
    return {
      selected: [],
      botDrafts: [],
      tickersToRegister: [],
      skippedReason: `All top Spot pairs already have RUNNING bots in ${params.mode} mode.`,
    };
  }

  const pref = params.strategyPreference ?? 'AUTO';
  const nowIso = new Date().toISOString();
  const botDrafts: Array<Partial<BotModel>> = selected.map((c) => {
    const strategy = pref === 'AUTO' ? c.recommendedStrategy : pref;
    const isGrid = strategy === 'GRID';
    const strategyTag =
      c.isUptrend && pref === 'AUTO'
        ? 'Uptrend'
        : strategy === 'REAL_SMART_CONFLUENCE'
        ? 'Confluence'
        : strategy === 'MACD_CROSS'
        ? 'MACD'
        : strategy;
    return {
      name: `Auto ${c.baseAsset} ${strategyTag} Spot`,
      pair: c.symbol,
      strategy,
      mode: params.mode,
      createdTime: nowIso,
      startedAt: nowIso,
      lastActivityAt: nowIso,
      config: {
        investmentAmount: safeCapital,
        lowerPrice: c.lowerPrice,
        upperPrice: c.upperPrice,
        gridCount: isGrid ? c.gridCount : 4,
        takeProfitPercent: 3.5,
        stopLossPercent: 2.0,
        trailingStopEnabled: true,
        trailingStopPercent: 1.0,
        trailingProfitBufferPercent: 0.15,
        estimatedSlippagePercent: 0.04,
        bearishConfirmationTicks: 2,
        signalCooldownMs: 60_000,
        trailingUpGridEnabled: false,
        autoPauseOnTradeClose: true,
        leverage: undefined,
      },
      logs: [
        {
          id: `log_auto_${Date.now()}_${c.baseAsset}`,
          timestamp: nowIso,
          level: 'INFO',
          message: `🤖 [AUTO SPOT PICKER] Selected ${c.symbol} (Score ${c.score}/99): ${c.reason}`,
        },
      ],
    };
  });

  const tickersToRegister = selected.map(candidateToCryptoTicker);
  return { selected, botDrafts, tickersToRegister };
}
