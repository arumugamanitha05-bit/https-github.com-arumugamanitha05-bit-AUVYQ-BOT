import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Wallet,
  Flame,
  Coins,
  LineChart,
  Zap,
  Target,
  Sparkles,
  GraduationCap,
  Settings,
  LifeBuoy,
  TrendingUp,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  X,
  History,
  FileCode2,
  FlaskConical,
  Radio,
  LayoutGrid,
  MessageSquare,
  ShieldCheck,
  Tag,
  Trophy,
  Bot,
  Radar,
  LogOut,
} from 'lucide-react';
import { BotSubMode, SidebarSectionId } from '../types/navigation';
import { Language } from '../services/languageService';
import { formatSignedUsd } from '../services/profitTickerService';

interface SidebarProps {
  activeSection: SidebarSectionId;
  activeSubMode: BotSubMode;
  onNavigate: (section: SidebarSectionId, subMode?: BotSubMode) => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  isDesktopCollapsed: boolean;
  onToggleDesktopCollapse: () => void;
  language?: Language;
  runningFuturesCount?: number;
  runningSpotCount?: number;
  openMt5Count?: number;
  openQuotexCount?: number;
  openPocketCount?: number;
  netProfitUsd?: number;
  activeTournamentsCount?: number;
  isSuperAdmin?: boolean;
  totalUsersCount?: number;
  pendingUsersCount?: number;
  userEmail?: string | null;
  onSignOut?: () => void;
}

interface BotGroupMeta {
  id: Extract<
    SidebarSectionId,
    'crypto-futures' | 'crypto-spot' | 'mt5' | 'quotex' | 'pocket-option'
  >;
  label: Record<Language, string>;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
  activeCount: number;
}

