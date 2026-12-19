import { Language } from './languageService';
import { LocalizedText, pickLocalizedText } from './educationService';

export type SmartSkillDomain =
  | 'TRADING_SKILLS'
  | 'LIQUIDITY_SKILLS'
  | 'MANAGING_RISK'
  | 'BACKTESTING'
  | 'THIRTY_MIN_DAY'
  | 'FUNDED_ACCOUNT';

export type SmartSkillDiagramType =
  | 'CANDLE_ANATOMY'
  | 'MTF_ALIGNMENT'
  | 'MARKET_STRUCTURE'
  | 'ENTRY_RETEST'
  | 'STOP_LOSS_ZONE'
  | 'TAKE_PROFIT_LADDER'
  | 'RISK_REWARD_SCALE'
  | 'JOURNAL_LOOP'
  | 'DISCIPLINE_GATE'
  | 'PATIENCE_WAIT'
  | 'BUYERS_VS_SELLERS'
  | 'SWING_HIGHS_LOWS'
  | 'SESSION_LEVELS'
  | 'EQUAL_HL_SWEEP'
  | 'TRENDLINE_LIQUIDITY'
  | 'DAILY_HL_LEVELS'
  | 'NWOG_GAP'
  | 'LIQUIDITY_ZONE'
  | 'LIQUIDITY_SWEEP_RECLAIM'
  | 'LIQUIDITY_MAGNET'
  | 'THINKING_IN_LIVES'
  | 'MAX_DRAWDOWN_SHIELD'
  | 'RISK_PER_TRADE'
  | 'ONE_R_TARGETS'
  | 'STOP_BEFORE_CLICK'
  | 'POSITION_SIZING'
  | 'ONE_TRADE_DAY'
  | 'PARTIALS_BREAKEVEN'
  | 'NEVER_MOVE_STOP'
  | 'STOP_FOR_DAY'
  | 'BAR_REPLAY'
  | 'ONE_SETUP_FILTER'
  | 'ONE_SESSION_WINDOW'
  | 'WARMUP_ROUTINE'
  | 'SCREENSHOT_AUDIT'
  | 'TRACKING_R_EQUITY'
  | 'REPLAY_REAL_DAYS'
  | 'JOURNAL_LESSONS'
  | 'SAMPLE_SIZE_CURVE'
  | 'STOP_BACKTESTING'
  | 'THIRTY_MIN_FLOW'
  | 'LEVELS_BEFORE_OPEN'
  | 'SITTING_ON_HANDS'
  | 'KNOW_NO_TRADE'
  | 'ONE_AND_DONE'
  | 'TAKE_L_CLOSE'
  | 'DID_I_FOLLOW_RULES'
  | 'CONSISTENCY_COMPOUND'
  | 'FUNDED_BUFFER'
  | 'FARMING_BASE_HITS'
  | 'PAYOUT_RULES'
  | 'MIN_WIN_DAYS'
  | 'LOWER_RISK_FUNDED'
  | 'PROTECT_DRAWDOWN'
  | 'PLAN_AROUND_RULES'
  | 'NOT_YOUR_ACCOUNT';

export type SmartSkillLevel = 'FOUNDATION' | 'INTERMEDIATE' | 'PRO';

export interface SmartTradingSkill {
  number: number;
  id: string;
  domain: SmartSkillDomain;
  categoryNumber: string;
  level: SmartSkillLevel;
  timeframe: string;
  diagramType: SmartSkillDiagramType;
  title: LocalizedText;
  explanation: LocalizedText;
  example: LocalizedText;
  paperSeparationNote: LocalizedText;
  diagramCaption: LocalizedText;
  formulaOrCheck: string;
  commonMistake: LocalizedText;
}

export interface SmartSkillDomainMeta {
  id: SmartSkillDomain;
  code: string;
  skillRange: string;
  label: LocalizedText;
  description: LocalizedText;
}

export const SMART_SKILL_DOMAINS: SmartSkillDomainMeta[] = [
  {
    id: 'TRADING_SKILLS',
    code: '01',
    skillRange: '01–10',
    label: {
      en: '01. Trading Skills',
      ta: '01. அடிப்படை வர்த்தகத் திறன்கள்',
      si: '01. Trading Skills',
    },
    description: {
      en: 'Candlesticks, timeframes, market structure, entries, SL/TP, R:R, journaling, discipline, and patience.',
      ta: 'மெழுகுவர்த்தி வாசிப்பு, Timeframes, சந்தை அமைப்பு, Entry, SL/TP, R:R, Journal, ஒழுக்கம் மற்றும் பொறுமை.',
      si: 'Candlesticks, timeframes, market structure, entries, SL/TP, R:R, journaling, discipline, and patience.',
    },
  },
  {
    id: 'LIQUIDITY_SKILLS',
    code: '02',
    skillRange: '11–20',
    label: {
      en: '02. Liquidity Skills',
      ta: '02. Liquidity திறன்கள்',
      si: '02. Liquidity Skills',
    },
    description: {
      en: 'Buyers vs sellers, swing/session/equal/daily highs & lows, trendline liquidity, NWOG, zones, and sweeps.',
      ta: 'Buyers vs Sellers, Swing/Session/Equal/Daily உச்ச-தாழ்வுகள், Trendline Liquidity, NWOG, Zones & Sweeps.',
      si: 'Buyers vs sellers, swing/session/equal/daily highs & lows, trendline liquidity, NWOG, zones, and sweeps.',
    },
  },
  {
    id: 'MANAGING_RISK',
    code: '03',
    skillRange: '21–30',
    label: {
      en: '03. Managing Risk',
      ta: '03. ரிஸ்க் மேலாண்மை',
      si: '03. Managing Risk',
    },
    description: {
      en: 'Thinking in lives, max drawdown, risk per trade, 1R targets, position sizing, partials/BE, and daily stop rules.',
      ta: 'Lives சிந்தனை, Max Drawdown, 1R இலக்குகள், Position Sizing, Partials & BE, SL நகர்த்தாமை & தினசரி நிறுத்தம்.',
      si: 'Thinking in lives, max drawdown, risk per trade, 1R targets, position sizing, partials/BE, and daily stop rules.',
    },
  },
  {
    id: 'BACKTESTING',
    code: '04',
    skillRange: '31–40',
    label: {
      en: '04. Backtesting',
      ta: '04. Backtesting பயிற்சி',
      si: '04. Backtesting',
    },
    description: {
      en: 'Bar replay, single setup/session focus, 30-min warm-up, screenshots, R tracking, and valid sample sizes.',
      ta: 'Bar Replay, ஒரே Setup & Session, 30 நிமிட Warm-up, Screenshot பதிவு, R கணக்கு மற்றும் போதிய Sample Size.',
      si: 'Bar replay, single setup/session focus, 30-min warm-up, screenshots, R tracking, and valid sample sizes.',
    },
  },
  {
    id: 'THIRTY_MIN_DAY',
    code: '05',
    skillRange: '41–50',
    label: {
      en: '05. Trading 30 Minutes a Day',
      ta: '05. தினமும் 30 நிமிட வர்த்தகம்',
      si: '05. Trading 30 Minutes a Day',
    },
    description: {
      en: 'One market, one session, pre-marked levels, sitting on hands, one trade then done, and consistency over intensity.',
      ta: 'ஒரே சந்தை, ஒரே Session, முன் குறித்த Levels, காத்திருப்பு, ஒரு Trade பிறகு ஓய்வு மற்றும் சீரான ஒழுக்கம்.',
      si: 'One market, one session, pre-marked levels, sitting on hands, one trade then done, and consistency.',
    },
  },
  {
    id: 'FUNDED_ACCOUNT',
    code: '06',
    skillRange: '51–60',
    label: {
      en: '06. Keeping a Funded Account',
      ta: '06. Funded Account பாதுகாப்பு',
      si: '06. Keeping a Funded Account',
    },
    description: {
      en: 'Building a buffer, base hits, payout rules, lower risk once funded, drawdown defense, and patience.',
      ta: 'Buffer உருவாக்கம், Base Hits, Payout விதிகள், குறைந்த ரிஸ்க், Drawdown பாதுகாப்பு மற்றும் பொறுமை.',
      si: 'Building a buffer, base hits, payout rules, lower risk once funded, drawdown defense, and patience.',
    },
  },
];

function buildSkill(cfg: {
  number: number;
  slug: string;
  domain: SmartSkillDomain;
  cat: string;
  level: SmartSkillLevel;
  tf: string;
  diagram: SmartSkillDiagramType;
  enTitle: string;
  taTitle: string;
  enExp: string;
  taExp: string;
  enExample: string;
  taExample: string;
  enPaper: string;
  taPaper: string;
  enCaption: string;
  taCaption: string;
  formula: string;
  enTrap: string;
  taTrap: string;
}): SmartTradingSkill {
  const numStr = String(cfg.number).padStart(2, '0');
  return {
    number: cfg.number,
    id: `skill_${numStr}_${cfg.slug}`,
    domain: cfg.domain,
    categoryNumber: cfg.cat,
    level: cfg.level,
    timeframe: cfg.tf,
    diagramType: cfg.diagram,
    title: { en: cfg.enTitle, ta: cfg.taTitle, si: cfg.enTitle },
    explanation: { en: cfg.enExp, ta: cfg.taExp, si: cfg.enExp },
    example: { en: cfg.enExample, ta: cfg.taExample, si: cfg.enExample },
    paperSeparationNote: { en: cfg.enPaper, ta: cfg.taPaper, si: cfg.enPaper },
    diagramCaption: { en: cfg.enCaption, ta: cfg.taCaption, si: cfg.enCaption },
    formulaOrCheck: cfg.formula,
    commonMistake: { en: cfg.enTrap, ta: cfg.taTrap, si: cfg.enTrap },
  };
}

