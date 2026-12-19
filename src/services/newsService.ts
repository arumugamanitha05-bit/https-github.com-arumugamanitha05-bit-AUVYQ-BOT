import { CryptoNewsItem, ForexCalendarEvent, NewsCategory, NewsSentiment, NewsImpact } from '../types/trading';
import { Language } from './languageService';
import { formatRelativeTimestamp } from './rssNewsParser';

export const INITIAL_CRYPTO_NEWS: CryptoNewsItem[] = [
  {
    id: 'news-1',
    title: 'Bitcoin Spot ETFs Cross $1.4B Daily Inflow as Institutional Demand Surges',
    summary: 'Global asset managers report historic single-day net inflows into spot Bitcoin ETF vehicles, pushing institutional holdings above 1.15M BTC. Volatility compression signals potential upside breakout.',
    titleTa: 'பிட்காயின் ஸ்பாட் ETF முதலீடு ஒரே நாளில் $1.4 பில்லியனைத் தாண்டியது!',
    summaryTa: 'உலகளாவிய நிதி நிறுவனங்கள் பிட்காயின் ETF-ல் சாதனை அளவாக $1.4B முதலீடு செய்துள்ளன. சந்தை நிறுவனங்களின் வசமுள்ள BTC அளவு 1.15 மில்லியனைத் தாண்டியது.',
    titleSi: 'බිට්කොයින් ETF වෙත දිනකට ඩොලර් බිලියන 1.4 ක අතිවිශාල ආයෝජනයක්!',
    summarySi: 'ගෝලීය මුල්‍ය ආයතන බිට්කොයින් ETF වෙත ඓතිහාසික ලෙස ඩොලර් බිලියන 1.4 ක ආයෝජන ගලා ඒමක් වාර්තා කරයි.',
    source: 'Bloomberg Crypto',
    timestamp: 'Just now',
    publishedAt: Date.now() - 1000 * 60 * 2,
    sentiment: 'BULLISH',
    impact: 'HIGH',
    category: 'BITCOIN',
    relatedSymbols: ['BTC/USDT'],
    suggestedStrategy: 'GRID',
    readTime: '2 min read',
    author: 'Helena Vance'
  },
  {
    id: 'news-2',
    title: 'Federal Reserve Holds Interest Rates Steady, Signals Controlled Inflation Outlook',
    summary: 'FOMC leaves benchmark rates unchanged. Chair Powell notes macro stability and liquidity improvements across risk assets, boosting speculative sentiment across digital asset markets.',
    titleTa: 'அமெரிக்க ஃபெடரல் ரிசர்வ் வட்டி விகிதத்தை நிலையாக வைத்திருக்கிறது',
    summaryTa: 'வட்டி விகிதத்தில் மாற்றமில்லை என அமெரிக்கா அறிவித்துள்ளது. இது கிரிப்டோ மற்றும் பங்குச் சந்தைகளில் நேர்மறையான ஏற்றத்தைத் தூண்டியுள்ளது.',
    titleSi: 'ඇමෙරිකානු මහ බැංකුව පොලී අනුපාත වෙනස් නොකර තබා ගනී',
    summarySi: 'පොලී අනුපාත වෙනස් නොකර තබා ගැනීමට ඇමෙරිකානු මහ බැංකුව තීරණය කරයි. මෙය ක්‍රිප්ටෝ වෙළඳපොළට ධනාත්මක බලපෑමක් ඇති කරයි.',
    source: 'Reuters Financial',
    timestamp: '4m ago',
    publishedAt: Date.now() - 1000 * 60 * 4,
    sentiment: 'BULLISH',
    impact: 'HIGH',
    category: 'MACRO',
    relatedSymbols: ['BTC/USDT', 'ETH/USDT', 'SOL/USDT'],
    suggestedStrategy: 'DCA',
    readTime: '3 min read',
    author: 'David Sterling'
  },
  {
    id: 'news-3',
    title: 'Ethereum Layer-2 Weekly Transaction Volume Hits All-Time High of 94M',
    summary: 'Rollup protocols settle unprecedented throughput with sub-cent gas fees. Total Value Locked (TVL) on Ethereum mainnet and L2 bridges touches a 9-month peak of $68.4 Billion.',
    titleTa: 'ஈத்தீரியம் Layer-2 வாராந்திர பரிவர்த்தனைகள் 94 மில்லியனை எட்டி புதிய சாதனை!',
    summaryTa: 'மிகக் குறைந்த எரிபொருள் கட்டணத்தில் (Gas fee) ஈத்தீரியம் லேயர்-2 வலையமைப்பில் சாதனையாக 94 மில்லியன் பரிவர்த்தனைகள் நிறைவடைந்துள்ளன.',
    titleSi: 'ඉතිරියම් Layer-2 සතිපතා ගනුදෙනු ප්‍රමාණය මිලියන 94 ක වාර්තාගත අගයකට!',
    summarySi: 'ඉතිරියම් ලේයර්-2 ජාලයේ ගනුදෙනු ප්‍රමාණය මිලියන 94 ක සතිපතා වාර්තාගත ඉහළ අගයකට පැමිණ ඇත.',
    source: 'CoinDesk',
    timestamp: '11m ago',
    publishedAt: Date.now() - 1000 * 60 * 11,
    sentiment: 'BULLISH',
    impact: 'MEDIUM',
    category: 'ETHEREUM',
    relatedSymbols: ['ETH/USDT'],
    suggestedStrategy: 'RSI_MOMENTUM',
    readTime: '2 min read',
    author: 'Siddharth Rao'
  },
  {
    id: 'news-4',
    title: 'Solana DEX Volume Flips Major CeFi Pairs as On-Chain Liquidity Surges',
    summary: 'Decentralized exchange volumes across Solana ecosystem break $3.8B over 24 hours. Automated market makers note heightened retail activity and high-frequency liquidity provider yields.',
    titleTa: 'சொலானா DEX பரிவர்த்தனை அளவு $3.8 பில்லியனைக் கடந்து சாதனை!',
    summaryTa: 'சொலானா நெட்வொர்க்கில் விகேந்திரமயமாக்கப்பட்ட வர்த்தக அளவு ஒரே நாளில் $3.8 பில்லியனைத் தாண்டி பெரும் ஏற்றத்தை சந்தித்துள்ளது.',
    titleSi: 'සොලානා DEX වෙළඳ පරිමාව ඩොලර් බිලියන 3.8 ක් ඉක්මවා යයි!',
    summarySi: 'සොලානා ජාලයේ විමධ්‍යගත වෙළඳ පරිමාව පැය 24 ක් තුළ ඩොලර් බිලියන 3.8 ක් ඉක්මවා වාර්තාගත ලෙස ඉහළ ගොස් ඇත.',
    source: 'Cointelegraph',
    timestamp: '18m ago',
    publishedAt: Date.now() - 1000 * 60 * 18,
    sentiment: 'BULLISH',
    impact: 'MEDIUM',
    category: 'ALTCOINS',
    relatedSymbols: ['SOL/USDT'],
    suggestedStrategy: 'GRID',
    readTime: '2 min read',
    author: 'Elena Rostova'
  },
  {
    id: 'news-5',
    title: 'Regulatory Clarity Advances in EU and APAC for Algorithmic Spot Trading',
    summary: 'Financial regulators in Singapore and EU publish standardized frameworks for automated crypto order routing and consumer risk buffers, decreasing institutional regulatory discount.',
    titleTa: 'ஐரோப்பா மற்றும் ஆசியாவில் அல்காரிதம் வர்த்தகத்திற்கான புதிய வழிகாட்டுதல்கள்',
    summaryTa: 'தானியங்கி கிரிப்டோ பாட் வர்த்தகம் மற்றும் பாதுகாப்பான ஆர்டர் ரூட்டிங்கிற்கு சிங்கப்பூர் மற்றும் ஐரோப்பிய யூனியன் புதிய சட்டங்களை வெளியிட்டுள்ளன.',
    titleSi: 'ක්‍රිප්ටෝ ඇල්ගොරිතම වෙළඳාම සඳහා යුරෝපයේ සහ ආසියාවේ නියාමන පැහැදිලි බවක්',
    summarySi: 'ස්වයංක්‍රීය ක්‍රිප්ටෝ වෙළඳාම සඳහා සිංගප්පූරුව සහ යුරෝපා සංගමය නව ප්‍රමිතිගත රෙගුලාසි නිකුත් කරයි.',
    source: 'Financial Times',
    timestamp: '27m ago',
    publishedAt: Date.now() - 1000 * 60 * 27,
    sentiment: 'NEUTRAL',
    impact: 'MEDIUM',
    category: 'REGULATION',
    relatedSymbols: ['BTC/USDT', 'BNB/USDT'],
    suggestedStrategy: 'DCA',
    readTime: '3 min read',
    author: 'Marcus Lin'
  },
  {
    id: 'news-6',
    title: 'Whale Alert: 14,200 BTC Transferred from Dormant Cold Wallet to Multi-Sig Reserve',
    summary: 'On-chain analytics highlight a 2017-era Bitcoin stash moving into institutional custody cold vaults. Analysts rule out imminent exchange sell pressure, tagging as long-term OTC custody transfer.',
    titleTa: 'திமிங்கில விழிப்பூட்டல்: 14,200 பிட்காயின்கள் புதிய பாதுகாப்பான வாலட்டிற்கு மாற்றம்!',
    summaryTa: '2017 ஆம் ஆண்டு முதல் முடங்கிக்கிடந்த 14,200 BTC வாலட் மூலம் நகர்த்தப்பட்டுள்ளது. இது நீண்டகால பாதுகாப்பிற்கான பரிமாற்றம் என ஆய்வாளர்கள் கூறுகின்றனர்.',
    titleSi: 'තල්මසුන්ගේ අනතුරු ඇඟවීම: බිට්කොයින් 14,200 ක් ආරක්ෂිත පසුම්බියකට!',
    summarySi: '2017 සිට අක්‍රියව තිබූ බිට්කොයින් 14,200 ක් ආයතනික ආරක්ෂිත පසුම්බියකට මාරු කර ඇත.',
    source: 'WhaleAlert On-Chain',
    timestamp: '35m ago',
    publishedAt: Date.now() - 1000 * 60 * 35,
    sentiment: 'NEUTRAL',
    impact: 'MEDIUM',
    category: 'BREAKING',
    relatedSymbols: ['BTC/USDT'],
    suggestedStrategy: 'AI_ADAPTIVE',
    readTime: '1 min read',
    author: 'ChainWatch AI'
  },
  {
    id: 'news-7',
    title: 'Binance Completes System Upgrade for Sub-Millisecond WebSocket API Streams',
    summary: 'Binance exchange confirms successful deployment of next-gen matching engine updates with 40% reduced order latency for global spot and margin pairs.',
    titleTa: 'பைனான்ஸ் API அமைப்பில் புதிய அதிவேக அப்டேட் நிறைவுற்றது',
    summaryTa: 'பைனான்ஸ் வர்த்தக மேடை 40% குறைந்த தாமதத்தில் ஆர்டர்களை நிறைவேற்றும் வகையில் அதிவேக API ஸ்ட்ரீமை அறிமுகப்படுத்தியுள்ளது.',
    titleSi: 'Binance වෙළඳ පද්ධතියේ අධිවේගී API යාවත්කාලීන කිරීමක් සාර්ථකව අවසන්!',
    summarySi: 'Binance හුවමාරුව ඇණවුම් ක්‍රියාත්මක කිරීමේ ප්‍රමාදය 40% කින් අඩු කරමින් නවතම යාවත්කාලීන කිරීම් අවසන් කරයි.',
    source: 'Binance Feed',
    timestamp: '48m ago',
    publishedAt: Date.now() - 1000 * 60 * 48,
    sentiment: 'BULLISH',
    impact: 'LOW',
    category: 'ALTCOINS',
    relatedSymbols: ['BNB/USDT', 'BTC/USDT'],
    suggestedStrategy: 'GRID',
    readTime: '1 min read',
    author: 'Binance System Team'
  },
  {
    id: 'news-8',
    title: 'Global Mining Hashrate Reaches Record 780 EH/s Ahead of Difficulty Adjustment',
    summary: 'Bitcoin network security deepens as efficient next-gen ASIC hardware goes online in North America and Scandinavia. Miner revenue stability remains firm.',
    titleTa: 'பிட்காயின் மைனிங் Hashrate சாதனையாக 780 EH/s ஆக உயர்வு!',
    summaryTa: 'பிட்காயின் நெட்வொர்க் பாதுகாப்பு முன்னெப்போதும் இல்லாத வகையில் உச்சத்தை தொட்டுள்ளது. புதிய மைனிங் கருவிகள் இணைக்கப்பட்டுள்ளன.',
    titleSi: 'ගෝලීය බිට්කොයින් කැණීම් Hashrate වාර්තාගත 780 EH/s දක්වා ඉහළට!',
    summarySi: 'බිට්කොයින් ජාලයේ ආරක්ෂාව තවදුරටත් තහවුරු කරමින් කැණීම් වේගය (Hashrate) වාර්තාගත අගයකට පැමිණ ඇත.',
    source: 'Hashrate Index',
    timestamp: '1h ago',
    publishedAt: Date.now() - 1000 * 60 * 65,
    sentiment: 'BULLISH',
    impact: 'LOW',
    category: 'BITCOIN',
    relatedSymbols: ['BTC/USDT'],
    suggestedStrategy: 'DCA',
    readTime: '2 min read',
    author: 'Klaus Meier'
  }
];

