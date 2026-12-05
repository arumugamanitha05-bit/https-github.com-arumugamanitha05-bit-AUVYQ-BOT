import React, { useState } from 'react';
import {
  Camera,
  Share2,
  Trash2,
  Copy,
  Check,
  TrendingUp,
  TrendingDown,
  ExternalLink,
  Sparkles,
} from 'lucide-react';
import { BotModel, CryptoTicker, Mode } from '../../types/trading';
import { Language } from '../../services/languageService';
import {
  capturePerformanceSnapshot,
  deletePerformanceSnapshot,
  loadPerformanceSnapshots,
  PerformanceSnapshot,
} from '../../services/snapshotService';

interface PerformanceSnapshotsSectionProps {
  language: Language;
  mode: Mode;
  tickers: CryptoTicker[];
  bots: BotModel[];
  totalEquity: number;
  onShowToast: (msg: string) => void;
}

export const PerformanceSnapshotsSection: React.FC<PerformanceSnapshotsSectionProps> = ({
  language,
  mode,
  tickers,
  bots,
  totalEquity,
  onShowToast,
}) => {
  const [snapshots, setSnapshots] = useState<PerformanceSnapshot[]>(() =>
    loadPerformanceSnapshots()
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeShareModal, setActiveShareModal] = useState<PerformanceSnapshot | null>(null);

  const activeTicker = tickers[0] || { symbol: 'BTC/USDT', price: 95000, change24h: 2.5 };

  const totalPnL = bots.reduce((sum, b) => sum + Number(b.totalPnL || 0), 0);
  const totalWins = bots.reduce((sum, b) => sum + Number(b.winCount || 0), 0);
  const totalLosses = bots.reduce((sum, b) => sum + Number(b.lossCount || 0), 0);
  const totalTrades = totalWins + totalLosses;
  const winRate = totalTrades > 0 ? Math.round((totalWins / totalTrades) * 100) : 0;
  const runningBots = bots.filter((b) => b.status === 'RUNNING').length;

  const handleCaptureNow = () => {
    const res = capturePerformanceSnapshot(snapshots, {
      mode,
      symbol: activeTicker.symbol,
      price: activeTicker.price,
      change24h: activeTicker.change24h,
      totalEquity,
      activeBotsCount: runningBots,
      totalPnL,
      winRate,
      tradesCount: totalTrades,
      summaryNote: `${mode} mode snapshot · ${bots.length} bots configured`,
    });

    if (!res.ok) {
      onShowToast(`❌ ${res.error || 'Failed to capture snapshot'}`);
      return;
    }

    setSnapshots(res.snapshots);
    onShowToast(
      language === 'ta'
        ? `📸 Chart & Bot Status Snapshot சேமிக்கப்பட்டது! (${activeTicker.symbol})`
        : `📸 Chart & Bot Status snapshot saved to history successfully!`
    );
  };

  const handleDelete = (id: string) => {
    const next = deletePerformanceSnapshot(snapshots, id);
    setSnapshots(next);
    onShowToast(language === 'ta' ? 'Snapshot நீக்கப்பட்டது' : 'Snapshot deleted from history.');
  };

  const generateShareText = (snap: PerformanceSnapshot) => {
    const pnlSign = snap.totalPnL >= 0 ? '+' : '';
    const chgSign = snap.change24h >= 0 ? '+' : '';
    return (
      `🚀 AUVYQ Trading Performance Snapshot (${snap.mode})\n` +
      `📊 Symbol: ${snap.symbol} @ $${snap.price.toLocaleString()} (${chgSign}${snap.change24h}%)\n` +
      `💰 Equity: $${snap.totalEquity.toLocaleString()} USDT\n` +
      `📈 Net PnL: ${pnlSign}$${snap.totalPnL.toFixed(2)} USDT\n` +
      `🎯 Win Rate: ${snap.winRate}% (${snap.tradesCount} trades, ${snap.activeBotsCount} active bots)\n` +
      `🕒 Captured: ${snap.timestamp}\n` +
      `🔗 Try AUVYQ Trading Bot Hub!`
    );
  };

  const handleCopyText = async (snap: PerformanceSnapshot) => {
    const text = generateShareText(snap);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(snap.id);
      onShowToast(language === 'ta' ? 'Clipboard-ல் நகலெடுக்கப்பட்டது!' : 'Snapshot copied to clipboard!');
      setTimeout(() => setCopiedId(null), 2500);
    } catch {
      onShowToast('Failed to copy to clipboard.');
    }
  };

  const getWhatsAppUrl = (snap: PerformanceSnapshot) =>
    `https://api.whatsapp.com/send?text=${encodeURIComponent(generateShareText(snap))}`;

  const getTelegramUrl = (snap: PerformanceSnapshot) =>
    `https://t.me/share/url?url=${encodeURIComponent(window.location.href)}&text=${encodeURIComponent(
      generateShareText(snap)
    )}`;

  const getTwitterUrl = (snap: PerformanceSnapshot) =>
    `https://twitter.com/intent/tweet?text=${encodeURIComponent(generateShareText(snap))}`;

  return (
    <div className="space-y-6">
      {/* Header Banner with Capture CTA */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-cyan-400 font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{language === 'ta' ? 'செயல்திறன் கண்காணிப்பு' : 'Performance Tracking Vault'}</span>
          </div>
          <h2 className="text-lg font-bold text-white">
            {language === 'ta' ? 'Chart & Bot Status Snapshots' : 'Chart & Bot Status Snapshots'}
          </h2>
          <p className="text-xs text-slate-400">
            {language === 'ta'
              ? 'தற்போதைய சந்தை விலை, ஈக்விட்டி மற்றும் பாட் நிலையை Snapshot-ஆக சேமித்து எங்கும் பகிரலாம்.'
              : 'Capture and save point-in-time snapshots of your chart price, bot execution metrics, and equity for review or social sharing.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleCaptureNow}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold whitespace-nowrap shadow-lg shadow-cyan-950/40 transition-all cursor-pointer active:scale-95"
        >
          <Camera className="w-4 h-4" />
          <span>{language === 'ta' ? '📸 Snapshot இப்போது எடு' : 'Capture Snapshot Now'}</span>
        </button>
      </div>

      {/* Snapshots Grid */}
      {snapshots.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center space-y-3">
          <Camera className="w-10 h-10 text-slate-600 mx-auto" />
          <div className="text-sm font-bold text-white">
            {language === 'ta' ? 'சேமிக்கப்பட்ட Snapshots இல்லை' : 'No performance snapshots saved yet'}
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {language === 'ta'
              ? 'மேலே உள்ள "Capture Snapshot Now" பட்டனை அழுத்தி உங்கள் முதல் வர்த்தக நிலையை சேமிக்கவும்.'
              : 'Click "Capture Snapshot Now" above to record your live chart price, win rate, and bot PnL.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {snapshots.map((snap) => {
            const isProfit = snap.totalPnL >= 0;
            const isChgProfit = snap.change24h >= 0;
            return (
              <div
                key={snap.id}
                className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono text-slate-400">
                    <span className="text-cyan-400 font-semibold">{snap.mode} MODE</span>
                    <span>{snap.timestamp}</span>
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-base font-extrabold text-white">{snap.symbol}</div>
                      <div className="text-xs font-mono text-slate-300">
                        ${snap.price.toLocaleString()} ({isChgProfit ? '+' : ''}{snap.change24h}%)
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-mono text-slate-400">Net PnL</div>
                      <div
                        className={`text-sm font-bold font-mono tabular-nums ${
                          isProfit ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {isProfit ? '+' : ''}${snap.totalPnL.toFixed(2)}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800 text-[11px] font-mono">
                    <div className="bg-slate-950 p-2 rounded-lg text-center">
                      <div className="text-slate-400">Equity</div>
                      <div className="font-bold text-white mt-0.5">${Math.round(snap.totalEquity).toLocaleString()}</div>
                    </div>
                    <div className="bg-slate-950 p-2 rounded-lg text-center">
                      <div className="text-slate-400">Win Rate</div>
                      <div className="font-bold text-cyan-300 mt-0.5">{snap.winRate}%</div>
                    </div>
                    <div className="bg-slate-950 p-2 rounded-lg text-center">
                      <div className="text-slate-400">Active Bots</div>
                      <div className="font-bold text-emerald-400 mt-0.5">{snap.activeBotsCount}</div>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveShareModal(snap)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 text-xs font-bold cursor-pointer transition-colors"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>{language === 'ta' ? 'பகிர் (Share)' : 'Share Options'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(snap.id)}
                    aria-label="Delete snapshot"
                    className="p-2 rounded-lg bg-slate-950 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 border border-slate-800 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Share Options & Feedback Modal */}
      {activeShareModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-mono text-cyan-400 font-semibold">
                  {language === 'ta' ? 'சமூகப் பகிர்வு விருப்பங்கள்' : 'Social Share Options'}
                </div>
                <h3 className="text-lg font-bold text-white">
                  {language === 'ta' ? 'Performance Snapshot பகிர்க' : 'Share Performance Snapshot'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveShareModal(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Preview Card */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2 font-mono text-xs text-slate-200 whitespace-pre-wrap">
              {generateShareText(activeShareModal)}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleCopyText(activeShareModal)}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer transition-colors"
              >
                {copiedId === activeShareModal.id ? (
                  <Check className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Copy className="w-4 h-4 text-cyan-400" />
                )}
                <span>
                  {copiedId === activeShareModal.id
                    ? language === 'ta'
                      ? 'நகலெடுக்கப்பட்டது!'
                      : 'Copied!'
                    : language === 'ta'
                    ? 'Clipboard-ல் நகலெடு'
                    : 'Copy Share Text'}
                </span>
              </button>

              <a
                href={getWhatsAppUrl(activeShareModal)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-colors text-center"
              >
                <span>WhatsApp</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              <a
                href={getTelegramUrl(activeShareModal)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer transition-colors text-center"
              >
                <span>Telegram</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              <a
                href={getTwitterUrl(activeShareModal)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer transition-colors text-center"
              >
                <span>X / Twitter</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setActiveShareModal(null)}
                className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
              >
                {language === 'ta' ? 'மூடு' : 'Done'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
