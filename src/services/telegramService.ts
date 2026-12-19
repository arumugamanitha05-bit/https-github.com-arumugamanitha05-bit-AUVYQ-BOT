import { BotModel, CryptoTicker, Mode, Order, UserProfile } from '../types/trading';

export interface TelegramAlertPayload {
  botToken?: string;
  useServerScannerToken?: boolean;
  chatId: string;
  message: string;
}

export type TelegramAlertEventType =
  | 'TRADE'
  | 'STOP_LOSS'
  | 'BOT_STOPPED'
  | 'PRICE_MOVE'
  | 'ERROR'
  | 'DAILY_SUMMARY'
  | 'MORNING_GREETING';

export interface TelegramAlertLogEntry {
  id: string;
  timestamp: string;
  eventType: TelegramAlertEventType;
  subject: string;
  status: 'SENT' | 'FAILED';
  detail?: string;
}

export interface PriceMoveAlertCandidate {
  symbol: string;
  currentPrice: number;
  baselinePrice: number;
  movePct: number;
  direction: 'SURGE' | 'DROP';
  change24h: number;
}

export const DEFAULT_PRICE_MOVE_THRESHOLD_PCT = 3.5;
export const DEFAULT_PRICE_MOVE_COOLDOWN_MS = 15 * 60 * 1000;

export function escapeTelegramHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function normalizeTelegramBotToken(raw?: string | null): string {
  let token = String(raw || '').trim();
  if (!token) return '';
  // Strip pasted Telegram API URL prefix if user copied full endpoint
  const urlMatch = token.match(/https?:\/\/api\.telegram\.org\/bot([^/?\s]+)/i);
  if (urlMatch && urlMatch[1]) {
    token = urlMatch[1].trim();
  }
  // Strip accidental "bot" prefix before <digits>:<secret> (very common BotFather / URL copy-paste mistake)
  const botPrefixMatch = token.match(/^bot(\d+:[A-Za-z0-9_-]+)$/i);
  if (botPrefixMatch && botPrefixMatch[1]) {
    token = botPrefixMatch[1].trim();
  }
  return token;
}

