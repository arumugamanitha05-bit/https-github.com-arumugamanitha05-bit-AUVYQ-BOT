import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_STRATEGY_ORDER,
  buildCloneDraftFromBot,
  buildStrategyEffectivenessReport,
} from './strategyEffectivenessEngine';
import { computeFuturesUnrealizedPnl } from './futuresPaperEngine';
import { createInitialIsolatedTestWallet } from './testWalletService';
import {
  BotModel,
  CryptoTicker,
  IsolatedTestWalletState,
  Order,
} from '../types/trading';

const tickers: CryptoTicker[] = [
  {
    symbol: 'BTC/USDT',
    name: 'Bitcoin',
    baseAsset: 'BTC',
    quoteAsset: 'USDT',
    price: 71000,
    change24h: 2.5,
    high24h: 71500,
    low24h: 69000,
    volume24h: 2800000000,
    sparkline: [69500, 71000],
  },
  {
    symbol: 'SOL/USDT',
    name: 'Solana',
    baseAsset: 'SOL',
    quoteAsset: 'USDT',
    price: 192,
    change24h: 4.1,
    high24h: 195,
    low24h: 183,
    volume24h: 950000000,
    sparkline: [185, 192],
  },
  {
    symbol: 'ETH/USDT',
    name: 'Ethereum',
    baseAsset: 'ETH',
    quoteAsset: 'USDT',
    price: 3450,
    change24h: -1.4,
    high24h: 3520,
    low24h: 3410,
    volume24h: 1500000000,
    sparkline: [3510, 3450],
  },
];

const sampleBots: BotModel[] = [
  {
    id: 'bot_fut_sol',
    name: 'SOL Futures Sniper',
    pair: 'SOL/USDT',
    strategy: 'FUTURES_GRID',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: '2026-11-20T08:00:00.000Z',
    totalPnL: 0,
    pnlPercent: 0,
    winCount: 0,
    lossCount: 0,
    tradesExecuted: 0,
    activeOrdersCount: 1,
    config: {
      investmentAmount: 400,
      leverage: 5,
      futuresSide: 'LONG',
      marginType: 'ISOLATED',
      multiTpEnabled: true,
      tp1Percent: 3.5,
      tp2Percent: 7.0,
      tp3Percent: 12.0,
      stopLossPercent: 2.0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.8,
    },
    futuresPosition: {
      id: 'fpos_sol_1',
      botId: 'bot_fut_sol',
      symbol: 'SOL/USDT',
      side: 'LONG',
      entryPrice: 188,
      entryTotal: 940,
      quantity: 5,
      leverage: 5,
      marginType: 'ISOLATED',
      marginUsed: 188,
      entryFee: 0.38,
      liquidationPrice: 152,
      takeProfitPrice: 205,
      stopLossPrice: 184,
      tp1Hit: false,
      tp2Hit: false,
      bestPrice: 192,
      openedAt: '2026-11-24T08:00:00.000Z',
    },
    logs: [],
  },
  {
    id: 'bot_spot_btc',
    name: 'BTC Confluence Core',
    pair: 'BTC/USDT',
    strategy: 'REAL_SMART_CONFLUENCE',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: '2026-11-20T09:00:00.000Z',
    totalPnL: 120,
    pnlPercent: 12,
    winCount: 4,
    lossCount: 1,
    tradesExecuted: 5,
    activeOrdersCount: 1,
    config: {
      investmentAmount: 1000,
      takeProfitPercent: 3.2,
      stopLossPercent: 1.5,
      trailingStopEnabled: true,
      trailingStopPercent: 1.1,
    },
    logs: [],
  },
  {
    id: 'bot_fut_eth_weak',
    name: 'ETH Futures Loser',
    pair: 'ETH/USDT',
    strategy: 'FUTURES_GRID',
    mode: 'LIVE',
    status: 'PAUSED',
    createdTime: '2026-11-21T10:00:00.000Z',
    totalPnL: -90,
    pnlPercent: -18,
    winCount: 1,
    lossCount: 3,
    tradesExecuted: 4,
    activeOrdersCount: 0,
    config: {
      investmentAmount: 500,
      leverage: 4,
      futuresSide: 'LONG',
      marginType: 'ISOLATED',
      takeProfitPercent: 4,
      stopLossPercent: 2,
      trailingStopEnabled: false,
    },
    logs: [],
  },
];

