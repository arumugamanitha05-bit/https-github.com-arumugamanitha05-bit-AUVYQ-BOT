import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Search,
  TrendingUp,
  TrendingDown,
  Minus,
  Flame,
  Clock,
  ExternalLink,
  RotateCw,
  Zap,
  Radio,
  ChevronRight,
  BarChart3,
  Calendar,
  Globe,
  AlertTriangle,
} from 'lucide-react';
import {
  CryptoNewsItem,
  ForexCalendarEvent,
  NewsCategory,
  NewsSentiment,
} from '../../types/trading';
import { newsService } from '../../services/newsService';
import { Language } from '../../services/languageService';
import { sanitizeExternalHttpUrl } from '../../utils/safeUrl';

export type NewsWireTab = 'CRYPTO' | 'FOREX' | 'CALENDAR';

interface NewsDrawerModalProps {
  isOpen: boolean;
  onClose: () => void;
  news: CryptoNewsItem[];
  onSelectNews: (item: CryptoNewsItem) => void;
  onRefreshNews: () => void;
  isRefreshing?: boolean;
  liveFeedsActive?: string[];
  language?: Language;
  initialTab?: NewsWireTab;
}

export const NewsDrawerModal: React.FC<NewsDrawerModalProps> = ({
  isOpen,
  onClose,
  news,
  onSelectNews,
  onRefreshNews,
  isRefreshing = false,
  liveFeedsActive = [],
  language = 'en',
  initialTab = 'CRYPTO',
}) => {
  const [activeTab, setActiveTab] = useState<NewsWireTab>(initialTab);
  const [selectedCategory, setSelectedCategory] = useState<NewsCategory>('ALL');
  const [selectedSentiment, setSelectedSentiment] = useState<NewsSentiment | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Forex & Gold Live RSS State
  const [forexNews, setForexNews] = useState<CryptoNewsItem[]>([]);
  const [forexFeedsActive, setForexFeedsActive] = useState<string[]>([]);
  const [isForexLoading, setIsForexLoading] = useState(false);
  const [forexError, setForexError] = useState<string | null>(null);

  // Forex Factory Economic Calendar State
  const [calendarEvents, setCalendarEvents] = useState<ForexCalendarEvent[]>([]);
  const [isCalendarLoading, setIsCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [calendarFilter, setCalendarFilter] = useState<'ALL' | 'RED_FOLDER' | 'UPCOMING'>('ALL');
  const [calendarCurrency, setCalendarCurrency] = useState<string>('ALL');

  const forexSeqRef = React.useRef(0);
  const calendarSeqRef = React.useRef(0);

  const loadForexNews = async (forceRefresh = false) => {
    const seq = ++forexSeqRef.current;
    setIsForexLoading(true);
    setForexError(null);
    try {
      const res = await newsService.fetchLiveForexNews(forceRefresh, language);
      if (seq !== forexSeqRef.current) return;
      setForexNews(res.items);
      setForexFeedsActive(res.feedsActive);
    } catch (err: any) {
      if (seq !== forexSeqRef.current) return;
      setForexError(err?.message || 'Unable to load Forex & Gold wire.');
    } finally {
      if (seq === forexSeqRef.current) {
        setIsForexLoading(false);
      }
    }
  };

  const loadCalendar = async (forceRefresh = false) => {
    const seq = ++calendarSeqRef.current;
    setIsCalendarLoading(true);
    setCalendarError(null);
    try {
      const res = await newsService.fetchForexCalendar(forceRefresh, language);
      if (seq !== calendarSeqRef.current) return;
      setCalendarEvents(res.events);
    } catch (err: any) {
      if (seq !== calendarSeqRef.current) return;
      setCalendarError(err?.message || 'Unable to load Forex Factory calendar.');
    } finally {
      if (seq === calendarSeqRef.current) {
        setIsCalendarLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    if (activeTab === 'FOREX') {
      void loadForexNews(false);
    } else if (activeTab === 'CALENDAR') {
      void loadCalendar(false);
    }
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (activeTab === 'FOREX') void loadForexNews(false);
      else if (activeTab === 'CALENDAR') void loadCalendar(false);
    }, 45_000);
    return () => clearInterval(timer);
  }, [isOpen, activeTab, language]);

  const activeNewsList = activeTab === 'FOREX' ? forexNews : news;
  const filteredNews = useMemo(
    () => newsService.filterNews(activeNewsList, selectedCategory, selectedSentiment, searchQuery),
    [activeNewsList, selectedCategory, selectedSentiment, searchQuery]
  );
  const sentimentStats = useMemo(
    () => newsService.calculateSentimentStats(activeNewsList),
    [activeNewsList]
  );

  const filteredCalendar = useMemo(() => {
    return calendarEvents.filter((ev) => {
      if (calendarFilter === 'RED_FOLDER' && !ev.isRedFolder) return false;
      if (calendarFilter === 'UPCOMING' && ev.minutesUntil < -15) return false;
      if (calendarCurrency !== 'ALL' && ev.country !== calendarCurrency) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const titleMatch =
          ev.title.toLowerCase().includes(q) ||
          (ev.titleTa && ev.titleTa.toLowerCase().includes(q)) ||
          (ev.titleSi && ev.titleSi.toLowerCase().includes(q)) ||
          ev.country.toLowerCase().includes(q);
        if (!titleMatch) return false;
      }
      return true;
    });
  }, [calendarEvents, calendarFilter, calendarCurrency, searchQuery]);

  const redFolderUpcomingCount = useMemo(
    () => calendarEvents.filter((e) => e.isRedFolder && e.minutesUntil >= -15).length,
    [calendarEvents]
  );

  if (!isOpen) return null;

  const cryptoCategories: { label: string; value: NewsCategory }[] = [
    { label: language === 'ta' ? 'அனைத்தும்' : 'All News', value: 'ALL' },
    { label: language === 'ta' ? 'முக்கியம் 🔥' : 'Breaking 🔥', value: 'BREAKING' },
    { label: 'Bitcoin ₿', value: 'BITCOIN' },
    { label: 'Ethereum Ξ', value: 'ETHEREUM' },
    { label: 'Altcoins ⚡', value: 'ALTCOINS' },
    { label: 'Macro 🌐', value: 'MACRO' },
    { label: 'Regulation 🏛️', value: 'REGULATION' },
  ];

  const forexCategories: { label: string; value: NewsCategory }[] = [
    { label: language === 'ta' ? 'அனைத்தும்' : 'All Forex & Gold', value: 'ALL' },
    { label: language === 'ta' ? 'நாணய ஜோடிகள்' : 'Forex Pairs', value: 'FOREX' },
    { label: language === 'ta' ? 'தங்கம் XAU/USD' : 'Gold & Metals', value: 'GOLD' },
    { label: language === 'ta' ? 'தொழில்நுட்பம் TA' : 'Technical Analysis', value: 'TECHNICAL' },
    { label: 'Macro / Central Banks', value: 'MACRO' },
  ];

  const activeCategories = activeTab === 'FOREX' ? forexCategories : cryptoCategories;
  const anyRefreshing =
    activeTab === 'CRYPTO'
      ? isRefreshing
      : activeTab === 'FOREX'
      ? isForexLoading
      : isCalendarLoading;

  const handleTabChange = (tab: NewsWireTab) => {
    setActiveTab(tab);
    setSelectedCategory('ALL');
    setSelectedSentiment('ALL');
    setSearchQuery('');
  };

  const handleSyncActiveTab = () => {
    if (activeTab === 'CRYPTO') onRefreshNews();
    else if (activeTab === 'FOREX') void loadForexNews(true);
    else void loadCalendar(true);
  };

  const formatCountdown = (mins: number) => {
    if (mins >= -15 && mins <= 0) return language === 'ta' ? 'இப்போது' : 'LIVE NOW';
    if (mins < -15) {
      const ago = Math.abs(mins);
      if (ago < 60) return `${ago}m ago`;
      const h = Math.floor(ago / 60);
      return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
    }
    if (mins < 60) return `In ${mins}m`;
    const h = Math.floor(mins / 60);
    const remM = mins % 60;
    if (h < 24) return `In ${h}h ${remM}m`;
    return `In ${Math.floor(h / 24)}d`;
  };

  const calendarCurrencies = ['ALL', 'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl h-[90vh] max-h-[880px] shadow-2xl flex flex-col text-slate-100 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Bar */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-3 bg-slate-900 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-400">
              {activeTab === 'CALENDAR' ? (
                <Calendar className="w-5 h-5 text-rose-400" />
              ) : activeTab === 'FOREX' ? (
                <Globe className="w-5 h-5 text-cyan-400" />
              ) : (
                <Zap className="w-5 h-5" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white font-mono">
                  {activeTab === 'CRYPTO'
                    ? language === 'ta'
                      ? 'நேரடி கிரிப்டோ செய்திகள்'
                      : 'LIVE CRYPTO WIRE & NEWS'
                    : activeTab === 'FOREX'
                    ? language === 'ta'
                      ? 'ஃபாரெக்ஸ், தங்கம் & தொழில்நுட்ப செய்திகள்'
                      : 'FOREX, GOLD & TECHNICAL WIRE'
                    : language === 'ta'
                    ? 'ஃபாரெக்ஸ் ஃபேக்டரி பொருளாதார நாட்காட்டி'
                    : 'FOREX FACTORY ECONOMIC CALENDAR'}
                </h2>
                <span className="flex h-2 w-2 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {activeTab === 'CRYPTO'
                  ? liveFeedsActive.length > 0
                    ? `Live RSS Feeds: ${liveFeedsActive.join(' · ')}`
                    : 'CoinDesk · Cointelegraph · Decrypt · CryptoSlate'
                  : activeTab === 'FOREX'
                  ? forexFeedsActive.length > 0
                    ? `Live Feeds: ${forexFeedsActive.join(' · ')}`
                    : 'Investing.com (Forex, Gold & Technicals) · ForexLive · ActionForex'
                  : language === 'ta'
                  ? 'சிவப்பு நிறக் குறியீடு (Red Folder) கொண்ட முக்கிய பொருளாதாரச் செய்தி நேரங்கள்'
                  : 'Forex Factory Weekly Schedule · Red Folder High-Impact Volatility Alerts'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleSyncActiveTab}
              disabled={anyRefreshing}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-emerald-300 rounded-lg text-xs font-mono border border-slate-700 transition-colors"
              title="Sync latest live data"
            >
              <RotateCw className={`w-3.5 h-3.5 text-emerald-400 ${anyRefreshing ? 'animate-spin' : ''}`} />
              <span>{anyRefreshing ? 'Syncing...' : 'Sync Live Feeds'}</span>
            </button>

            <button
              onClick={handleSyncActiveTab}
              disabled={anyRefreshing}
              className="sm:hidden p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg transition-colors border border-slate-700"
              title="Sync latest feed"
            >
              <RotateCw className={`w-4 h-4 ${anyRefreshing ? 'animate-spin text-emerald-400' : ''}`} />
            </button>

            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Wire Mode Switcher (Crypto | Forex & Gold | Forex Factory Red-Folder Calendar) */}
        <div className="px-4 py-2.5 bg-slate-950 border-b border-slate-800 flex items-center gap-2 overflow-x-auto scrollbar-none shrink-0">
          <button
            onClick={() => handleTabChange('CRYPTO')}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold whitespace-nowrap transition-colors border ${
              activeTab === 'CRYPTO'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/50'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            {language === 'ta' ? `கிரிப்டோ செய்திகள் (${news.length})` : `Crypto Wire (${news.length})`}
          </button>
          <button
            onClick={() => handleTabChange('FOREX')}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold whitespace-nowrap transition-colors border ${
              activeTab === 'FOREX'
                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/50'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            {language === 'ta' ? 'ஃபாரெக்ஸ் & தங்கம்' : 'Forex & Gold (Investing · ForexLive)'}
          </button>
          <button
            onClick={() => handleTabChange('CALENDAR')}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold whitespace-nowrap transition-colors border flex items-center gap-1.5 ${
              activeTab === 'CALENDAR'
                ? 'bg-rose-500/15 text-rose-300 border-rose-500/50'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            <span className="inline-block w-2 h-2 rounded-sm bg-rose-500" />
            <span>
              {language === 'ta' ? 'பொருளாதார நாட்காட்டி' : 'Forex Factory Calendar'}
              {redFolderUpcomingCount > 0 ? ` (${redFolderUpcomingCount} Red)` : ''}
            </span>
          </button>
        </div>

        {/* Sentiment Meter Bar (News Tabs) OR Red Folder Legend (Calendar Tab) */}
        {activeTab !== 'CALENDAR' ? (
          <div className="px-4 py-2.5 bg-slate-950/70 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs font-mono shrink-0">
            <div className="flex items-center gap-3">
              <span className="text-slate-400 flex items-center gap-1">
                <BarChart3 className="w-3.5 h-3.5 text-slate-400" />
                <span>Sentiment Index:</span>
              </span>
              <span
                className={`font-bold px-2 py-0.5 rounded ${
                  sentimentStats.overall === 'BULLISH'
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : sentimentStats.overall === 'BEARISH'
                    ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                    : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                }`}
              >
                {sentimentStats.score}/100 · {sentimentStats.overall}
              </span>
            </div>

            <div className="flex items-center gap-3 text-[11px]">
              <span className="text-emerald-400">🟢 {sentimentStats.bullishPct}% Bullish</span>
              <span className="text-slate-500">|</span>
              <span className="text-amber-400">🟡 {sentimentStats.neutralPct}% Neutral</span>
              <span className="text-slate-500">|</span>
              <span className="text-red-400">🔴 {sentimentStats.bearishPct}% Bearish</span>
            </div>
          </div>
        ) : (
          <div className="px-4 py-2.5 bg-slate-950/70 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs font-mono shrink-0">
            <div className="flex items-center gap-2 text-rose-300">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
              <span>
                {language === 'ta'
                  ? 'சிவப்பு கோப்பு (Red Folder) நேரங்களில் +/- 15 நிமிடம் Binary/Forex எச்சரிக்கை!'
                  : 'Red Folder = High Impact Volatility (Avoid binary entries +/- 15m around release)'}
              </span>
            </div>
            <div className="flex items-center gap-3 text-[11px] tabular-nums">
              <span className="text-rose-400 font-bold">■ HIGH (Red)</span>
              <span className="text-amber-400">■ MEDIUM (Orange)</span>
              <span className="text-slate-400">■ LOW</span>
            </div>
          </div>
        )}

        {/* Search & Filter Controls */}
        <div className="p-3 sm:p-4 border-b border-slate-800 space-y-3 bg-slate-900/60 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'CALENDAR'
                  ? 'Search calendar events (e.g. CPI, NFP, FOMC, USD, EUR)...'
                  : activeTab === 'FOREX'
                  ? 'Search EUR/USD, GBP/USD, Gold, XAU, Fed, Technicals...'
                  : 'Search news, symbols (e.g. BTC, Solana), or sources...'
              }
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs sm:text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500/70"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs"
              >
                Clear
              </button>
            )}
          </div>

          {activeTab !== 'CALENDAR' ? (
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1">
              {activeCategories.map((c) => (
                <button
                  key={c.value}
                  onClick={() => setSelectedCategory(c.value)}
                  className={`px-3 py-1 rounded-lg text-xs font-mono font-medium whitespace-nowrap transition-colors shrink-0 ${
                    selectedCategory === c.value
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'bg-slate-800/80 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {[
                  { id: 'ALL' as const, label: 'All Week' },
                  { id: 'RED_FOLDER' as const, label: '🔴 Red Folder Only' },
                  { id: 'UPCOMING' as const, label: '⏳ Upcoming' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setCalendarFilter(opt.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-mono font-medium transition-colors ${
                      calendarFilter === opt.id
                        ? 'bg-rose-500 text-white font-bold'
                        : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
                {calendarCurrencies.map((ccy) => (
                  <button
                    key={ccy}
                    onClick={() => setCalendarCurrency(ccy)}
                    className={`px-2 py-1 rounded text-[11px] font-mono transition-colors ${
                      calendarCurrency === ccy
                        ? 'bg-cyan-500 text-slate-950 font-bold'
                        : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {ccy}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Mobile Sync Button */}
          <button
            onClick={handleSyncActiveTab}
            disabled={anyRefreshing}
            className="sm:hidden w-full flex items-center justify-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-emerald-300 rounded-lg text-xs font-mono border border-slate-700 transition-colors"
          >
            <Radio className="w-3.5 h-3.5 text-emerald-400" />
            <span>{anyRefreshing ? 'Syncing Live Wire...' : 'Sync Live Feeds'}</span>
          </button>
        </div>

        {/* Main Content Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
          {activeTab === 'CALENDAR' ? (
            calendarError ? (
              <div className="p-6 text-center text-rose-300 text-xs font-mono bg-rose-500/10 border border-rose-500/30 rounded-xl">
                {calendarError}
              </div>
            ) : filteredCalendar.length === 0 ? (
              <div className="h-48 flex flex-col items-center justify-center text-center p-6 text-slate-400">
                <p className="text-sm">
                  {isCalendarLoading
                    ? 'Fetching Forex Factory weekly economic calendar...'
                    : 'No economic events matched your selected filter.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredCalendar.map((ev) => {
                  const isUpcomingHot = ev.isRedFolder && ev.minutesUntil >= -15 && ev.minutesUntil <= 120;
                  const eventTitle =
                    language === 'ta' && ev.titleTa
                      ? ev.titleTa
                      : language === 'si' && ev.titleSi
                      ? ev.titleSi
                      : ev.title;
                  const localTimeStr = new Date(ev.timestamp).toLocaleString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  return (
                    <div
                      key={ev.id}
                      className={`p-3 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                        isUpcomingHot
                          ? 'bg-rose-950/30 border-rose-500/50'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold border ${
                              ev.impact === 'HIGH'
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                                : ev.impact === 'MEDIUM'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            {ev.impact === 'HIGH' ? '🔴 RED FOLDER' : ev.impact}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-bold border border-slate-700">
                            {ev.country}
                          </span>
                          <span className="text-slate-400 tabular-nums">{localTimeStr}</span>
                          <span
                            className={`tabular-nums font-semibold ${
                              isUpcomingHot
                                ? 'text-rose-400'
                                : ev.minutesUntil >= 0
                                ? 'text-emerald-400'
                                : 'text-slate-500'
                            }`}
                          >
                            · {formatCountdown(ev.minutesUntil)}
                          </span>
                        </div>
                        <h4 className="text-sm font-semibold text-white leading-snug">
                          {eventTitle}
                        </h4>
                        {language !== 'en' && eventTitle !== ev.title && (
                          <p className="text-[11px] text-slate-500 font-mono">{ev.title}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-3 text-xs font-mono tabular-nums shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800/80">
                        {ev.actual && (
                          <div className="text-right">
                            <span className="block text-[10px] text-slate-500">ACTUAL</span>
                            <span className="text-emerald-400 font-bold">{ev.actual}</span>
                          </div>
                        )}
                        <div className="text-right">
                          <span className="block text-[10px] text-slate-500">FORECAST</span>
                          <span className="text-slate-200 font-semibold">{ev.forecast}</span>
                        </div>
                        <div className="text-right">
                          <span className="block text-[10px] text-slate-500">PREVIOUS</span>
                          <span className="text-slate-400">{ev.previous}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : forexError && activeTab === 'FOREX' ? (
            <div className="p-6 text-center text-rose-300 text-xs font-mono bg-rose-500/10 border border-rose-500/30 rounded-xl">
              {forexError}
            </div>
          ) : filteredNews.length === 0 ? (
            <div className="h-48 flex flex-col items-center justify-center text-center p-6 text-slate-400">
              <p className="text-sm">
                {activeNewsList.length === 0
                  ? anyRefreshing
                    ? 'Fetching live headlines...'
                    : 'No live news loaded yet. Tap Sync Live Feeds to fetch latest headlines.'
                  : 'No news updates matched your search or filters.'}
              </p>
              {activeNewsList.length > 0 && (
                <button
                  onClick={() => {
                    setSelectedCategory('ALL');
                    setSelectedSentiment('ALL');
                    setSearchQuery('');
                  }}
                  className="mt-3 text-xs text-emerald-400 hover:underline"
                >
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            filteredNews.map((item) => (
              <div
                key={item.id}
                onClick={() => onSelectNews(item)}
                className="p-3 sm:p-4 bg-slate-950/70 hover:bg-slate-800/60 border border-slate-800 hover:border-slate-700 rounded-xl cursor-pointer transition-all group flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                        item.sentiment === 'BULLISH'
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : item.sentiment === 'BEARISH'
                          ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                          : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                      }`}
                    >
                      {item.sentiment === 'BULLISH' && <TrendingUp className="w-2.5 h-2.5" />}
                      {item.sentiment === 'BEARISH' && <TrendingDown className="w-2.5 h-2.5" />}
                      {item.sentiment === 'NEUTRAL' && <Minus className="w-2.5 h-2.5" />}
                      <span>{item.sentiment}</span>
                    </span>

                    {item.impact === 'HIGH' && (
                      <span className="inline-flex items-center gap-0.5 text-amber-400 font-mono text-[10px] bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                        <Flame className="w-2.5 h-2.5 fill-amber-400" />
                        <span>HIGH</span>
                      </span>
                    )}

                    <span className="text-emerald-400 font-semibold text-xs font-mono">
                      {item.source}
                    </span>

                    <span className="text-slate-500 text-xs font-mono">·</span>

                    <span className="text-slate-400 text-xs font-mono flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3 text-slate-500" />
                      {item.timestamp}
                      {Number.isFinite(item.publishedAt) && item.publishedAt > 0 && (
                        <span className="text-slate-500 text-[11px]">
                          ({new Date(item.publishedAt).toLocaleString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })})
                        </span>
                      )}
                    </span>
                  </div>

                  {(() => {
                    const localized = newsService.getLocalizedNews(item, language);
                    return (
                      <>
                        <h3 className="text-sm font-semibold text-white group-hover:text-emerald-300 transition-colors leading-snug">
                          {localized.title}
                        </h3>

                        <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed font-sans">
                          {localized.summary}
                        </p>
                      </>
                    );
                  })()}
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 shrink-0 pt-2 sm:pt-0 border-t border-slate-800/80 sm:border-t-0">
                  <div className="flex items-center gap-1.5">
                    {item.relatedSymbols.slice(0, 2).map((s) => (
                      <span
                        key={s}
                        className="bg-slate-800 text-slate-300 font-mono text-[10px] px-1.5 py-0.5 rounded border border-slate-700"
                      >
                        {s}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    {sanitizeExternalHttpUrl(item.url) && (
                      <a
                        href={sanitizeExternalHttpUrl(item.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="p-1 text-slate-400 hover:text-emerald-300 hover:bg-slate-800 rounded transition-colors"
                        title={`Open original ${item.source} article`}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <span className="text-emerald-400 text-xs font-mono flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
                      <span>{language === 'ta' ? 'முழுச் செய்தி & தமிழ்' : 'Read Full & Translate'}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-3 sm:p-4 border-t border-slate-800 bg-slate-950 flex items-center justify-between text-xs text-slate-400 shrink-0">
          <div className="flex items-center gap-2 font-mono text-[11px]">
            {activeTab === 'CALENDAR' ? (
              <span>
                Showing {filteredCalendar.length} of {calendarEvents.length} economic events
              </span>
            ) : (
              <span>
                Showing {filteredNews.length} of {activeNewsList.length} updates
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs transition-colors"
          >
            Close Feed
          </button>
        </div>
      </div>
    </div>
  );
};
