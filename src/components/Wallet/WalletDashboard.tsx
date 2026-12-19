import React, { useState } from 'react';
import {
  Wallet,
  Coins,
  Flame,
  Pencil,
  Check,
  X,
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
import { getWalletNetInvestedUsdt, WalletEquitySummary } from '../../services/walletAccountingEngine';
import { FuturesPaperAccountSummary } from '../../services/futuresPaperEngine';
import { Language } from '../../services/languageService';
import { ExternalPlatformsState } from '../../types/navigation';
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
  externalPlatforms: ExternalPlatformsState;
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
  paperSpotEquitySummary,
  spotInvestedCapital,
  futuresInitialBalance,
  futuresPaperSummary,
  tickers,
  exchangeKeys,
  wallets,
  transfers,
  externalPlatforms,
  language = 'en',
  onUpdateSimulatedBalance,
  onUpdateFuturesPaperBalance,
  onUpdateBalancesFromTransfer,
  onOpenExchangeSettings,
  onLiquidateSpotHoldings,
  onNotify,
}) => {
  const [editingBucket, setEditingBucket] = useState<'PAPER_SPOT' | 'PAPER_FUTURES' | null>(null);
  const [editAmount, setEditAmount] = useState('');

  const futuresPaperBal = futuresPaperSummary?.availableMargin ?? (profile.futuresPaperBalance ?? 5000);
  const futuresLockedMargin = futuresPaperSummary?.lockedMargin ?? 0;
  const futuresUnrealizedPnl = futuresPaperSummary?.unrealizedPnl ?? 0;
  const futuresRealizedPnl = futuresPaperSummary?.realizedPnl ?? 0;
  const futuresTotalEquity = futuresPaperSummary?.totalFuturesEquity ?? futuresPaperBal;
  const resolvedFuturesInitial =
    futuresInitialBalance !== undefined
      ? futuresInitialBalance
      : Number(profile.futuresPaperInitialBalance ?? 5000);
  const resolvedPaperSpotSummary = paperSpotEquitySummary ?? equitySummary;
  const resolvedSpotInvested =
    spotInvestedCapital !== undefined
      ? spotInvestedCapital
      : getWalletNetInvestedUsdt(profile.wallets?.PAPER || activeWallet);
  const holdingsEntries = Object.entries(activeWallet.holdings || {}).filter(
    ([, h]) => ((h?.totalQuantity ?? ((h?.available || 0) + (h?.reserved || 0))) || 0) > 1e-8
  );

  const spotPaperEquity = resolvedPaperSpotSummary.totalEquity;
  const cryptoPaperInvested = Number((resolvedSpotInvested + resolvedFuturesInitial).toFixed(2));
  const cryptoPaperEquity = Number((spotPaperEquity + futuresTotalEquity).toFixed(2));
  const cryptoPaperNetDiff = Number((cryptoPaperEquity - cryptoPaperInvested).toFixed(2));
  const totalCombinedPaper =
    spotPaperEquity +
    futuresTotalEquity +
    externalPlatforms.balances.MT5.PAPER +
    externalPlatforms.balances.QUOTEX.PAPER +
    externalPlatforms.balances.POCKET_OPTION.PAPER;

  const startEdit = (bucket: 'PAPER_SPOT' | 'PAPER_FUTURES', currentVal: number) => {
    setEditingBucket(bucket);
    setEditAmount(String(currentVal));
  };

  const commitEdit = () => {
    const parsed = parseFloat(editAmount);
    if (!Number.isFinite(parsed) || parsed < 0) {
      onNotify('Enter a valid non-negative USDT amount.');
      return;
    }
    if (editingBucket === 'PAPER_SPOT') {
      onUpdateSimulatedBalance('PAPER', parsed);
    } else if (editingBucket === 'PAPER_FUTURES') {
      onUpdateFuturesPaperBalance(parsed);
    }
    setEditingBucket(null);
  };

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
              ? 'Crypto Spot, Futures, MT5, Quotex & Pocket Option இருப்புகளை ஒரே இடத்தில் நிர்வகிக்கவும்.'
              : 'Manage Crypto Spot, Futures Isolated Margin, Demo Testnet, Live Exchange & External Platform balances.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['PAPER', 'DEMO', 'LIVE'] as Mode[]).map((m) => (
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

      {/* Crypto Account Buckets */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Crypto Spot Paper */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono text-slate-400 flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-emerald-400" />
              Crypto Spot Paper
            </span>
            <button
              type="button"
              onClick={() => startEdit('PAPER_SPOT', profile.paperBalance)}
              className="text-slate-400 hover:text-white p-1 rounded cursor-pointer"
              title="Edit Paper Spot Balance"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </div>
          {editingBucket === 'PAPER_SPOT' ? (
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className="w-full bg-slate-950 border border-emerald-500 rounded px-2 py-1 text-sm font-mono text-white"
              />
              <button type="button" onClick={commitEdit} className="p-1.5 bg-emerald-500 text-slate-950 rounded cursor-pointer">
                <Check className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => setEditingBucket(null)} className="p-1.5 bg-slate-800 text-slate-300 rounded cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="text-xl font-extrabold font-mono text-emerald-400 tabular-nums">
              ${(profile.paperBalance ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          )}
          <div className="text-[11px] font-mono text-slate-400 tabular-nums space-y-0.5">
            <div>Net Invested: <span className="text-slate-200">${resolvedSpotInvested.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
            <div>Holdings + Res (Paper): ${(resolvedPaperSpotSummary.spotMarketValue + resolvedPaperSpotSummary.reservedUsdt).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <div>Total Spot Eq: <span className="text-emerald-300 font-semibold">${spotPaperEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
          </div>
        </div>

        {/* Crypto Futures Paper */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono text-slate-400 flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              Futures Paper Margin
            </span>
            <button
              type="button"
              onClick={() => startEdit('PAPER_FUTURES', futuresPaperBal)}
              className="text-slate-400 hover:text-white p-1 rounded cursor-pointer"
              title="Edit Futures Paper Margin"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </div>
          {editingBucket === 'PAPER_FUTURES' ? (
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className="w-full bg-slate-950 border border-amber-500 rounded px-2 py-1 text-sm font-mono text-white"
              />
              <button type="button" onClick={commitEdit} className="p-1.5 bg-emerald-500 text-slate-950 rounded cursor-pointer">
                <Check className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => setEditingBucket(null)} className="p-1.5 bg-slate-800 text-slate-300 rounded cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="text-xl font-extrabold font-mono text-amber-400 tabular-nums">
              ${futuresPaperBal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          )}
          <div className="text-[11px] font-mono text-slate-400 tabular-nums space-y-0.5">
            <div>
              Init: <span className="text-slate-200">${resolvedFuturesInitial.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              {' · '}PnL:{' '}
              <span className={futuresRealizedPnl >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                {futuresRealizedPnl >= 0 ? '+' : '-'}${Math.abs(futuresRealizedPnl).toFixed(2)}
              </span>
            </div>
            <div>
              In Trade (Locked): ${futuresLockedMargin.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              {Math.abs(futuresUnrealizedPnl) >= 0.01 && (
                <span className={futuresUnrealizedPnl >= 0 ? ' text-emerald-400' : ' text-red-400'}>
                  {' '}({futuresUnrealizedPnl >= 0 ? '+' : '-'}${Math.abs(futuresUnrealizedPnl).toFixed(2)})
                </span>
              )}
            </div>
            <div>Futures Eq: <span className="text-amber-300 font-semibold">${futuresTotalEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
          </div>
        </div>

        {/* Demo Exchange USDT */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2">
          <span className="text-xs font-mono text-slate-400">Demo Testnet USDT</span>
          <div className="text-xl font-extrabold font-mono text-violet-300 tabular-nums">
            ${(profile.demoBalance ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] font-mono text-slate-500 tabular-nums">
            {exchangeKeys.some((k) => k.isTestnet && k.isConnected) ? 'Testnet Synced' : 'Connect Demo API in Settings'}
          </div>
        </div>

        {/* Live Exchange USDT */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2">
          <span className="text-xs font-mono text-slate-400">Live Exchange USDT</span>
          <div className="text-xl font-extrabold font-mono text-white tabular-nums">
            ${(profile.liveBalance ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] font-mono text-slate-500 tabular-nums">
            Reserved Cash ({mode}): ${equitySummary.reservedUsdt.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Multi-Platform Summary Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-cyan-400" />
            <span>Platform Wallet Balances (Paper / Demo / Live)</span>
          </h2>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            Combined Paper Liquidity: <strong className="text-emerald-400">${totalCombinedPaper.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
          </span>
        </div>

        <div className="mb-4 px-3 py-2 rounded-lg bg-slate-950/90 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
          <span className="text-slate-300">
            Crypto Paper Inv: <strong className="text-white">${cryptoPaperInvested.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
            <span className="text-slate-500"> (Spot ${resolvedSpotInvested.toFixed(2)} + Fut ${resolvedFuturesInitial.toFixed(2)})</span>
          </span>
          <span className="text-slate-300">
            Net Change:{' '}
            <strong className={cryptoPaperNetDiff >= 0 ? 'text-emerald-400' : 'text-red-400'}>
              {cryptoPaperNetDiff >= 0 ? '+' : '-'}${Math.abs(cryptoPaperNetDiff).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </strong>
          </span>
          <span className="text-slate-300">
            Crypto Paper Eq: <strong className="text-cyan-300">${cryptoPaperEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4">Platform</th>
                <th className="py-2.5 px-4 text-right">Paper</th>
                <th className="py-2.5 px-4 text-right">Demo</th>
                <th className="py-2.5 pl-4 text-right">Live</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 tabular-nums">
              <tr className="hover:bg-slate-800/30">
                <td className="py-2.5 pr-4 font-semibold text-white">Crypto Spot</td>
                <td className="py-2.5 px-4 text-right text-emerald-400">
                  ${spotPaperEquity.toFixed(2)}
                  {mode === 'PAPER' && (equitySummary.spotMarketValue + equitySummary.reservedUsdt) > 0.01 && (
                    <span className="block text-[10px] text-slate-400">Avail ${(profile.paperBalance ?? 0).toFixed(2)}</span>
                  )}
                </td>
                <td className="py-2.5 px-4 text-right text-violet-300">${(profile.demoBalance ?? 0).toFixed(2)}</td>
                <td className="py-2.5 pl-4 text-right text-amber-300">${(profile.liveBalance ?? 0).toFixed(2)}</td>
              </tr>
              <tr className="hover:bg-slate-800/30">
                <td className="py-2.5 pr-4 font-semibold text-white">Crypto Futures</td>
                <td className="py-2.5 px-4 text-right text-emerald-400">
                  ${futuresTotalEquity.toFixed(2)}
                  {futuresLockedMargin > 0.01 && (
                    <span className="block text-[10px] text-slate-400">Avail ${futuresPaperBal.toFixed(2)} · Locked ${futuresLockedMargin.toFixed(2)}</span>
                  )}
                </td>
                <td className="py-2.5 px-4 text-right text-violet-300">${(profile.demoBalance ?? 0).toFixed(2)}</td>
                <td className="py-2.5 pl-4 text-right text-amber-300">${(profile.liveBalance ?? 0).toFixed(2)}</td>
              </tr>
              <tr className="hover:bg-slate-800/30">
                <td className="py-2.5 pr-4 font-semibold text-white">MT5 Forex &amp; Gold</td>
                <td className="py-2.5 px-4 text-right text-emerald-400">${externalPlatforms.balances.MT5.PAPER.toFixed(2)}</td>
                <td className="py-2.5 px-4 text-right text-violet-300">${externalPlatforms.balances.MT5.DEMO.toFixed(2)}</td>
                <td className="py-2.5 pl-4 text-right text-amber-300">${externalPlatforms.balances.MT5.LIVE.toFixed(2)}</td>
              </tr>
              <tr className="hover:bg-slate-800/30">
                <td className="py-2.5 pr-4 font-semibold text-white">Quotex Binary</td>
                <td className="py-2.5 px-4 text-right text-emerald-400">${externalPlatforms.balances.QUOTEX.PAPER.toFixed(2)}</td>
                <td className="py-2.5 px-4 text-right text-violet-300">${externalPlatforms.balances.QUOTEX.DEMO.toFixed(2)}</td>
                <td className="py-2.5 pl-4 text-right text-amber-300">${externalPlatforms.balances.QUOTEX.LIVE.toFixed(2)}</td>
              </tr>
              <tr className="hover:bg-slate-800/30">
                <td className="py-2.5 pr-4 font-semibold text-white">Pocket Option Binary</td>
                <td className="py-2.5 px-4 text-right text-emerald-400">${externalPlatforms.balances.POCKET_OPTION.PAPER.toFixed(2)}</td>
                <td className="py-2.5 px-4 text-right text-violet-300">${externalPlatforms.balances.POCKET_OPTION.DEMO.toFixed(2)}</td>
                <td className="py-2.5 pl-4 text-right text-amber-300">${externalPlatforms.balances.POCKET_OPTION.LIVE.toFixed(2)}</td>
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
            {mode === 'PAPER' &&
              onLiquidateSpotHoldings &&
              (holdingsEntries.length > 0 || equitySummary.reservedUsdt > 0.01) && (
                <button
                  type="button"
                  onClick={() => onLiquidateSpotHoldings()}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-amber-200 text-[11px] font-mono font-bold transition-colors cursor-pointer"
                >
                  {language === 'ta' ? 'இயங்காதவற்றை USDT-க்கு மாற்று' : 'Release Idle to USDT'}
                </button>
              )}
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
                  <th className="py-2 px-4 text-right">Market Value</th>
                  {mode === 'PAPER' && onLiquidateSpotHoldings && (
                    <th className="py-2 pl-4 text-right">Action</th>
                  )}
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
                      <td className="py-2.5 px-4 text-right font-semibold text-emerald-400">${val.toFixed(2)}</td>
                      {mode === 'PAPER' && onLiquidateSpotHoldings && (
                        <td className="py-2.5 pl-4 text-right">
                          <button
                            type="button"
                            onClick={() => onLiquidateSpotHoldings([asset])}
                            className="px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold transition-colors cursor-pointer"
                          >
                            {language === 'ta' ? 'USDT-க்கு விற்க' : 'Sell to USDT'}
                          </button>
                        </td>
                      )}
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
