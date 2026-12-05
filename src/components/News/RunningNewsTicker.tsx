import React, { useState, useEffect, useRef } from 'react';
import { 
  Zap, 
  ChevronLeft, 
  ChevronRight, 
  Pause, 
  Play, 
  ExternalLink, 
  TrendingUp, 
  TrendingDown, 
  Minus, 
  Flame, 
  Clock, 
  Newspaper,
  RotateCw
} from 'lucide-react';
import { CryptoNewsItem } from '../../types/trading';
import { Language, t } from '../../services/languageService';
import { newsService } from '../../services/newsService';

interface RunningNewsTickerProps {
  news: CryptoNewsItem[];
  onSelectNews: (item: CryptoNewsItem) => void;
  onOpenAllNews: () => void;
  language?: Language;
  onRefreshNews?: () => void;
  isRefreshing?: boolean;
}

export const RunningNewsTicker: React.FC<RunningNewsTickerProps> = React.memo(({
  news,
  onSelectNews,
  onOpenAllNews,
  language = 'en',
  onRefreshNews,
  isRefreshing = false
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Auto-advance ticker every 5 seconds if not paused or backgrounded
  useEffect(() => {
    if (isPaused || news.length === 0) return;

    timerRef.current = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setCurrentIndex((prev) => (prev + 1) % news.length);
    }, 5000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isPaused, news.length]);

  if (news.length === 0) return null;

  const currentItem = news[currentIndex] || news[0];

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    setCurrentIndex((prev) => (prev - 1 + news.length) % news.length);
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    setCurrentIndex((prev) => (prev + 1) % news.length);
  };

  const togglePause = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsPaused(!isPaused);
  };

  return (
    <div 
      className="w-full max-w-full min-w-0 bg-slate-900/95 dark:bg-slate-950/90 border border-slate-800 rounded-xl overflow-hidden shadow-sm backdrop-blur-sm transition-all"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs min-w-0">
        
        {/* Left Section: Live Breaking News Badge */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 bg-gradient-to-r from-red-500/20 to-amber-500/10 border border-red-500/40 text-red-400 font-bold px-2 py-0.5 rounded text-[10px] sm:text-[11px] font-mono tracking-wider uppercase">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
            </span>
            <Zap className="w-3 h-3 text-amber-400" />
            <span>{t('liveNews', language)}</span>
          </div>

          <span className="text-slate-500 text-[10px] hidden md:inline font-mono">
            [{currentIndex + 1}/{news.length}]
          </span>
        </div>

        {/* Center Section: Running Headline Clickable Stream */}
        <div 
          onClick={() => onSelectNews(currentItem)}
          className="flex-1 min-w-0 flex items-center gap-2 cursor-pointer group py-0.5 px-1 sm:px-2 rounded hover:bg-slate-800/60 transition-colors"
          title="Click to view full story & trading impact"
        >
          {/* Sentiment Pill */}
          <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase shrink-0 ${
            currentItem.sentiment === 'BULLISH'
              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
              : currentItem.sentiment === 'BEARISH'
              ? 'bg-red-500/15 text-red-400 border border-red-500/30'
              : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
          }`}>
            {currentItem.sentiment === 'BULLISH' && <TrendingUp className="w-2.5 h-2.5" />}
            {currentItem.sentiment === 'BEARISH' && <TrendingDown className="w-2.5 h-2.5" />}
            {currentItem.sentiment === 'NEUTRAL' && <Minus className="w-2.5 h-2.5" />}
            <span>{currentItem.sentiment}</span>
          </span>

          {/* Impact Flame */}
          {currentItem.impact === 'HIGH' && (
            <span className="hidden min-[400px]:inline-flex items-center gap-0.5 text-amber-400 font-mono text-[10px] bg-amber-500/10 px-1 py-0.5 rounded shrink-0">
              <Flame className="w-2.5 h-2.5 fill-amber-400" />
              <span>HIGH</span>
            </span>
          )}

          {/* Related Coin badge */}
          {currentItem.relatedSymbols[0] && (
            <span className="hidden sm:inline-block bg-slate-800 text-slate-300 font-mono text-[10px] px-1.5 py-0.5 rounded border border-slate-700/60 shrink-0">
              {currentItem.relatedSymbols[0].split('/')[0]}
            </span>
          )}

          {/* Headline Text */}
          <div className="flex-1 min-w-0 overflow-hidden">
            <p className="text-slate-200 group-hover:text-emerald-300 text-xs sm:text-[13px] font-medium truncate transition-colors leading-tight">
              <span className="text-slate-400 font-normal mr-1.5 text-[11px]">
                {currentItem.source}:
              </span>
              {newsService.getLocalizedNews(currentItem, language).title}
            </p>
          </div>

          {/* Time Ago */}
          <span className="text-slate-400 text-[10px] font-mono shrink-0 hidden min-[480px]:inline-flex items-center gap-1">
            <Clock className="w-2.5 h-2.5 text-slate-500" />
            {currentItem.timestamp}
          </span>
        </div>

        {/* Right Section: Interactive Controls */}
        <div className="flex items-center justify-between sm:justify-end gap-1 shrink-0 pt-1 sm:pt-0 border-t border-slate-800 sm:border-t-0">
          <div className="flex items-center gap-0.5">
            <button
              onClick={handlePrev}
              className="p-1 hover:bg-slate-800 text-slate-400 hover:text-slate-200 rounded transition-colors"
              title="Previous news update"
              aria-label="Previous headline"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={togglePause}
              className="p-1 hover:bg-slate-800 text-slate-400 hover:text-slate-200 rounded transition-colors font-mono"
              title={isPaused ? "Resume auto-scroll" : "Pause auto-scroll"}
              aria-label={isPaused ? "Play" : "Pause"}
            >
              {isPaused ? <Play className="w-3 h-3 text-emerald-400" /> : <Pause className="w-3 h-3" />}
            </button>

            <button
              onClick={handleNext}
              className="p-1 hover:bg-slate-800 text-slate-400 hover:text-slate-200 rounded transition-colors"
              title="Next news update"
              aria-label="Next headline"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {onRefreshNews && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onRefreshNews();
              }}
              disabled={isRefreshing}
              className="p-1 hover:bg-slate-800 text-slate-400 hover:text-emerald-400 rounded transition-colors"
              title="Sync latest live breaking wire"
            >
              <RotateCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-emerald-400' : ''}`} />
            </button>
          )}

          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpenAllNews();
            }}
            className="flex items-center gap-1 px-2 py-0.5 bg-slate-800/80 hover:bg-slate-700 text-slate-200 rounded border border-slate-700/80 text-[10px] sm:text-[11px] font-medium transition-colors ml-1"
            title="Open Full News Center"
          >
            <Newspaper className="w-3 h-3 text-emerald-400" />
            <span>
              {language === 'ta' ? 'செய்திகள்' : language === 'si' ? 'පුවත්' : 'Feed'} ({news.length})
            </span>
          </button>
        </div>

      </div>
    </div>
  );
});