const STORAGE_KEY = 'auvyq_live_crypto_news_v3';

export interface LiveNewsFetchResult {
  items: CryptoNewsItem[];
  feedsActive: string[];
  updatedAt: number;
  cached?: boolean;
}

function hasValidScriptForClient(text: string | undefined, lang: 'ta' | 'si'): boolean {
  if (!text || !text.trim()) return false;
  if (lang === 'ta') {
    return /[\u0B80-\u0BFF]/.test(text) && !/[\u0900-\u0A7F\u0C00-\u0D7F]/.test(text);
  }
  return /[\u0D80-\u0DFF]/.test(text) && !/[\u0900-\u0CFF]/.test(text);
}

export const newsService = {
  getStoredNews(): CryptoNewsItem[] {
    try {
      if (typeof localStorage === 'undefined') return [];
      const data = localStorage.getItem(STORAGE_KEY);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const now = Date.now();
          return parsed
            .filter((item: any) => item && item.isLive === true && typeof item.title === 'string')
            .map((item: CryptoNewsItem) => ({
              ...item,
              titleTa: hasValidScriptForClient(item.titleTa, 'ta') ? item.titleTa : undefined,
              summaryTa: hasValidScriptForClient(item.summaryTa, 'ta') ? item.summaryTa : undefined,
              titleSi: hasValidScriptForClient(item.titleSi, 'si') ? item.titleSi : undefined,
              summarySi: hasValidScriptForClient(item.summarySi, 'si') ? item.summarySi : undefined,
              timestamp: formatRelativeTimestamp(item.publishedAt, now),
            }));
        }
      }
    } catch {
      // fallback to empty until live feed fetches
    }
    return [];
  },

  saveStoredNews(news: CryptoNewsItem[]): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const liveOnly = news.filter((item) => item.isLive === true);
      if (liveOnly.length > 0) {
        const existing = this.getStoredNews();
        const existingById = new Map(existing.map((it) => [it.id, it]));
        const merged = liveOnly.map((item) => {
          const prev = existingById.get(item.id);
          // Only reuse cached translations if the English source title & summary match identically
          if (!prev || prev.title !== item.title || prev.summary !== item.summary) {
            return item;
          }
          return {
            ...item,
            titleTa: item.titleTa || prev.titleTa,
            summaryTa: item.summaryTa || prev.summaryTa,
            fullContentTa: item.fullContentTa || prev.fullContentTa,
            titleSi: item.titleSi || prev.titleSi,
            summarySi: item.summarySi || prev.summarySi,
            fullContentSi: item.fullContentSi || prev.fullContentSi,
          };
        });
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      }
    } catch {
      // ignore
    }
  },

  async fetchLiveNews(
    forceRefresh: boolean = false,
    language: Language = 'en'
  ): Promise<LiveNewsFetchResult> {
    const params = new URLSearchParams();
    if (forceRefresh) params.set('refresh', '1');
    if (language && language !== 'en') params.set('lang', language);
    const qs = params.toString();
    const endpoint = qs ? `/api/market/crypto-news?${qs}` : '/api/market/crypto-news';
    const response = await fetch(endpoint, {
      headers: { Accept: 'application/json' },
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.success || !Array.isArray(payload.items)) {
      throw new Error(payload?.error || `Failed to fetch live crypto news (${response.status})`);
    }
    const items: CryptoNewsItem[] = payload.items;
    this.saveStoredNews(items);
    return {
      items,
      feedsActive: Array.isArray(payload.feedsActive) ? payload.feedsActive : [],
      updatedAt: Number(payload.updatedAt) || Date.now(),
      cached: Boolean(payload.cached),
    };
  },

  async fetchLiveForexNews(
    forceRefresh: boolean = false,
    language: Language = 'en'
  ): Promise<LiveNewsFetchResult> {
    const params = new URLSearchParams();
    if (forceRefresh) params.set('refresh', '1');
    if (language && language !== 'en') params.set('lang', language);
    const qs = params.toString();
    const endpoint = qs ? `/api/market/forex-news?${qs}` : '/api/market/forex-news';
    const response = await fetch(endpoint, {
      headers: { Accept: 'application/json' },
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.success || !Array.isArray(payload.items)) {
      throw new Error(payload?.error || `Failed to fetch live Forex news (${response.status})`);
    }
    return {
      items: payload.items as CryptoNewsItem[],
      feedsActive: Array.isArray(payload.feedsActive) ? payload.feedsActive : [],
      updatedAt: Number(payload.updatedAt) || Date.now(),
      cached: Boolean(payload.cached),
    };
  },

  async fetchForexCalendar(
    forceRefresh: boolean = false,
    language: Language = 'en'
  ): Promise<{ events: ForexCalendarEvent[]; redFolderCount: number; updatedAt: number }> {
    const params = new URLSearchParams();
    if (forceRefresh) params.set('refresh', '1');
    if (language && language !== 'en') params.set('lang', language);
    const qs = params.toString();
    const endpoint = qs ? `/api/market/forex-calendar?${qs}` : '/api/market/forex-calendar';
    const response = await fetch(endpoint, {
      headers: { Accept: 'application/json' },
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.success || !Array.isArray(payload.events)) {
      throw new Error(payload?.error || `Failed to fetch Forex Factory calendar (${response.status})`);
    }
    return {
      events: payload.events as ForexCalendarEvent[],
      redFolderCount: Number(payload.redFolderCount) || 0,
      updatedAt: Number(payload.updatedAt) || Date.now(),
    };
  },

  async fetchFullNewsArticle(
    item: CryptoNewsItem,
    language: Language = 'en'
  ): Promise<{
    title: string;
    fullContent: string;
    localizedTitle: string;
    localizedFullContent: string;
    fullArticleLoaded: boolean;
    translationApplied: boolean;
    paragraphCount: number;
  }> {
    const response = await fetch('/api/market/news-article', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        id: item.id,
        url: item.url || '',
        title: item.title,
        summary: item.summary,
        fullContent: item.fullContent || '',
        lang: language,
      }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.success) {
      throw new Error(payload?.error || `Failed to load full news (${response.status})`);
    }
    return {
      title: String(payload.title || item.title),
      fullContent: String(payload.fullContent || item.fullContent || item.summary),
      localizedTitle: String(payload.localizedTitle || item.title),
      localizedFullContent: String(payload.localizedFullContent || payload.fullContent || item.summary),
      fullArticleLoaded: Boolean(payload.fullArticleLoaded),
      translationApplied: payload.translationApplied !== false,
      paragraphCount: Number(payload.paragraphCount) || 1,
    };
  },

  /**
   * Helper to resolve localized title and summary for a news item based on language
   */
  getLocalizedNews(
    item: CryptoNewsItem,
    lang: Language = 'en'
  ): { title: string; summary: string; fullContent?: string } {
    if (lang === 'ta') {
      return {
        title: item.titleTa || item.title,
        summary: item.summaryTa || item.summary,
        fullContent: item.fullContentTa || item.fullContent,
      };
    }
    if (lang === 'si') {
      return {
        title: item.titleSi || item.title,
        summary: item.summarySi || item.summary,
        fullContent: item.fullContentSi || item.fullContent,
      };
    }
    return {
      title: item.title,
      summary: item.summary,
      fullContent: item.fullContent,
    };
  },

  /**
   * Generates a realistic breaking news update on demand with multilingual support
   */
  generateBreakingUpdate(): CryptoNewsItem {
    const templates = [
      {
        title: 'MicroStrategy Announces Additional $450M Bitcoin Treasury Allocation',
        summary: 'Enterprise software firm acquires 6,100 additional BTC at an average price of $73,200. Total corporate holdings now exceed 380,000 Bitcoins.',
        titleTa: 'மைக்ரோஸ்ட்ராடஜி மேலும் $450M மதிப்பிலான பிட்காயின்களை வாங்கியுள்ளது!',
        summaryTa: 'மைக்ரோஸ்ட்ராடஜி நிறுவனம் மேலும் 6,100 பிட்காயின்களை வாங்கி தனது வசம் வைத்துள்ளது. மொத்த இருப்பு 380,000 BTC ஐக் கடந்துள்ளது.',
        titleSi: 'MicroStrategy ආයතනය තවත් ඩොලර් මිලියන 450 ක බිට්කොයින් මිලදී ගනී!',
        summarySi: 'MicroStrategy සමාගම තවත් බිට්කොයින් 6,100 ක් මිලදී ගනිමින් සිය බිට්කොයින් තැන්පතුව 380,000 දක්වා ඉහළ නංවයි.',
        source: 'Bloomberg Markets',
        sentiment: 'BULLISH' as NewsSentiment,
        impact: 'HIGH' as NewsImpact,
        category: 'BITCOIN' as NewsCategory,
        relatedSymbols: ['BTC/USDT'],
        suggestedStrategy: 'GRID' as const
      },
      {
        title: 'US SEC Acknowledges New Multi-Asset Crypto Index ETF Filing',
        summary: 'Securities and Exchange Commission initiates formal review period for a blended spot basket ETF containing BTC, ETH, SOL, and XRP.',
        titleTa: 'அமெரிக்க SEC புதிய மல்டி-அசெட் கிரிப்டோ ETF மனுவை ஏற்றுக்கொண்டது!',
        summaryTa: 'BTC, ETH, SOL, மற்றும் XRP அடங்கிய கூட்டு கிரிப்டோ ETF மனுவை அமெரிக்கப் பங்குச் சந்தை வாரியம் பரிசீலிக்கத் தொடங்கியுள்ளது.',
        titleSi: 'ඇමෙරිකානු SEC ආයතනය නව බහු-ක්‍රිප්ටෝ ETF අයදුම්පත සමාලෝචනය ආරම්භ කරයි!',
        summarySi: 'BTC, ETH, SOL සහ XRP අඩංගු නවතම ETF අයදුම්පතක් සමාලෝචනය කිරීමට ඇමෙරිකානු SEC තීරණය කරයි.',
        source: 'Reuters Wall Street',
        sentiment: 'BULLISH' as NewsSentiment,
        impact: 'HIGH' as NewsImpact,
        category: 'REGULATION' as NewsCategory,
        relatedSymbols: ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'XRP/USDT'],
        suggestedStrategy: 'DCA' as const
      },
      {
        title: 'Over $280M in Short Liquidations Triggered Across Major Crypto Exchanges',
        summary: 'Sudden bullish price expansion cascades through leverage order books, liquidating over 65,000 derivative short positions within a 4-hour window.',
        titleTa: 'கிரிப்டோ சந்தையில் $280M க்கும் அதிகமான ஷார்ட் லிக்விடேஷன்!',
        summaryTa: 'திடீர் விலை உயர்வால் 65,000 க்கும் மேற்பட்ட ஷார்ட் வர்த்தக ஆர்டர்கள் லிக்விடேட் செய்யப்பட்டு சந்தை வேகமாக உயர்ந்துள்ளது.',
        titleSi: 'ප්‍රධාන ක්‍රිප්ටෝ හුවමාරුවල ඩොලර් මිලියන 280 ක Short Liquidations!',
        summarySi: 'ක්ෂණික මිල ඉහළ යාමත් සමග ඩොලර් මිලියන 280 කට අධික Short වෙළඳ ඇණවුම් අවලංගු වී ඇත.',
        source: 'CoinGlass Analytics',
        sentiment: 'BULLISH' as NewsSentiment,
        impact: 'HIGH' as NewsImpact,
        category: 'BREAKING' as NewsCategory,
        relatedSymbols: ['BTC/USDT', 'ETH/USDT'],
        suggestedStrategy: 'RSI_MOMENTUM' as const
      },
      {
        title: 'Global Central Bank Liquidity Injection Injects $120B into Capital Markets',
        summary: 'Coordinated repo operations by major central banks ease international dollar funding costs, expanding systemic liquidity into risk-on assets.',
        titleTa: 'உலகளாவிய வங்கிகள் $120B நிதியை சந்தைக்குள் செலுத்துகின்றன',
        summaryTa: 'உலக மைய வங்கிகளின் பணப்புழக்க அறிவிப்பால் கிரிப்டோ மற்றும் பங்குச் சந்தைகளில் முதலீடுகள் அதிகரித்துள்ளன.',
        titleSi: 'ගෝලීය මහ බැංකු විසින් ඩොලර් බිලියන 120 ක මුදල් ප්‍රමාණයක් වෙළඳපොළට!',
        summarySi: 'ගෝලීය මහ බැංකුවල මුදල් සැපයුම ඉහළ දැමීමත් සමග ක්‍රිප්ටෝ වෙළඳපොළට නව ආයෝජන ගලා එයි.',
        source: 'MacroPulse Financial',
        sentiment: 'BULLISH' as NewsSentiment,
        impact: 'MEDIUM' as NewsImpact,
        category: 'MACRO' as NewsCategory,
        relatedSymbols: ['BTC/USDT', 'SOL/USDT'],
        suggestedStrategy: 'DCA' as const
      },
      {
        title: 'Flash Volatility Detected: Market Depth Absorbs Rapid 1,200 BTC Sell Order',
        summary: 'A market sell order on spot order books was absorbed within 45 seconds without triggering cascading slippage, showcasing deep institutional bid support.',
        titleTa: 'சந்தையில் திடீர் ஏற்ற இறக்கம்: 1,200 BTC விற்பனை ஆணை உடனுக்குடன் ஏற்றுக்கொள்ளப்பட்டது!',
        summaryTa: 'ஒரே நேரத்தில் வந்த 1,200 BTC விற்பனை ஆணையை சந்தை 45 நொடிகளில் ஏற்றுக்கொண்டு விலையைச் சீராக வைத்துள்ளது.',
        titleSi: 'ක්ෂණික වෙළඳපොළ වෙනස්වීමක්: බිට්කොයින් 1,200 ක විකිණීමක් තත්පර 45 කදී අවශෝෂණය වේ!',
        summarySi: 'තත්පර 45 ක් තුළ බිට්කොයින් 1,200 ක අලෙවියක් වෙළඳපොළ විසින් සාර්ථකව අවශෝෂණය කර ගනී.',
        source: 'OrderBook Radar',
        sentiment: 'NEUTRAL' as NewsSentiment,
        impact: 'MEDIUM' as NewsImpact,
        category: 'BREAKING' as NewsCategory,
        relatedSymbols: ['BTC/USDT'],
        suggestedStrategy: 'GRID' as const
      }
    ];

    const pick = templates[Math.floor(Math.random() * templates.length)];
    const newItem: CryptoNewsItem = {
      id: `news-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      title: pick.title,
      summary: pick.summary,
      titleTa: pick.titleTa,
      summaryTa: pick.summaryTa,
      titleSi: pick.titleSi,
      summarySi: pick.summarySi,
      source: pick.source,
      timestamp: 'Just now',
      publishedAt: Date.now(),
      sentiment: pick.sentiment,
      impact: pick.impact,
      category: pick.category,
      relatedSymbols: pick.relatedSymbols,
      suggestedStrategy: pick.suggestedStrategy,
      readTime: '1 min read',
      author: 'Live Wire Editor'
    };

    return newItem;
  },

  /**
   * Filter news items based on category, sentiment, and keyword search
   */
  filterNews(
    items: CryptoNewsItem[],
    category: NewsCategory = 'ALL',
    sentiment?: NewsSentiment | 'ALL',
    searchQuery: string = ''
  ): CryptoNewsItem[] {
    return items.filter((item) => {
      // Category filter
      if (category !== 'ALL') {
        if (category === 'BREAKING' && item.impact !== 'HIGH' && item.category !== 'BREAKING') {
          return false;
        } else if (category !== 'BREAKING' && item.category !== category) {
          return false;
        }
      }

      // Sentiment filter
      if (sentiment && sentiment !== 'ALL' && item.sentiment !== sentiment) {
        return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchTitle = item.title.toLowerCase().includes(query) || (item.titleTa && item.titleTa.toLowerCase().includes(query)) || (item.titleSi && item.titleSi.toLowerCase().includes(query));
        const matchSummary = item.summary.toLowerCase().includes(query) || (item.summaryTa && item.summaryTa.toLowerCase().includes(query)) || (item.summarySi && item.summarySi.toLowerCase().includes(query));
        const matchSource = item.source.toLowerCase().includes(query);
        const matchSymbol = item.relatedSymbols.some((s) => s.toLowerCase().includes(query));
        if (!matchTitle && !matchSummary && !matchSource && !matchSymbol) {
          return false;
        }
      }

      return true;
    });
  },

  /**
   * Calculate market sentiment statistics (% Bullish, % Bearish, % Neutral)
   */
  calculateSentimentStats(items: CryptoNewsItem[]) {
    if (items.length === 0) {
      return { bullishPct: 50, bearishPct: 20, neutralPct: 30, overall: 'NEUTRAL' as NewsSentiment, score: 65 };
    }

    const bullishCount = items.filter((i) => i.sentiment === 'BULLISH').length;
    const bearishCount = items.filter((i) => i.sentiment === 'BEARISH').length;
    const neutralCount = items.filter((i) => i.sentiment === 'NEUTRAL').length;

    const total = items.length;
    const bullishPct = Math.round((bullishCount / total) * 100);
    const bearishPct = Math.round((bearishCount / total) * 100);
    const neutralPct = Math.max(0, 100 - bullishPct - bearishPct);

    let overall: NewsSentiment = 'NEUTRAL';
    if (bullishPct > 55) overall = 'BULLISH';
    else if (bearishPct > 45) overall = 'BEARISH';

    const score = Math.min(99, Math.max(15, Math.round(50 + (bullishPct - bearishPct) * 0.4)));

    return {
      bullishPct,
      bearishPct,
      neutralPct,
      overall,
      score,
      totalCount: total
    };
  }
};
