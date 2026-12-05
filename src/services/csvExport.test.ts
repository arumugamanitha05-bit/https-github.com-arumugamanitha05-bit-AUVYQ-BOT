import test from 'node:test';
import assert from 'node:assert/strict';
import { generateOrdersCSVContent, escapeCSVValue } from './csvExport';
import { Order, BotModel } from '../types/trading';

test('escapeCSVValue escapes quotes and wraps values in double quotes', () => {
  assert.equal(escapeCSVValue('hello'), '"hello"');
  assert.equal(escapeCSVValue('hello "world"'), '"hello ""world"""');
  assert.equal(escapeCSVValue(123.45), '"123.45"');
  assert.equal(escapeCSVValue(undefined), '""');
});

test('generateOrdersCSVContent generates valid CSV string with BOM and headers', () => {
  const sampleOrders: Order[] = [
    {
      id: 'ord_99',
      botId: 'bot_01',
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'LIMIT',
      price: 70000,
      amount: 0.1,
      total: 7000,
      fee: 7,
      status: 'FILLED',
      timestamp: '2026-11-12T10:00:00.000Z',
      reason: 'Grid Buy Level #1',
      isDemo: true
    }
  ];

  const sampleBots: BotModel[] = [
    {
      id: 'bot_01',
      name: 'BTC Grid Sentinel',
      pair: 'BTC/USDT',
      strategy: 'GRID',
      mode: 'PAPER',
      status: 'RUNNING',
      createdTime: '2026-11-01',
      totalPnL: 500,
      pnlPercent: 5,
      winCount: 10,
      lossCount: 1,
      tradesExecuted: 11,
      activeOrdersCount: 4,
      config: { lowerPrice: 60000, upperPrice: 80000, gridCount: 10, investmentAmount: 5000 },
      logs: []
    }
  ];

  const csv = generateOrdersCSVContent(sampleOrders, sampleBots);

  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"Order ID","Origin / Strategy Bot"'));
  assert.ok(csv.includes('"ord_99"'));
  assert.ok(csv.includes('"BTC Grid Sentinel"'));
  assert.ok(csv.includes('"BTC/USDT"'));
  assert.ok(csv.includes('"BUY"'));
  assert.ok(csv.includes('"Grid Buy Level #1"'));
});
