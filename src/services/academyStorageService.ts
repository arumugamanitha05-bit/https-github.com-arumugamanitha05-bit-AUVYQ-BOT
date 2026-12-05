import { StrategyType } from '../types/trading';
import { Language } from './languageService';

export type AcademyNoteCategory =
  | 'FUTURES'
  | 'SPOT'
  | 'MT5'
  | 'BINARY'
  | 'RISK'
  | 'GENERAL';

export type AcademyUploadKind = 'DOCUMENT' | 'CHART_IMAGE' | 'VIDEO' | 'RULE_NOTE';

export interface AcademyStudyItem {
  id: string;
  title: string;
  kind: AcademyUploadKind;
  category: AcademyNoteCategory;
  fileName?: string;
  mimeType?: string;
  sizeBytes: number;
  textContent?: string;
  dataUrl?: string;
  blobId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AcademyTutorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  source?: string;
  followUpPrompts?: string[];
  isError?: boolean;
}

export interface AcademyChecklistState {
  checkedIds: string[];
  lastResetAt: string;
}

export interface PatternCandle {
  open: number;
  high: number;
  low: number;
  close: number;
  label?: string;
}

export interface ChartPatternLesson {
  id: string;
  name: Record<Language, string>;
  bias: 'BULLISH' | 'BEARISH';
  timeframe: string;
  reliability: string;
  summary: Record<Language, string>;
  entryRule: Record<Language, string>;
  stopLossRule: Record<Language, string>;
  takeProfitPlan: Record<Language, string>;
  commonTrap: Record<Language, string>;
  candles: PatternCandle[];
  entryLevel: number;
  stopLossLevel: number;
  tp1Level: number;
  tp2Level: number;
  tp3Level: number;
  recommendedStrategy: StrategyType;
}

const UPLOADS_STORAGE_KEY = 'auvyq_academy_uploads_v1';
const CHAT_STORAGE_KEY = 'auvyq_academy_tutor_chat_v1';
const CHECKLIST_STORAGE_KEY = 'auvyq_academy_checklist_v1';

export const MAX_SINGLE_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per file (PDF, Video, Image)
export const MAX_TOTAL_VAULT_BYTES = 250 * 1024 * 1024; // 250 MB IndexedDB Study Vault cap

function hasStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function estimateVaultBytes(items: AcademyStudyItem[]): number {
  return items.reduce((sum, item) => {
    const dataLen = item.dataUrl ? item.dataUrl.length : 0;
    const textLen = item.textContent ? item.textContent.length : 0;
    return sum + Math.max(item.sizeBytes || 0, dataLen + textLen);
  }, 0);
}

export function loadAcademyStudyItems(): AcademyStudyItem[] {
  if (!hasStorage()) return [];
  try {
    const raw = window.localStorage.getItem(UPLOADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AcademyStudyItem =>
        Boolean(item && typeof item.id === 'string' && typeof item.title === 'string')
    );
  } catch {
    return [];
  }
}

export function saveAcademyStudyItems(items: AcademyStudyItem[]): {
  ok: boolean;
  error?: string;
} {
  if (!hasStorage()) return { ok: true };
  try {
    window.localStorage.setItem(UPLOADS_STORAGE_KEY, JSON.stringify(items));
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Browser storage quota reached. Please remove older files before uploading larger assets.',
    };
  }
}