const sampleOrders: Order[] = [
  {
    id: 'o1',
    botId: 'bot_fut_sol',
    symbol: 'SOL/USDT',
    side: 'SELL',
    type: 'TAKE_PROFIT',
    price: 191,
    amount: 5,
    total: 955,
    fee: 0.4,
    status: 'FILLED',
    timestamp: '2026-11-24T01:00:00.000Z',
    isDemo: true,
    outcome: 'WIN',
    pnl: 85,
  },
  {
    id: 'o2',
    botId: 'bot_fut_sol',
    symbol: 'SOL/USDT',
    side: 'SELL',
    type: 'TAKE_PROFIT',
    price: 192,
    amount: 5,
    total: 960,
    fee: 0.4,
    status: 'FILLED',
    timestamp: '2026-11-24T03:00:00.000Z',
    isDemo: true,
    outcome: 'WIN',
    pnl: 65,
  },
  {
    id: 'o3',
    botId: 'bot_fut_sol',
    symbol: 'SOL/USDT',
    side: 'SELL',
    type: 'STOP_LOSS',
    price: 186,
    amount: 5,
    total: 930,
    fee: 0.4,
    status: 'FILLED',
    timestamp: '2026-11-24T05:00:00.000Z',
    isDemo: true,
    outcome: 'LOSS',
    pnl: -25,
  },
  {
    id: 'o4',
    botId: 'bot_spot_btc',
    symbol: 'BTC/USDT',
    side: 'SELL',
    type: 'TAKE_PROFIT',
    price: 70900,
    amount: 0.02,
    total: 1418,
    fee: 0.8,
    status: 'FILLED',
    timestamp: '2026-11-24T06:00:00.000Z',
    isDemo: true,
    outcome: 'WIN',
    pnl: 110,
  },
  {
    id: 'o5',
    botId: 'bot_spot_btc',
    symbol: 'BTC/USDT',
    side: 'SELL',
    type: 'STOP_LOSS',
    price: 69400,
    amount: 0.02,
    total: 1388,
    fee: 0.8,
    status: 'FILLED',
    timestamp: '2026-11-24T07:00:00.000Z',
    isDemo: true,
    outcome: 'LOSS',
    pnl: -30,
  },
];

test('buildStrategyEffectivenessReport aggregates Strategy x Pair matrix, leaders, and untraded cells accurately', () => {
  const report = buildStrategyEffectivenessReport({
    bots: sampleBots,
    orders: sampleOrders,
    tickers,
    metric: 'net_pnl_usd',
    modeFilter: 'ALL',
    marketScope: 'ALL',
    includeUnrealized: true,
    showAllStrategies: true,
  });

  assert.equal(report.totalBotsCount, 3);
  assert.equal(report.strategies.length, ALL_STRATEGY_ORDER.length);
  assert.equal(report.pairs.length, 3);

  // SOL Futures Sniper: realized = 85 + 65 - 25 = 125; unrealized LONG 5*(192 - 188) minus entry/exit fees
  const expectedUnrealized = computeFuturesUnrealizedPnl(
    sampleBots[0].futuresPosition!,
    192
  ).unrealizedPnl;
  const solCell = report.cellMap['FUTURES_GRID__SOL/USDT'];
  assert.ok(solCell);
  assert.equal(solCell.hasData, true);
  assert.equal(solCell.realizedPnlUsd, 125);
  assert.equal(solCell.unrealizedPnlUsd, expectedUnrealized);
  assert.equal(solCell.netPnlUsd, Number((125 + expectedUnrealized).toFixed(2)));
  assert.equal(solCell.winCount, 2);
  assert.equal(solCell.lossCount, 1);
  assert.equal(solCell.profitFactor, 6.0); // 150 / 25
  assert.equal(solCell.isTopCell, true);

  // ETH Futures Loser uses bot summary fallback because no order objects are provided for it
  const ethCell = report.cellMap['FUTURES_GRID__ETH/USDT'];
  assert.ok(ethCell);
  assert.equal(ethCell.hasData, true);
  assert.equal(ethCell.netPnlUsd, -90);
  assert.equal(ethCell.winRate, 25);
  assert.equal(ethCell.isWorstCell, true);

  // Untraded combo (Spot Confluence on SOL/USDT) must remain empty/null
  const untradedCell = report.cellMap['REAL_SMART_CONFLUENCE__SOL/USDT'];
  assert.ok(untradedCell);
  assert.equal(untradedCell.hasData, false);
  assert.equal(untradedCell.value, null);
  assert.equal(untradedCell.intensity, 0);

  // Top & weakest identification
  assert.equal(report.topBot?.botId, 'bot_fut_sol');
  assert.equal(report.topPair?.pair, 'SOL/USDT');
  assert.equal(report.weakestBot?.botId, 'bot_fut_eth_weak');
  assert.equal(report.weakestBot?.effectivenessTier, 'UNDERPERFORMING');
});

