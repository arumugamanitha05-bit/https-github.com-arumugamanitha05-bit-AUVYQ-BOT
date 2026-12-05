import React, { useState } from 'react';
import {
  LifeBuoy,
  Send,
  Key,
  ShieldCheck,
  Flame,
  Zap,
  LineChart,
  Target,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Settings,
} from 'lucide-react';
import { Language } from '../../services/languageService';
import { DailyLossProtection, Mode } from '../../types/trading';
import { SidebarSectionId as NavSection } from '../../types/navigation';

interface HelpSupportDashboardProps {
  language?: Language;
  mode: Mode;
  telegramConfigured: boolean;
  connectedExchangeName: string | null;
  dailyLossProtection: DailyLossProtection;
  onNavigateToSection: (section: NavSection) => void;
  onOpenSettingsSubtab: (tab: 'exchanges' | 'notifications' | 'risk') => void;
  onNotify: (msg: string) => void;
}

interface FaqItem {
  id: string;
  title: Record<Language, string>;
  body: Record<Language, string>;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'tp-sl',
    title: {
      en: 'How does Futures TP 1, 2, 3 + Auto Breakeven Stop-Loss work?',
      ta: 'Futures-ல் TP 1, 2, 3 மற்றும் Stop-Loss எப்படி வேலை செய்கிறது?',
      si: 'Futures TP 1, 2, 3 සහ Stop-Loss ක්‍රියා කරන්නේ කෙසේද?',
    },
    body: {
      en: 'When Futures TP1 (+2%) is hit, the bot closes 40% of your position for profit and automatically raises your Stop-Loss to entry (breakeven). TP2 (+4%) closes 35% and moves SL to TP1, while TP3 (+6%) closes the final 25%. This stops winning trades from turning into losses.',
      ta: 'Futures வர்த்தகத்தில் TP1 (+2%) எட்டப்பட்டதும் 40% லாபம் எடுக்கப்பட்டு Stop-Loss தானாக Entry விலைக்கு (0% நஷ்டம்) மாற்றப்படும். TP2 (+4%) 35% மூடும் & SL TP1-க்கு உயர்த்தப்படும். TP3 (+6%) மீதமுள்ள 25% லாபத்தை எடுக்கும். இதனால் ஆரம்ப லாபம் நஷ்டமாக மாறாது.',
      si: 'TP1 (+2%) වෙත ළඟා වූ විට 40% ක් ලාභ ලෙස වසා Stop-Loss entry මිලට ගෙන එයි. TP2 (+4%) 35% ක් වසන අතර TP3 (+6%) ඉතිරි 25% වසයි.',
    },
  },
  {
    id: 'telegram',
    title: {
      en: 'How to connect Telegram Bot alerts for Crypto, MT5 & Quotex signals?',
      ta: 'Telegram Bot Alert-களை எப்படி இணைப்பது?',
      si: 'Telegram Bot ඇඟවීම් සම්බන්ධ කරන්නේ කෙසේද?',
    },
    body: {
      en: 'Create a bot via @BotFather on Telegram to get your Bot Token, send /start to your bot, then open Setting -> Notifications and click Auto-Detect Chat ID + Send Test Alert.',
      ta: 'Telegram-ல் @BotFather மூலம் Bot Token எடுத்து, உங்கள் Bot-க்கு /start அனுப்பவும். பிறகு Setting -> Notifications பகுதிக்கு சென்று Auto-Detect Chat ID & Test Alert கொடுத்து இணைக்கவும்.',
      si: 'Telegram @BotFather වෙතින් Bot Token ලබාගෙන Setting -> Notifications හි Auto-Detect Chat ID ඔබන්න.',
    },
  },
  {
    id: 'demo-live',
    title: {
      en: 'Why do Demo and Live modes require Exchange API Keys?',
      ta: 'Demo மற்றும் Live mode-க்கு ஏன் Exchange API Key தேவை?',
      si: 'Demo සහ Live සඳහා Exchange API Key අවශ්‍ය ඇයි?',
    },
    body: {
      en: 'Paper mode simulates trades locally without keys. Demo (Testnet) and Live (Mainnet) send signed orders to your real Binance/Bybit account, so API Key & Secret are required in Setting -> Exchange API Keys.',
      ta: 'Paper mode பயிற்சிக்கு API Key தேவையில்லை. ஆனால் Demo (Testnet) மற்றும் Live (Real Money) உங்கள் Binance/Bybit கணக்கில் நேரடியாக ஆர்டர் அனுப்புவதால் Setting-ல் API Key இணைக்க வேண்டும்.',
      si: 'Paper mode සඳහා API යතුරු අවශ්‍ය නොවේ. Demo සහ Live සඳහා Setting හි API යතුරු එක් කරන්න.',
    },
  },
  {
    id: 'mt5-binary',
    title: {
      en: 'How do MT5 Bot, Quotex Binary Bot & Pocket Option Bot modes work?',
      ta: 'MT5, Quotex & Pocket Option Bot எப்படி பயன்படுத்துவது?',
      si: 'MT5, Quotex සහ Pocket Option Bot භාවිතා කරන්නේ කෙසේද?',
    },
    body: {
      en: 'Each platform has isolated Paper, Demo, Live, and History tabs in the left sidebar. You can test Forex/Gold lots on MT5 or 1m-5m CALL/PUT expiries on Quotex & Pocket Option in Paper mode first, dispatch signals to Telegram, and review aggregated results in the Profit tab.',
      ta: 'இடது Sidebar-ல் உள்ள MT5, Quotex, Pocket Option பகுதிகளில் தனித்தனி Paper, Demo, Live மற்றும் History பக்கங்கள் உள்ளன. முதலில் Paper-ல் சோதனை செய்து, Telegram சிக்னல் அனுப்பி, Profit பக்கத்தில் மொத்த லாபத்தை பார்க்கலாம்.',
      si: 'වම් Sidebar හි ඇති MT5, Quotex සහ Pocket Option තුළ Paper, Demo, Live සහ History ටැබ් වෙන වෙනම ඇත.',
    },
  },
];