export function addAcademyStudyItem(
  existing: AcademyStudyItem[],
  draft: Omit<AcademyStudyItem, 'id' | 'createdAt' | 'updatedAt'>
): { ok: boolean; items: AcademyStudyItem[]; item?: AcademyStudyItem; error?: string } {
  if (draft.sizeBytes > MAX_SINGLE_FILE_BYTES) {
    return {
      ok: false,
      items: existing,
      error: `File exceeds the ${Math.round(MAX_SINGLE_FILE_BYTES / (1024 * 1024))} MB vault limit.`,
    };
  }
  const projectedTotal = estimateVaultBytes(existing) + (draft.dataUrl?.length || draft.textContent?.length || draft.sizeBytes);
  if (projectedTotal > MAX_TOTAL_VAULT_BYTES) {
    return {
      ok: false,
      items: existing,
      error: 'Study Vault storage limit (250 MB) reached. Delete old files to add more.',
    };
  }

  const now = new Date().toISOString();
  const newItem: AcademyStudyItem = {
    ...draft,
    id: `study_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: now,
    updatedAt: now,
  };
  const next = [newItem, ...existing];
  const saved = saveAcademyStudyItems(next);
  if (!saved.ok) {
    return { ok: false, items: existing, error: saved.error };
  }
  return { ok: true, items: next, item: newItem };
}

export function deleteAcademyStudyItem(
  existing: AcademyStudyItem[],
  id: string
): AcademyStudyItem[] {
  const next = existing.filter((item) => item.id !== id);
  saveAcademyStudyItems(next);
  return next;
}

export function loadAcademyTutorMessages(): AcademyTutorMessage[] {
  if (!hasStorage()) return [];
  try {
    const raw = window.localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-30) : [];
  } catch {
    return [];
  }
}

export function saveAcademyTutorMessages(messages: AcademyTutorMessage[]): void {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-30)));
  } catch {
    // Non-fatal
  }
}

export function clearAcademyTutorMessages(): void {
  if (!hasStorage()) return;
  try {
    window.localStorage.removeItem(CHAT_STORAGE_KEY);
  } catch {
    // Non-fatal
  }
}

export function loadAcademyChecklist(): AcademyChecklistState {
  if (!hasStorage()) {
    return { checkedIds: [], lastResetAt: new Date().toISOString() };
  }
  try {
    const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (!raw) return { checkedIds: [], lastResetAt: new Date().toISOString() };
    const parsed = JSON.parse(raw);
    return {
      checkedIds: Array.isArray(parsed?.checkedIds) ? parsed.checkedIds : [],
      lastResetAt: typeof parsed?.lastResetAt === 'string' ? parsed.lastResetAt : new Date().toISOString(),
    };
  } catch {
    return { checkedIds: [], lastResetAt: new Date().toISOString() };
  }
}

export function saveAcademyChecklist(state: AcademyChecklistState): void {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Non-fatal
  }
}

export const PRE_TRADE_CHECKLIST_ITEMS: Array<{
  id: string;
  title: Record<Language, string>;
  detail: Record<Language, string>;
}> = [
  {
    id: 'trend_align',
    title: {
      en: 'Higher Timeframe Trend & Support/Resistance Verified',
      ta: 'பெரிய Timeframe Trend & Support/Resistance சரிபார்க்கப்பட்டதா?',
      si: 'ඉහළ Timeframe ප්‍රවණතාව සහ Support/Resistance පරීක්ෂා කළාද?',
    },
    detail: {
      en: 'Confirm 1H/4H direction before taking a 5m/15m entry.',
      ta: '5m/15m entry எடுப்பதற்கு முன் 1H/4H திசையை உறுதி செய்யவும்.',
      si: '5m/15m ඇතුළුවීමට පෙර 1H/4H දිශාව තහවුරු කරන්න.',
    },
  },
  {
    id: 'risk_cap',
    title: {
      en: 'Risk Per Trade Capped at 1%–2% of Capital',
      ta: 'ஒரு வர்த்தகத்தில் 1%–2% மட்டுமே ரிஸ்க் வைக்கப்பட்டுள்ளதா?',
      si: 'එක් ගනුදෙනුවක අවදානම ප්‍රාග්ධනයෙන් 1%–2% ට සීමා කර තිබේද?',
    },
    detail: {
      en: 'Never raise lot size or leverage after a previous losing trade.',
      ta: 'முந்தைய Loss-ஐ ஈடுகட்ட Lot Size அல்லது Leverage-ஐ உயர்த்த வேண்டாம்.',
      si: 'පෙර පාඩුව පියවීමට Lot Size හෝ Leverage වැඩි නොකරන්න.',
    },
  },
  {
    id: 'sl_before_entry',
    title: {
      en: 'Exact Stop-Loss Price Calculated Before Clicking Buy/Sell',
      ta: 'Buy/Sell அழுத்தும் முன் Stop-Loss விலை நிர்ணயிக்கப்பட்டதா?',
      si: 'Buy/Sell ක්ලික් කිරීමට පෙර Stop-Loss මිල ගණනය කළාද?',
    },
    detail: {
      en: 'If SL is not set, a small dip can wipe out multiple prior wins.',
      ta: 'Stop-Loss இல்லாவிட்டால் ஒரு சிறிய சரிவு பல Win-களை அழித்துவிடும்.',
      si: 'Stop-Loss නොමැති නම් කුඩා පහත වැටීමකින් පෙර ලාභ සියල්ල නැති විය හැක.',
    },
  },
  {
    id: 'tp1_breakeven',
    title: {
      en: 'TP1, TP2, TP3 & Breakeven SL Lock Active',
      ta: 'TP1, TP2, TP3 & Breakeven SL Lock அமைக்கப்பட்டுள்ளதா?',
      si: 'TP1, TP2, TP3 සහ Breakeven SL Lock සක්‍රීයද?',
    },
    detail: {
      en: 'Take 40% profit at TP1 and move Stop-Loss to entry so profit never turns into loss.',
      ta: 'TP1-இல் 40% லாபம் எடுத்து SL-ஐ Entry-க்கு நகர்த்தினால் Start Profit -> End Loss ஆகாது.',
      si: 'TP1 හිදී 40% ලාභ ලබා SL Entry වෙත ගෙන යාමෙන් ලාභය පාඩුවකට හැරීම වළක්වයි.',
    },
  },
  {
    id: 'news_check',
    title: {
      en: 'No High-Impact Macro / CPI / FOMC News Spike Within 30 Min',
      ta: 'அடுத்த 30 நிமிடத்தில் பெரிய News Spike (CPI/FOMC) இல்லையா?',
      si: 'මිනිත්තු 30ක් ඇතුළත විශාල පුවත් බලපෑමක් (CPI/FOMC) නොමැතිද?',
    },
    detail: {
      en: 'Check the News Study tab before opening tight-stop scalps or binary options.',
      ta: 'நெருக்கமான SL அல்லது Binary trades-க்கு முன் News Study பகுதியை பார்க்கவும்.',
      si: 'Binary හෝ Scalping ගනුදෙනු වලට පෙර News Study පරීක්ෂා කරන්න.',
    },
  },
  {
    id: 'daily_limit',
    title: {
      en: 'Daily Loss Limit & Calm Mindset Confirmed',
      ta: 'தினசரி நஷ்ட வரம்பு (Max 3 Losses) தாண்டவில்லையா?',
      si: 'දෛනික පාඩු සීමාව ඉක්මවා නැති අතර සන්සුන් මනසකින් සිටීද?',
    },
    detail: {
      en: 'Stop trading immediately if you hit 3 losses in a day or feel urge for revenge trading.',
      ta: 'ஒரு நாளில் 3 Loss வந்தால் உடனே நிறுத்தவும்; கோபத்தில் Trade செய்ய வேண்டாம்.',
      si: 'දිනකට පාඩු 3ක් වූ විගස නවත්වන්න; පළිගැනීමේ වෙළඳාමෙන් වළකින්න.',
    },
  },
];

export const CHART_PATTERNS_LIBRARY: ChartPatternLesson[] = [
  {
    id: 'bullish_engulfing',
    name: {
      en: 'Bullish Engulfing at Support',
      ta: 'Bullish Engulfing (Support-இல் திரும்பும் சிக்னல்)',
      si: 'Bullish Engulfing (Support මත හැරවුම් සංඥාව)',
    },
    bias: 'BULLISH',
    timeframe: '15m / 1H / 4H',
    reliability: 'High when at key support + RSI < 40',
    summary: {
      en: 'A large green candle completely swallows the prior red candle body at a support zone, proving buyers absorbed selling pressure.',
      ta: 'Support பகுதியில் ஒரு பெரிய பச்சை மெழுகுவர்த்தி (Green Candle) முந்தைய சிவப்பு மெழுகுவர்த்தியை முழுமையாக மூடும்போது, வாங்குபவர்கள் (Buyers) வலுவாக உள்ளே வருகிறார்கள் என்று அர்த்தம்.',
      si: 'Support කලාපයක විශාල කොළ ඉටිපන්දමක් පෙර රතු ඉටිපන්දම සම්පූර්ණයෙන්ම ආවරණය කිරීම ගැනුම්කරුවන්ගේ ශක්තිය පෙන්වයි.',
    },
    entryRule: {
      en: 'Enter Long on close of the engulfing green candle or 25% pullback into its body.',
      ta: 'பச்சை Engulfing Candle முடிந்தவுடன் அல்லது அதன் 25% கீழ் Re-test-இல் Long entry எடுக்கலாம்.',
      si: 'කොළ Engulfing ඉටිපන්දම වැසුණු පසු හෝ 25% pullback එකකදී Long ඇතුළු වන්න.',
    },
    stopLossRule: {
      en: 'Place Stop-Loss just below the lowest wick of the 2-candle pattern.',
      ta: 'இரண்டு மெழுகுவர்த்திகளின் மிகக் குறைந்த Wick-க்கு சற்று கீழே Stop-Loss வைக்கவும்.',
      si: 'ඉටිපන්දම් දෙකෙහිම පහළම Wick එකට මදක් පහළින් Stop-Loss තබන්න.',
    },
    takeProfitPlan: {
      en: 'TP1 at +1.2% (close 40%, move SL to entry) · TP2 at +2.4% · TP3 at +4.0% resistance.',
      ta: 'TP1: +1.2% (40% மூடி SL-ஐ Entry-க்கு நகர்த்தவும்) · TP2: +2.4% · TP3: +4.0%.',
      si: 'TP1: +1.2% (40% වසා SL Entry වෙත ගෙන යන්න) · TP2: +2.4% · TP3: +4.0%.',
    },
    commonTrap: {
      en: 'Entering mid-range far above support or right before red macro news.',
      ta: 'Support இல்லாத நடு விலையில் அல்லது பெரிய News-க்கு முன் நுழைவது ஆபத்து.',
      si: 'Support නොමැති මැද මිලකදී හෝ විශාල පුවත් වලට පෙර ඇතුළුවීමෙන් වළකින්න.',
    },
    candles: [
      { open: 68, high: 71, low: 61, close: 62 },
      { open: 62, high: 64, low: 54, close: 55 },
      { open: 55, high: 57, low: 46, close: 47 },
      { open: 47, high: 50, low: 40, close: 42 },
      { open: 41, high: 56, low: 39, close: 54, label: 'Engulf' },
      { open: 54, high: 66, low: 52, close: 64 },
      { open: 64, high: 76, low: 61, close: 73 },
      { open: 73, high: 84, low: 70, close: 82 },
    ],
    entryLevel: 54,
    stopLossLevel: 38,
    tp1Level: 66,
    tp2Level: 76,
    tp3Level: 86,
    recommendedStrategy: 'REAL_SMART_CONFLUENCE',
  },
  {
    id: 'hammer_rejection',
    name: {
      en: 'Hammer / Liquidity Pin Bar',
      ta: 'Hammer / கீழ் Wick நிராகரிப்பு (Pin Bar)',
      si: 'Hammer / පහළ Wick ප්‍රතික්ෂේප කිරීම',
    },
    bias: 'BULLISH',
    timeframe: '5m / 15m / 1H',
    reliability: 'Strongest after a stop-hunt sweep below support',
    summary: {
      en: 'Price dips sharply below support to trigger weak stop-losses, then snaps back up before candle close, leaving a long lower wick (2x+ body size).',
      ta: 'விலை கீழே சென்று Stop-Loss-களை அடித்துவிட்டு உடனே மேலே திரும்புவதால் நீண்ட கீழ் Wick உருவாகிறது. இது Buyers உள்ளே நுழைந்ததைக் காட்டும்.',
      si: 'මිල පහතට ගොස් ඉක්මනින් ඉහළට පැමිණීමෙන් දිගු පහළ Wick එකක් සාදයි. මෙය ගැනුම්කරුවන්ගේ ආරක්ෂාව පෙන්වයි.',
    },
    entryRule: {
      en: 'Enter once the next candle breaks above the Hammer candle high with volume.',
      ta: 'Hammer Candle-இன் உச்சத்தை அடுத்த Candle கடக்கும்போது Entry எடுக்கவும்.',
      si: 'ඊළඟ ඉටිපන්දම Hammer ඉහළ මට්ටම ඉක්මවන විට ඇතුළු වන්න.',
    },
    stopLossRule: {
      en: 'Set Stop-Loss safely below the Hammer lower wick tip.',
      ta: 'Hammer-இன் கீழ் Wick முனைக்கு கீழே Stop-Loss வைக்கவும்.',
      si: 'Hammer පහළ Wick අගට පහළින් Stop-Loss සකසන්න.',
    },
    takeProfitPlan: {
      en: 'TP1 +1.0% (Breakeven Lock) · TP2 +2.2% · TP3 +3.5%.',
      ta: 'TP1: +1.0% (SL -> Entry Lock) · TP2: +2.2% · TP3: +3.5%.',
      si: 'TP1: +1.0% (SL Entry වෙත) · TP2: +2.2% · TP3: +3.5%.',
    },
    commonTrap: {
      en: 'Mistaking a Hammer in a steep crashing market without waiting for the next green confirmation candle.',
      ta: 'அடுத்த பச்சை உறுதி Candle வராமல் வீழ்ச்சி நடுவே அவசரப்பட்டு வாங்குவது தவறு.',
      si: 'ඊළඟ කොළ ඉටිපන්දම තහවුරු වන තෙක් නොසිට හදිසියේ ඇතුළු නොවන්න.',
    },
    candles: [
      { open: 72, high: 74, low: 63, close: 64 },
      { open: 64, high: 65, low: 54, close: 55 },
      { open: 55, high: 57, low: 46, close: 48 },
      { open: 48, high: 54, low: 30, close: 52, label: 'Hammer' },
      { open: 52, high: 63, low: 50, close: 61 },
      { open: 61, high: 70, low: 58, close: 68 },
      { open: 68, high: 79, low: 65, close: 77 },
      { open: 77, high: 86, low: 74, close: 84 },
    ],
    entryLevel: 55,
    stopLossLevel: 29,
    tp1Level: 66,
    tp2Level: 76,
    tp3Level: 86,
    recommendedStrategy: 'SCALP',
  },
  {
    id: 'morning_star',
    name: {
      en: 'Morning Star (3-Candle Reversal)',
      ta: 'Morning Star (3-மெழுகுவர்த்தி திருப்பம்)',
      si: 'Morning Star (ඉටිපන්දම් 3 හැරවුම)',
    },
    bias: 'BULLISH',
    timeframe: '1H / 4H / 1D',
    reliability: 'High institutional swing setup',
    summary: {
      en: 'A 3-candle sequence: heavy red candle, small indecision star/doji showing seller exhaustion, then strong green candle closing above midpoint of candle 1.',
      ta: 'முதலில் பெரிய சிவப்பு Candle, நடுவில் சிறிய Doji (விற்பனை சக்தி குறைவு), மூன்றாவதாக வலுவான பச்சை Candle உருவாகும்போது Uptrend தொடங்கும்.',
      si: 'රතු ඉටිපන්දමකට පසු කුඩා Doji ඉටිපන්දමක් සහ ශක්තිමත් කොළ ඉටිපන්දමක් මගින් ප්‍රවණතා හැරවුමක් පෙන්වයි.',
    },
    entryRule: {
      en: 'Enter after the 3rd green candle closes above the 1st red candle midpoint.',
      ta: '3-வது பச்சை Candle முதல் சிவப்பு Candle-இன் பாதிக்கு மேல் முடிந்ததும் நுழையவும்.',
      si: 'තෙවන කොළ ඉටිපන්දම පළමු රතු ඉටිපන්දමේ මැදට ඉහළින් වැසුණු පසු ඇතුළු වන්න.',
    },
    stopLossRule: {
      en: 'Below the low of the middle Doji/Star candle.',
      ta: 'நடுவில் உள்ள சிறிய Star Candle-இன் கீழ் புள்ளிக்கு கீழே Stop-Loss வைக்கவும்.',
      si: 'මැද Star ඉටිපන්දමේ අවම මට්ටමට පහළින් Stop-Loss තබන්න.',
    },
    takeProfitPlan: {
      en: 'TP1 +1.5% · TP2 +3.0% · TP3 +5.0% with trailing profit lock.',
      ta: 'TP1: +1.5% · TP2: +3.0% · TP3: +5.0% Trailing Profit உடன்.',
      si: 'TP1: +1.5% · TP2: +3.0% · TP3: +5.0% Trailing Profit සමඟ.',
    },
    commonTrap: {
      en: 'Entering on the tiny middle Doji before the 3rd green candle confirms.',
      ta: 'நடு Doji-யிலேயே 3-வது பச்சை Candle வராமல் முன்கூட்டியே Entry எடுப்பது.',
      si: 'තෙවන කොළ ඉටිපන්දම තහවුරු වීමට පෙර මැද Doji මත ඇතුළුවීම.',
    },
    candles: [
      { open: 78, high: 80, low: 66, close: 67 },
      { open: 67, high: 68, low: 48, close: 49 },
      { open: 47, high: 50, low: 42, close: 46, label: 'Star' },
      { open: 47, high: 64, low: 46, close: 62 },
      { open: 62, high: 71, low: 59, close: 69 },
      { open: 69, high: 78, low: 66, close: 75 },
      { open: 75, high: 85, low: 72, close: 83 },
      { open: 83, high: 90, low: 80, close: 88 },
    ],
    entryLevel: 62,
    stopLossLevel: 41,
    tp1Level: 72,
    tp2Level: 82,
    tp3Level: 90,
    recommendedStrategy: 'MACD_CROSS',
  },
  {
    id: 'double_bottom',
    name: {
      en: 'Double Bottom (W Breakout)',
      ta: 'Double Bottom (W வடிவ Breakout)',
      si: 'Double Bottom (W හැඩැති Breakout)',
    },
    bias: 'BULLISH',
    timeframe: '15m / 1H / 4H',
    reliability: 'High after neckline breakout & retest',
    summary: {
      en: 'Price tests the same floor twice without breaking down, forming a W shape. Breaking the middle peak (neckline) launches trend continuation.',
      ta: 'விலை ஒரே Support தளத்தை இரண்டு முறை தொட்டு உடையாமல் திரும்பி நடு Neckline-ஐ உடைக்கும்போது W Pattern உறுதியாகும்.',
      si: 'මිල එකම Support මට්ටම දෙවරක් පරීක්ෂා කර මැද Neckline බිඳ දැමීමෙන් ඉහළ යාම තහවුරු වේ.',
    },
    entryRule: {
      en: 'Enter on candle close above the Neckline or on clean retest of Neckline.',
      ta: 'நடு Neckline-க்கு மேல் Candle முடிந்தவுடன் அல்லது Retest-இல் Buy செய்யவும்.',
      si: 'Neckline එකට ඉහළින් වැසුණු විට හෝ Retest එකේදී ඇතුළු වන්න.',
    },
    stopLossRule: {
      en: 'Below the second bottom swing low (or slightly below Neckline for tight retest).',
      ta: 'இரண்டாவது Bottom-க்கு கீழே Stop-Loss வைக்கவும்.',
      si: 'දෙවන පහළ මට්ටමට පහළින් Stop-Loss තබන්න.',
    },
    takeProfitPlan: {
      en: 'TP1 at +1.4% (Breakeven Lock) · TP2 at +2.8% · TP3 at full W-height projection.',
      ta: 'TP1: +1.4% · TP2: +2.8% · TP3: W உயர இலக்கு.',
      si: 'TP1: +1.4% · TP2: +2.8% · TP3: සම්පූර්ණ W උස ඉලක්කය.',
    },
    commonTrap: {
      en: 'Buying blindly while price is still falling toward the 2nd bottom before bounce.',
      ta: '2-வது Bottom திரும்பும் முன் கீழே விழும்போதே வாங்குவது ஆபத்து.',
      si: 'දෙවන පහළ මට්ටම හැරීමට පෙර වැටෙන විටම මිලදී ගැනීම.',
    },
    candles: [
      { open: 76, high: 78, low: 60, close: 62 },
      { open: 62, high: 63, low: 41, close: 44, label: 'Low 1' },
      { open: 44, high: 66, low: 43, close: 63, label: 'Neck' },
      { open: 63, high: 64, low: 43, close: 46, label: 'Low 2' },
      { open: 46, high: 65, low: 45, close: 62 },
      { open: 62, high: 73, low: 60, close: 71, label: 'Break' },
      { open: 71, high: 80, low: 68, close: 78 },
      { open: 78, high: 88, low: 75, close: 86 },
    ],
    entryLevel: 66,
    stopLossLevel: 42,
    tp1Level: 74,
    tp2Level: 82,
    tp3Level: 89,
    recommendedStrategy: 'FUTURES_GRID',
  },
  {
    id: 'head_and_shoulders',
    name: {
      en: 'Head & Shoulders (Bearish Short)',
      ta: 'Head & Shoulders (கீழ்நோக்கிய Short சிக்னல்)',
      si: 'Head & Shoulders (පහත වැටෙන Short සංඥාව)',
    },
    bias: 'BEARISH',
    timeframe: '15m / 1H / 4H',
    reliability: 'Classic trend-top reversal for Futures SHORT',
    summary: {
      en: 'Three peaks where the middle peak (Head) is highest and the right shoulder fails to make a higher high, signaling buyer exhaustion before neckline breakdown.',
      ta: 'நடு உச்சி (Head) உயரமாகவும் வலது தோள் (Right Shoulder) தாழ்வாகவும் இருந்து Neckline உடைந்தால் Futures SHORT அல்லது Spot Exit எடுக்க வேண்டும்.',
      si: 'මැද මුදුන උසම වී දකුණු උරහිස පහළින් සෑදී Neckline බිඳ වැටීම පහත වැටීමේ සංඥාවකි.',
    },
    entryRule: {
      en: 'Open Futures SHORT (Isolated 2x–5x) when price closes decisively below Neckline.',
      ta: 'Neckline-க்கு கீழே Candle முடிந்ததும் Isolated Futures SHORT எடுக்கவும்.',
      si: 'Neckline එකට පහළින් වැසුණු පසු Isolated Futures SHORT විවෘත කරන්න.',
    },
    stopLossRule: {
      en: 'Place Stop-Loss strictly above the Right Shoulder high.',
      ta: 'வலது தோள் (Right Shoulder) உச்சிக்கு மேல் Stop-Loss கட்டாயம் வைக்கவும்.',
      si: 'දකුණු උරහිසේ ඉහළම මට්ටමට ඉහළින් Stop-Loss තබන්න.',
    },
    takeProfitPlan: {
      en: 'TP1 -1.2% (Move SL to entry) · TP2 -2.5% · TP3 -4.2%.',
      ta: 'TP1: -1.2% (SL -> Entry) · TP2: -2.5% · TP3: -4.2%.',
      si: 'TP1: -1.2% (SL Entry වෙත) · TP2: -2.5% · TP3: -4.2%.',
    },
    commonTrap: {
      en: 'Shorting before the neckline actually breaks — strong uptrends often squeeze early shorts.',
      ta: 'Neckline உடையும் முன் Short எடுத்தால் விலைகள் மேலே ஏறி SL அடித்துவிடும்.',
      si: 'Neckline බිඳීමට පෙර Short නොකරන්න.',
    },
    candles: [
      { open: 45, high: 64, low: 44, close: 62, label: 'L-Sh' },
      { open: 62, high: 63, low: 50, close: 52 },
      { open: 52, high: 86, low: 51, close: 82, label: 'Head' },
      { open: 82, high: 83, low: 52, close: 54 },
      { open: 54, high: 70, low: 53, close: 67, label: 'R-Sh' },
      { open: 67, high: 68, low: 49, close: 50, label: 'Break' },
      { open: 50, high: 52, low: 36, close: 38 },
      { open: 38, high: 40, low: 26, close: 28 },
    ],
    entryLevel: 51,
    stopLossLevel: 71,
    tp1Level: 42,
    tp2Level: 34,
    tp3Level: 26,
    recommendedStrategy: 'FUTURES_GRID',
  },
  {
    id: 'fvg_liquidity_sweep',
    name: {
      en: 'Liquidity Sweep + Fair Value Gap (SMC)',
      ta: 'Liquidity Sweep + Fair Value Gap (Smart Money)',
      si: 'Liquidity Sweep + Fair Value Gap (Smart Money)',
    },
    bias: 'BULLISH',
    timeframe: '5m / 15m / 1H',
    reliability: 'Institutional orderflow continuation setup',
    summary: {
      en: 'Smart money sweeps stop-losses below an equal low, then explodes upward leaving a 3-candle Fair Value Gap (imbalance). Entry is on pullback into the FVG.',
      ta: 'முதலில் Stop-Loss-களை அடித்துவிட்டு (Liquidity Sweep) வேகமாக மேலே ஏறி 3-Candle இடைவெளி (FVG) உருவாக்கும். விலை அந்த FVG-க்குள் திரும்பி வரும்போது சிறந்த Entry கிடைக்கும்.',
      si: 'පහළ Stop-Loss ලබාගෙන වේගයෙන් ඉහළ යාමෙන් සෑදෙන Fair Value Gap (FVG) කලාපයට මිල ආපසු පැමිණි විට ඇතුළු වේ.',
    },
    entryRule: {
      en: 'Place Limit Buy inside the FVG zone once displacement candle confirms break of structure.',
      ta: 'வேகமான பச்சை Candle உருவான பின் FVG இடைவெளியில் Limit Buy வைக்கவும்.',
      si: 'FVG කලාපය තුළට මිල පැමිණි විට Limit Buy සකසන්න.',
    },
    stopLossRule: {
      en: 'Below the swept swing low wick.',
      ta: 'Sweep செய்யப்பட்ட கீழ் Wick-க்கு கீழே Stop-Loss வைக்கவும்.',
      si: 'Sweep කළ පහළ Wick එකට පහළින් Stop-Loss තබන්න.',
    },
    takeProfitPlan: {
      en: 'TP1 +1.5% (Lock Breakeven) · TP2 +3.0% · TP3 Previous High Liquidity.',
      ta: 'TP1: +1.5% (SL -> Entry) · TP2: +3.0% · TP3: முந்தைய உச்சி Liquidity.',
      si: 'TP1: +1.5% (SL Entry වෙත) · TP2: +3.0% · TP3: පෙර ඉහළ Liquidity.',
    },
    commonTrap: {
      en: 'Chasing the big green displacement candle at the top instead of waiting for the FVG pullback.',
      ta: 'பெரிய பச்சை Candle உச்சத்தில் அவசரப்பட்டு வாங்காமல் FVG திரும்பும் வரை காத்திருக்கவும்.',
      si: 'ඉහළම මිලේදී හඹා නොයා FVG pullback එක එන තෙක් රැඳී සිටින්න.',
    },
    candles: [
      { open: 60, high: 62, low: 48, close: 50 },
      { open: 50, high: 52, low: 47, close: 49 },
      { open: 49, high: 53, low: 34, close: 51, label: 'Sweep' },
      { open: 51, high: 75, low: 50, close: 73, label: 'FVG' },
      { open: 73, high: 76, low: 59, close: 62, label: 'Retest' },
      { open: 62, high: 78, low: 61, close: 76 },
      { open: 76, high: 86, low: 73, close: 84 },
      { open: 84, high: 91, low: 81, close: 89 },
    ],
    entryLevel: 60,
    stopLossLevel: 33,
    tp1Level: 72,
    tp2Level: 82,
    tp3Level: 90,
    recommendedStrategy: 'REAL_SMART_CONFLUENCE',
  },
];
