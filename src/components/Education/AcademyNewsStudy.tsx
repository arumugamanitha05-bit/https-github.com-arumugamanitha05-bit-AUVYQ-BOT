import React, { useMemo, useState } from 'react';
import {
  Newspaper,
  TrendingUp,
  TrendingDown,
  Minus,
  RefreshCw,
  MessageSquare,
  Zap,
  AlertTriangle,
  BookOpen,
} from 'lucide-react';
import { AiBotDraft, CryptoNewsItem, Mode, NewsSentiment } from '../../types/trading';
import { Language } from '../../services/languageService';

interface AcademyNewsStudyProps {
  language: Language;
  mode: Mode;
  news: CryptoNewsItem[];
  isRefreshingNews?: boolean;
  onRefreshNews?: () => void;
  onAskTutor: (prompt: string) => void;
  onDeploySetup?: (draft: AiBotDraft) => void;
}

export const AcademyNewsStudy: React.FC<AcademyNewsStudyProps> = ({
  language,
  mode,
  news,
  isRefreshingNews = false,
  onRefreshNews,
  onAskTutor,
  onDeploySetup,
}) => {
  const [sentimentFilter, setSentimentFilter] = useState<'ALL' | NewsSentiment>('ALL');
  const [impactFilter, setImpactFilter] = useState<'ALL' | 'HIGH' | 'MEDIUM'>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(news[0]?.id ?? null);

  const filteredNews = useMemo(() => {
    return news.filter((item) => {
      if (sentimentFilter !== 'ALL' && item.sentiment !== sentimentFilter) return false;
      if (impactFilter !== 'ALL' && item.impact !== impactFilter) return false;
      return true;
    });
  }, [news, sentimentFilter, impactFilter]);

  const activeItem =
    filteredNews.find((item) => item.id === selectedId) || filteredNews[0] || null;

  const pickHeadline = (item: CryptoNewsItem) => {
    if (language === 'ta' && item.titleTa) return item.titleTa;
    if (language === 'si' && item.titleSi) return item.titleSi;
    return item.title;
  };

  const pickSummary = (item: CryptoNewsItem) => {
    if (language === 'ta' && item.summaryTa) return item.summaryTa;
    if (language === 'si' && item.summarySi) return item.summarySi;
    return item.summary;
  };

  const getTraderLesson = (item: CryptoNewsItem): { takeaway: string; botRule: string } => {
    if (item.sentiment === 'BULLISH' && item.impact === 'HIGH') {
      return {
        takeaway:
          language === 'ta'
            ? 'உயர் தாக்கம் கொண்ட Bullish செய்தி முதல் 5–15 நிமிடங்களில் வேகமான Spike உருவாக்கும். FOMO-வில் உச்சத்தில் வாங்காமல் Pullback-க்குப் பின் Entry எடுக்க வேண்டும்.'
            : 'High-impact bullish catalysts cause rapid opening spikes followed by liquidity pullbacks. Wait for the first retest instead of chasing green candles.',
        botRule:
          language === 'ta'
            ? 'Spot Grid அல்லது Futures LONG (2x–3x) உடன் TP1-இல் SL Breakeven Lock பயன்படுத்துவது பாதுகாப்பானது.'
            : 'Prefer Spot Grid or low-leverage Futures LONG (2x–3x) with TP1 breakeven stop-loss lock.',
      };
    }
    if (item.sentiment === 'BEARISH') {
      return {
        takeaway:
          language === 'ta'
            ? 'Bearish செய்தி வரும்போது Support உடையும் அபாயம் அதிகம். Tight Stop-Loss இல்லாமல் Long போடுவது பெரிய நஷ்டத்தை தரும்.'
            : 'Bearish catalysts trigger cascading stop hunts below support. Avoid averaging down Spot DCA blindly until selling volume exhausts.',
        botRule:
          language === 'ta'
            ? 'High-Impact Bearish நேரத்தில் புதிய Long Bot-களை நிறுத்தி, Isolated Futures SHORT அல்லது Cash Reserve பாதுகாப்பைத் தேர்ந்தெடுக்கவும்.'
            : 'Pause new Long entries during high-impact bearish shocks or hedge with tightly capped Isolated Futures SHORT.',
      };
    }
    return {
      takeaway:
        language === 'ta'
          ? 'நடுநிலை (Neutral) செய்திகள் சந்தையை Sideways Range-க்குள் வைத்திருக்கும். இது Grid Bot வர்த்தகத்திற்கு ஏற்ற சூழல்.'
          : 'Neutral or mixed headlines keep price oscillating inside predictable support/resistance boundaries.',
      botRule:
        language === 'ta'
          ? 'Sideways சந்தையில் Spot Grid (6–10 Grids) சிறிய லாபங்களை தொடர்ந்து எடுக்க உதவும்.'
          : 'Ideal backdrop for range-bound Spot Grid strategies capturing repeated spread oscillations.',
    };
  };

  return (
    <section className="space-y-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-mono text-slate-400">
            {language === 'ta'
              ? 'நேரடி சந்தை செய்திகள் · வர்த்தக பாட விளக்கம்'
              : 'Live Market Catalysts · Trader Impact Breakdown'}
          </div>
          <h2 className="text-lg font-bold text-white mt-0.5">
            {language === 'ta'
              ? 'News Catalyst Academy'
              : 'News-to-Strategy Learning Feed'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
            {(['ALL', 'BULLISH', 'BEARISH', 'NEUTRAL'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSentimentFilter(s)}
                className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sentimentFilter === s
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
            {(['ALL', 'HIGH', 'MEDIUM'] as const).map((imp) => (
              <button
                key={imp}
                type="button"
                onClick={() => setImpactFilter(imp)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  impactFilter === imp
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {imp === 'ALL' ? 'ALL IMPACT' : `${imp} IMPACT`}
              </button>
            ))}
          </div>

          {onRefreshNews && (
            <button
              type="button"
              onClick={onRefreshNews}
              disabled={isRefreshingNews}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 hover:border-slate-700 text-xs font-mono text-slate-200 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingNews ? 'animate-spin' : ''}`} />
              <span>{language === 'ta' ? 'புதுப்பி' : 'Refresh'}</span>
            </button>
          )}
        </div>
      </div>

      {filteredNews.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center space-y-3">
          <Newspaper className="w-8 h-8 text-slate-500 mx-auto" />
          <div className="text-sm font-semibold text-white">
            {language === 'ta'
              ? 'இந்த வடிகட்டலுக்கு செய்திகள் இல்லை'
              : 'No market headlines match the selected filters'}
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {language === 'ta'
              ? 'ALL வடிகட்டலைத் தேர்ந்தெடுக்கவும் அல்லது Live News-ஐ புதுப்பிக்கவும்.'
              : 'Reset filters or refresh the live news feed to study real market catalysts.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Headline Feed */}
          <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl divide-y divide-slate-800/80 overflow-hidden max-h-[620px] overflow-y-auto">
            {filteredNews.map((item) => {
              const isSelected = activeItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full text-left p-4 space-y-2 transition-colors cursor-pointer ${
                    isSelected ? 'bg-slate-800/70' : 'hover:bg-slate-800/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                    <span>
                      {item.source} · {item.timestamp}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        item.sentiment === 'BULLISH'
                          ? 'text-emerald-400'
                          : item.sentiment === 'BEARISH'
                          ? 'text-rose-400'
                          : 'text-amber-300'
                      }`}
                    >
                      {item.sentiment === 'BULLISH' ? (
                        <TrendingUp className="w-3 h-3" />
                      ) : item.sentiment === 'BEARISH' ? (
                        <TrendingDown className="w-3 h-3" />
                      ) : (
                        <Minus className="w-3 h-3" />
                      )}
                      <span>{item.sentiment}</span>
                    </span>
                  </div>
                  <div className="text-sm font-bold text-white leading-snug">
                    {pickHeadline(item)}
                  </div>
                  <div className="text-xs font-mono text-slate-400">
                    Impact: {item.impact} · {item.relatedSymbols.slice(0, 3).join(', ') || 'CRYPTO'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Study Lesson Breakdown */}
          {activeItem && (
            <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-5">
              {(() => {
                const lesson = getTraderLesson(activeItem);
                const primarySymbol = activeItem.relatedSymbols[0] || 'BTC/USDT';
                return (
                  <>
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
                        <span>
                          {activeItem.source} · {activeItem.category} · {activeItem.timestamp}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-bold ${
                            activeItem.impact === 'HIGH' ? 'text-amber-300' : 'text-cyan-300'
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>{activeItem.impact} IMPACT EVENT</span>
                        </span>
                      </div>

                      <h3 className="text-xl font-bold text-white leading-tight text-balance">
                        {pickHeadline(activeItem)}
                      </h3>

                      <p className="text-sm text-slate-300 leading-relaxed">
                        {pickSummary(activeItem)}
                      </p>

                      <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-4 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-mono font-bold text-cyan-300">
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>
                            {language === 'ta'
                              ? 'இந்த செய்தியிலிருந்து கற்க வேண்டிய பாடம்'
                              : 'What Traders Learn From This Catalyst'}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                          {lesson.takeaway}
                        </p>
                      </div>

                      <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-4 space-y-2">
                        <div className="text-xs font-mono font-bold text-emerald-400">
                          {language === 'ta'
                            ? 'சரியான Bot & ரிஸ்க் அணுகுமுறை'
                            : 'Recommended Bot & Risk Action'}
                        </div>
                        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                          {lesson.botRule}
                        </p>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          onAskTutor(
                            language === 'ta'
                              ? `இந்த செய்தியை வர்த்தக ரீதியாக விளக்குங்கள் மற்றும் ${primarySymbol}-இல் சரியான Entry, Stop-Loss, TP1/TP2/TP3 திட்டம் சொல்லுங்கள்: "${pickHeadline(activeItem)}"`
                              : `Explain the trading impact of this news headline and outline a safe Entry, Stop-Loss, and TP1/TP2/TP3 plan for ${primarySymbol}: "${pickHeadline(activeItem)}"`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>
                          {language === 'ta' ? 'AI Tutor-இடம் கேள்வி கேள்' : 'Analyze in AI Tutor'}
                        </span>
                      </button>

                      {onDeploySetup && (
                        <button
                          type="button"
                          onClick={() =>
                            onDeploySetup({
                              name: `News Study ${primarySymbol}`,
                              symbol: primarySymbol.includes('/') ? primarySymbol : `${primarySymbol}/USDT`,
                              strategy: activeItem.suggestedStrategy || 'REAL_SMART_CONFLUENCE',
                              investmentAmount: 250,
                              takeProfitPercent: 2.2,
                              stopLossPercent: 2.5,
                              trailingStopEnabled: true,
                              trailingStopPercent: 0.9,
                              rationale: `Practiced from News Study (${mode}): ${activeItem.title.slice(0, 70)}`,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          <span>
                            {language === 'ta' ? 'Paper Bot-இல் முயற்சி செய்க' : 'Practice Setup in Bot'}
                          </span>
                        </button>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