export function normalizeTelegramChatId(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  // Convert private channel/supergroup message link: https://t.me/c/2345678901/12 -> -1002345678901
  const privateMsgMatch = trimmed.match(/(?:https?:\/\/)?(?:t\.me|telegram\.me)\/c\/(\d{5,})(?:\/\d+)?/i);
  if (privateMsgMatch && privateMsgMatch[1]) {
    return `-100${privateMsgMatch[1]}`;
  }
  // Convert public channel link: https://t.me/channelname -> @channelname (exclude invite links + / joinchat)
  const publicMatch = trimmed.match(/(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([A-Za-z][A-Za-z0-9_]{3,})(?:\/\d+)?(?:\?.*)?$/i);
  if (publicMatch && publicMatch[1] && publicMatch[1].toLowerCase() !== 'joinchat') {
    return `@${publicMatch[1]}`;
  }
  return trimmed;
}

export function validateTelegramCredentials(
  rawToken?: string | null,
  rawChatId?: string | null,
  language: 'en' | 'ta' | 'si' = 'en'
): { valid: boolean; token: string; chatId: string; error?: string } {
  const token = normalizeTelegramBotToken(rawToken);
  const chatId = normalizeTelegramChatId(rawChatId);
  const isTa = language === 'ta';

  if (!token) {
    return {
      valid: false,
      token,
      chatId,
      error: isTa
        ? 'Telegram Bot API Token காலியாக உள்ளது. @BotFather-ல் இருந்து Token-ஐ ஒட்டவும்.'
        : 'Telegram Bot API Token is required. Paste the token from @BotFather.',
    };
  }
  if (token.startsWith('@') || token.includes('t.me/') || !/^\d{5,}:[A-Za-z0-9_-]{15,}$/.test(token)) {
    return {
      valid: false,
      token,
      chatId,
      error: isTa
        ? 'தவறான Bot Token! (@username அல்லது link அல்ல — "123456789:AAH..." வடிவில் @BotFather தந்த API Token தேவை).'
        : 'Invalid Bot Token format (must look like 123456789:AAH... from @BotFather, not a @username or t.me link).',
    };
  }
  if (!chatId) {
    return {
      valid: false,
      token,
      chatId,
      error: isTa
        ? 'Telegram Chat ID காலியாக உள்ளது. "Auto-Detect Chat ID" அழுத்தவும் அல்லது @userinfobot ID-ஐ உள்ளிடவும்.'
        : 'Telegram Chat ID is required. Click "Auto-Detect Chat ID" or enter your numeric ID from @userinfobot.',
    };
  }
  if (chatId.startsWith('http://') || chatId.startsWith('https://')) {
    return {
      valid: false,
      token,
      chatId,
      error: isTa
        ? 'Chat ID இடத்தில் URL போடக் கூடாது. எண் வடிவ Chat ID (எ.கா. 987654321) அல்லது Channel @username போடவும்.'
        : 'Chat ID cannot be a URL. Use your numeric Chat ID (e.g. 987654321) or public channel @username.',
    };
  }
  return { valid: true, token, chatId };
}

export function isTelegramConfigured(
  notifications?: UserProfile['notifications'] | null
): boolean {
  if (!notifications) return false;
  if (notifications.telegramEnabled === false) return false;
  const token = normalizeTelegramBotToken(notifications.telegramBotToken);
  const chatId = normalizeTelegramChatId(notifications.telegramChatId);
  return token.length > 0 && chatId.length > 0;
}

export function shouldDispatchTelegramEvent(
  notifications: UserProfile['notifications'] | undefined | null,
  eventType: TelegramAlertEventType
): boolean {
  if (!isTelegramConfigured(notifications) || !notifications) return false;
  switch (eventType) {
    case 'TRADE':
      return notifications.tradeExecuted !== false;
    case 'STOP_LOSS':
      return notifications.stopLossTriggered !== false;
    case 'BOT_STOPPED':
      return notifications.botStoppedAlert !== false;
    case 'PRICE_MOVE':
      return notifications.priceMoveAlertEnabled !== false;
    case 'ERROR':
      return notifications.botErrorAlert !== false;
    case 'DAILY_SUMMARY':
      return notifications.dailyPnLSummary !== false;
    case 'MORNING_GREETING':
      return notifications.morningGreetingEnabled !== false;
    default:
      return false;
  }
}

const STRATEGY_DISPLAY_NAMES: Record<string, string> = {
  REAL_SMART_CONFLUENCE: 'Smart Confluence',
  GRID: 'Spot Grid',
  DCA: 'DCA Averaging',
  RSI_MOMENTUM: 'RSI Momentum',
  MACD_CROSS: 'MACD Cross',
  AI_ADAPTIVE: 'AI Adaptive',
  FUTURES_GRID: 'Futures Grid',
  SCALP: 'Scalp',
};

export function formatAlertPrice(price: number): string {
  if (!Number.isFinite(price)) return '$0.00';
  const abs = Math.abs(price);
  if (abs === 0) return '$0.00';
  if (abs >= 1000) {
    return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (abs >= 1) {
    return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  }
  return `$${price.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 })}`;
}

export function formatAlertQty(qty: number): string {
  if (!Number.isFinite(qty)) return '0';
  if (Math.abs(qty) >= 100) {
    return Number(qty.toFixed(2)).toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  if (Math.abs(qty) >= 1) {
    return Number(qty.toFixed(4)).toLocaleString('en-US', { maximumFractionDigits: 4 });
  }
  return Number(qty.toFixed(6)).toString();
}

function formatModeLabel(mode: Mode, isFutures: boolean): string {
  const modeWord = mode === 'PAPER' ? 'Paper' : mode === 'DEMO' ? 'Demo' : 'Live';
  return `${modeWord} ${isFutures ? 'Futures' : 'Spot'}`;
}

function parseOrderReasonDetails(rawReason?: string): {
  cleanReason: string;
  direction?: 'LONG' | 'SHORT';
  leverage?: string;
  marginText?: string;
  liqText?: string;
  roiText?: string;
} {
  let text = (rawReason || '').trim();
  if (!text) return { cleanReason: '' };

  let direction: 'LONG' | 'SHORT' | undefined;
  let leverage: string | undefined;
  let marginText: string | undefined;
  let liqText: string | undefined;
  let roiText: string | undefined;

  // Extract leading [PAPER FUTURES 5x ISOLATED LONG] or similar tag
  const prefixMatch = text.match(/^(?:[🔥⚡✅🛑💥⚪🧠]\s*)?\[([^\]]+)\]\s*/u);
  if (prefixMatch) {
    const tag = prefixMatch[1].toUpperCase();
    const levMatch = tag.match(/\b(\d+X)\b/i);
    if (levMatch) leverage = levMatch[1].toLowerCase();
    if (tag.includes('LONG')) direction = 'LONG';
    else if (tag.includes('SHORT')) direction = 'SHORT';
    if (tag.includes('FUTURES') || tag.includes('RISK PROTECTION') || tag.includes('PAPER') || tag.includes('DEMO') || tag.includes('LIVE')) {
      text = text.slice(prefixMatch[0].length).trim();
    }
  }

  // Extract inline "· Margin $300"
  const marginMatch = text.match(/\s*·\s*Margin\s+(\$[\d,.]+)/i);
  if (marginMatch) {
    marginText = marginMatch[1];
    text = text.replace(marginMatch[0], '');
  }

  // Extract inline "· Liq $58.78"
  const liqMatch = text.match(/\s*·\s*Liq\s+(\$[\d,.]+)/i);
  if (liqMatch) {
    liqText = liqMatch[1];
    text = text.replace(liqMatch[0], '');
  }

  // Extract trailing "· ROI +1.1% (+$3.26)"
  const roiMatch = text.match(/\s*·\s*ROI\s+([+-]?\d+(?:\.\d+)?%)\s*\([^)]*\)/i);
  if (roiMatch) {
    roiText = roiMatch[1];
    text = text.replace(roiMatch[0], '');
  }

  // Remove redundant "(+$3.26 USDT net of fees)" or "(Fee: $0.1234)" suffixes
  text = text.replace(/\s*\([+-]?\$[\d,.]+\s+USDT\s+net\s+of\s+fees\)/i, '').trim();

  return {
    cleanReason: text.replace(/\s{2,}/g, ' ').trim(),
    direction,
    leverage,
    marginText,
    liqText,
    roiText,
  };
}

export function formatTradeTelegramMessage(params: {
  order: Order;
  bot?: BotModel;
  mode: Mode;
  language?: 'en' | 'ta' | 'si';
}): string {
  const { order, bot, mode, language = 'en' } = params;
  const isTa = language === 'ta';
  const upperReason = (order.reason || '').toUpperCase();
  const isLiq = upperReason.includes('LIQUIDATION');
  const isProtectedBeSl = upperReason.includes('BREAKEVEN STOP-LOSS');
  const isProtectedTp1Sl = upperReason.includes('TP1-LOCKED STOP-LOSS');
  const isStopOrLiq =
    order.type === 'STOP_LOSS' ||
    isLiq ||
    upperReason.includes('RISK PROTECTION');
  const isFutures =
    bot?.strategy === 'FUTURES_GRID' || order.executionVenue === 'PAPER_FUTURES_ISOLATED';

  const tpStage: 'TP1' | 'TP2' | 'TP3' | null = /\bTP1 HIT\b|\bTP1\b/.test(upperReason) && order.outcome === 'WIN'
    ? 'TP1'
    : /\bTP2 HIT\b|\bTP2\b/.test(upperReason) && order.outcome === 'WIN'
    ? 'TP2'
    : /\bTP3 FINAL\b|\bTP3 HIT\b|\bTP3\b/.test(upperReason) && order.outcome === 'WIN'
    ? 'TP3'
    : null;

  const parsed = parseOrderReasonDetails(order.reason);
  const direction: 'LONG' | 'SHORT' =
    parsed.direction ||
    bot?.futuresPosition?.side ||
    (order.side === 'BUY' ? 'LONG' : 'SHORT');
  const leverageLabel =
    parsed.leverage ||
    (bot?.futuresPosition?.leverage
      ? `${bot.futuresPosition.leverage}x`
      : bot?.config?.leverage
      ? `${bot.config.leverage}x`
      : '');
  const isEntry =
    !isStopOrLiq &&
    (order.outcome === 'OPEN' ||
      order.outcome === 'ENTRY' ||
      (order.side === 'BUY' && !isFutures && typeof order.pnl !== 'number'));

  const pairSafe = escapeTelegramHtml(order.symbol);
  const baseAsset = escapeTelegramHtml(order.symbol.split('/')[0] || order.symbol);
  const modeLabel = formatModeLabel(mode, isFutures);

  let headerLine: string;
  if (isLiq) {
    headerLine = `💥 <b>${isTa ? 'LIQUIDATION எச்சரிக்கை (LIQUIDATED)' : 'LIQUIDATION TRIGGERED'} · ${pairSafe}</b>`;
  } else if (isProtectedTp1Sl) {
    headerLine = `🔒 <b>${isTa ? 'TP1 லாபப் பாதுகாப்பு (TP1-LOCKED SL HIT)' : 'TP1 PROFIT LOCKED EXIT'} · ${pairSafe}</b>`;
  } else if (isProtectedBeSl) {
    headerLine = `🛡️ <b>${isTa ? 'BREAKEVEN பாதுகாப்பு (BE SL HIT)' : 'BREAKEVEN SL PROTECTED EXIT'} · ${pairSafe}</b>`;
  } else if (isStopOrLiq) {
    headerLine = `🚨 <b>${isTa ? 'அவசர நஷ்டத் தடுப்பு (PRIORITY RISK EXIT)' : 'PRIORITY RISK EXIT'} · ${pairSafe}</b>`;
  } else if (isEntry) {
    if (isFutures) {
      headerLine = `🟢 <b>${isTa ? `புதிய ${direction} நிலை திறப்பு` : `${direction} POSITION OPENED`} · ${pairSafe}</b>`;
    } else {
      headerLine = `🔵 <b>${isTa ? 'SPOT BUY நிறைவேறியது' : 'SPOT BUY FILLED'} · ${pairSafe}</b>`;
    }
  } else if (tpStage === 'TP1') {
    headerLine = `✅ <b>${isTa ? 'TP1 இலக்கு எட்டப்பட்டது (TP1 HIT)' : 'TP1 TARGET HIT'} · ${pairSafe}</b>`;
  } else if (tpStage === 'TP2') {
    headerLine = `🎯 <b>${isTa ? 'TP2 இலக்கு எட்டப்பட்டது (TP2 HIT)' : 'TP2 TARGET HIT'} · ${pairSafe}</b>`;
  } else if (tpStage === 'TP3') {
    headerLine = `🏆 <b>${isTa ? 'TP3 இறுதி இலக்கு (TP3 FINAL HIT)' : 'TP3 FINAL TARGET HIT'} · ${pairSafe}</b>`;
  } else if (order.outcome === 'WIN') {
    headerLine = `✅ <b>${isTa ? 'லாபம் பதிவு (PROFIT LOCKED)' : 'PROFIT LOCKED'} · ${pairSafe}</b>`;
  } else if (order.outcome === 'LOSS') {
    headerLine = `⚠️ <b>${isTa ? 'நஷ்டத்தில் முடிவு (POSITION CLOSED)' : 'POSITION CLOSED'} · ${pairSafe}</b>`;
  } else {
    headerLine = `⚡ <b>${isTa ? 'வர்த்தகம் நிறைவேற்றம்' : 'TRADE EXECUTED'} · ${pairSafe}</b>`;
  }

  let subtitle: string;
  if (isFutures) {
    const sideSpec = `${leverageLabel ? `${leverageLabel} Isolated ` : ''}${direction}`.trim();
    if (isEntry) {
      subtitle = `${modeLabel} · ${sideSpec}`;
    } else {
      const exitType =
        order.type === 'TAKE_PROFIT'
          ? 'Take-Profit Exit'
          : isLiq
          ? 'Liquidation Exit'
          : order.type === 'STOP_LOSS'
          ? 'Stop-Loss Exit'
          : 'Position Closed';
      subtitle = `${modeLabel} · ${exitType} (${sideSpec})`;
    }
  } else {
    const actionWord =
      order.type === 'TAKE_PROFIT'
        ? 'Take-Profit Sell'
        : order.type === 'STOP_LOSS'
        ? 'Stop-Loss Exit'
        : order.side === 'BUY'
        ? `Buy ${order.type}`
        : `Sell ${order.type}`;
    subtitle = `${modeLabel} · ${actionWord}`;
  }

  const lines: string[] = [
    headerLine,
    `<i>${escapeTelegramHtml(subtitle)}</i>`,
    '──────────────────',
  ];

  // Highlight realized Net Profit/Loss first on exits (never show confusing +$0.00 OPEN on entry)
  if (!isEntry && typeof order.pnl === 'number') {
    const sign = order.pnl >= 0 ? '+' : '-';
    const pnlEmoji = order.pnl >= 0 ? '💰' : '📉';
    const pnlLabel = isTa
      ? order.pnl >= 0
        ? 'நிகர லாபம் (Net Profit)'
        : 'நிகர நஷ்டம் (Net Loss)'
      : order.pnl >= 0
      ? 'Net Profit'
      : 'Net Result';
    const roiSuffix = parsed.roiText ? ` (${escapeTelegramHtml(parsed.roiText)} ROI)` : '';
    lines.push(
      `${pnlEmoji} <b>${pnlLabel}:</b> <b>${sign}$${Math.abs(order.pnl).toFixed(2)} USDT</b>${roiSuffix}`
    );
  }

  if (bot) {
    const strategyName = STRATEGY_DISPLAY_NAMES[bot.strategy] || bot.strategy;
    lines.push(
      `🤖 <b>Bot:</b> ${escapeTelegramHtml(bot.name)} · <i>${escapeTelegramHtml(strategyName)}</i>`
    );
  }

  const priceLabel = isEntry
    ? isTa
      ? 'நுழைவு விலை (Entry)'
      : 'Entry Price'
    : isTa
    ? 'வெளியேற்ற விலை (Exit)'
    : 'Exit Price';
  lines.push(`💵 <b>${priceLabel}:</b> ${formatAlertPrice(order.price)}`);

  const totalFormatted = Number.isFinite(order.total)
    ? order.total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '0.00';
  lines.push(
    `📦 <b>${isTa ? 'அளவு (Size)' : 'Size'}:</b> ${formatAlertQty(order.amount)} ${baseAsset} ($${totalFormatted})`
  );

  // Show Margin, TP/SL, and Liquidation cleanly on Futures entries
  if (isFutures && isEntry) {
    const marginVal =
      parsed.marginText ||
      (bot?.futuresPosition?.marginUsed ? `$${bot.futuresPosition.marginUsed.toFixed(2)}` : undefined);
    if (marginVal) {
      lines.push(
        `💼 <b>${isTa ? 'பயன்படுத்திய Margin' : 'Margin Used'}:</b> ${escapeTelegramHtml(marginVal)}`
      );
    }
    const fPos = bot?.futuresPosition;
    const tp1Px = fPos?.tp1Price;
    const tp2Px = fPos?.tp2Price;
    const tp3Px = fPos?.tp3Price;
    const tpPx = fPos?.takeProfitPrice;
    const slPx = fPos?.stopLossPrice;
    if (tp1Px && tp2Px && tp3Px) {
      lines.push(
        `🎯 <b>TP1:</b> ${formatAlertPrice(tp1Px)} · <b>TP2:</b> ${formatAlertPrice(tp2Px)} · <b>TP3:</b> ${formatAlertPrice(tp3Px)}`
      );
      if (slPx) {
        lines.push(`🛑 <b>SL:</b> ${formatAlertPrice(slPx)}`);
      }
    } else if (tpPx || slPx) {
      const targetParts: string[] = [];
      if (tpPx) targetParts.push(`<b>TP:</b> ${formatAlertPrice(tpPx)}`);
      if (slPx) targetParts.push(`<b>SL:</b> ${formatAlertPrice(slPx)}`);
      lines.push(`🎯 ${targetParts.join(' · ')}`);
    }
    const liqVal =
      parsed.liqText ||
      (bot?.futuresPosition?.liquidationPrice
        ? formatAlertPrice(bot.futuresPosition.liquidationPrice)
        : undefined);
    if (liqVal) {
      lines.push(
        `🛑 <b>${isTa ? 'Liquidation விலை' : 'Liquidation'}:</b> ${escapeTelegramHtml(liqVal)}`
      );
    }
  } else if (isFutures && !isEntry && bot?.futuresPosition && bot.futuresPosition.quantity > 0) {
    const fPos = bot.futuresPosition;
    const nextTargets: string[] = [];
    if (tpStage === 'TP1') {
      if (fPos.tp2Price) {
        nextTargets.push(`<b>${isTa ? 'அடுத்த இலக்கு TP2' : 'Next TP2'}:</b> ${formatAlertPrice(fPos.tp2Price)}`);
      }
      if (fPos.tp3Price || fPos.takeProfitPrice) {
        nextTargets.push(`<b>TP3:</b> ${formatAlertPrice(fPos.tp3Price || fPos.takeProfitPrice)}`);
      }
      const bePx = fPos.tp2Hit ? fPos.entryPrice : fPos.stopLossPrice;
      nextTargets.push(`<b>${isTa ? 'SL → Breakeven' : 'SL Moved to BE'}:</b> ${formatAlertPrice(bePx)}`);
    } else if (tpStage === 'TP2') {
      if (fPos.tp3Price || fPos.takeProfitPrice) {
        nextTargets.push(`<b>${isTa ? 'அடுத்த இலக்கு TP3' : 'Next TP3'}:</b> ${formatAlertPrice(fPos.tp3Price || fPos.takeProfitPrice)}`);
      }
      nextTargets.push(`<b>${isTa ? 'SL → TP1 பாதுகாப்பு' : 'SL Locked @ TP1'}:</b> ${formatAlertPrice(fPos.stopLossPrice)}`);
    } else if (tpStage !== 'TP3') {
      const slTag = fPos.tp2Hit
        ? isTa
          ? 'SL → TP1 பாதுகாப்பு'
          : 'SL Locked @ TP1'
        : fPos.tp1Hit
        ? isTa
          ? 'SL → Breakeven'
          : 'SL Moved to BE'
        : 'SL';
      if (!fPos.tp2Hit && fPos.tp2Price) {
        nextTargets.push(`<b>${isTa ? 'அடுத்த இலக்கு TP2' : 'Next TP2'}:</b> ${formatAlertPrice(fPos.tp2Price)}`);
      }
      if (fPos.tp3Price || fPos.takeProfitPrice) {
        nextTargets.push(`<b>TP3:</b> ${formatAlertPrice(fPos.tp3Price || fPos.takeProfitPrice)}`);
      }
      nextTargets.push(`<b>${slTag}:</b> ${formatAlertPrice(fPos.stopLossPrice)}`);
    }
    if (nextTargets.length > 0) {
      lines.push(`🛡️ ${nextTargets.join(' · ')}`);
    }
  }

  if (parsed.cleanReason) {
    const reasonLabel = isEntry
      ? isTa
        ? 'சிக்னல் (Signal)'
        : 'Signal'
      : isTa
      ? 'காரணம் (Trigger)'
      : 'Trigger';
    const reasonEmoji = isStopOrLiq ? '⚠️' : '📊';
    lines.push(`${reasonEmoji} <b>${reasonLabel}:</b> ${escapeTelegramHtml(parsed.cleanReason.slice(0, 180))}`);
  }

  return lines.join('\n');
}

export function formatBotStoppedTelegramMessage(params: {
  trigger: 'CIRCUIT_BREAKER' | 'PANIC_SWITCH' | 'BOT_LOSS_LIMIT' | 'MANUAL_PAUSE' | 'LIQUIDATION' | 'PANIC_GUARD' | 'TRADE_COMPLETE';
  mode: Mode;
  reason: string;
  botName?: string;
  pair?: string;
  pausedCount?: number;
  language?: 'en' | 'ta' | 'si';
}): string {
  const { trigger, mode, reason, botName, pair, pausedCount, language = 'en' } = params;
  const isTa = language === 'ta';
  const headerMap: Record<typeof trigger, string> = {
    CIRCUIT_BREAKER: isTa
      ? '🛑 CIRCUIT BREAKER TRIPPED — போட்கள் நிறுத்தப்பட்டன'
      : '🛑 CIRCUIT BREAKER TRIPPED — BOTS PAUSED',
    PANIC_SWITCH: isTa
      ? '🚨 அவசர PANIC SWITCH இயக்கப்பட்டது'
      : '🚨 EMERGENCY PANIC SWITCH ACTIVATED',
    BOT_LOSS_LIMIT: isTa
      ? '⚠️ தினசரி நஷ்ட வரம்பு — போட் நிறுத்தம் (DAILY LOSS CAP)'
      : '⚠️ BOT AUTO-PAUSED (DAILY LOSS CAP)',
    LIQUIDATION: isTa
      ? '💥 FUTURES LIQUIDATION எச்சரிக்கை'
      : '💥 FUTURES POSITION LIQUIDATED',
    PANIC_GUARD: isTa
      ? '🧠 AI சந்தை பீதிப் பாதுகாப்பு (PANIC FILTER)'
      : '🧠 AI EMOTIONAL PANIC FILTER ACTIVATED',
    TRADE_COMPLETE: isTa
      ? '⏸️ வர்த்தகம் முடிந்தது — போட் தானாக Pause ஆனது'
      : '⏸️ TRADE CLOSED — BOT AUTO-PAUSED',
    MANUAL_PAUSE: isTa ? '⏸️ போட் இடைநிறுத்தப்பட்டது' : '⏸️ BOT PAUSED',
  };

  const lines: string[] = [
    `<b>AUVYQ · ${escapeTelegramHtml(headerMap[trigger])}</b>`,
    `<i>${escapeTelegramHtml(mode)} ${isTa ? 'சூழல்' : 'Environment'}</i>`,
    '──────────────────',
  ];
  if (botName) {
    lines.push(
      `🤖 <b>Bot:</b> ${escapeTelegramHtml(botName)}${pair ? ` (${escapeTelegramHtml(pair)})` : ''}`
    );
  }
  if (typeof pausedCount === 'number' && pausedCount > 0) {
    lines.push(`⏸️ <b>Bots Paused:</b> ${pausedCount}`);
  }
  lines.push(`⚠️ <b>${isTa ? 'காரணம்' : 'Reason'}:</b> ${escapeTelegramHtml(reason)}`);
  return lines.join('\n');
}

export function formatPriceMoveTelegramMessage(
  move: PriceMoveAlertCandidate,
  language: 'en' | 'ta' | 'si' = 'en'
): string {
  const isTa = language === 'ta';
  const icon = move.direction === 'SURGE' ? '📈' : '📉';
  const sign = move.movePct >= 0 ? '+' : '';
  const ch24Sign = move.change24h >= 0 ? '+' : '';
  const titleText =
    move.direction === 'SURGE'
      ? isTa
        ? 'BIG PRICE SURGE ALERT (விலை உயர்வு)'
        : 'BIG PRICE SURGE ALERT'
      : isTa
      ? 'BIG PRICE DROP ALERT (விலை சரிவு)'
      : 'BIG PRICE DROP ALERT';

  return [
    `${icon} <b>AUVYQ · ${titleText}</b>`,
    '──────────────────',
    `🪙 <b>${isTa ? 'ஜோடி (Pair)' : 'Pair'}:</b> ${escapeTelegramHtml(move.symbol)}`,
    `⚡ <b>${isTa ? 'நகர்வு (Move)' : 'Move'}:</b> <b>${sign}${move.movePct.toFixed(2)}%</b> (${formatAlertPrice(move.baselinePrice)} → ${formatAlertPrice(move.currentPrice)})`,
    `📊 <b>24h ${isTa ? 'மாற்றம்' : 'Change'}:</b> ${ch24Sign}${move.change24h.toFixed(2)}%`,
  ].join('\n');
}

export function formatTestTelegramMessage(language: 'en' | 'ta' | 'si' = 'en'): string {
  if (language === 'ta') {
    return [
      '✅ <b>AUVYQ BOT · TELEGRAM ALERTS CONNECTED</b>',
      '<i>சோதனை அலர்ட் வெற்றிகரமாக இணைக்கப்பட்டது!</i>',
      '──────────────────',
      '🟢 புதிய வர்த்தக திறப்புகள் (Entry)',
      '💰 லாப / நஷ்ட முடிவுகள் (TP / SL)',
      '🚨 அவசர Risk & Circuit Breaker எச்சரிக்கைகள்',
    ].join('\n');
  }
  return [
    '✅ <b>AUVYQ BOT · TELEGRAM ALERTS CONNECTED</b>',
    '<i>Instant Trade & Risk Notifications Active</i>',
    '──────────────────',
    '🟢 Clear Entry alerts (Price, Size, Margin, TP/SL, Liq)',
    '💰 Clean Exit alerts (Net Profit/Loss & ROI first)',
    '🚨 Priority Risk, Stop-Loss & Circuit Breaker alerts',
  ].join('\n');
}

export function getMorningScheduleState(
  nowMs: number = Date.now(),
  utcOffsetMinutes?: number
): { dateKey: string; hour: number; isMorningWindow: boolean; isPreNoon: boolean } {
  if (typeof utcOffsetMinutes === 'number' && Number.isFinite(utcOffsetMinutes)) {
    const shifted = new Date(nowMs + utcOffsetMinutes * 60_000);
    const yyyy = shifted.getUTCFullYear();
    const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(shifted.getUTCDate()).padStart(2, '0');
    const hour = shifted.getUTCHours();
    return {
      dateKey: `${yyyy}-${mm}-${dd}`,
      hour,
      isMorningWindow: hour >= 5 && hour < 12,
      isPreNoon: hour >= 0 && hour < 12,
    };
  }
  const local = new Date(nowMs);
  const yyyy = local.getFullYear();
  const mm = String(local.getMonth() + 1).padStart(2, '0');
  const dd = String(local.getDate()).padStart(2, '0');
  const hour = local.getHours();
  return {
    dateKey: `${yyyy}-${mm}-${dd}`,
    hour,
    isMorningWindow: hour >= 5 && hour < 12,
    isPreNoon: hour >= 0 && hour < 12,
  };
}

export function shouldSendMorningGreetingNow(
  notifications: UserProfile['notifications'] | undefined | null,
  dateKey: string,
  isMorningWindow: boolean
): boolean {
  if (!isMorningWindow || !dateKey) return false;
  if (!shouldDispatchTelegramEvent(notifications, 'MORNING_GREETING')) return false;
  return String(notifications?.lastMorningGreetingDate || '').trim() !== dateKey;
}

export function shouldSendPreSignalMorningGreeting(
  enabled: boolean | undefined,
  lastSentDate: string | undefined,
  dateKey: string,
  isPreNoon: boolean
): boolean {
  if (enabled === false || !isPreNoon || !dateKey) return false;
  return String(lastSentDate || '').trim() !== dateKey;
}

export function formatMorningGreetingTelegramMessage(language: 'en' | 'ta' | 'si' = 'en'): string {
  if (language === 'ta') {
    return [
      '☀️ <b>Good morning AUVYQ trader!</b>',
      '<i>இனிய காலை வணக்கம் AUVYQ வர்த்தகரே! உங்களது புதிய வர்த்தக நாள் சிறப்பான லாபத்துடன் மலர வாழ்த்துகிறேன்.</i>',
      '──────────────────',
      '🎯 <b>இன்றைய வர்த்தக மந்திரம்:</b>',
      '• <b>Consistency over intensity:</b> அவசரம் வேண்டாம்; விதிகளுக்குட்பட்டு பொறுமையாக வர்த்தகம் செய்யுங்கள்.',
      '• <b>Stop-Loss முதல் விதி:</b> ஒவ்வொரு ஆர்டரிலும் Stop-Loss கட்டாயம் இருக்கட்டும்.',
      '• <b>Discipline:</b> இலக்கு அடைந்ததும் லேப்டாப்பை மூடிவிட்டு ஓய்வெடுங்கள்!',
      '──────────────────',
      '🚀 <i>AUVYQ AI பாட் &amp; 100 Futures Profit Algorithms உங்களை வழிநடத்த தயாராக உள்ளன!</i>'
    ].join('\n');
  }
  if (language === 'si') {
    return [
      '☀️ <b>Good morning AUVYQ trader!</b>',
      '<i>සුභ උදෑසනක්! අද දවස සාර්ථක, විනයගරුක සහ ලාභදායී වෙළඳ දිනයක් වේවා!</i>',
      '──────────────────',
      '🎯 <b>අද දින වෙළඳ මන්ත්‍රය:</b>',
      '• නීති රීතිවලට පමණක් අනුගත වන්න.',
      '• Stop-Loss නොවරදවාම සකසන්න.',
      '──────────────────',
      '🚀 <i>AUVYQ AI Bot සමූහය ඔබ වෙනුවෙන් සූදානම්!</i>'
    ].join('\n');
  }
  return [
    '☀️ <b>Good morning AUVYQ trader!</b>',
    '<i>Rise and grind! Wishing you a disciplined, profitable, and stress-free trading day ahead.</i>',
    '──────────────────',
    '🎯 <b>Today\'s Trading Mantra:</b>',
    '• <b>Consistency over intensity:</b> Stick strictly to your rules, execute with calm, and protect your capital.',
    '• <b>Protect downside:</b> Set your Stop-Loss before every click and never move it.',
    '• <b>Know when to stop:</b> Close the laptop once your target or session limit is reached.',
    '──────────────────',
    '🚀 <i>Your AUVYQ AI bot fleet &amp; 100 Futures Profit Algorithms are primed and ready!</i>'
  ].join('\n');
}

export interface QuotexBinarySignalParams {
  pair: string;
  direction: 'CALL' | 'PUT';
  expiryTime: string;
  entryPrice: number;
  confidenceScore?: number;
  source?: string;
  language?: 'en' | 'ta' | 'si';
}

export function formatQuotexBinaryTelegramMessage(params: QuotexBinarySignalParams): string {
  const isCall = params.direction === 'CALL';
  const emoji = isCall ? '📈 🟢' : '📉 🔴';
  const lang = params.language || 'en';
  const actionText = isCall
    ? lang === 'ta' ? 'CALL (உயர்வு ⬆️)' : 'CALL (HIGHER ⬆️)'
    : lang === 'ta' ? 'PUT (சரிவு ⬇️)' : 'PUT (LOWER ⬇️)';

  return [
    `⚡ <b>QUOTEX BINARY SIGNAL</b> ${emoji}`,
    `• <b>Asset / Pair:</b> ${escapeTelegramHtml(params.pair || 'EUR/USD (OTC)')}`,
    `• <b>Direction:</b> <b>${actionText}</b>`,
    `• <b>Expiry / Timeframe:</b> ${escapeTelegramHtml(params.expiryTime || '1 Minute')}`,
    `• <b>Strike Entry:</b> ${formatAlertPrice(params.entryPrice)}`,
    `• <b>AI Confidence:</b> ${params.confidenceScore ?? 94}%`,
    `• <b>Source:</b> ${escapeTelegramHtml(params.source || 'AUVYQ Binary Signal Bot')}`,
    `⏰ <i>Execute immediately on Quotex platform!</i>`,
  ].join('\n');
}

export function formatBinarySettlementTelegramMessage(params: {
  platform: 'QUOTEX' | 'POCKET_OPTION';
  mode: Mode;
  pair: string;
  direction: 'CALL' | 'PUT';
  stake: number;
  entryPrice: number;
  exitPrice: number;
  outcome: 'WIN' | 'LOSS' | 'DRAW';
  pnl: number;
  payoutPercent: number;
  language?: 'en' | 'ta' | 'si';
}): string {
  const { platform, mode, pair, direction, stake, entryPrice, exitPrice, outcome, pnl, payoutPercent, language = 'en' } = params;
  const isTa = language === 'ta';
  const isWin = outcome === 'WIN';
  const emoji = isWin ? '✅ 💰' : outcome === 'LOSS' ? '❌ 📉' : '⚪';
  const platformName = platform === 'QUOTEX' ? 'Quotex' : 'Pocket Option';
  const title = isWin
    ? isTa ? `விஜயம் (WIN) · ${pair}` : `BINARY WIN · ${pair}`
    : isTa ? `நஷ்டம் (LOSS) · ${pair}` : `BINARY LOSS · ${pair}`;

  const modeWord = mode === 'PAPER' ? 'Paper' : mode === 'DEMO' ? 'Demo' : 'Live';

  return [
    `${emoji} <b>${escapeTelegramHtml(title)}</b>`,
    `<i>${platformName} ${modeWord} · ${direction} (${payoutPercent}% payout)</i>`,
    '──────────────────',
    `💵 <b>Result PnL:</b> <b>${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)} USDT</b> (${outcome})`,
    `📊 <b>Entry → Exit:</b> ${formatAlertPrice(entryPrice)} → ${formatAlertPrice(exitPrice)}`,
    `📦 <b>Stake:</b> $${stake.toFixed(2)}`,
  ].join('\n');
}

/**
 * Tracks rolling symbol price baselines and detects swings >= thresholdPct
 * while enforcing a per-symbol cooldown so high-frequency polling never spams Telegram.
 * Mutates baselines and lastAlertedAt maps cleanly for deterministic reuse in polling loops.
 */
export function detectSignificantPriceMoves(params: {
  tickers: CryptoTicker[];
  watchedSymbols: Set<string>;
  baselines: Map<string, number>;
  lastAlertedAt: Map<string, number>;
  thresholdPct?: number;
  cooldownMs?: number;
  nowMs?: number;
}): PriceMoveAlertCandidate[] {
  const {
    tickers,
    watchedSymbols,
    baselines,
    lastAlertedAt,
    thresholdPct = DEFAULT_PRICE_MOVE_THRESHOLD_PCT,
    cooldownMs = DEFAULT_PRICE_MOVE_COOLDOWN_MS,
    nowMs = Date.now(),
  } = params;

  const safeThreshold = Math.max(0.5, Math.min(50, Number(thresholdPct) || DEFAULT_PRICE_MOVE_THRESHOLD_PCT));
  const alerts: PriceMoveAlertCandidate[] = [];

  for (const ticker of tickers) {
    if (!watchedSymbols.has(ticker.symbol)) continue;
    const currentPrice = ticker.price;
    if (!Number.isFinite(currentPrice) || currentPrice <= 0) continue;

    const baseline = baselines.get(ticker.symbol);
    if (!baseline || baseline <= 0) {
      baselines.set(ticker.symbol, currentPrice);
      continue;
    }

    const movePct = ((currentPrice - baseline) / baseline) * 100;
    if (Math.abs(movePct) >= safeThreshold) {
      const lastSent = lastAlertedAt.get(ticker.symbol) || 0;
      if (nowMs - lastSent >= cooldownMs) {
        alerts.push({
          symbol: ticker.symbol,
          currentPrice,
          baselinePrice: baseline,
          movePct: Number(movePct.toFixed(2)),
          direction: movePct >= 0 ? 'SURGE' : 'DROP',
          change24h: ticker.change24h || 0,
        });
        lastAlertedAt.set(ticker.symbol, nowMs);
        baselines.set(ticker.symbol, currentPrice);
      }
    }
  }

  return alerts;
}

async function getOptionalAuthHeaders(): Promise<Record<string, string>> {
  try {
    const mod = await import('./firebase');
    return await mod.getOptionalFirebaseAuthHeaders();
  } catch {
    return {};
  }
}

export async function sendTelegramAlert(
  payload: TelegramAlertPayload
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanToken = normalizeTelegramBotToken(payload.botToken);
    const cleanChatId = normalizeTelegramChatId(payload.chatId);
    const useServerToken = Boolean(payload.useServerScannerToken) && !cleanToken;
    if ((!cleanToken && !useServerToken) || !cleanChatId) {
      return { success: false, error: 'Telegram Bot Token and Chat ID are required.' };
    }

    const authHeaders = await getOptionalAuthHeaders();
    const res = await fetch('/api/telegram/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        botToken: cleanToken,
        useServerScannerToken: useServerToken,
        chatId: cleanChatId,
        message: payload.message,
      }),
      signal: AbortSignal.timeout(9000),
    });

    const data = await res.json();
    if (res.ok && data.success) {
      return { success: true };
    }
    return { success: false, error: data.error || 'Failed to send Telegram message.' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error sending Telegram alert.' };
  }
}

