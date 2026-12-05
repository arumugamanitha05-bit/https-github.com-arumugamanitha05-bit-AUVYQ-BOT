import {
  BotModel,
  BotStatus,
  CryptoTicker,
  DailyLossProtection,
  ExchangeKeyConfig,
  Mode,
  Order,
  RealMarketAnalysisResult,
  UserProfile,
  WalletAccount,
} from '../types/trading';
import {
  checkSpotOnlyExecutionEligibility,
  evaluateBotMarketTick,
  normalizeDailyLossProtection,
  reconcileDailyLossCircuitBreaker,
  reconstructSpotHoldingsFromOrders,
  recordLossOnProtection,
  recordWinOnProtection,
} from './botExecutionEngine';
import {
  checkFuturesPaperEligibility,
  DEFAULT_FUTURES_PAPER_BALANCE,
  evaluateFuturesPaperBotTick,
} from './futuresPaperEngine';
import {
  bootstrapWalletAccount,
  roundDec,
} from './walletAccountingEngine';
import {
  assessMarketPanicState,
  buildPanicGuardedBotForTick,
  normalizeEmotionalFilterConfig,
} from './emotionalFilterService';
import { hasRealExchangeCredentials } from './exchangeExecutionService';
import {
  formatBotStoppedTelegramMessage,
  formatTradeTelegramMessage,
} from './telegramService';

export interface ServerRunnerTelegramEvent {
  eventType: 'TRADE' | 'STOP_LOSS' | 'BOT_STOPPED';
  subject: string;
  htmlMessage: string;
  dedupeKey: string;
}

export interface ServerRunnerEventLog {
  id: string;
  timestamp: string;
  summary: string;
}

export interface ServerRunnerUserSession {
  uid: string;
  enabled: boolean;
  forceAlwaysServer: boolean;
  autoTradeEnabled: boolean;
  clientVisible: boolean;
  lastClientHeartbeatAt: number;
  lastClientSyncAt: number;
  bots: BotModel[];
  orders: Order[];
  profile: UserProfile;
  exchangeKeys: ExchangeKeyConfig[];
  serverRevision: number;
  serverTickCount: number;
  serverTradesExecuted: number;
  lastExecutedAt?: string;
  recentServerEvents: ServerRunnerEventLog[];
}

export interface PendingServerRealDispatch {
  bot: BotModel;
  botMode: Mode;
  marketType: 'SPOT' | 'FUTURES';
  exchangeKey: ExchangeKeyConfig;
  updatedBot: BotModel;
  executedOrders: Order[];
  canceledOrders: Order[];
  updatedWallet?: WalletAccount;
  updatedFuturesMargin?: number;
  pnlChange: number;
  occurredLoss: boolean;
}

export const CLIENT_TAKEOVER_STALE_MS = 15_000;

export function isValidRunnerUid(uid: unknown): uid is string {
  return typeof uid === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(uid);
}

export function getBalanceForMode(prof: UserProfile, targetMode: Mode): number {
  if (targetMode === 'LIVE') return prof.liveBalance ?? 12500.0;
  if (targetMode === 'DEMO') return prof.demoBalance ?? 32450.2;
  return prof.paperBalance;
}

export function ensureModeWallet(
  prof: UserProfile,
  targetMode: Mode,
  currentBots: BotModel[] = [],
  currentOrders: Order[] = []
): WalletAccount {
  const currentBal = getBalanceForMode(prof, targetMode);
  const initialDeposit =
    targetMode === 'PAPER'
      ? (prof.initialPaperBalance ?? currentBal)
      : currentBal;
  const holdings =
    prof.spotHoldings?.[targetMode] ??
    reconstructSpotHoldingsFromOrders(currentOrders, currentBots, targetMode);

  return bootstrapWalletAccount({
    existingWallet: prof.wallets?.[targetMode],
    mode: targetMode,
    currentBalance: currentBal,
    initialDeposit,
    existingHoldings: holdings,
  });
}

export function findRunnerExchangeKey(
  keys: ExchangeKeyConfig[],
  targetMode: Mode,
  marketType: 'SPOT' | 'FUTURES'
): ExchangeKeyConfig | null {
  if (targetMode === 'PAPER') return null;
  const wantTestnet = targetMode === 'DEMO';
  const candidates = (keys || []).filter(
    (k) => hasRealExchangeCredentials(k) && Boolean(k.isTestnet) === wantTestnet
  );
  if (candidates.length === 0) return null;
  const capable = candidates.find((k) =>
    marketType === 'FUTURES'
      ? k.canTradeFutures === true || k.marketType === 'FUTURES'
      : k.canTradeSpot === true || k.marketType === 'SPOT'
  );
  return capable || null;
}