export const SMART_TRADING_SKILLS: SmartTradingSkill[] = [
  // =========================================================================
  // 01. TRADING SKILLS (01–10)
  // =========================================================================
  buildSkill({
    number: 1,
    slug: 'reading_candlesticks',
    domain: 'TRADING_SKILLS',
    cat: '01',
    level: 'FOUNDATION',
    tf: '5m / 15m / 1H',
    diagram: 'CANDLE_ANATOMY',
    enTitle: 'Reading Candlesticks',
    taTitle: 'Reading Candlesticks (மெழுகுவர்த்தி வாசிப்பு)',
    enExp:
      'A candlestick shows the battle between buyers and sellers inside one time window. The body shows net control (Open to Close), while wicks show rejected prices where aggressive orders ran out of steam.',
    taExp:
      'ஒரு மெழுகுவர்த்தி குறிப்பிட்ட நேரத்தில் Buyers மற்றும் Sellers இடையிலான போட்டியைக் காட்டுகிறது. Body என்பது இறுதி வெற்றியை (Open→Close) காட்டும்; Wick என்பது சந்தை நிராகரித்த விலையைக் காட்டும்.',
    enExample:
      'BTC/USDT 1H candle dips to $93,800 support, snaps back, and closes green at $94,650 leaving a long lower wick (2.5x body). That long lower wick proves buyers absorbed sellers at $93,800.',
    taExample:
      'BTC/USDT 1H மெழுகுவர்த்தி $93,800 Support வரை இறங்கி, உடனே மேலேறி $94,650-இல் பச்சையாக முடிந்தால், நீண்ட கீழ் Wick அங்கே Buyers வலுவாக வாங்கியதைக் காட்டுகிறது.',
    enPaper:
      'Spot Paper: Wait for full candle close before buying 1x cash. Futures Paper: Never anticipate reversal mid-candle before close confirms.',
    taPaper:
      'Spot Paper: Candle முழுமையாக முடிந்த பிறகே 1x Buy செய்யவும். Futures Paper: Candle முடியும் முன் அவசரப்பட வேண்டாம்.',
    enCaption: 'Open, Close, High, Low & Long Lower Wick Buyer Absorption',
    taCaption: 'Open, Close, High, Low & கீழ் Wick வாங்குபவர் பலம்',
    formula: 'Rejection Signal = Wick Length >= 2x Candle Body at Key Level',
    enTrap: 'Entering on an unfinished candle wick 2 minutes before close, then watching it flip red.',
    taTrap: 'Candle முடிவதற்கு முன்பே Wick பார்த்து நுழைந்து, கடைசியில் அது சிவப்பாக மாறி நஷ்டமடைவது.',
  }),
  buildSkill({
    number: 2,
    slug: 'timeframes',
    domain: 'TRADING_SKILLS',
    cat: '01',
    level: 'FOUNDATION',
    tf: '1D / 4H -> 15m / 5m',
    diagram: 'MTF_ALIGNMENT',
    enTitle: 'Timeframes',
    taTitle: 'Timeframes (கால அளவு ஒருங்கிணைப்பு)',
    enExp:
      'Higher timeframes (1D, 4H) set the map and primary trend direction; middle timeframes (1H) mark key liquidity levels; lower timeframes (15m, 5m) only fine-tune entry timing with tighter stops.',
    taExp:
      'பெரிய Timeframes (1D, 4H) முக்கிய திசையையும், 1H முக்கிய விலை மண்டலங்களையும் காட்டும். 15m மற்றும் 5m என்பது சரியான நேரத்தில் Entry எடுப்பதற்கு மட்டுமே.',
    enExample:
      'ETH/USDT is bullish on 4H (making Higher Highs). On 15m it pulls back into a 4H zone—you look ONLY for Long confirmations on 5m instead of fighting the 4H uptrend.',
    taExample:
      '4H-இல் ETH/USDT ஏற்றத்தில் இருந்தால், 15m/5m-இல் விலை கீழே Pullback வரும்போது 4H திசையில் Long மட்டுமே தேட வேண்டும்.',
    enPaper:
      'Spot Paper: Anchor swings on 4H/1D. Futures Paper: Align 1H bias with 5m/15m triggers.',
    taPaper:
      'Spot Paper: 4H/1D அடிப்படையில் திட்டமிடுங்கள். Futures Paper: 1H திசையுடன் 5m/15m-ஐ இணையுங்கள்.',
    enCaption: 'Top-Down Flow: 4H Bias -> 1H Key Zone -> 5m Trigger',
    taCaption: 'மேலிருந்து கீழ்: 4H திசை -> 1H மண்டலம் -> 5m நுழைவு',
    formula: 'HTF (Bias) + MTF (Zone) + LTF (Entry Trigger)',
    enTrap: 'Staring at a 1-minute chart and panicking over tiny wicks that are invisible on the 1H chart.',
    taTrap: '1-நிமிட Chart-ஐ மட்டும் பார்த்துப் பயப்படுவது—4H திசையைப் பார்க்க மறப்பது.',
  }),
  buildSkill({
    number: 3,
    slug: 'market_structure',
    domain: 'TRADING_SKILLS',
    cat: '01',
    level: 'FOUNDATION',
    tf: '15m / 1H / 4H',
    diagram: 'MARKET_STRUCTURE',
    enTitle: 'Market Structure',
    taTitle: 'Market Structure (சந்தை அமைப்பு)',
    enExp:
      'Uptrends print Higher Highs (HH) and Higher Lows (HL). Downtrends print Lower Highs (LH) and Lower Lows (LL). A Break of Structure (BOS) confirms continuation; a Change of Character (CHoCH) warns the trend may shift.',
    taExp:
      'ஏற்றத்தில் Higher High (HH) & Higher Low (HL) உருவாகும்; சரிவில் Lower High (LH) & Lower Low (LL) உருவாகும். BOS போக்கு தொடர்வதையும், CHoCH போக்கு மாறுவதையும் காட்டும்.',
    enExample:
      'SOL/USDT prints HH at $198, pulls back to HL at $186, then closes a 1H candle above $198 (BOS). Structure remains bullish until $186 HL breaks.',
    taExample:
      'SOL $198 HH அடித்து $186 HL-க்கு இறங்கி, மீண்டும் $198-க்கு மேல் 1H Candle முடிந்தால் அது Bullish BOS ஆகும்; $186 உடையும் வரை ஏற்றமே.',
    enPaper:
      'Spot Paper: Only hold Spot swings while Higher Lows remain intact. Futures Paper: Short only after confirmed Lower High / BOS down.',
    taPaper:
      'Spot Paper: Higher Low உடையும் வரை மட்டுமே வைத்திருக்கவும். Futures Paper: கீழ் BOS உறுதியான பின்பே Short ஆய்வு செய்க.',
    enCaption: 'HH/HL Uptrend, Break of Structure (BOS), and CHoCH Shift',
    taCaption: 'HH/HL ஏற்ற அமைப்பு, BOS மற்றும் CHoCH மாற்றம்',
    formula: 'Bullish Structure Intact === Latest Higher Low Holds',
    enTrap: 'Calling a trend reversal before price closes past the defining swing point.',
    taTrap: 'முக்கிய Swing உடையாமல் முன்கூட்டியே Trend மாறிவிட்டதாக நினைத்து எதிர் Trade எடுப்பது.',
  }),
  buildSkill({
    number: 4,
    slug: 'entries',
    domain: 'TRADING_SKILLS',
    cat: '01',
    level: 'INTERMEDIATE',
    tf: '5m / 15m',
    diagram: 'ENTRY_RETEST',
    enTitle: 'Entries',
    taTitle: 'Entries (சரியான நுழைவு முறை)',
    enExp:
      'Professional entries wait for price to reach a pre-planned level AND show confirmation (displacement close, engulfing, or retest hold) instead of chasing mid-move green candles.',
    taExp:
      'தொழில்முறை நுழைவு என்பது நாம் குறித்து வைத்திருக்கும் விலைக்குச் சந்தை வந்து உறுதிப்படுத்திய (Retest / Engulfing) பிறகே நுழைவதாகும்—ஓடும் விலையைத் துரத்துவதல்ல.',
    enExample:
      'BTC breaks $95,000 resistance. Instead of buying at $95,700 mid-air, you set an educational Limit Study at the $95,000 retest zone with confirmation.',
    taExample:
      'BTC $95,000 Resistance உடைந்த உடனே $95,700-இல் வாங்காமல், விலை $95,000 Retest-க்குத் திரும்பித் தாங்கும்போது Entry எடுக்க வேண்டும்.',
    enPaper:
      'Spot Paper: Use limit pullbacks to save 0.15%–0.4% entry cost. Futures Paper: Wait for confirmation candle close before clicking.',
    taPaper:
      'Spot Paper: Retest Limit மூலம் கட்டணம்/விலை மிச்சப்படுத்தவும். Futures Paper: Confirmation முடிந்த பின்பே நுழையவும்.',
    enCaption: 'Breakout -> Calm Retest at Level -> Confirmed Entry',
    taCaption: 'Breakout -> Level Retest -> உறுதிப்படுத்திய Entry',
    formula: 'Valid Entry = Pre-Marked Level + Candle Confirmation + Defined SL',
    enTrap: 'FOMO market-buying after a huge candle already ran 3x ATR away from support.',
    taTrap: 'பெரிய பச்சை Candle ஓடிய பிறகு FOMO-இல் உச்சியில் நுழைந்து உடனே Drawdown பார்ப்பது.',
  }),
  buildSkill({
    number: 5,
    slug: 'stop_loss',
    domain: 'TRADING_SKILLS',
    cat: '01',
    level: 'FOUNDATION',
    tf: 'All TFs',
    diagram: 'STOP_LOSS_ZONE',
    enTitle: 'Stop Loss',
    taTitle: 'Stop Loss (நஷ்டத் தடுப்பு எல்லை)',
    enExp:
      'A Stop Loss is the exact price where your trade idea is proven wrong by market structure—NOT a random dollar number. It protects you from turning one wrong idea into an account disaster.',
    taExp:
      'Stop Loss என்பது உங்கள் கணிப்பு தவறாகிவிட்டது எனச் சந்தை நிரூபிக்கும் துல்லியமான விலை எல்லை. இது ஒரு சிறிய தவறு பெரிய கணக்கு இழப்பாக மாறுவதைத் தடுக்கிறது.',
    enExample:
      'You study a Long at $94,500 after a sweep low at $94,100. Your structural Stop Loss sits just below the sweep wick at $93,980—if breached, buyers lost control.',
    taExample:
      '$94,100 Sweep-க்குப் பிறகு $94,500-இல் Long ஆய்வு செய்தால், $93,980 (Wick-க்கு கீழ்) தான் சரியான SL; அதற்குக் கீழ் சென்றால் உங்கள் திட்டம் தவறு.',
    enPaper:
      'Spot Paper: Structural invalidation exit preserves USDT cash. Futures Paper: Hard stop far ahead of liquidation.',
    taPaper:
      'Spot Paper: கட்டமைப்பு உடையும்போது USDT-ஐக் காக்கவும். Futures Paper: Liquidation-க்கு மிக முன்பே Hard SL வைக்கவும்.',
    enCaption: 'Structural Invalidation Below Swing Low Wick (Not Random %)',
    taCaption: 'Swing Low Wick-க்கு கீழ் கட்டமைப்பு SL எல்லை',
    formula: 'SL Placement = Beyond Structure Invalidation + Wick Buffer',
    enTrap: 'Trading without a Stop Loss or hiding it inside tight market noise.',
    taTrap: 'Stop Loss இல்லாமல் Trade எடுப்பது அல்லது Wick அடிக்கும் இடத்திலேயே நெருக்கமாக வைப்பது.',
  }),
  buildSkill({
    number: 6,
    slug: 'take_profit',
    domain: 'TRADING_SKILLS',
    cat: '01',
    level: 'FOUNDATION',
    tf: 'All TFs',
    diagram: 'TAKE_PROFIT_LADDER',
    enTitle: 'Take Profit',
    taTitle: 'Take Profit (லாபப் பதிவு இலக்குகள்)',
    enExp:
      'Unrealized profit is not yours until locked. Plan Take Profit targets at opposing liquidity pools (prior swing highs/lows, session highs, or 1R/2R/3R levels) before entering.',
    taExp:
      'Trade மூடாத வரை லாபம் உங்களுடையதல்ல. முந்தைய Swing High/Low அல்லது Liquidity மண்டலங்களில் TP1, TP2, TP3 இலக்குகளை நுழைவதற்கு முன்பே முடிவு செய்யுங்கள்.',
    enExample:
      'Long BTC at $94,500 with SL $94,000 ($500 risk = 1R). Set TP1 at $95,000 (1R), TP2 at $95,500 (2R prior swing high), and TP3 runner at $96,000 (3R).',
    taExample:
      'BTC Entry $94,500, SL $94,000 (1R = $500) எனில் TP1 $95,000 (1R), TP2 $95,500 (2R), TP3 $96,000 (3R) எனப் பிரித்துப் பதிவு செய்யவும்.',
    enPaper:
      'Spot Paper: Ensure TP1 exceeds 3x Spot fees (>1.0%). Futures Paper: Always use reduce-only TP orders.',
    taPaper:
      'Spot Paper: TP1 கட்டணத்தை விட 3x அதிகம் (>1%) இருக்கட்டும். Futures Paper: TP எப்போதும் Reduce-Only ஆக இருக்க வேண்டும்.',
    enCaption: '3-Stage Exit Ladder: TP1 (1R) -> TP2 (2R) -> TP3 Liquidity',
    taCaption: '3-படி லாப ஏணி: TP1 (1R) -> TP2 (2R) -> TP3 Liquidity',
    formula: 'Targets Placed At Opposing Liquidity (Never Arbitrary Hope)',
    enTrap: 'Holding past clear opposing resistance out of greed and watching profit vanish.',
    taTrap: 'பேராசையில் Resistance மட்டத்தைத் தாண்டியும் விற்காமல் லாபத்தை இழப்பது.',
  }),
  buildSkill({
    number: 7,
    slug: 'risk_to_reward',
    domain: 'TRADING_SKILLS',
    cat: '01',
    level: 'FOUNDATION',
    tf: 'All TFs',
    diagram: 'RISK_REWARD_SCALE',
    enTitle: 'Risk to Reward',
    taTitle: 'Risk to Reward (ரிஸ்க்-லாப விகிதம்)',
    enExp:
      'Risk to Reward (R:R) compares how much you lose if wrong (1R) to how much you gain if right (2R, 3R). At 1:2 R:R, winning only 4 out of 10 trades still makes you profitable (+2R net).',
    taExp:
      'நீங்கள் தவறானால் இழக்கும் தொகை (1R) மற்றும் சரியானால் கிடைக்கும் லாபம் (2R/3R) இடையிலான விகிதம் இது. 1:2 R:R-இல் 10-இல் 4 முறை ஜெயித்தாலே நிகர லாபம் (+2R) கிடைக்கும்.',
    enExample:
      'Risk $20 (1R) to target $40 (2R). Over 10 trades with 4 wins (+$160) and 6 losses (-$120), net profit is +$40 (+2R) despite a 40% win rate.',
    taExample:
      '$20 (1R) ரிஸ்க் எடுத்து $40 (2R) இலக்கு வைத்தால், 10 Trade-களில் 4 Win (+$160) மற்றும் 6 Loss (-$120) வந்தாலும் மொத்த லாபம் +$40 (+2R) ஆகும்.',
    enPaper:
      'Spot Paper: Minimum 1.8:1 R:R net of fees. Futures Paper: Never take <1.5:1 setups after slippage/fees.',
    taPaper:
      'Spot Paper: கட்டணம் கழித்து குறைந்தது 1.8:1 R:R தேவை. Futures Paper: 1.5:1-க்குக் குறைவான வாய்ப்பை விடுங்கள்.',
    enCaption: '1R Risk vs 2R Reward = Profitable Even at 40% Win Rate',
    taCaption: '1R ரிஸ்க் vs 2R லாபம் = 40% Win Rate-லும் நிகர லாபம்',
    formula: 'R:R = (Target - Entry) / |Entry - StopLoss| >= 2.0',
    enTrap: 'Risking $100 to make $40 (0.4:1 R:R)—requiring an impossible 75%+ win rate.',
    taTrap: '$100 ரிஸ்க் எடுத்து $40 லாபம் பார்ப்பது—இது நீண்ட காலத்தில் கணக்கை அழிக்கும்.',
  }),
  buildSkill({
    number: 8,
    slug: 'journaling',
    domain: 'TRADING_SKILLS',
    cat: '01',
    level: 'FOUNDATION',
    tf: 'Daily',
    diagram: 'JOURNAL_LOOP',
    enTitle: 'Journaling',
    taTitle: 'Journaling (வர்த்தகப் பதிவேடு)',
    enExp:
      'A trading journal turns random experiences into measurable data. Log every trade setup, timeframe, entry reason, R result, screenshot, and emotional state to discover what actually pays you.',
    taExp:
      'உங்கள் ஒவ்வொரு Trade-இன் Setup, நேரம், நுழைவு காரணம், R முடிவு, Screenshot மற்றும் மனநிலையைப் பதிவு செய்தால் மட்டுமே எது லாபம் தருகிறது, எது நஷ்டம் தருகிறது என்பது புரியும்.',
    enExample:
      'Reviewing 25 logged studies reveals: London-session Sweep setups earned +9R, while late-night boredom trades lost -7R. Simply cutting late trades doubles net performance.',
    taExample:
      '25 பதிவுகளைப் பார்க்கும்போது: காலை Setup +9R தந்தது, இரவு அவசர Trade -7R இழந்தது எனத் தெரிந்தால், இரவு வர்த்தகத்தை நிறுத்தினாலே லாபம் இரட்டிப்பாகும்.',
    enPaper:
      'Keep Spot Paper journals and Futures Paper journals strictly in separate tabs/logs.',
    taPaper:
      'Spot Paper மற்றும் Futures Paper பதிவுகளை எப்போதும் தனித்தனி பிரிவுகளாகப் பராமரிக்கவும்.',
    enCaption: 'Plan -> Study Execute -> Screenshot & R Log -> Weekly Audit',
    taCaption: 'திட்டம் -> பயிற்சி -> Screenshot & R பதிவு -> வாரத் தணிக்கை',
    formula: 'Every Entry Logged: Setup + R Result + Rule Adherence (Y/N)',
    enTrap: 'Only checking account balance and never logging why losses happened.',
    taTrap: 'Wallet தொகையை மட்டும் பார்த்துவிட்டு நஷ்டத்திற்கான காரணத்தை எழுதாமல் விடுவது.',
  }),
  buildSkill({
    number: 9,
    slug: 'discipline',
    domain: 'TRADING_SKILLS',
    cat: '01',
    level: 'FOUNDATION',
    tf: 'Always',
    diagram: 'DISCIPLINE_GATE',
    enTitle: 'Discipline',
    taTitle: 'Discipline (விதிப் பின்பற்றல் ஒழுக்கம்)',
    enExp:
      'Discipline is executing your written checklist identically whether you just won 3 times in a row or lost 2 times in a row—never bending rules based on mood.',
    taExp:
      'தொடர்ந்து 3 முறை ஜெயித்தாலும் சரி, 2 முறை தோற்றாலும் சரி—உங்கள் எழுதப்பட்ட விதிகளை உணர்ச்சிவசப்பட்டு மாற்றாமல் ஒரே மாதிரி பின்பற்றுவதே ஒழுக்கம்.',
    enExample:
      'Your plan requires 4H alignment + sweep + SL before entry. Even when BTC pumps fast without pulling back, discipline says: "Not my setup, skip calmly."',
    taExample:
      'உங்கள் விதிப்படி Retest வராமல் BTC வேகமாக மேலேறினால், "இது என் Setup இல்லை" என அமைதியாகத் தவிர்ப்பதே உண்மையான ஒழுக்கம்.',
    enPaper:
      'Discipline means honoring the 100% separation between Spot Paper rules and Futures Paper rules.',
    taPaper:
      'Spot Paper விதிகளையும் Futures Paper விதிகளையும் எப்போதும் கலக்காமல் பிரித்து வைத்திருப்பதே ஒழுக்கம்.',
    enCaption: 'Checklist Gate: All Rules Met -> Enter | Any Missing -> Skip',
    taCaption: 'விதிச் சோதனை: அனைத்தும் சரி -> நுழை | குறை இருந்தால் -> தவிர்க்கவும்',
    formula: 'Execution = 100% Written Plan (0% Impulse)',
    enTrap: 'Changing rules mid-trade because price looks "so close to bouncing".',
    taTrap: 'Trade நடுவே "இன்னும் கொஞ்சத்தில் திரும்பிவிடும்" என விதியை மீறுவது.',
  }),
  buildSkill({
    number: 10,
    slug: 'patience',
    domain: 'TRADING_SKILLS',
    cat: '01',
    level: 'FOUNDATION',
    tf: 'All TFs',
    diagram: 'PATIENCE_WAIT',
    enTitle: 'Patience',
    taTitle: 'Patience (சரியான நேரத்திற்கான பொறுமை)',
    enExp:
      '90% of trading skill is waiting in cash while price travels between levels. Patience pays twice: you avoid chopped losses in the middle AND get cleaner R:R at real extremes.',
    taExp:
      'வர்த்தகத்தின் 90% திறமை காத்திருப்பதில்தான் உள்ளது. நடு விலையில் அவசரப்படாமல் உங்கள் சரியான Level வரும் வரை காத்திருந்தால் நஷ்டம் குறைந்து R:R உயரும்.',
    enExample:
      'BTC is chopping at $94,800 while your marked key liquidity zone sits at $93,900. Waiting 3 hours in USDT saves two -1R chop stops and catches the real +2.5R bounce.',
    taExample:
      'உங்கள் முக்கிய Level $93,900-இல் இருக்கும்போது $94,800 நடுச் சந்தையில் 3 மணி நேரம் காத்திருப்பதன் மூலம் தேவையற்ற 2 Loss-களைத் தவிர்க்கலாம்.',
    enPaper:
      'Spot Paper: Staying 100% in USDT cash during chop is a winning defensive position.',
    taPaper:
      'Spot Paper: தெளிவில்லாத சந்தையில் USDT-ஆகக் காத்திருப்பதே சிறந்த தற்காப்பு நிலையாகும்.',
    enCaption: 'Mid-Range Noise (Wait in Cash) -> Price Hits Marked Zone -> Act',
    taCaption: 'நடுச்சந்தை குழப்பம் (காத்திரு) -> குறித்த Level வந்ததும் செயல்',
    formula: 'Time In Cash > Time In Choppy Low-Quality Setups',
    enTrap: 'Clicking buy out of impatience because "nothing has happened for 40 minutes".',
    taTrap: '"40 நிமிஷமா ஒண்ணுமே நடக்கல" எனப் பொறுமை இழந்து தவறான இடத்தில் நுழைவது.',
  }),

  // =========================================================================
  // 02. LIQUIDITY SKILLS (11–20)
  // =========================================================================
  buildSkill({
    number: 11,
    slug: 'buyers_vs_sellers',
    domain: 'LIQUIDITY_SKILLS',
    cat: '02',
    level: 'FOUNDATION',
    tf: '5m / 15m / 1H',
    diagram: 'BUYERS_VS_SELLERS',
    enTitle: 'Buyers vs Sellers',
    taTitle: 'Buyers vs Sellers (வாங்குவோர் vs விற்போர் பலம்)',
    enExp:
      'Every price move requires a willing buyer and seller. Large aggressive orders need opposing liquidity (resting stop-losses or limit orders) to fill without massive slippage.',
    taExp:
      'விலை நகர்வதற்கு எதிர் தரப்பு ஆர்டர்கள் (Liquidity) தேவை. பெரிய நிறுவனங்கள் வாங்க வேண்டுமென்றால், முதலில் மற்றவர்களின் Sell Stop-Loss ஆர்டர்களைத் தேடித் தாக்குவார்கள்.',
    enExample:
      'When retail traders place Sell Stops beneath $94,000, big buyers sweep $93,950 to absorb all those forced sells, filling huge Long size at a discount.',
    taExample:
      'சிறு வர்த்தகர்கள் $94,000 கீழே Stop-Loss வைத்தால், பெரிய Buyers $93,950 வரை இறக்கி அந்த Sell ஆர்டர்களை மொத்தமாக வாங்கி விலையை மேலேற்றுவார்கள்.',
    enPaper:
      'Educational focus: Read where trapped traders must buy/sell rather than chasing green/red emotion.',
    taPaper:
      'கல்வி நோக்கம்: சாதாரண வர்த்தகர்கள் எங்கே சிக்கியிருக்கிறார்கள் என்பதைப் புரிந்து செயல்படுங்கள்.',
    enCaption: 'Trapped Stop Orders Fuel Counter-Move Absorption',
    taCaption: 'சிக்கிய Stop-Loss ஆர்டர்கள் பெரிய நிறுவனங்களின் எரிபொருள்',
    formula: 'Big Fill Needs Counter-Orders = Retail Stops Provide Liquidity',
    enTrap: 'Assuming price drops "for no reason" right before exploding upward—it dropped to fill buy liquidity.',
    taTrap: 'விலை ஏன் கீழே போய் உடனே மேலே போனது எனத் தெரியாமல் பயந்து வெளியேறுவது.',
  }),
  buildSkill({
    number: 12,
    slug: 'swing_highs_and_lows',
    domain: 'LIQUIDITY_SKILLS',
    cat: '02',
    level: 'FOUNDATION',
    tf: '15m / 1H / 4H',
    diagram: 'SWING_HIGHS_LOWS',
    enTitle: 'Swing Highs and Lows',
    taTitle: 'Swing Highs and Lows (முக்கிய உச்சி & அடிப்புள்ளி)',
    enExp:
      'Major Swing Highs hold Buy-Side Liquidity (short stop-losses + breakout buyers). Major Swing Lows hold Sell-Side Liquidity (long stop-losses). These clear V-shaped pivots are primary liquidity pools.',
    taExp:
      'முக்கிய Swing High உச்சிகளுக்கு மேல் Short Stop-Loss-களும் (BSL), Swing Low அடியில் Long Stop-Loss-களும் (SSL) குவிந்திருக்கும். இவை சந்தையின் முக்கிய இலக்குகளாகும்.',
    enExample:
      'On 1H ETH/USDT, $3,180 is a clean Swing Low with long space below it. Once price dips to $3,172 and reclaims $3,180, SSL has been harvested.',
    taExample:
      '1H ETH-இல் $3,180 ஒரு தெளிவான Swing Low எனில், விலை $3,172 வரை சென்று உடனே $3,180 மேல் திரும்பினால் அந்த Sell-Side Liquidity எடுக்கப்பட்டுவிட்டது.',
    enPaper:
      'Use Swing Highs/Lows to map Spot Paper TP targets and Futures Paper sweep zones.',
    taPaper:
      'Swing High/Low புள்ளிகளை TP இலக்காகவும் Sweep எச்சரிக்கை மண்டலமாகவும் பயன்படுத்துங்கள்.',
    enCaption: 'BSL Resting Above Swing Highs · SSL Resting Below Swing Lows',
    taCaption: 'Swing High மேல் BSL · Swing Low கீழ் SSL குவியல்',
    formula: 'Clean Pivot High => BSL Pool | Clean Pivot Low => SSL Pool',
    enTrap: 'Putting Stop-Loss exactly on an obvious 1H Swing Low where everyone else already placed theirs.',
    taTrap: 'எல்லோரும் பார்க்கும் தெளிவான Swing Low-லேயே Stop-Loss வைத்து Sweep-ல் மாட்டுவது.',
  }),
  buildSkill({
    number: 13,
    slug: 'session_highs_and_lows',
    domain: 'LIQUIDITY_SKILLS',
    cat: '02',
    level: 'INTERMEDIATE',
    tf: '5m / 15m',
    diagram: 'SESSION_LEVELS',
    enTitle: 'Session Highs and Lows',
    taTitle: 'Session Highs and Lows (ஆசிய/லண்டன்/நியூயார்க் எல்லைகள்)',
    enExp:
      'Asia, London, and New York sessions each establish distinct Highs and Lows. London often sweeps the Asia High or Low first before choosing the true intraday expansion move.',
    taExp:
      'ஆசிய, லண்டன், நியூயார்க் Session-கள் ஒவ்வொன்றும் தனி High/Low உருவாக்கும். பல நேரங்களில் லண்டன் Session ஆசியாவின் High அல்லது Low-ஐ Sweep செய்துவிட்டுத்தான் உண்மையான திசையில் நகரும்.',
    enExample:
      'Asia ranges between $94,200–$94,700. At London open, price spikes to $94,140 (sweeping Asia Low), snaps back inside $94,250, and rallies toward Asia High ($94,700).',
    taExample:
      'ஆசியா $94,200–$94,700 வரை இருந்தால், லண்டன் திறப்பில் $94,140 (Asia Low Sweep) அடித்துவிட்டு $94,700 நோக்கி ஏறும் வாய்ப்பு அதிகம்.',
    enPaper:
      'Great for marking clean intraday targets without guessing random price lines.',
    taPaper:
      'Intraday TP இலக்குகளை யூகிக்காமல் Session High/Low அடிப்படையில் துல்லியமாகக் குறிக்கலாம்.',
    enCaption: 'Asia Range High/Low -> London Sweep -> Expansion Toward Opposite End',
    taCaption: 'ஆசிய வரம்பு High/Low -> லண்டன் Sweep -> எதிர் எல்லை இலக்கு',
    formula: 'Mark Prior Session High & Low Before Active Session Open',
    enTrap: 'Buying a London open breakdown beneath Asia Low without waiting to see if it reclaims.',
    taTrap: 'ஆசிய Low உடைந்த உடனே கீழே செல்லும் என நம்பி அவசரமாக Short/Sell எடுப்பது.',
  }),
  buildSkill({
    number: 14,
    slug: 'equal_highs_and_lows',
    domain: 'LIQUIDITY_SKILLS',
    cat: '02',
    level: 'INTERMEDIATE',
    tf: '15m / 1H / 4H',
    diagram: 'EQUAL_HL_SWEEP',
    enTitle: 'Equal Highs and Lows',
    taTitle: 'Equal Highs and Lows (சம உச்சி & சம அடி)',
    enExp:
      'Two or more highs/lows at almost the same price look like "unbreakable support/resistance" to retail traders—creating a massive stop-loss pool just behind them that price loves to sweep.',
    taExp:
      'ஒரே விலையில் 2–3 முறை தொட்டால் அது "உடையாத Support/Resistance" எனப் பலர் அங்கே Stop-Loss வைப்பார்கள். ஆனால் அந்தச் சம புள்ளிகளுக்குப் பின் இருக்கும் Liquidity-ஐ சந்தை அடிக்கடி Sweep செய்யும்.',
    enExample:
      'ETH bounces twice at $3,200 forming clean Equal Lows. Before a real rally begins, price dips sharply to $3,186 (triggering $3,195 stops) and rockets to $3,280.',
    taExample:
      'ETH $3,200-இல் 2 முறை திரும்பி Equal Lows உருவாக்கினால், $3,186 வரை இறங்கி Stop-Loss-களை அடித்த பின்பே $3,280 நோக்கி வலுவாக உயரும்.',
    enPaper:
      'Never use Equal Lows as tight Stop-Loss protection in Spot or Futures Paper studies.',
    taPaper:
      'Equal Low-க்கு மிக அருகில் Stop-Loss வைக்காமல் Sweep முடிந்து திரும்பிய பிறகே நுழையுங்கள்.',
    enCaption: 'Double Equal Lows (Retail Support Trap) -> Sweep Wick -> Real Rally',
    taCaption: 'இரட்டை Equal Lows பொறி -> Sweep Wick -> உண்மையான ஏற்றம்',
    formula: 'Equal Highs/Lows = Target Pool (Wait For Sweep, Not Early Entry)',
    enTrap: 'Buying blindly on the 3rd touch of flat equal lows with stop 0.2% underneath.',
    taTrap: 'சம அடிப்பகுதியின் 3-வது தொடுதலிலேயே மிக நெருக்கமான SL உடன் Buy எடுப்பது.',
  }),
  buildSkill({
    number: 15,
    slug: 'trendline_liquidity',
    domain: 'LIQUIDITY_SKILLS',
    cat: '02',
    level: 'INTERMEDIATE',
    tf: '15m / 1H',
    diagram: 'TRENDLINE_LIQUIDITY',
    enTitle: 'Trendline Liquidity',
    taTitle: 'Trendline Liquidity (சாய்வு கோடு Liquidity பொறி)',
    enExp:
      'Diagonal retail trendlines with 3+ clean touches accumulate trailing stop-losses right beneath each higher touch. When price sweeps through the trendline, forced liquidations create sharp moves.',
    taExp:
      '3+ முறை தொட்டுச் செல்லும் Diagonal Trendline-க்குக் கீழே வர்த்தகர்கள் Stop-Loss நகர்த்தி வைப்பார்கள். அந்தக் கோட்டை சந்தை உடைத்துச் செல்லும்போது வேகமான நகர்வு ஏற்படும்.',
    enExample:
      'BTC rides a steep 15m trendline for 4 touches. On touch #5, price slices straight through the trendline to sweep all 4 pockets of trailing stops into a 1H demand zone before bouncing.',
    taExample:
      'BTC 15m Trendline-இல் 4 முறை ஏறி 5-வது முறை அந்தக் கோட்டை உடைத்து அனைத்து Trailing Stop-களையும் அடித்துவிட்டு, கீழ் உள்ள 1H Demand Zone-இல் இருந்து திரும்பும்.',
    enPaper:
      'Treat diagonal trendlines as liquidity targets to break/sweep—not concrete floors.',
    taPaper:
      'Trendline கோடுகளை உடையாத தரையாக நினைக்காமல் Liquidity மண்டலமாகப் பாருங்கள்.',
    enCaption: 'Retail Trendline Touches (Stops Stacked Below) -> Breakdown Sweep',
    taCaption: 'Trendline தொடுதல்களின் கீழ் குவியும் Stop-கள் -> உடைப்பு Sweep',
    formula: '3+ Touch Trendline => Stacked Trailing Stops Underneath',
    enTrap: 'Buying the 4th or 5th trendline touch when higher-timeframe demand sits 1.5% lower.',
    taTrap: 'கீழே பெரிய Demand Zone இருக்கும்போது 4-வது/5-வது Trendline தொடுதலில் வாங்குவது.',
  }),
  buildSkill({
    number: 16,
    slug: 'daily_highs_and_lows',
    domain: 'LIQUIDITY_SKILLS',
    cat: '02',
    level: 'FOUNDATION',
    tf: '1H / 4H / 1D',
    diagram: 'DAILY_HL_LEVELS',
    enTitle: 'Daily Highs and Lows',
    taTitle: 'Daily Highs and Lows (நேற்றைய தினசரி உச்சி & அடி)',
    enExp:
      'Previous Day High (PDH) and Previous Day Low (PDL) are the two most-watched institutional reference levels on any chart. Expect strong reactions—either rejection sweeps or clean break-and-hold continuations.',
    taExp:
      'நேற்றைய தினத்தின் உயர்ந்த விலை (PDH) மற்றும் குறைந்த விலை (PDL) ஆகியவை பெரிய வர்த்தகர்கள் அனைவரும் கவனிக்கும் முக்கிய எல்லைகள். இங்கே விலை நிச்சயம் வலிமையாக எதிர்வினையாற்றும்.',
    enExample:
      'Price sweeps Yesterday’s Low (PDL $92,400), fails to close a 15m candle below it, and reclaims $92,550—giving a high-probability long target back toward PDH ($94,800).',
    taExample:
      'சந்தை PDL ($92,400)-ஐத் தொட்டு கீழே Candle முடியாமல் $92,550 மேல் திரும்பினால், அடுத்த இலக்கு PDH ($94,800) நோக்கிச் செல்ல வாய்ப்பு அதிகம்.',
    enPaper:
      'Mark PDH and PDL at the start of every daily Spot or Futures Paper review.',
    taPaper:
      'ஒவ்வொரு நாளும் பயிற்சி தொடங்கும் முன் PDH மற்றும் PDL கோடுகளை முதலில் வரைந்து கொள்ளுங்கள்.',
    enCaption: 'PDH (Buy-Side Pool) & PDL (Sell-Side Pool) Institutional Anchors',
    taCaption: 'PDH (மேல் Liquidity) & PDL (கீழ் Liquidity) தினசரி எல்லைகள்',
    formula: 'Mark PDH & PDL Daily -> Watch Reclaim vs Acceptance',
    enTrap: 'Ignoring where Yesterday’s High or Low sits and getting rejected right at PDH.',
    taTrap: 'நேற்றைய High/Low எங்கே உள்ளது எனப் பார்க்காமல் PDH அருகில் Buy எடுப்பது.',
  }),
  buildSkill({
    number: 17,
    slug: 'new_week_opening_gap',
    domain: 'LIQUIDITY_SKILLS',
    cat: '02',
    level: 'PRO',
    tf: '1H / 4H / 1W',
    diagram: 'NWOG_GAP',
    enTitle: 'New Week Opening Gap',
    taTitle: 'New Week Opening Gap (வாரத் தொடக்க விலை இடைவெளி - NWOG)',
    enExp:
      'The gap between Friday’s institutional futures/CME close and Sunday/Monday’s new week open acts as a magnetic balance zone (NWOG) throughout the week for support, resistance, or gap-fill reactions.',
    taExp:
      'வெள்ளி இரவு முடிவிற்கும் ஞாயிறு/திங்கள் வாரத் தொடக்கத்திற்கும் இடையே ஏற்படும் விலை இடைவெளி (NWOG) அந்த வாரம் முழுவதும் ஒரு காந்தம் போல் விலையை ஈர்த்து Support/Resistance-ஆகச் செயல்படும்.',
    enExample:
      'BTC closes CME Friday at $94,200 and opens Sunday night at $95,100 ($900 NWOG). Mid-week pullback into $94,200–$94,650 (50% gap) triggers an institutional bounce.',
    taExample:
      'வெள்ளி $94,200-இல் முடிந்து திங்கள் $95,100-இல் தொடங்கினால் ($900 NWOG), வார நடுவில் விலை $94,200–$94,650 இடைவெளியை நிரப்பிவிட்டு மேலே திரும்பும்.',
    enPaper:
      'Purely a reference zone for patience—never force trades blindly just because a gap exists.',
    taPaper:
      'Gap இடைவெளியை விலைக் குறிப்பாக மட்டுமே பயன்படுத்துங்கள்; உறுதிப்படுத்தல் இல்லாமல் நுழைய வேண்டாம்.',
    enCaption: 'Friday Close -> Sunday Open Gap (NWOG) Rebalance Zone',
    taCaption: 'வெள்ளி முடிவு -> வாரத் தொடக்க இடைவெளி (NWOG) சமநிலை மண்டலம்',
    formula: 'NWOG Zone = [Prior Week Close .. New Week Open] (50% Midpoint Key)',
    enTrap: 'Expecting every NWOG to fill immediately within the first hour.',
    taTrap: 'வாரத் தொடக்க இடைவெளி முதல் மணி நேரத்திலேயே நிரம்பும் என அவசரப்படுவது.',
  }),
  buildSkill({
    number: 18,
    slug: 'liquidity_as_a_zone',
    domain: 'LIQUIDITY_SKILLS',
    cat: '02',
    level: 'INTERMEDIATE',
    tf: '15m / 1H',
    diagram: 'LIQUIDITY_ZONE',
    enTitle: 'Liquidity as a Zone',
    taTitle: 'Liquidity as a Zone (ஒற்றை விலை அல்ல — மண்டலம்)',
    enExp:
      'Stop-losses do not sit on a razor-thin line; traders place them staggered across a 0.2%–0.6% band behind swing highs/lows. Treat liquidity as a zone to absorb rather than an exact single tick.',
    taExp:
      'Stop-Loss ஆர்டர்கள் ஒரே துல்லியமான புள்ளியில் இல்லாமல் ஒரு சிறிய விலை மண்டலத்தில் (0.2%–0.6%) பரவியிருக்கும். எனவே Liquidity-ஐ எப்போதும் ஒரு Zone-ஆகக் கருதுங்கள்.',
    enExample:
      'Instead of calling $94,000 exact liquidity, mark the $93,850–$94,050 zone (prior wick tip to candle body). Let price finish sweeping the zone before entering.',
    taExample:
      '$94,000 என்ற ஒற்றை எண் அல்லாமல் $93,850–$94,050 என்ற மண்டலத்தைக் குறித்து, அந்த முழு மண்டலமும் Sweep ஆன பிறகு Entry எடுங்கள்.',
    enPaper:
      'Helps avoid placing Spot/Futures Paper Stop-Losses inside the active sweep band.',
    taPaper:
      'Stop-Loss-ஐ Liquidity மண்டலத்திற்கு உள்ளே வைக்காமல் அதற்கு வெளியே பாதுகாப்பாக வைக்க உதவும்.',
    enCaption: 'Shaded Liquidity Band [Wick Tip .. Body] vs Fragile Thin Line',
    taCaption: 'நிழலிடப்பட்ட Liquidity மண்டலம் [Wick .. Body]',
    formula: 'Zone Width = [Swing Body Edge .. Extreme Wick Tip]',
    enTrap: 'Clicking buy the instant price touches the top edge of the zone before sweep completes.',
    taTrap: 'மண்டலத்தின் மேல் விளிம்பைத் தொட்ட உடனே Sweep முடிவதற்குள் நுழைந்து Stop-ஆவது.',
  }),
  buildSkill({
    number: 19,
    slug: 'liquidity_sweeps',
    domain: 'LIQUIDITY_SKILLS',
    cat: '02',
    level: 'INTERMEDIATE',
    tf: '5m / 15m / 1H',
    diagram: 'LIQUIDITY_SWEEP_RECLAIM',
    enTitle: 'Liquidity Sweeps',
    taTitle: 'Liquidity Sweeps (Stop-Hunt Sweep & Reclaim)',
    enExp:
      'A Liquidity Sweep occurs when price briefly pierces beyond a Swing/Session/Equal High or Low to trigger resting stops, then snaps back inside with a strong rejection close—signaling reversal fuel.',
    taExp:
      'விலை முக்கிய High/Low எல்லையைச் சற்றுத் தாண்டி Stop-Loss-களை அடித்துவிட்டு, உடனே வலுவான Candle-உடன் உள்ளே திரும்புவதே Liquidity Sweep ஆகும். இது சிறந்த திசை மாற்றச் சிக்னலாகும்.',
    enExample:
      'BTC spikes 0.3% below PDL ($92,400 -> $92,120), leaves a wick, and the 15m candle closes back at $92,520. That confirmed sweep + reclaim sets up a clean Long to $93,600.',
    taExample:
      'BTC PDL ($92,400)-க்கு கீழ் $92,120 வரை சென்றுவிட்டு 15m Candle $92,520-இல் மேலே முடிந்தால், Sweep & Reclaim உறுதியாகி $93,600 நோக்கிச் செல்லத் தயாராகிறது.',
    enPaper:
      'Wait for the reclaim candle close—never catch a falling knife mid-sweep.',
    taPaper:
      'Sweep நடக்கும்போதே விழும் விலையில் நுழையாமல் Reclaim Candle முடிந்த பின்பே செயல்படுங்கள்.',
    enCaption: 'Pierce Below Level -> Trigger Stops -> Snap Close Back Above',
    taCaption: 'எல்லைக்குக் கீழ் சென்று Stop அடிப்பு -> மீண்டும் மேலே முடிவு',
    formula: 'Valid Sweep = Wick Break + Reclaim Close Back Inside Range',
    enTrap: 'Confusing a real downward breakdown (strong body close outside) with a sweep.',
    taTrap: 'உண்மையான சரிவை (Body Close கீழே) Liquidity Sweep எனத் தவறாக எண்ணி Buy செய்வது.',
  }),
  buildSkill({
    number: 20,
    slug: 'liquidity_is_like_a_magnet',
    domain: 'LIQUIDITY_SKILLS',
    cat: '02',
    level: 'INTERMEDIATE',
    tf: '15m / 1H / 4H',
    diagram: 'LIQUIDITY_MAGNET',
    enTitle: 'Liquidity is Like a Magnet',
    taTitle: 'Liquidity is Like a Magnet (காந்தம் போல் ஈர்க்கும் Liquidity)',
    enExp:
      'Price travels from internal range imbalances to external liquidity pools (Equal Highs, PDH/PDL, Session extremes). Knowing which magnet pulls price next gives you high-probability TP targets.',
    taExp:
      'சந்தை எப்போதும் ஒரு காந்தம் போல் பெரிய Liquidity குவியல்களை (PDH, PDL, Equal Highs) நோக்கி நகரும். அடுத்து எந்தக் காந்தம் விலையை ஈர்க்கிறது எனத் தெரிந்தால் TP இலக்கு தெளிவாகும்.',
    enExample:
      'After sweeping PDL below ($92,100) and reclaiming bullish structure, the huge untouched Equal Highs at $94,900 act as the overhead magnet—making $94,850 your logical final TP.',
    taExample:
      'கீழே PDL ($92,100) Sweep முடிந்து திரும்பியவுடன், மேலே தொடப்படாமல் இருக்கும் $94,900 Equal Highs காந்தம் போல் விலையை இழுக்கும்—அதுவே உங்கள் TP இலக்கு.',
    enPaper:
      'Use the nearest opposing liquidity magnet to set realistic Spot and Futures Paper Take-Profits.',
    taPaper:
      'எதிர்திசையில் உள்ள பெரிய Liquidity புள்ளியை உங்கள் Take-Profit இலக்காகத் தேர்ந்தெடுங்கள்.',
    enCaption: 'Sell-Side Sweep Below -> Price Drawn Magnetically to Overhead BSL Pool',
    taCaption: 'கீழ் SSL Sweep முடிந்தவுடன் -> மேல் BSL காந்தம் நோக்கி ஈர்ப்பு',
    formula: 'After Sweeping One Pool => Price Targets Opposing Liquidity Pool',
    enTrap: 'Taking profit halfway in dead air or holding past the main liquidity magnet.',
    taTrap: 'முக்கிய Liquidity காந்தத்தை அடையும் முன் பயத்தில் மூடுவது அல்லது அதைத் தாண்டியும் பேராசையில் வைத்திருப்பது.',
  }),

  // =========================================================================
  // 03. MANAGING RISK (21–30)
  // =========================================================================
  buildSkill({
    number: 21,
    slug: 'thinking_in_lives',
    domain: 'MANAGING_RISK',
    cat: '03',
    level: 'FOUNDATION',
    tf: 'All TFs',
    diagram: 'THINKING_IN_LIVES',
    enTitle: 'Thinking in Lives',
    taTitle: 'Thinking in Lives (ஆயுள்/வாய்ப்புக் கணக்கில் சிந்தித்தல்)',
    enExp:
      'Think of your educational capital like video-game lives (bullets). If you risk 1% per trade, you have 100 lives; if you risk 20% per trade, just 5 bad trades wipe you out completely.',
    taExp:
      'உங்கள் மூலதனத்தை ஒரு விளையாட்டின் "Lives" போலப் பாருங்கள். ஒரு Trade-க்கு 1% ரிஸ்க் எடுத்தால் உங்களிடம் 100 உயிர்கள் உள்ளன; 20% ரிஸ்க் எடுத்தால் 5 தவறிலேயே ஆட்டம் முடிந்துவிடும்.',
    enExample:
      'With $1,000 paper balance: risking $10 (1%) gives 100 lives to survive a rare 7-loss streak (-7%) and bounce back calmly. Risking $200 (20%) dies in 5 mistakes.',
    taExample:
      '$1,000 கணக்கில் $10 (1%) ரிஸ்க் எடுத்தால் 100 வாய்ப்புகள் உள்ளன; தொடர்ந்து 7 நஷ்டம் வந்தாலும் 93% பணம் பாதுகாப்பாக இருக்கும்.',
    enPaper:
      'Keep separate "Lives" counters for Spot Paper and Futures Paper—never drain one to rescue the other.',
    taPaper:
      'Spot Paper மற்றும் Futures Paper ஆகிய இரண்டிற்கும் தனித்தனி ரிஸ்க் எல்லைகளைப் பேணுங்கள்.',
    enCaption: '1% Risk = 100 Lives (Survives Streaks) vs 20% Risk = 5 Lives (Fragile)',
    taCaption: '1% ரிஸ்க் = 100 வாய்ப்புகள் (பாதுகாப்பு) vs 20% ரிஸ்க் = 5 வாய்ப்புகள் (ஆபத்து)',
    formula: 'Total Lives = 100% / RiskPerTrade% (Keep >= 50–100 Lives)',
    enTrap: 'Increasing risk per trade because you feel "due for a win".',
    taTrap: '"இப்ப ஜெயிச்சிடும்" என்ற நம்பிக்கையில் ரிஸ்க் அளவை உயர்த்துவது.',
  }),
  buildSkill({
    number: 22,
    slug: 'max_drawdown',
    domain: 'MANAGING_RISK',
    cat: '03',
    level: 'FOUNDATION',
    tf: 'Account Level',
    diagram: 'MAX_DRAWDOWN_SHIELD',
    enTitle: 'Max Drawdown',
    taTitle: 'Max Drawdown (அதிகபட்ச இழப்பு வரம்பு)',
    enExp:
      'Drawdown math is asymmetric: a -10% loss needs +11.1% to recover, while a -50% loss requires a brutal +100% gain just to get back to breakeven. Capping Max Drawdown keeps recovery effortless.',
    taExp:
      'இழப்புக் கணக்கு சமமற்றது: 10% நஷ்டத்தை மீட்க 11.1% லாபம் போதும்; ஆனால் 50% இழந்தால் மீண்டும் சமநிலைக்கு வர +100% லாபம் தேவை! எனவே Max Drawdown-ஐக் கட்டுப்படுத்துவது மிக அவசியம்.',
    enExample:
      'Enforce a strict 6% weekly / 10% total max drawdown rule in paper study. If down -5%, cut risk per trade from 1% down to 0.5% until equity recovers.',
    taExample:
      'உங்கள் பயிற்சியில் மொத்த Max Drawdown-ஐ 10% என நிர்ணயித்து, -5% வந்தாலே ரிஸ்க்கை 1%-லிருந்து 0.5%-ஆகக் குறைத்துவிடுங்கள்.',
    enPaper:
      'Track Spot Paper peak-to-trough drawdown independently from Futures Paper drawdown.',
    taPaper:
      'Spot Paper மற்றும் Futures Paper Drawdown-ஐத் தனித்தனியாகக் கண்காணிக்கவும்.',
    enCaption: 'Asymmetric Recovery Curve: -10% Needs +11% | -50% Needs +100%',
    taCaption: 'மீட்பு வளைவு: -10% -> +11% போதும் | -50% -> +100% கடினம்',
    formula: 'Recovery% Needed = Drawdown% / (1 - Drawdown%)',
    enTrap: 'Refusing to shrink size during a losing week and digging a -30% hole.',
    taTrap: 'நஷ்ட வாரத்தில் அளவைக் குறைக்காமல் -30% பெரிய குழி தோண்டுவது.',
  }),
  buildSkill({
    number: 23,
    slug: 'risk_per_trade',
    domain: 'MANAGING_RISK',
    cat: '03',
    level: 'FOUNDATION',
    tf: 'All TFs',
    diagram: 'RISK_PER_TRADE',
    enTitle: 'Risk per Trade',
    taTitle: 'Risk per Trade (ஒரு வர்த்தகத்திற்கான நிலையான ரிஸ்க்)',
    enExp:
      'Define a fixed percentage (0.5% to 1.0%) you are completely comfortable losing on every single setup. Never vary risk randomly from one trade to the next.',
    taExp:
      'ஒவ்வொரு வர்த்தகத்திலும் கணக்கின் 0.5% முதல் 1.0% வரை மட்டுமே இழக்கத் தயார் என்ற நிலையான அளவை வைத்திருங்கள்; Trade-க்கு Trade உணர்ச்சிவசப்பட்டு மாற்றாதீர்கள்.',
    enExample:
      'On a $2,000 educational balance with 1% fixed risk, EVERY setup risks strictly $20—never $15 on one and $120 on another.',
    taExample:
      '$2,000 கணக்கில் 1% என்றால், ஒவ்வொரு Trade-இலும் $20 மட்டுமே ரிஸ்க் இருக்க வேண்டும்—ஒன்றில் $15, இன்னொன்றில் $120 என மாற்றக் கூடாது.',
    enPaper:
      'Fixed $ risk keeps your performance journal statistically valid across Spot Paper and Futures Paper.',
    taPaper:
      'நிலையான 1% ரிஸ்க் வைத்தாலே உங்கள் Journal R-மதிப்பு துல்லியமாக இருக்கும்.',
    enCaption: 'Uniform 1% Risk Blocks Across Every Trade (Zero Emotional Spikes)',
    taCaption: 'எல்லா Trade-களிலும் ஒரே சமமான 1% ரிஸ்க் தொகுதிகள்',
    formula: 'Fixed Risk $ = Account Balance * 0.01 (Constant Across Trades)',
    enTrap: 'Betting 3x bigger on "A+" setups, which then become your biggest losses.',
    taTrap: '"இது சூப்பர் வாய்ப்பு" என 3 மடங்கு ரிஸ்க் போட்டுப் பெரிய நஷ்டத்தைச் சந்திப்பது.',
  }),
  buildSkill({
    number: 24,
    slug: 'one_r_targets',
    domain: 'MANAGING_RISK',
    cat: '03',
    level: 'INTERMEDIATE',
    tf: 'All TFs',
    diagram: 'ONE_R_TARGETS',
    enTitle: '1R Targets',
    taTitle: '1R Targets (1R அடிப்படையில் லாப இலக்கு)',
    enExp:
      'Stop thinking in dollars ($15 or $40) and start thinking in R-multiples (1R = your stop-loss risk). Securing +1R first relieves psychological pressure and funds patience for +2R or +3R.',
    taExp:
      'பணத் தொகையாக ($15, $40) பார்க்காமல் "R" அலகில் பாருங்கள் (1R = உங்கள் Stop Loss ரிஸ்க்). முதலில் +1R-ஐ எட்டுவது மன அழுத்தத்தை நீக்கி +2R/+3R வரை பொறுமை காக்க உதவும்.',
    enExample:
      'If Risk (1R) = $20: hitting +$20 is +1R, +$40 is +2R. Taking 50% off at +1R covers half your risk and frees you to hold the rest to +2.5R.',
    taExample:
      'உங்கள் 1R = $20 எனில், +$20 வந்தால் அது +1R, +$40 வந்தால் +2R. +1R-இல் பாதி லாபம் எடுத்தால் மன அமைதியுடன் +2.5R வரை காத்திருக்கலாம்.',
    enPaper:
      'Spot Paper: Verify +1R still comfortably exceeds ~0.2% round-trip Spot fee.',
    taPaper:
      'Spot Paper: உங்கள் +1R இலக்கு ~0.2% கட்டணத்தை விடப் பெரியதாக உள்ளதா எனச் சரிபார்க்கவும்.',
    enCaption: 'Risk (-1R) -> Breakeven (0R) -> +1R Partial -> +2R/+3R Runner',
    taCaption: 'ரிஸ்க் (-1R) -> சமநிலை (0R) -> +1R பதிவு -> +2R/+3R தொடர்ச்சி',
    formula: 'Net PnL in R = Realized Profit $ / Initial 1R Risk $',
    enTrap: 'Closing winners at +0.3R out of fear while letting losers hit full -1.0R.',
    taTrap: 'பயத்தில் +0.3R-லேயே லாபத்தை மூடிவிட்டு, நஷ்டத்தில் -1.0R முழுவதையும் இழப்பது.',
  }),
  buildSkill({
    number: 25,
    slug: 'stop_set_before_you_click',
    domain: 'MANAGING_RISK',
    cat: '03',
    level: 'FOUNDATION',
    tf: 'All TFs',
    diagram: 'STOP_BEFORE_CLICK',
    enTitle: 'Stop Set Before You Click',
    taTitle: 'Stop Set Before You Click (நுழைவுக்கு முன் SL உறுதி)',
    enExp:
      'Calculate and attach your Stop-Loss price BEFORE clicking buy or sell. Entering a trade first and "figuring out the stop later" guarantees emotional hesitation when price moves against you.',
    taExp:
      'Buy அல்லது Sell அழுத்துவதற்கு முன்பே Stop-Loss விலையைத் துல்லியமாகக் கணக்கிட்டு அமைக்க வேண்டும். நுழைந்த பிறகு SL யோசிப்பது நஷ்டத்தைத் தாமதப்படுத்தும்.',
    enExample:
      'Before entering ETH at $3,220, you write: Entry $3,220, SL $3,188 (-1%), TP $3,284 (+2%). Now there is zero panic if ETH dips.',
    taExample:
      'ETH $3,220-இல் நுழையும் முன்பே SL $3,188 (-1%) மற்றும் TP $3,284 (+2%) எனக் குறித்துவிட்டால், விலை நகரும்போது பதற்றம் இருக்காது.',
    enPaper:
      'In our Educational Readiness Lab, missing a pre-defined Stop-Loss immediately triggers a HARD BLOCK.',
    taPaper:
      'Smart Intelligence சோதனையில் Stop-Loss இல்லாமல் எந்தத் திட்டமும் அனுமதிக்கப்படாது.',
    enCaption: 'Order Sequence: 1. Define SL -> 2. Calculate Size -> 3. Click Enter',
    taCaption: 'வரிசை: 1. SL நிர்ணயம் -> 2. அளவு கணிப்பு -> 3. நுழைவு',
    formula: 'No Stop-Loss Defined === Automatic No-Trade Block',
    enTrap: 'Thinking "I will just watch the screen and manually close if it drops"—and freezing during a sharp red candle.',
    taTrap: '"நான் திரையைப் பார்த்துக்கொண்டே கையால் மூடுவேன்" என நினைத்து, வேகமான சரிவில் உறைந்து போவது.',
  }),
  buildSkill({
    number: 26,
    slug: 'position_sizing',
    domain: 'MANAGING_RISK',
    cat: '03',
    level: 'FOUNDATION',
    tf: 'All TFs',
    diagram: 'POSITION_SIZING',
    enTitle: 'Position Sizing',
    taTitle: 'Position Sizing (முதலீட்டு அளவு கணிப்பு)',
    enExp:
      'Position size is NOT fixed—it adjusts dynamically to your Stop-Loss distance so dollar risk stays constant. Tighter valid stops allow larger notional; wider stops require smaller notional.',
    taExp:
      'எல்லா Trade-க்கும் ஒரே தொகை போடக் கூடாது. Stop-Loss தூரம் அதிகமானால் முதலீட்டு அளவைக் குறைத்தும், SL தூரம் குறைந்தால் அளவைச் சரியாகவும் கணித்தால் மட்டுமே 1% ரிஸ்க் மாறாது.',
    enExample:
      'Account = $2,000, Max Risk (1%) = $20. If SL distance is 2%, Position Size = $20 / 0.02 = $1,000. If SL distance is 4%, Position Size = $20 / 0.04 = $500.',
    taExample:
      '$2,000 கணக்கில் 1% ரிஸ்க் ($20) எனில்: 2% SL-க்கு Position = $1,000; 4% SL-க்கு Position = $500. இரண்டிலும் நஷ்டம் சரியாக $20 மட்டுமே.',
    enPaper:
      'Spot Paper: Capped strictly at <=100% of available Spot cash (1x). Futures Paper: Sized by stop distance, never by arbitrary leverage.',
    taPaper:
      'Spot Paper: கையிருப்பு USDT-க்குள் (1x) மட்டுமே. Futures Paper: SL தூரம் வைத்தே அளவைக் கணிக்கவும்.',
    enCaption: 'Same $20 Risk: 2% Stop = $1,000 Size | 4% Stop = $500 Size',
    taCaption: 'ஒரே $20 ரிஸ்க்: 2% SL = $1,000 அளவு | 4% SL = $500 அளவு',
    formula: 'Position Size = (Account * Risk%) / StopLoss%',
    enTrap: 'Using $1,000 size on a 6% wide stop and suddenly losing 3x your allowed 1% risk.',
    taTrap: '6% பெரிய SL-க்கும் அதே $1,000 அளவு போட்டு 3 மடங்கு அதிக நஷ்டமடைவது.',
  }),
  buildSkill({
    number: 27,
    slug: 'one_trade_a_day',
    domain: 'MANAGING_RISK',
    cat: '03',
    level: 'INTERMEDIATE',
    tf: 'Daily',
    diagram: 'ONE_TRADE_DAY',
    enTitle: 'One Trade a Day',
    taTitle: 'One Trade a Day (நாளுக்கு ஒரு சிறந்த வர்த்தகம்)',
    enExp:
      'Limiting yourself to ONE high-conviction trade per day forces extreme selectivity. When you only have one bullet, you stop wasting energy on B- and C-grade noise setups.',
    taExp:
      'ஒரு நாளைக்கு ஒரே ஒரு சிறந்த Trade மட்டும் என்ற விதி இருந்தால், தரம் குறைந்த B/C-வகை Setup-களில் நுழையாமல் மிகச் சிறந்த A+ வாய்ப்புக்காக மட்டுமே காத்திருப்பீர்கள்.',
    enExample:
      'You take 1 clean London setup at +2R and shut down charts for the day—instead of over-trading 6 messy setups and giving all profits back by evening.',
    taExample:
      'காலையில் ஒரே ஒரு +2R Setup எடுத்துவிட்டு அன்றைய பயிற்சியை முடித்தால், மாலையில் 6 அவசர Trade போட்டு லாபத்தை இழப்பது நிற்கும்.',
    enPaper:
      'Prevents fee churn in Spot Paper and emotional revenge cycles in Futures Paper.',
    taPaper:
      'Spot Paper-இல் கட்டண இழப்பையும் Futures Paper-இல் பழிவாங்கும் வர்த்தகத்தையும் தடுக்கும்.',
    enCaption: '1 High-Quality Bullet/Day -> Higher Focus, Lower Fee Churn',
    taCaption: 'நாளுக்கு 1 சிறந்த வாய்ப்பு -> உயர்ந்த கவனம், குறைந்த கட்டணம்',
    formula: 'Daily Execution Cap = 1 Planned High-Conviction Setup',
    enTrap: 'Trading 10 times a day thinking more activity equals more profit.',
    taTrap: 'நிறைய Trade செய்தால் நிறைய லாபம் வரும் எனத் தினமும் 10 முறை நுழைவது.',
  }),
  buildSkill({
    number: 28,
    slug: 'partials_and_break_even',
    domain: 'MANAGING_RISK',
    cat: '03',
    level: 'INTERMEDIATE',
    tf: 'All TFs',
    diagram: 'PARTIALS_BREAKEVEN',
    enTitle: 'Partials and Break Even',
    taTitle: 'Partials and Break Even (பகுதி லாபம் & சமநிலை SL)',
    enExp:
      'Once price reaches +1R or TP1, booking 40%–50% partial profit and moving Stop-Loss to Entry (Break Even) eliminates downside risk—stopping "Start Profit -> End Loss" heartbreak permanently.',
    taExp:
      'விலை +1R அல்லது TP1 எட்டியவுடன் 40%–50% லாபத்தைப் பதிவு செய்து, Stop-Loss-ஐ Entry விலைக்கு (Break Even) நகர்த்தினால், லாபத்தில் தொடங்கிய Trade ஒருபோதும் நஷ்டத்தில் முடியாது.',
    enExample:
      'Entry $94,000, SL $93,500. At $94,500 (+1R), close 40% (+$8 banked) and shift SL from $93,500 to $94,050 (covers fees). Remaining 60% rides risk-free to $95,000.',
    taExample:
      'Entry $94,000, SL $93,500. விலை $94,500 (+1R) சென்றதும் 40% மூடிவிட்டு SL-ஐ $94,050 (Entry+Fee)-க்கு நகர்த்தினால் மீதி 60% ரிஸ்க் இல்லாமல் பயணிக்கலாம்.',
    enPaper:
      'Note: Shift Break Even slightly past Entry (+0.15%) in Spot Paper to cover round-trip fees.',
    taPaper:
      'Spot Paper-இல் கட்டணம் போக Entry-க்கு சற்று மேலே (+0.15%) Break Even SL வைக்கவும்.',
    enCaption: 'Hit +1R -> Book 40% Profit + Slide SL to Entry -> Risk-Free Runner',
    taCaption: '+1R எட்டியதும் -> 40% லாபம் பதிவு + SL Entry-க்கு நகர்வு -> ரிஸ்க்-இல்லா தொடர்ச்சி',
    formula: 'At TP1 (+1R): Realize 40% + SL = Entry (+Fee Buffer)',
    enTrap: 'Moving SL to Break Even way too early (+0.2R) before price clears normal pullback noise.',
    taTrap: 'மிகச் சீக்கிரமே (+0.2R-லேயே) SL-ஐ Entry-க்கு நகர்த்தி சின்ன அசைவில் வெளியேறுவது.',
  }),
  buildSkill({
    number: 29,
    slug: 'never_moving_your_stop',
    domain: 'MANAGING_RISK',
    cat: '03',
    level: 'FOUNDATION',
    tf: 'All TFs',
    diagram: 'NEVER_MOVE_STOP',
    enTitle: 'Never Moving Your Stop',
    taTitle: 'Never Moving Your Stop (நஷ்டத் திசையில் SL நகர்த்தாமை)',
    enExp:
      'A Stop-Loss may ONLY move forward to lock Break Even or trailing profit—NEVER drag it further away to "give the trade breathing room". One widened stop breaks every risk statistic.',
    taExp:
      'Stop-Loss-ஐ லாபப் பாதுகாப்புக்காக முன்னோக்கி மட்டுமே நகர்த்தலாம்; நஷ்டம் அதிகரிக்கும் திசையில் ஒருபோதும் பின்னோக்கித் தள்ளி வைக்கக் கூடாது.',
    enExample:
      'Your ETH Long SL sits at $3,180 (-1R). Price drops toward $3,185. Accepting -$20 cleanly protects your discipline; dragging SL down to $3,100 turns -1R into -3.5R.',
    taExample:
      'ETH SL $3,180-இல் இருக்கும்போது விலை அருகில் வந்தால் -$20-ஐ அமைதியாக ஏற்றுக்கொள்ளுங்கள்; $3,100-க்கு SL தள்ளினால் -1R என்பது -3.5R ஆக மாறிவிடும்.',
    enPaper:
      'Every widened stop violates both Spot Paper defensive discipline and Futures Paper survival.',
    taPaper:
      'SL-ஐப் பின்னோக்கி நகர்த்துவது Spot மற்றும் Futures இரண்டு பயிற்சி விதிகளுக்கும் எதிரானது.',
    enCaption: 'Allowed: Move SL Toward Profit | Forbidden: Drag SL Deeper Into Loss',
    taCaption: 'அனுமதி: லாபத் திசையில் நகர்வு | தடை: நஷ்டத் திசையில் SL தள்ளுதல்',
    formula: 'NewSL >= OriginalSL (Long) | NewSL <= OriginalSL (Short)',
    enTrap: 'Convincing yourself "it is just a temporary wick" and removing the stop right before a -8% flush.',
    taTrap: '"இது சின்ன Wick தான், திரும்பிடும்" என SL-ஐ நீக்கிப் பெரிய சரிவில் சிக்குவது.',
  }),
  buildSkill({
    number: 30,
    slug: 'knowing_when_to_stop_for_the_day',
    domain: 'MANAGING_RISK',
    cat: '03',
    level: 'FOUNDATION',
    tf: 'Daily',
    diagram: 'STOP_FOR_DAY',
    enTitle: 'Knowing When to Stop for the Day',
    taTitle: 'Knowing When to Stop for the Day (அன்றைய வர்த்தகத்தை நிறுத்தும் திறன்)',
    enExp:
      'Define a hard daily stop rule (e.g., max 2 losses OR +1 clean win) and close your chart platform the moment you hit it. Protect your best days from greed and your worst days from tilt.',
    taExp:
      'ஒரு நாளில் அதிகபட்சம் 2 நஷ்டம் அல்லது +1 நல்ல வெற்றி வந்தவுடன் அன்றைய Chart-ஐ மூடும் விதியை வையுங்கள். நல்ல நாளில் பேராசையையும் கெட்ட நாளில் கோபத்தையும் இது தடுக்கும்.',
    enExample:
      'Tuesday hits two quick -1R stops (-2R daily cap). Instead of forcing trade #3 on tilt, you shut the laptop—returning calm on Wednesday to catch a +3R winner.',
    taExample:
      'செவ்வாய்கிழமை 2 தொடர்ந்து -1R வந்தவுடன் laptop-ஐ மூடினால், புதன்கிழமை அமைதியான மனநிலையுடன் +3R வெற்றியைப் பிடிக்க முடியும்.',
    enPaper:
      'Enforces the exact Daily Loss Circuit Breaker discipline highlighted in AUVYQ Risk Rules.',
    taPaper:
      'AUVYQ-இன் Daily Loss Circuit Breaker கொள்கையைத் துல்லியமாகப் பின்பற்ற இது உதவுகிறது.',
    enCaption: 'Daily Guardrail: Hit -2R Loss Cap OR +1 Target Win -> Session Closed',
    taCaption: 'தினசரி எல்லை: -2R நஷ்ட வரம்பு அல்லது +1 இலக்கு வெற்றி -> இன்றைய ஓய்வு',
    formula: 'DailyLosses >= 2 OR DailyTargetHit === Close Platform',
    enTrap: 'Trying to win back today’s loss before midnight and tripling the damage.',
    taTrap: 'இன்றைய நஷ்டத்தை இன்றே மீட்க வேண்டும் எனத் தொடர்ந்து தவறு செய்வது.',
  }),

  // =========================================================================
  // 04. BACKTESTING (31–40)
  // =========================================================================
  buildSkill({
    number: 31,
    slug: 'bar_replay',
    domain: 'BACKTESTING',
    cat: '04',
    level: 'FOUNDATION',
    tf: 'Historical',
    diagram: 'BAR_REPLAY',
    enTitle: 'Bar Replay',
    taTitle: 'Bar Replay (கடந்தகால மெழுகுவர்த்திப் பயிற்சி)',
    enExp:
      'Use candle-by-candle Bar Replay to hide future bars and train your eyes to make decisions in real-time uncertainty—compressing 6 months of chart experience into 2 hours.',
    taExp:
      'எதிர்கால Candle-களை மறைத்து ஒன்றன்பின் ஒன்றாக Bar Replay செய்து பயிற்சி செய்தால், 6 மாத நேரடி சந்தை அனுபவத்தை 2 மணி நேரத்திலேயே பெற முடியும்.',
    enExample:
      'Load BTC/USDT 15m from 3 months ago, advance 1 candle at a time without peeking right, mark entry/SL/TP, then step forward to verify the true outcome.',
    taExample:
      '3 மாதத்திற்கு முந்தைய BTC 15m Chart-ஐ Bar Replay-இல் எடுத்து, வலதுபுறம் பார்க்காமல் ஒவ்வொரு Candle-ஆக நகர்த்தி Entry/SL/TP சோதித்துப் பாருங்கள்.',
    enPaper:
      'Purely historical study—never alters live balances, orders, or execution logic.',
    taPaper:
      'இது 100% வரலாற்றுப் பயிற்சி மட்டுமே—தற்போதைய Wallet அல்லது Bot-ஐ இது தொடாது.',
    enCaption: 'Masked Future Candles -> Step 1 Bar at a Time -> Unbiased Decision',
    taCaption: 'மறைக்கப்பட்ட எதிர்காலம் -> ஒரு Candle-ஆக நகர்வு -> உண்மையான பயிற்சி',
    formula: 'Never Peek Right -> Advance 1 Candle -> Record Outcome',
    enTrap: 'Looking at a finished hindsight chart and saying "obviously I would have bought there".',
    taTrap: 'முடிந்த பழைய Chart-ஐப் பார்த்து "நான் இங்கேயே வாங்கியிருப்பேன்" என நம்மை நாமே ஏமாற்றிக்கொள்வது.',
  }),
  buildSkill({
    number: 32,
    slug: 'one_setup_only',
    domain: 'BACKTESTING',
    cat: '04',
    level: 'FOUNDATION',
    tf: 'Backtest Lab',
    diagram: 'ONE_SETUP_FILTER',
    enTitle: 'One Setup Only',
    taTitle: 'One Setup Only (ஒரே ஒரு Setup மட்டும் சோதனை)',
    enExp:
      'Testing five different patterns in the same backtest ruins your data. Isolate ONE exact setup (e.g., Session Sweep + BOS) until you know its exact win rate and average R.',
    taExp:
      'ஒரே நேரத்தில் 5 விதமான Pattern-களைச் சோதித்தால் எது வேலை செய்கிறது எனத் தெரியாது. ஒரே ஒரு Setup-ஐ (உதாரணம்: Sweep + Reclaim) மட்டும் தனியாகச் சோதியுங்கள்.',
    enExample:
      'Backtest strictly "PDL Sweep + 5m Engulfing Reclaim" for 50 samples—ignore trendlines, breakouts, and indicators until those 50 samples finish.',
    taExample:
      '"PDL Sweep + 5m Reclaim" என்ற ஒரே Setup-ஐ மட்டும் 50 முறை சோதித்து அதன் Win Rate மற்றும் R-மதிப்பைக் கணக்கிடுங்கள்.',
    enPaper:
      'Test Spot Paper setups separately from Futures Paper short setups.',
    taPaper:
      'Spot Paper மற்றும் Futures Paper Setup-களைத் தனித்தனியாக Backtest செய்யுங்கள்.',
    enCaption: 'Isolate Setup A Only -> Ignore B & C -> Clean Statistical Edge',
    taCaption: 'Setup A மட்டும் தனிமைப்படுத்து -> B & C தவிர் -> தெளிவான தரவு',
    formula: '1 Setup Specification * 50 Clean Samples = Verified Edge',
    enTrap: 'Switching setups after 4 backtest losses before giving the rule real sample data.',
    taTrap: 'Backtest-இல் 4 நஷ்டம் வந்தவுடனே அடுத்த Pattern-க்குத் தாவுவது.',
  }),
  buildSkill({
    number: 33,
    slug: 'one_session_only',
    domain: 'BACKTESTING',
    cat: '04',
    level: 'INTERMEDIATE',
    tf: 'Session Focused',
    diagram: 'ONE_SESSION_WINDOW',
    enTitle: 'One Session Only',
    taTitle: 'One Session Only (ஒரே Session நேரத்தில் ஆய்வு)',
    enExp:
      'Liquidity and volatility behave differently in Asia vs. London vs. New York. Backtest strictly inside the exact 2-hour window you actually plan to trade in real life.',
    taExp:
      'ஆசிய, லண்டன், நியூயார்க் நேரங்களில் சந்தை வேகம் மாறும். நீங்கள் உண்மையில் எந்த 2 மணி நேரத்தில் வர்த்தகம் செய்யப் போகிறீர்களோ அந்த Session-ஐ மட்டும் Backtest செய்யுங்கள்.',
    enExample:
      'If your schedule fits 13:30–15:30 UTC (NY Open), test ONLY bars inside that 2-hour window across 60 days instead of random midnight bars.',
    taExample:
      'உங்கள் நேரம் மாலை/இரவு Session என்றால், அந்த 2 மணி நேர Candle-களை மட்டும் 60 நாட்களுக்குச் சோதித்துப் பாருங்கள்.',
    enPaper:
      'Matches real human availability and eliminates unrealistic overnight data bias.',
    taPaper:
      'உங்கள் தினசரி நேரத்திற்குப் பொருந்தும் உண்மையான முடிவுகளை இது தரும்.',
    enCaption: 'Isolate Your Exact 2-Hour Live Window Across 60 Historical Days',
    taCaption: 'உங்கள் குறிப்பிட்ட 2-மணி நேர Session-ஐ மட்டும் 60 நாட்களுக்கு ஆய்வு',
    formula: 'Backtest Clock Window === Your Live Study Window',
    enTrap: 'Testing 24/7 setups you would be asleep for in real life.',
    taTrap: 'நீங்கள் தூங்கும் நேரத்து சிக்னல்களைச் சோதித்து நம்பி ஏமாறுவது.',
  }),
  buildSkill({
    number: 34,
    slug: 'thirty_minute_warmup',
    domain: 'BACKTESTING',
    cat: '04',
    level: 'INTERMEDIATE',
    tf: 'Pre-Session',
    diagram: 'WARMUP_ROUTINE',
    enTitle: 'A 30-minute Warm-up',
    taTitle: 'A 30-minute Warm-up (பயிற்சிக்கு முன் 30 நிமிட Warm-up)',
    enExp:
      'Just like an athlete stretching before a match, replay 2–3 recent trading days for 30 minutes before studying live markets so your eyes recognize clean structure without hesitation.',
    taExp:
      'விளையாட்டு வீரர் பயிற்சிக்கு முன் Warm-up செய்வது போல், நேரடி Chart பார்ப்பதற்கு முன் 30 நிமிடம் 2–3 பழைய நாட்களை Replay செய்து கண்களைப் பழக்கப்படுத்துங்கள்.',
    enExample:
      'Before NY open, replay yesterday’s NY session on 5m for 15–30 minutes, marking where liquidity swept and how structure shifted.',
    taExample:
      'இன்றைய Session தொடங்கும் முன் நேற்றைய 5m நகர்வை 20–30 நிமிடம் Replay செய்தால் இன்றைய வேகம் உடனே புரியும்.',
    enPaper:
      'Sharpens pattern recognition with zero financial or account risk.',
    taPaper:
      'பண ரிஸ்க் எதுவும் இன்றி உங்கள் கணிப்புத் திறனை இது கூர்மைப்படுத்தும்.',
    enCaption: 'Pre-Open Warm-Up: Replay Prior 2 Days -> Mark Levels -> Enter Calm',
    taCaption: 'தொடக்க Warm-Up: முந்தைய 2 நாள் Replay -> Level குறிப்பு -> அமைதி',
    formula: '30m Replay Warmup => Zero Cold-Start Impulse Errors',
    enTrap: 'Opening charts 2 minutes before session open and firing an impulsive trade cold.',
    taTrap: 'Session தொடங்க 2 நிமிடம் முன் Chart திறந்து அவசரமாக நுழைவது.',
  }),
  buildSkill({
    number: 35,
    slug: 'screenshotting_every_trade',
    domain: 'BACKTESTING',
    cat: '04',
    level: 'FOUNDATION',
    tf: 'Backtest & Live',
    diagram: 'SCREENSHOT_AUDIT',
    enTitle: 'Screenshotting Every Trade',
    taTitle: 'Screenshotting Every Trade (ஒவ்வொரு Trade-ஐயும் Screenshot எடுத்தல்)',
    enExp:
      'Take a Before-Entry and After-Exit chart screenshot of every backtest and paper trade. Visual memory builds 10x faster when you review marked pictures instead of plain spreadsheets.',
    taExp:
      'ஒவ்வொரு Trade எடுப்பதற்கு முன்பும் முடிந்த பிறகும் Chart-ஐ Screenshot எடுத்து சேமியுங்கள். எண்களை விடப் படங்களைப் பார்க்கும்போது மூளை 10 மடங்கு வேகமாகக் கற்றுக்கொள்ளும்.',
    enExample:
      'Save Chart Images inside your Learning -> Uploads & Notes vault labeled "WIN +2R Sweep" or "LOSS -1R Against HTF".',
    taExample:
      'Learning -> Uploads & Notes பகுதியில் உங்கள் Screenshot-களை "WIN +2R Sweep" அல்லது "LOSS -1R" எனப் பெயரிட்டுச் சேமிக்கலாம்.',
    enPaper:
      'Works directly alongside AUVYQ Academy’s Uploads & Notes Study Vault.',
    taPaper:
      'AUVYQ Learning-இல் உள்ள Uploads & Notes பகுதியில் இவற்றை எளிதாகப் பாதுகாக்கலாம்.',
    enCaption: 'Before Snapshot (Thesis + SL/TP) + After Snapshot (True Outcome)',
    taCaption: 'முன் Screenshot (திட்டம்) + பின் Screenshot (முடிவு)',
    formula: '2 Snapshots Per Trade: Entry Thesis + Final Resolution',
    enTrap: 'Forgetting what the chart looked like 3 days later and repeating the exact same mistake.',
    taTrap: '3 நாள் கழித்து அந்த Chart எப்படி இருந்தது என மறந்து அதே தவறை மீண்டும் செய்வது.',
  }),
  buildSkill({
    number: 36,
    slug: 'tracking_your_r',
    domain: 'BACKTESTING',
    cat: '04',
    level: 'INTERMEDIATE',
    tf: 'Backtest Log',
    diagram: 'TRACKING_R_EQUITY',
    enTitle: 'Tracking Your R',
    taTitle: 'Tracking Your R (R-மதிப்புத் தொடர் கணக்கு)',
    enExp:
      'Log every simulated backtest trade strictly in R-multiples (-1R, +1R, +2R, +3R) and compute cumulative expectancy. Positive R expectancy proves your edge survives drawdowns.',
    taExp:
      'ஒவ்வொரு Backtest முடிவையும் -1R, +1R, +2R என R அலகுகளில் கூட்டி Expectancy கணக்கிடுங்கள். சராசரி Expectancy > +0.3R இருந்தால் உங்கள் உத்தி வலுவானது.',
    enExample:
      'Over 40 tests: 18 wins at +2.0R (+36R) and 22 losses at -1.0R (-22R) = +14R total (+0.35R average per trade). Even at 45% win rate, the system wins reliably.',
    taExample:
      '40 சோதனையில்: 18 Win (+36R) மற்றும் 22 Loss (-22R) = மொத்தம் +14R (+0.35R/trade). 45% Win Rate-லேயே உத்தி லாபம் தருகிறது.',
    enPaper:
      'Track Spot Paper R-expectancy separately from Futures Paper R-expectancy.',
    taPaper:
      'Spot Paper மற்றும் Futures Paper R-மதிப்புகளைத் தனித்தனியே கணக்கிடுங்கள்.',
    enCaption: 'Cumulative R Curve Over 40 Samples (+0.35R Expectancy)',
    taCaption: '40 சோதனைகளில் மொத்த R வளர்ச்சி வரைபடம் (+0.35R)',
    formula: 'Expectancy (R) = (Win% * AvgWinR) - (Loss% * 1R)',
    enTrap: 'Tracking win rate % alone without noticing wins are +0.5R and losses are -2R.',
    taTrap: 'Win Rate மட்டும் அதிகமாக இருக்கிறதா எனப் பார்த்து +0.5R vs -2R ஆபத்தைக் கவனிக்காமல் விடுவது.',
  }),
  buildSkill({
    number: 37,
    slug: 'replaying_real_trading_days',
    domain: 'BACKTESTING',
    cat: '04',
    level: 'INTERMEDIATE',
    tf: 'Historical',
    diagram: 'REPLAY_REAL_DAYS',
    enTitle: 'Replaying Real Trading Days',
    taTitle: 'Replaying Real Trading Days (உண்மையான சந்தை நாட்களை Replay செய்தல்)',
    enExp:
      'Do not cherry-pick only crisp trending days. Replay boring sideways days, news-spike days, and choppy weeks in sequence so you learn how your setup behaves during ugly conditions.',
    taExp:
      'அழகாக நகர்ந்த நாட்களை மட்டும் தேர்ந்தெடுக்காமல், சலிப்பான Sideways நாட்கள், News நாட்கள் அனைத்தையும் வரிசையாக Replay செய்தால்தான் மோசமான சந்தையிலும் தப்பிக்க முடியும்.',
    enExample:
      'Replay 30 consecutive calendar days without skipping chopped Tuesdays—record how your No-Trade filter saves -6R during sideways weeks.',
    taExample:
      'தொடர்ச்சியான 30 நாட்களை எந்த நாளையும் விடாமல் Replay செய்து, Sideways நாட்களில் Trade தவிர்ப்பதால் எவ்வளவு R மிச்சமாகிறது எனப் பாருங்கள்.',
    enPaper:
      'Realistic backtesting builds realistic expectations for Spot and Futures Paper.',
    taPaper:
      'தொடர்ச்சியான நாட்கள் பயிற்சியே நிஜச் சந்தைக்கு உங்களைத் தயாராக்கும்.',
    enCaption: 'Include Trend Days, Chop Days & News Days Sequentially (Zero Cherry-Picking)',
    taCaption: 'Trend நாட்கள் + Chop நாட்கள் + News நாட்கள் அனைத்தும் வரிசையாக',
    formula: 'Consecutive Calendar Days Only (Never Skip Ugly Days)',
    enTrap: 'Testing only ideal textbook days and being shocked when chop hits live.',
    taTrap: 'எளிதான நாட்களை மட்டும் Backtest செய்துவிட்டு, கடின நாளில் திகைப்பது.',
  }),
  buildSkill({
    number: 38,
    slug: 'journaling_your_lessons',
    domain: 'BACKTESTING',
    cat: '04',
    level: 'FOUNDATION',
    tf: 'Post-Session',
    diagram: 'JOURNAL_LESSONS',
    enTitle: 'Journaling Your Lessons',
    taTitle: 'Journaling Your Lessons (பாடங்களைச் சுருக்கமாக எழுதுதல்)',
    enExp:
      'After every backtest block of 10 trades, write 3 concrete lessons: what invalidation kept losses small, what filter avoided traps, and one mistake never to repeat.',
    taExp:
      'ஒவ்வொரு 10 Backtest Trade முடிந்தவுடனும் 3 முக்கிய பாடங்களை எழுதுங்கள்: எது நஷ்டத்தைக் குறைத்தது, எது பொறியிலிருந்து காத்தது, எதை மீண்டும் செய்யக் கூடாது.',
    enExample:
      'Lesson Note #4: "Every time 15m candle stayed weak below PDH without body break, Long entries failed. Rule added: Wait for full 15m reclaim close."',
    taExample:
      'பாடக் குறிப்பு: "15m Candle body PDH-க்கு மேல் முடியாமல் எடுத்த Long தோல்வியடைந்தது. இனி Candle close உறுதி செய்த பின்பே Entry."',
    enPaper:
      'Store weekly rule refinements cleanly in Academy Notes without touching bot execution code.',
    taPaper:
      'இந்தப் பாடங்களை Learning Notes-இல் சேமியுங்கள்—Bot code மாற்றத் தேவையில்லை.',
    enCaption: '10 Trades -> Distill Top 3 Rules -> Refine Next Block',
    taCaption: '10 சோதனை -> 3 முக்கிய விதிகள் -> அடுத்த கட்ட மேம்பாடு',
    formula: 'Every 10 Samples => Write 3 Actionable Rule Refinements',
    enTrap: 'Clicking through 100 replay bars mechanically without extracting any written lesson.',
    taTrap: 'எந்தக் குறிப்பும் எழுதாமல் இயந்திரத்தனமாக 100 Candle நகர்த்தி நேரத்தை வீணடிப்பது.',
  }),
  buildSkill({
    number: 39,
    slug: 'big_enough_sample_size',
    domain: 'BACKTESTING',
    cat: '04',
    level: 'PRO',
    tf: '50–100 Trades',
    diagram: 'SAMPLE_SIZE_CURVE',
    enTitle: 'A Big Enough Sample Size',
    taTitle: 'A Big Enough Sample Size (போதுமான 50–100 சோதனை அளவு)',
    enExp:
      '5 or 10 trades prove nothing statistically—random variance can produce 6 wins or 6 losses in a row. Collect at least 50–100 consistent samples before judging any strategy.',
    taExp:
      '5 அல்லது 10 Trade-களை வைத்து ஒரு உத்தி நல்லதா கெட்டதா என முடிவு செய்ய முடியாது; குறைந்தது 50 முதல் 100 Trade-கள் வரை தரவு சேகரித்த பிறகே உண்மையான தரம் தெரியும்.',
    enExample:
      'Trades 1–8 start -3R (bad streak), yet by Trade 60 the same setup finishes +22R. Stopping at Trade 8 would have discarded a profitable edge.',
    taExample:
      'முதல் 8 Trade-களில் -3R வந்தாலும், அதே விதியில் 60-வது Trade-இல் +22R வரலாம்; 8-லேயே நிறுத்தியிருந்தால் நல்ல உத்தியை இழந்திருப்பீர்கள்.',
    enPaper:
      'Require 50+ Spot Paper or 50+ Futures Paper samples independently before finalizing personal rules.',
    taPaper:
      'Spot மற்றும் Futures தனித்தனியாக 50+ மாதிரி சோதனைக்குப் பிறகே முடிவு செய்யுங்கள்.',
    enCaption: 'Sample 1–10 (High Noise) vs Sample 50–100 (True Statistical Edge)',
    taCaption: '1–10 மாதிரி (குழப்பம்) vs 50–100 மாதிரி (உண்மையான சராசரி பலம்)',
    formula: 'Minimum Statistical Confidence >= 50–100 Logged Setups',
    enTrap: 'Abandoning a sound setup after 4 simulated losses in a row.',
    taTrap: 'தொடர்ந்து 4 Loss வந்தவுடனே முழு உத்தியையும் தவறெனத் தூக்கி எறிவது.',
  }),
  buildSkill({
    number: 40,
    slug: 'knowing_when_to_stop_backtesting',
    domain: 'BACKTESTING',
    cat: '04',
    level: 'INTERMEDIATE',
    tf: 'Transition',
    diagram: 'STOP_BACKTESTING',
    enTitle: 'Knowing When to Stop Backtesting',
    taTitle: 'Knowing When to Stop Backtesting (Backtest நிறுத்தி நடைமுறைப் பயிற்சி)',
    enExp:
      'Once you complete 50–100 clean samples with positive R expectancy and clear rules, stop endless tweaking ("analysis paralysis") and graduate into calm daily Paper forward-testing.',
    taExp:
      '50–100 சோதனைகளில் தெளிவான விதிகளும் நேர்மறை R பலனும் கிடைத்தவுடன், முடிவில்லாமல் Backtest செய்துகொண்டே இருக்காமல் அமைதியான Paper Forward-Test பயிற்சிக்கு மாறுங்கள்.',
    enExample:
      'You finished 60 samples (+18R) on Setup A. Stop hunting indicator #14 and run 20 live-clock Paper days following that exact 1-page playbook.',
    taExample:
      'Setup A-இல் 60 சோதனையில் +18R வந்தவுடன், புதிய Indicator தேடுவதை நிறுத்தி 20 நாட்கள் Paper Forward-Test செய்யத் தொடங்குங்கள்.',
    enPaper:
      'Graduate cleanly into Paper Study (Spot or Futures separated)—never jump straight to real capital.',
    taPaper:
      'நேரடி Paper பயிற்சிக்குச் செல்லுங்கள்—உடனடியாக Real Money-க்குத் தாவாதீர்கள்.',
    enCaption: '50–100 Verified Samples -> Freeze Playbook -> Forward Paper Practice',
    taCaption: '50–100 சரிபார்த்த மாதிரி -> விதி நிலைநிறுத்தம் -> Paper Forward பயிற்சி',
    formula: 'Verified 50+ Samples => Lock Rules & Forward-Test Calmly',
    enTrap: 'Infinite curve-fitting—changing rules every Sunday for 6 months and never forward-testing.',
    taTrap: 'மாதக்கணக்கில் விதியை மாற்றிக்கொண்டே இருந்து ஒருபோதும் உண்மையான பயிற்சியைத் தொடங்காதது.',
  }),

  // =========================================================================
  // 05. TRADING 30 MINUTES A DAY (41–50)
  // =========================================================================
  buildSkill({
    number: 41,
    slug: 'one_market',
    domain: 'THIRTY_MIN_DAY',
    cat: '05',
    level: 'FOUNDATION',
    tf: '30m Routine',
    diagram: 'THIRTY_MIN_FLOW',
    enTitle: 'One Market',
    taTitle: 'One Market (ஒரே ஒரு சந்தை / Pair கவனம்)',
    enExp:
      'With 30 minutes a day, scanning 25 coins guarantees missed entries and sloppy analysis. Master ONE liquid market (e.g., BTC/USDT or ETH/USDT) until you know its personality by heart.',
    taExp:
      'தினமும் 30 நிமிடமே இருக்கும்போது 25 காயின்களைப் பார்த்தால் குழப்பமே மிஞ்சும். BTC/USDT அல்லது ETH/USDT போன்ற ஒரே ஒரு பெரிய Pair-ஐ மட்டும் ஆழமாகக் கற்றுக்கொள்ளுங்கள்.',
    enExample:
      'Study ONLY BTC/USDT during your 30-minute window for 60 straight days—you immediately feel when wicks are thin vs when real volume steps in.',
    taExample:
      '60 நாட்களுக்கு BTC/USDT-ஐ மட்டுமே தொடர்ந்து கவனித்தால், எப்போது பொய் Wick வருகிறது, எப்போது உண்மையான Volume வருகிறது என்பது இயல்பாகத் தெரியும்.',
    enPaper:
      'Applies equally to Spot Paper focus and Futures Paper focus.',
    taPaper:
      'Spot Paper மற்றும் Futures Paper இரண்டிலுமே ஒரே முதன்மை Pair-இல் கவனம் செலுத்துவது சிறந்தது.',
    enCaption: '1 Liquid Pair (BTC/USDT) = Deep Pattern Familiarity in 30 Mins',
    taCaption: '1 வலுவான Pair (BTC/USDT) = 30 நிமிடத்தில் ஆழமான புரிதல்',
    formula: '1 Pair Focus > 20 Random Altcoin Charts',
    enTrap: 'Jumping between 15 low-cap altcoins every 5 minutes and catching late entries on all of them.',
    taTrap: '5 நிமிடத்திற்கு ஒரு காயின் மாறி மாறி எல்லாவற்றிலும் தாமதமாக நுழைவது.',
  }),
  buildSkill({
    number: 42,
    slug: 'one_session',
    domain: 'THIRTY_MIN_DAY',
    cat: '05',
    level: 'FOUNDATION',
    tf: 'Fixed 30m',
    diagram: 'ONE_SESSION_WINDOW',
    enTitle: 'One Session',
    taTitle: 'One Session (தினமும் ஒரே நிலையான 30 நிமிட நேரம்)',
    enExp:
      'Pick the exact same 30-minute session window every day aligned with high liquidity (London open or NY open). Habitual timing trains pattern recognition far better than random chart checking.',
    taExp:
      'ஒவ்வொரு நாளும் அதிக Liquidity இருக்கும் ஒரே 30 நிமிட நேரத்தை (உதாரணம்: London அல்லது NY Open) தேர்ந்தெடுங்கள். நேரத்தை அடிக்கடி மாற்றாதீர்கள்.',
    enExample:
      'Commit strictly to 13:30–14:00 UTC daily. Outside those 30 minutes, close price tickers completely and focus on your life/work.',
    taExample:
      'தினமும் ஒரே குறிப்பிட்ட 30 நிமிடம் மட்டும் Chart திறந்து, மற்ற நேரங்களில் முழுமையாக மூடி விடுங்கள்.',
    enPaper:
      'Prevents 24/7 crypto screen burnout while keeping your study routine sharp.',
    taPaper:
      '24 மணி நேரமும் திரை பார்த்துச் சோர்வடையாமல் கூர்மையாகப் பயிற்சி செய்ய உதவும்.',
    enCaption: 'Same 30-Min Clock Slot Daily -> High Liquidity & Zero Burnout',
    taCaption: 'தினமும் ஒரே 30 நிமிட நேரம் -> அதிக Liquidity & மன அமைதி',
    formula: 'Fixed 30m Window = Consistent Volatility & Routine',
    enTrap: 'Checking charts 40 times a day on your phone during work or midnight.',
    taTrap: 'வேலை நேரத்திலும் நள்ளிரவிலும் கைபேசியில் அடிக்கடி விலை பார்ப்பது.',
  }),
  buildSkill({
    number: 43,
    slug: 'one_setup',
    domain: 'THIRTY_MIN_DAY',
    cat: '05',
    level: 'FOUNDATION',
    tf: '30m Routine',
    diagram: 'ONE_SETUP_FILTER',
    enTitle: 'One Setup',
    taTitle: 'One Setup (ஒரே ஒரு எளிய Setup)',
    enExp:
      'In a 30-minute routine, you cannot hesitate between 6 strategies. Wait ONLY for your single A+ playbook setup; if it does not print in those 30 minutes, you walk away calmly.',
    taExp:
      '30 நிமிட நேரத்தில் 6 உத்திகளை யோசித்துக் குழப்ப வேண்டாம். உங்கள் ஒரே ஒரு A+ Setup வந்தால் மட்டுமே செயல்படுங்கள்; இல்லையெனில் அமைதியாக வெளியேறுங்கள்.',
    enExample:
      'Your 30-min checklist asks one question: "Did price sweep PDH/PDL or Asia H/L and reclaim with 5m structure?" Yes -> plan trade. No -> done in 30 minutes.',
    taExample:
      'உங்கள் கேள்வி ஒன்றே: "PDH/PDL Sweep முடிந்து 5m Reclaim வந்ததா?" ஆம் எனில் திட்டமிடுங்கள்; இல்லை எனில் 30 நிமிடத்தில் மூடிவிடுங்கள்.',
    enPaper:
      'Keeps Spot Paper and Futures Paper execution checklists simple and objective.',
    taPaper:
      'Spot & Futures Paper சோதனைப் பட்டியலைச் சுருக்கமாகவும் தெளிவாகவும் வைத்திருக்கும்.',
    enCaption: 'Single Trigger Rule -> Instant Yes/No Clarity in 30 Minutes',
    taCaption: 'ஒற்றை Setup விதி -> 30 நிமிடத்தில் தெளிவான ஆம்/இல்லை முடிவு',
    formula: 'Is Setup #1 Present? Yes -> Plan | No -> Stand Down',
    enTrap: 'Inventing a brand-new breakout excuse at minute 28 just because you want action.',
    taTrap: '28-வது நிமிடத்தில் "எதுவும் கிடைக்கவில்லை" எனப் புதிய காரணத்தை உருவாக்கி நுழைவது.',
  }),
  buildSkill({
    number: 44,
    slug: 'levels_marked_before_open',
    domain: 'THIRTY_MIN_DAY',
    cat: '05',
    level: 'FOUNDATION',
    tf: 'Pre-Open 5m',
    diagram: 'LEVELS_BEFORE_OPEN',
    enTitle: 'Levels Marked Before the Open',
    taTitle: 'Levels Marked Before the Open (திறப்பதற்கு முன்பே Level குறிப்பு)',
    enExp:
      'Spend the first 5 minutes marking HTF bias, PDH, PDL, and Session High/Low BEFORE price accelerates. Pre-marked levels keep you calm when candles move fast.',
    taExp:
      'சந்தை வேகமெடுப்பதற்கு முன் முதல் 5 நிமிடத்தில் 4H திசை, PDH, PDL மற்றும் Session High/Low-ஐ வரைந்துவிடுங்கள். கோடுகள் முன் கூட்டியே இருந்தால் வேகமான நகர்வில் பதற்றம் வராது.',
    enExample:
      'At 13:25 UTC you draw PDH ($95,200), PDL ($93,400), Asia High ($94,600). At 13:35 BTC sweeps Asia High cleanly—you react calmly because the line was already there.',
    taExample:
      '13:25-க்கே PDH, PDL மற்றும் Asia High வரைந்து வைத்திருந்தால், 13:35-க்கு அந்தக் கோட்டில் Sweep நடக்கும்போது அமைதியாகக் கணிக்க முடியும்.',
    enPaper:
      'Pre-marked levels make Spot Limit entries and Futures Sweep observations effortless.',
    taPaper:
      'முன்கூட்டியே குறித்த கோடுகள் Spot & Futures இரண்டுக்கும் துல்லியமான வழிகாட்டியாக இருக்கும்.',
    enCaption: 'Minute 0–5: Draw HTF Trend + PDH/PDL + Session Zones Before Action',
    taCaption: 'முதல் 5 நிமிடம்: HTF திசை + PDH/PDL + Session மண்டலங்களை வரைதல்',
    formula: 'Prep First (5m) -> Observe Reaction (25m)',
    enTrap: 'Drawing messy lines mid-candle while already stressed inside an impulse.',
    taTrap: 'வேகமான Candle நடுவில் பதற்றத்துடன் கோடுகள் வரைந்து குழம்புவது.',
  }),
  buildSkill({
    number: 45,
    slug: 'sitting_on_your_hands',
    domain: 'THIRTY_MIN_DAY',
    cat: '05',
    level: 'INTERMEDIATE',
    tf: '30m Routine',
    diagram: 'SITTING_ON_HANDS',
    enTitle: 'Sitting on Your Hands',
    taTitle: 'Sitting on Your Hands (அமைதியாகக் கைகட்டி காத்திருத்தல்)',
    enExp:
      'Once your levels are marked, 90% of your 30-minute session is simply watching price travel to your zone without clicking prematurely. Let price come to you.',
    taExp:
      'உங்கள் எல்லைகளைக் குறித்த பிறகு, அந்த இடத்திற்கு விலை தானாக வரும் வரை எந்த பொத்தானையும் அழுத்தாமல் அமைதியாகக் கவனிப்பதே பெரிய திறமையாகும்.',
    enExample:
      'Minutes 5 to 22 show choppy movement 0.4% away from your marked zone. You do nothing, preserve 100% mental focus, and catch the clean sweep at minute 23.',
    taExample:
      '5 முதல் 22-வது நிமிடம் வரை சந்தை நடுவில் ஆடினாலும் ஒன்றும் செய்யாமல் காத்திருந்தால், 23-வது நிமிடத்தில் வரும் உண்மையான Sweep-ஐப் பிடிக்கலாம்.',
    enPaper:
      'Holding flat virtual cash during the wait phase protects both Spot and Futures Paper capital.',
    taPaper:
      'காத்திருக்கும் நேரத்தில் பணத்தை முடக்காமல் வைத்திருப்பதே பாதுகாப்பானது.',
    enCaption: 'Watch Price Approach Marked Zone Calmly -> Zero Premature Clicks',
    taCaption: 'குறித்த மண்டலத்திற்கு விலை வரும் வரை அமைதி -> அவசர கிளிக் இல்லை',
    formula: 'If Price Not At Marked Zone => Hands Off Keyboard',
    enTrap: 'Getting bored after 10 minutes of waiting and lowering your entry standards.',
    taTrap: '10 நிமிடம் சும்மா இருக்கப் பிடிக்காமல் தரமற்ற இடத்தில் நுழைவது.',
  }),
  buildSkill({
    number: 46,
    slug: 'knowing_when_not_to_trade',
    domain: 'THIRTY_MIN_DAY',
    cat: '05',
    level: 'INTERMEDIATE',
    tf: '30m Routine',
    diagram: 'KNOW_NO_TRADE',
    enTitle: 'Knowing When Not to Trade',
    taTitle: 'Knowing When Not to Trade (எப்போது Trade எடுக்கக் கூடாது)',
    enExp:
      'No setup? Major CPI/FOMC news explosion? Overlapping messy wicks? Choosing NOT to trade is an active A+ decision that protects your win rate and equity.',
    taExp:
      'சரியான Setup இல்லையா? பெரிய CPI/FOMC செய்தியா? இருபுறமும் குழப்பமான Wick அடிக்கிறதா? அன்று Trade எடுக்காமல் தவிர்ப்பதும் ஒரு A+ வெற்றி முடிவே ஆகும்.',
    enExample:
      'You open charts, see giant erratic 15m wicks ahead of CPI data, write "No Trade Day — Chop/News" in your log, and close at minute 15 with 0 losses.',
    taExample:
      'CPI செய்திக்கு முன் குழப்பமான Wick-களைப் பார்த்தால் "No Trade Day" எனக் குறித்து 15 நிமிடத்தில் மூடி விடுவது -1R இழப்பைத் தடுக்கும்.',
    enPaper:
      'AUVYQ’s Readiness Score marks No-Trade days as STAND DOWN intentionally.',
    taPaper:
      'AUVYQ Readiness Score குழப்பமான நாட்களை STAND DOWN எனத் தெளிவாக எச்சரிக்கும்.',
    enCaption: 'Chop / Macro Spike / No Edge => Protect 100% Equity (0 Loss Day)',
    taCaption: 'குழப்பம் / News / விதி இல்லை => 100% பணப் பாதுகாப்பு (0 நஷ்ட நாள்)',
    formula: 'No Edge Present === 0 Trades Placed (Win By Defense)',
    enTrap: 'Believing a trading day is "wasted" unless you click buy or sell.',
    taTrap: 'ஒரு நாளில் Trade எடுக்காவிட்டால் அந்த நாள் வீணாகிவிட்டது என நினைப்பது.',
  }),
  buildSkill({
    number: 47,
    slug: 'one_trade_then_done',
    domain: 'THIRTY_MIN_DAY',
    cat: '05',
    level: 'FOUNDATION',
    tf: '30m Routine',
    diagram: 'ONE_AND_DONE',
    enTitle: 'One Trade, Then Done',
    taTitle: 'One Trade, Then Done (ஒரு Trade முடிந்ததும் நிறைவு)',
    enExp:
      'Whether your planned setup wins (+2R) or hits stop (-1R), your 30-minute session is DONE. Over-staying after a win breeds overconfidence; over-staying after a loss breeds revenge.',
    taExp:
      'நீங்கள் திட்டமிட்ட ஒரே Trade வெற்றி (+2R) ஆனாலும் சரி, நஷ்டம் (-1R) ஆனாலும் சரி—அன்றைய பயிற்சி முடிந்துவிட்டது. வெற்றிக்குப் பின் பேராசையும் நஷ்டத்திற்குப் பின் கோபமும் வராமல் இது காக்கும்.',
    enExample:
      'At 13:48 your setup hits +2R TP2. You journal the win, take the screenshot, and close charts completely—zero chance of giving it back at 14:30.',
    taExample:
      '13:48-க்கு உங்கள் Trade +2R லாபத்தில் முடிந்ததும் Screenshot எடுத்து Chart-ஐ மூடினால், 14:30-க்கு இன்னொரு Trade-இல் அந்த லாபத்தை இழக்க வாய்ப்பே இல்லை.',
    enPaper:
      'Turns trading into a calm 30-minute daily habit rather than an emotional rollercoaster.',
    taPaper:
      'வர்த்தகத்தை மன அழுத்தமற்ற 30-நிமிட ஒழுக்கப் பழக்கமாக மாற்றும்.',
    enCaption: '1 Executed Setup (Win or Loss) -> Journal -> Close Session Cleanly',
    taCaption: '1 திட்டமிட்ட Trade (வெற்றி/நஷ்டம்) -> பதிவு -> அன்றைய நிறைவு',
    formula: 'TradesToday === 1 => Session Complete',
    enTrap: 'Winning +2R in 15 minutes, feeling invincible, and losing -3R over the next hour.',
    taTrap: '15 நிமிடத்தில் +2R ஜெயித்த உற்சாகத்தில் அடுத்த 1 மணி நேரத்தில் -3R இழப்பது.',
  }),
  buildSkill({
    number: 48,
    slug: 'taking_an_l_and_closing_laptop',
    domain: 'THIRTY_MIN_DAY',
    cat: '05',
    level: 'INTERMEDIATE',
    tf: 'Post-Loss',
    diagram: 'TAKE_L_CLOSE',
    enTitle: 'Taking an L and Closing the Laptop',
    taTitle: 'Taking an L and Closing the Laptop (நஷ்டத்தை ஏற்று Laptop மூடுதல்)',
    enExp:
      'Accepting a clean -1R loss gracefully and closing the screen immediately separates consistent traders from blown accounts. A small -1R loss is simply a normal business expense.',
    taExp:
      'ஒரு -1R நஷ்டத்தை அமைதியாக ஏற்றுக்கொண்டு உடனே கணினியை மூடும் திறன் தான் நிலைத்த வர்த்தகரையும் கணக்கை இழப்பவரையும் பிரிக்கிறது. -1R என்பது ஒரு சாதாரண வணிகச் செலவு மட்டுமே.',
    enExample:
      'Your valid setup gets stopped for -1R (-$10). You log "Followed rules, clean -1R", close the tab immediately, and return fresh tomorrow.',
    taExample:
      'சரியான விதியுடன் எடுத்த Trade -1R (-$10) ஆனால், "விதி சரியே, சுத்தமான -1R" என எழுதி உடனே மூடிவிட்டு நாளை புத்துணர்ச்சியுடன் வாருங்கள்.',
    enPaper:
      'Zero revenge entries keep both Spot and Futures Paper equity smooth.',
    taPaper:
      'பழிவாங்கும் Trade-களைத் தடுப்பதன் மூலம் உங்கள் கணக்கு வரைபடம் சீராக இருக்கும்.',
    enCaption: 'Clean -1R Stop Hit -> Accept Expense -> Close Screen -> Zero Tilt',
    taCaption: 'சுத்தமான -1R SL -> செலவாக ஏற்றுக்கொள் -> திரை மூடு -> கோபம் இல்லை',
    formula: 'Clean -1R Loss = Cost of Doing Business (Shutdown Immediately)',
    enTrap: 'Staring at the chart angrily after a stop-out until you revenge-click 3x size.',
    taTrap: 'SL அடித்த கோபத்தில் திரையையே பார்த்துக்கொண்டு 3 மடங்கு பெரிய Trade போடுவது.',
  }),
  buildSkill({
    number: 49,
    slug: 'asking_did_i_follow_my_rules',
    domain: 'THIRTY_MIN_DAY',
    cat: '05',
    level: 'FOUNDATION',
    tf: 'Post-Session',
    diagram: 'DID_I_FOLLOW_RULES',
    enTitle: 'Asking "Did I Follow My Rules?"',
    taTitle: 'Asking "Did I Follow My Rules?" (விதியைப் பின்பற்றினேனா?)',
    enExp:
      'Judge every day strictly by process compliance—not short-term PnL. A losing day where you followed all rules is an A+ day; a lucky winning day where you broke your stop rule is dangerous.',
    taExp:
      'ஒவ்வொரு நாளையும் அன்றைய லாப/நஷ்டத்தால் அல்ல—நீங்கள் விதிகளைப் பின்பற்றினீர்களா என்பதால் மதிப்பிடுங்கள். விதிப்படி நடந்த -1R நாள் கூட A+ நாள் தான்; விதி மீறி வந்த லாபம் ஆபத்தானது.',
    enExample:
      'Ask at minute 30: 1. HTF checked? 2. Pre-marked level? 3. 1% risk & SL before click? 4. Zero rule breaks? Score 4/4 = True Success.',
    taExample:
      '30-வது நிமிடத்தில் 4 கேள்விகள் கேளுங்கள்: 1. HTF பார்த்தேனா? 2. Level குறித்தேனா? 3. 1% ரிஸ்க் & SL? 4. விதிமீறல் இல்லையா? 4/4 என்றால் அதுவே முழு வெற்றி.',
    enPaper:
      'Builds long-term consistency across any market mode without emotional swings.',
    taPaper:
      'லாப நஷ்ட உணர்வுகளுக்கு அடிமையாகாமல் நீண்ட கால ஒழுக்கத்தை வளர்க்கும்.',
    enCaption: '2x2 Matrix: Good Rules + Loss = Good Day | Bad Rules + Win = Warning',
    taCaption: '2x2 அட்டவணை: சரியான விதி + நஷ்டம் = வெற்றி | தவறான விதி + லாபம் = எச்சரிக்கை',
    formula: 'Daily Grade = Process Compliance Score (Independent of Short-Term PnL)',
    enTrap: 'Celebrating a reckless rule-breaking win and repeating the bad habit twice as big tomorrow.',
    taTrap: 'விதி மீறி அதிர்ஷ்டத்தில் வந்த லாபத்தைக் கொண்டாடி நாளை பெரிய நஷ்டத்தில் சிக்குவது.',
  }),
  buildSkill({
    number: 50,
    slug: 'consistency_over_intensity',
    domain: 'THIRTY_MIN_DAY',
    cat: '05',
    level: 'FOUNDATION',
    tf: 'Long-Term',
    diagram: 'CONSISTENCY_COMPOUND',
    enTitle: 'Consistency Over Intensity',
    taTitle: 'Consistency Over Intensity (தீவிரத்தை விடத் தொடர்ச்சியான சீர்மை)',
    enExp:
      'Trading 30 disciplined minutes every weekday for 6 months destroys 12-hour weekend burnout binges. Small, repeatable +1R/+2R steps compound smoothly without breaking your mind.',
    taExp:
      'வார இறுதியில் 12 மணி நேரம் கண் விழித்துச் சோர்வடைவதை விட, தினமும் 30 நிமிடம் சீரான ஒழுக்கத்துடன் 6 மாதம் பயிற்சி செய்வது பல மடங்கு பெரிய வளர்ச்சியைத் தரும்.',
    enExample:
      'Consistent +2R per week across 24 weeks = +48R steady equity growth with calm sleep—versus intense 14-hour sessions ending in burnout.',
    taExample:
      'வாரத்திற்கு +2R என்ற சீரான வேகம் 24 வாரங்களில் +48R வளர்ச்சியைத் தரும்—மன அழுத்தமும் இருக்காது.',
    enPaper:
      'Steady daily Paper practice builds real durable skill without rushing into real-money risk.',
    taPaper:
      'தினசரி சீரான Paper பயிற்சியே அவசரமின்றி நிலையான திறமையை உருவாக்கும்.',
    enCaption: 'Steady 30m Daily Curve (Compounding) vs Burnout Boom-Bust Spikes',
    taCaption: 'தினசரி 30 நிமிட சீரான வளர்ச்சி vs அதிக நேர சோர்வின் ஏற்ற இறக்கம்',
    formula: '30m/Day * 120 Days * Rule Discipline = Unshakeable Edge',
    enTrap: 'Pulling 10-hour marathon screen sessions for 4 days, burning out, and quitting.',
    taTrap: '4 நாட்கள் 10 மணி நேரம் திரையிலேயே இருந்துவிட்டுச் சலித்துப் போய் விட்டுவிடுவது.',
  }),

  // =========================================================================
  // 06. KEEPING A FUNDED ACCOUNT (51–60)
  // =========================================================================
  buildSkill({
    number: 51,
    slug: 'building_a_buffer',
    domain: 'FUNDED_ACCOUNT',
    cat: '06',
    level: 'PRO',
    tf: 'Account Phase 1',
    diagram: 'FUNDED_BUFFER',
    enTitle: 'Building a Buffer',
    taTitle: 'Building a Buffer (பாதுகாப்புக் கையிருப்பு உருவாக்கம்)',
    enExp:
      'Once funded on an evaluation/prop structure, your first goal is NOT a giant payout—it is building a +3% to +5% profit buffer above starting drawdown so a normal losing streak can never fail the account.',
    taExp:
      'Funded கணக்கு கிடைத்தவுடன் முதல் இலக்கு பெரிய Payout அல்ல; முதலில் +3% முதல் +5% வரை ஒரு பாதுகாப்புக் கையிருப்பு (Buffer) உருவாக்கினால் தான் சாதாரண நஷ்ட வரிசையில் கணக்கு தப்பிக்கும்.',
    enExample:
      'On a $50,000 funded study with a 5% max trailing drawdown ($2,500), earn your first +$1,500 (+3%) slowly with 0.25% risk before aiming for bigger targets.',
    taExample:
      '$50,000 கணக்கில் 5% ($2,500) Drawdown எல்லை இருந்தால், 0.25% சிறிய ரிஸ்கில் முதலில் +$1,500 (+3%) Buffer சேர்த்தால் பாதுகாப்பு இரட்டிப்பாகும்.',
    enPaper:
      'Educational Funded Framework: Never treat real-money or evaluation drawdown carelessly.',
    taPaper:
      'கல்வி நோக்கம்: Funded விதிகளை முதலில் பாதுகாப்பு Buffer அமைத்துப் பழகுங்கள்.',
    enCaption: 'Phase 1 Priority: Grow +3% to +5% Buffer Cushion Above Drawdown Floor',
    taCaption: 'முதல் இலக்கு: Drawdown எல்லைக்கு மேல் +3% முதல் +5% பாதுகாப்பு மெத்தை',
    formula: 'Buffer Cushion (+3%..5%) First => Drawdown Survival Second-to-None',
    enTrap: 'Trying to double a brand-new funded account in week 1 and failing drawdown by day 4.',
    taTrap: 'முதல் வாரத்திலேயே பெரிய லாபம் எடுக்க முயன்று 4 நாட்களில் கணக்கை இழப்பது.',
  }),
  buildSkill({
    number: 52,
    slug: 'farming_base_hits',
    domain: 'FUNDED_ACCOUNT',
    cat: '06',
    level: 'INTERMEDIATE',
    tf: 'Funded Phase',
    diagram: 'FARMING_BASE_HITS',
    enTitle: 'Farming Base Hits',
    taTitle: 'Farming Base Hits (சிறிய நிலையான வெற்றிகளைச் சேகரித்தல்)',
    enExp:
      'Keeping a funded account long term is about hitting calm +1.5R to +2R "singles and doubles" consistently rather than swinging wildly for rare +8R home runs.',
    taExp:
      'பெரிய +8R அதிர்ஷ்டத்திற்காகக் காத்திருந்து Stop-ஆவதை விட, அமைதியான +1.5R முதல் +2R வரையான நிலையான வெற்றிகளைத் தொடர்ந்து சேகரிப்பதே Funded கணக்கைக் காக்கும்.',
    enExample:
      'Banking four steady +1.5R base hits a month at 0.5% risk produces a calm +3% payout month with almost zero stress.',
    taExample:
      '0.5% ரிஸ்கில் மாதத்திற்கு நான்கு +1.5R சிறிய வெற்றிகள் எடுத்தாலே அமைதியான +3% நிலையான Payout கிடைக்கும்.',
    enPaper:
      'Base hits match TP1 partial + TP2 clean target exits in structured paper practice.',
    taPaper:
      'TP1 & TP2 இலக்குகளில் ஒழுங்காகப் பதிவு செய்யும் பழக்கம் Base Hits சேகரிக்க உதவும்.',
    enCaption: 'Repeatable +1.5R / +2R Singles Build Smooth Payout Equity Curve',
    taCaption: 'தொடர்ச்சியான +1.5R / +2R வெற்றிகள் -> சீரான Payout வளர்ச்சி',
    formula: 'Steady +1.5R..+2R Singles >> Rare High-Variance Home Runs',
    enTrap: 'Refusing to take +2R at obvious resistance because you wanted +6R, then getting stopped.',
    taTrap: '+2R லாபத்தை எடுக்காமல் +6R-க்கு ஆசைப்பட்டு நஷ்டத்தில் முடிப்பது.',
  }),
  buildSkill({
    number: 53,
    slug: 'payout_rules',
    domain: 'FUNDED_ACCOUNT',
    cat: '06',
    level: 'FOUNDATION',
    tf: 'Account Rules',
    diagram: 'PAYOUT_RULES',
    enTitle: 'Payout Rules',
    taTitle: 'Payout Rules (Payout விதிமுறைகளை அறிந்து திட்டமிடுதல்)',
    enExp:
      'Know every payout requirement before placing trade #1: minimum trading days, consistency score limits (no single day >30%–40% of total profit), and buffer retention after withdrawal.',
    taExp:
      'முதல் Trade போடுவதற்கு முன்பே Payout விதிகளைப் படியுங்கள்: குறைந்தபட்ச வர்த்தக நாட்கள், ஒரே நாளில் அதிகபட்ச லாப வரம்பு (Consistency rule), மற்றும் Withdrawal பின் எஞ்சும் Buffer.',
    enExample:
      'If a funded rule caps one day at 35% of total profit and you made +$1,400 on Monday, you know you need +$4,000 total across smaller days before requesting payout.',
    taExample:
      'ஒரு நாளின் லாபம் மொத்த லாபத்தில் 35%-க்கு மேல் இருக்கக் கூடாது என்றால், திங்கள் +$1,400 எடுத்த பின் அடுத்த நாட்களில் சிறிய Base Hits மூலம் சமநிலைப்படுத்த வேண்டும்.',
    enPaper:
      'Educational rule awareness prevents forfeiting hard-earned paper/evaluation milestones.',
    taPaper:
      'விதிமுறைகளை முன்பே தெரிந்து வைத்திருப்பது உங்கள் உழைப்பு வீணாகாமல் காக்கும்.',
    enCaption: 'Check Before Trading: Min Days + Consistency Cap + Post-Payout Buffer',
    taCaption: 'சோதனை: குறைந்தபட்ச நாட்கள் + Consistency வரம்பு + Post-Payout Buffer',
    formula: 'Best Day Profit <= Consistency Cap% * Total Profit',
    enTrap: 'Making all profit in one oversized gambling trade and discovering you violated consistency rules.',
    taTrap: 'ஒரே நாளில் பெரிய ரிஸ்க் எடுத்து Consistency விதியை மீறி Payout தகுதியை இழப்பது.',
  }),
  buildSkill({
    number: 54,
    slug: 'winning_days_minimum_size',
    domain: 'FUNDED_ACCOUNT',
    cat: '06',
    level: 'INTERMEDIATE',
    tf: 'Payout Cycle',
    diagram: 'MIN_WIN_DAYS',
    enTitle: 'Winning Days of a Minimum Size',
    taTitle: 'Winning Days of a Minimum Size (குறைந்தபட்ச லாப நாட்கள் நிபந்தனை)',
    enExp:
      'Many funded programs require 5–10 separate "qualifying winning days" exceeding a minimum profit threshold (e.g., +0.5% or +$200/day). Plan your risk size so a standard +1.5R trade cleanly clears that bar.',
    taExp:
      'பல Funded கணக்குகளில் Payout பெற குறைந்தபட்சம் +0.5% (எ.கா. +$200) கொண்ட 5–10 தனித்தனி வெற்றி நாட்கள் தேவைப்படும். ஒரு சாதாரண +1.5R/+2R வெற்றி அந்த அளவை எளிதில் தாண்டுமாறு ரிஸ்க் அமைக்கவும்.',
    enExample:
      'If minimum winning day = $250 on a $50k account, risking 0.35% ($175) aiming for +1.5R ($262) qualifies the day cleanly in ONE setup.',
    taExample:
      'குறைந்தபட்ச வெற்றி நாள் $250 எனில், 0.35% ($175) ரிஸ்கில் +1.5R ($262) எடுத்தாலே அந்த நாள் தகுதி பெற்றுவிடும்.',
    enPaper:
      'Matches disciplined 1-trade-a-day sizing math in your educational planner.',
    taPaper:
      'நாளுக்கு 1 Trade என்ற கணக்கீட்டோடு இது மிகச் சரியாகப் பொருந்தும்.',
    enCaption: 'Design 1R * 1.5 Target >= Qualifying Minimum Day Threshold',
    taCaption: '1R * 1.5 இலக்கு >= தகுதி பெறும் குறைந்தபட்ச தினசரி லாபம்',
    formula: 'Planned +1.5R Win >= Qualifying Winning Day Minimum',
    enTrap: 'Trading micro size (+$18/day) for 8 days only to realize none counted as qualifying days.',
    taTrap: 'மிகச் சிறிய +$18 லாபம் எடுத்து அந்த நாட்கள் தகுதி பெறவில்லை எனத் தாமதமாக அறிவது.',
  }),
  buildSkill({
    number: 55,
    slug: 'stopping_after_one_win',
    domain: 'FUNDED_ACCOUNT',
    cat: '06',
    level: 'INTERMEDIATE',
    tf: 'Funded Phase',
    diagram: 'ONE_AND_DONE',
    enTitle: 'Stopping After One Win',
    taTitle: 'Stopping After One Win (ஒரு வெற்றியுடன் அன்றைய நாளை முடித்தல்)',
    enExp:
      'Once you log a clean qualifying winning trade on a funded account, STOP for the day. Protecting a locked green day preserves payout momentum and eliminates afternoon give-back.',
    taExp:
      'Funded கணக்கில் அன்றைய தகுதியான வெற்றி கிடைத்த உடனே அன்றைய வர்த்தகத்தை நிறுத்திவிடுங்கள். கிடைத்த பச்சை நாளைக் காப்பாற்றுவதே Payout-க்கான வேகமான வழி.',
    enExample:
      'You catch +1.8R in the morning, securing a qualifying winning day. Locking the green day immediately makes Day 3 of 5 effortless.',
    taExample:
      'காலையில் +1.8R வெற்றி கிடைத்ததும் நிறுத்தினால், 5 வெற்றி நாட்களில் ஒரு நாள் உறுதியாகிவிடும்; மாலையில் அதைத் திரும்பக் கொடுக்க மாட்டீர்கள்.',
    enPaper:
      'Combines Skill #47 (One Trade Then Done) with Funded Account payout math.',
    taPaper:
      'Skill #47-ஐ Funded Payout பாதுகாப்புடன் இணைக்கும் முக்கிய விதியாகும்.',
    enCaption: 'Qualifying Win Locked -> End Day Green -> Stack Payout Days',
    taCaption: 'வெற்றி நாள் பதிவு -> பச்சை நாளாக முடிவு -> Payout நாட்கள் சேர்க்கை',
    formula: 'Qualifying Green Trade Logged => Stop & Lock The Day',
    enTrap: 'Trying to squeeze two qualifying days out of one afternoon and turning a green day red.',
    taTrap: 'ஒரே நாளில் இன்னும் அதிக லாபம் தேடி பச்சை நாளைச் சிவப்பாக மாற்றுவது.',
  }),
  buildSkill({
    number: 56,
    slug: 'lower_risk_once_funded',
    domain: 'FUNDED_ACCOUNT',
    cat: '06',
    level: 'FOUNDATION',
    tf: 'Funded Phase',
    diagram: 'LOWER_RISK_FUNDED',
    enTitle: 'Lower Risk Once Funded',
    taTitle: 'Lower Risk Once Funded (Funded ஆனவுடன் ரிஸ்க் அளவைக் குறைத்தல்)',
    enExp:
      'Passing an evaluation allows ~1% risk because time pressure exists; KEEPING a funded account requires cutting risk down to 0.25%–0.5% per trade so you have 10–20 drawdown lives.',
    taExp:
      'தேர்வு (Evaluation) கடக்க 1% ரிஸ்க் எடுத்தாலும், Funded கணக்கைப் பாதுகாத்துத் தொடர்ந்து Payout வாங்க ரிஸ்க்கை 0.25% முதல் 0.5% ஆகக் குறைத்துவிட வேண்டும்.',
    enExample:
      'On a $50k account with $2,500 (5%) drawdown, 0.25% risk ($125) gives you 20 full losses before breach—nearly impossible for a disciplined 1-setup trader.',
    taExample:
      '$2,500 Drawdown எல்லையில் 0.25% ($125) ரிஸ்க் எடுத்தால் தொடர்ந்து 20 முறை தோற்றால் மட்டுமே கணக்கு போகும்—ஒழுக்கமான வர்த்தகருக்கு இது பாதுகாப்பானது.',
    enPaper:
      'Preserving capital longevity always beats fast variance.',
    taPaper:
      'வேகத்தை விட நீண்ட நாள் கணக்கு ஆயுளே முக்கியம்.',
    enCaption: 'Evaluation Risk (1.0%) -> Funded Risk Cut (0.25%–0.50%) = 20 Lives',
    taCaption: 'தேர்வு ரிஸ்க் (1.0%) -> Funded குறைந்த ரிஸ்க் (0.25%–0.50%) = 20 வாய்ப்புகள்',
    formula: 'Funded Risk = 0.25% to 0.50% (Double Drawdown Runway)',
    enTrap: 'Using 1.5%–2% risk after getting funded and failing in a single 3-loss slump.',
    taTrap: 'Funded ஆன பின்பும் 2% ரிஸ்க் எடுத்து 3 நஷ்டத்திலேயே கணக்கை இழப்பது.',
  }),
  buildSkill({
    number: 57,
    slug: 'protecting_your_drawdown',
    domain: 'FUNDED_ACCOUNT',
    cat: '06',
    level: 'FOUNDATION',
    tf: 'Account Level',
    diagram: 'PROTECT_DRAWDOWN',
    enTitle: 'Protecting Your Drawdown',
    taTitle: 'Protecting Your Drawdown (Drawdown எல்லையைக் கண்ணும் கருத்துமாய்க் காத்தல்)',
    enExp:
      'Your real funded capital is NOT the $50,000 headline number—it is strictly the $2,500 or $5,000 Drawdown Buffer. Guard every dollar of drawdown like it is your last $2,500.',
    taExp:
      'உங்கள் உண்மையான மூலதனம் திரையில் தெரியும் $50,000 அல்ல—அதில் உள்ள $2,500 Drawdown எல்லை மட்டுமே! அந்தத் தொகையை உங்கள் முழுப் பணம் போலக் கவனமாகக் காக்க வேண்டும்.',
    enExample:
      'Check remaining Daily Loss Limit and Max Trailing Drawdown BEFORE every session—never let open risk exceed 25% of remaining daily allowance.',
    taExample:
      'ஒவ்வொரு நாளும் மீதமுள்ள Daily Loss Limit & Trailing Drawdown-ஐப் பார்த்த பிறகே பயிற்சியைத் தொடங்குங்கள்.',
    enPaper:
      'Treats drawdown protection as the #1 invariant ahead of profit chasing.',
    taPaper:
      'லாபத்தை விட Drawdown எல்லையைப் பாதுகாப்பதே முதன்மை விதி.',
    enCaption: 'Headline $50k Illusion vs True Capital = $2,500 Drawdown Shield',
    taCaption: '$50k என்பது பெயரளவு | உண்மையான மூலதனம் = $2,500 Drawdown பாதுகாப்பு',
    formula: 'True Capital === Remaining Max Drawdown Allowance',
    enTrap: 'Sizing positions based on "$100,000" when max loss allowance is only $5,000.',
    taTrap: '$100k கணக்கு என நினைத்துப் பெரிய அளவில் நுழைந்து $5k எல்லையை விரைவில் இழப்பது.',
  }),
  buildSkill({
    number: 58,
    slug: 'planning_around_the_rules',
    domain: 'FUNDED_ACCOUNT',
    cat: '06',
    level: 'INTERMEDIATE',
    tf: 'Weekly Plan',
    diagram: 'PLAN_AROUND_RULES',
    enTitle: 'Planning Around the Rules',
    taTitle: 'Planning Around the Rules (விதிகளுக்கு ஏற்ப வாராந்திரத் திட்டம்)',
    enExp:
      'Build your entire weekly schedule around account constraints: news blackout windows, weekend holding bans, trailing intraday vs end-of-day drawdown, and consistency caps.',
    taExp:
      'செய்தி நேரத் தடை, வார இறுதிப் பிடிப்புத் தடை, Intraday vs End-of-Day Drawdown மற்றும் Consistency வரம்பு ஆகிய அனைத்திற்கும் ஏற்ப உங்கள் வாரத் திட்டத்தை அமைக்க வேண்டும்.',
    enExample:
      'If intraday trailing drawdown counts unrealized spikes, book 75% at TP1/TP2 instead of letting +3R floating profit retrace back to breakeven.',
    taExample:
      'Intraday Trailing Drawdown விதி இருந்தால், +3R மிதக்கும் லாபம் திரும்பக் குறையாமல் TP1/TP2-இல் 75% லாபத்தை உடனே பதிவு செய்ய வேண்டும்.',
    enPaper:
      'Adapting strategy exits to rule constraints avoids accidental technical breaches.',
    taPaper:
      'விதிகளுக்கு ஏற்ப Exit-களை மாற்றி அமைப்பதால் தற்செயலான விதிமீறல் தவிர்க்கப்படும்.',
    enCaption: 'Rule Audit -> News Bans + Trailing DD Type + Weekend Rules -> Safe Plan',
    taCaption: 'விதி ஆய்வு -> News தடை + Drawdown வகை + வார இறுதி விதி -> பாதுகாப்பான திட்டம்',
    formula: 'Written Playbook Must Explicitly Satisfy Every Account Constraint',
    enTrap: 'Holding a position through restricted tier-1 news or Friday close and losing payout eligibility.',
    taTrap: 'தடை செய்யப்பட்ட News நேரத்தில் Trade வைத்துத் தகுதியை இழப்பது.',
  }),
  buildSkill({
    number: 59,
    slug: 'never_trading_like_own_account',
    domain: 'FUNDED_ACCOUNT',
    cat: '06',
    level: 'PRO',
    tf: 'Mindset',
    diagram: 'NOT_YOUR_ACCOUNT',
    enTitle: 'Never Trading It Like Your Own Account',
    taTitle: 'Never Trading It Like Your Own Account (சொந்தப் பணம் போல் அவசரப்படாமை)',
    enExp:
      'On a small personal account people take reckless swings hoping to flip $500 quickly. On a funded account you are an institutional risk manager hired solely to stay within drawdown and harvest steady payouts.',
    taExp:
      'சிறிய சொந்தக் கணக்கில் வேகமாகப் பணம் பெருக்க ரிஸ்க் எடுப்பார்கள். ஆனால் Funded கணக்கில் நீங்கள் ஒரு நிறுவனத்தின் Risk Manager போலக் கடுமையான கட்டுப்பாட்டுடன் Payout மட்டுமே அறுவடை செய்ய வேண்டும்.',
    enExample:
      'Instead of gambling for a 10% weekly flip, treat a $100k funded profile like managing a client fund—aiming for +2% calm monthly payouts worth $2,000 consistently.',
    taExample:
      'வாரத்தில் 10% இரட்டிப்பாக்க முயலாமல், ஒரு Client நிதியை நிர்வகிப்பது போல் மாதம் அமைதியான +2% ($2,000) எடுப்பதே புத்திசாலித்தனம்.',
    enPaper:
      'Reinforces zero-leverage-escalation and strict institutional rule boundaries.',
    taPaper:
      'கட்டுப்பாடற்ற ரிஸ்க் இல்லாத தொழில்முறை மனநிலையை வளர்க்கும்.',
    enCaption: 'Personal Gambler Mindset (Flip Fast) vs Funded Risk Manager (Steady Payouts)',
    taCaption: 'சொந்தக் கணக்கு அவசரம் (வேக ரிஸ்க்) vs Funded மேலாளர் (சீரான Payout)',
    formula: 'Role === Risk Manager First, Payout Harvester Second',
    enTrap: 'Treating funded capital like lottery money because "it was only an exam fee".',
    taTrap: '"குறைந்த கட்டணத்தில் தானே கிடைத்தது" எனக் கவனக்குறைவாகச் சூதாடுவது.',
  }),
  buildSkill({
    number: 60,
    slug: 'patience_funded',
    domain: 'FUNDED_ACCOUNT',
    cat: '06',
    level: 'FOUNDATION',
    tf: 'Always',
    diagram: 'PATIENCE_WAIT',
    enTitle: 'Patience',
    taTitle: 'Patience (நீண்ட கால Payout-க்கான பொறுமை)',
    enExp:
      'Passing takes weeks; keeping payouts rolling for years requires master-level patience. Waiting 4 days for one crystal-clear setup beats forcing 10 mediocre trades just to feel busy.',
    taExp:
      'தேர்வு கடக்க சில வாரங்கள் ஆகும்; ஆனால் பல ஆண்டுகள் தொடர்ந்து Payout பெற மிகுந்த பொறுமை தேவை. 4 நாட்கள் காத்திருந்து ஒரு தெளிவான +2R Setup எடுப்பதே 10 சுமாரான Trade-களை விட மேலானது.',
    enExample:
      'During a choppy 3-day market range, you keep 0 trades open, protect 100% of your funded buffer, and strike cleanly when Friday’s clear sweep arrives.',
    taExample:
      '3 நாட்கள் சந்தை குழப்பமாக இருந்தால் 0 Trade எடுத்து Buffer-ஐக் காத்து, 4-வது நாள் தெளிவான Sweep வரும்போது துல்லியமாக வெற்றி பெறுவதே உச்சகட்டப் பொறுமை.',
    enPaper:
      'Patience closes the 60-skill circle: Skill #10 (Entry Patience) + Skill #60 (Long-Term Career Patience).',
    taPaper:
      'Skill #10 (நுழைவுப் பொறுமை) மற்றும் Skill #60 (நீண்ட காலப் பொறுமை) ஆகிய இரண்டும் சேர்ந்து 60 திறன்களையும் முழுமையாக்குகின்றன.',
    enCaption: 'Skill #60 Circle Complete: Protect Buffer -> Wait Days for A+ -> Harvest',
    taCaption: '60 திறன் நிறைவு: Buffer காப்பு -> A+ வாய்ப்புக்குக் காத்திருப்பு -> சீரான Payout',
    formula: '4 Days Waiting + 1 A+ Setup > 10 Forced Low-Quality Trades',
    enTrap: 'Losing a hard-earned funded account out of sheer impatience during a flat week.',
    taTrap: 'மந்தமான வாரத்தில் பொறுமை இழந்து கஷ்டப்பட்டுப் பெற்ற Funded கணக்கை இழப்பது.',
  }),
];

