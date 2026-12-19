import React, { useState, useEffect, useMemo } from 'react';
import { X, ArrowUpRight, ArrowDownRight, ShieldAlert, Key } from 'lucide-react';
import { CryptoTicker, OrderSide, OrderType, Mode, SpotAssetBalance } from '../../types/trading';
import { fetchAllBinancePairs, validateAndFetchBinancePair } from '../../services/marketData';
import { getAvailableAssetQty } from '../../services/botExecutionEngine';
import { CoinSearchSelect } from '../Common/CoinSearchSelect';

interface QuickTradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  tickers: CryptoTicker[];
  selectedSymbol?: string;
  initialSide?: OrderSide;
  mode: Mode;
  paperBalance: number;
  availableAssetBalance?: number;
  spotHoldings?: Record<string, SpotAssetBalance>;
  connectedExchangeName?: string | null;
  onOpenExchangeSettings?: () => void;
  onEnsureTicker?: (ticker: CryptoTicker) => void;
  onExecuteTrade: (trade: {
    symbol: string;
    side: OrderSide;
    type: OrderType;
    price: number;
    amount: number;
    total: number;
  }) => void;
}

export const QuickTradeModal: React.FC<QuickTradeModalProps> = ({
  isOpen,
  onClose,
  tickers,
  selectedSymbol = 'BTC/USDT',
  initialSide,
  mode,
  paperBalance,
  availableAssetBalance,
  spotHoldings,
  connectedExchangeName = null,
  onOpenExchangeSettings,
  onEnsureTicker,
  onExecuteTrade,
}) => {
  const [symbol, setSymbol] = useState(selectedSymbol);
  const [side, setSide] = useState<OrderSide>(initialSide || 'BUY');
  const [orderType, setOrderType] = useState<OrderType>('MARKET');
  const [amount, setAmount] = useState<string>(mode === 'PAPER' ? '0.05' : '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [catalogPairs, setCatalogPairs] = useState<CryptoTicker[]>([]);

  useEffect(() => {
    if (isOpen) {
      setSymbol(selectedSymbol);
      if (initialSide) {
        setSide(initialSide);
      }
      setAmount(mode === 'PAPER' ? '0.05' : '');
      setErrorMsg(null);
    }
  }, [selectedSymbol, initialSide, isOpen, mode]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    fetchAllBinancePairs('SPOT', '', 500)
      .then((res) => {
        if (!cancelled && res.tickers.length > 0) {
          setCatalogPairs(res.tickers);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const allAvailableTickers = useMemo(() => {
    const map = new Map<string, CryptoTicker>();
    for (const t of tickers) map.set(t.symbol, t);
    for (const c of catalogPairs) {
      if (!map.has(c.symbol)) {
        map.set(c.symbol, c);
      } else if (c.price > 0) {
        map.set(c.symbol, { ...map.get(c.symbol)!, ...c });
      }
    }
    return Array.from(map.values());
  }, [tickers, catalogPairs]);

  if (!isOpen) return null;

  const ticker = allAvailableTickers.find((t) => t.symbol === symbol) || allAvailableTickers[0] || tickers[0];
  const currentPrice = ticker && Number.isFinite(ticker.price) && ticker.price > 0 ? ticker.price : 0;
  const activeBaseAsset = (ticker?.baseAsset || symbol.split('/')[0] || 'ASSET').toUpperCase();
  const resolvedAssetBalance =
    spotHoldings !== undefined
      ? getAvailableAssetQty(spotHoldings, activeBaseAsset)
      : availableAssetBalance;

  const numericAmount = parseFloat(amount) || 0;
  const calculatedTotal = numericAmount * currentPrice;

  const requiresExchangeKey = mode === 'LIVE' || mode === 'DEMO';
  const missingExchangeKey = requiresExchangeKey && !connectedExchangeName;

  const handleLookupCoin = async (query: string): Promise<CryptoTicker | null> => {
    const found = await validateAndFetchBinancePair(query);
    setCatalogPairs((prev) => (prev.some((p) => p.symbol === found.symbol) ? prev : [found, ...prev]));
    if (onEnsureTicker) onEnsureTicker(found);
    return found;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (currentPrice <= 0) {
      setErrorMsg('Live market price unavailable. Wait for real feed before placing an order.');
      return;
    }
    if (numericAmount <= 0 || calculatedTotal <= 0) {
      setErrorMsg('Enter a valid order quantity.');
      return;
    }
    if (mode === 'LIVE' && !connectedExchangeName) {
      setErrorMsg('No Live Exchange API Key & Secret connected. Add one in Settings → Exchange API Keys.');
      return;
    }
    if (mode === 'DEMO' && !connectedExchangeName) {
      setErrorMsg('Demo Trade requires a connected Demo/Testnet API Key & Secret Key. Add one in Settings → Exchange API Keys.');
      return;
    }
    if (side === 'BUY' && calculatedTotal * 1.001 > paperBalance + 0.01) {
      setErrorMsg(`Insufficient ${mode === 'LIVE' ? 'Live' : mode === 'DEMO' ? 'Demo' : 'Paper'} USDT balance (incl. 0.1% fee)!`);
      return;
    }
    if (side === 'SELL' && resolvedAssetBalance !== undefined && numericAmount > resolvedAssetBalance + 1e-9) {
      setErrorMsg(
        `Insufficient ${activeBaseAsset} Spot balance (Available: ${resolvedAssetBalance} ${activeBaseAsset}). Short selling is disabled.`
      );
      return;
    }

    onExecuteTrade({
      symbol,
      side,
      type: orderType,
      price: currentPrice,
      amount: numericAmount,
      total: calculatedTotal,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-900/60">
          <div className="flex items-center gap-2">
            <span className="text-base font-semibold text-white">Instant Trade</span>
            <span
              className={`px-2 py-0.5 text-xs font-mono rounded font-bold ${
                mode === 'LIVE'
                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                  : mode === 'DEMO'
                  ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                  : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
              }`}
            >
              {mode === 'LIVE' ? 'REAL LIVE TRADE' : mode === 'DEMO' ? 'DEMO API TRADE' : 'PAPER TRADE'}
            </span>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Pair Search & Selector */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-medium text-slate-400">
                Trading Asset Pair ({allAvailableTickers.length} Coins)
              </label>
              {ticker && (
                <span className="text-xs font-mono text-emerald-400 tabular-nums">
                  ${ticker.price.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              )}
            </div>
            <CoinSearchSelect
              tickers={allAvailableTickers}
              value={symbol}
              onChange={(nextSym, pickedTicker) => {
                setSymbol(nextSym);
                if (pickedTicker && onEnsureTicker && !tickers.some((t) => t.symbol === nextSym)) {
                  onEnsureTicker(pickedTicker);
                }
              }}
              onLookupPair={handleLookupCoin}
              placeholder="Search coin (BTC, SOL, PEPE, DOGE...)"
              ariaLabel="Search trading asset pair"
            />
          </div>

          {/* Buy/Sell Segmented Switch */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => setSide('BUY')}
              className={`py-2 text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 transition-all ${
                side === 'BUY'
                  ? 'bg-emerald-500 text-slate-950 font-bold shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowUpRight className="w-4 h-4" />
              BUY {ticker?.baseAsset}
            </button>
            <button
              type="button"
              onClick={() => setSide('SELL')}
              className={`py-2 text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 transition-all ${
                side === 'SELL'
                  ? 'bg-red-500 text-white font-bold shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowDownRight className="w-4 h-4" />
              SELL {ticker?.baseAsset}
            </button>
          </div>

          {/* Order Type */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Order Type
              </label>
              <select
                value={orderType}
                onChange={(e) => setOrderType(e.target.value as OrderType)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="MARKET">Market Execution</option>
                <option value="LIMIT">Limit Order</option>
                <option value="TAKE_PROFIT">Take-Profit Order (Win)</option>
                <option value="STOP_LOSS">Stop-Loss Order</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Execution Price
              </label>
              <div className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono text-white text-right">
                {currentPrice > 0 ? `$${currentPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : 'Syncing...'}
              </div>
            </div>
          </div>

          {/* Quantity */}
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
              <span>Order Quantity ({ticker?.baseAsset})</span>
              <span className="font-mono">
                {side === 'SELL' && resolvedAssetBalance !== undefined
                  ? `Avail: ${resolvedAssetBalance} ${activeBaseAsset}`
                  : `Avail: $${paperBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })} USDT`}
              </span>
            </div>
            <input
              type="number"
              step="any"
              min="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
              placeholder="0.00"
            />
          </div>

          {/* Preset Buttons */}
          <div className="flex items-center gap-2">
            {['25%', '50%', '75%', '100%'].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => {
                  const factor = parseInt(pct, 10) / 100;
                  if (side === 'SELL') {
                    const availAsset = Math.max(0, resolvedAssetBalance ?? 0);
                    const qty = availAsset * factor;
                    setAmount(qty > 0 ? Number(qty.toFixed(6)).toString() : '0');
                  } else {
                    const maxPrincipal = paperBalance / 1.001;
                    const totalUsdt = maxPrincipal * factor;
                    const qty = totalUsdt / Math.max(currentPrice, 0.000001);
                    setAmount(qty > 0 ? qty.toFixed(6) : '0');
                  }
                }}
                className="flex-1 py-1 text-xs font-mono text-slate-400 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded transition-colors"
              >
                {pct}
              </button>
            ))}
          </div>

          {/* Total Calculation */}
          <div className="p-3 bg-slate-950 rounded-lg border border-slate-800/80 space-y-1">
            <div className="flex justify-between text-xs text-slate-400">
              <span>Estimated Order Total:</span>
              <span className="font-mono text-white font-semibold">
                ${calculatedTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT
              </span>
            </div>
            <div className="flex justify-between text-xs text-slate-500">
              <span>{mode === 'LIVE' ? `Live Exchange Fee (${connectedExchangeName || 'Binance'}, 0.1%):` : mode === 'DEMO' ? 'Demo API Fee (0.1%):' : 'Simulated Fee (0.1%):'}</span>
              <span className="font-mono">${(calculatedTotal * 0.001).toFixed(2)} USDT</span>
            </div>
          </div>

          {missingExchangeKey && (
            <div className="p-3 rounded-lg bg-amber-950/60 border border-amber-500/40 text-amber-200 text-xs space-y-2">
              <div className="flex items-start gap-2 font-mono">
                <Key className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                <span>
                  {mode === 'DEMO'
                    ? 'Demo Mode requires an active Demo/Testnet Exchange API Key & Secret Key to confirm trades.'
                    : 'Live Mode requires an active Mainnet Exchange API Key & Secret Key to confirm trades.'}
                </span>
              </div>
              {onOpenExchangeSettings && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenExchangeSettings();
                  }}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] rounded-lg transition-colors cursor-pointer"
                >
                  Add {mode === 'DEMO' ? 'Demo/Testnet' : 'Live'} API & Secret Key →
                </button>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-red-950/60 border border-red-500/40 text-red-300 text-xs font-mono flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-red-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={missingExchangeKey}
            className={`w-full py-3 rounded-lg text-sm font-bold shadow-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
              side === 'BUY'
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-950/50'
                : 'bg-red-500 hover:bg-red-400 text-white shadow-red-950/50'
            }`}
          >
            {missingExchangeKey
              ? `Connect ${mode === 'DEMO' ? 'Demo/Testnet' : 'Live'} API & Secret Key First`
              : `Confirm ${mode} ${side} Order (${symbol})`}
          </button>
        </form>
      </div>
    </div>
  );
};
