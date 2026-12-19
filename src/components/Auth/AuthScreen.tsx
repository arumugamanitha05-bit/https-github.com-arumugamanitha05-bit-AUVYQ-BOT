import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import {
  Zap,
  Mail,
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  CheckCircle2,
  ShieldCheck,
  Clock,
  AlertTriangle,
  Ban,
  PowerOff,
  RefreshCw,
  LogOut,
  Gift,
  Globe,
  ArrowRight,
  KeyRound,
  Tag,
  CreditCard,
} from 'lucide-react';
import { FirebaseUserAccount, PlatformProgramConfig } from '../../types/trading';
import { DEFAULT_PLATFORM_CONFIG } from '../../services/platformConfigService';
import { Language } from '../../services/languageService';
import {
  registerWithEmailPassword,
  loginWithEmailPassword,
  loginWithGoogle,
  resendVerificationEmail,
  refreshEmailVerification,
  sendPasswordReset,
  logoutAccount,
  parseAuthError,
  submitAutoPayActivation,
} from '../../services/authService';

interface AuthScreenProps {
  firebaseUser: User | null;
  userAccount: FirebaseUserAccount | null;
  accountLoading: boolean;
  accountError?: string | null;
  language: Language;
  platformConfig?: PlatformProgramConfig;
  onToggleLanguage: () => void;
  onAccountSynced: (account: FirebaseUserAccount) => void;
  onRetrySync?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  firebaseUser,
  userAccount,
  accountLoading,
  accountError = null,
  language,
  platformConfig = DEFAULT_PLATFORM_CONFIG,
  onToggleLanguage,
  onAccountSynced,
  onRetrySync,
}) => {
  const cfg = platformConfig || DEFAULT_PLATFORM_CONFIG;
  const [authTab, setAuthTab] = useState<'login' | 'register'>(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('ref')) {
      return 'register';
    }
    return 'login';
  });

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [referralCode, setReferralCode] = useState(() => {
    if (typeof window !== 'undefined') {
      return (new URLSearchParams(window.location.search).get('ref') || '').toUpperCase();
    }
    return '';
  });
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isProviderDisabled, setIsProviderDisabled] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [autoPaidTxId, setAutoPaidTxId] = useState('');
  const [pendingAutoPayTxId, setPendingAutoPayTxId] = useState('');
  const [activatingAutoPay, setActivatingAutoPay] = useState(false);

  useEffect(() => {
    setErrorMsg(firebaseUser ? null : accountError || null);
    setInfoMsg(null);
    setIsProviderDisabled(false);
  }, [authTab, firebaseUser?.uid, accountError]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setIsProviderDisabled(false);

    if (!email.trim() || !password) {
      setErrorMsg('Please enter both email and password.');
      return;
    }

    setSubmitting(true);
    try {
      await loginWithEmailPassword(email, password);
    } catch (err) {
      const parsed = parseAuthError(err);
      setErrorMsg(parsed.message);
      setIsProviderDisabled(Boolean(parsed.isProviderDisabled));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setIsProviderDisabled(false);

    if (!displayName.trim()) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!email.trim()) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await registerWithEmailPassword({
        displayName,
        email,
        password,
        referredByCode: referralCode.trim() || undefined,
        autoPaidTxId: autoPaidTxId.trim() || undefined,
      });
      setInfoMsg(
        autoPaidTxId.trim()
          ? 'Registration and payment reference submitted for Admin verification. Please verify your email inbox first.'
          : 'Verification email sent! Please check your inbox and verify your email address.'
      );
    } catch (err) {
      const parsed = parseAuthError(err);
      setErrorMsg(parsed.message);
      setIsProviderDisabled(Boolean(parsed.isProviderDisabled));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAutoPayActivationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingAutoPayTxId.trim()) return;
    setActivatingAutoPay(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const updated = await submitAutoPayActivation(pendingAutoPayTxId);
      setInfoMsg('Payment TxID saved. Super Admin will verify the payment on-chain and approve your account.');
      setPendingAutoPayTxId('');
      onAccountSynced(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Payment TxID submission failed.');
    } finally {
      setActivatingAutoPay(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setIsProviderDisabled(false);
    setSubmitting(true);
    try {
      await loginWithGoogle(referralCode.trim() || undefined);
    } catch (err) {
      const parsed = parseAuthError(err);
      setErrorMsg(parsed.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim()) {
      setErrorMsg('Enter your registered email to receive a password reset link.');
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordReset(email);
      setInfoMsg(`Password reset email sent to ${email.trim()}. Check your inbox.`);
      setShowForgotPassword(false);
    } catch (err) {
      const parsed = parseAuthError(err);
      setErrorMsg(parsed.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await resendVerificationEmail();
      setInfoMsg(`Verification link re-sent to ${firebaseUser?.email}. Check your inbox or spam folder.`);
    } catch (err) {
      const parsed = parseAuthError(err);
      setErrorMsg(parsed.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckVerification = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const result = await refreshEmailVerification();
      if (!result.verified) {
        setErrorMsg('Email is not verified yet. Please click the verification link in your email inbox first.');
      } else if (result.account) {
        onAccountSynced(result.account);
      }
    } catch (err) {
      const parsed = parseAuthError(err);
      setErrorMsg(parsed.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Top Header shared across auth & gate views
  const renderTopHeader = () => (
    <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
      <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-600 via-teal-500 to-cyan-400 p-0.5 flex items-center justify-center shadow-lg shadow-emerald-500/15">
            <div className="w-full h-full bg-slate-950 rounded-[9px] flex items-center justify-center">
              <Zap className="w-4 h-4 text-emerald-400 fill-emerald-400/20" />
            </div>
          </div>
          <span className="text-lg font-extrabold tracking-tight text-white">
            AUVYQ <span className="text-emerald-400 font-mono text-sm font-semibold">BOT</span>
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleLanguage}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-bold bg-slate-900 hover:bg-slate-800 text-emerald-400 border border-slate-800 rounded-xl transition-colors"
        >
          <Globe className="w-3.5 h-3.5 text-cyan-400" />
          <span>{language === 'ta' ? 'தமிழ்' : language === 'si' ? 'සිංහල' : 'EN'}</span>
        </button>
      </div>
    </header>
  );

  // VIEW 2: Email Verification Pending Gate
  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
        {renderTopHeader()}
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-7 space-y-6">
            {/* Step Progress */}
            <div className="grid grid-cols-3 gap-2 text-[10px] font-mono">
              <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-center">
                1. Registered ✓
              </div>
              <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 font-bold text-center">
                2. Verify Email
              </div>
              <div className="p-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-500 text-center">
                3. Admin Approval
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold text-white">
                  {language === 'ta' ? 'மின்னஞ்சல் சரிபார்ப்பு தேவை' : 'Verify Your Email Address'}
                </h1>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  {language === 'ta'
                    ? `${firebaseUser.email} முகவரிக்கு சரிபார்ப்பு இணைப்பு அனுப்பப்பட்டுள்ளது. அதை கிளிக் செய்த பின் கீழே உள்ள பொத்தானை அழுத்தவும்.`
                    : `We sent a verification link to ${firebaseUser.email}. Open your inbox, click the link, and then verify your status below.`}
                </p>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-950/50 border border-red-800/70 text-red-300 text-xs">
                {errorMsg}
              </div>
            )}
            {infoMsg && (
              <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-700/60 text-emerald-300 text-xs">
                {infoMsg}
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={handleCheckVerification}
                className="w-full py-2.5 px-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-2"
              >
                <RefreshCw className={`w-4 h-4 ${submitting ? 'animate-spin' : ''}`} />
                <span>
                  {language === 'ta' ? 'சரிபார்த்து விட்டேன் — தொடரவும்' : "I've Verified — Check Status"}
                </span>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={handleResendVerification}
                className="w-full py-2.5 px-4 bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-200 font-semibold text-xs rounded-xl transition-colors flex items-center justify-center gap-2"
              >
                <Mail className="w-4 h-4 text-cyan-400" />
                <span>{language === 'ta' ? 'மின்னஞ்சலை மீண்டும் அனுப்பு' : 'Resend Verification Email'}</span>
              </button>

              <button
                type="button"
                onClick={() => logoutAccount()}
                className="w-full py-2 px-4 text-slate-400 hover:text-white text-xs font-mono flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out / Switch Account</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // VIEW 3: Account Syncing Loading State
  if (firebaseUser && firebaseUser.emailVerified && accountLoading && !userAccount) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
        {renderTopHeader()}
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-4">
            <RefreshCw className="w-7 h-7 text-emerald-400 animate-spin mx-auto" />
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-white">Verifying Account Governance & Access...</h2>
              <p className="text-xs text-slate-400 font-mono">{firebaseUser.email}</p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              {onRetrySync && (
                <button
                  type="button"
                  onClick={onRetrySync}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  Retry Sync
                </button>
              )}
              <button
                type="button"
                onClick={() => logoutAccount()}
                className="px-3 py-1.5 bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // VIEW 3B: Verified User Database Connection Retry State
  if (firebaseUser && firebaseUser.emailVerified && !userAccount && !accountLoading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
        {renderTopHeader()}
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-slate-900 border border-amber-500/40 rounded-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">Database Connection Delayed</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Signed in as <span className="text-emerald-300 font-mono">{firebaseUser.email}</span>, waiting for Cloud Firestore sync.
                </p>
              </div>
            </div>

            {accountError && (
              <div className="p-3 rounded-xl bg-red-950/50 border border-red-800/70 text-red-200 text-xs font-mono break-words">
                {accountError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              {onRetrySync && (
                <button
                  type="button"
                  onClick={onRetrySync}
                  className="flex-1 py-2.5 px-4 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-2"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Retry Database Sync</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => logoutAccount()}
                className="py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs rounded-xl transition-colors flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // VIEW 4: Moderation Gate (PENDING_APPROVAL / SUSPENDED / DEACTIVATED / BLOCKED)
  if (firebaseUser && userAccount && userAccount.accountStatus !== 'APPROVED') {
    const status = userAccount.accountStatus;
    const statusConfig = {
      PENDING_APPROVAL: {
        icon: Clock,
        border: 'border-amber-500/40',
        bgIcon: 'bg-amber-500/10 border-amber-500/30 text-amber-400',
        badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        titleEn: 'Verified — Pending Super Admin Approval',
        titleTa: 'மின்னஞ்சல் சரிபார்க்கப்பட்டது — Super Admin அனுமதிக்காக காத்திருக்கிறது',
        descEn:
          'Your account email is verified. A Super Admin must approve your account before live/demo bot trading unlocks. This screen will unlock automatically once approved.',
        descTa:
          'உங்கள் கணக்கு வெற்றிகரமாக சரிபார்க்கப்பட்டது. Super Admin Approve செய்தவுடன் Trading Dashboard தானாக திறக்கும்.',
      },
      SUSPENDED: {
        icon: AlertTriangle,
        border: 'border-orange-500/40',
        bgIcon: 'bg-orange-500/10 border-orange-500/30 text-orange-400',
        badge: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
        titleEn: 'Account Temporarily Suspended',
        titleTa: 'கணக்கு தற்காலிகமாக இடைநிறுத்தப்பட்டது (Suspended)',
        descEn: 'Your trading access has been temporarily suspended by the Super Admin.',
        descTa: 'உங்கள் கணக்கு Super Admin-ஆல் தற்காலிகமாக இடைநிறுத்தப்பட்டுள்ளது.',
      },
      DEACTIVATED: {
        icon: PowerOff,
        border: 'border-slate-700',
        bgIcon: 'bg-slate-800 border-slate-700 text-slate-300',
        badge: 'bg-slate-800 text-slate-300 border-slate-700',
        titleEn: 'Account Deactivated',
        titleTa: 'கணக்கு செயலிழக்க செய்யப்பட்டது (Deactivated)',
        descEn: 'This trader account has been deactivated by an administrator.',
        descTa: 'இந்த கணக்கு நிர்வாகியால் செயலிழக்க செய்யப்பட்டுள்ளது.',
      },
      BLOCKED: {
        icon: Ban,
        border: 'border-red-500/40',
        bgIcon: 'bg-red-500/10 border-red-500/30 text-red-400',
        badge: 'bg-red-500/15 text-red-300 border-red-500/30',
        titleEn: 'Account Permanently Blocked',
        titleTa: 'கணக்கு நிரந்தரமாக தடை செய்யப்பட்டது (Blocked)',
        descEn: 'Access for this account has been blocked by Super Admin security policy.',
        descTa: 'பாதுகாப்பு காரணங்களால் உங்கள் கணக்கு Super Admin-ஆல் தடை செய்யப்பட்டுள்ளது.',
      },
    }[status];

    const StatusIcon = statusConfig.icon;

    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
        {renderTopHeader()}
        <main className="flex-1 flex items-center justify-center p-4">
          <div className={`max-w-md w-full bg-slate-900 border ${statusConfig.border} rounded-2xl p-6 sm:p-7 space-y-5`}>
            <div className="flex items-center justify-between">
              <span className={`text-[10px] font-mono font-bold px-2.5 py-1 rounded border uppercase ${statusConfig.badge}`}>
                STATUS: {status.replace('_', ' ')}
              </span>
              <span className="text-[11px] font-mono text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Email Verified
              </span>
            </div>

            <div className="flex items-start gap-3.5">
              <div className={`w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 ${statusConfig.bgIcon}`}>
                <StatusIcon className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h1 className="text-base sm:text-lg font-extrabold text-white">
                  {language === 'ta' ? statusConfig.titleTa : statusConfig.titleEn}
                </h1>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {language === 'ta' ? statusConfig.descTa : statusConfig.descEn}
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5 text-xs font-mono">
              <div className="flex justify-between text-slate-400">
                <span>Account:</span>
                <span className="text-white">{userAccount.displayName}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Email:</span>
                <span className="text-slate-200">{userAccount.email}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Referral Code:</span>
                <span className="text-amber-400">{userAccount.referralCode}</span>
              </div>
              {userAccount.statusReason && (
                <div className="pt-2 border-t border-slate-800 text-slate-300 font-sans">
                  <span className="text-[10px] font-mono text-slate-500 block uppercase">Admin Note / Reason</span>
                  {userAccount.statusReason}
                </div>
              )}
            </div>

            {status === 'PENDING_APPROVAL' && cfg.offerActive && (
              <div className="p-4 rounded-xl bg-slate-950 border border-emerald-500/30 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-white">
                    <CreditCard className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{cfg.planName}</span>
                  </div>
                  {cfg.offerBadge && (
                    <span className="text-[10px] font-mono font-bold text-amber-300 uppercase">
                      {cfg.offerBadge}
                    </span>
                  )}
                </div>
                <div className="flex items-baseline gap-2 font-mono tabular-nums">
                  <span className="text-xl font-black text-emerald-400">
                    ${Number(cfg.offerPriceUsd).toFixed(2)}
                  </span>
                  {cfg.regularPriceUsd > cfg.offerPriceUsd && (
                    <span className="text-xs text-slate-500 line-through">
                      ${Number(cfg.regularPriceUsd).toFixed(2)}
                    </span>
                  )}
                  <span className="text-[11px] text-slate-400">/ {cfg.billingCycleLabel}</span>
                </div>
                {cfg.offerDescription && (
                  <p className="text-[11px] text-slate-300 leading-relaxed">{cfg.offerDescription}</p>
                )}
                {cfg.paymentInstructions && (
                  <div className="pt-2 border-t border-slate-800 text-[11px] text-amber-200/90 leading-relaxed">
                    <span className="font-semibold text-amber-300">
                      {language === 'ta' ? 'கட்டண வழிமுறை: ' : 'Payment Instructions: '}
                    </span>
                    {cfg.paymentInstructions}
                  </div>
                )}
                {cfg.paymentContact && (
                  <div className="text-[11px] font-mono text-cyan-300">
                    {language === 'ta' ? 'தொடர்புக்கு: ' : 'Contact Admin: '}
                    {cfg.paymentContact}
                  </div>
                )}
              </div>
            )}

            {status === 'PENDING_APPROVAL' && (
              <form onSubmit={handleAutoPayActivationSubmit} className="p-4 rounded-xl bg-slate-950 border border-emerald-500/40 space-y-3">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-emerald-400" />
                  <span>{language === 'ta' ? 'கட்டண Transaction Hash (TxID) சமர்ப்பிக்கவும்' : 'Submit Payment Transaction Hash (TxID)'}</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {language === 'ta'
                    ? 'உங்கள் USDT கட்டணத்தின் Transaction Hash (TxID)-ஐ சமர்ப்பியுங்கள். Super Admin சரிபார்த்தவுடன் உங்கள் கணக்கு Approve ஆகும்:'
                    : 'Submit your USDT payment transaction hash/ID below for Super Admin verification and account approval:'}
                </p>
                {errorMsg && (
                  <div className="p-2.5 rounded-lg bg-red-950/50 border border-red-800/70 text-red-200 text-[11px]">
                    {errorMsg}
                  </div>
                )}
                {infoMsg && (
                  <div className="p-2.5 rounded-lg bg-emerald-950/50 border border-emerald-700/60 text-emerald-300 text-[11px]">
                    {infoMsg}
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    minLength={6}
                    maxLength={100}
                    value={pendingAutoPayTxId}
                    onChange={(e) => setPendingAutoPayTxId(e.target.value)}
                    placeholder="Enter TxID / Hash..."
                    className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-emerald-300 font-mono focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={activatingAutoPay}
                    className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {activatingAutoPay ? 'Submitting...' : 'Submit TxID'}
                  </button>
                </div>
              </form>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => logoutAccount()}
                className="flex-1 py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out / Switch Account</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // VIEW 1: Login & Registration Screen
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {renderTopHeader()}

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Context Column */}
          <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 text-[11px] font-mono font-bold text-emerald-400 uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4" />
                <span>Verified Quant Access</span>
              </div>

              <h1 className="text-2xl font-extrabold text-white tracking-tight leading-snug">
                {language === 'ta'
                  ? 'AUVYQ கிரிப்டோ பாட் & வர்த்தக மையம்'
                  : 'AUVYQ Algorithmic Crypto Trading Terminal'}
              </h1>

              <p className="text-xs text-slate-400 leading-relaxed">
                {language === 'ta'
                  ? 'பாதுகாப்பான பதிவு, மின்னஞ்சல் சரிபார்ப்பு மற்றும் Super Admin அனுமதியுடன் Paper, Demo API மற்றும் Live வர்த்தக பாட்களை இயக்குங்கள்.'
                  : 'Register with referral attribution, verify your email identity, and trade across Paper, Demo API, and Live exchange modes once approved by Super Admin.'}
              </p>

              <div className="space-y-2.5 pt-2">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-start gap-2.5">
                  <Mail className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">1. Email & Identity Verification</div>
                    <div className="text-[11px] text-slate-400">
                      Instant verification via Google Sign-In or Firebase Email Verification link.
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">2. Super Admin Governance</div>
                    <div className="text-[11px] text-slate-400">
                      Real-time Approve, Suspend, Deactivate & Block lifecycle protection.
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-start gap-2.5">
                  <Gift className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">3. Verified Referral Bonus</div>
                    <div className="text-[11px] text-slate-400">
                      {cfg.referralEnabled
                        ? `Points (+${cfg.pointsPerReferral} PTS & +$${cfg.bonusUsdtPerReferral} USDT) trigger strictly upon verified registration.`
                        : 'Referral registration rewards are currently paused by Admin.'}
                    </div>
                  </div>
                </div>

                {cfg.offerActive && (
                  <div className="p-3.5 rounded-xl bg-slate-950 border border-emerald-500/35 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>{cfg.planName}</span>
                      </span>
                      {cfg.offerBadge && (
                        <span className="text-[10px] font-mono font-bold text-amber-300">
                          {cfg.offerBadge}
                        </span>
                      )}
                    </div>
                    <div className="flex items-baseline gap-2 font-mono tabular-nums">
                      <span className="text-lg font-black text-emerald-400">
                        ${Number(cfg.offerPriceUsd).toFixed(2)}
                      </span>
                      {cfg.regularPriceUsd > cfg.offerPriceUsd && (
                        <span className="text-xs text-slate-500 line-through">
                          ${Number(cfg.regularPriceUsd).toFixed(2)}
                        </span>
                      )}
                      <span className="text-[11px] text-slate-400">/ {cfg.billingCycleLabel}</span>
                    </div>
                    {cfg.offerDescription && (
                      <p className="text-[11px] text-slate-400 leading-relaxed">{cfg.offerDescription}</p>
                    )}
                    {cfg.paymentInstructions && (
                      <div className="text-[11px] text-amber-200/90 pt-1.5 border-t border-slate-800/80">
                        {cfg.paymentInstructions}
                        {cfg.paymentContact && (
                          <span className="block font-mono text-cyan-300 mt-1">
                            Contact: {cfg.paymentContact}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-500">
              <span>Paper · Demo API · Live</span>
              <span className="text-emerald-400">TLS + Firestore Rules</span>
            </div>
          </div>

          {/* Right Form Card */}
          <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-7 space-y-5">
            {/* Mode Switcher */}
            <div className="grid grid-cols-2 p-1 bg-slate-950 border border-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('login');
                  setShowForgotPassword(false);
                }}
                className={`py-2 text-xs font-bold rounded-lg transition-colors ${
                  authTab === 'login' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-white'
                }`}
              >
                {language === 'ta' ? 'உள்நுழைக (Login)' : 'Sign In (Login)'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('register');
                  setShowForgotPassword(false);
                }}
                className={`py-2 text-xs font-bold rounded-lg transition-colors ${
                  authTab === 'register' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-white'
                }`}
              >
                {language === 'ta' ? 'புதிய பதிவு (Register)' : 'Create Account (Register)'}
              </button>
            </div>

            {/* Feedback Messages */}
            {(errorMsg || (!firebaseUser && accountError)) && (
              <div className="p-3.5 rounded-xl bg-red-950/50 border border-red-800/70 text-red-200 text-xs space-y-1.5">
                <div className="font-semibold">{errorMsg || accountError}</div>
                {isProviderDisabled && (
                  <div className="text-[11px] text-amber-300 font-mono pt-1 border-t border-red-900/60">
                    Setup Tip: Open Firebase Console → Authentication → Sign-in method → Enable Email/Password, OR click "Continue with Google" below (already active!).
                  </div>
                )}
              </div>
            )}

            {infoMsg && (
              <div className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-700/60 text-emerald-300 text-xs">
                {infoMsg}
              </div>
            )}

            {/* Forgot Password Subview */}
            {showForgotPassword ? (
              <form onSubmit={handlePasswordResetSubmit} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-amber-400" />
                    <span>Reset Password</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowForgotPassword(false)}
                    className="text-xs text-slate-400 hover:text-white"
                  >
                    Back to Login
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">Registered Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="trader@example.com"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-xl transition-colors"
                >
                  {submitting ? 'Sending...' : 'Send Password Reset Link'}
                </button>
              </form>
            ) : authTab === 'login' ? (
              /* LOGIN FORM */
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">Email Address</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-slate-400">Password</label>
                    <button
                      type="button"
                      onClick={() => setShowForgotPassword(true)}
                      className="text-[11px] text-emerald-400 hover:text-emerald-300 font-mono"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-10 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-2"
                >
                  <span>{submitting ? 'Signing In...' : language === 'ta' ? 'உள்நுழைக (Sign In)' : 'Sign In to Terminal'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              /* REGISTRATION FORM */
              <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Full Name</label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Arjun Kumar"
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Email Address</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        maxLength={160}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Password</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 6 chars"
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-9 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                      >
                        {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Confirm Password</label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="flex items-center justify-between text-xs font-medium text-slate-400 mb-1">
                    <span>Referral Code (Optional)</span>
                    <span className="text-[10px] font-mono text-amber-400">
                      {cfg.referralEnabled
                        ? `+${cfg.pointsPerReferral} PTS & +$${cfg.bonusUsdtPerReferral} Bonus on Verified Signup`
                        : 'Referrals Paused'}
                    </span>
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    placeholder="e.g. AUV-78921"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-amber-300 focus:outline-none focus:border-amber-500 font-mono uppercase"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    {language === 'ta' ? 'Payment Transaction ID / Hash (விருப்பத்தேர்வு)' : 'Payment Transaction ID / Hash (Optional)'}
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={autoPaidTxId}
                    onChange={(e) => setAutoPaidTxId(e.target.value)}
                    placeholder="e.g. TRX9842109854 (USDT TRC20 / Binance Pay TxID)"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-emerald-300 font-mono focus:outline-none focus:border-emerald-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    {language === 'ta'
                      ? 'கட்டணம் செலுத்திய Transaction ID-ஐ உள்ளிட்டால் Super Admin சரிபார்ப்புக்குப் பிறகு கணக்கு Approve ஆகும்.'
                      : 'Submitting a payment transaction hash attaches it to your profile for Super Admin verification.'}
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-2"
                >
                  <span>
                    {submitting
                      ? 'Creating Account...'
                      : language === 'ta'
                      ? 'பதிவு செய்து மின்னஞ்சல் சரிபார்க்கவும்'
                      : 'Register & Send Verification Email'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

            {/* Divider & Google Sign-In */}
            {!showForgotPassword && (
              <>
                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-slate-800" />
                  <span className="mx-3 text-[10px] font-mono uppercase text-slate-500">or continue with</span>
                  <div className="flex-grow border-t border-slate-800" />
                </div>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleGoogleSignIn}
                  className="w-full py-2.5 px-4 bg-slate-950 hover:bg-slate-800 border border-slate-700 text-white font-semibold text-xs rounded-xl transition-colors flex items-center justify-center gap-2.5"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                    />
                  </svg>
                  <span>{authTab === 'register' ? 'Sign Up with Google (Instant Verify)' : 'Continue with Google'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
