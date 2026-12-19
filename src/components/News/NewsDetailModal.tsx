import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ExternalLink,
  TrendingUp,
  TrendingDown,
  Minus,
  Flame,
  Bot,
  ArrowUpRight,
  Clock,
  ShieldCheck,
  Share2,
  Check,
  Tag,
  Languages,
  BookOpen,
  RotateCw,
} from 'lucide-react';
import { CryptoNewsItem, StrategyType } from '../../types/trading';
import { newsService } from '../../services/newsService';
import { Language, t } from '../../services/languageService';
import { sanitizeExternalHttpUrl } from '../../utils/safeUrl';

interface NewsDetailModalProps {
  news: CryptoNewsItem | null;
  onClose: () => void;
  onDeployBot: (symbol: string, strategy?: StrategyType) => void;
  onQuickTrade: (symbol: string) => void;
  language?: Language;
}

interface ReaderTranslationState {
  title: string;
  fullContent: string;
  fullArticleLoaded: boolean;
}

export const NewsDetailModal: React.FC<NewsDetailModalProps> = ({
  news,
  onClose,
  onDeployBot,
  onQuickTrade,
  language = 'en',
}) => {
  const [copied, setCopied] = useState(false);
  const [readerLang, setReaderLang] = useState<Language>(language);
  const [isLoadingArticle, setIsLoadingArticle] = useState(false);
  const [articleError, setArticleError] = useState<string | null>(null);
  const [cacheByLang, setCacheByLang] = useState<Partial<Record<Language, ReaderTranslationState>>>({});
  const reqSeqRef = useRef(0);

  // Sync reader language & clear local cache when switching news items
  useEffect(() => {
    setReaderLang(language);
    setCacheByLang({});
    setArticleError(null);
  }, [news?.id, language]);

  // Fetch complete article + full translation for active readerLang
  useEffect(() => {
    if (!news) return;
    if (cacheByLang[readerLang]) return;

    const seq = ++reqSeqRef.current;
    let cancelled = false;

    const loadFullReader = async () => {
      setIsLoadingArticle(true);
      setArticleError(null);
      try {
        const res = await newsService.fetchFullNewsArticle(news, readerLang);
        if (cancelled || seq !== reqSeqRef.current) return;
        const canCacheReaderLang = readerLang === 'en' || res.translationApplied;
        setCacheByLang((prev) => ({
          ...prev,
          en: prev.en || {
            title: res.title,
            fullContent: res.fullContent,
            fullArticleLoaded: res.fullArticleLoaded,
          },
          ...(canCacheReaderLang
            ? {
                [readerLang]: {
                  title: res.localizedTitle || res.title,
                  fullContent: res.localizedFullContent || res.fullContent,
                  fullArticleLoaded: res.fullArticleLoaded,
                },
              }
            : {}),
        }));
        if (readerLang !== 'en' && !res.translationApplied) {
          setArticleError(
            readerLang === 'ta'
              ? 'முழு மொழிபெயர்ப்பு தற்காலிகமாக தாமதமாகிறது — Retry அழுத்தவும்.'
              : 'සම්පූර්ණ පරිවර්තනය තාවකාලිකව ප්‍රමාද වේ — Retry ඔබන්න.'
          );
        }
      } catch (err: any) {
        if (cancelled || seq !== reqSeqRef.current) return;
        setArticleError(err?.message || 'Unable to fetch full article from publisher.');
      } finally {
        if (!cancelled && seq === reqSeqRef.current) {
          setIsLoadingArticle(false);
        }
      }
    };

    void loadFullReader();

    return () => {
      cancelled = true;
    };
  }, [news, readerLang, cacheByLang]);

  const localizedFallback = useMemo(
    () => (news ? newsService.getLocalizedNews(news, readerLang) : { title: '', summary: '' }),
    [news, readerLang]
  );

  if (!news) return null;

  const activeEntry = cacheByLang[readerLang];
  const displayTitle = activeEntry?.title || localizedFallback.title;
  const displayFullText =
    activeEntry?.fullContent || localizedFallback.fullContent || localizedFallback.summary;
  const fullArticleLoaded = activeEntry?.fullArticleLoaded ?? Boolean(news.fullContent);
  const paragraphs = displayFullText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const primarySymbol = news.relatedSymbols[0] || 'BTC/USDT';

  const handleCopy = () => {
    navigator.clipboard?.writeText?.(`${displayTitle}\n\n${displayFullText}\n\n— ${news.source}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRetryFullFetch = () => {
    setCacheByLang((prev) => {
      const next = { ...prev };
      delete next[readerLang];
      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-2.5 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-start justify-between gap-3 sticky top-0 bg-slate-900/95 backdrop-blur z-10">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono font-bold uppercase ${
                news.sentiment === 'BULLISH'
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                  : news.sentiment === 'BEARISH'
                  ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                  : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
              }`}
            >
              {news.sentiment === 'BULLISH' && <TrendingUp className="w-3 h-3" />}
              {news.sentiment === 'BEARISH' && <TrendingDown className="w-3 h-3" />}
              {news.sentiment === 'NEUTRAL' && <Minus className="w-3 h-3" />}
              <span>{news.sentiment}</span>
            </span>

            {news.impact === 'HIGH' && (
              <span className="inline-flex items-center gap-1 text-amber-400 font-mono text-xs bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                <Flame className="w-3 h-3 fill-amber-400" />
                <span>HIGH IMPACT</span>
              </span>
            )}

            <span className="text-slate-400 text-xs font-mono">{news.category}</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleCopy}
              className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              title="Copy full news article"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 space-y-5">
          {/* Reader Language & Full-View Switcher Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800">
            <div className="flex items-center gap-2 text-xs font-mono text-cyan-300">
              <Languages className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>
                {readerLang === 'ta'
                  ? 'முழுச் செய்தி & மொழிபெயர்ப்பு'
                  : readerLang === 'si'
                  ? 'සම්පූර්ණ පුවත් පරිවර්තනය'
                  : 'Full Article & Translation'}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {(
                [
                  { code: 'en' as const, label: 'EN (Original)' },
                  { code: 'ta' as const, label: 'தமிழ் (Full)' },
                  { code: 'si' as const, label: 'සිංහල (Full)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setReaderLang(opt.code)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition-colors cursor-pointer border ${
                    readerLang === opt.code
                      ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Headline */}
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-white leading-snug">
              {displayTitle}
            </h2>
            {readerLang !== 'en' && displayTitle !== news.title && (
              <p className="text-xs text-slate-500 font-mono mt-1.5">{news.title}</p>
            )}

            <div className="flex flex-wrap items-center gap-3 mt-2.5 text-xs text-slate-400 font-mono">
              <span className="text-emerald-400 font-semibold">{news.source}</span>
              <span>·</span>
              <span className="flex items-center gap-1 tabular-nums">
                <Clock className="w-3 h-3 text-slate-500" />
                {news.timestamp}
                {Number.isFinite(news.publishedAt) && news.publishedAt > 0 && (
                  <span className="text-slate-500">
                    (
                    {new Date(news.publishedAt).toLocaleString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    )
                  </span>
                )}
              </span>
              {news.author && (
                <>
                  <span>·</span>
                  <span>By {news.author}</span>
                </>
              )}
              {news.readTime && (
                <>
                  <span>·</span>
                  <span>{news.readTime}</span>
                </>
              )}
            </div>
          </div>

          {/* Full News Article Body */}
          <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80 text-[11px] font-mono">
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold">
                <BookOpen className="w-3.5 h-3.5" />
                <span>
                  {isLoadingArticle
                    ? readerLang === 'ta'
                      ? 'முழுச் செய்தி & தமிழ் மொழிபெயர்ப்பு ஏற்றப்படுகிறது...'
                      : 'Loading full article & translation...'
                    : fullArticleLoaded
                    ? readerLang === 'ta'
                      ? `முழுச் செய்தி (${paragraphs.length} பத்திகள்)`
                      : `Full Article (${paragraphs.length} paragraphs)`
                    : readerLang === 'ta'
                    ? 'RSS செய்திச் சுருக்கம்'
                    : 'Wire Summary'}
                </span>
              </span>

              <div className="flex items-center gap-2">
                {articleError && (
                  <button
                    type="button"
                    onClick={handleRetryFullFetch}
                    className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 underline cursor-pointer"
                  >
                    <RotateCw className="w-3 h-3" />
                    <span>Retry</span>
                  </button>
                )}
                {sanitizeExternalHttpUrl(news.url) && (
                  <a
                    href={sanitizeExternalHttpUrl(news.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 underline"
                  >
                    <span>{readerLang === 'ta' ? 'மூலத் தளம்' : 'Original Source'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            {isLoadingArticle && paragraphs.length <= 1 ? (
              <div className="space-y-2.5 animate-pulse py-1">
                <p className="text-sm text-slate-300 leading-relaxed font-sans">{displayFullText}</p>
                <div className="h-3 bg-slate-800 rounded w-11/12" />
                <div className="h-3 bg-slate-800 rounded w-10/12" />
                <div className="h-3 bg-slate-800 rounded w-9/12" />
              </div>
            ) : (
              <div className="space-y-3.5 text-sm text-slate-200 leading-relaxed font-sans">
                {paragraphs.map((para, idx) => (
                  <p key={idx}>{para}</p>
                ))}
              </div>
            )}

            {!isLoadingArticle && !fullArticleLoaded && news.url && (
              <p className="text-[11px] text-slate-400 font-mono pt-2 border-t border-slate-800/70">
                {readerLang === 'ta'
                  ? 'குறிப்பு: இந்த மூலத் தளம் முழுப் பக்கத்தை நேரடியாகப் பகிராததால் கிடைத்த முழுச் செய்தி மொழிபெயர்க்கப்பட்டுள்ளது. கீழே உள்ள "Read Source" மூலம் மூலப் பக்கத்தைத் திறக்கலாம்.'
                  : 'Note: This publisher restricts direct HTML extraction; showing full available wire text. Use "Read Source" to open the publisher page directly.'}
              </p>
            )}
          </div>

          {/* Related Crypto Pairs */}
          <div>
            <div className="text-xs font-mono text-slate-400 mb-2 flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-slate-400" />
              <span>
                {readerLang === 'ta' ? 'தாக்கம் பெறும் நாணயங்கள்:' : 'IMPACTED CRYPTO ASSETS:'}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {news.relatedSymbols.map((sym) => (
                <div
                  key={sym}
                  className="flex items-center gap-2 bg-slate-800/80 border border-slate-700/80 px-3 py-1.5 rounded-lg text-xs font-mono"
                >
                  <span className="font-bold text-white">{sym}</span>
                  <button
                    type="button"
                    onClick={() => onQuickTrade(sym)}
                    className="text-emerald-400 hover:text-emerald-300 text-[11px] underline ml-1 cursor-pointer"
                  >
                    {readerLang === 'ta' ? 'டிரேட்' : 'Trade'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Algorithmic Bot Recommendation Card */}
          <div className="bg-gradient-to-br from-emerald-950/30 via-slate-900 to-slate-900 border border-emerald-500/30 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                  {readerLang === 'ta'
                    ? 'Algorithmic Bot பரிந்துரை'
                    : 'Algorithmic Strategy Recommendation'}
                </span>
              </div>
              <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded font-mono border border-emerald-500/30">
                AI SIGNALS ACTIVE
              </span>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {readerLang === 'ta' ? (
                news.sentiment === 'BULLISH' ? (
                  <>
                    <strong>{primarySymbol}</strong> நாணயத்திற்கு நேர்மறை (BULLISH) செய்தி momentum உள்ளது.{' '}
                    <strong>{news.suggestedStrategy || 'GRID'}</strong> அல்லது <strong>DCA</strong> Bot மூலம் ஏற்றத்தை லாபமாக மாற்றலாம்.
                  </>
                ) : news.sentiment === 'BEARISH' ? (
                  <>
                    <strong>{primarySymbol}</strong> நாணயத்திற்கு குறுகிய கால சரிவு (BEARISH) அபாயம் உள்ளது.{' '}
                    <strong>DCA</strong> Safety Orders அல்லது Stop-Loss பாதுகாப்பை இறுக்கமாக வைக்கவும்.
                  </>
                ) : (
                  <>
                    <strong>{primarySymbol}</strong> Sideways நிலையில் நகர வாய்ப்புள்ளது.{' '}
                    <strong>GRID</strong> Bot மூலம் ஏற்ற-இறக்க வரம்பில் லாபம் பெறலாம்.
                  </>
                )
              ) : (
                <>
                  {news.sentiment === 'BULLISH' && (
                    <>
                      Strong positive momentum detected for <strong>{primarySymbol}</strong>. A{' '}
                      <strong>{news.suggestedStrategy || 'GRID'}</strong> or <strong>DCA</strong> bot strategy can capture upside accumulation while hedging downward wick retests.
                    </>
                  )}
                  {news.sentiment === 'BEARISH' && (
                    <>
                      Short-term negative pressure or volatility expected for <strong>{primarySymbol}</strong>. Consider dynamic <strong>DCA</strong> safety orders or tightening stop losses.
                    </>
                  )}
                  {news.sentiment === 'NEUTRAL' && (
                    <>
                      Sideways or range-bound consolidation predicted for <strong>{primarySymbol}</strong>. An arithmetic <strong>GRID</strong> bot is ideal for extracting profit from oscillating price bands.
                    </>
                  )}
                </>
              )}
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onDeployBot(primarySymbol, news.suggestedStrategy);
                  onClose();
                }}
                className="flex-1 flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-2 px-3 rounded-lg text-xs transition-colors shadow-lg shadow-emerald-500/20 font-mono cursor-pointer"
              >
                <Bot className="w-3.5 h-3.5" />
                <span>Deploy {news.suggestedStrategy || 'GRID'} Bot ({primarySymbol})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onQuickTrade(primarySymbol);
                  onClose();
                }}
                className="flex items-center justify-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 py-2 px-3 rounded-lg text-xs font-mono transition-colors border border-slate-700 cursor-pointer"
              >
                <span>{readerLang === 'ta' ? 'விரைவு டிரேட்' : 'Quick Trade'}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>

              {sanitizeExternalHttpUrl(news.url) && (
                <a
                  href={sanitizeExternalHttpUrl(news.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 py-2 px-3 rounded-lg text-xs font-mono transition-colors border border-slate-700"
                >
                  <span>{readerLang === 'ta' ? 'மூலச் செய்தி' : 'Read Source'}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>{news.isLive ? `Live RSS Wire · ${news.source}` : 'Crypto Market Stream'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs transition-colors cursor-pointer"
          >
            {readerLang === 'ta' ? 'மூடு' : t('close', language)}
          </button>
        </div>
      </div>
    </div>
  );
};
