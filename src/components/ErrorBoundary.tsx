import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Check, Copy, RefreshCw, Trash2 } from 'lucide-react';
import {
  captureAppError,
  copyTextToClipboard,
  formatErrorForAiFix,
  type CapturedAppError,
} from '../utils/errorCapture';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  capturedError: CapturedAppError | null;
  copied: boolean;
}

const APP_CACHE_KEYS = [
  'yanyan_user_v1',
  'yanyan_wallet_mmk_v1',
  'yanyan_saved_ids_v1',
  'yanyan_orders_v1',
  'yanyan_recharges_v1',
  'yanyan_messages_v1',
  'yanyan_order_counter_v1',
  'yanyan_recharge_counter_v1',
  'yanyan_shop_settings_v1',
  'yanyan_games_catalog_v1',
  'yanyan_payment_accounts_v1',
  'yanyan_promo_slides_v1',
  'yanyan_vip_claims_v1',
  'yanyan_admin_pin_v1',
];

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    capturedError: null,
    copied: false,
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage:
        error instanceof Error && error.message
          ? error.message
          : 'Unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Application render error:', error, errorInfo);
    const captured = captureAppError({
      source: 'react',
      action: 'React Render Error',
      error,
      component: 'ErrorBoundary',
      details: errorInfo.componentStack || undefined,
    });
    if (captured) {
      this.setState({ capturedError: captured });
    }
  }

  handleCopyForAi = async () => {
    const fallback: CapturedAppError = this.state.capturedError || {
      id: 'render-crash',
      source: 'react',
      action: 'React Render Error',
      message: this.state.errorMessage || 'Unexpected application error occurred.',
      route: typeof window !== 'undefined' ? window.location.pathname : '/',
      timestamp: new Date().toISOString(),
      dismissed: false,
    };
    const ok = await copyTextToClipboard(formatErrorForAiFix(fallback));
    if (ok) {
      this.setState({ copied: true });
      window.setTimeout(() => {
        this.setState({ copied: false });
      }, 2200);
    }
  };

  handleReload = () => {
    window.location.reload();
  };

  handleClearCacheAndReload = () => {
    try {
      APP_CACHE_KEYS.forEach((key) => {
        window.localStorage.removeItem(key);
      });
    } catch {
      // Ignore storage access failures
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[var(--bg-page)] text-[var(--theme-page-ink)] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-2xl p-6 shadow-lg space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-extrabold text-[var(--ink-main)]">
                စာမျက်နှာ ဖွင့်ရာတွင် အမှားဖြစ်ပေါ်နေပါသည်
              </h1>
              <p className="text-xs text-[var(--ink-muted)] mt-1 leading-relaxed">
                Application encountered an unexpected error. You can copy the error report for AI Fix, reload, or clear cached browser data.
              </p>
            </div>
          </div>

          {this.state.errorMessage && (
            <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] p-3 text-xs font-mono text-red-700 break-words">
              {this.state.errorMessage}
            </div>
          )}

          <button
            type="button"
            onClick={() => void this.handleCopyForAi()}
            className="w-full h-10 rounded-xl bg-[var(--ink-main)] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-110 cursor-pointer"
          >
            {this.state.copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-300" />
                <span>Copied Error for AI Fix</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Copy Error for AI Fix</span>
              </>
            )}
          </button>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="flex-1 h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload App (ပြန်ဖွင့်မည်)</span>
            </button>
            <button
              type="button"
              onClick={this.handleClearCacheAndReload}
              className="flex-1 h-11 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--ink-main)] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[var(--bg-pill)] cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Clear Cache &amp; Reload</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
