import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Search,
  CheckCircle2,
  PauseCircle,
  PowerOff,
  Ban,
  Users,
  Clock,
  ShieldAlert,
  History,
  UserCheck,
  Download,
  Eye,
  X,
  Copy,
  RefreshCw,
  Bot,
  Wallet,
  ArrowLeftRight,
  Gift,
  Save,
  AlertTriangle,
  Tag,
  CreditCard,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  AccountStatus,
  AdminAuditLogRecord,
  EmailRegistrationLockRecord,
  FirebaseUserAccount,
  PlatformProgramConfig,
} from '../../types/trading';
import {
  DEFAULT_PLATFORM_CONFIG,
  PLATFORM_CONFIG_BOUNDS,
  savePlatformConfig,
} from '../../services/platformConfigService';
import {
  evaluateEmailApprovalEligibility,
  moderateUserAccount,
  normalizeEmailAddress,
  promoteUserRole,
  deleteUserAccount,
} from '../../services/authService';
import {
  AdminInspectedUserDetails,
  adminUpdateUserBalances,
  buildAdminUsersCsv,
  fetchUserFullDetailsForAdmin,
} from '../../services/adminUserDetailsService';
import { Language } from '../../services/languageService';

interface SuperAdminPanelProps {
  currentAdmin: FirebaseUserAccount;
  users: FirebaseUserAccount[];
  emailLocks?: EmailRegistrationLockRecord[];
  auditLogs: AdminAuditLogRecord[];
  platformConfig?: PlatformProgramConfig;
  initialWorkspaceTab?: AdminWorkspaceTab;
  language?: Language;
  onNotify: (msg: string) => void;
}

type AdminWorkspaceTab = 'USERS' | 'OFFERS_REFERRALS';
type StatusFilter = 'ALL' | AccountStatus;
type RoleFilter = 'ALL' | 'USER' | 'SUPER_ADMIN';
type InspectorTab = 'OVERVIEW' | 'BOTS' | 'ORDERS' | 'WALLETS' | 'AUDIT';

const PRESET_REASONS: Record<'APPROVED' | 'SUSPENDED' | 'DEACTIVATED' | 'BLOCKED', string[]> = {
  APPROVED: ['Verified trader identity approved', 'Reactivated after review'],
  SUSPENDED: ['Temporary risk review', 'Suspicious API activity', 'Manual compliance check'],
  DEACTIVATED: ['User requested deactivation', 'Inactive account cleanup'],
  BLOCKED: ['Policy violation', 'Fraudulent referral activity', 'Permanent security block'],
};

