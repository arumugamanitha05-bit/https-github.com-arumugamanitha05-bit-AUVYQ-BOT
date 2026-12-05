import { Order, BotModel } from '../types/trading';
import { formatColomboDateTime, toUtcIso } from './dateTimeService';

/**
 * Formats a single value for CSV safe escaping
 */
export function escapeCSVValue(val: string | number | undefined): string {
  if (val === undefined || val === null) return '""';
  const str = String(val).replace(/"/g, '""');
  return `"${str}"`;
}

/**
 * Generates formatted CSV string content with headers and UTF-8 BOM
 */
export function generateOrdersCSVContent(orders: Order[], bots: BotModel[] = []): string {
  const headers = [
    'Order ID',
    'Origin / Strategy Bot',
    'Crypto Pair',
    'Side (BUY/SELL)',
    'Order Type',
    'Price (USDT)',
    'Crypto Amount',
    'Total Value (USDT)',
    'Fee ($)',
    'Status',
    'Reason / Execution Trigger',
    'Date & Time (SL UTC+5:30)',
    'Requested Qty',
    'Filled Qty',
    'Remaining Qty',
    'Requested Price (USDT)',
    'Avg Fill Price (USDT)',
    'Slippage ($/unit)',
    'Entry Date & Time (SL UTC+5:30)',
    'Exit Date & Time (SL UTC+5:30)',
    'Timestamp (UTC)'
  ];

  const rows = orders.map((o) => {
    const associatedBot = bots.find((b) => b.id === o.botId);
    const botName = associatedBot ? associatedBot.name : 'Manual Spot Trade';
    const formattedDate = formatColomboDateTime(o.timestamp, { includeOffset: true });
    const entryFormatted = o.entryTimestamp
      ? formatColomboDateTime(o.entryTimestamp, { includeOffset: true })
      : o.side === 'BUY'
      ? formattedDate
      : '';
    const exitFormatted = o.exitTimestamp
      ? formatColomboDateTime(o.exitTimestamp, { includeOffset: true })
      : o.side === 'SELL' && o.status === 'FILLED'
      ? formattedDate
      : '';
    const utcIso = toUtcIso(o.timestamp) || o.timestamp;
    const reasonText = o.reason || 'Normal trade execution';
    const reqQty = o.requestedQuantity ?? o.amount;
    const filledQty = o.filledQuantity ?? (o.status === 'FILLED' ? o.amount : 0);
    const remQty = o.remainingQuantity ?? Math.max(0, reqQty - filledQty);
    const reqPrice = o.requestedPrice ?? o.price;
    const avgFill = o.averageFillPrice ?? o.price;
    const slip = o.slippage ?? 0;

    return [
      escapeCSVValue(o.id),
      escapeCSVValue(botName),
      escapeCSVValue(o.symbol),
      escapeCSVValue(o.side),
      escapeCSVValue(o.type),
      escapeCSVValue(o.price),
      escapeCSVValue(o.amount),
      escapeCSVValue(o.total),
      escapeCSVValue(o.fee !== undefined ? o.fee : (o.total * 0.001).toFixed(4)),
      escapeCSVValue(o.status),
      escapeCSVValue(reasonText),
      escapeCSVValue(formattedDate),
      escapeCSVValue(reqQty),
      escapeCSVValue(filledQty),
      escapeCSVValue(remQty),
      escapeCSVValue(reqPrice),
      escapeCSVValue(avgFill),
      escapeCSVValue(slip),
      escapeCSVValue(entryFormatted),
      escapeCSVValue(exitFormatted),
      escapeCSVValue(utcIso)
    ].join(',');
  });

  const bom = '\uFEFF';
  return bom + [headers.map((h) => escapeCSVValue(h)).join(','), ...rows].join('\n');
}

/**
 * Takes the current orders list and triggers a browser download as a CSV file.
 */
export function downloadOrdersAsCSV(
  orders: Order[],
  bots: BotModel[] = [],
  filename: string = `AUVYQ_Trading_History_${Date.now()}.csv`
): void {
  const csvContent = generateOrdersCSVContent(orders, bots);

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}
