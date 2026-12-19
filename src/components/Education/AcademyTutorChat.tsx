import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  MessageSquare,
  Trash2,
  Loader2,
  Zap,
  RotateCcw,
} from 'lucide-react';
import { AiBotDraft, BotModel, CryptoTicker, Mode, Order } from '../../types/trading';
import { Language } from '../../services/languageService';
import {
  AcademyTutorMessage,
  clearAcademyTutorMessages,
  loadAcademyTutorMessages,
  saveAcademyTutorMessages,
} from '../../services/academyStorageService';
import { getOptionalFirebaseAuthHeaders } from '../../services/firebase';
import { computeQuantAssistantTradeStats } from '../../services/quantAssistantLocal';

interface AcademyTutorChatProps {
  language: Language;
  mode: Mode;
  tickers: CryptoTicker[];
  bots: BotModel[];
  orders?: Order[];
  pendingPrompt?: string | null;
  onConsumePendingPrompt?: () => void;
  onDeploySetup?: (draft: AiBotDraft) => void;
}

const STARTER_PROMPTS: Record<Language, string[]> = {
  en: [
    'Why do trades start in profit and end in loss? Explain TP1/TP2/TP3 + Breakeven SL.',
    'Compare Spot Grid vs Isolated Futures 3x with clear profit & liquidation math.',
    'MT5 Gold & Forex 1% risk lot size formula with examples.',
    'Quotex / Pocket Option 1-min vs 5-min expiry discipline & daily loss cap.',
  ],
  ta: [
    'ஆரம்பத்தில் Profit காட்டி முடிவில் Loss ஆவது ஏன்? TP1, TP2, TP3 & Breakeven SL மூலம் தடுப்பது எப்படி?',
    'Spot Grid மற்றும் Isolated Futures 3x வேறுபாட்டை எளிய கணக்குடன் விளக்குங்கள்.',
    'MT5 Gold / Forex வர்த்தகத்தில் 1% ரிஸ்க் Lot Size கணக்கிடுவது எப்படி?',
    'Quotex / Pocket Option Binary வர்த்தகத்தில் தொடர் Loss தவிர்க்கும் விதிகள் என்ன?',
  ],
  si: [
    'ගනුදෙනුව මුලින් ලාභ වී අවසානයේ පාඩු වන්නේ ඇයි? TP1/TP2/TP3 සහ Breakeven SL පැහැදිලි කරන්න.',
    'Spot Grid සහ Isolated Futures 3x වෙනස ගණනය සමඟ පෙන්වන්න.',
    'MT5 Gold සහ Forex සඳහා 1% අවදානම් Lot Size නීතිය පැහැදිලි කරන්න.',
    'Quotex / Pocket Option Binary වෙළඳාමේ දෛනික පාඩු සීමා නීති මොනවාද?',
  ],
};

