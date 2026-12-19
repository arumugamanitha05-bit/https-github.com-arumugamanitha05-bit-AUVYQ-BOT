import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type NewsLang = 'en' | 'ta' | 'si';

export interface TranslatableNewsInput {
  id: string;
  title: string;
  summary: string;
}

export interface TranslatedNewsRecord {
  title: string;
  summary: string;
  updatedAt: number;
}

const TAMIL_SCRIPT_RE = /[\u0B80-\u0BFF]/;
const SINHALA_SCRIPT_RE = /[\u0D80-\u0DFF]/;
// Foreign Indic blocks that must never leak into Tamil or Sinhala output
const FOREIGN_INDIC_FOR_TAMIL_RE = /[\u0900-\u0A7F\u0C00-\u0D7F]/;
const FOREIGN_INDIC_FOR_SINHALA_RE = /[\u0900-\u0CFF]/;

const ASCII_LETTERS_RE = /[A-Za-z]{4,}/;

export function hashSourceText(title: string, summary: string = ''): string {
  return crypto
    .createHash('sha1')
    .update(`${title.trim()}\n${summary.trim()}`)
    .digest('hex')
    .slice(0, 12);
}

export function makeTranslationCacheKey(
  id: string,
  lang: 'ta' | 'si',
  title: string,
  summary: string = ''
): string {
  return `${id}:${lang}:${hashSourceText(title, summary)}`;
}

export function hasTargetLanguageScript(text: string, lang: 'ta' | 'si'): boolean {
  if (!text || !text.trim()) return false;
  return lang === 'ta' ? TAMIL_SCRIPT_RE.test(text) : SINHALA_SCRIPT_RE.test(text);
}

export function hasForeignScriptLeak(text: string, lang: 'ta' | 'si'): boolean {
  if (!text) return false;
  return lang === 'ta'
    ? FOREIGN_INDIC_FOR_TAMIL_RE.test(text)
    : FOREIGN_INDIC_FOR_SINHALA_RE.test(text);
}

/**
 * Validates that a translated string actually reflects the target language
 * (unless the source text itself had zero natural-language words, e.g., pure tickers/numbers).
 */
export function isValidTranslatedText(
  sourceText: string,
  translatedText: string | null | undefined,
  lang: 'ta' | 'si'
): boolean {
  if (!translatedText || typeof translatedText !== 'string') return false;
  const trimmed = translatedText.trim();
  if (!trimmed) return false;
  if (hasForeignScriptLeak(trimmed, lang)) return false;

  // Reject error banners / upstream warnings
  if (/MYMEMORY WARNING|<!DOCTYPE|<html|RESOURCE_EXHAUSTED|Too Many Requests/i.test(trimmed)) {
    return false;
  }

  // If the source has meaningful English words (>= 4 chars), require target script characters
  if (ASCII_LETTERS_RE.test(sourceText || '')) {
    if (!hasTargetLanguageScript(trimmed, lang)) return false;
  }

  // Reject identical copy when source contained multiple English words
  const asciiWords = (sourceText || '').match(/[A-Za-z]{3,}/g) || [];
  if (asciiWords.length >= 2 && trimmed.toLowerCase() === (sourceText || '').trim().toLowerCase()) {
    return false;
  }

  return true;
}

/**
 * Persistent bounded LRU translation cache backed to disk so server restarts & refreshes
 * never discard verified Tamil/Sinhala translations or poison keys across different articles.
 */
export class PersistentNewsTranslationStore {
  private readonly cache = new Map<string, TranslatedNewsRecord>();
  private readonly maxEntries: number;
  private readonly persistPath: string | null;
  private persistTimer: NodeJS.Timeout | null = null;

  constructor(options?: { maxEntries?: number; persistPath?: string | null }) {
    this.maxEntries = options?.maxEntries ?? 2500;
    this.persistPath = options?.persistPath ?? null;
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!this.persistPath) return;
    try {
      if (!fs.existsSync(this.persistPath)) return;
      const raw = fs.readFileSync(this.persistPath, 'utf8');
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      const entries = Object.entries(parsed as Record<string, TranslatedNewsRecord>);
      for (const [k, v] of entries.slice(-this.maxEntries)) {
        if (
          v &&
          typeof v.title === 'string' &&
          typeof v.summary === 'string' &&
          typeof v.updatedAt === 'number'
        ) {
          const langPart = k.split(':')[1];
          if (langPart === 'ta' || langPart === 'si') {
            if (hasForeignScriptLeak(v.title, langPart) || hasForeignScriptLeak(v.summary, langPart)) {
              continue;
            }
          }
          this.cache.set(k, v);
        }
      }
    } catch {
      // Ignore corrupt disk cache gracefully
    }
  }

  private schedulePersist(): void {
    if (!this.persistPath || this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.flushSync();
    }, 600);
    this.persistTimer.unref?.();
  }

  flushSync(): void {
    if (!this.persistPath) return;
    try {
      const dir = path.dirname(this.persistPath);
      fs.mkdirSync(dir, { recursive: true });
      const obj: Record<string, TranslatedNewsRecord> = {};
      for (const [k, v] of this.cache.entries()) {
        obj[k] = v;
      }
      const tmp = `${this.persistPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(obj), 'utf8');
      fs.renameSync(tmp, this.persistPath);
    } catch {
      // Non-fatal
    }
  }

  get(key: string): TranslatedNewsRecord | undefined {
    const val = this.cache.get(key);
    if (!val) return undefined;
    // Refresh LRU order
    this.cache.delete(key);
    this.cache.set(key, val);
    return val;
  }

  set(key: string, title: string, summary: string): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    }
    while (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (!oldestKey) break;
      this.cache.delete(oldestKey);
    }
    this.cache.set(key, { title, summary, updatedAt: Date.now() });
    this.schedulePersist();
  }

  get size(): number {
    return this.cache.size;
  }
}

export function createDefaultTranslationStore(baseDir: string): PersistentNewsTranslationStore {
  return new PersistentNewsTranslationStore({
    maxEntries: 2500,
    persistPath: path.join(baseDir, '.runner-cache', 'news-translations.v2.json'),
  });
}