export function shouldServerEvaluateUser(
  session: ServerRunnerUserSession,
  nowMs: number = Date.now()
): boolean {
  if (!session.enabled || !session.autoTradeEnabled) return false;
  if (session.profile?.panicKillSwitchActive) return false;
  const hasRunningBot = (session.bots || []).some((b) => b && b.status === 'RUNNING');
  if (!hasRunningBot) return false;
  if (session.forceAlwaysServer) return true;
  if (!session.clientVisible) return true;
  return nowMs - session.lastClientHeartbeatAt >= CLIENT_TAKEOVER_STALE_MS;
}

export function evaluateServerUserTick(params: {
  session: ServerRunnerUserSession;
  tickers: CryptoTicker[];
  chartAnalysisByKey?: Map<string, RealMarketAnalysisResult>;
  pendingBotIds?: Set<string>;
  nowMs?: number;
}): {
  updatedSession: ServerRunnerUserSession;
  changed: boolean;
  telegramAlerts: ServerRunnerTelegramEvent[];
  pendingRealDispatches: PendingServerRealDispatch[];
} {
  const {
    session,
    tickers,
    chartAnalysisByKey = new Map<string, RealMarketAnalysisResult>(),
    pendingBotIds = new Set<string>(),
    nowMs = Date.now(),
  } = params;

  if (!shouldServerEvaluateUser(session, nowMs) || tickers.length === 0) {
    return {
      updatedSession: session,
      changed: false,
      telegramAlerts: [],
      pendingRealDispatches: [],
    };
  }

  const currentProfile = session.profile;
  const currentBots = session.bots || [];
  const currentOrders = session.orders || [];
  const exchangeKeys = session.exchangeKeys || [];
  const preReconcile = reconcileDailyLossCircuitBreaker({
    bots: currentBots,
    protection: currentProfile.dailyLossProtection,
    orders: currentOrders,
    now: new Date(nowMs),
  });
  const normalizedProtection = preReconcile.protection;
  const workingBots = preReconcile.bots;
  const preChanged = preReconcile.botsChanged || preReconcile.protectionChanged;
  const protectionDayChanged =
    preReconcile.protectionChanged ||
    normalizedProtection.lastLossDate !== currentProfile.dailyLossProtection?.lastLossDate;

  const serverEventsToAdd: ServerRunnerEventLog[] = [];
  const telegramAlerts: ServerRunnerTelegramEvent[] = [];

  if (preReconcile.trippedNow || preReconcile.pausedCount > 0) {
    const preReason =
      preReconcile.tripReason ||
      normalizedProtection.trippedReason ||
      `Daily loss limit reached (${normalizedProtection.currentDayLosses}/${normalizedProtection.maxLossesPerDay})`;
    serverEventsToAdd.push({
      id: `srv_cb_pre_${nowMs}`,
      timestamp: new Date(nowMs).toISOString(),
      summary: `🛑 [SERVER CIRCUIT BREAKER] Paused ${preReconcile.pausedCount} bot(s): ${preReason}`,
    });
    telegramAlerts.push({
      eventType: 'BOT_STOPPED',
      subject: `Circuit Breaker (${preReconcile.pausedModes.join('/') || 'ALL'})`,
      htmlMessage: formatBotStoppedTelegramMessage({
        trigger: 'CIRCUIT_BREAKER',
        mode: preReconcile.pausedModes[0] || 'PAPER',
        pausedCount: preReconcile.pausedCount,
        reason: preReason,
        language: currentProfile.language || 'en',
      }),
      dedupeKey: `srv_cb_pre:${normalizedProtection.lastLossDate}:${normalizedProtection.currentDayLosses}:${preReconcile.pausedCount}`,
    });
  }

  const runningModes = new Set<Mode>();
  for (const b of workingBots) {
    if (b?.status === 'RUNNING') {
      runningModes.add((b.mode || 'PAPER') as Mode);
    }
  }

  if (runningModes.size === 0) {
    if (!preChanged) {
      return {
        updatedSession: session,
        changed: false,
        telegramAlerts: [],
        pendingRealDispatches: [],
      };
    }
    return {
      updatedSession: {
        ...session,
        bots: workingBots,
        profile: {
          ...currentProfile,
          dailyLossProtection: normalizedProtection,
        },
        serverRevision: session.serverRevision + 1,
        serverTickCount: session.serverTickCount + 1,
        recentServerEvents: [...serverEventsToAdd, ...session.recentServerEvents].slice(0, 20),
      },
      changed: true,
      telegramAlerts,
      pendingRealDispatches: [],
    };
  }

  const walletsByMode: Partial<Record<Mode, WalletAccount>> = {};
  const holdingsByMode: Partial<Record<Mode, Record<string, any>>> = {};
  for (const activeM of runningModes) {
    const w = ensureModeWallet(currentProfile, activeM, workingBots, currentOrders);
    walletsByMode[activeM] = w;
    holdingsByMode[activeM] = w.holdings;
  }

  const allOpenPositions = workingBots
    .map((b) => b.openPosition)
    .filter((p): p is NonNullable<typeof p> => Boolean(p && p.quantity > 0));

  const isModeBlocked = (targetMode: Mode, protection: DailyLossProtection): boolean => {
    const modeMatches = !protection.trippedMode || protection.trippedMode === targetMode;
    if (protection.isCircuitBreakerTripped && modeMatches) return true;
    if (protection.enabled) {
      const maxLimit = Math.max(1, protection.maxLossesPerDay || 3);
      if ((protection.currentDayLosses || 0) >= maxLimit) return true;
    }
    const maxConsec = Math.max(1, protection.consecutiveLossLimit || 3);
    if (protection.autoPauseBots !== false && (protection.consecutiveLosses || 0) >= maxConsec) {
      return true;
    }
    return false;
  };

  const maxDailyLimit = Math.max(1, normalizedProtection.maxLossesPerDay || 3);
  const maxConsecLimit = Math.max(1, normalizedProtection.consecutiveLossLimit || 3);
  let projectedDayLosses = normalizedProtection.currentDayLosses || 0;
  let projectedConsecLosses = normalizedProtection.consecutiveLosses || 0;
  let trippedAllThisCycle = false;
  const trippedModesThisCycle = new Set<Mode>();

  let hasChanges = preChanged;
  let walletUpdated = false;
  let futuresMarginUpdated = false;
  let workingFuturesMargin = currentProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE;
  const protectionEvents: Array<{ type: 'WIN' | 'LOSS'; mode: Mode }> = [];
  const historyOrdersToAdd: Order[] = [];
  const pendingRealDispatches: PendingServerRealDispatch[] = [];

  const emotionalFilterConfig = normalizeEmotionalFilterConfig(currentProfile.emotionalFilter);
  const panicAssessment = assessMarketPanicState({
    tickers,
    news: [],
    currentDayLosses: normalizedProtection.currentDayLosses,
    maxLossesPerDay: maxDailyLimit,
    config: emotionalFilterConfig,
    language: currentProfile.language || 'en',
  });

  const updatedBots = workingBots.map((bot) => {
    if (!bot || bot.status !== 'RUNNING') return bot;
    const botMode: Mode = bot.mode || 'PAPER';
    const isRealExchange = botMode === 'DEMO' || botMode === 'LIVE';

    if (isRealExchange && pendingBotIds.has(bot.id)) {
      return bot;
    }

    if (
      trippedAllThisCycle ||
      trippedModesThisCycle.has(botMode) ||
      isModeBlocked(botMode, normalizedProtection)
    ) {
      return bot;
    }

    const matchingTicker = tickers.find((t) => t.symbol === bot.pair);
    if (!matchingTicker) return bot;

    const freshChartAnalysis =
      bot.strategy === 'FUTURES_GRID'
        ? (chartAnalysisByKey.get(`${bot.pair}:FUTURES`) ?? chartAnalysisByKey.get(bot.pair) ?? null)
        : (chartAnalysisByKey.get(bot.pair) ?? null);

    if (panicAssessment.shouldPauseFutures && bot.strategy === 'FUTURES_GRID' && !bot.futuresPosition) {
      hasChanges = true;
      const panicTs = new Date(nowMs).toISOString();
      serverEventsToAdd.push({
        id: `srv_evt_${nowMs}_${bot.id}`,
        timestamp: panicTs,
        summary: `Paused ${bot.name} (${bot.pair}) via Panic Guard`,
      });
      telegramAlerts.push({
        eventType: 'BOT_STOPPED',
        subject: `${bot.name} (${bot.pair})`,
        htmlMessage: formatBotStoppedTelegramMessage({
          trigger: 'PANIC_GUARD',
          mode: botMode,
          botName: bot.name,
          pair: bot.pair,
          reason: panicAssessment.headline,
          language: currentProfile.language || 'en',
        }),
        dedupeKey: `srv_panic_fut:${bot.id}:${Math.floor(nowMs / (15 * 60_000))}`,
      });
      return {
        ...bot,
        status: 'PAUSED' as BotStatus,
        pausedBy: 'CIRCUIT_BREAKER' as const,
        pausedMode: botMode,
        pauseReason: panicAssessment.headline,
        lastActivityAt: panicTs,
        logs: [
          {
            id: `l_srv_emo_${nowMs}_${bot.id}`,
            timestamp: panicTs,
            level: 'WARN' as const,
            message: `☁️🧠 [SERVER PANIC GUARD] Auto-paused Futures bot during ${panicAssessment.level} (${panicAssessment.panicScore}/100).`,
          },
          ...(bot.logs || []),
        ].slice(0, 50),
      };
    }

    const { tickBot: guardedBot, originalStopLoss } = buildPanicGuardedBotForTick(
      bot,
      panicAssessment
    );

    if (guardedBot.strategy === 'FUTURES_GRID') {
      const futKey = isRealExchange
        ? findRunnerExchangeKey(exchangeKeys, botMode, 'FUTURES')
        : null;
      if (isRealExchange && !futKey) {
        return bot;
      }

      const futEligibility = checkFuturesPaperEligibility(guardedBot, {
        allowRealExchangeMode: isRealExchange,
      });
      if (!futEligibility.allowed) return bot;

      const futAvailMargin = isRealExchange
        ? (walletsByMode[botMode]?.availableUsdt ?? getBalanceForMode(currentProfile, botMode))
        : workingFuturesMargin;

      const futRes = evaluateFuturesPaperBotTick(guardedBot, matchingTicker, {
        availableFuturesMargin: futAvailMargin,
        chartAnalysis: freshChartAnalysis,
        blockNewEntries: panicAssessment.shouldBlockNewEntries,
        panicBlockReason: panicAssessment.headline,
        allowRealExchangeMode: isRealExchange,
        executionVenueTag: futKey
          ? `${futKey.exchangeId.toUpperCase()}_FUTURES_${futKey.isTestnet ? 'TESTNET' : 'MAINNET'}`
          : undefined,
      });

      const normalizedFutBot: BotModel = {
        ...futRes.updatedBot,
        config: {
          ...futRes.updatedBot.config,
          stopLossPercent: originalStopLoss,
        },
      };

      if (isRealExchange && futRes.executedOrders.length > 0 && futKey) {
        pendingRealDispatches.push({
          bot,
          botMode,
          marketType: 'FUTURES',
          exchangeKey: futKey,
          updatedBot: normalizedFutBot,
          executedOrders: futRes.executedOrders,
          canceledOrders: [],
          updatedFuturesMargin: futRes.updatedFuturesMargin,
          pnlChange: futRes.pnlChange,
          occurredLoss: futRes.occurredLoss,
        });
        return bot;
      }

      if (!isRealExchange && futRes.updatedFuturesMargin !== workingFuturesMargin) {
        workingFuturesMargin = futRes.updatedFuturesMargin;
        futuresMarginUpdated = true;
      }

      if (
        futRes.executedOrders.length > 0 ||
        futRes.pnlChange !== 0 ||
        futRes.updatedBot.status !== bot.status ||
        futRes.updatedBot.futuresPosition?.id !== bot.futuresPosition?.id ||
        futRes.updatedBot.futuresPosition?.quantity !== bot.futuresPosition?.quantity ||
        futRes.updatedBot.futuresPosition?.stopLossPrice !== bot.futuresPosition?.stopLossPrice ||
        futRes.updatedBot.futuresPosition?.tp1Hit !== bot.futuresPosition?.tp1Hit ||
        futRes.updatedBot.futuresPosition?.tp2Hit !== bot.futuresPosition?.tp2Hit ||
        futRes.updatedBot.futuresPosition?.bestPrice !== bot.futuresPosition?.bestPrice ||
        futRes.updatedBot.highWatermarkPrice !== bot.highWatermarkPrice ||
        futRes.updatedBot.activeTrailingStopPrice !== bot.activeTrailingStopPrice ||
        futRes.updatedBot.lastProcessedTickSignature !== bot.lastProcessedTickSignature ||
        futRes.updatedBot.logs?.[0]?.id !== bot.logs?.[0]?.id
      ) {
        hasChanges = true;
        if (futRes.occurredLoss) {
          projectedDayLosses += 1;
          projectedConsecLosses += 1;
          protectionEvents.push({ type: 'LOSS', mode: botMode });
          if (
            (normalizedProtection.enabled && projectedDayLosses >= maxDailyLimit) ||
            (normalizedProtection.autoPauseBots !== false && projectedConsecLosses >= maxConsecLimit)
          ) {
            trippedAllThisCycle = true;
            trippedModesThisCycle.add(botMode);
          }
        } else if (futRes.pnlChange > 0) {
          projectedConsecLosses = 0;
          protectionEvents.push({ type: 'WIN', mode: botMode });
        }

        if (futRes.executedOrders.length > 0) {
          historyOrdersToAdd.push(...futRes.executedOrders);
          for (const execOrd of futRes.executedOrders) {
            const isRisk =
              execOrd.type === 'STOP_LOSS' ||
              (execOrd.reason || '').toUpperCase().includes('LIQUIDATION');
            serverEventsToAdd.push({
              id: `srv_evt_${execOrd.id}`,
              timestamp: execOrd.timestamp || new Date(nowMs).toISOString(),
              summary: `[${botMode} FUTURES] ${bot.name}: ${execOrd.side} ${execOrd.symbol} @ $${execOrd.price}`,
            });
            telegramAlerts.push({
              eventType: isRisk ? 'STOP_LOSS' : 'TRADE',
              subject: `${execOrd.symbol} ${execOrd.side} · ${bot.name}`,
              htmlMessage: formatTradeTelegramMessage({
                order: execOrd,
                bot: normalizedFutBot,
                mode: botMode,
                language: currentProfile.language || 'en',
              }),
              dedupeKey: `order:${execOrd.id}`,
            });
          }
        }

        if (bot.status === 'RUNNING' && futRes.updatedBot.status === 'PAUSED') {
          telegramAlerts.push({
            eventType: 'BOT_STOPPED',
            subject: `${bot.name} (${bot.pair})`,
            htmlMessage: formatBotStoppedTelegramMessage({
              trigger:
                futRes.updatedBot.pausedBy === 'TRADE_COMPLETE'
                  ? 'TRADE_COMPLETE'
                  : futRes.updatedBot.pausedBy === 'BOT_LOSS_LIMIT'
                  ? 'BOT_LOSS_LIMIT'
                  : 'LIQUIDATION',
              mode: botMode,
              botName: bot.name,
              pair: bot.pair,
              reason: futRes.updatedBot.pauseReason || 'Auto-paused by Server Auto-Runner',
              language: currentProfile.language || 'en',
            }),
            dedupeKey: `bot_stop:${bot.id}:${futRes.updatedBot.pauseReason || 'paused'}`,
          });
        }
        return normalizedFutBot;
      }
      return bot;
    }

    // Spot bot route
    const spotKey = isRealExchange
      ? findRunnerExchangeKey(exchangeKeys, botMode, 'SPOT')
      : null;
    if (isRealExchange && !spotKey) {
      return bot;
    }

    const spotScope = checkSpotOnlyExecutionEligibility(guardedBot);
    if (!spotScope.allowed) return bot;

    const prevWallet =
      walletsByMode[botMode] ??
      ensureModeWallet(currentProfile, botMode, workingBots, currentOrders);

    const evalResult = evaluateBotMarketTick(guardedBot, matchingTicker, true, botMode, {
      holdings: holdingsByMode[botMode] ?? prevWallet.holdings,
      wallet: prevWallet,
      openPositions: allOpenPositions,
      existingOrders: [...currentOrders, ...historyOrdersToAdd],
      chartAnalysis: freshChartAnalysis,
      requireOrderBook: false,
      blockNewEntries: panicAssessment.shouldBlockNewEntries,
      panicBlockReason: panicAssessment.headline,
    });

    const normalizedSpotBot: BotModel = {
      ...evalResult.updatedBot,
      config: {
        ...evalResult.updatedBot.config,
        stopLossPercent: originalStopLoss,
      },
    };

    if (isRealExchange && evalResult.executedOrders.length > 0 && spotKey) {
      pendingRealDispatches.push({
        bot,
        botMode,
        marketType: 'SPOT',
        exchangeKey: spotKey,
        updatedBot: normalizedSpotBot,
        executedOrders: evalResult.executedOrders,
        canceledOrders: evalResult.canceledOrders,
        updatedWallet: evalResult.updatedWallet,
        pnlChange: evalResult.pnlChange,
        occurredLoss: evalResult.occurredLoss,
      });
      return bot;
    }

    if (evalResult.updatedWallet && evalResult.updatedWallet !== prevWallet) {
      walletsByMode[botMode] = evalResult.updatedWallet;
      holdingsByMode[botMode] = evalResult.updatedWallet.holdings;
      walletUpdated = true;
    } else if (evalResult.executedOrders.length > 0 || evalResult.canceledOrders.length > 0) {
      holdingsByMode[botMode] = evalResult.updatedHoldings;
      walletsByMode[botMode] = {
        ...prevWallet,
        holdings: evalResult.updatedHoldings,
      };
      walletUpdated = true;
    }

    if (
      evalResult.executedOrders.length > 0 ||
      evalResult.canceledOrders.length > 0 ||
      evalResult.pnlChange !== 0 ||
      evalResult.updatedBot.status !== bot.status ||
      evalResult.updatedBot.openPosition?.id !== bot.openPosition?.id ||
      evalResult.updatedBot.activeOrdersCount !== bot.activeOrdersCount ||
      evalResult.updatedBot.activeTrailingStopPrice !== bot.activeTrailingStopPrice ||
      evalResult.updatedBot.highWatermarkPrice !== bot.highWatermarkPrice ||
      evalResult.updatedBot.bearishConfirmationCount !== bot.bearishConfirmationCount ||
      evalResult.updatedBot.config.upperPrice !== bot.config.upperPrice ||
      evalResult.updatedBot.lastProcessedTickSignature !== bot.lastProcessedTickSignature ||
      evalResult.updatedBot.logs?.[0]?.id !== bot.logs?.[0]?.id
    ) {
      hasChanges = true;
      if (evalResult.occurredLoss) {
        projectedDayLosses += 1;
        projectedConsecLosses += 1;
        protectionEvents.push({ type: 'LOSS', mode: botMode });
        if (
          (normalizedProtection.enabled && projectedDayLosses >= maxDailyLimit) ||
          (normalizedProtection.autoPauseBots !== false && projectedConsecLosses >= maxConsecLimit)
        ) {
          trippedAllThisCycle = true;
          trippedModesThisCycle.add(botMode);
        }
      } else if (evalResult.pnlChange > 0) {
        projectedConsecLosses = 0;
        protectionEvents.push({ type: 'WIN', mode: botMode });
      }

      if (evalResult.executedOrders.length > 0) {
        historyOrdersToAdd.push(...evalResult.executedOrders);
        for (const execOrd of evalResult.executedOrders) {
          const isRisk =
            execOrd.type === 'STOP_LOSS' ||
            (execOrd.reason || '').toUpperCase().includes('RISK PROTECTION');
          serverEventsToAdd.push({
            id: `srv_evt_${execOrd.id}`,
            timestamp: execOrd.timestamp || new Date(nowMs).toISOString(),
            summary: `[${botMode} SPOT] ${bot.name}: ${execOrd.side} ${execOrd.symbol} @ $${execOrd.price}`,
          });
          telegramAlerts.push({
            eventType: isRisk ? 'STOP_LOSS' : 'TRADE',
            subject: `${execOrd.symbol} ${execOrd.side} · ${bot.name}`,
            htmlMessage: formatTradeTelegramMessage({
              order: execOrd,
              bot: normalizedSpotBot,
              mode: botMode,
              language: currentProfile.language || 'en',
            }),
            dedupeKey: `order:${execOrd.id}`,
          });
        }
      }

      if (bot.status === 'RUNNING' && evalResult.updatedBot.status === 'PAUSED') {
        telegramAlerts.push({
          eventType: 'BOT_STOPPED',
          subject: `${bot.name} (${bot.pair})`,
          htmlMessage: formatBotStoppedTelegramMessage({
            trigger:
              evalResult.updatedBot.pausedBy === 'TRADE_COMPLETE'
                ? 'TRADE_COMPLETE'
                : evalResult.updatedBot.pausedBy === 'BOT_LOSS_LIMIT'
                ? 'BOT_LOSS_LIMIT'
                : 'CIRCUIT_BREAKER',
            mode: botMode,
            botName: bot.name,
            pair: bot.pair,
            reason: evalResult.updatedBot.pauseReason || 'Auto-paused by Server Spot risk rule',
            language: currentProfile.language || 'en',
          }),
          dedupeKey: `bot_stop:${bot.id}:${evalResult.updatedBot.pauseReason || 'paused'}`,
        });
      }

      if (evalResult.canceledOrders.length > 0) {
        historyOrdersToAdd.push(...evalResult.canceledOrders);
      }

      return normalizedSpotBot;
    }

    return bot;
  });

  if (!hasChanges && !protectionDayChanged && pendingRealDispatches.length === 0) {
    return {
      updatedSession: {
        ...session,
        serverTickCount: session.serverTickCount + 1,
      },
      changed: false,
      telegramAlerts: [],
      pendingRealDispatches: [],
    };
  }

  let nextProtection = normalizedProtection;
  for (const evt of protectionEvents) {
    if (evt.type === 'WIN') {
      nextProtection = recordWinOnProtection(nextProtection);
    } else {
      nextProtection = recordLossOnProtection(nextProtection, 1).protection;
    }
  }

  let nextOrders = currentOrders;
  if (historyOrdersToAdd.length > 0) {
    const seen = new Set<string>();
    nextOrders = [...historyOrdersToAdd, ...currentOrders]
      .filter((o) => {
        if (!o?.id || seen.has(o.id)) return false;
        seen.add(o.id);
        return true;
      })
      .slice(0, 350);
  }

  const cycleFallbackMode = trippedModesThisCycle.values().next().value;
  const postReconcile = reconcileDailyLossCircuitBreaker({
    bots: updatedBots,
    protection: nextProtection,
    orders: nextOrders,
    fallbackMode: cycleFallbackMode,
    now: new Date(nowMs),
  });
  const nextBots = postReconcile.bots;
  nextProtection = postReconcile.protection;
  if (postReconcile.botsChanged || postReconcile.protectionChanged) {
    hasChanges = true;
  }
  if (postReconcile.trippedNow || postReconcile.pausedCount > 0) {
    const cbReason =
      postReconcile.tripReason ||
      nextProtection.trippedReason ||
      `Daily loss limit reached (${nextProtection.currentDayLosses}/${nextProtection.maxLossesPerDay})`;
    serverEventsToAdd.push({
      id: `srv_cb_${nowMs}`,
      timestamp: new Date(nowMs).toISOString(),
      summary: `🛑 [SERVER CIRCUIT BREAKER] Paused ${postReconcile.pausedCount} bot(s): ${cbReason}`,
    });
    telegramAlerts.push({
      eventType: 'BOT_STOPPED',
      subject: `Circuit Breaker (${postReconcile.pausedModes.join('/') || cycleFallbackMode || 'ALL'})`,
      htmlMessage: formatBotStoppedTelegramMessage({
        trigger: 'CIRCUIT_BREAKER',
        mode: postReconcile.pausedModes[0] || cycleFallbackMode || 'PAPER',
        pausedCount: postReconcile.pausedCount,
        reason: cbReason,
        language: currentProfile.language || 'en',
      }),
      dedupeKey: `srv_cb:${normalizedProtection.lastLossDate}:${nextProtection.currentDayLosses}:${postReconcile.pausedCount}`,
    });
  }

  let nextProfile = currentProfile;
  if (
    walletUpdated ||
    futuresMarginUpdated ||
    protectionDayChanged ||
    postReconcile.protectionChanged ||
    nextProtection !== normalizedProtection
  ) {
    const nextPaper = walletsByMode.PAPER
      ? roundDec(walletsByMode.PAPER.availableUsdt, 2)
      : currentProfile.paperBalance;
    const nextDemo = walletsByMode.DEMO
      ? roundDec(walletsByMode.DEMO.availableUsdt, 2)
      : currentProfile.demoBalance;
    const nextLive = walletsByMode.LIVE
      ? roundDec(walletsByMode.LIVE.availableUsdt, 2)
      : currentProfile.liveBalance;
    nextProfile = {
      ...currentProfile,
      paperBalance: nextPaper,
      futuresPaperBalance: futuresMarginUpdated
        ? roundDec(workingFuturesMargin, 2)
        : (currentProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE),
      demoBalance: nextDemo,
      liveBalance: nextLive,
      dailyLossProtection: nextProtection,
      wallets: {
        ...(currentProfile.wallets || {}),
        ...(walletsByMode.PAPER ? { PAPER: walletsByMode.PAPER } : {}),
        ...(walletsByMode.DEMO ? { DEMO: walletsByMode.DEMO } : {}),
        ...(walletsByMode.LIVE ? { LIVE: walletsByMode.LIVE } : {}),
      },
      spotHoldings: {
        ...(currentProfile.spotHoldings || {}),
        ...(walletsByMode.PAPER ? { PAPER: walletsByMode.PAPER.holdings } : {}),
        ...(walletsByMode.DEMO ? { DEMO: walletsByMode.DEMO.holdings } : {}),
        ...(walletsByMode.LIVE ? { LIVE: walletsByMode.LIVE.holdings } : {}),
      },
    };
  }

  const tradesAdded = historyOrdersToAdd.filter((o) => o.status === 'FILLED').length;
  const nowIso = new Date(nowMs).toISOString();

  return {
    updatedSession: {
      ...session,
      bots: nextBots,
      orders: nextOrders,
      profile: nextProfile,
      serverRevision: session.serverRevision + (hasChanges || protectionDayChanged ? 1 : 0),
      serverTickCount: session.serverTickCount + 1,
      serverTradesExecuted: session.serverTradesExecuted + tradesAdded,
      lastExecutedAt:
        tradesAdded > 0 || serverEventsToAdd.length > 0 ? nowIso : session.lastExecutedAt,
      recentServerEvents: [...serverEventsToAdd, ...session.recentServerEvents].slice(0, 20),
    },
    changed: hasChanges || protectionDayChanged,
    telegramAlerts,
    pendingRealDispatches,
  };
}

