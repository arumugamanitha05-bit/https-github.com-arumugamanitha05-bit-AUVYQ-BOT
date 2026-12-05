import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X, CheckCircle2, Copy, Check } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { Language } from '../services/languageService';

interface PWAInstallButtonProps {
  language?: Language;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ language = 'en' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled) {
    return null;
  }

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setShowGuideModal(true);
  };

  const handleCopyUrl = () => {
    if (!currentOrigin || typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(currentOrigin).then(() => {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    }).catch(() => {});
  };

  const buttonLabel = isInstallable
    ? language === 'ta'
      ? 'App நிறுவு'
      : 'Install App'
    : language === 'ta'
    ? 'Android App'
    : 'Android App';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`flex items-center gap-1.5 p-1.5 sm:px-3 sm:py-2 text-xs font-mono font-bold rounded-xl border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
          isInstallable
            ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/40'
            : 'bg-slate-900 hover:bg-slate-800 text-cyan-300 border-slate-800 hover:border-slate-700'
        }`}
        title={
          isInstallable
            ? 'Install AUVYQ Bot as a standalone Android / Desktop App'
            : 'Install on Android / Generate APK Package'
        }
        aria-label={buttonLabel}
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-400" />
        )}
        <span className="hidden sm:inline">{buttonLabel}</span>
      </button>

      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4 text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    {isIOS
                      ? 'Install on iPhone / iPad'
                      : language === 'ta'
                      ? 'Android App & APK வழிகாட்டி'
                      : 'Install on Android & APK Packaging'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {isIOS
                      ? 'Add AUVYQ Bot to your iOS Home Screen'
                      : 'PWA-ready for 1-tap Chrome install or PWABuilder APK'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5 text-xs text-slate-300 space-y-2">
                <p>1. Tap the <strong>Share</strong> icon in the Safari toolbar.</p>
                <p>2. Scroll down and tap <strong>Add to Home Screen</strong>.</p>
                <p>3. Tap <strong>Add</strong> to launch AUVYQ Bot full-screen.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5 text-xs text-slate-300 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-emerald-400 font-bold uppercase tracking-wider text-[11px]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Option 1: Direct Android Install (No APK Needed)</span>
                  </div>
                  <p className="text-slate-300 leading-relaxed">
                    Open this app URL in <strong>Google Chrome</strong> on Android, tap the{' '}
                    <strong>⋮ menu</strong> (top-right), and select{' '}
                    <strong>Add to Home screen / Install app</strong>. It installs cleanly with its app icon and runs full-screen.
                  </p>
                </div>

                <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5 text-xs text-slate-300 space-y-2">
                  <div className="font-bold text-cyan-300 uppercase tracking-wider text-[11px]">
                    Option 2: Package as Signed Android .APK
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    Because this web environment cannot compile native Android binaries locally, use the published Shared App URL in{' '}
                    <strong className="text-slate-200">pwabuilder.com</strong> (Android TWA) or{' '}
                    <strong className="text-slate-200">Bubblewrap CLI</strong> to export an installable <code className="text-cyan-300">.apk</code>.
                  </p>
                  {currentOrigin && (
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-2 font-mono text-[11px] text-slate-300">
                      <span className="truncate">{currentOrigin}</span>
                      <button
                        type="button"
                        onClick={handleCopyUrl}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 shrink-0 cursor-pointer"
                      >
                        {copiedUrl ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full rounded-xl bg-slate-800 hover:bg-slate-700 py-2 text-xs font-bold text-white transition-colors cursor-pointer"
            >
              {language === 'ta' ? 'மூடு' : 'Close'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-5 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-mono font-bold text-slate-950 shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      <span>Offline Mode — Cached UI Active</span>
    </div>
  );
};