export const SuperAdminPanel: React.FC<SuperAdminPanelProps> = ({
  currentAdmin,
  users,
  emailLocks = [],
  auditLogs,
  platformConfig = DEFAULT_PLATFORM_CONFIG,
  initialWorkspaceTab = 'USERS',
  language = 'en',
  onNotify,
}) => {
  const isTa = language === 'ta';
  const [adminWorkspaceTab, setAdminWorkspaceTab] = useState<AdminWorkspaceTab>(initialWorkspaceTab);

  useEffect(() => {
    setAdminWorkspaceTab(initialWorkspaceTab);
  }, [initialWorkspaceTab]);
  const [configDraft, setConfigDraft] = useState<PlatformProgramConfig>(
    () => platformConfig || DEFAULT_PLATFORM_CONFIG
  );
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    setConfigDraft(platformConfig || DEFAULT_PLATFORM_CONFIG);
  }, [platformConfig?.updatedAtIso, platformConfig?.pointsPerReferral, platformConfig?.offerPriceUsd]);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<{
    user: FirebaseUserAccount;
    action: 'APPROVED' | 'SUSPENDED' | 'DEACTIVATED' | 'BLOCKED';
    reason: string;
  } | null>(null);
  const [pendingDeleteUser, setPendingDeleteUser] = useState<{
    user: FirebaseUserAccount;
    reason: string;
    releaseEmailLock: boolean;
  } | null>(null);

  // User Details Inspector state
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('OVERVIEW');
  const [inspectedDetails, setInspectedDetails] = useState<AdminInspectedUserDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  // Admin balance edit state
  const [editPaper, setEditPaper] = useState('');
  const [editDemo, setEditDemo] = useState('');
  const [editLive, setEditLive] = useState('');
  const [editPoints, setEditPoints] = useState('');
  const [savingBalances, setSavingBalances] = useState(false);

  const selectedUser = useMemo(
    () => users.find((u) => u.uid === selectedUid) || null,
    [users, selectedUid]
  );

  // Sync balance inputs whenever selectedUser changes
  useEffect(() => {
    if (!selectedUser) return;
    setEditPaper(String(Number(selectedUser.paperBalance || 0).toFixed(2)));
    setEditDemo(String(Number(selectedUser.demoBalance || 0).toFixed(2)));
    setEditLive(String(Number(selectedUser.liveBalance || 0).toFixed(2)));
    setEditPoints(String(Math.round(Number(selectedUser.referralPoints || 0))));
  }, [
    selectedUser?.uid,
    selectedUser?.paperBalance,
    selectedUser?.demoBalance,
    selectedUser?.liveBalance,
    selectedUser?.referralPoints,
  ]);

  const loadUserDetails = useCallback(async (uid: string) => {
    setDetailsLoading(true);
    setDetailsError(null);
    try {
      const details = await fetchUserFullDetailsForAdmin(uid);
      setInspectedDetails(details);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load user details.';
      setDetailsError(msg);
      setInspectedDetails(null);
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedUid) {
      setInspectedDetails(null);
      setDetailsError(null);
      return;
    }
    void loadUserDetails(selectedUid);
  }, [selectedUid, loadUserDetails]);

  const summary = useMemo(() => {
    const map = {
      ALL: users.length,
      PENDING_APPROVAL: 0,
      APPROVED: 0,
      SUSPENDED: 0,
      DEACTIVATED: 0,
      BLOCKED: 0,
      TOTAL_PAPER: 0,
      TOTAL_LIVE: 0,
      TOTAL_POINTS: 0,
    };
    users.forEach((u) => {
      if (map[u.accountStatus] !== undefined) {
        map[u.accountStatus] += 1;
      }
      map.TOTAL_PAPER += Number(u.paperBalance || 0);
      map.TOTAL_LIVE += Number(u.liveBalance || 0);
      map.TOTAL_POINTS += Number(u.referralPoints || 0);
    });
    return map;
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter !== 'ALL' && u.accountStatus !== statusFilter) return false;
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q) ||
        u.referralCode.toLowerCase().includes(q) ||
        (u.referredByCode || '').toLowerCase().includes(q)
      );
    });
  }, [users, statusFilter, roleFilter, searchTerm]);

  const userAuditLogs = useMemo(() => {
    if (!selectedUser) return [];
    return auditLogs.filter(
      (log) =>
        log.targetUid === selectedUser.uid ||
        log.targetEmail.toLowerCase() === selectedUser.email.toLowerCase()
    );
  }, [auditLogs, selectedUser]);

  const emailApprovalMap = useMemo(
    () => evaluateEmailApprovalEligibility(users, emailLocks),
    [users, emailLocks]
  );

  const selectedUserDecision = selectedUser ? emailApprovalMap[selectedUser.uid] : undefined;

  const executeModeration = async (
    targetUser: FirebaseUserAccount,
    action: 'APPROVED' | 'SUSPENDED' | 'DEACTIVATED' | 'BLOCKED',
    reason: string
  ) => {
    if (action === 'APPROVED') {
      const decision = emailApprovalMap[targetUser.uid];
      if (decision && !decision.allowedToApprove) {
        onNotify(`⚠️ ${isTa ? decision.blockReasonTa : decision.blockReasonEn}`);
        return;
      }
    }

    setBusyUid(targetUser.uid);
    try {
      await moderateUserAccount({
        actor: currentAdmin,
        targetUser,
        action,
        reason,
        allUsers: users,
      });
      setPendingAction(null);
      onNotify(`✅ ${targetUser.displayName} (${targetUser.email}) -> ${action}`);
    } catch (err) {
      onNotify(`❌ Action failed: ${err instanceof Error ? err.message : 'Permission denied'}`);
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleAdminRole = async (targetUser: FirebaseUserAccount) => {
    if (targetUser.uid === currentAdmin.uid) return;
    const nextRole = targetUser.role === 'SUPER_ADMIN' ? 'USER' : 'SUPER_ADMIN';
    setBusyUid(targetUser.uid);
    try {
      await promoteUserRole({
        actor: currentAdmin,
        targetUser,
        nextRole,
      });
      onNotify(`🛡️ Updated ${targetUser.displayName} role to ${nextRole}`);
    } catch (err) {
      onNotify(`❌ Role update failed: ${err instanceof Error ? err.message : 'Permission denied'}`);
    } finally {
      setBusyUid(null);
    }
  };

  const requestDeleteUser = (targetUser: FirebaseUserAccount) => {
    if (targetUser.uid === currentAdmin.uid) return;
    setPendingDeleteUser({
      user: targetUser,
      reason: 'Account deleted permanently by Super Admin',
      releaseEmailLock: false,
    });
  };

  const confirmDeleteUser = async () => {
    if (!pendingDeleteUser) return;
    const { user: targetUser, reason, releaseEmailLock } = pendingDeleteUser;
    if (targetUser.uid === currentAdmin.uid) {
      setPendingDeleteUser(null);
      return;
    }
    const targetNormEmail = normalizeEmailAddress(targetUser.email);
    const remainingSameEmailUsers = users.filter(
      (u) => u.uid !== targetUser.uid && normalizeEmailAddress(u.email) === targetNormEmail
    );
    setBusyUid(targetUser.uid);
    try {
      await deleteUserAccount({
        actor: currentAdmin,
        targetUser,
        reason: reason.trim() || 'Account deleted permanently by Super Admin',
        remainingSameEmailUsers,
        releaseEmailLock,
      });
      if (selectedUid === targetUser.uid) {
        setSelectedUid(null);
      }
      setPendingDeleteUser(null);
      onNotify(
        isTa
          ? `🗑️ பயனர் ${targetUser.email} நிரந்தரமாக நீக்கப்பட்டார்.`
          : `🗑️ User ${targetUser.email} deleted permanently.`
      );
    } catch (err) {
      onNotify(`❌ Delete failed: ${err instanceof Error ? err.message : 'Permission denied'}`);
    } finally {
      setBusyUid(null);
    }
  };

  const handleSaveUserBalances = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    const paper = parseFloat(editPaper);
    const demo = parseFloat(editDemo);
    const live = parseFloat(editLive);
    const points = parseInt(editPoints, 10);

    if (![paper, demo, live, points].every((v) => Number.isFinite(v) && v >= 0)) {
      onNotify(
        isTa
          ? 'தயவுசெய்து 0 அல்லது அதற்கு மேற்பட்ட சரியான எண்களை உள்ளிடவும்.'
          : 'Please enter valid non-negative numbers for balances and points.'
      );
      return;
    }

    setSavingBalances(true);
    try {
      await adminUpdateUserBalances({
        targetUid: selectedUser.uid,
        paperBalance: paper,
        demoBalance: demo,
        liveBalance: live,
        referralPoints: points,
      });
      onNotify(
        isTa
          ? `✅ ${selectedUser.displayName} இருப்பு மற்றும் புள்ளிகள் புதுப்பிக்கப்பட்டன.`
          : `✅ Updated balances & points for ${selectedUser.displayName}.`
      );
    } catch (err) {
      onNotify(`❌ Update failed: ${err instanceof Error ? err.message : 'Permission denied'}`);
    } finally {
      setSavingBalances(false);
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildAdminUsersCsv(filteredUsers);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `auvyq_users_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify(isTa ? 'பயனர் பட்டியல் CSV பதிவிறக்கப்பட்டது.' : 'Users directory CSV downloaded.');
  };

  const handleSavePlatformProgramConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const saved = await savePlatformConfig(configDraft, currentAdmin.email);
      setConfigDraft(saved);
      onNotify(
        isTa
          ? '✅ Referral புள்ளிகள் & Bot Payment Offer விவரங்கள் நேரடியாக சேமிக்கப்பட்டன!'
          : '✅ Referral rates & Bot Payment Offer details published live!'
      );
    } catch (err) {
      onNotify(`❌ Save failed: ${err instanceof Error ? err.message : 'Permission denied'}`);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleResetConfigDraft = () => {
    setConfigDraft({
      ...DEFAULT_PLATFORM_CONFIG,
      updatedByEmail: currentAdmin.email,
      updatedAtIso: configDraft.updatedAtIso,
    });
    onNotify(
      isTa
        ? 'இயல்புநிலை மதிப்புகள் ஏற்றப்பட்டன — சேமிக்க "Save & Publish" அழுத்தவும்.'
        : 'Default values loaded into editor — click Save & Publish to apply live.'
    );
  };

  const formatTimestamp = (ts: any): string => {
    if (!ts) return '-';
    if (typeof ts === 'string') {
      const d = new Date(ts);
      return Number.isNaN(d.getTime()) ? ts : d.toLocaleString();
    }
    if (typeof ts?.toDate === 'function') return ts.toDate().toLocaleString();
    return '-';
  };

  const formatUsd = (num: number): string =>
    `$${Number(num || 0).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const renderStatusIndicator = (status: AccountStatus) => {
    switch (status) {
      case 'APPROVED':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 whitespace-nowrap">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Approved</span>
          </span>
        );
      case 'PENDING_APPROVAL':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400 whitespace-nowrap">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>Pending</span>
          </span>
        );
      case 'SUSPENDED':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-orange-400 whitespace-nowrap">
            <PauseCircle className="w-3.5 h-3.5 shrink-0" />
            <span>Suspended</span>
          </span>
        );
      case 'DEACTIVATED':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 whitespace-nowrap">
            <PowerOff className="w-3.5 h-3.5 shrink-0" />
            <span>Deactivated</span>
          </span>
        );
      case 'BLOCKED':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-400 whitespace-nowrap">
            <Ban className="w-3.5 h-3.5 shrink-0" />
            <span>Blocked</span>
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            <h1 className="text-xl font-bold text-white tracking-tight">
              {isTa
                ? 'Super Admin பயனர் விவரங்கள் & கட்டுப்பாட்டு தளம்'
                : 'Super Admin Users & Details Dashboard'}
            </h1>
          </div>
          <p className="text-xs text-slate-400">
            <span>{currentAdmin.email}</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>
              {isTa
                ? 'அனைத்து உறுப்பினர்களின் கணக்குகள், இருப்பு, பாட்கள், ஆர்டர்கள் மற்றும் பணப்பை விவரங்களைப் பார்வையிடுங்கள்.'
                : 'Inspect member profiles, wallet balances, trading bots, orders, transfers, and moderation state.'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          <div className="flex flex-wrap items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setAdminWorkspaceTab('USERS')}
              className={`flex-1 sm:flex-initial justify-center px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                adminWorkspaceTab === 'USERS'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{isTa ? 'பயனர்கள் & விவரங்கள்' : 'Users & Details'}</span>
            </button>
            <button
              type="button"
              onClick={() => setAdminWorkspaceTab('OFFERS_REFERRALS')}
              className={`flex-1 sm:flex-initial justify-center px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                adminWorkspaceTab === 'OFFERS_REFERRALS'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>{isTa ? 'Referral & Bot Offers திருத்து' : 'Referral & Payment Offers'}</span>
            </button>
          </div>

          {adminWorkspaceTab === 'USERS' && (
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-semibold rounded-lg flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isTa ? 'CSV பதிவிறக்கு' : 'Download CSV'}</span>
            </button>
          )}
        </div>
      </div>

      {adminWorkspaceTab === 'OFFERS_REFERRALS' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left Editor Form */}
          <form
            onSubmit={handleSavePlatformProgramConfig}
            className="xl:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-6"
          >
            {/* Section A: Global Referral Rules */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <Gift className="w-4 h-4 text-amber-400 shrink-0" />
                  <h2 className="text-sm font-bold text-white">
                    {isTa ? 'Referral புள்ளிகள் & போனஸ் விதிகள்' : 'Global Referral Points & Rewards Rules'}
                  </h2>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={configDraft.referralEnabled}
                    onChange={(e) =>
                      setConfigDraft((prev) => ({ ...prev, referralEnabled: e.target.checked }))
                    }
                    className="rounded border-slate-700 bg-slate-950 text-emerald-500 focus:ring-emerald-500"
                  />
                  <span>{isTa ? 'Referral திட்டம் Active' : 'Referral Program Active'}</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs text-slate-400 space-y-1 block">
                  <span>{isTa ? 'ஒரு Referral-க்கு புள்ளிகள் (PTS)' : 'Points Per Verified Referral (PTS)'}</span>
                  <input
                    type="number"
                    min={PLATFORM_CONFIG_BOUNDS.pointsPerReferral.min}
                    max={PLATFORM_CONFIG_BOUNDS.pointsPerReferral.max}
                    step="1"
                    value={configDraft.pointsPerReferral}
                    onChange={(e) =>
                      setConfigDraft((prev) => ({
                        ...prev,
                        pointsPerReferral: Number(e.target.value),
                      }))
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-amber-300 focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="text-xs text-slate-400 space-y-1 block">
                  <span>{isTa ? 'ஒரு Referral-க்கு USDT போனஸ் ($)' : 'USDT Bonus Per Referral ($)'}</span>
                  <input
                    type="number"
                    min={PLATFORM_CONFIG_BOUNDS.bonusUsdtPerReferral.min}
                    max={PLATFORM_CONFIG_BOUNDS.bonusUsdtPerReferral.max}
                    step="0.5"
                    value={configDraft.bonusUsdtPerReferral}
                    onChange={(e) =>
                      setConfigDraft((prev) => ({
                        ...prev,
                        bonusUsdtPerReferral: Number(e.target.value),
                      }))
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-emerald-300 focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="text-xs text-slate-400 space-y-1 block">
                  <span>{isTa ? 'Redeem செய்யத் தேவையான புள்ளிகள்' : 'Redeem Threshold (PTS Required)'}</span>
                  <input
                    type="number"
                    min={PLATFORM_CONFIG_BOUNDS.redeemPointsCost.min}
                    max={PLATFORM_CONFIG_BOUNDS.redeemPointsCost.max}
                    step="10"
                    value={configDraft.redeemPointsCost}
                    onChange={(e) =>
                      setConfigDraft((prev) => ({
                        ...prev,
                        redeemPointsCost: Number(e.target.value),
                      }))
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="text-xs text-slate-400 space-y-1 block">
                  <span>{isTa ? 'Redeem போனஸ் மதிப்பு ($ USDT)' : 'Redeem Payout Value ($ USDT)'}</span>
                  <input
                    type="number"
                    min={PLATFORM_CONFIG_BOUNDS.redeemBonusUsdt.min}
                    max={PLATFORM_CONFIG_BOUNDS.redeemBonusUsdt.max}
                    step="1"
                    value={configDraft.redeemBonusUsdt}
                    onChange={(e) =>
                      setConfigDraft((prev) => ({
                        ...prev,
                        redeemBonusUsdt: Number(e.target.value),
                      }))
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-emerald-300 focus:outline-none focus:border-emerald-500"
                  />
                </label>
              </div>

              <label className="text-xs text-slate-400 space-y-1 block">
                <span>{isTa ? 'Referral விளம்பர உரை (Promo Text)' : 'Referral Banner Description'}</span>
                <textarea
                  rows={2}
                  maxLength={PLATFORM_CONFIG_BOUNDS.referralPromoTextMaxLen}
                  value={configDraft.referralPromoText}
                  onChange={(e) =>
                    setConfigDraft((prev) => ({ ...prev, referralPromoText: e.target.value }))
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </label>
            </div>

            {/* Section B: Bot Subscription & Payment Offer Editor */}
            <div className="space-y-4 pt-4 border-t border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-emerald-400 shrink-0" />
                  <h2 className="text-sm font-bold text-white">
                    {isTa ? 'Bot கட்டணம் & சலுகை விவரங்கள் (Bot Payment Offer)' : 'Bot Subscription Plan & Payment Offer Details'}
                  </h2>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={configDraft.offerActive}
                    onChange={(e) =>
                      setConfigDraft((prev) => ({ ...prev, offerActive: e.target.checked }))
                    }
                    className="rounded border-slate-700 bg-slate-950 text-emerald-500 focus:ring-emerald-500"
                  />
                  <span>{isTa ? 'Offer காட்சி Active' : 'Show Publicly'}</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs text-slate-400 space-y-1 block">
                  <span>{isTa ? 'திட்டத்தின் பெயர் (Plan Name)' : 'Plan Name'}</span>
                  <input
                    type="text"
                    required
                    maxLength={PLATFORM_CONFIG_BOUNDS.planNameMaxLen}
                    value={configDraft.planName}
                    onChange={(e) =>
                      setConfigDraft((prev) => ({ ...prev, planName: e.target.value }))
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="text-xs text-slate-400 space-y-1 block">
                  <span>{isTa ? 'கால அளவு (Billing Cycle)' : 'Billing Cycle Label'}</span>
                  <input
                    type="text"
                    required
                    maxLength={PLATFORM_CONFIG_BOUNDS.billingCycleLabelMaxLen}
                    value={configDraft.billingCycleLabel}
                    onChange={(e) =>
                      setConfigDraft((prev) => ({ ...prev, billingCycleLabel: e.target.value }))
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="text-xs text-slate-400 space-y-1 block">
                  <span>{isTa ? 'சாதாரண விலை ($ USD)' : 'Regular Price ($ USD)'}</span>
                  <input
                    type="number"
                    min={PLATFORM_CONFIG_BOUNDS.regularPriceUsd.min}
                    max={PLATFORM_CONFIG_BOUNDS.regularPriceUsd.max}
                    step="0.01"
                    value={configDraft.regularPriceUsd}
                    onChange={(e) =>
                      setConfigDraft((prev) => ({
                        ...prev,
                        regularPriceUsd: Number(e.target.value),
                      }))
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-300 focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="text-xs text-slate-400 space-y-1 block">
                  <span>{isTa ? 'சலுகை விலை ($ Offer Price)' : 'Offer Price ($ USD)'}</span>
                  <input
                    type="number"
                    min={PLATFORM_CONFIG_BOUNDS.offerPriceUsd.min}
                    max={PLATFORM_CONFIG_BOUNDS.offerPriceUsd.max}
                    step="0.01"
                    value={configDraft.offerPriceUsd}
                    onChange={(e) =>
                      setConfigDraft((prev) => ({
                        ...prev,
                        offerPriceUsd: Number(e.target.value),
                      }))
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-emerald-400 font-bold focus:outline-none focus:border-emerald-500"
                  />
                </label>
              </div>

              <label className="text-xs text-slate-400 space-y-1 block">
                <span>{isTa ? 'Offer Badge (உதா: 50% LAUNCH OFFER)' : 'Offer Badge Label'}</span>
                <input
                  type="text"
                  maxLength={PLATFORM_CONFIG_BOUNDS.offerBadgeMaxLen}
                  value={configDraft.offerBadge}
                  onChange={(e) =>
                    setConfigDraft((prev) => ({ ...prev, offerBadge: e.target.value }))
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-amber-300 focus:outline-none focus:border-emerald-500"
                />
              </label>

              <label className="text-xs text-slate-400 space-y-1 block">
                <span>{isTa ? 'சலுகை விளக்கம் (Offer Features Description)' : 'Offer Description'}</span>
                <textarea
                  rows={2}
                  maxLength={PLATFORM_CONFIG_BOUNDS.offerDescriptionMaxLen}
                  value={configDraft.offerDescription}
                  onChange={(e) =>
                    setConfigDraft((prev) => ({ ...prev, offerDescription: e.target.value }))
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </label>

              <label className="text-xs text-slate-400 space-y-1 block">
                <span>{isTa ? 'கட்டண வழிமுறை / Wallet Address / Note' : 'Payment Instructions (USDT / Bank / Wallet)'}</span>
                <textarea
                  rows={3}
                  maxLength={PLATFORM_CONFIG_BOUNDS.paymentInstructionsMaxLen}
                  value={configDraft.paymentInstructions}
                  onChange={(e) =>
                    setConfigDraft((prev) => ({ ...prev, paymentInstructions: e.target.value }))
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </label>

              <label className="text-xs text-slate-400 space-y-1 block">
                <span>{isTa ? 'Admin தொடர்பு (Email / Telegram / WhatsApp)' : 'Admin Contact for Payment Verification'}</span>
                <input
                  type="text"
                  maxLength={PLATFORM_CONFIG_BOUNDS.paymentContactMaxLen}
                  value={configDraft.paymentContact}
                  onChange={(e) =>
                    setConfigDraft((prev) => ({ ...prev, paymentContact: e.target.value }))
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-cyan-300 focus:outline-none focus:border-emerald-500"
                />
              </label>

              <label className="text-xs text-slate-400 space-y-1 block">
                <span>{isTa ? 'Copy Trade லாப பகிர்வு விகிதம் (உதா: 20:80)' : 'Copy Trade Profit Split Ratio (e.g. 20:80)'}</span>
                <input
                  type="text"
                  required
                  maxLength={PLATFORM_CONFIG_BOUNDS.copyTradeProfitSplitMaxLen}
                  value={configDraft.copyTradeProfitSplit}
                  onChange={(e) =>
                    setConfigDraft((prev) => ({ ...prev, copyTradeProfitSplit: e.target.value }))
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-emerald-300 font-bold focus:outline-none focus:border-emerald-500"
                />
              </label>
            </div>

            <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleResetConfigDraft}
                className="px-3.5 py-2 bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isTa ? 'இயல்புநிலைக்கு மீட்டமை' : 'Reset Defaults'}</span>
              </button>

              <button
                type="submit"
                disabled={savingConfig}
                className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>
                  {savingConfig
                    ? isTa
                      ? 'சேமிக்கிறது...'
                      : 'Publishing...'
                    : isTa
                    ? 'சேமித்து வெளியிடு (Publish Live)'
                    : 'Save & Publish Live'}
                </span>
              </button>
            </div>
          </form>

          {/* Right Live Preview Column */}
          <div className="xl:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white">
                {isTa ? 'உறுப்பினர் பார்வை (Live Preview)' : 'Live Customer Preview'}
              </h3>
              <span className="text-[11px] font-mono text-slate-400">
                {configDraft.offerActive ? 'Visible on Login & Pending' : 'Offer Hidden'}
              </span>
            </div>

            {/* Offer Preview Card */}
            <div className="p-4 rounded-xl bg-slate-950 border border-emerald-500/35 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{configDraft.planName || 'Bot Plan'}</span>
                </span>
                {configDraft.offerBadge && (
                  <span className="text-[10px] font-mono font-bold text-amber-300">
                    {configDraft.offerBadge}
                  </span>
                )}
              </div>

              <div className="flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-2xl font-black text-emerald-400">
                  ${Number(configDraft.offerPriceUsd || 0).toFixed(2)}
                </span>
                {Number(configDraft.regularPriceUsd || 0) > Number(configDraft.offerPriceUsd || 0) && (
                  <span className="text-xs text-slate-500 line-through">
                    ${Number(configDraft.regularPriceUsd || 0).toFixed(2)}
                  </span>
                )}
                <span className="text-xs text-slate-400">/ {configDraft.billingCycleLabel}</span>
              </div>

              {configDraft.offerDescription && (
                <p className="text-xs text-slate-300 leading-relaxed">
                  {configDraft.offerDescription}
                </p>
              )}

              {configDraft.paymentInstructions && (
                <div className="pt-2.5 border-t border-slate-800 text-xs text-amber-200/90 leading-relaxed">
                  <span className="font-semibold text-amber-300">Payment Instructions: </span>
                  {configDraft.paymentInstructions}
                </div>
              )}

              {configDraft.paymentContact && (
                <div className="text-xs font-mono text-cyan-300">
                  Contact: {configDraft.paymentContact}
                </div>
              )}
            </div>

            {/* Referral Preview Card */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white flex items-center gap-1.5">
                  <Gift className="w-4 h-4 text-amber-400" />
                  <span>Referral Rewards Rate</span>
                </span>
                <span className="font-mono text-[11px] text-amber-300">
                  {configDraft.referralEnabled ? 'ACTIVE' : 'PAUSED'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono tabular-nums pt-1">
                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="text-[10px] text-slate-400">Per Invite</div>
                  <div className="text-amber-300 font-bold">
                    +{configDraft.pointsPerReferral} PTS · +${configDraft.bonusUsdtPerReferral}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="text-[10px] text-slate-400">Redeem Rate</div>
                  <div className="text-emerald-300 font-bold">
                    {configDraft.redeemPointsCost} PTS = ${configDraft.redeemBonusUsdt}
                  </div>
                </div>
              </div>
              {configDraft.referralPromoText && (
                <p className="text-[11px] text-slate-400 pt-1">{configDraft.referralPromoText}</p>
              )}
            </div>

            <div className="text-[11px] font-mono text-slate-500 pt-1">
              Last published by {configDraft.updatedByEmail} · {formatTimestamp(configDraft.updatedAtIso)}
            </div>
          </div>
        </div>
      )}

      {adminWorkspaceTab === 'USERS' && (
        <>
      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            key: 'ALL' as const,
            label: isTa ? 'மொத்த பயனர்கள்' : 'Total Users',
            value: String(summary.ALL),
            tone: 'text-white',
            clickable: true,
          },
          {
            key: 'PENDING_APPROVAL' as const,
            label: isTa ? 'ஒப்புதல் நிலுவை' : 'Pending Approval',
            value: String(summary.PENDING_APPROVAL),
            tone: 'text-amber-400',
            clickable: true,
          },
          {
            key: 'APPROVED' as const,
            label: isTa ? 'அங்கீகரிக்கப்பட்டோர்' : 'Approved',
            value: String(summary.APPROVED),
            tone: 'text-emerald-400',
            clickable: true,
          },
          {
            key: 'BLOCKED' as const,
            label: isTa ? 'தடை / இடைநிறுத்தம்' : 'Suspended / Blocked',
            value: String(summary.SUSPENDED + summary.BLOCKED),
            tone: 'text-rose-400',
            clickable: true,
          },
          {
            key: 'ALL' as const,
            label: isTa ? 'மொத்த Live இருப்பு' : 'Total Live USD',
            value: formatUsd(summary.TOTAL_LIVE),
            tone: 'text-cyan-300',
            clickable: false,
          },
          {
            key: 'ALL' as const,
            label: isTa ? 'பரிந்துரை புள்ளிகள்' : 'Referral Points',
            value: summary.TOTAL_POINTS.toLocaleString(),
            tone: 'text-amber-300',
            clickable: false,
          },
        ].map((metric, idx) => (
          <div
            key={idx}
            onClick={metric.clickable ? () => setStatusFilter(metric.key) : undefined}
            role={metric.clickable ? 'button' : undefined}
            tabIndex={metric.clickable ? 0 : undefined}
            onKeyDown={
              metric.clickable
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') setStatusFilter(metric.key);
                  }
                : undefined
            }
            className={`p-4 rounded-xl border bg-slate-900 transition-colors ${
              metric.clickable ? 'cursor-pointer hover:border-slate-700' : ''
            } ${
              metric.clickable && statusFilter === metric.key
                ? 'border-emerald-500/60'
                : 'border-slate-800'
            }`}
          >
            <div className="text-[11px] text-slate-400 font-medium truncate">{metric.label}</div>
            <div className={`text-lg font-bold font-mono tabular-nums mt-1 truncate ${metric.tone}`}>
              {metric.value}
            </div>
          </div>
        ))}
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 overflow-x-auto">
          {(
            [
              { id: 'ALL', label: isTa ? 'அனைத்தும்' : 'All' },
              { id: 'PENDING_APPROVAL', label: `${isTa ? 'நிலுவை' : 'Pending'} (${summary.PENDING_APPROVAL})` },
              { id: 'APPROVED', label: isTa ? 'அங்கீகாரம்' : 'Approved' },
              { id: 'SUSPENDED', label: isTa ? 'இடைநிறுத்தம்' : 'Suspended' },
              { id: 'DEACTIVATED', label: isTa ? 'செயலிழப்பு' : 'Deactivated' },
              { id: 'BLOCKED', label: isTa ? 'தடை' : 'Blocked' },
            ] as { id: StatusFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-slate-800 text-white font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
            aria-label="Filter by user role"
            className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
          >
            <option value="ALL">{isTa ? 'அனைத்து Roles' : 'All Roles'}</option>
            <option value="USER">Standard Users</option>
            <option value="SUPER_ADMIN">Super Admins</option>
          </select>

          <div className="relative min-w-[240px]">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={isTa ? 'பெயர், Email, UID, Ref தேடு...' : 'Search name, email, UID, ref...'}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>
      </div>

      {/* Inline Moderation Reason Bar */}
      {pendingAction && (
        <div className="bg-slate-900 border border-amber-500/50 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-white flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Confirm <span className="font-mono text-amber-300">{pendingAction.action}</span> for{' '}
                {pendingAction.user.displayName} ({pendingAction.user.email})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPendingAction(null)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {PRESET_REASONS[pendingAction.action].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setPendingAction({ ...pendingAction, reason: preset })}
                className="px-2.5 py-1 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded text-[11px] text-slate-300 cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              maxLength={300}
              value={pendingAction.reason}
              onChange={(e) => setPendingAction({ ...pendingAction, reason: e.target.value })}
              placeholder="Enter moderation reason (recorded in audit log)..."
              className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
            />
            <button
              type="button"
              disabled={busyUid === pendingAction.user.uid}
              onClick={() =>
                executeModeration(pendingAction.user, pendingAction.action, pendingAction.reason)
              }
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-lg whitespace-nowrap cursor-pointer"
            >
              {busyUid === pendingAction.user.uid ? 'Updating...' : `Apply ${pendingAction.action}`}
            </button>
          </div>
        </div>
      )}

      {/* Split Master-Detail Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Users Directory Table */}
        <div
          className={`bg-slate-900 border border-slate-800 rounded-xl overflow-hidden ${
            selectedUser ? 'xl:col-span-7' : 'xl:col-span-12'
          }`}
        >
          <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>
                {isTa ? 'பயனர் பட்டியல்' : 'Registered Accounts'} ({filteredUsers.length})
              </span>
            </div>
            <span className="text-[11px] text-slate-400">
              {isTa ? 'விவரம் காண வரிசையை கிளிக் செய்க' : 'Select any user to inspect details'}
            </span>
          </div>

          {filteredUsers.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Clock className="w-6 h-6 text-slate-500 mx-auto" />
              <p className="text-xs text-slate-400">
                {isTa
                  ? 'தேர்ந்தெடுத்த வடிப்பானுக்கு பொருந்தும் பயனர்கள் இல்லை.'
                  : 'No user accounts match the selected filter.'}
              </p>
            </div>
          ) : (
            <>
              {/* Desktop High-Density Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400 font-medium">
                      <th className="py-2.5 px-4">{isTa ? 'பயனர்' : 'User'}</th>
                      <th className="py-2.5 px-3">{isTa ? 'நிலை' : 'Status'}</th>
                      <th className="py-2.5 px-3 text-right">{isTa ? 'Paper / Live' : 'Balances (P / L)'}</th>
                      <th className="py-2.5 px-3 text-right">{isTa ? 'புள்ளிகள்' : 'Points'}</th>
                      <th className="py-2.5 px-4 text-right">{isTa ? 'செயல்கள்' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-xs">
                    {filteredUsers.map((user) => {
                      const isSelected = user.uid === selectedUid;
                      const isBusy = busyUid === user.uid;
                      const decision = emailApprovalMap[user.uid];
                      const canApproveThisUser = decision ? decision.allowedToApprove : true;
                      const isDuplicateEntry = Boolean(decision && decision.duplicateCount > 1 && !decision.isPrimaryRegistration);
                      const canDeleteRow =
                        user.uid !== currentAdmin.uid &&
                        (user.accountStatus === 'SUSPENDED' ||
                          user.accountStatus === 'DEACTIVATED' ||
                          user.accountStatus === 'BLOCKED' ||
                          isDuplicateEntry);
                      return (
                        <tr
                          key={user.uid}
                          onClick={() => {
                            setSelectedUid(user.uid);
                            setInspectorTab('OVERVIEW');
                          }}
                          className={`transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-500/10'
                              : 'hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-2.5 px-4 min-w-[200px]">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-white truncate max-w-[160px]">
                                {user.displayName}
                              </span>
                              {user.role === 'SUPER_ADMIN' && (
                                <span className="text-[10px] font-mono text-purple-300">Admin</span>
                              )}
                              {!canApproveThisUser && user.accountStatus !== 'APPROVED' && (
                                <span
                                  className="text-[10px] font-mono text-amber-300"
                                  title={isTa ? decision?.blockReasonTa : decision?.blockReasonEn}
                                >
                                  {isTa ? 'நகல்' : 'Duplicate'}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate max-w-[230px]">
                              {user.email}
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              <span className="font-mono text-slate-500">{user.referralCode}</span>
                            </div>
                          </td>

                          <td className="py-2.5 px-3">{renderStatusIndicator(user.accountStatus)}</td>

                          <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="text-slate-200">{formatUsd(user.paperBalance)}</div>
                            <div className="text-[11px] text-emerald-400">{formatUsd(user.liveBalance)}</div>
                          </td>

                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-300 whitespace-nowrap">
                            {Number(user.referralPoints || 0).toLocaleString()}
                          </td>

                          <td
                            className="py-2.5 px-4 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              {user.accountStatus !== 'APPROVED' && user.uid !== currentAdmin.uid && (
                                <button
                                  type="button"
                                  disabled={isBusy || !canApproveThisUser}
                                  onClick={() => executeModeration(user, 'APPROVED', 'Approved by Super Admin')}
                                  title={!canApproveThisUser ? (isTa ? decision?.blockReasonTa : decision?.blockReasonEn) : 'Approve account'}
                                  className="px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-35 disabled:cursor-not-allowed text-emerald-300 border border-emerald-500/30 cursor-pointer"
                                >
                                  {!canApproveThisUser ? (isTa ? 'பூட்டு' : 'Locked') : 'Approve'}
                                </button>
                              )}
                              {canDeleteRow && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => requestDeleteUser(user)}
                                    className="px-2.5 py-1 rounded text-[11px] font-semibold bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-40 text-rose-300 border border-rose-500/30 inline-flex items-center gap-1 cursor-pointer"
                                    title={isTa ? 'பயனரை நிரந்தரமாக நீக்கு' : 'Delete user'}
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>{isTa ? 'நீக்கு' : 'Delete'}</span>
                                  </button>
                                )}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedUid(user.uid);
                                  setInspectorTab('OVERVIEW');
                                }}
                                className={`px-2.5 py-1 rounded text-[11px] font-semibold border inline-flex items-center gap-1 cursor-pointer ${
                                  isSelected
                                    ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                                    : 'bg-slate-950 text-slate-300 border-slate-700 hover:text-white'
                                }`}
                              >
                                <Eye className="w-3 h-3" />
                                <span>{isTa ? 'பார்' : 'Inspect'}</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Directory */}
              <div className="md:hidden divide-y divide-slate-800/80">
                {filteredUsers.map((user) => {
                  const isSelected = user.uid === selectedUid;
                  const isBusy = busyUid === user.uid;
                  const decision = emailApprovalMap[user.uid];
                  const canApproveThisUser = decision ? decision.allowedToApprove : true;
                  const isDuplicateEntry = Boolean(decision && decision.duplicateCount > 1 && !decision.isPrimaryRegistration);
                  const canDirectDelete =
                    user.uid !== currentAdmin.uid &&
                    (user.accountStatus === 'SUSPENDED' ||
                      user.accountStatus === 'DEACTIVATED' ||
                      user.accountStatus === 'BLOCKED' ||
                      isDuplicateEntry);
                  return (
                    <div
                      key={user.uid}
                      onClick={() => {
                        setSelectedUid(user.uid);
                        setInspectorTab('OVERVIEW');
                      }}
                      className={`p-4 space-y-2 cursor-pointer ${
                        isSelected ? 'bg-emerald-500/10' : 'hover:bg-slate-800/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-white truncate">{user.displayName}</span>
                        {renderStatusIndicator(user.accountStatus)}
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        {user.email} · <span className="font-mono">{user.referralCode}</span>
                      </div>
                      {!canApproveThisUser && user.accountStatus !== 'APPROVED' && (
                        <div className="text-[11px] text-amber-300">
                          {isTa ? decision?.blockReasonTa : decision?.blockReasonEn}
                        </div>
                      )}
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums pt-1">
                        <span className="text-slate-300">Paper: {formatUsd(user.paperBalance)}</span>
                        <span className="text-emerald-400">Live: {formatUsd(user.liveBalance)}</span>
                      </div>
                      {(user.accountStatus !== 'APPROVED' && user.uid !== currentAdmin.uid) && (
                        <div
                          className="flex items-center justify-end gap-2 pt-1.5 border-t border-slate-800/60"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={isBusy || !canApproveThisUser}
                            onClick={() => executeModeration(user, 'APPROVED', 'Approved by Super Admin')}
                            title={!canApproveThisUser ? (isTa ? decision?.blockReasonTa : decision?.blockReasonEn) : 'Approve account'}
                            className="px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-35 disabled:cursor-not-allowed text-emerald-300 border border-emerald-500/30 cursor-pointer"
                          >
                            {!canApproveThisUser ? (isTa ? 'பூட்டு' : 'Locked') : 'Approve'}
                          </button>
                          {canDirectDelete && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => requestDeleteUser(user)}
                              className="px-2.5 py-1 rounded text-[11px] font-semibold bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-40 text-rose-300 border border-rose-500/30 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{isTa ? 'நீக்கு' : 'Delete'}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Selected User Details Inspector */}
        {selectedUser && (
          <div className="xl:col-span-5 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            {/* Inspector Header */}
            <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-white truncate">{selectedUser.displayName}</h2>
                  {renderStatusIndicator(selectedUser.accountStatus)}
                </div>
                <div className="text-xs text-slate-400 truncate">{selectedUser.email}</div>
                <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500">
                  <span className="truncate">UID: {selectedUser.uid}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText?.(selectedUser.uid);
                      onNotify(isTa ? 'UID காப்பி செய்யப்பட்டது.' : 'UID copied.');
                    }}
                    className="text-slate-400 hover:text-white cursor-pointer"
                    title="Copy UID"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => loadUserDetails(selectedUser.uid)}
                  disabled={detailsLoading}
                  className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
                  title="Refresh details"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${detailsLoading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedUid(null)}
                  className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
                  title="Close inspector"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Inspector Section Tabs */}
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center gap-1 overflow-x-auto bg-slate-950/60">
              {(
                [
                  { id: 'OVERVIEW', label: isTa ? 'சுருக்கம்' : 'Overview' },
                  {
                    id: 'BOTS',
                    label: `${isTa ? 'பாட்கள்' : 'Bots'} (${inspectedDetails?.bots.length ?? 0})`,
                  },
                  {
                    id: 'ORDERS',
                    label: `${isTa ? 'ஆர்டர்கள்' : 'Orders'} (${inspectedDetails?.orders.length ?? 0})`,
                  },
                  {
                    id: 'WALLETS',
                    label: `${isTa ? 'பணப்பை' : 'Wallets'} (${
                      (inspectedDetails?.wallets.length ?? 0) +
                      (inspectedDetails?.transfers.length ?? 0)
                    })`,
                  },
                  {
                    id: 'AUDIT',
                    label: `${isTa ? 'பதிவுகள்' : 'Referrals & Audit'}`,
                  },
                ] as { id: InspectorTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    inspectorTab === tab.id
                      ? 'bg-slate-800 text-white font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Subcollection Error Banner */}
            {detailsError && inspectorTab !== 'OVERVIEW' && (
              <div className="m-4 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="flex-1 space-y-1">
                  <div className="font-semibold">Unable to fetch user subcollections</div>
                  <div className="text-[11px] opacity-80 break-all">{detailsError}</div>
                </div>
              </div>
            )}

            {/* Inspector Body */}
            <div className="p-5 space-y-5 max-h-[680px] overflow-y-auto">
              {inspectorTab === 'OVERVIEW' && (
                <>
                  {/* Account Metadata Grid */}
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="text-slate-400">{isTa ? 'கணக்கு Role' : 'Role'}</div>
                      <div className="font-semibold text-white mt-0.5">{selectedUser.role}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">{isTa ? 'உள்நுழைவு முறை' : 'Auth Provider'}</div>
                      <div className="font-semibold text-white mt-0.5 capitalize">{selectedUser.authProvider}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">{isTa ? 'பரிந்துரை குறியீடு' : 'Referral Code'}</div>
                      <div className="font-mono font-semibold text-amber-300 mt-0.5">{selectedUser.referralCode}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">{isTa ? 'பரிந்துரைத்தவர்' : 'Referred By'}</div>
                      <div className="font-mono text-cyan-300 mt-0.5">{selectedUser.referredByCode || '-'}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">{isTa ? 'இணைந்த தேதி' : 'Joined'}</div>
                      <div className="font-mono text-[11px] text-slate-200 mt-0.5 tabular-nums">
                        {formatTimestamp(selectedUser.createdAt)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">{isTa ? 'கடைசி மாற்றம்' : 'Last Updated'}</div>
                      <div className="font-mono text-[11px] text-slate-200 mt-0.5 tabular-nums">
                        {formatTimestamp(selectedUser.updatedAt)}
                      </div>
                    </div>
                  </div>

                  {selectedUser.statusReason && (
                    <div className="text-xs text-slate-300 bg-slate-950 border border-slate-800 rounded-lg p-3">
                      <span className="text-slate-400">Status Note: </span>
                      <span>{selectedUser.statusReason}</span>
                    </div>
                  )}

                  {/* Admin Balance & Points Adjustment Form */}
                  <form onSubmit={handleSaveUserBalances} className="pt-4 border-t border-slate-800 space-y-3">
                    <div className="text-xs font-semibold text-white">
                      {isTa ? 'கணக்கு இருப்பு & புள்ளிகள் நிர்வாகம்' : 'Manage Account Balances & Points'}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="text-[11px] text-slate-400 space-y-1 block">
                        <span>Paper USD</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={editPaper}
                          onChange={(e) => setEditPaper(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-emerald-500"
                        />
                      </label>
                      <label className="text-[11px] text-slate-400 space-y-1 block">
                        <span>Demo USD</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={editDemo}
                          onChange={(e) => setEditDemo(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-emerald-500"
                        />
                      </label>
                      <label className="text-[11px] text-slate-400 space-y-1 block">
                        <span>Live USD</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={editLive}
                          onChange={(e) => setEditLive(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-emerald-500"
                        />
                      </label>
                      <label className="text-[11px] text-slate-400 space-y-1 block">
                        <span>Referral Points</span>
                        <input
                          type="number"
                          step="1"
                          min="0"
                          value={editPoints}
                          onChange={(e) => setEditPoints(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-amber-300 focus:outline-none focus:border-emerald-500"
                        />
                      </label>
                    </div>
                    <button
                      type="submit"
                      disabled={savingBalances}
                      className="w-full py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>
                        {savingBalances
                          ? isTa
                            ? 'சேமிக்கிறது...'
                            : 'Saving...'
                          : isTa
                          ? 'இருப்பு மாற்றங்களைச் சேமி'
                          : 'Save Balance Changes'}
                      </span>
                    </button>
                  </form>

                  {/* Moderation Actions */}
                  {selectedUser.uid !== currentAdmin.uid && (
                    <div className="pt-4 border-t border-slate-800 space-y-2.5">
                      <div className="text-xs font-semibold text-white">
                        {isTa ? 'கணக்கு கட்டுப்பாட்டு நடவடிக்கைகள்' : 'Account Moderation Actions'}
                      </div>
                      {selectedUserDecision && !selectedUserDecision.allowedToApprove && selectedUser.accountStatus !== 'APPROVED' && (
                        <div className="rounded-lg bg-amber-950/40 border border-amber-500/40 p-2.5 text-[11px] text-amber-200 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                          <span>{isTa ? selectedUserDecision.blockReasonTa : selectedUserDecision.blockReasonEn}</span>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={
                            busyUid === selectedUser.uid ||
                            selectedUser.accountStatus === 'APPROVED' ||
                            Boolean(selectedUserDecision && !selectedUserDecision.allowedToApprove)
                          }
                          onClick={() => executeModeration(selectedUser, 'APPROVED', 'Approved by Super Admin')}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-40 disabled:cursor-not-allowed text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>

                        <button
                          type="button"
                          disabled={busyUid === selectedUser.uid || selectedUser.accountStatus === 'SUSPENDED'}
                          onClick={() =>
                            setPendingAction({
                              user: selectedUser,
                              action: 'SUSPENDED',
                              reason: PRESET_REASONS.SUSPENDED[0],
                            })
                          }
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-orange-500/15 hover:bg-orange-500/25 disabled:opacity-40 text-orange-300 border border-orange-500/30 flex items-center gap-1.5 cursor-pointer"
                        >
                          <PauseCircle className="w-3.5 h-3.5" />
                          <span>Suspend</span>
                        </button>

                        <button
                          type="button"
                          disabled={busyUid === selectedUser.uid || selectedUser.accountStatus === 'DEACTIVATED'}
                          onClick={() =>
                            setPendingAction({
                              user: selectedUser,
                              action: 'DEACTIVATED',
                              reason: PRESET_REASONS.DEACTIVATED[0],
                            })
                          }
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                        >
                          <PowerOff className="w-3.5 h-3.5" />
                          <span>Deactivate</span>
                        </button>

                        <button
                          type="button"
                          disabled={busyUid === selectedUser.uid || selectedUser.accountStatus === 'BLOCKED'}
                          onClick={() =>
                            setPendingAction({
                              user: selectedUser,
                              action: 'BLOCKED',
                              reason: PRESET_REASONS.BLOCKED[0],
                            })
                          }
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-40 text-rose-300 border border-rose-500/30 flex items-center gap-1.5 cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>Block</span>
                        </button>

                        {selectedUser.accountStatus === 'APPROVED' && (
                          <button
                            type="button"
                            disabled={busyUid === selectedUser.uid}
                            onClick={() => handleToggleAdminRole(selectedUser)}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-purple-500/15 hover:bg-purple-500/25 disabled:opacity-40 text-purple-300 border border-purple-500/30 flex items-center gap-1.5 cursor-pointer"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>{selectedUser.role === 'SUPER_ADMIN' ? 'Set User' : 'Make Admin'}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={busyUid === selectedUser.uid}
                          onClick={() => requestDeleteUser(selectedUser)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white border border-red-500/50 flex items-center gap-1.5 cursor-pointer shadow-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{isTa ? 'பயனரை நீக்கு' : 'Delete User'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}

              {inspectorTab === 'BOTS' && (
                <div className="space-y-2.5">
                  {detailsLoading ? (
                    <div className="text-xs text-slate-400 py-6 text-center">Loading trading bots...</div>
                  ) : !inspectedDetails || inspectedDetails.bots.length === 0 ? (
                    <div className="py-8 text-center space-y-1.5">
                      <Bot className="w-6 h-6 text-slate-500 mx-auto" />
                      <div className="text-xs text-slate-400">
                        {isTa ? 'இந்தப் பயனர் இன்னும் பாட்கள் எதுவும் உருவாக்கவில்லை.' : 'No trading bots found for this user.'}
                      </div>
                    </div>
                  ) : (
                    inspectedDetails.bots.map((bot) => (
                      <div key={bot.id} className="py-2.5 border-b border-slate-800 last:border-b-0 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">{bot.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {bot.pair} · {bot.strategy} · {bot.mode || 'PAPER'} · {bot.status}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className={Number(bot.totalPnL || 0) >= 0 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                            {Number(bot.totalPnL || 0) >= 0 ? '+' : ''}
                            {formatUsd(Number(bot.totalPnL || 0))}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {bot.tradesExecuted || 0} trades · Inv {formatUsd(Number(bot.config?.investmentAmount || 0))}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {inspectorTab === 'ORDERS' && (
                <div className="space-y-2.5">
                  {detailsLoading ? (
                    <div className="text-xs text-slate-400 py-6 text-center">Loading orders...</div>
                  ) : !inspectedDetails || inspectedDetails.orders.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      {isTa ? 'இந்தப் பயனருக்கு ஆர்டர் வரலாறு எதுவும் இல்லை.' : 'No synced orders found for this user.'}
                    </div>
                  ) : (
                    inspectedDetails.orders.map((ord) => (
                      <div key={ord.id} className="py-2.5 border-b border-slate-800 last:border-b-0 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold text-white">
                            <span className={ord.side === 'BUY' ? 'text-emerald-400' : 'text-rose-400'}>
                              {ord.side}
                            </span>{' '}
                            {ord.symbol}
                            <span className="text-slate-500 font-normal"> · {ord.status}</span>
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono truncate">
                            {ord.mode || 'PAPER'} · {ord.type} · {ord.timestamp}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="text-slate-200">{formatUsd(Number(ord.total || 0))}</div>
                          <div className={`text-[11px] ${Number(ord.pnl || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            PnL {Number(ord.pnl || 0) >= 0 ? '+' : ''}
                            {formatUsd(Number(ord.pnl || 0))}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {inspectorTab === 'WALLETS' && (
                <div className="space-y-5">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5 text-cyan-400" />
                      <span>{isTa ? 'இணைக்கப்பட்ட பணப்பைகள்' : 'Linked Wallets'}</span>
                    </div>
                    {!inspectedDetails || inspectedDetails.wallets.length === 0 ? (
                      <div className="text-xs text-slate-400 py-2">No linked payment wallets.</div>
                    ) : (
                      inspectedDetails.wallets.map((w) => (
                        <div key={w.walletId} className="py-2 border-b border-slate-800 last:border-b-0 text-xs flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">{w.label}</div>
                            <div className="text-[11px] text-slate-400 font-mono truncate">
                              {w.methodType} · {w.networkOrProvider} · {w.addressOrNumber}
                            </div>
                          </div>
                          <span className="text-[11px] font-mono text-cyan-300 shrink-0">{w.currency}</span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-2 pt-3 border-t border-slate-800">
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <ArrowLeftRight className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{isTa ? 'பணப் பரிமாற்றங்கள்' : 'Exchange Transfers'}</span>
                    </div>
                    {!inspectedDetails || inspectedDetails.transfers.length === 0 ? (
                      <div className="text-xs text-slate-400 py-2">No deposit/withdrawal transfers recorded.</div>
                    ) : (
                      inspectedDetails.transfers.map((tr) => (
                        <div key={tr.transferId} className="py-2 border-b border-slate-800 last:border-b-0 text-xs flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">
                              {tr.direction} · {tr.asset}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono truncate">
                              {tr.fromAccount} → {tr.toAccount} · {tr.status}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums text-emerald-300 shrink-0">
                            {Number(tr.amount || 0).toFixed(2)} {tr.asset}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {inspectorTab === 'AUDIT' && (
                <div className="space-y-5">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Gift className="w-3.5 h-3.5 text-amber-400" />
                      <span>
                        {isTa ? 'பரிந்துரைத்த நண்பர்கள்' : 'Referred Signups'} (
                        {inspectedDetails?.referrals.length ?? 0})
                      </span>
                    </div>
                    {!inspectedDetails || inspectedDetails.referrals.length === 0 ? (
                      <div className="text-xs text-slate-400 py-2">No referral signups recorded.</div>
                    ) : (
                      inspectedDetails.referrals.map((ref) => (
                        <div key={ref.referralId} className="py-2 border-b border-slate-800 last:border-b-0 text-xs flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">{ref.refereeName}</div>
                            <div className="text-[11px] text-slate-400 truncate">{ref.refereeEmail}</div>
                          </div>
                          <div className="font-mono tabular-nums text-[11px] text-amber-300 shrink-0">
                            +{ref.pointsAwarded} pts · +${ref.bonusUsdtAwarded}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-2 pt-3 border-t border-slate-800">
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-cyan-400" />
                      <span>{isTa ? 'நடவடிக்கை வரலாறு' : 'User Moderation History'}</span>
                    </div>
                    {userAuditLogs.length === 0 ? (
                      <div className="text-xs text-slate-400 py-2">No moderation logs for this user.</div>
                    ) : (
                      userAuditLogs.map((log) => (
                        <div key={log.logId} className="py-2 border-b border-slate-800 last:border-b-0 text-xs space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-amber-300">{log.action}</span>
                            <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                              {formatTimestamp(log.createdAt)}
                            </span>
                          </div>
                          {log.reason && <div className="text-slate-300">{log.reason}</div>}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Platform Moderation Audit Trail */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <span className="text-xs font-semibold text-white flex items-center gap-2">
            <History className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              {isTa ? 'அனைத்து Super Admin நடவடிக்கை வரலாறு' : 'Platform Moderation Audit Trail'} ({auditLogs.length})
            </span>
          </span>
        </div>

        {auditLogs.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            No moderation actions recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70 max-h-72 overflow-y-auto">
            {auditLogs.slice(0, 30).map((log) => (
              <div key={log.logId} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-amber-300">{log.action}</span>
                    <span className="text-white font-medium">{log.targetEmail}</span>
                    <span className="text-slate-400">by {log.actorEmail}</span>
                  </div>
                  {log.reason && <div className="text-[11px] text-slate-400">{log.reason}</div>}
                </div>
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {formatTimestamp(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
        </>
      )}

      {/* In-App Permanent User Deletion Confirmation Modal (no window.confirm) */}
      {pendingDeleteUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-user-modal-title"
          onClick={() => {
            if (busyUid !== pendingDeleteUser.user.uid) setPendingDeleteUser(null);
          }}
        >
          <div
            className="w-full max-w-md bg-slate-900 border border-rose-500/50 rounded-2xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4 text-rose-400" />
                </div>
                <div>
                  <h3 id="delete-user-modal-title" className="text-sm font-bold text-white">
                    {isTa ? 'பயனர் கணக்கை நிரந்தரமாக நீக்கு' : 'Permanently Delete User Account'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {pendingDeleteUser.user.displayName} ({pendingDeleteUser.user.email})
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busyUid === pendingDeleteUser.user.uid}
                onClick={() => setPendingDeleteUser(null)}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
                aria-label="Close delete confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-lg bg-rose-950/40 border border-rose-500/30 p-3 text-xs text-rose-200 leading-relaxed">
              {isTa
                ? 'இந்தப் பயனர் கணக்கு நிரந்தரமாக நீக்கப்படும் மற்றும் Audit Log-இல் DELETED எனப் பதியப்படும். இதை மீண்டும் மாற்ற முடியாது.'
                : 'This permanently deletes the user record and writes a DELETED audit log entry. This action cannot be undone.'}
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">
                {isTa ? 'நீக்குவதற்கான காரணம் (Audit Reason)' : 'Deletion Reason (Audit Log)'}
              </span>
              <input
                type="text"
                maxLength={300}
                value={pendingDeleteUser.reason}
                onChange={(e) =>
                  setPendingDeleteUser({ ...pendingDeleteUser, reason: e.target.value })
                }
                placeholder="Account deleted permanently by Super Admin"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-rose-500"
              />
            </label>

            {pendingDeleteUser.user.accountStatus !== 'BLOCKED' &&
              pendingDeleteUser.user.accountStatus !== 'APPROVED' &&
              !(emailApprovalMap[pendingDeleteUser.user.uid]?.approvedElsewhereUid) &&
              users.filter(
                (u) =>
                  u.uid !== pendingDeleteUser.user.uid &&
                  normalizeEmailAddress(u.email) === normalizeEmailAddress(pendingDeleteUser.user.email)
              ).length === 0 && (
                <label className="flex items-start gap-2 text-[11px] text-slate-300 cursor-pointer select-none bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                  <input
                    type="checkbox"
                    checked={pendingDeleteUser.releaseEmailLock}
                    onChange={(e) =>
                      setPendingDeleteUser({
                        ...pendingDeleteUser,
                        releaseEmailLock: e.target.checked,
                      })
                    }
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-amber-500 focus:ring-amber-500"
                  />
                  <span>
                    {isTa
                      ? 'இந்த மின்னஞ்சல் எதிர்காலத்தில் மீண்டும் ஒருமுறை பதிவு செய்ய அனுமதி (இயல்புநிலை: பூட்டப்படும்).'
                      : 'Allow this email to register once again in the future (default keeps this email locked against re-registration).'}
                  </span>
                </label>
              )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={busyUid === pendingDeleteUser.user.uid}
                onClick={() => setPendingDeleteUser(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 cursor-pointer"
              >
                {isTa ? 'ரத்து செய்' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busyUid === pendingDeleteUser.user.uid}
                onClick={confirmDeleteUser}
                className="px-4 py-2 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {busyUid === pendingDeleteUser.user.uid
                    ? isTa
                      ? 'நீக்குகிறது...'
                      : 'Deleting...'
                    : isTa
                    ? 'ஆம், நிரந்தரமாக நீக்கு'
                    : 'Delete Permanently'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
