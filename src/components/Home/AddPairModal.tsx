import React, { useState } from 'react';
import { X, Search, Plus, Check, AlertCircle, RefreshCw, Sparkles, TrendingUp, TrendingDown, Layers } from 'lucide-react';
import { CryptoTicker } from '../../types/trading';
import { POPULAR_BINANCE_PAIRS, BinancePresetPair, validateAndFetchBinancePair } from '../../services/marketData';

interface AddPairModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingSymbols: string[];
  onAddPair: (ticker: CryptoTicker) => void;
}

export const AddPairModal: React.FC<AddPairModalProps> = ({
  isOpen,
  onClose,
  existingSymbols,
  onAddPair,
}) => {
  const [activeTab, setActiveTab] = useState<'presets' | 'custom'>('presets');
  const [selectedCategory, setSelectedCategory] = useState<'ALL' | 'MEME' | 'L1' | 'AI' | 'DEFI'>('ALL');
  const [searchFilter, setSearchFilter] = useState('');

  // Custom Pair Input State
  const [customSymbol, setCustomSymbol] = useState('');
  const [customName, setCustomName] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [previewTicker, setPreviewTicker] = useState<CryptoTicker | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Quick Preset Add loading state per symbol
  const [addingSymbols, setAddingSymbols] = useState<Record<string, boolean>>({});

  if (!isOpen) return null;

  // Filter Presets
  const filteredPresets = POPULAR_BINANCE_PAIRS.filter((p) => {
    const matchesCategory = selectedCategory === 'ALL' || p.category === selectedCategory;
    const matchesSearch = p.symbol.toLowerCase().includes(searchFilter.toLowerCase()) ||
                          p.name.toLowerCase().includes(searchFilter.toLowerCase()) ||
                          p.baseAsset.toLowerCase().includes(searchFilter.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  // Handle Quick Adding a Preset Pair
  const handleQuickAdd = async (preset: BinancePresetPair) => {
    if (existingSymbols.includes(preset.symbol)) return;

    setAddingSymbols(prev => ({ ...prev, [preset.symbol]: true }));
    setErrorMessage(null);
    try {
      const ticker = await validateAndFetchBinancePair(preset.symbol, preset.name);
      onAddPair(ticker);
      setSuccessMessage(`Added ${preset.symbol} to your live Binance market!`);
      setTimeout(() => setSuccessMessage(null), 3000);
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to verify pair on Binance');
    } finally {
      setAddingSymbols(prev => ({ ...prev, [preset.symbol]: false }));
    }
  };

  // Handle Verifying Custom Pair
  const handleVerifyCustom = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!customSymbol.trim()) return;

    setIsVerifying(true);
    setErrorMessage(null);
    setPreviewTicker(null);

    try {
      const ticker = await validateAndFetchBinancePair(customSymbol.trim(), customName.trim() || undefined);
      setPreviewTicker(ticker);
    } catch (err: any) {
      setErrorMessage(err.message || 'Symbol not found on Binance. Please verify spelling (e.g. DOGEUSDT, PEPEUSDT).');
    } finally {
      setIsVerifying(false);
    }
  };

  // Handle Confirming Custom Pair
  const handleConfirmCustomAdd = () => {
    if (!previewTicker) return;
    if (existingSymbols.includes(previewTicker.symbol)) {
      setErrorMessage(`${previewTicker.symbol} is already in your active market list.`);
      return;
    }

    onAddPair(previewTicker);
    setSuccessMessage(`Successfully added ${previewTicker.symbol} to live markets!`);
    setCustomSymbol('');
    setCustomName('');
    setPreviewTicker(null);
    setTimeout(() => {
      setSuccessMessage(null);
      onClose();
    }, 1200);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div 
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 font-bold font-mono">
              B
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white">Add Binance Crypto Pairs</h3>
                <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  REAL-TIME API
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Track and automate trading on any cryptocurrency listed on Binance
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Toggle: Popular Presets vs Custom Search */}
        <div className="px-5 pt-4 pb-2 flex items-center justify-between gap-4 border-b border-slate-800/80">
          <div className="flex items-center p-1 bg-slate-950 border border-slate-800 rounded-xl w-full sm:w-auto">
            <button
              onClick={() => setActiveTab('presets')}
              className={`flex-1 sm:flex-initial px-4 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                activeTab === 'presets'
                  ? 'bg-slate-800 text-emerald-400 shadow font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Popular Binance Pairs ({POPULAR_BINANCE_PAIRS.length})
            </button>
            <button
              onClick={() => setActiveTab('custom')}
              className={`flex-1 sm:flex-initial px-4 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                activeTab === 'custom'
                  ? 'bg-slate-800 text-emerald-400 shadow font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Custom Binance Symbol
            </button>
          </div>
        </div>

        {/* Status Alerts */}
        {successMessage && (
          <div className="mx-5 mt-3 p-3 rounded-lg bg-emerald-950/80 border border-emerald-800/80 text-emerald-300 text-xs font-mono flex items-center gap-2 animate-fadeIn">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="mx-5 mt-3 p-3 rounded-lg bg-red-950/80 border border-red-800/80 text-red-300 text-xs font-mono flex items-center gap-2 animate-fadeIn">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Tab 1: Popular Binance Presets */}
        {activeTab === 'presets' && (
          <div className="p-5 overflow-y-auto space-y-4 flex-1">
            {/* Search & Categories Bar */}
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Filter by name or symbol (e.g. DOGE, PEPE, SUI)..."
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Category Pills */}
              <div className="flex items-center gap-1 overflow-x-auto scrollbar-none pb-1 sm:pb-0">
                {(['ALL', 'MEME', 'L1', 'AI', 'DEFI'] as const).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-2.5 py-1 text-[11px] font-mono rounded-lg transition-colors whitespace-nowrap ${
                      selectedCategory === cat
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold'
                        : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Presets Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
              {filteredPresets.map((preset) => {
                const isAlreadyAdded = existingSymbols.includes(preset.symbol);
                const isAdding = addingSymbols[preset.symbol];

                return (
                  <div
                    key={preset.symbol}
                    className={`p-3.5 rounded-xl border transition-all flex items-center justify-between ${
                      isAlreadyAdded
                        ? 'bg-slate-950/60 border-slate-800/60 opacity-80'
                        : 'bg-slate-950/90 border-slate-800 hover:border-slate-700 hover:bg-slate-950'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700/60 flex items-center justify-center font-bold text-xs font-mono text-emerald-400">
                        {preset.baseAsset.slice(0, 3)}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-white text-xs font-mono">{preset.symbol}</span>
                          <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700">
                            {preset.category}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400 block">{preset.name}</span>
                      </div>
                    </div>

                    <div>
                      {isAlreadyAdded ? (
                        <span className="px-2.5 py-1 text-[11px] font-mono font-medium rounded-lg bg-emerald-950/50 text-emerald-400 border border-emerald-800/60 flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          Added
                        </span>
                      ) : (
                        <button
                          onClick={() => handleQuickAdd(preset)}
                          disabled={isAdding}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-all flex items-center gap-1 shadow-md shadow-emerald-950/50 disabled:opacity-50"
                        >
                          {isAdding ? (
                            <>
                              <RefreshCw className="w-3 h-3 animate-spin" />
                              <span>Adding...</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 2: Custom Pair Search / Add */}
        {activeTab === 'custom' && (
          <div className="p-5 overflow-y-auto space-y-4 flex-1">
            <form onSubmit={handleVerifyCustom} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Binance Trading Pair Symbol <span className="text-emerald-400">*</span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="e.g. DOGEUSDT, PEPE/USDT, SEIUSDT, TAO/USDT"
                    value={customSymbol}
                    onChange={(e) => setCustomSymbol(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 uppercase"
                  />
                  <button
                    type="submit"
                    disabled={isVerifying || !customSymbol.trim()}
                    className="absolute right-1.5 top-1.5 bottom-1.5 px-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 rounded-lg text-xs font-bold font-mono transition-all flex items-center gap-1.5"
                  >
                    {isVerifying ? (
                      <>
                        <RefreshCw className="w-3 h-3 animate-spin" />
                        <span>Verifying...</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-3.5 h-3.5" />
                        <span>Verify on Binance</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Type any active Binance market pair (e.g., DOGEUSDT, SHIBUSDT, NEARUSDT, SUIUSDT).
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Custom Display Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Dogecoin, Sui Network, Near Protocol"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </form>

            {/* Verified Pair Preview Card */}
            {previewTicker && (
              <div className="p-4 rounded-xl bg-slate-950 border border-emerald-500/40 shadow-xl space-y-3 animate-fadeIn">
                <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-bold font-mono text-xs">
                      {previewTicker.baseAsset.slice(0, 3)}
                    </div>
                    <div>
                      <h4 className="font-bold text-white text-sm font-mono">{previewTicker.symbol}</h4>
                      <span className="text-[11px] text-slate-400">{previewTicker.name}</span>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                    BINANCE VERIFIED ✓
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                  <div className="bg-slate-900/80 p-2 rounded-lg border border-slate-800/80">
                    <span className="text-[10px] text-slate-500 block">LIVE PRICE</span>
                    <span className="text-white font-bold text-sm tabular-nums">
                      ${previewTicker.price < 0.1 ? previewTicker.price.toFixed(6) : previewTicker.price < 10 ? previewTicker.price.toFixed(4) : previewTicker.price.toFixed(2)}
                    </span>
                  </div>
                  <div className="bg-slate-900/80 p-2 rounded-lg border border-slate-800/80">
                    <span className="text-[10px] text-slate-500 block">24H CHANGE</span>
                    <span className={`font-bold text-sm tabular-nums flex items-center gap-0.5 ${
                      previewTicker.change24h >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}>
                      {previewTicker.change24h >= 0 ? '+' : ''}{previewTicker.change24h.toFixed(2)}%
                    </span>
                  </div>
                  <div className="bg-slate-900/80 p-2 rounded-lg border border-slate-800/80">
                    <span className="text-[10px] text-slate-500 block">24H HIGH</span>
                    <span className="text-slate-300 font-semibold tabular-nums">
                      ${previewTicker.high24h < 0.1 ? previewTicker.high24h.toFixed(6) : previewTicker.high24h.toFixed(2)}
                    </span>
                  </div>
                  <div className="bg-slate-900/80 p-2 rounded-lg border border-slate-800/80">
                    <span className="text-[10px] text-slate-500 block">24H VOLUME</span>
                    <span className="text-slate-300 font-semibold tabular-nums">
                      ${(previewTicker.volume24h / 1e6).toFixed(1)}M
                    </span>
                  </div>
                </div>

                <button
                  onClick={handleConfirmCustomAdd}
                  className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl text-xs transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add {previewTicker.symbol} to Live Market & Watchlist</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Modal Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Binance Spot & Futures Market Compatible</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors font-medium"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