export async function detectTelegramChatIds(
  botToken?: string,
  options?: { useServerScannerToken?: boolean; candidateChatId?: string }
): Promise<{
  success: boolean;
  chats?: Array<{ chatId: string; label: string; type: string }>;
  botUsername?: string;
  botName?: string;
  candidateChatError?: string;
  error?: string;
}> {
  try {
    const cleaned = normalizeTelegramBotToken(botToken);
    const useServerToken = Boolean(options?.useServerScannerToken) && !cleaned;
    if (!useServerToken && (!cleaned || !cleaned.includes(':'))) {
      return { success: false, error: 'Please paste your valid @BotFather Bot Token first.' };
    }
    const authHeaders = await getOptionalAuthHeaders();
    const res = await fetch('/api/telegram/detect-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        botToken: cleaned,
        useServerScannerToken: useServerToken,
        candidateChatId: options?.candidateChatId || '',
      }),
      signal: AbortSignal.timeout(9000),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      return {
        success: true,
        chats: Array.isArray(data.chats) ? data.chats : [],
        botUsername: typeof data.botUsername === 'string' ? data.botUsername : undefined,
        botName: typeof data.botName === 'string' ? data.botName : undefined,
        candidateChatError:
          typeof data.candidateChatError === 'string' ? data.candidateChatError : undefined,
      };
    }
    return {
      success: false,
      botUsername: typeof data?.botUsername === 'string' ? data.botUsername : undefined,
      botName: typeof data?.botName === 'string' ? data.botName : undefined,
      error: data.error || 'Could not detect Chat ID.',
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error detecting Chat ID.' };
  }
}