export type SetupRegime = 'TRENDING_UP' | 'TRENDING_DOWN' | 'SIDEWAYS' | 'HIGH_VOLATILITY';

export interface EducationalSetupInput {
  track: 'SPOT_PAPER' | 'FUTURES_PAPER';
  regime: SetupRegime;
  direction: 'LONG' | 'SHORT';
  higherTimeframeAligned: boolean;
  riskPercent: number;
  rewardToRisk: number;
  stopLossDefined: boolean;
  hasMacroNewsWithin30m: boolean;
  consecutiveLossesToday: number;
  spreadAndFeeVerified: boolean;
}

export interface EducationalCheckItem {
  id: string;
  skillNumber: number;
  status: 'PASS' | 'WARN' | 'BLOCK';
  label: LocalizedText;
  reason: LocalizedText;
}

export interface EducationalSetupEvaluation {
  track: 'SPOT_PAPER' | 'FUTURES_PAPER';
  score: number;
  verdict: 'READY_FOR_PAPER_STUDY' | 'CAUTION_REFINE_PLAN' | 'NO_TRADE_STAND_DOWN';
  checks: EducationalCheckItem[];
  highlightedSkillNumbers: number[];
}

export function evaluateEducationalSetup(
  input: EducationalSetupInput
): EducationalSetupEvaluation {
  const checks: EducationalCheckItem[] = [];
  let score = 100;
  let hardBlock = false;

  // Rule 1: Strict Spot Paper vs Futures Paper Separation (Zero Mixing)
  if (input.track === 'SPOT_PAPER' && input.direction === 'SHORT') {
    hardBlock = true;
    score -= 45;
    checks.push({
      id: 'spot_short_block',
      skillNumber: 46,
      status: 'BLOCK',
      label: {
        en: 'Spot Paper 1x Cash-Only Boundary',
        ta: 'Spot Paper 1x Cash எல்லை',
        si: 'Spot Paper 1x Cash සීමාව',
      },
      reason: {
        en: 'Spot Paper cannot SHORT downtrends. Stay flat in USDT cash or switch to the completely separated Futures Paper track.',
        ta: 'Spot Paper-இல் Short எடுக்க முடியாது. சரிவில் USDT கையிருப்பில் இருங்கள் அல்லது தனித்த Futures Paper பிரிவுக்கு மாறுங்கள்.',
        si: 'Spot Paper හි Short කළ නොහැක. USDT ශේෂයේ රැඳී සිටින්න හෝ Futures Paper වෙත මාරු වන්න.',
      },
    });
  } else {
    checks.push({
      id: 'track_separation',
      skillNumber: input.track === 'SPOT_PAPER' ? 26 : 57,
      status: 'PASS',
      label: {
        en: input.track === 'SPOT_PAPER' ? 'Spot Paper 1x Cash Track' : 'Futures Paper Isolated Track',
        ta: input.track === 'SPOT_PAPER' ? 'Spot Paper 1x தனிப் பாதை' : 'Futures Paper தனிப் பாதை',
        si: input.track === 'SPOT_PAPER' ? 'Spot Paper 1x මාර්ගය' : 'Futures Paper මාර්ගය',
      },
      reason: {
        en:
          input.track === 'SPOT_PAPER'
            ? 'Zero leverage, zero liquidation, strictly separated from Futures Paper.'
            : 'Strictly separated directional study with zero cross-wallet mixing.',
        ta:
          input.track === 'SPOT_PAPER'
            ? 'Leverage & Liquidation இல்லாத தனித்த 1x Spot பயிற்சி.'
            : 'Spot-இலிருந்து முற்றிலும் பிரிக்கப்பட்ட தனித்த Futures Paper ஆய்வு.',
        si:
          input.track === 'SPOT_PAPER'
            ? 'Leverage හා Liquidation රහිත 1x Spot අධ්‍යයනය.'
            : 'Spot වලින් සම්පූර්ණයෙන්ම වෙන් වූ Futures Paper අධ්‍යයනය.',
      },
    });
  }

  // Rule 2: Stop Set Before You Click (Skill #05, #25, #29)
  if (!input.stopLossDefined) {
    hardBlock = true;
    score -= 35;
    checks.push({
      id: 'sl_required',
      skillNumber: 25,
      status: 'BLOCK',
      label: {
        en: 'Stop Set Before You Click (Skill #25)',
        ta: 'நுழைவுக்கு முன் Stop Loss (Skill #25)',
        si: 'Stop Set Before You Click',
      },
      reason: {
        en: 'Entry blocked: calculate and place your structural Stop Loss before clicking.',
        ta: 'Stop-Loss இல்லாமல் எந்தப் பயிற்சி நுழைவும் அனுமதிக்கப்படாது.',
        si: 'Stop-Loss නොමැතිව කිසිදු සැලසුමකට ඇතුළු නොවන්න.',
      },
    });
  } else {
    checks.push({
      id: 'sl_required',
      skillNumber: 5,
      status: 'PASS',
      label: {
        en: 'Structural Stop Loss Defined (Skill #05)',
        ta: 'Stop Loss எல்லை உறுதி (Skill #05)',
        si: 'Structural Stop Loss Defined',
      },
      reason: {
        en: 'Invalidation level anchored prior to simulated entry.',
        ta: 'நுழைவுக்கு முன்பே தவறாகும் எல்லை குறிக்கப்பட்டுள்ளது.',
        si: 'ඇතුළුවීමට පෙර අවලංගු මට්ටම සකසා ඇත.',
      },
    });
  }

  // Rule 3: Knowing When to Stop for the Day & Max Drawdown (Skill #22, #30, #48)
  if (input.consecutiveLossesToday >= 2) {
    hardBlock = true;
    score -= 35;
    checks.push({
      id: 'daily_breaker',
      skillNumber: 30,
      status: 'BLOCK',
      label: {
        en: 'Knowing When to Stop for the Day (Skill #30)',
        ta: 'அன்றைய வர்த்தகத்தை நிறுத்தும் விதி (Skill #30)',
        si: 'Knowing When to Stop for the Day',
      },
      reason: {
        en: '2+ losses today — close charts per Skill #30 & #48 to protect drawdown.',
        ta: 'இன்று 2+ நஷ்டம் வந்துவிட்டது; Skill #30 & #48 படி அன்றைய Chart-ஐ மூடுங்கள்.',
        si: 'අද පාඩු 2+ ක් ඇත — විවේක ගන්න.',
      },
    });
  } else if (input.consecutiveLossesToday === 1) {
    score -= 8;
    checks.push({
      id: 'daily_breaker',
      skillNumber: 48,
      status: 'WARN',
      label: {
        en: '1 Loss Recorded Today (Skill #48 Caution)',
        ta: 'இன்று 1 நஷ்டம் பதிவு (Skill #48 எச்சரிக்கை)',
        si: '1 Loss Recorded Today',
      },
      reason: {
        en: 'After 1 loss, consider One Trade Then Done (#47) or halve risk size.',
        ta: '1 நஷ்டம் வந்ததால் அடுத்த முடிவில் அதிக கவனமும் குறைந்த ரிஸ்க்கும் தேவை.',
        si: 'පාඩු 1ක් නිසා ප්‍රවේශම් වන්න.',
      },
    });
  } else {
    checks.push({
      id: 'daily_breaker',
      skillNumber: 22,
      status: 'PASS',
      label: {
        en: 'Drawdown Cushion Clean (Skill #22)',
        ta: 'Drawdown பாதுகாப்பு சுத்தம் (Skill #22)',
        si: 'Drawdown Cushion Clean',
      },
      reason: {
        en: 'Zero daily losses—within clean daily drawdown limits.',
        ta: 'தினசரி நஷ்ட வரம்பிற்குள் பாதுகாப்பாக உள்ளது.',
        si: 'දෛනික පාඩු සීමාව තුළ පවතී.',
      },
    });
  }

  // Rule 4: Risk Per Trade & Thinking in Lives (Skill #21, #23, #56)
  const capLimit = input.track === 'FUTURES_PAPER' ? 1.0 : 2.0;
  if (input.riskPercent > 2.0) {
    hardBlock = true;
    score -= 25;
    checks.push({
      id: 'risk_cap',
      skillNumber: 23,
      status: 'BLOCK',
      label: {
        en: 'Risk Per Trade Exceeded (Skill #23)',
        ta: 'ஒரு வர்த்தக ரிஸ்க் வரம்பு மீறல் (Skill #23)',
        si: 'Risk Per Trade Exceeded',
      },
      reason: {
        en: 'Risk >2.0% destroys lives quickly (#21). Cut risk to 0.5%–1.0%.',
        ta: '2.0%-க்கு மேல் ரிஸ்க் எடுத்தால் Lives (#21) விரைவில் குறையும்; 0.5%–1.0% ஆக்குங்கள்.',
        si: 'අවදානම 2.0% ඉක්මවයි — 0.5%–1.0% දක්වා අඩු කරන්න.',
      },
    });
  } else if (input.riskPercent > capLimit) {
    score -= 10;
    checks.push({
      id: 'risk_cap',
      skillNumber: 56,
      status: 'WARN',
      label: {
        en: 'Lower Risk Discipline (Skill #56)',
        ta: 'குறைந்த ரிஸ்க் எச்சரிக்கை (Skill #56)',
        si: 'Lower Risk Discipline',
      },
      reason: {
        en: `For Futures Paper / Funded study, 0.25%–0.5% (max 1%) preserves maximum drawdown lives.`,
        ta: `Futures / Funded பயிற்சியில் 0.25%–0.5% (அதிகபட்சம் 1%) ரிஸ்க் சிறந்தது.`,
        si: `0.25%–0.5% අවදානම වඩාත් ආරක්ෂිතයි.`,
      },
    });
  } else {
    checks.push({
      id: 'risk_cap',
      skillNumber: 21,
      status: 'PASS',
      label: {
        en: 'Thinking in Lives Risk Cap (Skill #21)',
        ta: 'Lives பாதுகாப்பு ரிஸ்க் வரம்பு (Skill #21)',
        si: 'Thinking in Lives Risk Cap',
      },
      reason: {
        en: `${input.riskPercent.toFixed(1)}% risk preserves 50–100+ drawdown lives.`,
        ta: `${input.riskPercent.toFixed(1)}% ரிஸ்க் மூலம் 50–100+ வாய்ப்புகள் பாதுகாப்பாக உள்ளன.`,
        si: `${input.riskPercent.toFixed(1)}% අවදානම ආරක්ෂිතයි.`,
      },
    });
  }

  // Rule 5: Timeframes & Market Structure (Skill #02, #03)
  const regimeConflict =
    (input.direction === 'LONG' && input.regime === 'TRENDING_DOWN') ||
    (input.direction === 'SHORT' && input.regime === 'TRENDING_UP');

  if (!input.higherTimeframeAligned || regimeConflict) {
    score -= 18;
    checks.push({
      id: 'htf_alignment',
      skillNumber: regimeConflict ? 3 : 2,
      status: 'WARN',
      label: {
        en: 'Timeframes & Market Structure (Skills #02–03)',
        ta: 'Timeframes & சந்தை அமைப்பு (Skills #02–03)',
        si: 'Timeframes & Market Structure',
      },
      reason: {
        en: regimeConflict
          ? 'Trade bias opposes active market structure—wait for confirmed BOS/Sweep reclaim.'
          : 'Higher timeframe map is unaligned; practice Patience (#10) and Sitting on Your Hands (#45).',
        ta: 'தற்போதைய சந்தை அமைப்பிற்கு எதிராக உள்ளது; BOS/Sweep உறுதி வரும் வரை காத்திருக்கவும்.',
        si: 'ඉහළ Timeframe දිශාවට ප්‍රතිවිරුද්ධ බැවින් රැඳී සිටින්න.',
      },
    });
  } else {
    checks.push({
      id: 'htf_alignment',
      skillNumber: 2,
      status: 'PASS',
      label: {
        en: 'Timeframe & Structure Aligned (Skill #02)',
        ta: 'Timeframe & அமைப்பு ஒத்திசைவு (Skill #02)',
        si: 'Timeframe & Structure Aligned',
      },
      reason: {
        en: 'Higher-timeframe bias supports directional study cleanly.',
        ta: 'பெரிய Timeframe திசையுடன் உங்கள் திட்டம் ஒத்துப்போகிறது.',
        si: 'ඉහළ Timeframe ව්‍යුහය සමඟ ගැලපේ.',
      },
    });
  }

  // Rule 6: Risk to Reward & 1R Targets (Skill #07, #24)
  if (input.rewardToRisk < 1.5) {
    score -= 16;
    checks.push({
      id: 'rr_expectancy',
      skillNumber: 7,
      status: 'WARN',
      label: {
        en: 'Risk to Reward Below 1.5:1 (Skill #07)',
        ta: 'குறைந்த R:R விகிதம் (Skill #07)',
        si: 'Risk to Reward Below 1.5:1',
      },
      reason: {
        en: `${input.rewardToRisk.toFixed(1)}:1 R:R is weak—wait for better pullback entry toward 2:1+ liquidity targets.`,
        ta: `${input.rewardToRisk.toFixed(1)}:1 விகிதம் குறைவு; குறைந்தது 2:1 இலக்கு கிடைக்கும் இடத்திற்காகக் காத்திருங்கள்.`,
        si: `වත්මන් ${input.rewardToRisk.toFixed(1)}:1 අනුපාතය 1.5:1 ට වඩා අඩුය.`,
      },
    });
  } else {
    checks.push({
      id: 'rr_expectancy',
      skillNumber: 24,
      status: 'PASS',
      label: {
        en: 'Positive R:R & 1R Targets (Skills #07, #24)',
        ta: 'சிறந்த R:R & 1R இலக்குகள் (Skills #07, #24)',
        si: 'Positive R:R & 1R Targets',
      },
      reason: {
        en: `${input.rewardToRisk.toFixed(1)}:1 R:R allows booking partials at +1R and sliding Stop to Break Even (#28).`,
        ta: `${input.rewardToRisk.toFixed(1)}:1 இலக்கு +1R-இல் Partial & Break Even (#28) அமைக்க உதவும்.`,
        si: `${input.rewardToRisk.toFixed(1)}:1 අනුපාතය +1R පසුව Break Even සඳහා සුදුසුය.`,
      },
    });
  }

  // Rule 7: Knowing When Not to Trade / News Blackout & Fee Edge (Skill #46, #58)
  if (input.hasMacroNewsWithin30m) {
    score -= 15;
    checks.push({
      id: 'macro_blackout',
      skillNumber: 46,
      status: 'WARN',
      label: {
        en: 'Knowing When Not to Trade — Macro Event (Skill #46)',
        ta: 'செய்தி நேரத் தவிர்ப்பு (Skill #46)',
        si: 'Macro News Window Caution',
      },
      reason: {
        en: 'High-impact news within 30 minutes—protect funded/paper drawdown by sitting flat.',
        ta: 'அடுத்த 30 நிமிடத்தில் பெரிய செய்தி உள்ளதால் இருபுற Wick அபாயத்தைத் தவிர்க்கவும்.',
        si: 'මිනිත්තු 30ක් ඇතුළත විශාල පුවත් ඇති බැවින් අවදානම් වැඩිය.',
      },
    });
  }

  if (!input.spreadAndFeeVerified) {
    score -= 10;
    checks.push({
      id: 'fee_edge',
      skillNumber: 6,
      status: 'WARN',
      label: {
        en: 'Take Profit Fee Clearance Unchecked (Skill #06)',
        ta: 'TP கட்டணச் சோதனை நிலுவையில் (Skill #06)',
        si: 'Fee Clearance Unchecked',
      },
      reason: {
        en: 'Confirm TP1 clears at least 3x round-trip fees/spread before simulating.',
        ta: 'TP1 குறைந்தது 3 மடங்கு கட்டணத்தைத் தாண்டுகிறதா என உறுதி செய்யவும்.',
        si: 'TP1 ගනුදෙනු ගාස්තුව මෙන් 3 ගුණයකට වඩා වැඩි බව තහවුරු කරන්න.',
      },
    });
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  const verdict: EducationalSetupEvaluation['verdict'] =
    hardBlock || clampedScore < 55
      ? 'NO_TRADE_STAND_DOWN'
      : clampedScore < 80
      ? 'CAUTION_REFINE_PLAN'
      : 'READY_FOR_PAPER_STUDY';

  const highlightedSkillNumbers = Array.from(new Set(checks.map((c) => c.skillNumber)));

  return {
    track: input.track,
    score: clampedScore,
    verdict,
    checks,
    highlightedSkillNumbers,
  };
}

export interface SmartSkillsProgressState {
  masteredSkillIds: string[];
  lastTrack: 'SPOT_PAPER' | 'FUTURES_PAPER';
  lastUpdatedAt: string;
}

export const SMART_SKILLS_STORAGE_KEY = 'auvyq_academy_smart_skills_v1';

const DEFAULT_PROGRESS: SmartSkillsProgressState = {
  masteredSkillIds: [],
  lastTrack: 'SPOT_PAPER',
  lastUpdatedAt: '',
};

export function loadSmartSkillsProgress(): SmartSkillsProgressState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_PROGRESS };
    }
    const raw = window.localStorage.getItem(SMART_SKILLS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const parsed = JSON.parse(raw);
    return {
      masteredSkillIds: Array.isArray(parsed?.masteredSkillIds)
        ? parsed.masteredSkillIds.filter((id: unknown): id is string => typeof id === 'string')
        : [],
      lastTrack: parsed?.lastTrack === 'FUTURES_PAPER' ? 'FUTURES_PAPER' : 'SPOT_PAPER',
      lastUpdatedAt: typeof parsed?.lastUpdatedAt === 'string' ? parsed.lastUpdatedAt : '',
    };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveSmartSkillsProgress(state: SmartSkillsProgressState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(SMART_SKILLS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function filterSmartSkills(
  skills: SmartTradingSkill[],
  options: {
    domain?: SmartSkillDomain | 'ALL';
    query?: string;
    language?: Language;
  }
): SmartTradingSkill[] {
  const q = (options.query || '').trim().toLowerCase();
  const lang = options.language || 'en';
  return skills.filter((item) => {
    if (options.domain && options.domain !== 'ALL' && item.domain !== options.domain) {
      return false;
    }
    if (!q) return true;
    const title = pickLocalizedText(item.title, lang).toLowerCase();
    const enTitle = item.title.en.toLowerCase();
    const exp = pickLocalizedText(item.explanation, lang).toLowerCase();
    const ex = pickLocalizedText(item.example, lang).toLowerCase();
    const num = String(item.number).padStart(2, '0');
    return (
      num.includes(q) ||
      title.includes(q) ||
      enTitle.includes(q) ||
      exp.includes(q) ||
      ex.includes(q) ||
      item.formulaOrCheck.toLowerCase().includes(q)
    );
  });
}