export const HelpSupportDashboard: React.FC<HelpSupportDashboardProps> = ({
  language = 'en',
  mode,
  telegramConfigured,
  connectedExchangeName,
  dailyLossProtection,
  onNavigateToSection,
  onOpenSettingsSubtab,
  onNotify,
}) => {
  const [openFaqId, setOpenFaqId] = useState<string>('tp-sl');
  const [copiedDiag, setCopiedDiag] = useState(false);

  const diagnosticSnapshot = [
    `Mode: ${mode}`,
    `Exchange: ${connectedExchangeName || 'Paper / Not Connected'}`,
    `Telegram Alerts: ${telegramConfigured ? 'Configured' : 'Not Configured'}`,
    `Daily Loss Guard: ${dailyLossProtection.currentDayLosses}/${dailyLossProtection.maxLossesPerDay} (${dailyLossProtection.isCircuitBreakerTripped ? 'TRIPPED' : 'ARMED'})`,
  ].join(' | ');

  const handleCopyDiag = () => {
    navigator.clipboard.writeText(diagnosticSnapshot);
    setCopiedDiag(true);
    onNotify('Copied system diagnostics summary.');
    setTimeout(() => setCopiedDiag(false), 1800);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-amber-400">
            {language === 'ta' ? 'உதவி மற்றும் வழிகாட்டி' : 'TRADER HELP & DIAGNOSTICS'}
          </span>
          <h1 className="text-2xl font-extrabold text-white tracking-tight mt-0.5 flex items-center gap-2">
            <LifeBuoy className="w-6 h-6 text-amber-400" />
            <span>{language === 'ta' ? 'Help & Support Center' : 'Help & Support Center'}</span>
          </h1>
          <p className="text-xs text-slate-400 font-mono mt-1">
            {language === 'ta'
              ? 'API இணைப்பு, Telegram Alerts, Futures TP 1/2/3 & Risk Guard வழிகாட்டி.'
              : 'Setup checklists, Telegram signal configuration, API troubleshooting & Futures risk protection guide.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopyDiag}
          className="px-3.5 py-2 rounded-lg text-xs font-mono font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer flex items-center gap-2"
        >
          {copiedDiag ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedDiag ? 'Copied Diagnostics' : 'Copy Diagnostics'}</span>
        </button>
      </div>

      {/* Setup Checklist */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono font-bold text-cyan-400 flex items-center gap-1.5">
              <Send className="w-4 h-4" /> Telegram Signal Bridge
            </span>
            <span className={`text-[11px] font-mono font-bold ${telegramConfigured ? 'text-emerald-400' : 'text-amber-400'}`}>
              {telegramConfigured ? 'READY' : 'SETUP NEEDED'}
            </span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Receive instant notifications when Spot, Futures TP1/TP2/TP3, MT5, or Quotex signals trigger.
          </p>
          <button
            type="button"
            onClick={() => onOpenSettingsSubtab('notifications')}
            className="text-xs font-mono font-bold text-cyan-300 hover:text-cyan-200 cursor-pointer flex items-center gap-1"
          >
            <Settings className="w-3.5 h-3.5" /> Open Notification Settings →
          </button>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono font-bold text-amber-400 flex items-center gap-1.5">
              <Key className="w-4 h-4" /> Exchange API Vault
            </span>
            <span className={`text-[11px] font-mono font-bold ${connectedExchangeName ? 'text-emerald-400' : 'text-slate-400'}`}>
              {connectedExchangeName ? 'CONNECTED' : 'PAPER ONLY'}
            </span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Connect Binance or Bybit Testnet (Demo) &amp; Mainnet (Live) keys with zero withdrawal permissions.
          </p>
          <button
            type="button"
            onClick={() => onOpenSettingsSubtab('exchanges')}
            className="text-xs font-mono font-bold text-amber-300 hover:text-amber-200 cursor-pointer flex items-center gap-1"
          >
            <Settings className="w-3.5 h-3.5" /> Configure Exchange Keys →
          </button>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono font-bold text-emerald-400 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" /> Daily Loss Guard
            </span>
            <span className="text-[11px] font-mono font-bold text-emerald-400 tabular-nums">
              {dailyLossProtection.currentDayLosses}/{dailyLossProtection.maxLossesPerDay}
            </span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Auto-pauses bots if daily loss limits hit so capital is preserved during volatile drawdowns.
          </p>
          <button
            type="button"
            onClick={() => onOpenSettingsSubtab('risk')}
            className="text-xs font-mono font-bold text-emerald-300 hover:text-emerald-200 cursor-pointer flex items-center gap-1"
          >
            <Settings className="w-3.5 h-3.5" /> Adjust Risk Limits →
          </button>
        </div>
      </div>

      {/* Quick Jump Links */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center gap-2.5">
        <span className="text-xs font-mono text-slate-400 mr-2">Quick Launch:</span>
        <button
          type="button"
          onClick={() => onNavigateToSection('crypto-futures')}
          className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-amber-300 flex items-center gap-1.5 cursor-pointer"
        >
          <Flame className="w-3.5 h-3.5" /> Crypto Future Bot
        </button>
        <button
          type="button"
          onClick={() => onNavigateToSection('mt5')}
          className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-sky-300 flex items-center gap-1.5 cursor-pointer"
        >
          <LineChart className="w-3.5 h-3.5" /> MT5 Bot
        </button>
        <button
          type="button"
          onClick={() => onNavigateToSection('quotex')}
          className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-cyan-300 flex items-center gap-1.5 cursor-pointer"
        >
          <Zap className="w-3.5 h-3.5" /> Quotex Bot
        </button>
        <button
          type="button"
          onClick={() => onNavigateToSection('pocket-option')}
          className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-violet-300 flex items-center gap-1.5 cursor-pointer"
        >
          <Target className="w-3.5 h-3.5" /> Pocket Option Bot
        </button>
      </div>

      {/* FAQ Accordion */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl divide-y divide-slate-800">
        {FAQ_ITEMS.map((faq) => {
          const isOpen = openFaqId === faq.id;
          return (
            <div key={faq.id}>
              <button
                type="button"
                onClick={() => setOpenFaqId(isOpen ? '' : faq.id)}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 transition-colors cursor-pointer"
              >
                <span className="text-sm font-bold text-white">
                  {faq.title[language] || faq.title.en}
                </span>
                {isOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>
              {isOpen && (
                <div className="px-5 pb-4 text-xs font-mono text-slate-300 leading-relaxed">
                  {faq.body[language] || faq.body.en}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
