import React, { useState, useMemo } from 'react';
import {
  Wallet,
  ArrowLeftRight,
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
  Trash2,
  Copy,
  Check,
  CheckCircle2,
  Building2,
  CreditCard,
  Coins,
  Zap,
  ShieldCheck,
  Star,
} from 'lucide-react';
import {
  ExchangeKeyConfig,
  ExchangeTransferRecord,
  PaymentMethodType,
  PaymentWalletMethod,
  TransferDirection,
  UserProfile,
  WalletCurrency,
} from '../../types/trading';
import {
  addPaymentWallet,
  recordExchangeTransfer,
  removePaymentWallet,
  setDefaultPaymentWallet,
} from '../../services/walletService';

interface WalletTransferPanelProps {
  uid: string;
  profile: UserProfile;
  wallets: PaymentWalletMethod[];
  transfers: ExchangeTransferRecord[];
  exchangeKeys: ExchangeKeyConfig[];
  onUpdateBalances: (patch: { paperBalance?: number; demoBalance?: number; liveBalance?: number }) => void;
  onNotify: (msg: string) => void;
}

type WalletBucket = 'PAPER' | 'DEMO' | 'LIVE';

const NETWORK_FEES: Record<string, number> = {
  TRC20: 1.0,
  BEP20: 0.5,
  SOL: 0.8,
  ERC20: 4.5,
  INTERNAL: 0.0,
  BANK_WIRE: 2.5,
};

