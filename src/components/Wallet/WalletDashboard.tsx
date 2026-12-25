import React from 'react';
import {
  Wallet,
  Coins,
  Flame,
  ArrowLeftRight,
  Lock,
  Layers,
} from 'lucide-react';
import {
  CryptoTicker,
  ExchangeKeyConfig,
  ExchangeTransferRecord,
  Mode,
  PaymentWalletMethod,
  UserProfile,
  WalletAccount,
} from '../../types/trading';
import { WalletEquitySummary } from '../../services/walletAccountingEngine';
import { FuturesPaperAccountSummary } from '../../services/futuresPaperEngine';
import { Language } from '../../services/languageService';
import { WalletTransferPanel } from '../Settings/WalletTransferPanel';

interface WalletDashboardProps {
  uid?: string;
  profile: UserProfile;
  mode: Mode;
  setMode: (m: Mode) => void;
  activeWallet: WalletAccount;
  equitySummary: WalletEquitySummary;
  paperSpotEquitySummary?: WalletEquitySummary;
  spotInvestedCapital?: number;
  futuresInitialBalance?: number;
  futuresPaperSummary?: FuturesPaperAccountSummary;
  tickers: CryptoTicker[];
  exchangeKeys: ExchangeKeyConfig[];
  wallets: PaymentWalletMethod[];
  transfers: ExchangeTransferRecord[];
  language?: Language;
  onUpdateSimulatedBalance: (targetMode: 'PAPER' | 'DEMO', amount: number) => void;
  onUpdateFuturesPaperBalance: (amount: number) => void;
  onUpdateBalancesFromTransfer: (patch: {
    paperBalance?: number;
    demoBalance?: number;
    liveBalance?: number;
  }) => void;
  onOpenExchangeSettings: () => void;
  onLiquidateSpotHoldings?: (assets?: string[]) => void;
  onNotify: (msg: string) => void;
}

