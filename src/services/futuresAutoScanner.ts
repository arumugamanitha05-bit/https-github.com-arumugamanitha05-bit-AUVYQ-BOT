import {
  AutoFuturesCandidate,
  AutoFuturesPilotConfig,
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

export const SPOT_ONLY_SCOPE_ENABLED = true;

export function canLaunchAutoFuturesPilot(config?: {
  spotOnlyMode?: boolean;
  mode?: Mode;
  allowRealExchangeModes?: boolean;
  autoFuturesPilot?: AutoFuturesPilotConfig;
}): { allowed: boolean; reason?: string } {
  const enforceSpotOnly = config?.spotOnlyMode ?? SPOT_ONLY_SCOPE_ENABLED;
  if (enforceSpotOnly) {
    return {
      allowed: false,
      reason: 'AUVYQ is currently locked to Crypto Spot Paper Trading only. Auto-Futures pilots, leverage, margin, and short-selling execution are disabled.',
    };
  }
  if (config?.mode && config.mode !== 'PAPER' && !config?.allowRealExchangeModes) {
    return {
      allowed: false,
      reason: 'Futures Paper Trading runs in isolated PAPER mode only (Demo/Live real-money Futures are disabled).',
    };
  }
  if (!config?.autoFuturesPilot?.enabled) {
    return {
      allowed: false,
      reason: 'Auto-Futures Paper Pilot is disabled.',
    };
  }
  return { allowed: true };
}

export const FUTURES_MAX_VOLATILITY_PCT = 18;
export const FUTURES_MIN_VOLATILITY_PCT = 1.2;
export const FUTURES_MAX_CRASH_CHANGE_24H = -12;
export const FUTURES_MAX_PUMP_CHANGE_24H = 15;
export const FUTURES_MAX_ABS_FUNDING_PCT = 0.12;

export function isSafeFuturesVolatilityCandidate(candidate: {
  volatilityPct: number;
  change24h: number;
  fundingRatePct?: number;
}): boolean {
  if (!Number.isFinite(candidate.volatilityPct) || !Number.isFinite(candidate.change24h)) {
    return false;
  }
  if (candidate.volatilityPct < FUTURES_MIN_VOLATILITY_PCT || candidate.volatilityPct > FUTURES_MAX_VOLATILITY_PCT) {
    return false;
  }
  if (candidate.change24h < FUTURES_MAX_CRASH_CHANGE_24H || candidate.change24h > FUTURES_MAX_PUMP_CHANGE_24H) {
    return false;
  }
  if (
    typeof candidate.fundingRatePct === 'number' &&
    Number.isFinite(candidate.fundingRatePct) &&
    Math.abs(candidate.fundingRatePct) > FUTURES_MAX_ABS_FUNDING_PCT
  ) {
    return false;
  }
  return true;
}

export function scoreLocalTickersForAutoFutures(
  tickers: CryptoTicker[],
  sidePreference: AutoFuturesPilotConfig['sidePreference'] = 'AUTO',
  defaultLeverage: number = 3
): AutoFuturesCandidate[] {
  const scored: AutoFuturesCandidate[] = [];

  for (const t of tickers) {
    if (!t || !t.symbol.endsWith('/USDT') || t.price <= 0) continue;
    const high24h = t.high24h > t.low24h ? t.high24h : t.price * 1.035;
    const low24h = t.low24h > 0 && t.high24h > t.low24h ? t.low24h : t.price * 0.965;
    const volatilityPct = ((high24h - low24h) / low24h) * 100;
    if (!isSafeFuturesVolatilityCandidate({ volatilityPct, change24h: t.change24h, fundingRatePct: 0.01 })) {
      continue;
    }
    const rangePositionPct = Math.max(
      0,
      Math.min(100, ((t.price - low24h) / Math.max(high24h - low24h, 1e-9)) * 100)
    );
    const isConfirmedUptrend =
      t.change24h >= 1.0 && t.change24h <= 10.5 && rangePositionPct >= 38 && rangePositionPct <= 82;
    const isHealthyShortTrend =
      t.change24h <= -1.5 && t.change24h >= -12.0 && rangePositionPct >= 18 && rangePositionPct <= 58;
    const volSweetSpot = Math.max(0, 26 - Math.abs(volatilityPct - 6.5) * 2.0);
    const trendZoneScore =
      isConfirmedUptrend && rangePositionPct >= 42 && rangePositionPct <= 76
        ? 34
        : isHealthyShortTrend
        ? 30
        : rangePositionPct >= 35 && rangePositionPct <= 82 && t.change24h > 0
        ? 25
        : rangePositionPct >= 18 && rangePositionPct <= 55
        ? 18
        : 8;
    const liquidityScore = Math.min(22, Math.log10(Math.max(1, (t.volume24h || 25_000_000) / 1_000_000)) * 7.8);
    const momentumBonus =
      t.change24h >= 1.5 && t.change24h <= 8.5
        ? 18
        : t.change24h >= 0.5 && t.change24h < 1.5
        ? 13
        : isHealthyShortTrend
        ? 15
        : t.change24h > 12.0
        ? 2 // avoid chasing overextended pumps
        : 5;
    const score = Math.max(35, Math.min(99, Math.round(volSweetSpot + trendZoneScore + liquidityScore + momentumBonus)));

    const autoSide: 'LONG' | 'SHORT' | 'NEUTRAL' = isConfirmedUptrend
      ? 'LONG'
      : isHealthyShortTrend
      ? 'SHORT'
      : volatilityPct >= 4.0 && rangePositionPct >= 30 && rangePositionPct <= 70
      ? 'NEUTRAL'
      : 'LONG';
    const recommendedSide = sidePreference === 'AUTO' ? autoSide : sidePreference;
    const dec = getPriceDecimals(t.price);

    scored.push({
      symbol: t.symbol,
      contractSymbol: t.symbol.replace('/', '').toUpperCase(),
      name: `${t.baseAsset || t.symbol.split('/')[0]} Perp`,
      baseAsset: t.baseAsset || t.symbol.split('/')[0],
      quoteAsset: t.quoteAsset || 'USDT',
      price: Number(t.price.toFixed(dec)),
      markPrice: Number(t.price.toFixed(dec)),
      change24h: Number(t.change24h.toFixed(2)),
      high24h: Number(high24h.toFixed(dec)),
      low24h: Number(low24h.toFixed(dec)),
      volume24h: t.volume24h || 50_000_000,
      volatilityPct: Number(volatilityPct.toFixed(2)),
      rangePositionPct: Number(rangePositionPct.toFixed(1)),
      fundingRatePct: 0.01,
      score,
      isUptrend: isConfirmedUptrend,
      recommendedSide,
      recommendedLeverage: Math.max(1, Math.min(10, Math.round(defaultLeverage || 3))),
      lowerPrice: Number((t.price * 0.96).toFixed(dec)),
      upperPrice: Number((t.price * 1.04).toFixed(dec)),
      gridCount: 6,
      takeProfitPercent: 10.0,
      stopLossPercent: 4.0,
      tp1Percent: 3.0,
      tp2Percent: 6.0,
      tp3Percent: 10.0,
      reason: isConfirmedUptrend
        ? `Healthy Perp Pullback/Trend (+${t.change24h.toFixed(1)}% 24h · ${rangePositionPct.toFixed(0)}% band)`
        : isHealthyShortTrend
        ? `Bearish Perp Momentum (${t.change24h.toFixed(1)}% 24h · ${rangePositionPct.toFixed(0)}% band)`
        : `Active USD-M Perp (${volatilityPct.toFixed(1)}% swing)`,
      source: 'LOCAL_FUTURES_FALLBACK',
    });
  }

  return scored.sort((a, b) => b.score - a.score);
}

export async function fetchAutoFuturesOpportunities(params: {
  fallbackTickers: CryptoTicker[];
  limit?: number;
  sidePreference?: AutoFuturesPilotConfig['sidePreference'];
  leverage?: number;
}): Promise<{
  candidates: AutoFuturesCandidate[];
  source: 'BINANCE_FUTURES_SCANNER' | 'LOCAL_FUTURES_FALLBACK';
  scannedContracts: number;
  uptrendCount: number;
}> {
  const limit = params.limit ?? 16;
  const sidePref = params.sidePreference ?? 'AUTO';
  const defaultLev = Math.max(1, Math.min(10, Math.round(params.leverage || 3)));

  try {
    const res = await fetch(`/api/market/futures-scanner?limit=${limit}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.data) && json.data.length > 0) {
        const normalized: AutoFuturesCandidate[] = json.data
          .filter((c: AutoFuturesCandidate) =>
            isSafeFuturesVolatilityCandidate({
              volatilityPct: Number(c.volatilityPct),
              change24h: Number(c.change24h),
              fundingRatePct: typeof c.fundingRatePct === 'number' ? c.fundingRatePct : undefined,
            })
          )
          .map((c: AutoFuturesCandidate) => {
            const safeSl = Math.min(4.0, Math.max(3.5, Number(c.stopLossPercent) || 4.0));
            const safeTp = Math.max(10.0, Number((safeSl * 2.5).toFixed(1)), Number(c.takeProfitPercent) || 10.0);
            const safeTp1 = Number(Math.max(3.0, Math.min(safeTp * 0.34, Number(c.tp1Percent) || 3.0)).toFixed(2));
            const safeTp2 = Number(Math.max(6.0, Math.min(safeTp * 0.67, Number(c.tp2Percent) || 6.0)).toFixed(2));
            return {
              ...c,
              takeProfitPercent: safeTp,
              stopLossPercent: safeSl,
              tp1Percent: safeTp1,
              tp2Percent: safeTp2,
              tp3Percent: safeTp,
              recommendedSide: sidePref === 'AUTO' ? c.recommendedSide : sidePref,
              recommendedLeverage: params.leverage ? defaultLev : Math.min(5, c.recommendedLeverage || defaultLev),
            };
          });
        if (normalized.length > 0) {
          return {
            candidates: normalized,
            source: 'BINANCE_FUTURES_SCANNER',
            scannedContracts: Number(json.scannedContracts || normalized.length),
            uptrendCount: Number(
              json.uptrendCount ?? normalized.filter((c) => c.isUptrend || c.change24h >= 1.2).length
            ),
          };
        }
      }
    }
  } catch {
    // Fallback cleanly to tracked live tickers
  }

  const local = scoreLocalTickersForAutoFutures(params.fallbackTickers, sidePref, defaultLev).slice(0, limit);
  return {
    candidates: local,
    source: 'LOCAL_FUTURES_FALLBACK',
    scannedContracts: params.fallbackTickers.length,
    uptrendCount: local.filter((c) => c.isUptrend || c.change24h >= 1.2).length,
  };
}

export function futuresCandidateToCryptoTicker(candidate: AutoFuturesCandidate): CryptoTicker {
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
    name: candidate.name || `${candidate.baseAsset} Perp`,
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

export function selectAutoFuturesDeploymentBatch(params: {
  candidates: AutoFuturesCandidate[];
  existingBots: BotModel[];
  mode: Mode;
  availableUsdt: number;
  desiredCount: number;
  capitalPerBot: number;
  leverage?: number;
  marginType?: 'ISOLATED' | 'CROSS';
  sidePreference?: AutoFuturesPilotConfig['sidePreference'];
  enforceSpotOnlyScope?: boolean;
}): {
  selected: AutoFuturesCandidate[];
  botDrafts: Array<Partial<BotModel>>;
  tickersToRegister: CryptoTicker[];
  skippedReason?: string;
} {
  if (params.enforceSpotOnlyScope) {
    return {
      selected: [],
      botDrafts: [],
      tickersToRegister: [],
      skippedReason: 'Crypto Spot-only scope active: Auto-Futures pilot deployment is disabled.',
    };
  }
  const safeCapital = Math.max(50, Math.round(params.capitalPerBot || 300));
  const maxAffordable = Math.floor(Math.max(0, params.availableUsdt) / safeCapital);
  const targetCount = Math.min(Math.max(1, params.desiredCount), maxAffordable);

  if (targetCount <= 0) {
    return {
      selected: [],
      botDrafts: [],
      tickersToRegister: [],
      skippedReason: `Insufficient ${params.mode} USDT margin ($${params.availableUsdt.toFixed(2)}) for $${safeCapital} per Futures bot.`,
    };
  }

  const runningFuturesPairsInMode = new Set(
    params.existingBots
      .filter(
        (b) =>
          (b.mode || 'PAPER') === params.mode &&
          b.status === 'RUNNING' &&
          b.strategy === 'FUTURES_GRID'
      )
      .map((b) => b.pair)
  );

  const seenBatchSymbols = new Set<string>();
  const eligible: AutoFuturesCandidate[] = [];
  for (const c of params.candidates) {
    const normSym = String(c?.symbol || '').trim().toUpperCase();
    if (!normSym || runningFuturesPairsInMode.has(normSym) || seenBatchSymbols.has(normSym)) {
      continue;
    }
    seenBatchSymbols.add(normSym);
    eligible.push(c);
    if (eligible.length >= targetCount) break;
  }
  const selected = eligible;

  if (selected.length === 0) {
    return {
      selected: [],
      botDrafts: [],
      tickersToRegister: [],
      skippedReason: `All top Binance USD-M Futures pairs already have RUNNING Futures bots in ${params.mode} mode.`,
    };
  }

  const safeMarginType = params.marginType || 'ISOLATED';
  const sidePref = params.sidePreference || 'AUTO';

  const nowIso = new Date().toISOString();
  const botDrafts: Array<Partial<BotModel>> = selected.map((c) => {
    const lev = Math.max(1, Math.min(10, Math.round(params.leverage || c.recommendedLeverage || 3)));
    const configuredSide: 'LONG' | 'SHORT' | undefined =
      sidePref === 'LONG' ? 'LONG' : sidePref === 'SHORT' ? 'SHORT' : undefined;
    const displaySide = configuredSide || (c.recommendedSide === 'SHORT' ? 'SHORT' : 'AUTO');
    const slPct = Math.min(4.0, Math.max(3.5, Number(c.stopLossPercent) || 4.0));
    const tpPct = Math.max(10.0, Number((slPct * 2.5).toFixed(1)), Number(c.takeProfitPercent) || 10.0);
    return {
      name: `Auto ${c.baseAsset} ${lev}x Futures`,
      pair: c.symbol,
      strategy: 'FUTURES_GRID',
      mode: params.mode,
      createdTime: nowIso,
      startedAt: nowIso,
      lastActivityAt: nowIso,
      config: {
        investmentAmount: safeCapital,
        lowerPrice: c.lowerPrice,
        upperPrice: c.upperPrice,
        gridCount: 4,
        takeProfitPercent: tpPct,
        stopLossPercent: slPct,
        multiTpEnabled: true,
        tp1Percent: Number(Math.max(3.0, Math.min(tpPct * 0.34, c.tp1Percent ?? 3.0)).toFixed(2)),
        tp2Percent: Number(Math.max(6.0, Math.min(tpPct * 0.67, c.tp2Percent ?? 6.0)).toFixed(2)),
        tp3Percent: tpPct,
        tp1ClosePercent: 35,
        tp2ClosePercent: 35,
        moveSlOnTp1: true,
        trailingStopEnabled: true,
        trailingStopPercent: 0.6,
        trailingUpGridEnabled: false,
        signalCooldownMs: 90_000,
        leverage: lev,
        marginType: safeMarginType,
        futuresSide: configuredSide,
        autoPauseOnTradeClose: true,
      },
      logs: [
        {
          id: `log_autofut_${Date.now()}_${c.baseAsset}`,
          timestamp: nowIso,
          level: 'INFO',
          message: `🔥 [AUTO FUTURES PRO] Selected ${c.contractSymbol} (${lev}x ${safeMarginType} ${displaySide} · 2.5:1 R:R · Score ${c.score}/99): ${c.reason}`,
        },
      ],
    };
  });

  const tickersToRegister = selected.map(futuresCandidateToCryptoTicker);
  return { selected, botDrafts, tickersToRegister };
}