test('buildStrategyEffectivenessReport supports modeFilter, marketScope, searchQuery, and TEST_WALLET dataSource', () => {
  const futuresOnly = buildStrategyEffectivenessReport({
    bots: sampleBots,
    orders: sampleOrders,
    tickers,
    marketScope: 'FUTURES',
    modeFilter: 'PAPER',
  });
  assert.equal(futuresOnly.totalBotsCount, 1);
  assert.equal(futuresOnly.botRankings[0].botId, 'bot_fut_sol');

  const spotOnly = buildStrategyEffectivenessReport({
    bots: sampleBots,
    orders: sampleOrders,
    tickers,
    marketScope: 'SPOT',
  });
  assert.equal(spotOnly.totalBotsCount, 1);
  assert.equal(spotOnly.botRankings[0].botId, 'bot_spot_btc');

  const searchFiltered = buildStrategyEffectivenessReport({
    bots: sampleBots,
    orders: sampleOrders,
    tickers,
    searchQuery: 'eth',
  });
  assert.equal(searchFiltered.totalBotsCount, 1);
  assert.equal(searchFiltered.botRankings[0].pair, 'ETH/USDT');

  const baseTestWallet = createInitialIsolatedTestWallet(new Date('2026-11-24T00:00:00.000Z'));
  const testWalletState: IsolatedTestWalletState = {
    ...baseTestWallet,
    bots: [
      {
        ...sampleBots[1],
        id: 'test_spot_btc',
        name: '$100 Test BTC Bot',
        totalPnL: 12,
        winCount: 3,
        lossCount: 0,
        tradesExecuted: 3,
        config: { investmentAmount: 40 },
      },
    ],
    orders: [],
  };

  const testWalletReport = buildStrategyEffectivenessReport({
    bots: sampleBots,
    orders: sampleOrders,
    tickers,
    testWalletState,
    dataSource: 'TEST_WALLET',
  });
  assert.equal(testWalletReport.totalBotsCount, 1);
  assert.equal(testWalletReport.botRankings[0].botId, 'test_spot_btc');
  assert.equal(testWalletReport.totalNetPnlUsd, 12);
});

test('metric switching normalizes intensity bounds and buildCloneDraftFromBot preserves exact configuration', () => {
  for (const metric of ['net_pnl_usd', 'roi_percent', 'win_rate', 'profit_factor'] as const) {
    const report = buildStrategyEffectivenessReport({
      bots: sampleBots,
      orders: sampleOrders,
      tickers,
      metric,
    });
    const minBound = metric === 'win_rate' || metric === 'profit_factor' ? 0 : -1;
    for (const cell of report.cells) {
      assert.ok(cell.intensity >= minBound && cell.intensity <= 1);
    }
  }

  const draft = buildCloneDraftFromBot(sampleBots[0], 36.25, 66.7);
  assert.equal(draft.symbol, 'SOL/USDT');
  assert.equal(draft.strategy, 'FUTURES_GRID');
  assert.equal(draft.leverage, 5);
  assert.equal(draft.futuresSide, 'LONG');
  assert.equal(draft.marginType, 'ISOLATED');
  assert.equal(draft.multiTpEnabled, true);
  assert.equal(draft.tp1Percent, 3.5);
  assert.equal(draft.tp2Percent, 7.0);
  assert.equal(draft.tp3Percent, 12.0);
  assert.equal(draft.stopLossPercent, 2.0);
  assert.equal(draft.trailingStopEnabled, true);
  assert.equal(draft.trailingStopPercent, 0.8);
});