export const WalletDashboard: React.FC<WalletDashboardProps> = ({
  uid,
  profile,
  mode,
  setMode,
  activeWallet,
  equitySummary,
  tickers,
  exchangeKeys,
  wallets,
  transfers,
  language = 'en',
  onUpdateBalancesFromTransfer,
  onOpenExchangeSettings,
  onNotify,
}) => {
  const holdingsEntries = Object.entries(activeWallet.holdings || {}).filter(
    ([, h]) => ((h?.totalQuantity ?? ((h?.available || 0) + (h?.reserved || 0))) || 0) > 1e-8
  );

  const isDemoConnected = exchangeKeys.some((k) => k.isTestnet && k.isConnected);
  const isLiveConnected = exchangeKeys.some((k) => !k.isTestnet && k.isConnected);

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-400">
            {language === 'ta' ? 'ஒருங்கிணைந்த பணப்பை' : 'UNIFIED MULTI-WALLET'}
          </span>
          <h1 className="text-2xl font-extrabold text-white tracking-tight mt-0.5 flex items-center gap-2">
            <Wallet className="w-6 h-6 text-cyan-400" />
            <span>{language === 'ta' ? 'Wallet & Margin Vault' : 'Wallet & Margin Vault'}</span>
          </h1>
          <p className="text-xs text-slate-400 font-mono mt-1">
            {language === 'ta'
              ? 'Demo Testnet மற்றும் Live Exchange இருப்புகளை ஒரே இடத்தில் நிர்வகிக்கவும்.'
              : 'Manage Demo Testnet and Live Mainnet Exchange balances.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['DEMO', 'LIVE'] as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer ${
                mode === m
                  ? 'bg-slate-800 text-white border-cyan-500/60'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              {m}
            </button>
          ))}
          <button
            type="button"
            onClick={onOpenExchangeSettings}
            className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>API Keys</span>
          </button>
        </div>
      </div>

      {/* Exchange Account Buckets (DEMO & LIVE only) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Demo Exchange USDT */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2">
          <span className="text-xs font-mono text-slate-400 flex items-center gap-1.5">
            <Coins className="w-3.5 h-3.5 text-violet-400" />
            Demo Testnet USDT
          </span>
          <div className="text-2xl font-extrabold font-mono text-violet-300 tabular-nums">
            ${(profile.demoBalance ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] font-mono text-slate-500 tabular-nums">
            {isDemoConnected ? 'Testnet API Synced' : 'Connect Demo API in Settings'}
            {mode === 'DEMO' && equitySummary.reservedUsdt > 0.01 ? ` · Reserved: $${equitySummary.reservedUsdt.toFixed(2)}` : ''}
          </div>
        </div>

        {/* Live Exchange USDT */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2">
          <span className="text-xs font-mono text-slate-400 flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            Live Exchange USDT
          </span>
          <div className="text-2xl font-extrabold font-mono text-amber-300 tabular-nums">
            ${(profile.liveBalance ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] font-mono text-slate-500 tabular-nums">
            {isLiveConnected ? 'Live Mainnet API Synced' : 'Connect Live API in Settings'}
            {mode === 'LIVE' && equitySummary.reservedUsdt > 0.01 ? ` · Reserved: $${equitySummary.reservedUsdt.toFixed(2)}` : ''}
          </div>
        </div>
      </div>

      {/* Multi-Platform Summary Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-cyan-400" />
            <span>Platform Wallet Balances (Demo / Live)</span>
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4">Platform</th>
                <th className="py-2.5 px-4 text-right">Demo</th>
                <th className="py-2.5 pl-4 text-right">Live</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 tabular-nums">
              <tr className="hover:bg-slate-800/30">
                <td className="py-2.5 pr-4 font-semibold text-white">Crypto Spot</td>
                <td className="py-2.5 px-4 text-right text-violet-300">${(profile.demoBalance ?? 0).toFixed(2)}</td>
                <td className="py-2.5 pl-4 text-right text-amber-300">${(profile.liveBalance ?? 0).toFixed(2)}</td>
              </tr>
              <tr className="hover:bg-slate-800/30">
                <td className="py-2.5 pr-4 font-semibold text-white">Crypto Futures</td>
                <td className="py-2.5 px-4 text-right text-violet-300">${(profile.demoBalance ?? 0).toFixed(2)}</td>
                <td className="py-2.5 pl-4 text-right text-amber-300">${(profile.liveBalance ?? 0).toFixed(2)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Active Spot Holdings */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-bold text-white">
            Spot Asset Holdings ({mode})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              Market Value: ${equitySummary.spotMarketValue.toFixed(2)}
              {equitySummary.reservedUsdt > 0.01 && ` · Reserved: $${equitySummary.reservedUsdt.toFixed(2)}`}
            </span>
          </div>
        </div>

        {holdingsEntries.length === 0 ? (
          <div className="py-6 text-center text-xs font-mono text-slate-500">
            No active spot asset inventory in {mode} mode yet. Spot buys from bots or Quick Trade appear here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-4">Asset</th>
                  <th className="py-2 px-4 text-right">Quantity</th>
                  <th className="py-2 px-4 text-right">Avg Cost</th>
                  <th className="py-2 px-4 text-right">Live Price</th>
                  <th className="py-2 pl-4 text-right">Market Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 tabular-nums">
                {holdingsEntries.map(([asset, h]) => {
                  const qty = h.totalQuantity ?? (h.available + h.reserved);
                  const avgCost = h.averageCostBasis ?? h.averageCost ?? 0;
                  const ticker = tickers.find(
                    (t) => t.baseAsset?.toUpperCase() === asset.toUpperCase() || t.symbol === `${asset}/USDT`
                  );
                  const livePx = ticker?.price || avgCost || 0;
                  const val = livePx * qty;
                  return (
                    <tr key={asset} className="hover:bg-slate-800/30">
                      <td className="py-2.5 pr-4 font-bold text-white">{asset}</td>
                      <td className="py-2.5 px-4 text-right text-slate-200">{qty.toFixed(6)}</td>
                      <td className="py-2.5 px-4 text-right text-slate-400">${avgCost.toFixed(4)}</td>
                      <td className="py-2.5 px-4 text-right text-slate-200">${livePx.toFixed(4)}</td>
                      <td className="py-2.5 pl-4 text-right font-semibold text-emerald-400">${val.toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Payment Wallets & Deposits/Transfers */}
      {uid ? (
        <WalletTransferPanel
          uid={uid}
          profile={profile}
          wallets={wallets}
          transfers={transfers}
          exchangeKeys={exchangeKeys}
          onUpdateBalances={onUpdateBalancesFromTransfer}
          onNotify={onNotify}
        />
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex items-center gap-3 text-xs font-mono text-slate-400">
          <Lock className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Sign in with your verified account to manage payment wallets and internal transfers.</span>
        </div>
      )}
    </div>
  );
};