export async function fetchScannerChannelServerStatus(): Promise<{
  success: boolean;
  serverTokenConfigured: boolean;
  botUsername?: string;
  botName?: string;
  detectedChannelId?: string;
  detectedChannelLabel?: string;
  chats?: Array<{ chatId: string; label: string; type: string }>;
  error?: string;
}> {
  try {
    const authHeaders = await getOptionalAuthHeaders();
    const res = await fetch('/api/scanner-bot/channel-status', {
      method: 'GET',
      headers: { ...authHeaders },
      signal: AbortSignal.timeout(7000),
    });
    const data = await res.json();
    return {
      success: Boolean(data?.success),
      serverTokenConfigured: Boolean(data?.serverTokenConfigured),
      botUsername: typeof data?.botUsername === 'string' ? data.botUsername : undefined,
      botName: typeof data?.botName === 'string' ? data.botName : undefined,
      detectedChannelId: typeof data?.detectedChannelId === 'string' ? data.detectedChannelId : undefined,
      detectedChannelLabel: typeof data?.detectedChannelLabel === 'string' ? data.detectedChannelLabel : undefined,
      chats: Array.isArray(data?.chats) ? data.chats : [],
      error: typeof data?.error === 'string' ? data.error : undefined,
    };
  } catch {
    return { success: false, serverTokenConfigured: false, chats: [] };
  }
}