const SUB_MODE_ITEMS: {
  id: BotSubMode;
  label: Record<Language, string>;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'PAPER', label: { en: 'Paper', ta: 'Paper (பயிற்சி)', si: 'Paper' }, icon: FileCode2 },
  { id: 'DEMO', label: { en: 'Demo', ta: 'Demo (டெமோ)', si: 'Demo' }, icon: FlaskConical },
  { id: 'LIVE', label: { en: 'Live', ta: 'Live (நேரடி)', si: 'Live' }, icon: Radio },
  { id: 'HISTORY', label: { en: 'History', ta: 'History (வரலாறு)', si: 'History' }, icon: History },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  activeSubMode,
  onNavigate,
  isMobileOpen,
  onCloseMobile,
  isDesktopCollapsed,
  onToggleDesktopCollapse,
  language = 'en',
  runningFuturesCount = 0,
  runningSpotCount = 0,
  openMt5Count = 0,
  openQuotexCount = 0,
  openPocketCount = 0,
  netProfitUsd = 0,
  activeTournamentsCount = 0,
  isSuperAdmin = false,
  totalUsersCount = 0,
  pendingUsersCount = 0,
  userEmail,
  onSignOut,
}) => {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    'crypto-futures': true,
    'crypto-spot': true,
    mt5: false,
    quotex: false,
    'pocket-option': false,
  });

  useEffect(() => {
    if (
      activeSection === 'crypto-futures' ||
      activeSection === 'crypto-spot' ||
      activeSection === 'mt5' ||
      activeSection === 'quotex' ||
      activeSection === 'pocket-option'
    ) {
      setExpandedGroups((prev) => ({ ...prev, [activeSection]: true }));
    }
  }, [activeSection]);

  const botGroups: BotGroupMeta[] = [
    {
      id: 'crypto-futures',
      label: {
        en: 'Crypto Future Bot',
        ta: 'Crypto Future Bot',
        si: 'Crypto Future Bot',
      },
      icon: Flame,
      accentClass: 'text-amber-400',
      activeCount: runningFuturesCount,
    },
    {
      id: 'crypto-spot',
      label: {
        en: 'Crypto Spot Bot',
        ta: 'Crypto Spot Bot',
        si: 'Crypto Spot Bot',
      },
      icon: Coins,
      accentClass: 'text-emerald-400',
      activeCount: runningSpotCount,
    },
    {
      id: 'mt5',
      label: {
        en: 'MT5 Bot',
        ta: 'MT5 Bot',
        si: 'MT5 Bot',
      },
      icon: LineChart,
      accentClass: 'text-sky-400',
      activeCount: openMt5Count,
    },
    {
      id: 'quotex',
      label: {
        en: 'Quotex Binary Bot',
        ta: 'Quotex Binary Bot',
        si: 'Quotex Binary Bot',
      },
      icon: Zap,
      accentClass: 'text-cyan-400',
      activeCount: openQuotexCount,
    },
    {
      id: 'pocket-option',
      label: {
        en: 'Pocket Option Bot',
        ta: 'Pocket Option Bot',
        si: 'Pocket Option Bot',
      },
      icon: Target,
      accentClass: 'text-violet-400',
      activeCount: openPocketCount,
    },
  ];

  const primaryLinks: {
    id: Extract<
      SidebarSectionId,
      'dashboard' | 'wallet' | 'profit' | 'tournaments' | 'strategy-effectiveness' | 'bot-maintenance' | 'coin-scanner-bot'
    >;
    label: Record<Language, string>;
    icon: React.ComponentType<{ className?: string }>;
    accentClass: string;
    rightText?: string;
    isNeutralBadge?: boolean;
  }[] = [
    {
      id: 'dashboard',
      label: { en: 'Dashboard', ta: 'Dashboard (முகப்பு)', si: 'Dashboard' },
      icon: LayoutDashboard,
      accentClass: 'text-emerald-400',
    },
    {
      id: 'coin-scanner-bot',
      label: { en: 'Coin Scanner Bot', ta: 'Coin Scanner (தனி பாட்)', si: 'Coin Scanner Bot' },
      icon: Radar,
      accentClass: 'text-cyan-400',
      rightText: 'SINGLE',
      isNeutralBadge: true,
    },
    {
      id: 'bot-maintenance',
      label: { en: 'Bot Maintenance', ta: 'Bot Maintenance (இயந்திர பராமரிப்பு)', si: 'Bot Maintenance' },
      icon: Bot,
      accentClass: 'text-indigo-400',
    },
    {
      id: 'wallet',
      label: { en: 'Wallet', ta: 'Wallet (பணப்பை)', si: 'Wallet' },
      icon: Wallet,
      accentClass: 'text-cyan-400',
    },
    {
      id: 'profit',
      label: { en: 'Profit', ta: 'Profit (லாபம்)', si: 'Profit' },
      icon: TrendingUp,
      accentClass: netProfitUsd >= 0 ? 'text-emerald-400' : 'text-red-400',
      rightText: formatSignedUsd(netProfitUsd),
    },
    {
      id: 'tournaments',
      label: {
        en: 'Tournaments',
        ta: 'Tournaments (போட்டிகள்)',
        si: 'Tournaments',
      },
      icon: Trophy,
      accentClass: 'text-amber-400',
      rightText: activeTournamentsCount > 0 ? `${activeTournamentsCount} LIVE` : undefined,
      isNeutralBadge: true,
    },
    {
      id: 'strategy-effectiveness',
      label: {
        en: 'Strategy Matrix',
        ta: 'Strategy Matrix (உத்தி அணி)',
        si: 'Strategy Matrix',
      },
      icon: LayoutGrid,
      accentClass: 'text-cyan-400',
    },
  ];

  const toolLinks: {
    id: Extract<SidebarSectionId, 'ai-assistant' | 'learning' | 'settings' | 'help-support' | 'community-feed'>;
    label: Record<Language, string>;
    icon: React.ComponentType<{ className?: string }>;
    accentClass: string;
  }[] = [
    {
      id: 'community-feed',
      label: { en: 'Community Feed', ta: 'Community (சமூக அரட்டை)', si: 'Community Feed' },
      icon: MessageSquare,
      accentClass: 'text-emerald-400',
    },
    {
      id: 'ai-assistant',
      label: { en: 'AI Assistant', ta: 'AI Assistant (உதவியாளர்)', si: 'AI Assistant' },
      icon: Sparkles,
      accentClass: 'text-cyan-300',
    },
    {
      id: 'learning',
      label: { en: 'Learning', ta: 'Learning (கற்றல்)', si: 'Learning' },
      icon: GraduationCap,
      accentClass: 'text-sky-400',
    },
    {
      id: 'settings',
      label: { en: 'Setting', ta: 'Setting (அமைப்பு)', si: 'Setting' },
      icon: Settings,
      accentClass: 'text-slate-300',
    },
    {
      id: 'help-support',
      label: { en: 'Help & Support', ta: 'Help Support (உதவி)', si: 'Help & Support' },
      icon: LifeBuoy,
      accentClass: 'text-amber-300',
    },
  ];

  const toggleGroupExpand = (groupId: BotGroupMeta['id']) => {
    setExpandedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const openBotGroup = (groupId: BotGroupMeta['id']) => {
    setExpandedGroups((prev) => ({ ...prev, [groupId]: true }));
    onNavigate(groupId, activeSection === groupId && activeSubMode !== 'HISTORY' ? activeSubMode : 'PAPER');
    onCloseMobile();
  };

  const renderContent = (compact: boolean) => (
    <div className="flex flex-col h-full min-h-0 bg-slate-950 border-r border-slate-800/90 select-none">
      {/* Sidebar Header */}
      <div className="h-14 px-3 flex items-center justify-between border-b border-slate-800/80 shrink-0">
        {!compact ? (
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-400 whitespace-nowrap truncate">
              {language === 'ta' ? 'வழிசெலுத்தல்' : language === 'si' ? 'මෙනුව' : 'TRADING SUITE'}
            </span>
          </div>
        ) : (
          <span className="mx-auto text-[10px] font-mono font-bold text-slate-500">NAV</span>
        )}

        {/* Mobile close button */}
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Desktop collapse button */}
        <button
          type="button"
          onClick={onToggleDesktopCollapse}
          aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
          title={compact ? 'Expand Sidebar' : 'Collapse Sidebar'}
          className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 border border-transparent hover:border-slate-800 transition-colors cursor-pointer"
        >
          {compact ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Scrollable Navigation Links */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2.5 py-3 space-y-4">
        {/* Core Section */}
        <div className="space-y-1">
          {!compact && (
            <div className="px-2 pb-1 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500">
              {language === 'ta' ? 'முதன்மை' : 'OVERVIEW'}
            </div>
          )}
          {primaryLinks.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label[language] || item.label.en}
                onClick={() => {
                  onNavigate(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer border ${
                  isActive
                    ? 'bg-slate-800/90 text-white border-slate-700 font-semibold'
                    : 'bg-transparent text-slate-300 border-transparent hover:bg-slate-900 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? item.accentClass : 'text-slate-400'}`} />
                  {!compact && (
                    <span className="whitespace-nowrap truncate">
                      {item.label[language] || item.label.en}
                    </span>
                  )}
                </div>
                {!compact && item.rightText && (
                  <span
                    className={`text-[11px] font-mono tabular-nums shrink-0 ${
                      item.isNeutralBadge
                        ? 'text-amber-400 font-semibold'
                        : netProfitUsd >= 0
                        ? 'text-emerald-400'
                        : 'text-red-400'
                    }`}
                  >
                    {item.rightText}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Multi-Mode Trading Bots */}
        <div className="space-y-1">
          {!compact && (
            <div className="px-2 pb-1 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500">
              {language === 'ta' ? 'வர்த்தக பாட்கள்' : 'TRADING BOTS'}
            </div>
          )}
          {botGroups.map((group) => {
            const GroupIcon = group.icon;
            const isGroupActive = activeSection === group.id;
            const isExpanded = Boolean(expandedGroups[group.id]);

            return (
              <div key={group.id} className="space-y-0.5">
                <div
                  className={`w-full flex items-center justify-between gap-1 rounded-lg text-xs font-medium transition-colors border ${
                    isGroupActive
                      ? 'bg-slate-900 text-white border-slate-700/80 font-semibold'
                      : 'bg-transparent text-slate-300 border-transparent hover:bg-slate-900 hover:text-white'
                  }`}
                >
                  <button
                    type="button"
                    title={group.label[language] || group.label.en}
                    onClick={() => openBotGroup(group.id)}
                    className="flex-1 flex items-center gap-2.5 px-2.5 py-2 min-w-0 text-left cursor-pointer"
                  >
                    <GroupIcon className={`w-4 h-4 shrink-0 ${isGroupActive ? group.accentClass : 'text-slate-400'}`} />
                    {!compact && (
                      <span className="whitespace-nowrap truncate">
                        {group.label[language] || group.label.en}
                      </span>
                    )}
                  </button>
                  {!compact && (
                    <div className="flex items-center gap-1 pr-1.5 shrink-0">
                      {group.activeCount > 0 && (
                        <span className="text-[10px] font-mono tabular-nums text-emerald-400">
                          {group.activeCount}
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label={`Toggle ${group.label.en} sub-menu`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleGroupExpand(group.id);
                        }}
                        className="p-1 rounded hover:bg-slate-800 text-slate-500 hover:text-slate-200 cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {!compact && isExpanded && (
                  <div className="pl-5 pr-1 py-0.5 space-y-0.5">
                    {SUB_MODE_ITEMS.map((sub) => {
                      const SubIcon = sub.icon;
                      const isSubActive = isGroupActive && activeSubMode === sub.id;
                      const subColor =
                        sub.id === 'PAPER'
                          ? 'text-emerald-400'
                          : sub.id === 'DEMO'
                          ? 'text-violet-400'
                          : sub.id === 'LIVE'
                          ? 'text-amber-400'
                          : 'text-sky-400';

                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            onNavigate(group.id, sub.id);
                            onCloseMobile();
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-[11px] font-mono transition-colors cursor-pointer border ${
                            isSubActive
                              ? 'bg-slate-800 text-white border-slate-700 font-bold'
                              : 'bg-transparent text-slate-400 border-transparent hover:bg-slate-900 hover:text-slate-200'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <SubIcon className={`w-3.5 h-3.5 shrink-0 ${isSubActive ? subColor : 'text-slate-500'}`} />
                            <span className="whitespace-nowrap truncate">
                              {sub.label[language] || sub.label.en}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Assistant, Academy & Support */}
        <div className="space-y-1">
          {!compact && (
            <div className="px-2 pb-1 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500">
              {language === 'ta' ? 'கருவிகள் & உதவி' : 'INTELLIGENCE & SUPPORT'}
            </div>
          )}
          {toolLinks.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label[language] || item.label.en}
                onClick={() => {
                  onNavigate(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer border ${
                  isActive
                    ? 'bg-slate-800/90 text-white border-slate-700 font-semibold'
                    : 'bg-transparent text-slate-300 border-transparent hover:bg-slate-900 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? item.accentClass : 'text-slate-400'}`} />
                {!compact && (
                  <span className="whitespace-nowrap truncate">
                    {item.label[language] || item.label.en}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Super Admin Users Directory (Visible strictly to Bootstrapped Super Admin) */}
        {isSuperAdmin && (
          <div className="space-y-1 pt-2 border-t border-slate-800/80">
            {!compact && (
              <div className="px-2 pb-1 text-[10px] font-mono font-bold uppercase tracking-wider text-amber-400/90">
                {language === 'ta' ? 'சூப்பர் அட்மின்' : 'SUPER ADMIN'}
              </div>
            )}
            <button
              type="button"
              title={language === 'ta' ? 'பயனர் விவரங்கள் (Users)' : 'Users & Details'}
              onClick={() => {
                onNavigate('super-admin-users');
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer border ${
                activeSection === 'super-admin-users'
                  ? 'bg-slate-800/90 text-white border-amber-500/50 font-semibold'
                  : 'bg-transparent text-slate-300 border-transparent hover:bg-slate-900 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck
                  className={`w-4 h-4 shrink-0 ${
                    activeSection === 'super-admin-users' ? 'text-amber-400' : 'text-amber-400/80'
                  }`}
                />
                {!compact && (
                  <span className="whitespace-nowrap truncate">
                    {language === 'ta' ? 'பயனர் விவரங்கள் (Admin)' : 'Users & Details'}
                  </span>
                )}
              </div>
              {!compact && (pendingUsersCount > 0 || totalUsersCount > 0) && (
                <span
                  className={`text-[11px] font-mono tabular-nums shrink-0 ${
                    pendingUsersCount > 0 ? 'text-amber-400 font-semibold' : 'text-slate-400'
                  }`}
                >
                  {pendingUsersCount > 0 ? `${pendingUsersCount} pend` : totalUsersCount}
                </span>
              )}
            </button>

            <button
              type="button"
              title={language === 'ta' ? 'Referral & Bot Offer திருத்தம்' : 'Referral & Offer Edit'}
              onClick={() => {
                onNavigate('super-admin-offers');
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer border ${
                activeSection === 'super-admin-offers'
                  ? 'bg-slate-800/90 text-white border-amber-500/50 font-semibold'
                  : 'bg-transparent text-slate-300 border-transparent hover:bg-slate-900 hover:text-white'
              }`}
            >
              <Tag
                className={`w-4 h-4 shrink-0 ${
                  activeSection === 'super-admin-offers' ? 'text-amber-400' : 'text-emerald-400'
                }`}
              />
              {!compact && (
                <span className="whitespace-nowrap truncate">
                  {language === 'ta' ? 'Referral & Bot Offers' : 'Referral & Offers Edit'}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Pinned Sign Out Footer */}
      {onSignOut && (
        <div className="shrink-0 border-t border-slate-800/80 p-2.5 space-y-1.5 bg-slate-950/95">
          {!compact && userEmail && (
            <div className="px-2 text-[10px] font-mono text-slate-400 truncate" title={userEmail}>
              {userEmail}
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onSignOut();
            }}
            title={language === 'ta' ? 'வெளியேறு (Sign Out)' : 'Sign Out'}
            aria-label="Sign Out"
            className={`w-full flex items-center ${
              compact ? 'justify-center px-2' : 'gap-2.5 px-2.5'
            } py-2 rounded-lg text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 transition-colors cursor-pointer`}
          >
            <LogOut className="w-4 h-4 shrink-0 text-rose-400" />
            {!compact && (
              <span className="whitespace-nowrap truncate">
                {language === 'ta' ? 'வெளியேறு (Sign Out)' : language === 'si' ? 'ඉවත් වන්න (Sign Out)' : 'Sign Out'}
              </span>
            )}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Sidebar */}
      <aside
        aria-label="Desktop Sidebar Navigation"
        className={`hidden lg:flex lg:flex-col shrink-0 h-full min-h-0 transition-all duration-200 ${
          isDesktopCollapsed ? 'w-16' : 'w-64'
        }`}
      >
        {renderContent(isDesktopCollapsed)}
      </aside>

      {/* Mobile / Tablet Slide-over Drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden flex overscroll-none">
          <div
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm touch-none"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            aria-label="Mobile Sidebar Navigation"
            className="relative z-10 w-72 max-w-[85vw] h-full min-h-0 shadow-2xl overscroll-contain"
          >
            {renderContent(false)}
          </aside>
        </div>
      )}
    </>
  );
};
