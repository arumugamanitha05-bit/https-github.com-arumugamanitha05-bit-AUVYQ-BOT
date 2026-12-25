export type Language = 'en' | 'ta' | 'si';

export const translations = {
  en: {
    // Navigation
    home: 'Home',
    bots: 'Bots',
    demoApi: 'Demo API',
    history: 'History',
    profile: 'Profile',
    copilot: 'AUVYQ AI',
    quickTrade: '+ Trade',
    panicSwitch: 'Emergency Panic Switch (Close All Orders)',
    paperDemo: 'PAPER DEMO',
    liveMarket: 'LIVE MARKET',
    
    // Header & Banners
    liveMarketFeed: 'LIVE MARKET FEED:',
    binanceStream: 'Binance 24hr API Stream Verified',
    syncMarket: 'Sync Market',
    syncing: 'Syncing...',
    updated: 'Updated:',

    // KPI Cards
    paperBalance: 'Paper Demo Balance',
    simulatedBalance: 'Simulated Balance',
    totalBotPnl: 'Total Bot PnL',
    acrossActiveBots: 'Across {count} Active Bots',
    runningBots: 'Running Bots',
    activeBotsCount: '{count} Active',
    winRate: 'Win Rate (Closed)',
    winsCount: '{wins}W / {losses}L · {trades} Executions',

    // Orderbook & Markets
    liveDepthOrderBook: 'Live Depth Order Book',
    placeOrderOn: 'Place Order on {symbol}',
    liveCryptoMarkets: 'Live Cryptocurrency Markets',
    realtimeQuotes: 'Real-time market quotes with instant bot deployment',
    allAssets: 'All Assets',
    topGainers: 'Top Gainers',
    highVolume: 'High Volume',
    searchSymbol: 'Search symbol...',
    addBinancePair: '+ Add Binance Pair',
    assetPair: 'Asset Pair',
    priceUsdt: 'Price (USDT)',
    change24h: '24h Change',
    high24h: '24h High',
    low24h: '24h Low',
    volume24h: '24h Volume',
    trendSparkline: 'Trend Sparkline',
    quickActions: 'Quick Actions',
    tradeBtn: 'Trade',
    botBtn: 'Bot',

    // News Marquee
    liveNews: 'LIVE NEWS',
    marketCatalysts: 'MARKET CATALYSTS & NEWS WIRE',
    realtimeNewsDesc: 'Real-time updates driving crypto volatility, algorithmic order flow & sentiment',
    exploreNews: 'Explore All News',
    sentimentIndex: 'Sentiment Index:',
    bullish: 'Bullish',
    bearish: 'Bearish',
    neutral: 'Neutral',
    readDetails: 'Read Details',
    deployBotForSymbol: 'Deploy {strategy} Bot ({symbol})',

    // Bot Dashboard
    botDashboardTitle: 'Bot Strategy Command Center',
    algorithmicLab: 'ALGORITHMIC LAB',
    createStrategyBot: 'Create Strategy Bot',
    strategyBacktester: 'Strategy Backtester',
    dailyLossCircuitBreaker: 'Daily Loss Auto-Pause Circuit Breaker 🫷',
    activeProtection: 'ACTIVE PROTECTION',
    autoPauseDesc: 'Automatically halts bot trading when 2-3 daily losses occur to protect capital',
    todayLossCount: "TODAY'S LOSS COUNT",
    resetCount: 'Reset Count',
    activeBots: 'Active Strategy Bots',
    pauseAll: 'Pause All',
    resumeAll: 'Resume All',
    noBotsRunning: 'No strategy bots running.',
    totalBotProfit: 'Total Bot Profit',
    winCount: 'Win Count',
    lossCount: 'Loss Count',
    totalTradesExecuted: 'Total Trades Executed',
    activeGridOrders: 'Active Grid Orders',
    botExecutionLogs: 'Bot Execution Logs',
    stopDeleteBot: 'Stop & Delete Bot',

    // Trade History
    tradeHistoryTitle: 'Trade History & Audit Logs',
    auditTransparency: 'Audit & Transparency',
    totalExecutedOrders: '{executed} Executed Trades ({total} Log Rows)',
    exportCsv: 'Export Trades CSV',
    exportExcel: 'Download Excel Sheet (.xlsx/csv)',
    totalVolume: 'Total Executed Volume',
    buyVsSell: 'Buy vs Sell Distribution',
    avgFee: 'Avg Execution Fee',
    filterSymbolId: 'Filter symbol or ID...',
    allSides: 'All Sides',
    buyOnly: 'BUY',
    sellOnly: 'SELL',
    allStatuses: 'All Statuses',
    reasonLabel: 'Reason / Trigger Cause',
    winVsLost: 'Win vs Lost (Closed Trades)',
    winTradeLabel: 'WIN',
    lostTradeLabel: 'LOST',
    entryTradeLabel: 'BUY ENTRY',
    openOrderLabel: 'OPEN',
    canceledOrderLabel: 'CANCELED',
    allOutcomes: 'All ({count})',

    // Modals
    quickTradeModalTitle: 'Instant Spot Execution',
    createBotModalTitle: 'Deploy Algorithmic Trading Bot',
    buy: 'BUY',
    sell: 'SELL',
    confirmOrder: 'Confirm Spot Order',
    cancel: 'Cancel',
    close: 'Close',
    
    // Language Toggle
    languageLabel: 'Language / மொழி / භාෂාව',
    english: 'English',
    tamil: 'தமிழ்',
    sinhala: 'සිංහල',

    // Referral Registration Rules
    registrationRuleTitle: 'Important Registration Rule',
    criticalRegistrationRuleTitle: 'Critical Registration Rule',
    registrationRequiredBadge: 'Registration Required',
    registrationRuleDesc: 'Points are NOT earned merely by sharing your Referral Link or Code. Your +250 Points and +$25 USDT bonus will be credited ONLY after your friend successfully completes Registration / Sign-up through your link.',
    registrationRuleBullet: '• Points are credited strictly upon friend registration, not merely for sharing the link.'
  },
  ta: {
    // Navigation
    home: 'முகப்பு',
    bots: 'பாட் டிரேடிங்',
    demoApi: 'டெமோ API',
    history: 'வரலாறு',
    profile: 'சுயவிவரம்',
    copilot: 'AUVYQ AI உதவியாளர்',
    quickTrade: '+ வர்த்தகம்',
    panicSwitch: 'அவசர நிறுத்தம் (அனைத்து ஆர்டர்களையும் மூடுக)',
    paperDemo: 'பேப்பர் டெமோ',
    liveMarket: 'நேரடி சந்தை',

    // Header & Banners
    liveMarketFeed: 'நேரடி சந்தை நிலவரம்:',
    binanceStream: 'பைனான்ஸ் 24 மணிநேர நேரடி ஸ்ட்ரீம்',
    syncMarket: 'புதுப்பிக்க',
    syncing: 'புதுப்பிக்கிறது...',
    updated: 'நேரம்:',

    // KPI Cards
    paperBalance: 'பேப்பர் டெமோ இருப்பு',
    simulatedBalance: 'மாதிரி இருப்பு',
    totalBotPnl: 'மொத்த பாட் லாபம்',
    acrossActiveBots: '{count} செயலில் உள்ள பாட்கள்',
    runningBots: 'இயங்கும் பாட்கள்',
    activeBotsCount: '{count} செயலில்',
    winRate: 'வெற்றி விகிதம் (முடிந்தவை)',
    winsCount: '{wins} வெற்றி / {losses} நஷ்டம் · {trades} நிறைவு',

    // Orderbook & Markets
    liveDepthOrderBook: 'நேரடி ஆர்டர் புக்',
    placeOrderOn: '{symbol}-ல் வர்த்தகம் செய்க',
    liveCryptoMarkets: 'நேரடி கிரிப்டோ சந்தைகள்',
    realtimeQuotes: 'நிகழ்நேர சந்தை விலை பட்டியல்கள் & பாட் இயக்கம்',
    allAssets: 'அனைத்து நாணயங்கள்',
    topGainers: 'அதிக லாபம்',
    highVolume: 'அதிக வர்த்தகம்',
    searchSymbol: 'நாணயம் தேடுக...',
    addBinancePair: '+ புதிய நாணயம் சேர்',
    assetPair: 'நாணயம்',
    priceUsdt: 'விலை (USDT)',
    change24h: '24ம மாற்றம்',
    high24h: '24ம அதிகம்',
    low24h: '24ம குறைவு',
    volume24h: '24ம வர்த்தக அளவு',
    trendSparkline: 'விலை போக்கு',
    quickActions: 'செயல்கள்',
    tradeBtn: 'வர்த்தகம்',
    botBtn: 'பாட்',

    // News Marquee
    liveNews: 'நேரடி செய்திகள்',
    marketCatalysts: 'சந்தை செய்திகள் & விழிப்பூட்டல்கள்',
    realtimeNewsDesc: 'கிரிப்டோ ஏற்ற இறக்கத்தை இயக்கும் நிகழ்நேர செய்திகள்',
    exploreNews: 'அனைத்து செய்திகள்',
    sentimentIndex: 'சென்டிமென்ட் குறியீடு:',
    bullish: 'உயர்வு (Bullish)',
    bearish: 'சரிவு (Bearish)',
    neutral: 'சமநிலை',
    readDetails: 'விவரங்களை படிக்க',
    deployBotForSymbol: '{strategy} பாட் இயக்குக ({symbol})',

    // Bot Dashboard
    botDashboardTitle: 'பாட் உத்தி கட்டுப்பாட்டு மையம்',
    algorithmicLab: 'அல்காரிதம் ஆய்வகம்',
    createStrategyBot: 'புதிய பாட் உருவாக்குக',
    strategyBacktester: 'உத்தி சோதனையாளர்',
    dailyLossCircuitBreaker: 'தினசரி நஷ்ட பாதுகாப்பு சர்க்யூட் பிரேக்கர் 🫷',
    activeProtection: 'பாதுகாப்பு இயங்குகிறது',
    autoPauseDesc: '2-3 தினசரி நஷ்டம் ஏற்படும் போது மூலதனத்தைப் பாதுகாக்க பாட் வர்த்தகத்தை தானாக நிறுத்தும்',
    todayLossCount: 'இன்றைய நஷ்ட எண்ணிக்கை',
    resetCount: 'மீட்டமைக்க',
    activeBots: 'செயலில் உள்ள பாட்கள்',
    pauseAll: 'அனைத்தையும் நிறுத்து',
    resumeAll: 'மீண்டும் இயக்கு',
    noBotsRunning: 'இயங்கும் பாட்கள் எதுவும் இல்லை.',
    totalBotProfit: 'மொத்த பாட் லாபம்',
    winCount: 'வெற்றி எண்ணிக்கை',
    lossCount: 'நஷ்ட எண்ணிக்கை',
    totalTradesExecuted: 'நிறைவேற்றப்பட்ட வர்த்தகங்கள்',
    activeGridOrders: 'செயலில் உள்ள ஆர்டர்கள்',
    botExecutionLogs: 'பாட் இயங்குதள பதிவுகள்',
    stopDeleteBot: 'பாட்டை நிறுத்து & நீக்கு',

    // Trade History
    tradeHistoryTitle: 'வர்த்தக வரலாறு & தணிக்கை பதிவுகள்',
    auditTransparency: 'தணிக்கை & வெளிப்படைத்தன்மை',
    totalExecutedOrders: '{executed} நிறைவேறிய வர்த்தகங்கள் ({total} மொத்த பதிவுகள்)',
    exportCsv: 'CSV தரவிறக்கம்',
    exportExcel: 'Excel ஷீட் பதிவிறக்கம் (.xlsx/csv)',
    totalVolume: 'மொத்த நிறைவேறிய வர்த்தக அளவு',
    buyVsSell: 'வாங்குதல் / விற்பனை பகிர்வு',
    avgFee: 'சராசரி வர்த்தகக் கட்டணம்',
    filterSymbolId: 'நாணயம் அல்லது ID தேடுக...',
    allSides: 'அனைத்தும்',
    buyOnly: 'வாங்குதல்',
    sellOnly: 'விற்பனை',
    allStatuses: 'அனைத்து நிலைகள்',
    reasonLabel: 'காரணம் / தூண்டல்',
    winVsLost: 'வெற்றி / நஷ்ட வர்த்தகங்கள் (முடிந்தவை)',
    winTradeLabel: 'WIN (வெற்றி)',
    lostTradeLabel: 'LOST (நஷ்டம்)',
    entryTradeLabel: 'BUY ENTRY',
    openOrderLabel: 'OPEN',
    canceledOrderLabel: 'CANCELED',
    allOutcomes: 'அனைத்தும் ({count})',

    // Modals
    quickTradeModalTitle: 'உடனடி ஸ்பாட் வர்த்தகம்',
    createBotModalTitle: 'அல்காரிதம் பாட் செயல்படுத்துக',
    buy: 'வாங்குக',
    sell: 'விற்க',
    confirmOrder: 'ஆர்டரை உறுதிசெய்',
    cancel: 'ரத்துசெய்',
    close: 'மூடுக',

    // Language Toggle
    languageLabel: 'மொழி / Language / භාෂාව',
    english: 'English',
    tamil: 'தமிழ்',
    sinhala: 'සිංහල',

    // Referral Registration Rules
    registrationRuleTitle: 'முக்கிய பதிவு விதிமுறை',
    criticalRegistrationRuleTitle: 'முக்கிய பதிவு விதிமுறை',
    registrationRequiredBadge: 'பதிவு அவசியம்',
    registrationRuleDesc: 'Referral Link அல்லது Code-ஐ பகிர்வதால் மட்டும் Points கிடைக்காது. உங்கள் நண்பர் Link மூலம் Registration / Sign-up வெற்றிகரமாக முடித்த பிறகு மட்டுமே +250 Points மற்றும் +$25 USDT போனஸ் கிரெடிட் ஆகும்!',
    registrationRuleBullet: '• Link-ஐ பகிர்ந்தால் மட்டும் Points கிடைக்காது; நண்பர் Registration முடித்த பின்னரே கிரெடிட் ஆகும்.'
  },
  si: {
    // Navigation
    home: 'මුල් පිටුව',
    bots: 'බොට් ට්‍රේඩින්',
    demoApi: 'ඩෙමෝ API',
    history: 'වාර්තා / ඉතිහාසය',
    profile: 'පැතිකඩ',
    copilot: 'AUVYQ AI සහායක',
    quickTrade: '+ වෙළඳාම',
    panicSwitch: 'හදිසි නැවැත්වීම (සියලුම ඇණවුම් වසන්න)',
    paperDemo: 'පේපර් ඩෙමෝ',
    liveMarket: 'සජීවී වෙළඳපොළ',

    // Header & Banners
    liveMarketFeed: 'සජීවී වෙළඳපොළ තොරතුරු:',
    binanceStream: 'Binance 24hr සජීවී API ධාරාව',
    syncMarket: 'යාවත්කාලීන කරන්න',
    syncing: 'යාවත්කාලීන වෙමින්...',
    updated: 'වේලාව:',

    // KPI Cards
    paperBalance: 'පේපර් ඩෙමෝ ශේෂය',
    simulatedBalance: 'අනුකරණය කළ ශේෂය',
    totalBotPnl: 'සම්පූර්ණ බොට් ලාභය',
    acrossActiveBots: 'සක්‍රීය බොට්ස් {count} තුළ',
    runningBots: 'ක්‍රියාත්මක වන බොට්ස්',
    activeBotsCount: '{count} ක් සක්‍රීයයි',
    winRate: 'ජයග්‍රාහී අනුපාතය (අවසන් කළ)',
    winsCount: 'ජය {wins} / පාඩු {losses} · මුළු {trades}',

    // Orderbook & Markets
    liveDepthOrderBook: 'සජීවී ඕඩර් බුක් (Order Book)',
    placeOrderOn: '{symbol} හි වෙළඳාම් කරන්න',
    liveCryptoMarkets: 'සජීවී ක්‍රිප්ටෝ වෙළඳපොළ',
    realtimeQuotes: 'තථ්‍ය කාලීන මිල ගණන් සහ ක්ෂණික බොට් ස්ථාපනය',
    allAssets: 'සියලුම ක්‍රිප්ටෝ',
    topGainers: 'වැඩිම ලාභ',
    highVolume: 'ඉහළ පරිමාව',
    searchSymbol: 'කාසිය සොයන්න...',
    addBinancePair: '+ Binance යුගලයක් එක් කරන්න',
    assetPair: 'ක්‍රිප්ටෝ යුගලය',
    priceUsdt: 'මිල (USDT)',
    change24h: 'පැය 24 වෙනස',
    high24h: 'පැය 24 උපරිම',
    low24h: 'පැය 24 අවමය',
    volume24h: 'පැය 24 පරිමාව',
    trendSparkline: 'මිල ප්‍රවණතාව',
    quickActions: 'ක්‍රියාමාර්ග',
    tradeBtn: 'වෙළඳාම',
    botBtn: 'බොට්',

    // News Marquee
    liveNews: 'සජීවී පුවත්',
    marketCatalysts: 'වෙළඳපොළ පුවත් සහ විශ්ලේෂණ',
    realtimeNewsDesc: 'ක්‍රිප්ටෝ වෙළඳපොළ පුවත් සහ සජීවී යාවත්කාලීන කිරීම්',
    exploreNews: 'සියලුම පුවත් බලන්න',
    sentimentIndex: 'වෙළඳපොළ මනෝභාවය:',
    bullish: 'ඉහළ යාම (Bullish)',
    bearish: 'පහළ යාම (Bearish)',
    neutral: 'සමබර (Neutral)',
    readDetails: 'විස්තර කියවන්න',
    deployBotForSymbol: '{strategy} බොට් සක්‍රීය කරන්න ({symbol})',

    // Bot Dashboard
    botDashboardTitle: 'බොට් උපායමාර්ගික පාලන මධ්‍යස්ථානය',
    algorithmicLab: 'ඇල්ගොරිතම විද්‍යාගාරය',
    createStrategyBot: 'නව බොට් එකක් සාදන්න',
    strategyBacktester: 'උපායමාර්ගික පරීක්ෂකය',
    dailyLossCircuitBreaker: 'දෛනික පාඩු ආරක්ෂණ පද්ධතිය 🫷',
    activeProtection: 'ආරක්ෂණය සක්‍රීයයි',
    autoPauseDesc: 'දෛනික පාඩු 2-3 ක් සිදුවන විට ප්‍රාග්ධනය ආරක්ෂා කිරීමට බොට් ස්වයංක්‍රීයව නවත්වයි',
    todayLossCount: 'අද දින පාඩු ගණන',
    resetCount: 'නැවත සකසන්න',
    activeBots: 'සක්‍රීය බොට්ස්',
    pauseAll: 'සියල්ල නවත්වන්න',
    resumeAll: 'නැවත ආරම්භ කරන්න',
    noBotsRunning: 'ක්‍රියාත්මක වන බොට්ස් නොමැත.',
    totalBotProfit: 'සම්පූර්ණ බොට් ලාභය',
    winCount: 'ජයග්‍රහණ ගණන',
    lossCount: 'පාඩු ගණන',
    totalTradesExecuted: 'සිදුකළ වෙළඳාම් ගණන',
    activeGridOrders: 'සක්‍රීය ග්‍රිඩ් ඇණවුම්',
    botExecutionLogs: 'බොට් ක්‍රියාකාරී සටහන්',
    stopDeleteBot: 'බොට් නවතා ඉවත් කරන්න',

    // Trade History
    tradeHistoryTitle: 'වෙළඳ ඉතිහාසය සහ විගණන සටහන්',
    auditTransparency: 'විගණනය සහ පාරදෘශ්‍යභාවය',
    totalExecutedOrders: 'සිදුකළ වෙළඳාම් {executed} (මුළු සටහන් {total})',
    exportCsv: 'CSV බාගත කරන්න',
    exportExcel: 'Excel පත්‍රය බාගත කරන්න (.xlsx/csv)',
    totalVolume: 'සිදුකළ මුළු වෙළඳ පරිමාව',
    buyVsSell: 'මිලදී ගැනීම් / විකිණීම්',
    avgFee: 'සරාසරි වෙළඳ ගාස්තුව',
    filterSymbolId: 'කාසිය හෝ ID සොයන්න...',
    allSides: 'සියල්ල',
    buyOnly: 'මිලදී ගැනීම්',
    sellOnly: 'විකිණීම්',
    allStatuses: 'සියලුම තත්වයන්',
    reasonLabel: 'හේතුව / නිමිත්ත',
    winVsLost: 'ජයග්‍රාහී / පාඩු වෙළඳාම් (අවසන් කළ)',
    winTradeLabel: 'WIN (ජය)',
    lostTradeLabel: 'LOST (පාඩු)',
    entryTradeLabel: 'BUY ENTRY',
    openOrderLabel: 'OPEN',
    canceledOrderLabel: 'CANCELED',
    allOutcomes: 'සියල්ල ({count})',

    // Modals
    quickTradeModalTitle: 'ක්ෂණික ස්පොට් වෙළඳාම',
    createBotModalTitle: 'ඇල්ගොරිතම බොට් එකක් ස්ථාපනය කරන්න',
    buy: 'මිලදී ගන්න',
    sell: 'විකුණන්න',
    confirmOrder: 'ඇණවුම තහවුරු කරන්න',
    cancel: 'අවලංගු කරන්න',
    close: 'වසා දමන්න',

    // Language Toggle
    languageLabel: 'භාෂාව / Language / மொழி',
    english: 'English',
    tamil: 'தமிழ்',
    sinhala: 'සිංහල',

    // Referral Registration Rules
    registrationRuleTitle: 'වැදගත් ලියාපදිංචි කිරීමේ නීතිය',
    criticalRegistrationRuleTitle: 'වැදගත් ලියාපදිංචි කිරීමේ නීතිය',
    registrationRequiredBadge: 'ලියාපදිංචිය අවශ්‍යයි',
    registrationRuleDesc: 'Referral Link හෝ Code බෙදාගැනීමෙන් පමණක් Points නොලැබේ. ඔබේ මිතුරා එම Link හරහා Registration / Sign-up සාර්ථකව සම්පූර්ණ කළ පසු පමණක් +250 Points සහ +$25 USDT ප්‍රසාද දීමනාව බැර වේ!',
    registrationRuleBullet: '• Points බැර වන්නේ මිතුරා ලියාපදිංචිය සම්පූර්ණ කළ පසුව පමණි, සබැඳිය බෙදාගැනීමෙන් පමණක් නොවේ.'
  }
};

export function t(key: keyof typeof translations.en, lang: Language = 'en', params?: Record<string, string | number>): string {
  const dict = translations[lang] || translations.en;
  let str = dict[key] || translations.en[key] || key;
  
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    });
  }
  
  return str;
}
