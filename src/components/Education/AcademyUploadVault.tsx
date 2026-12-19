import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  FileText,
  Image as ImageIcon,
  Film,
  Plus,
  Trash2,
  Download,
  Search,
  MessageSquare,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import { Language } from '../../services/languageService';
import {
  AcademyNoteCategory,
  AcademyStudyItem,
  AcademyUploadKind,
  addAcademyStudyItem,
  deleteAcademyStudyItem,
  estimateVaultBytes,
  loadAcademyStudyItems,
  MAX_SINGLE_FILE_BYTES,
  MAX_TOTAL_VAULT_BYTES,
} from '../../services/academyStorageService';
import {
  deleteMediaBlob,
  getMediaBlobUrl,
  readFileAsDataUrlFallback,
  saveMediaBlob,
} from '../../services/mediaBlobStore';
import { sanitizeSafeNavigationUrl } from '../../utils/safeUrl';

interface AcademyUploadVaultProps {
  language: Language;
  onAskTutor: (prompt: string) => void;
}

const CATEGORIES: Array<'ALL' | AcademyNoteCategory> = [
  'ALL',
  'FUTURES',
  'SPOT',
  'MT5',
  'BINARY',
  'RISK',
  'GENERAL',
];

export const AcademyUploadVault: React.FC<AcademyUploadVaultProps> = ({
  language,
  onAskTutor,
}) => {
  const [items, setItems] = useState<AcademyStudyItem[]>(() => loadAcademyStudyItems());
  const [selectedId, setSelectedId] = useState<string | null>(() => loadAcademyStudyItems()[0]?.id ?? null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | AcademyNoteCategory>('ALL');
  const [uploadCategory, setUploadCategory] = useState<AcademyNoteCategory>('GENERAL');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [resolvedBlobUrls, setResolvedBlobUrls] = useState<Record<string, string>>({});

  // Quick personal rule/note composer
  const [showComposer, setShowComposer] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteCategory, setNoteCategory] = useState<AcademyNoteCategory>('RISK');
  const [noteBody, setNoteBody] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const usedBytes = useMemo(() => estimateVaultBytes(items), [items]);
  const usedPct = Math.min(100, Math.round((usedBytes / MAX_TOTAL_VAULT_BYTES) * 100));

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.fileName || '').toLowerCase().includes(q) ||
        (item.textContent || '').toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, categoryFilter]);

  const activeItem =
    filteredItems.find((item) => item.id === selectedId) || filteredItems[0] || null;

  useEffect(() => {
    let cancelled = false;
    const blobId = activeItem?.blobId;
    if (!blobId || resolvedBlobUrls[blobId]) return;

    void getMediaBlobUrl(blobId).then((url) => {
      if (!cancelled && url) {
        setResolvedBlobUrls((prev) => ({ ...prev, [blobId]: url }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeItem?.blobId, resolvedBlobUrls]);

  const activeMediaUrl = activeItem
    ? activeItem.blobId
      ? resolvedBlobUrls[activeItem.blobId] || activeItem.dataUrl || null
      : activeItem.dataUrl || null
    : null;

  const isPdfItem = (item: AcademyStudyItem) =>
    item.mimeType === 'application/pdf' || /\.pdf$/i.test(item.fileName || item.title);

  const processFiles = async (fileList: FileList | File[]) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setIsUploading(true);
    let currentItems = items;
    let lastAddedId: string | null = null;
    let uploadedCount = 0;

    try {
      for (const file of files) {
        if (file.size > MAX_SINGLE_FILE_BYTES) {
          setErrorMsg(
            language === 'ta'
              ? `${file.name} கோப்பு ${Math.round(MAX_SINGLE_FILE_BYTES / (1024 * 1024))} MB-க்குள் இருக்க வேண்டும்.`
              : `${file.name} is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Max per file is ${Math.round(MAX_SINGLE_FILE_BYTES / (1024 * 1024))} MB.`
          );
          continue;
        }

        const isImage =
          file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name);
        const isVideo =
          file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv|m4v|avi)$/i.test(file.name);
        const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        const isText =
          !isImage &&
          !isVideo &&
          !isPdf &&
          (file.type.startsWith('text/') || /\.(txt|md|csv|json|pine)$/i.test(file.name));

        const kind: AcademyUploadKind = isVideo
          ? 'VIDEO'
          : isImage
          ? 'CHART_IMAGE'
          : 'DOCUMENT';

        const inferredMime =
          file.type ||
          (isPdf
            ? 'application/pdf'
            : isVideo
            ? 'video/mp4'
            : isImage
            ? 'image/png'
            : isText
            ? 'text/plain'
            : 'application/octet-stream');

        if (isText) {
          const textContent = await file.text();
          const res = addAcademyStudyItem(currentItems, {
            title: file.name.replace(/\.[^.]+$/, '') || file.name,
            kind,
            category: uploadCategory,
            fileName: file.name,
            mimeType: inferredMime,
            sizeBytes: file.size,
            textContent,
          });
          if (!res.ok) {
            setErrorMsg(res.error || 'Unable to store text file.');
            continue;
          }
          currentItems = res.items;
          if (res.item) lastAddedId = res.item.id;
          uploadedCount += 1;
          continue;
        }

        // Store binary PDF, Video, and Image in IndexedDB so large files work smoothly
        const blobId = `blob_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const storedInIdb = await saveMediaBlob(blobId, file);
        let fallbackDataUrl: string | undefined;

        if (storedInIdb) {
          const objUrl = await getMediaBlobUrl(blobId);
          if (objUrl) {
            setResolvedBlobUrls((prev) => ({ ...prev, [blobId]: objUrl }));
          }
        } else {
          // Fallback to base64 Data URL for smaller files if IndexedDB is disabled
          const dataUrl = await readFileAsDataUrlFallback(file);
          if (!dataUrl) {
            setErrorMsg(
              language === 'ta'
                ? 'கோப்பைப் படிக்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.'
                : 'Unable to read selected file. Please try again.'
            );
            continue;
          }
          fallbackDataUrl = dataUrl;
        }

        const res = addAcademyStudyItem(currentItems, {
          title: file.name.replace(/\.[^.]+$/, '') || file.name,
          kind,
          category: uploadCategory,
          fileName: file.name,
          mimeType: inferredMime,
          sizeBytes: file.size,
          blobId: storedInIdb ? blobId : undefined,
          dataUrl: storedInIdb ? undefined : fallbackDataUrl,
        });

        if (!res.ok) {
          if (storedInIdb) void deleteMediaBlob(blobId);
          setErrorMsg(res.error || 'Unable to store file.');
          continue;
        }

        currentItems = res.items;
        if (res.item) lastAddedId = res.item.id;
        uploadedCount += 1;
      }

      if (uploadedCount > 0) {
        setItems(currentItems);
        if (lastAddedId) setSelectedId(lastAddedId);
        setSuccessMsg(
          language === 'ta'
            ? `✅ ${uploadedCount} கோப்பு(கள்) வெற்றிகரமாக பதிவேற்றப்பட்டன!`
            : `✅ Uploaded ${uploadedCount} file${uploadedCount > 1 ? 's' : ''} to your Study Vault!`
        );
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      void processFiles(files);
    }
    e.target.value = '';
  };

  const handleCreateNote = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!noteTitle.trim() || !noteBody.trim()) {
      setErrorMsg(
        language === 'ta'
          ? 'தலைப்பு மற்றும் குறிப்பு இரண்டையும் நிரப்பவும்.'
          : 'Please enter both a title and study note content.'
      );
      return;
    }

    const res = addAcademyStudyItem(items, {
      title: noteTitle.trim(),
      kind: 'RULE_NOTE',
      category: noteCategory,
      sizeBytes: new Blob([noteBody.trim()]).size,
      textContent: noteBody.trim(),
    });

    if (!res.ok) {
      setErrorMsg(res.error || 'Could not save note.');
      return;
    }

    setItems(res.items);
    if (res.item) setSelectedId(res.item.id);
    setNoteTitle('');
    setNoteBody('');
    setShowComposer(false);
  };

  const handleDelete = (item: AcademyStudyItem) => {
    const next = deleteAcademyStudyItem(items, item.id);
    if (item.blobId) {
      void deleteMediaBlob(item.blobId);
    }
    setItems(next);
    if (selectedId === item.id) {
      setSelectedId(next[0]?.id ?? null);
    }
  };

  const handleDownload = async (item: AcademyStudyItem) => {
    let href = item.dataUrl || '';
    if (!href && item.blobId) {
      href = (await getMediaBlobUrl(item.blobId)) || '';
    }
    if (!href && item.textContent !== undefined) {
      href = `data:text/plain;charset=utf-8,${encodeURIComponent(item.textContent || '')}`;
    }
    if (!href) return;

    const link = document.createElement('a');
    link.href = href;
    link.download = item.fileName || `${item.title.replace(/\s+/g, '_')}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <section
      className="space-y-4"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) {
          void processFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Top Vault Action Header */}
      <div
        className={`bg-slate-900 border rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
          isDragging ? 'border-cyan-400 bg-cyan-950/20' : 'border-slate-800'
        }`}
      >
        <div className="space-y-1">
          <div className="text-xs font-mono text-slate-400">
            {language === 'ta'
              ? 'உங்கள் PDF, Video (.mp4/.webm), Image & Strategy குறிப்புகள் (Max 25 MB)'
              : 'Personal Study Vault · PDFs, Videos, Chart Images & Trading Rules (Up to 25 MB)'}
          </div>
          <h2 className="text-lg font-bold text-white">
            {language === 'ta' ? 'PDF, Video & Image பதிவேற்றம்' : 'Uploaded Study Library (PDF, Video, Image)'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="text-xs font-mono text-slate-400 tabular-nums">
            Vault: {formatBytes(usedBytes)} / 250 MB ({usedPct}%)
          </div>

          <select
            value={uploadCategory}
            onChange={(e) => setUploadCategory(e.target.value as AcademyNoteCategory)}
            aria-label="Upload category"
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-500"
          >
            {CATEGORIES.filter((c) => c !== 'ALL').map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.txt,.md,.csv,.json,.pine,image/*,video/*,.mp4,.webm,.mov,.mkv,.png,.jpg,.jpeg,.webp,.gif"
            onChange={handleFilePicked}
            className="hidden"
          />

          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>
              {isUploading
                ? language === 'ta'
                  ? 'பதிவேற்றுகிறது...'
                  : 'Uploading...'
                : language === 'ta'
                ? 'PDF / Video / Image பதிவேற்று'
                : 'Upload PDF / Video / Image'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowComposer((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{language === 'ta' ? 'புதிய குறிப்பு எழுது' : 'New Strategy Note'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-rose-500/10 border border-rose-500/40 rounded-xl p-3.5 flex items-center gap-2.5 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-xl p-3.5 flex items-center gap-2.5 text-xs text-emerald-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Quick Note Composer */}
      {showComposer && (
        <form
          onSubmit={handleCreateNote}
          className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder={
                language === 'ta'
                  ? 'குறிப்பு தலைப்பு (உ-ம்: என் TP1 Breakeven விதி)'
                  : 'Note title (e.g. My TP1 Breakeven Rule)'
              }
              className="md:col-span-2 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
            />
            <select
              value={noteCategory}
              onChange={(e) => setNoteCategory(e.target.value as AcademyNoteCategory)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              {CATEGORIES.filter((c) => c !== 'ALL').map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <textarea
            rows={4}
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            placeholder={
              language === 'ta'
                ? 'உங்கள் வர்த்தக விதிகள், mistake lessons அல்லது playbook இங்கே எழுதவும்...'
                : 'Write your trading rules, checklist lessons, or strategy setup notes...'
            }
            className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowComposer(false)}
              className="px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-300 hover:text-white cursor-pointer"
            >
              {language === 'ta' ? 'ரத்து' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
            >
              {language === 'ta' ? 'சேமி' : 'Save Note'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Category Filter */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              language === 'ta'
                ? 'பதிவேற்றிய PDF, Video, Image & குறிப்புகளை தேடு...'
                : 'Search uploaded PDFs, videos, chart images, or notes...'
            }
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Vault List + Reader */}
      {filteredItems.length === 0 ? (
        <div
          onClick={() => fileInputRef.current?.click()}
          className="bg-slate-900 border border-dashed border-slate-700 hover:border-cyan-500/60 rounded-xl p-8 text-center space-y-3 cursor-pointer transition-colors"
        >
          <Upload className="w-8 h-8 text-cyan-400 mx-auto" />
          <div className="text-sm font-bold text-white">
            {language === 'ta'
              ? 'PDF, Video அல்லது Image-ஐ இங்கே கிளிக் செய்து பதிவேற்றவும்'
              : 'Click or Drop PDF, Video, or Image Files Here to Upload'}
          </div>
          <p className="text-xs text-slate-400 max-w-lg mx-auto leading-relaxed">
            {language === 'ta'
              ? 'Strategy PDF, பயிற்சி வீடியோக்கள் (MP4/WebM/MOV), Chart Screenshots (PNG/JPG) — ஒரு கோப்பு 25 MB வரை சேமிக்கலாம்.'
              : 'Upload trading PDFs, strategy videos (MP4, WebM, MOV), chart screenshots (PNG/JPG), or text playbooks (up to 25 MB per file).'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl divide-y divide-slate-800/80 overflow-hidden max-h-[560px] overflow-y-auto">
            {filteredItems.map((item) => {
              const isSelected = activeItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full text-left p-4 flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                    isSelected ? 'bg-slate-800/70' : 'hover:bg-slate-800/35'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
                      <span className="text-cyan-400 font-semibold">{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatBytes(item.sizeBytes)}</span>
                    </div>
                    <div className="text-sm font-bold text-white truncate">{item.title}</div>
                    <div className="text-[11px] font-mono text-slate-500 truncate">
                      {item.fileName || 'Personal Strategy Note'}
                    </div>
                  </div>
                  <div className="shrink-0 mt-1 text-slate-400">
                    {item.kind === 'VIDEO' ? (
                      <Film className="w-4 h-4 text-purple-400" />
                    ) : item.kind === 'CHART_IMAGE' ? (
                      <ImageIcon className="w-4 h-4 text-cyan-400" />
                    ) : (
                      <FileText className="w-4 h-4 text-emerald-400" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {activeItem && (
            <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
                  <span>
                    {activeItem.category} · {formatBytes(activeItem.sizeBytes)} ·{' '}
                    {new Date(activeItem.createdAt).toLocaleDateString()}
                  </span>
                  <div className="flex items-center gap-2">
                    {sanitizeSafeNavigationUrl(activeMediaUrl) && isPdfItem(activeItem) && (
                      <a
                        href={sanitizeSafeNavigationUrl(activeMediaUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/25"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{language === 'ta' ? 'PDF திற' : 'Open PDF'}</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDownload(activeItem)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 hover:text-white cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(activeItem)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                <h3 className="text-lg font-bold text-white">{activeItem.title}</h3>

                {activeItem.kind === 'VIDEO' && activeMediaUrl && (
                  <div className="bg-black border border-slate-800 rounded-xl overflow-hidden">
                    <video
                      key={activeMediaUrl}
                      src={activeMediaUrl}
                      controls
                      playsInline
                      className="w-full max-h-[380px] rounded-lg"
                    />
                  </div>
                )}

                {activeItem.kind === 'CHART_IMAGE' && activeMediaUrl && (
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-2 overflow-hidden">
                    <img
                      src={activeMediaUrl}
                      alt={activeItem.title}
                      className="w-full max-h-[360px] object-contain rounded-lg"
                    />
                  </div>
                )}

                {activeItem.textContent !== undefined && (
                  <pre className="bg-slate-950 border border-slate-800 rounded-xl p-4 text-xs font-mono text-slate-200 whitespace-pre-wrap leading-relaxed max-h-[360px] overflow-y-auto">
                    {activeItem.textContent}
                  </pre>
                )}

                {activeItem.kind === 'DOCUMENT' &&
                  activeMediaUrl &&
                  activeItem.textContent === undefined &&
                  (isPdfItem(activeItem) ? (
                    <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
                      <iframe
                        src={activeMediaUrl}
                        title={activeItem.title}
                        className="w-full h-[420px] bg-white"
                      />
                    </div>
                  ) : (
                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-5 text-center space-y-2">
                      <FileText className="w-8 h-8 text-cyan-400 mx-auto" />
                      <div className="text-xs font-mono text-slate-300">
                        {activeItem.fileName || activeItem.title}
                      </div>
                      <p className="text-xs text-slate-400">
                        {language === 'ta'
                          ? 'கோப்பு சேமிக்கப்பட்டது. Download அழுத்தி எப்போதும் திறக்கலாம்.'
                          : 'Document stored in your Study Vault. Click Download above to open anytime.'}
                      </p>
                    </div>
                  ))}
              </div>

              {activeItem.textContent && (
                <div className="pt-3 border-t border-slate-800 flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      onAskTutor(
                        language === 'ta'
                          ? `என் பதிவேற்றிய குறிப்பை ஆய்வு செய்து முக்கிய தவறுகள் மற்றும் மேம்படுத்தும் வழி சொல்லுங்கள்:\n\n${activeItem.textContent?.slice(0, 1200)}`
                          : `Review my uploaded study note "${activeItem.title}" and summarize key risk rules or improvements:\n\n${activeItem.textContent?.slice(0, 1200)}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>
                      {language === 'ta' ? 'AI Tutor-இடம் சுருக்கம் கேள்' : 'Ask AI Tutor to Review'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
