import { BotModel, Mode } from '../types/trading';

export type ProfitTrend = 'POSITIVE' | 'NEGATIVE' | 'FLAT';

export interface ProfitTickerSnapshot {
  mode: Mode;
  cumulativeRealizedPnl: number;
  activeBotCount: number;
  modeBotCount: number;
  formattedPnl: string;
  trend: ProfitTrend;
}

function roundToCents(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) || Math.abs(rounded) < 0.005 ? 0 : rounded;
}

export function formatSignedUsd(amount: number): string {
  const normalized = roundToCents(amount);
  const absFormatted = Math.abs(normalized).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  if (normalized > 0) return `+$${absFormatted}`;
  if (normalized < 0) return `-$${absFormatted}`;
  return `$${absFormatted}`;
}

/**
 * Computes the cumulative realized PnL of all active (RUNNING) bots
 * belonging to the currently selected trading mode.
 */
export function calculateActiveBotsRealizedPnl(
  bots: readonly BotModel[] | null | undefined,
  mode: Mode
): ProfitTickerSnapshot {
  const safeBots = Array.isArray(bots) ? bots : [];
  let modeBotCount = 0;
  let activeBotCount = 0;
  let totalCents = 0;

  for (const bot of safeBots) {
    if (!bot) continue;
    const botMode: Mode = bot.mode || 'PAPER';
    if (botMode !== mode) continue;

    modeBotCount += 1;
    if (bot.status !== 'RUNNING') continue;

    activeBotCount += 1;
    const pnl = Number(bot.totalPnL);
    if (Number.isFinite(pnl)) {
      totalCents += Math.round(pnl * 100);
    }
  }

  const cumulativeRealizedPnl = roundToCents(totalCents / 100);
  const trend: ProfitTrend =
    cumulativeRealizedPnl > 0
      ? 'POSITIVE'
      : cumulativeRealizedPnl < 0
      ? 'NEGATIVE'
      : 'FLAT';

  return {
    mode,
    cumulativeRealizedPnl,
    activeBotCount,
    modeBotCount,
    formattedPnl: formatSignedUsd(cumulativeRealizedPnl),
    trend,
  };
}
