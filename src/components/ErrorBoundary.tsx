import React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import {
  clearCachesAndReloadGuarded,
  isDynamicImportError,
  isReactInstanceMismatchError,
} from '../utils/lazyWithRetry';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  onRecoverHome?: () => void;
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
        ? error
        : 'Unexpected rendering error occurred.';
    return {
      hasError: true,
      errorMessage: message,
    };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  componentDidCatch(error: unknown): void {
    console.error('UI ErrorBoundary caught error:', error);
    if (isDynamicImportError(error) || isReactInstanceMismatchError(error)) {
      void clearCachesAndReloadGuarded();
    }
  }

  private handleRetry = () => {
    if (
      isDynamicImportError(this.state.errorMessage) ||
      isReactInstanceMismatchError(this.state.errorMessage)
    ) {
      void this.handleHardReload();
      return;
    }
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleRecoverHome = () => {
    if (
      isDynamicImportError(this.state.errorMessage) ||
      isReactInstanceMismatchError(this.state.errorMessage)
    ) {
      void this.handleHardReload();
      return;
    }
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onRecoverHome) {
      this.props.onRecoverHome();
    }
  };

  private handleHardReload = async () => {
    try {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
      }
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
      }
    } catch {
      // Ignore cache cleanup errors and proceed to reload
    }
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-[320px] w-full flex items-center justify-center p-4 bg-slate-950 text-slate-100">
        <div className="max-w-md w-full bg-slate-900 border border-rose-500/40 rounded-2xl p-6 shadow-2xl space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center shrink-0 text-rose-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white">
                {this.props.fallbackTitle || 'View Recovery Needed'}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Something went wrong while loading this view. Your trading data is safe — try recovering below.
              </p>
            </div>
          </div>

          {this.state.errorMessage && (
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono text-rose-300 break-words">
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry View</span>
            </button>

            {this.props.onRecoverHome && (
              <button
                type="button"
                onClick={this.handleRecoverHome}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Home className="w-3.5 h-3.5 text-cyan-400" />
                <span>Dashboard</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void this.handleHardReload()}
              className="px-3.5 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 text-amber-300 border border-amber-500/40 font-semibold text-xs cursor-pointer"
            >
              Clear Cache &amp; Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