export const WalletTransferPanel: React.FC<WalletTransferPanelProps> = ({
  uid,
  profile,
  wallets,
  transfers,
  exchangeKeys,
  onUpdateBalances,
  onNotify,
}) => {
  // Add Payment Method Form State
  const [showAddWallet, setShowAddWallet] = useState(false);
  const [methodType, setMethodType] = useState<PaymentMethodType>('CRYPTO_WALLET');
  const [label, setLabel] = useState('');
  const [networkOrProvider, setNetworkOrProvider] = useState('TRC20 (TRON)');
  const [addressOrNumber, setAddressOrNumber] = useState('');
  const [currency, setCurrency] = useState<WalletCurrency>('USDT');
  const [isDefault, setIsDefault] = useState(true);
  const [walletBusy, setWalletBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Exchange Transfer Form State
  const [direction, setDirection] = useState<TransferDirection>('DEPOSIT_TO_BOT');
  const [targetBucket, setTargetBucket] = useState<WalletBucket>('LIVE');
  const [fromBucket, setFromBucket] = useState<WalletBucket>('PAPER');
  const [toBucket, setToBucket] = useState<WalletBucket>('LIVE');
  const [selectedWalletId, setSelectedWalletId] = useState<string>('');
  const [transferAsset, setTransferAsset] = useState<'USDT' | 'BTC' | 'ETH' | 'USDC'>('USDT');
  const [transferNetwork, setTransferNetwork] = useState('TRC20');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferFilter, setTransferFilter] = useState<'ALL' | TransferDirection>('ALL');
  const [formError, setFormError] = useState<string | null>(null);

  const paperBal = profile.paperBalance ?? 25000;
  const demoBal = profile.demoBalance ?? 0;
  const liveBal = profile.liveBalance ?? 0;

  const activeWalletId = useMemo(() => {
    if (selectedWalletId && wallets.some((w) => w.walletId === selectedWalletId)) {
      return selectedWalletId;
    }
    return wallets.find((w) => w.isDefault)?.walletId || wallets[0]?.walletId || '';
  }, [selectedWalletId, wallets]);

  const selectedWallet = wallets.find((w) => w.walletId === activeWalletId) || null;
  const connectedExchange = exchangeKeys.find((k) => k.isConnected) || null;

  const handleMethodTypeChange = (nextType: PaymentMethodType) => {
    setMethodType(nextType);
    if (nextType === 'CRYPTO_WALLET') {
      setNetworkOrProvider('TRC20 (TRON)');
      setCurrency('USDT');
    } else if (nextType === 'EXCHANGE_PAY') {
      setNetworkOrProvider('Binance Pay');
      setCurrency('USDT');
    } else if (nextType === 'BANK_ACCOUNT') {
      setNetworkOrProvider('Bank Wire / Local Transfer');
      setCurrency('USD');
    } else {
      setNetworkOrProvider('Visa / Mastercard');
      setCurrency('USD');
    }
  };

  const handleCreateWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!label.trim() || addressOrNumber.trim().length < 4) {
      setFormError('Please enter a wallet label and valid address / account ID (min 4 characters).');
      return;
    }
    setWalletBusy(true);
    try {
      await addPaymentWallet({
        uid,
        label,
        methodType,
        networkOrProvider,
        addressOrNumber,
        currency,
        isDefault: wallets.length === 0 ? true : isDefault,
        existingWallets: wallets,
      });
      setLabel('');
      setAddressOrNumber('');
      setShowAddWallet(false);
      onNotify('✅ Payment method wallet added and encrypted to your Profile!');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save payment method.');
    } finally {
      setWalletBusy(false);
    }
  };

  const handleCopyAddress = (wallet: PaymentWalletMethod) => {
    navigator.clipboard.writeText(wallet.addressOrNumber);
    setCopiedId(wallet.walletId);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const getBucketLabel = (bucket: WalletBucket): string => {
    if (bucket === 'PAPER') return 'Paper Trade Balance';
    if (bucket === 'DEMO') return 'Demo API Balance';
    return connectedExchange ? `Live Exchange (${connectedExchange.name})` : 'Live Real Balance';
  };

  const getBucketBalance = (bucket: WalletBucket): number => {
    if (bucket === 'PAPER') return paperBal;
    if (bucket === 'DEMO') return demoBal;
    return liveBal;
  };

  const estimatedFee =
    direction === 'EXCHANGE_INTERNAL'
      ? 0
      : NETWORK_FEES[transferNetwork] ?? 1.0;

  const handleExecuteTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedAmount = parseFloat(transferAmount);
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      setFormError('Enter a valid transfer amount greater than 0.');
      return;
    }

    if ((direction === 'DEPOSIT_TO_BOT' || direction === 'WITHDRAW_TO_WALLET') && !selectedWallet) {
      setFormError('Please add or select a Payment Method Wallet first before depositing or withdrawing.');
      return;
    }

    if (direction === 'EXCHANGE_INTERNAL' && fromBucket === toBucket) {
      setFormError('Source and destination exchange accounts must be different.');
      return;
    }

    const totalDebit = parsedAmount + (direction === 'WITHDRAW_TO_WALLET' ? estimatedFee : 0);

    if (direction === 'WITHDRAW_TO_WALLET' && getBucketBalance(targetBucket) < totalDebit) {
      setFormError(`Insufficient ${getBucketLabel(targetBucket)} (requires $${totalDebit.toFixed(2)} including $${estimatedFee.toFixed(2)} network fee).`);
      return;
    }

    if (direction === 'EXCHANGE_INTERNAL' && getBucketBalance(fromBucket) < parsedAmount) {
      setFormError(`Insufficient ${getBucketLabel(fromBucket)} for internal transfer.`);
      return;
    }

    setTransferBusy(true);
    try {
      let fromAccount = '';
      let toAccount = '';
      const balancePatch: { paperBalance?: number; demoBalance?: number; liveBalance?: number } = {};

      if (direction === 'DEPOSIT_TO_BOT' && selectedWallet) {
        fromAccount = `${selectedWallet.label} (${selectedWallet.networkOrProvider})`;
        toAccount = getBucketLabel(targetBucket);
        const nextVal = Number((getBucketBalance(targetBucket) + parsedAmount).toFixed(2));
        if (targetBucket === 'PAPER') balancePatch.paperBalance = nextVal;
        if (targetBucket === 'DEMO') balancePatch.demoBalance = nextVal;
        if (targetBucket === 'LIVE') balancePatch.liveBalance = nextVal;
      } else if (direction === 'WITHDRAW_TO_WALLET' && selectedWallet) {
        fromAccount = getBucketLabel(targetBucket);
        toAccount = `${selectedWallet.label} (${selectedWallet.networkOrProvider})`;
        const nextVal = Number(Math.max(0, getBucketBalance(targetBucket) - totalDebit).toFixed(2));
        if (targetBucket === 'PAPER') balancePatch.paperBalance = nextVal;
        if (targetBucket === 'DEMO') balancePatch.demoBalance = nextVal;
        if (targetBucket === 'LIVE') balancePatch.liveBalance = nextVal;
      } else {
        fromAccount = getBucketLabel(fromBucket);
        toAccount = getBucketLabel(toBucket);
        const nextFrom = Number(Math.max(0, getBucketBalance(fromBucket) - parsedAmount).toFixed(2));
        const nextTo = Number((getBucketBalance(toBucket) + parsedAmount).toFixed(2));
        if (fromBucket === 'PAPER') balancePatch.paperBalance = nextFrom;
        if (fromBucket === 'DEMO') balancePatch.demoBalance = nextFrom;
        if (fromBucket === 'LIVE') balancePatch.liveBalance = nextFrom;
        if (toBucket === 'PAPER') balancePatch.paperBalance = nextTo;
        if (toBucket === 'DEMO') balancePatch.demoBalance = nextTo;
        if (toBucket === 'LIVE') balancePatch.liveBalance = nextTo;
      }

      await recordExchangeTransfer({
        uid,
        direction,
        fromAccount,
        toAccount,
        walletId: direction === 'EXCHANGE_INTERNAL' ? '' : selectedWallet?.walletId || '',
        asset: transferAsset,
        network: direction === 'EXCHANGE_INTERNAL' ? 'INTERNAL' : transferNetwork,
        amount: parsedAmount,
        fee: estimatedFee,
        note: transferNote,
      });

      onUpdateBalances(balancePatch);
      setTransferNote('');
      onNotify(
        direction === 'DEPOSIT_TO_BOT'
          ? `🟢 Deposited $${parsedAmount.toLocaleString()} ${transferAsset} to ${toAccount}`
          : direction === 'WITHDRAW_TO_WALLET'
          ? `🔵 Withdrew $${parsedAmount.toLocaleString()} ${transferAsset} to ${toAccount}`
          : `🔁 Transferred $${parsedAmount.toLocaleString()} ${transferAsset}: ${fromAccount} → ${toAccount}`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Transfer failed. Please try again.');
    } finally {
      setTransferBusy(false);
    }
  };

  const filteredTransfers = useMemo(() => {
    if (transferFilter === 'ALL') return transfers;
    return transfers.filter((tx) => tx.direction === transferFilter);
  }, [transfers, transferFilter]);

  const formatTs = (ts: any): string => {
    if (!ts) return 'Just now';
    if (typeof ts === 'string') return new Date(ts).toLocaleString();
    if (typeof ts?.toDate === 'function') return ts.toDate().toLocaleString();
    return 'Just now';
  };

  const getMethodIcon = (type: PaymentMethodType) => {
    if (type === 'BANK_ACCOUNT') return Building2;
    if (type === 'CARD') return CreditCard;
    if (type === 'EXCHANGE_PAY') return Zap;
    return Coins;
  };

  return (
    <div className="space-y-6">
      {/* Wallet Portfolio Balances Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400 block">Paper Trading Wallet</span>
          <div className="text-xl font-black text-emerald-400 font-mono tabular-nums">
            ${paperBal.toLocaleString('en-US', { minimumFractionDigits: 2 })} USDT
          </div>
          <span className="text-[11px] text-slate-500">Simulated Strategy Capital</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400 block">Demo API Wallet</span>
          <div className="text-xl font-black text-purple-400 font-mono tabular-nums">
            ${demoBal.toLocaleString('en-US', { minimumFractionDigits: 2 })} USDT
          </div>
          <span className="text-[11px] text-slate-500">Sandbox Exchange Capital</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400 block">
            {connectedExchange ? `Live (${connectedExchange.name})` : 'Live Exchange Wallet'}
          </span>
          <div className="text-xl font-black text-amber-400 font-mono tabular-nums">
            ${liveBal.toLocaleString('en-US', { minimumFractionDigits: 2 })} USDT
          </div>
          <span className="text-[11px] text-slate-500">
            {connectedExchange ? 'Connected Exchange Funds' : 'Connect Exchange Key to trade live'}
          </span>
        </div>
      </div>

      {/* Main 2-Column Workspace: Linked Payment Methods + Exchange Transfer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT: PAYMENT METHOD WALLETS */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 text-emerald-400" />
              <div>
                <h3 className="text-sm font-bold text-white">Payment Method Wallets</h3>
                <p className="text-[11px] text-slate-400">Crypto addresses, Exchange Pay & Bank</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAddWallet(!showAddWallet);
                setFormError(null);
              }}
              className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1 transition-colors shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showAddWallet ? 'Close' : 'Add Wallet'}</span>
            </button>
          </div>

          {showAddWallet && (
            <form onSubmit={handleCreateWallet} className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-mono text-slate-400 mb-1">Method Type</label>
                  <select
                    value={methodType}
                    onChange={(e) => handleMethodTypeChange(e.target.value as PaymentMethodType)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="CRYPTO_WALLET">Crypto Wallet</option>
                    <option value="EXCHANGE_PAY">Exchange Pay (Binance/Bybit)</option>
                    <option value="BANK_ACCOUNT">Bank Account / Wire</option>
                    <option value="CARD">Card (Last 4 Digits)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-slate-400 mb-1">Currency</label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as WalletCurrency)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                  >
                    <option value="USDT">USDT</option>
                    <option value="BTC">BTC</option>
                    <option value="ETH">ETH</option>
                    <option value="USDC">USDC</option>
                    <option value="USD">USD</option>
                    <option value="LKR">LKR</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-slate-400 mb-1">Wallet Label</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. My Binance USDT TRC20"
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono text-slate-400 mb-1">Network / Provider</label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={networkOrProvider}
                  onChange={(e) => setNetworkOrProvider(e.target.value)}
                  placeholder="TRC20 (TRON) / Binance Pay / SWIFT"
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono text-slate-400 mb-1">
                  {methodType === 'CRYPTO_WALLET'
                    ? 'Wallet Address'
                    : methodType === 'EXCHANGE_PAY'
                    ? 'Exchange Pay ID / Email'
                    : methodType === 'BANK_ACCOUNT'
                    ? 'IBAN / Masked Account No.'
                    : 'Masked Card (e.g. **** 4821)'}
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={160}
                  value={addressOrNumber}
                  onChange={(e) => setAddressOrNumber(e.target.value)}
                  placeholder={methodType === 'CRYPTO_WALLET' ? 'TX9a...k8Pq (min 4 chars)' : 'Enter account or pay ID...'}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-emerald-300 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Set as default wallet for transfers</span>
              </label>

              <button
                type="submit"
                disabled={walletBusy}
                className="w-full py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-lg transition-colors"
              >
                {walletBusy ? 'Saving...' : 'Save Payment Method'}
              </button>
            </form>
          )}

          {wallets.length === 0 ? (
            <div className="p-6 bg-slate-950 border border-slate-800 rounded-xl text-center space-y-2">
              <Wallet className="w-6 h-6 text-slate-500 mx-auto" />
              <div className="text-xs font-bold text-slate-300">No Payment Wallets Added</div>
              <p className="text-[11px] text-slate-500">
                Add a USDT (TRC20/ERC20/BEP20), Binance Pay, or Bank account to deposit and withdraw funds.
              </p>
              <button
                type="button"
                onClick={() => setShowAddWallet(true)}
                className="mt-1 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 text-xs font-mono font-bold rounded-lg"
              >
                + Add First Payment Wallet
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {wallets.map((w) => {
                const Icon = getMethodIcon(w.methodType);
                return (
                  <div
                    key={w.walletId}
                    className={`p-3.5 rounded-xl border transition-colors ${
                      w.isDefault
                        ? 'bg-slate-950 border-emerald-500/50'
                        : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                          <Icon className="w-4 h-4 text-emerald-400" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-white truncate">{w.label}</span>
                            {w.isDefault && (
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                DEFAULT
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {w.networkOrProvider} · <strong className="text-amber-300">{w.currency}</strong>
                          </div>
                          <div className="text-[11px] font-mono text-slate-300 truncate mt-1">
                            {w.addressOrNumber}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopyAddress(w)}
                          title="Copy Address / Account"
                          className="p-1.5 rounded bg-slate-900 border border-slate-800 text-slate-400 hover:text-white"
                        >
                          {copiedId === w.walletId ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                        {!w.isDefault && (
                          <button
                            type="button"
                            onClick={() =>
                              setDefaultPaymentWallet(uid, w.walletId, wallets).then(() =>
                                onNotify(`⭐ "${w.label}" set as default wallet.`)
                              )
                            }
                            title="Set Default"
                            className="p-1.5 rounded bg-slate-900 border border-slate-800 text-slate-400 hover:text-amber-300"
                          >
                            <Star className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            removePaymentWallet(uid, w.walletId).then(() =>
                              onNotify(`Removed wallet "${w.label}".`)
                            )
                          }
                          title="Delete Wallet"
                          className="p-1.5 rounded bg-slate-900 border border-slate-800 text-slate-400 hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT: EXCHANGE & WALLET TRANSFER ENGINE */}
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-cyan-400" />
              <div>
                <h3 className="text-sm font-bold text-white">Exchange & Wallet Fund Transfer</h3>
                <p className="text-[11px] text-slate-400">
                  Deposit from linked wallet, withdraw profits, or transfer between Paper, Demo & Live
                </p>
              </div>
            </div>
            <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" /> Instant Settlement
            </span>
          </div>

          {/* Direction Selector */}
          <div className="grid grid-cols-3 gap-2 p-1 bg-slate-950 border border-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setDirection('DEPOSIT_TO_BOT');
                setFormError(null);
              }}
              className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                direction === 'DEPOSIT_TO_BOT'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>Deposit</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDirection('WITHDRAW_TO_WALLET');
                setFormError(null);
              }}
              className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                direction === 'WITHDRAW_TO_WALLET'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Withdraw</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDirection('EXCHANGE_INTERNAL');
                setFormError(null);
              }}
              className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                direction === 'EXCHANGE_INTERNAL'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Exchange Transfer</span>
            </button>
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-800/70 text-red-200 text-xs">
              {formError}
            </div>
          )}

          <form onSubmit={handleExecuteTransfer} className="space-y-4">
            {direction === 'EXCHANGE_INTERNAL' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-slate-400 mb-1">From Exchange Account</label>
                  <select
                    value={fromBucket}
                    onChange={(e) => setFromBucket(e.target.value as WalletBucket)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                  >
                    <option value="PAPER">Paper Trade (${paperBal.toLocaleString()})</option>
                    <option value="DEMO">Demo API (${demoBal.toLocaleString()})</option>
                    <option value="LIVE">Live Exchange (${liveBal.toLocaleString()})</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-mono text-slate-400 mb-1">To Exchange Account</label>
                  <select
                    value={toBucket}
                    onChange={(e) => setToBucket(e.target.value as WalletBucket)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                  >
                    <option value="LIVE">Live Exchange (${liveBal.toLocaleString()})</option>
                    <option value="DEMO">Demo API (${demoBal.toLocaleString()})</option>
                    <option value="PAPER">Paper Trade (${paperBal.toLocaleString()})</option>
                  </select>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-slate-400 mb-1">
                    {direction === 'DEPOSIT_TO_BOT' ? 'From Payment Method Wallet' : 'Withdraw To Wallet'}
                  </label>
                  <select
                    value={activeWalletId}
                    onChange={(e) => setSelectedWalletId(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                  >
                    {wallets.length === 0 ? (
                      <option value="">No wallet added — Add one on left</option>
                    ) : (
                      wallets.map((w) => (
                        <option key={w.walletId} value={w.walletId}>
                          {w.label} ({w.networkOrProvider})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-mono text-slate-400 mb-1">
                    {direction === 'DEPOSIT_TO_BOT' ? 'Credit Trading Wallet' : 'Debit Trading Wallet'}
                  </label>
                  <select
                    value={targetBucket}
                    onChange={(e) => setTargetBucket(e.target.value as WalletBucket)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                  >
                    <option value="LIVE">Live Exchange (${liveBal.toLocaleString()})</option>
                    <option value="DEMO">Demo API (${demoBal.toLocaleString()})</option>
                    <option value="PAPER">Paper Trade (${paperBal.toLocaleString()})</option>
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-mono text-slate-400 mb-1">Asset</label>
                <select
                  value={transferAsset}
                  onChange={(e) => setTransferAsset(e.target.value as 'USDT' | 'BTC' | 'ETH' | 'USDC')}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                >
                  <option value="USDT">USDT</option>
                  <option value="USDC">USDC</option>
                  <option value="BTC">BTC (USD Eqv)</option>
                  <option value="ETH">ETH (USD Eqv)</option>
                </select>
              </div>

              {direction !== 'EXCHANGE_INTERNAL' && (
                <div>
                  <label className="block text-[11px] font-mono text-slate-400 mb-1">Network</label>
                  <select
                    value={transferNetwork}
                    onChange={(e) => setTransferNetwork(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                  >
                    <option value="TRC20">TRC20 ($1.00 fee)</option>
                    <option value="BEP20">BEP20 ($0.50 fee)</option>
                    <option value="SOL">SOL ($0.80 fee)</option>
                    <option value="ERC20">ERC20 ($4.50 fee)</option>
                    <option value="BANK_WIRE">Bank Wire ($2.50 fee)</option>
                  </select>
                </div>
              )}

              <div className={direction === 'EXCHANGE_INTERNAL' ? 'sm:col-span-2' : ''}>
                <label className="block text-[11px] font-mono text-slate-400 mb-1">Amount (USDT)</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-emerald-300 font-mono tabular-nums focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[100, 500, 1000, 5000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTransferAmount(String(preset))}
                  className="px-2.5 py-1 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded text-[11px] font-mono text-slate-300"
                >
                  ${preset.toLocaleString()}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">Transfer Reference / Note (Optional)</label>
              <input
                type="text"
                maxLength={240}
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
                placeholder="e.g. Funding Live Grid Bot capital"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className="text-slate-400">
                Network / Exchange Fee:{' '}
                <strong className="text-white tabular-nums">${estimatedFee.toFixed(2)} USDT</strong>
              </span>
              <span className="text-emerald-400">
                Net Credited:{' '}
                <strong className="tabular-nums">
                  ${(parseFloat(transferAmount || '0') || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })} {transferAsset}
                </strong>
              </span>
            </div>

            <button
              type="submit"
              disabled={transferBusy}
              className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-2"
            >
              <ArrowLeftRight className="w-4 h-4" />
              <span>
                {transferBusy
                  ? 'Processing Transfer...'
                  : direction === 'DEPOSIT_TO_BOT'
                  ? 'Confirm Deposit to Trading Wallet'
                  : direction === 'WITHDRAW_TO_WALLET'
                  ? 'Confirm Withdrawal to Linked Wallet'
                  : 'Execute Internal Exchange Transfer'}
              </span>
            </button>
          </form>
        </div>
      </div>

      {/* TRANSFER HISTORY LEDGER */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <h3 className="text-xs font-bold text-white font-mono uppercase">
              Wallet & Exchange Transfer History ({filteredTransfers.length})
            </h3>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'DEPOSIT_TO_BOT', label: 'Deposits' },
                { id: 'WITHDRAW_TO_WALLET', label: 'Withdrawals' },
                { id: 'EXCHANGE_INTERNAL', label: 'Exchange Transfers' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTransferFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold whitespace-nowrap transition-colors ${
                  transferFilter === f.id
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredTransfers.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 font-mono">
            No wallet deposits, withdrawals, or exchange transfers recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {filteredTransfers.map((tx) => (
              <div
                key={tx.transferId}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                        tx.direction === 'DEPOSIT_TO_BOT'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : tx.direction === 'WITHDRAW_TO_WALLET'
                          ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      }`}
                    >
                      {tx.direction === 'DEPOSIT_TO_BOT'
                        ? 'DEPOSIT'
                        : tx.direction === 'WITHDRAW_TO_WALLET'
                        ? 'WITHDRAW'
                        : 'EXCHANGE TRANSFER'}
                    </span>
                    <span className="font-bold text-white">
                      {tx.fromAccount} → {tx.toAccount}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono text-slate-400">
                    <span>Network: {tx.network}</span>
                    <span>Fee: ${tx.fee.toFixed(2)}</span>
                    <span className="truncate max-w-[180px]">Tx: {tx.txHash}</span>
                    <span>{formatTs(tx.createdAt)}</span>
                  </div>
                  {tx.note && <div className="text-[11px] text-slate-400">{tx.note}</div>}
                </div>

                <div className="text-left sm:text-right font-mono shrink-0">
                  <div className="text-sm font-black text-white tabular-nums">
                    ${tx.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} {tx.asset}
                  </div>
                  <span className="text-[10px] text-emerald-400 uppercase">{tx.status}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
