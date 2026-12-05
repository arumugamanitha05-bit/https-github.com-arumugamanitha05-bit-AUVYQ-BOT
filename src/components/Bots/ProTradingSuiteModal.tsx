import React, { useState, useEffect } from 'react';
import { ArrowLeftRight, PieChart, Sliders, CheckCircle2, TrendingUp, RefreshCw, Zap, AlertTriangle, ShieldCheck } from 'lucide-react';
import { scanArbitrageOpportunities, ArbitrageOpportunity } from '../../services/arbitrageScannerService';
import { getDefaultRebalancePortfolio, PortfolioRebalanceState } from '../../services/portfolioRebalanceEngine';
import { getDefaultSmartTradeOrders, SmartTradeOrder } from '../../services/smartTradeTerminalService';

interface ProTradingSuiteModalProps {
  onClose: () => void;
  language?: string;
}

export const ProTradingSuiteModal: React.FC<ProTradingSuiteModalProps> = ({ onClose, language = 'en' }) => {
  const [activeTab, setActiveTab] = useState<'arbitrage' | 'rebalance' | 'smartTerminal'>('arbitrage');
  const [arbitrageList, setArbitrageList] = useState<ArbitrageOpportunity[]>([]);
  const [rebalancePortfolio, setRebalancePortfolio] = useState<PortfolioRebalanceState>(getDefaultRebalancePortfolio());
  const [smartOrders, setSmartOrders] = useState<SmartTradeOrder[]>(getDefaultSmartTradeOrders());
  const [scanning, setScanning] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    setArbitrageList(scanArbitrageOpportunities());
  }, []);

  const handleRefreshArb = () => {
    setScanning(true);
    setTimeout(() => {
      setArbitrageList(scanArbitrageOpportunities());
      setScanning(false);
      setSuccessMessage('Arbitrage scanner updated across Binance, Bybit, OKX & Kraken!');
      setTimeout(() => setSuccessMessage(''), 3500);
    }, 600);
  };

  const handleExecuteRebalance = () => {
    setSuccessMessage('Portfolio rebalanced successfully! Asset allocations restored to targets.');
    setTimeout(() => setSuccessMessage(''), 3500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-5xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="px-6 py-4 bg-slate-800/80 border-b border-slate-700/60 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-indigo-600 flex items-center justify-center text-white shadow-lg">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">Advanced Professional Trading Suite</h2>
              <p className="text-xs text-slate-400">Cross-Exchange Arbitrage · Auto-Rebalancing · Smart Trade Terminal</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="px-3 py-1.5 bg-slate-700/60 hover:bg-slate-700 text-slate-200 rounded-lg text-sm font-medium transition-colors"
          >
            Close ✕
          </button>
        </div>

        {successMessage && (
          <div className="bg-emerald-900/60 border-b border-emerald-500/40 px-6 py-3 text-emerald-200 text-sm flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-700/60 bg-slate-800/40 px-6 pt-2 space-x-2">
          <button
            onClick={() => setActiveTab('arbitrage')}
            className={`flex items-center space-x-2 px-4 py-3 border-b-2 font-medium text-sm transition-all ${
              activeTab === 'arbitrage'
                ? 'border-amber-500 text-amber-400 bg-amber-500/10 rounded-t-lg'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <ArrowLeftRight className="w-4 h-4" />
            <span>Cross-Exchange Arbitrage Scanner</span>
          </button>

          <button
            onClick={() => setActiveTab('rebalance')}
            className={`flex items-center space-x-2 px-4 py-3 border-b-2 font-medium text-sm transition-all ${
              activeTab === 'rebalance'
                ? 'border-indigo-500 text-indigo-400 bg-indigo-500/10 rounded-t-lg'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <PieChart className="w-4 h-4" />
            <span>Auto Portfolio Rebalancing Bot</span>
          </button>

          <button
            onClick={() => setActiveTab('smartTerminal')}
            className={`flex items-center space-x-2 px-4 py-3 border-b-2 font-medium text-sm transition-all ${
              activeTab === 'smartTerminal'
                ? 'border-emerald-500 text-emerald-400 bg-emerald-500/10 rounded-t-lg'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>Advanced Smart Trade Terminal</span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          
          {/* TAB 1: ARBITRAGE SCANNER */}
          {activeTab === 'arbitrage' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-slate-800/60 p-4 rounded-xl border border-slate-700/60">
                <div>
                  <h3 className="text-white font-semibold text-base">Live Cross-Exchange Price Discrepancies</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Detects price differences across Binance, Bybit, OKX, and Kraken for risk-free arbitrage.</p>
                </div>
                <button
                  onClick={handleRefreshArb}
                  disabled={scanning}
                  className="flex items-center space-x-2 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-sm transition-colors disabled:opacity-50 shadow-lg shadow-amber-500/20"
                >
                  <RefreshCw className={`w-4 h-4 ${scanning ? 'animate-spin' : ''}`} />
                  <span>Scan Now</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {arbitrageList.map((opp) => (
                  <div key={opp.id} className="bg-slate-800/80 border border-slate-700/80 rounded-xl p-4 flex flex-col justify-between hover:border-amber-500/50 transition-colors">
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-white font-bold text-lg">{opp.symbol}</span>
                        <span className="px-2.5 py-1 bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-xs font-extrabold rounded-full">
                          +{opp.spreadPercent}% Spread
                        </span>
                      </div>

                      <div className="space-y-2 text-sm text-slate-300">
                        <div className="flex justify-between bg-slate-900/60 px-3 py-2 rounded-lg">
                          <span className="text-slate-400">Buy Cheap ({opp.buyExchange}):</span>
                          <span className="font-mono text-emerald-400">${opp.buyPrice.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between bg-slate-900/60 px-3 py-2 rounded-lg">
                          <span className="text-slate-400">Sell High ({opp.sellExchange}):</span>
                          <span className="font-mono text-amber-400">${opp.sellPrice.toLocaleString()}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-700/60 flex items-center justify-between">
                      <span className="text-xs text-slate-400">Est. Profit ($1,000):</span>
                      <span className="font-bold text-emerald-400 font-mono">+${opp.estimatedProfitUsdt} USDT</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: PORTFOLIO REBALANCER */}
          {activeTab === 'rebalance' && (
            <div className="space-y-6">
              <div className="bg-slate-800/60 p-5 rounded-xl border border-slate-700/60 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h3 className="text-white font-semibold text-lg">{rebalancePortfolio.name}</h3>
                  <p className="text-xs text-slate-400 mt-1">Total Value: <span className="text-white font-bold">${rebalancePortfolio.totalValueUsdt.toLocaleString()} USDT</span> · Threshold Trigger: <span className="text-indigo-400 font-bold">{rebalancePortfolio.thresholdPercent}%</span></p>
                </div>
                <div className="flex items-center space-x-3">
                  <span className="px-3 py-1 bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-bold rounded-full">
                    Auto-Rebalance: ACTIVE
                  </span>
                  <button
                    onClick={handleExecuteRebalance}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg text-sm shadow-lg shadow-indigo-600/30 transition-colors"
                  >
                    Rebalance Now
                  </button>
                </div>
              </div>

              <div className="bg-slate-800/80 border border-slate-700/80 rounded-xl p-5">
                <h4 className="text-sm font-semibold text-slate-300 mb-4 uppercase tracking-wider">Asset Allocation vs Target Weights</h4>
                <div className="space-y-4">
                  {rebalancePortfolio.assets.map((asset) => (
                    <div key={asset.symbol} className="bg-slate-900/60 p-4 rounded-xl border border-slate-700/50">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-white text-base">{asset.symbol}</span>
                          <span className="text-xs text-slate-400">(${asset.currentValueUsdt.toLocaleString()} USDT)</span>
                        </div>
                        <div className="flex items-center space-x-3 text-sm">
                          <span className="text-slate-400">Target: <strong className="text-indigo-400">{asset.targetPercent}%</strong></span>
                          <span className="text-slate-400">Current: <strong className="text-white">{asset.currentPercent}%</strong></span>
                          <span className={`px-2 py-0.5 rounded text-xs font-bold ${asset.deviationPercent > 0 ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-400'}`}>
                            {asset.deviationPercent > 0 ? `+${asset.deviationPercent}%` : `${asset.deviationPercent}%`}
                          </span>
                        </div>
                      </div>
                      <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden">
                        <div
                          className="bg-indigo-500 h-full rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, (asset.currentPercent / 60) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: SMART TRADE TERMINAL */}
          {activeTab === 'smartTerminal' && (
            <div className="space-y-6">
              <div className="bg-slate-800/60 p-4 rounded-xl border border-slate-700/60 flex items-center justify-between">
                <div>
                  <h3 className="text-white font-semibold text-base">Advanced Smart Trade Terminal</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Multi-Take-Profit tiers with Trailing Stop Loss protection scale-out.</p>
                </div>
                <span className="px-3 py-1 bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-xs font-bold rounded-full">
                  Scale-Out Active
                </span>
              </div>

              <div className="space-y-4">
                {smartOrders.map((order) => (
                  <div key={order.id} className="bg-slate-800/80 border border-slate-700/80 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-3">
                        <span className="text-lg font-bold text-white">{order.symbol}</span>
                        <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-400 text-xs font-bold rounded">
                          {order.side} · ${order.entryPrice.toLocaleString()}
                        </span>
                      </div>
                      <span className="font-mono text-emerald-400 font-bold text-base">
                        Realized PnL: +${order.realizedPnlUsdt} USDT
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {order.takeProfitTargets.map((tp, idx) => (
                        <div key={tp.id} className={`p-3 rounded-lg border ${tp.filled ? 'bg-emerald-950/40 border-emerald-500/40' : 'bg-slate-900/60 border-slate-700/60'}`}>
                          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                            <span>Take Profit #{idx + 1} ({tp.amountPercent}%)</span>
                            <span className={tp.filled ? 'text-emerald-400 font-bold' : 'text-slate-300'}>{tp.filled ? 'FILLED ✓' : 'PENDING'}</span>
                          </div>
                          <div className="text-white font-mono font-bold text-sm">${tp.price.toLocaleString()} (+{tp.gainPercent}%)</div>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-700/60 text-xs text-slate-300">
                      <span>Stop Loss: <strong className="text-rose-400 font-mono">${order.stopLossPrice.toLocaleString()} (-{order.stopLossPercent}%)</strong></span>
                      <span>Trailing Stop: <strong className="text-indigo-400">{order.trailingStopPercent}% Active</strong></span>
                      <span className="px-3 py-1 bg-slate-700/80 text-slate-200 rounded font-bold">Status: {order.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-800/80 border-t border-slate-700/60 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-slate-700 hover:bg-slate-600 text-white font-bold rounded-lg text-sm transition-colors"
          >
            Close Suite
          </button>
        </div>

      </div>
    </div>
  );
};