export function sanitizeSessionForDisk(session: ServerRunnerUserSession): Record<string, unknown> {
  const safeNotifications = session.profile?.notifications
    ? {
        ...session.profile.notifications,
        telegramBotToken: undefined,
        telegramWebhook: undefined,
      }
    : undefined;

  return {
    uid: session.uid,
    enabled: session.enabled,
    forceAlwaysServer: session.forceAlwaysServer,
    autoTradeEnabled: session.autoTradeEnabled,
    lastClientSyncAt: session.lastClientSyncAt,
    bots: (session.bots || []).slice(0, 80),
    orders: (session.orders || []).slice(0, 350),
    profile: {
      ...session.profile,
      notifications: safeNotifications,
    },
    serverRevision: session.serverRevision,
    serverTickCount: session.serverTickCount,
    serverTradesExecuted: session.serverTradesExecuted,
    lastExecutedAt: session.lastExecutedAt || null,
    recentServerEvents: (session.recentServerEvents || []).slice(0, 20),
  };
}

export function sanitizeSessionForClient(session: ServerRunnerUserSession, nowMs: number = Date.now()) {
  const runningBotsCount = (session.bots || []).filter((b) => b && b.status === 'RUNNING').length;
  const isEvaluatingOnServer = shouldServerEvaluateUser(session, nowMs);
  const modeStatus: 'SERVER_RUNNING' | 'BROWSER_STANDBY' | 'PAUSED' = !session.enabled
    ? 'PAUSED'
    : isEvaluatingOnServer
    ? 'SERVER_RUNNING'
    : 'BROWSER_STANDBY';

  return {
    enabled: session.enabled,
    forceAlwaysServer: session.forceAlwaysServer,
    modeStatus,
    runningBotsCount,
    serverRevision: session.serverRevision,
    serverTickCount: session.serverTickCount,
    serverTradesExecuted: session.serverTradesExecuted,
    lastExecutedAt: session.lastExecutedAt || null,
    lastClientSyncAt: session.lastClientSyncAt,
    recentServerEvents: session.recentServerEvents || [],
    bots: session.bots || [],
    orders: session.orders || [],
    profilePatch: {
      paperBalance: session.profile?.paperBalance,
      futuresPaperBalance: session.profile?.futuresPaperBalance,
      demoBalance: session.profile?.demoBalance,
      liveBalance: session.profile?.liveBalance,
      wallets: session.profile?.wallets,
      spotHoldings: session.profile?.spotHoldings,
      dailyLossProtection: session.profile?.dailyLossProtection,
    },
  };
}
