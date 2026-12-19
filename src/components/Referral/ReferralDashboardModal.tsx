import React, { useState } from 'react';
import { 
  X, 
  Gift, 
  Users, 
  Copy, 
  Check, 
  Share2, 
  Sparkles, 
  Trophy, 
  ArrowRight, 
  Wallet, 
  Plus, 
  Zap, 
  Send, 
  CheckCircle2,
  Award
} from 'lucide-react';
import { UserProfile, ReferralRecord, PlatformProgramConfig } from '../../types/trading';
import { DEFAULT_PLATFORM_CONFIG } from '../../services/platformConfigService';
import { Language, t } from '../../services/languageService';
import { openSafeExternalUrl } from '../../utils/safeUrl';

interface ReferralDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: UserProfile;
  language?: Language;
  platformConfig?: PlatformProgramConfig;
  onUpdateProfile: (updated: Partial<UserProfile>) => void;
}

export const ReferralDashboardModal: React.FC<ReferralDashboardModalProps> = ({
  isOpen,
  onClose,
  profile,
  language = 'en',
  platformConfig = DEFAULT_PLATFORM_CONFIG,
  onUpdateProfile,
}) => {
  const cfg = platformConfig || DEFAULT_PLATFORM_CONFIG;
  const ptsPerRef = cfg.pointsPerReferral;
  const usdtPerRef = cfg.bonusUsdtPerReferral;
  const redeemCost = Math.max(50, cfg.redeemPointsCost);
  const redeemUsdt = Math.max(1, cfg.redeemBonusUsdt);

  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [claimSuccessMsg, setClaimSuccessMsg] = useState<string | null>(null);
  const [claimErrorMsg, setClaimErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const referralCode = profile.referralCode || 'AUV-78921';
  const referralPoints = profile.referralPoints !== undefined ? profile.referralPoints : 750;
  const referredCount = profile.totalReferredUsers !== undefined ? profile.totalReferredUsers : 3;
  const earningsUsdt = profile.referralEarningsUsdt !== undefined ? profile.referralEarningsUsdt : 75.0;
  const referralsList: ReferralRecord[] = profile.referralsList || [
    {
      id: 'ref_101',
      friendName: 'Karthik Raja',
      friendEmail: 'karthik.r@gmail.com',
      status: 'ACTIVE_TRADER',
      joinedDate: '2026-11-02',
      pointsEarned: 250,
      bonusUsdtEarned: 25.0
    },
    {
      id: 'ref_102',
      friendName: 'Senthil Kumar',
      friendEmail: 'senthil.k@yahoo.com',
      status: 'ACTIVE_TRADER',
      joinedDate: '2026-11-05',
      pointsEarned: 250,
      bonusUsdtEarned: 25.0
    },
    {
      id: 'ref_103',
      friendName: 'Anitha V.',
      friendEmail: 'anitha.v@outlook.com',
      status: 'REGISTERED',
      joinedDate: '2026-11-09',
      pointsEarned: 250,
      bonusUsdtEarned: 25.0
    }
  ];

  const inviteLink = `${typeof window !== 'undefined' ? window.location.origin : 'https://auvyq.app'}?ref=${referralCode}`;
  const shareText = `🤖 Join me on AUVYQ Crypto Trading Bot! Use my referral code ${referralCode} to get +$${usdtPerRef} USDT Trading Balance & ${ptsPerRef} Bonus Points!`;

  const handleShareWhatsApp = () => {
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText + '\n\n' + inviteLink)}`;
    openSafeExternalUrl(url);
  };

  const handleShareTelegram = () => {
    const url = `https://t.me/share/url?url=${encodeURIComponent(inviteLink)}&text=${encodeURIComponent(shareText)}`;
    openSafeExternalUrl(url);
  };

  const handleShareFacebook = () => {
    const url = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(inviteLink)}`;
    openSafeExternalUrl(url);
  };

  const handleShareTwitter = () => {
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(inviteLink)}`;
    openSafeExternalUrl(url);
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'AUVYQ Trading Bot Referral',
          text: shareText,
          url: inviteLink,
        });
      } catch (e) {
        // user closed share dialog
      }
    } else {
      handleCopyLink();
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(inviteLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(referralCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // Redeem configured Points for USDT Paper Balance
  const handleRedeemPoints = () => {
    setClaimErrorMsg(null);
    if (referralPoints < redeemCost) {
      setClaimErrorMsg(
        `You need at least ${redeemCost} referral points to redeem a $${redeemUsdt} USDT Paper Balance Bonus.`
      );
      setTimeout(() => setClaimErrorMsg(null), 4000);
      return;
    }

    const updatedPoints = referralPoints - redeemCost;
    const updatedBalance = profile.paperBalance + redeemUsdt;

    onUpdateProfile({
      referralPoints: updatedPoints,
      paperBalance: updatedBalance
    });

    setClaimSuccessMsg(
      `🎉 Successfully redeemed ${redeemCost} Points for +$${redeemUsdt.toFixed(2)} USDT Paper Balance!`
    );
    setTimeout(() => setClaimSuccessMsg(null), 4000);
  };

  // Simulate Referring a New Friend
  const handleSimulateNewReferral = () => {
    const friendNames = ['Priya Sundaram', 'Dinesh Mohan', 'Ramesh Kannan', 'Lakshmi Priya', 'Kavitha R.'];
    const randomName = friendNames[Math.floor(Math.random() * friendNames.length)];
    const randomEmail = `${randomName.toLowerCase().replace(/\s+/g, '.')}@gmail.com`;

    const newRef: ReferralRecord = {
      id: 'ref_' + Math.random().toString(36).substring(2, 7),
      friendName: randomName,
      friendEmail: randomEmail,
      status: 'ACTIVE_TRADER',
      joinedDate: new Date().toISOString().split('T')[0],
      pointsEarned: ptsPerRef,
      bonusUsdtEarned: usdtPerRef,
    };

    const updatedList = [newRef, ...referralsList];
    const updatedPoints = referralPoints + ptsPerRef;
    const updatedCount = referredCount + 1;
    const updatedEarnings = earningsUsdt + usdtPerRef;
    const updatedBalance = profile.paperBalance + usdtPerRef;

    onUpdateProfile({
      referralPoints: updatedPoints,
      totalReferredUsers: updatedCount,
      referralEarningsUsdt: updatedEarnings,
      paperBalance: updatedBalance,
      referralsList: updatedList
    });

    setClaimSuccessMsg(
      `🎉 ${randomName} accepted your referral! Earned +${ptsPerRef} Points & +$${usdtPerRef} USDT Bonus!`
    );
    setTimeout(() => setClaimSuccessMsg(null), 4000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div 
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 font-bold text-lg">
              🎁
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold text-white">Referral Points & Rewards Program</h3>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  {cfg.referralEnabled ? `EARN $${usdtPerRef} / FRIEND` : 'PAUSED'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {cfg.referralPromoText ||
                  `Invite friends to AUVYQ, earn +${ptsPerRef} points & $${usdtPerRef} USDT trading balance per referral`}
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

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">

          {/* Success / Error Toast */}
          {claimSuccessMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-950/90 border border-emerald-500/70 text-emerald-300 text-xs font-mono flex items-center gap-2 animate-fadeIn shadow-lg">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="font-semibold">{claimSuccessMsg}</span>
            </div>
          )}
          {claimErrorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-950/90 border border-rose-500/70 text-rose-200 text-xs font-mono">
              {claimErrorMsg}
            </div>
          )}

          {/* Critical Rule Notice: Points granted ONLY upon registration */}
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-start gap-2.5">
            <span className="text-base leading-none mt-0.5">⚠️</span>
            <div className="space-y-1">
              <div className="font-bold text-amber-200 uppercase tracking-wide text-[11px] font-mono">
                {t('registrationRuleTitle', language)}
              </div>
              <p className="text-amber-300/90 leading-relaxed text-[11px]">
                {t('registrationRuleDesc', language)}
              </p>
              <div className="text-[10px] text-amber-400/80 font-mono">
                {t('registrationRuleBullet', language)}
              </div>
            </div>
          </div>

          {/* KPI Metrics Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 bg-slate-950/80 border border-slate-800 rounded-xl space-y-1">
              <span className="text-[10px] text-slate-400 font-mono block uppercase">Referral Points</span>
              <div className="text-lg font-black text-amber-400 font-mono tabular-nums flex items-center gap-1">
                <span>{referralPoints.toLocaleString()}</span>
                <span className="text-xs font-normal text-amber-300/80">PTS</span>
              </div>
              <span className="text-[10px] text-slate-500 font-mono block">+{ptsPerRef} PTS per invite</span>
            </div>

            <div className="p-3.5 bg-slate-950/80 border border-slate-800 rounded-xl space-y-1">
              <span className="text-[10px] text-slate-400 font-mono block uppercase">Referred Friends</span>
              <div className="text-lg font-black text-cyan-400 font-mono tabular-nums">
                {referredCount} <span className="text-xs font-normal text-cyan-300/80">Friends</span>
              </div>
              <span className="text-[10px] text-slate-500 font-mono block">Registered Users</span>
            </div>

            <div className="p-3.5 bg-slate-950/80 border border-slate-800 rounded-xl space-y-1">
              <span className="text-[10px] text-slate-400 font-mono block uppercase">USDT Bonus Earned</span>
              <div className="text-lg font-black text-emerald-400 font-mono tabular-nums">
                ${earningsUsdt.toFixed(2)}
              </div>
              <span className="text-[10px] text-slate-500 font-mono block">Credited to Balance</span>
            </div>

            <div className="p-3.5 bg-slate-950/80 border border-slate-800 rounded-xl space-y-1">
              <span className="text-[10px] text-slate-400 font-mono block uppercase">Reward Tier</span>
              <div className="text-sm font-black text-purple-400 font-mono flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5 text-purple-400" />
                <span>Silver Quant</span>
              </div>
              <span className="text-[10px] text-slate-500 font-mono block">Tier 2 Active</span>
            </div>
          </div>

          {/* Share Referral Link & 1-Click Social Media Sharing */}
          <div className="p-4 bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 border border-slate-800 rounded-xl space-y-3.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <Share2 className="w-4 h-4 text-emerald-400" />
                <span>Your Personal Referral Invite Link</span>
              </h4>
              <span className="text-[10px] font-mono text-slate-400">Code: <strong className="text-amber-400">{referralCode}</strong></span>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={inviteLink}
                className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-300 focus:outline-none select-all"
              />
              <button
                onClick={handleCopyLink}
                className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-xl transition-all flex items-center gap-1.5 shrink-0 shadow-md shadow-emerald-950/50"
              >
                {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedLink ? 'Copied!' : 'Copy Link'}</span>
              </button>
            </div>

            {/* Direct 1-Click Social Media Share Buttons */}
            <div className="space-y-2 pt-2 border-t border-slate-800/80">
              <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider block">
                Share Instantly on Social Media / Chat App 🚀
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {/* WhatsApp */}
                <button
                  onClick={handleShareWhatsApp}
                  className="px-3 py-2.5 bg-[#25D366]/10 hover:bg-[#25D366]/20 text-[#25D366] border border-[#25D366]/30 rounded-xl text-xs font-bold font-mono transition-all flex items-center justify-center gap-2 group shadow-sm hover:scale-[1.02]"
                >
                  <svg className="w-4 h-4 fill-current group-hover:scale-110 transition-transform" viewBox="0 0 24 24">
                    <path d="M12.012 2c-5.506 0-9.989 4.478-9.99 9.984 0 1.762.459 3.48 1.332 5.001L2 22l5.129-1.341a9.96 9.96 0 004.881 1.28h.005c5.507 0 9.99-4.479 9.991-9.985C22.007 6.478 17.52 2 12.012 2zm0 16.483h-.004a8.28 8.28 0 01-4.223-1.157l-.303-.18-3.137.821.836-3.056-.197-.314a8.27 8.27 0 01-1.267-4.41c.001-4.568 3.717-8.285 8.285-8.285 4.562 0 8.278 3.715 8.279 8.283 0 4.568-3.717 8.285-8.271 8.297z"/>
                  </svg>
                  <span>WhatsApp</span>
                </button>

                {/* Telegram */}
                <button
                  onClick={handleShareTelegram}
                  className="px-3 py-2.5 bg-[#229ED9]/10 hover:bg-[#229ED9]/20 text-[#229ED9] border border-[#229ED9]/30 rounded-xl text-xs font-bold font-mono transition-all flex items-center justify-center gap-2 group shadow-sm hover:scale-[1.02]"
                >
                  <svg className="w-4 h-4 fill-current group-hover:scale-110 transition-transform" viewBox="0 0 24 24">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z"/>
                  </svg>
                  <span>Telegram</span>
                </button>

                {/* Facebook */}
                <button
                  onClick={handleShareFacebook}
                  className="px-3 py-2.5 bg-[#1877F2]/10 hover:bg-[#1877F2]/20 text-[#1877F2] border border-[#1877F2]/30 rounded-xl text-xs font-bold font-mono transition-all flex items-center justify-center gap-2 group shadow-sm hover:scale-[1.02]"
                >
                  <svg className="w-4 h-4 fill-current group-hover:scale-110 transition-transform" viewBox="0 0 24 24">
                    <path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.99 3.66 9.12 8.44 9.88v-6.99H7.9v-2.89h2.54V9.8c0-2.51 1.49-3.89 3.78-3.89 1.09 0 2.23.19 2.23.19v2.47h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.44 2.89h-2.34v6.99C18.34 21.12 22 16.99 22 12z"/>
                  </svg>
                  <span>Facebook</span>
                </button>

                {/* Twitter / X or Native Web Share */}
                <button
                  onClick={handleShareTwitter}
                  className="px-3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold font-mono transition-all flex items-center justify-center gap-2 group shadow-sm hover:scale-[1.02]"
                >
                  <svg className="w-3.5 h-3.5 fill-current group-hover:scale-110 transition-transform" viewBox="0 0 24 24">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                  </svg>
                  <span>Twitter / X</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-xs">
              <div className="flex items-center gap-2">
                <button
                  onClick={handleCopyCode}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-mono rounded-lg transition-colors flex items-center gap-1"
                >
                  {copiedCode ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>Copy Code: {referralCode}</span>
                </button>

                <button
                  onClick={handleNativeShare}
                  className="px-2.5 py-1 bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 text-[11px] font-mono rounded-lg transition-colors flex items-center gap-1 border border-purple-500/30"
                >
                  <Share2 className="w-3 h-3 text-purple-400" />
                  <span>More Share</span>
                </button>
              </div>

              <button
                onClick={handleSimulateNewReferral}
                disabled={!cfg.referralEnabled}
                className="px-3 py-1 bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 text-amber-300 border border-amber-500/40 text-[11px] font-mono font-bold rounded-lg transition-all flex items-center gap-1.5 ml-auto"
                title={`Test referring a new friend to earn +${ptsPerRef} PTS`}
              >
                <Zap className="w-3.5 h-3.5 fill-current" />
                <span>Simulate Test Referral (+{ptsPerRef} PTS)</span>
              </button>
            </div>
          </div>

          {/* Points Redemption / Claim Rewards Box */}
          <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-400" />
                <h4 className="text-xs font-bold text-white uppercase tracking-wider">Redeem Referral Points for Balance</h4>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                Rate: {redeemCost} PTS = +${redeemUsdt} USDT
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-slate-900 border border-slate-800 rounded-lg">
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-white block">Redeem {redeemCost} Referral Points</span>
                <span className="text-[11px] text-slate-400 block">
                  Adds +${redeemUsdt.toFixed(2)} USDT directly to your paper trading demo balance
                </span>
              </div>

              <button
                onClick={handleRedeemPoints}
                disabled={referralPoints < redeemCost}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:hover:bg-amber-500 text-slate-950 font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 shrink-0 shadow-md"
              >
                <Gift className="w-4 h-4" />
                <span>Claim +${redeemUsdt} USDT Bonus</span>
              </button>
            </div>
          </div>

          {/* Referred Friends History List */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Users className="w-4 h-4 text-cyan-400" />
              <span>Referred Friends History ({referralsList.length})</span>
            </h4>

            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {referralsList.map((ref) => (
                <div key={ref.id} className="p-3 bg-slate-950/80 border border-slate-800 rounded-xl flex items-center justify-between text-xs font-mono">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white font-sans">{ref.friendName}</span>
                      <span className="px-1.5 py-0.2 bg-emerald-950 text-emerald-400 text-[9px] rounded border border-emerald-800 uppercase font-bold">
                        {ref.status}
                      </span>
                    </div>
                    <span className="text-slate-500 text-[10px] block">{ref.friendEmail} · Joined {ref.joinedDate}</span>
                  </div>

                  <div className="text-right">
                    <span className="text-amber-400 font-bold block">+{ref.pointsEarned} PTS</span>
                    <span className="text-emerald-400 text-[10px] block">+${ref.bonusUsdtEarned.toFixed(2)} USDT</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Unlimited Referral Bonus Rewards</span>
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