export const AcademyTutorChat: React.FC<AcademyTutorChatProps> = ({
  language,
  mode,
  tickers,
  bots,
  orders = [],
  pendingPrompt,
  onConsumePendingPrompt,
  onDeploySetup,
}) => {
  const [messages, setMessages] = useState<AcademyTutorMessage[]>(() =>
    loadAcademyTutorMessages()
  );
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [lastDraft, setLastDraft] = useState<AiBotDraft | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    saveAcademyTutorMessages(messages);
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || isLoading) return;

    const historyPayload = messages
      .filter((m) => !m.isError)
      .slice(-6)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    const userMsg: AcademyTutorMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInputText('');
    setIsLoading(true);

    const streamId = `a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const controller = new AbortController();
    abortRef.current = controller;
    let timeoutId = window.setTimeout(() => controller.abort(), 24000);
    const resetStreamWatchdog = (ms: number) => {
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(() => controller.abort(), ms);
    };

    const sortedBots = [...bots].sort((a, b) => {
      const tDiff = Number(b.tradesExecuted || 0) - Number(a.tradesExecuted || 0);
      if (tDiff !== 0) return tDiff;
      if (a.status === 'RUNNING' && b.status !== 'RUNNING') return -1;
      if (b.status === 'RUNNING' && a.status !== 'RUNNING') return 1;
      return 0;
    });
    const tradeStats = computeQuantAssistantTradeStats({ bots, orders, mode });

    try {
      const authHeaders = await getOptionalFirebaseAuthHeaders();
      const response = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        signal: controller.signal,
        body: JSON.stringify({
          message: trimmed,
          history: historyPayload,
          language,
          stream: true,
          context: {
            mode,
            focusPair: tickers[0]?.symbol || 'BTC/USDT',
            tradeStats,
            tickers: tickers.slice(0, 6).map((t) => ({
              symbol: t.symbol,
              price: t.price,
              change24h: t.change24h,
              high24h: t.high24h,
              low24h: t.low24h,
            })),
            bots: sortedBots.slice(0, 20).map((b) => ({
              id: b.id,
              name: b.name,
              pair: b.pair,
              strategy: b.strategy,
              status: b.status,
              mode: b.mode,
              totalPnL: b.totalPnL,
              tradesExecuted: b.tradesExecuted,
              winCount: b.winCount,
              lossCount: b.lossCount,
            })),
          },
        }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        if (response.status === 401) {
          throw new Error(
            language === 'ta'
              ? 'AI Tutor பயன்படுத்த மின்னஞ்சல் சரிபார்க்கப்பட்ட கணக்கில் உள்நுழையவும்.'
              : language === 'si'
              ? 'AI Tutor භාවිතා කිරීමට සත්‍යාපිත ගිණුමකින් පිවිසෙන්න.'
              : 'Please sign in with a verified account to use the AI Tutor.'
          );
        }
        throw new Error(err.error || `Tutor request failed (${response.status})`);
      }

      resetStreamWatchdog(20000);

      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('text/event-stream') && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let accumulated = '';
        let resolvedSource: string | undefined;

        const upsert = (text: string, extras?: Partial<AcademyTutorMessage>) => {
          setMessages((prev) => {
            const exists = prev.some((m) => m.id === streamId);
            if (!exists) {
              return [
                ...prev,
                {
                  id: streamId,
                  role: 'assistant',
                  content: text,
                  timestamp: new Date().toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                  source: resolvedSource,
                  ...extras,
                },
              ];
            }
            return prev.map((m) =>
              m.id === streamId
                ? {
                    ...m,
                    content: text,
                    source: resolvedSource || m.source,
                    ...extras,
                  }
                : m
            );
          });
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          resetStreamWatchdog(20000);
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            const line = frame.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue;
            let evt: any;
            try {
              evt = JSON.parse(line.slice(6));
            } catch {
              continue;
            }
            if (evt.type === 'meta') {
              resolvedSource = evt.source;
            } else if (evt.type === 'chunk' && typeof evt.text === 'string') {
              accumulated += evt.text;
              setIsLoading(false);
              upsert(accumulated);
            } else if (evt.type === 'done') {
              resolvedSource = evt.source || resolvedSource;
              setIsLoading(false);
              if (evt.suggestedBot && evt.suggestedBot.symbol) {
                setLastDraft(evt.suggestedBot);
              }
              upsert(
                typeof evt.reply === 'string' && evt.reply.trim()
                  ? evt.reply
                  : accumulated || 'Study response complete.',
                {
                  followUpPrompts: Array.isArray(evt.followUpPrompts)
                    ? evt.followUpPrompts.slice(0, 3)
                    : [],
                }
              );
            } else if (evt.type === 'error') {
              throw new Error(evt.error || 'Tutor error');
            }
          }
        }
      } else {
        const data = await response.json().catch(() => ({}));
        setIsLoading(false);
        if (data.suggestedBot && data.suggestedBot.symbol) {
          setLastDraft(data.suggestedBot);
        }
        setMessages((prev) => [
          ...prev,
          {
            id: streamId,
            role: 'assistant',
            content:
              typeof data.reply === 'string' && data.reply.trim()
                ? data.reply
                : 'Study analysis completed.',
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
            source: data.source,
            followUpPrompts: Array.isArray(data.followUpPrompts)
              ? data.followUpPrompts.slice(0, 3)
              : [],
          },
        ]);
      }
    } catch (err: any) {
      setIsLoading(false);
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content:
            err?.name === 'AbortError'
              ? language === 'ta'
                ? 'AI Tutor பதில் நேரம் முடிந்தது. மீண்டும் முயற்சிக்கவும்.'
                : 'AI Tutor request timed out. Please retry.'
              : err?.message || 'Unable to connect to AUVYQ AI Tutor.',
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
          isError: true,
        },
      ]);
    } finally {
      window.clearTimeout(timeoutId);
      abortRef.current = null;
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (pendingPrompt && pendingPrompt.trim()) {
      const promptToSend = pendingPrompt;
      onConsumePendingPrompt?.();
      void sendPrompt(promptToSend);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt]);

  const starters = STARTER_PROMPTS[language] || STARTER_PROMPTS.en;

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left Column: Guided Topics */}
      <div className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="space-y-1">
          <div className="text-xs font-mono text-cyan-400 font-semibold">
            {language === 'ta' ? 'AI கல்வி உதவியாளர்' : 'Interactive Study Tutor'}
          </div>
          <h2 className="text-lg font-bold text-white">
            {language === 'ta' ? 'விரைவு பாடக் கேள்விகள்' : 'Study Prompt Templates'}
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            {language === 'ta'
              ? 'தமிழ் அல்லது English-இல் Spot, Futures TP1/2/3, MT5 Lot Size, Quotex Binary பற்றி கேட்கலாம்.'
              : 'Ask about Spot Grid, Futures TP1/2/3, Liquidation math, MT5 sizing, or binary expiry rules.'}
          </p>
        </div>

        <div className="space-y-2">
          {starters.map((prompt, idx) => (
            <button
              key={idx}
              type="button"
              disabled={isLoading}
              onClick={() => void sendPrompt(prompt)}
              className="w-full text-left p-3 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-500/40 text-xs text-slate-200 leading-relaxed transition-colors cursor-pointer disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>

        {lastDraft && onDeploySetup && (
          <div className="pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={() => onDeploySetup(lastDraft)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>
                Practice {lastDraft.symbol} ({lastDraft.strategy.replace(/_/g, ' ')})
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Right Column: Live Chat Thread */}
      <div className="lg:col-span-8 bg-slate-900 border border-slate-800 rounded-xl flex flex-col min-h-[520px] max-h-[640px]">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-cyan-400" />
            <span className="text-sm font-bold text-white">
              {language === 'ta' ? 'AUVYQ AI கல்வி அரட்டை' : 'AUVYQ AI Study Tutor'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              clearAcademyTutorMessages();
              setMessages([]);
              setLastDraft(null);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-400 hover:text-white cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{language === 'ta' ? 'அழி' : 'Clear'}</span>
          </button>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2">
              <MessageSquare className="w-8 h-8 text-slate-600" />
              <div className="text-sm font-bold text-white">
                {language === 'ta'
                  ? 'வர்த்தகம் பற்றி எந்தக் கேள்வியையும் கேளுங்கள்'
                  : 'Ask your AI Trading Tutor anything'}
              </div>
              <p className="text-xs text-slate-400 max-w-md">
                {language === 'ta'
                  ? 'இடதுபுறம் உள்ள தலைப்பைத் தட்டவும் அல்லது கீழே உங்கள் சந்தேகத்தை தமிழ் / English-இல் தட்டச்சு செய்யவும்.'
                  : 'Select a study topic on the left or type a question below. Live market tickers are included automatically.'}
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-cyan-500/15 border border-cyan-500/35 text-slate-100'
                      : msg.isError
                      ? 'bg-rose-500/10 border border-rose-500/35 text-rose-200'
                      : 'bg-slate-950 border border-slate-800 text-slate-200'
                  }`}
                >
                  {msg.content}
                  {msg.isError && (
                    <div className="mt-2">
                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => {
                          const lastUser = [...messages]
                            .reverse()
                            .find((m) => m.role === 'user');
                          if (lastUser) void sendPrompt(lastUser.content);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-mono font-bold text-cyan-300 hover:underline cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{language === 'ta' ? 'மீண்டும் முயற்சி' : 'Retry'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {msg.followUpPrompts && msg.followUpPrompts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {msg.followUpPrompts.map((fp, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => void sendPrompt(fp)}
                        className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-cyan-500/40 text-[11px] font-mono text-cyan-300 cursor-pointer"
                      >
                        {fp}
                      </button>
                    ))}
                  </div>
                )}

                <span className="text-[10px] font-mono text-slate-500 mt-1 px-1">
                  {msg.timestamp}
                </span>
              </div>
            ))
          )}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs font-mono text-cyan-300">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>
                {language === 'ta' ? 'பதில் தயாராகிறது...' : 'Tutor is preparing explanation...'}
              </span>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(inputText);
          }}
          className="p-4 border-t border-slate-800 flex items-center gap-2"
        >
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              language === 'ta'
                ? 'உங்கள் கேள்வியை இங்கே எழுதுங்கள் (தமிழ் / English)...'
                : 'Ask about candlesticks, TP1/2/3, risk rules, or a strategy...'
            }
            className="flex-1 px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
          <button
            type="submit"
            disabled={!inputText.trim() || isLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{language === 'ta' ? 'அனுப்பு' : 'Ask'}</span>
          </button>
        </form>
      </div>
    </section>
  );
};
