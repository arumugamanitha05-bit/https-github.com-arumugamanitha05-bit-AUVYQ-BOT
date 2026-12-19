import React from 'react';
import {
  Zap,
  Bell,
  Globe,
  LogOut,
  Menu,
} from 'lucide-react';
import { BotModel, Mode, UserProfile } from '../types/trading';
import { Language } from '../services/languageService';
import { PWAInstallButton } from './PWAInstallButton';
import { ProfitTicker } from './Profit/ProfitTicker';

interface NavbarProps {
  activeTab?: 'home' | 'bots' | 'education' | 'demo-api' | 'history' | 'settings';
  setActiveTab?: (tab: 'home' | 'bots' | 'education' | 'demo-api' | 'history' | 'settings') => void;
  mode?: Mode;
  setMode?: (mode: Mode) => void;
  bots?: BotModel[];
  profile?: UserProfile;
  language?: Language;
  onOpenNotifications?: () => void;
  onOpenProfitHub?: () => void;
  onOpenCopilot?: () => void;
  onOpenQuickTrade?: () => void;
  onOpenReferrals?: () => void;
  onToggleTheme?: () => void;
  onToggleLanguage: () => void;
  onChangeTimezone?: (timezone: string) => void;
  onToggleMobileSidebar?: () => void;
  onTriggerPanic?: () => void;
  unreadCount?: number;
  netProfitUsd?: number;
  pnlScope?: 'ALL' | Mode;
  onOpenProSuite?: () => void;
  onSignOut?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  setActiveTab,
  mode = 'PAPER',
  bots = [],
  profile,
  language,
  netProfitUsd,
  pnlScope,
  onOpenNotifications,
  onOpenProfitHub,
  onToggleLanguage,
  onToggleMobileSidebar,
  unreadCount = 3,
  onOpenProSuite,
  onSignOut,
}) => {
  const currentLang: Language = language || profile?.language || 'en';

  return (
    <header className="shrink-0 relative z-40 bg-slate-900/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-800/80 transition-colors w-full max-w-full overflow-hidden shadow-sm">
      <div className="max-w-full mx-auto px-2.5 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-2 h-14 sm:h-16 min-w-0">

          {/* Item 1: Three-Line Sidebar Menu Button + AUVYQ BOT Logo & Brand (Protected shrink-0) */}
          <div className="flex items-center gap-2 shrink-0">
            {onToggleMobileSidebar && (
              <button
                type="button"
                onClick={onToggleMobileSidebar}
                aria-label="Toggle Navigation Sidebar"
                title="Menu / Sidebar"
                className="shrink-0 inline-flex items-center justify-center p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-white border border-slate-700 transition-colors cursor-pointer shadow-sm"
              >
                <Menu className="w-5 h-5" />
              </button>
            )}
            <button
              onClick={() => setActiveTab && setActiveTab('home')}
              className="flex items-center gap-1.5 sm:gap-2.5 text-left group focus:outline-none shrink-0"
            >
              <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-gradient-to-tr from-emerald-600 via-teal-500 to-cyan-400 p-0.5 flex items-center justify-center shadow-lg shadow-emerald-500/10 group-hover:shadow-emerald-500/25 transition-all shrink-0">
                <div className="w-full h-full bg-slate-950 rounded-[7px] sm:rounded-[9px] flex items-center justify-center">
                  <Zap className="w-3.5 h-3.5 sm:w-5 sm:h-5 text-emerald-400 fill-emerald-400/20" />
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[13px] sm:text-xl font-extrabold tracking-tight text-white font-sans whitespace-nowrap">
                  AUVYQ <span className="hidden sm:inline text-emerald-400 font-mono text-xs sm:text-sm font-semibold">BOT</span>
                </span>
                <span className="hidden sm:flex h-2 w-2 relative ml-1 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
              </div>
            </button>
          </div>

          {/* Right Section: Profit Ticker, Pro Suite, PWA, Bell, Language */}
          <div className="flex-1 min-w-0 overflow-x-auto no-scrollbar">
            <div className="flex items-center justify-end gap-1 sm:gap-2 w-max min-w-full">
              <ProfitTicker
                bots={bots}
                mode={mode}
                language={currentLang}
                netProfitUsd={netProfitUsd}
                pnlScope={pnlScope}
                onClick={() => {
                  if (onOpenProfitHub) {
                    onOpenProfitHub();
                  } else if (setActiveTab) {
                    setActiveTab('bots');
                  }
                }}
              />

              <button
                onClick={onOpenProSuite}
                className="flex items-center space-x-1 sm:space-x-1.5 px-2 sm:px-3 py-1.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-extrabold rounded-xl text-xs shadow-md shadow-amber-500/20 transition-all transform hover:scale-105 shrink-0"
                title="Cross-Exchange Arbitrage & Auto-Rebalance"
              >
                <Zap className="w-3.5 h-3.5 fill-slate-950" />
                <span className="hidden sm:inline">Pro Suite</span>
              </button>

              <PWAInstallButton language={currentLang} />

              {/* Item 2: Notification Bell */}
              <button
                onClick={onOpenNotifications}
                className="relative p-1.5 sm:p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 hover:border-slate-700 transition-all focus:outline-none focus:ring-2 focus:ring-emerald-500/30 group shrink-0"
                title="Notifications & News Wire"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400 group-hover:scale-110 transition-transform" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-[9px] font-mono font-bold text-slate-950 shadow-sm animate-pulse">
                    {unreadCount}
                  </span>
                )}
              </button>

              {/* Item 3: Language Switcher */}
              <button
                onClick={onToggleLanguage}
                className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 sm:py-2 text-xs font-mono font-bold bg-slate-900 hover:bg-slate-800 text-emerald-400 hover:text-emerald-300 border border-slate-800 hover:border-slate-700 rounded-xl transition-all shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 shrink-0"
                title="Switch Language (English / தமிழ் / සිංහල)"
                aria-label="Switch Language"
              >
                <Globe className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-400 shrink-0" />
                <span className="text-[11px] sm:text-xs whitespace-nowrap">
                  {currentLang === 'ta' ? 'தமிழ்' : currentLang === 'si' ? 'සිංහල' : 'EN'}
                </span>
              </button>

              {/* Item 4: Quick Sign Out Button */}
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 sm:py-2 text-xs font-mono font-semibold bg-slate-900 hover:bg-rose-500/15 text-slate-300 hover:text-rose-300 border border-slate-800 hover:border-rose-500/40 rounded-xl transition-all shadow-sm focus:outline-none focus:ring-2 focus:ring-rose-500/30 shrink-0 cursor-pointer"
                  title={currentLang === 'ta' ? 'கணக்கிலிருந்து வெளியேறு (Sign Out)' : 'Sign Out'}
                  aria-label="Sign Out"
                >
                  <LogOut className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-400 shrink-0" />
                  <span className="hidden md:inline text-[11px] whitespace-nowrap">
                    {currentLang === 'ta' ? 'வெளியேறு' : currentLang === 'si' ? 'ඉවත් වන්න' : 'Sign Out'}
                  </span>
                </button>
              )}

            </div>
          </div>

        </div>
      </div>
    </header>
  );
};
