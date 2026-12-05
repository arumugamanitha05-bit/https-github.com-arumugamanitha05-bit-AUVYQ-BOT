import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Loader2, Search, X } from 'lucide-react';
import { CryptoTicker } from '../../types/trading';

interface CoinSearchSelectProps {
  tickers: CryptoTicker[];
  value: string;
  onChange: (symbol: string, ticker?: CryptoTicker) => void;
  onLookupPair?: (query: string) => Promise<CryptoTicker | null>;
  placeholder?: string;
  compact?: boolean;
  accent?: 'emerald' | 'cyan' | 'amber';
  ariaLabel?: string;
}

function formatCompactPrice(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0.00';
  if (price < 0.0001) return `$${price.toFixed(8)}`;
  if (price < 0.1) return `$${price.toFixed(6)}`;
  if (price < 10) return `$${price.toFixed(4)}`;
  return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const CoinSearchSelect: React.FC<CoinSearchSelectProps> = ({
  tickers,
  value,
  onChange,
  onLookupPair,
  placeholder = 'Search coin (BTC, SOL, DOGE...)',
  compact = false,
  accent = 'emerald',
  ariaLabel = 'Search and select cryptocurrency pair',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedTicker = useMemo(
    () => tickers.find((t) => t.symbol === value) || tickers[0],
    [tickers, value]
  );

  const filteredTickers = useMemo(() => {
    const raw = query.trim().toUpperCase();
    if (!raw) return tickers.slice(0, 120);
    const norm = raw.replace(/[^A-Z0-9]/g, '');
    return tickers
      .filter((t) => {
        const symUpper = t.symbol.toUpperCase();
        const baseUpper = (t.baseAsset || symUpper.split('/')[0] || '').toUpperCase();
        const nameUpper = (t.name || '').toUpperCase();
        return (
          symUpper.includes(raw) ||
          symUpper.replace('/', '').includes(norm) ||
          baseUpper.includes(norm) ||
          nameUpper.includes(raw)
        );
      })
      .slice(0, 120);
  }, [tickers, query]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      setLookupError(null);
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    } else {
      setQuery('');
      setLookupError(null);
    }
  }, [isOpen]);

  const handleSelect = (ticker: CryptoTicker) => {
    onChange(ticker.symbol, ticker);
    setIsOpen(false);
  };

  const handleCustomLookup = async () => {
    const trimmed = query.trim();
    if (!trimmed || !onLookupPair || isLookingUp) return;
    setIsLookingUp(true);
    setLookupError(null);
    try {
      const found = await onLookupPair(trimmed);
      if (found) {
        onChange(found.symbol, found);
        setIsOpen(false);
      } else {
        setLookupError(`Pair "${trimmed.toUpperCase()}" not found on Binance.`);
      }
    } catch (err: any) {
      setLookupError(err?.message || `Pair "${trimmed.toUpperCase()}" not found on Binance.`);
    } finally {
      setIsLookingUp(false);
    }
  };

  const focusBorderClass =
    accent === 'cyan'
      ? 'border-cyan-500/60 focus:border-cyan-500'
      : accent === 'amber'
      ? 'border-amber-500/60 focus:border-amber-500'
      : 'border-emerald-500/60 focus:border-emerald-500';

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        className={`w-full flex items-center justify-between gap-2 bg-slate-950 border rounded-lg text-left transition-colors cursor-pointer ${
          isOpen ? focusBorderClass : 'border-slate-800 hover:border-slate-700'
        } ${compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-2 text-xs sm:text-sm'}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Search className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-slate-400 shrink-0`} />
          <span className="font-mono font-bold text-white truncate">
            {selectedTicker?.symbol || value}
          </span>
          {!compact && selectedTicker?.name && selectedTicker.name !== selectedTicker.baseAsset && (
            <span className="text-xs text-slate-400 truncate hidden sm:inline">
              {selectedTicker.name}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {selectedTicker && (
            <span className="font-mono tabular-nums text-emerald-400 text-[11px]">
              {formatCompactPrice(selectedTicker.price)}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      {isOpen && (
        <div
          className={`absolute left-0 right-0 mt-1.5 z-50 bg-slate-950 border border-slate-700 rounded-xl shadow-2xl overflow-hidden ${
            compact ? 'min-w-[240px]' : ''
          }`}
        >
          {/* Search Input */}
          <div className="p-2 border-b border-slate-800 bg-slate-900/90">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLookupError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (filteredTickers.length > 0) {
                      handleSelect(filteredTickers[0]);
                    } else if (onLookupPair) {
                      void handleCustomLookup();
                    }
                  }
                }}
                placeholder={placeholder}
                className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-lg pl-8 pr-7 py-1.5 text-xs text-white font-mono placeholder-slate-500 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setLookupError(null);
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear coin search"
                  className="absolute right-2 text-slate-400 hover:text-white p-0.5 rounded cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Options List */}
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-800/50">
            {filteredTickers.map((t) => {
              const isSelected = t.symbol === value;
              return (
                <button
                  key={t.symbol}
                  type="button"
                  onClick={() => handleSelect(t)}
                  className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-500/15 text-white'
                      : 'hover:bg-slate-900 text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded bg-slate-800 border border-slate-700 flex items-center justify-center font-mono font-bold text-[10px] text-emerald-300 shrink-0">
                      {(t.baseAsset || t.symbol.split('/')[0]).slice(0, 3)}
                    </span>
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-xs text-white truncate">
                        {t.symbol}
                      </div>
                      {t.name && t.name !== t.baseAsset && (
                        <div className="text-[10px] text-slate-400 truncate">{t.name}</div>
                      )}
                    </div>
                  </div>

                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-xs font-semibold text-white">
                      {formatCompactPrice(t.price)}
                    </div>
                    <div
                      className={`text-[10px] font-semibold ${
                        t.change24h >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {t.change24h >= 0 ? '+' : ''}
                      {t.change24h.toFixed(2)}%
                    </div>
                  </div>
                </button>
              );
            })}

            {filteredTickers.length === 0 && (
              <div className="p-3 text-center space-y-2">
                <div className="text-xs text-slate-400 font-mono">
                  No matching coin for "{query.trim().toUpperCase()}"
                </div>
                {onLookupPair && query.trim() && (
                  <button
                    type="button"
                    onClick={() => void handleCustomLookup()}
                    disabled={isLookingUp}
                    className="w-full py-1.5 px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-mono font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isLookingUp ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Searching Binance...</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-3.5 h-3.5" />
                        <span>Find "{query.trim().toUpperCase()}" on Binance</span>
                      </>
                    )}
                  </button>
                )}
                {lookupError && (
                  <div className="text-[11px] text-red-400 font-mono">{lookupError}</div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
