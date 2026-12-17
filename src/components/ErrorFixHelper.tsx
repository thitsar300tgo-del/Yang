import { useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  clearCapturedErrors,
  copyTextToClipboard,
  dismissAllVisibleErrors,
  dismissCapturedError,
  formatAllErrorsForAiFix,
  formatErrorForAiFix,
  useCapturedErrors,
  type CapturedAppError,
} from '../utils/errorCapture';

interface GlobalErrorBannerProps {
  onNotify?: (message: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

export function GlobalErrorBanner({ onNotify }: GlobalErrorBannerProps) {
  const allErrors = useCapturedErrors();
  const visibleErrors = allErrors.filter((item) => !item.dismissed);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (visibleErrors.length === 0) return null;

  const latest = visibleErrors[0];
  const isExpanded = expandedId === latest.id;

  const handleCopy = async (err: CapturedAppError) => {
    const ok = await copyTextToClipboard(formatErrorForAiFix(err));
    if (ok) {
      setCopiedId(err.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === err.id ? null : prev));
      }, 2200);
      onNotify?.('Error details copied. Paste into AI Studio to diagnose and fix.', 'success');
    } else {
      onNotify?.('Could not copy automatically. Please try again.', 'warn');
    }
  };

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed bottom-20 sm:bottom-5 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-24px)] max-w-[420px] max-h-[45vh] overflow-y-auto rounded-2xl bg-[var(--bg-surface)] border border-red-200 shadow-xl p-3.5 text-[var(--ink-main)]"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div className="w-8 h-8 rounded-xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center shrink-0 mt-0.5">
            <AlertCircle className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-extrabold text-red-700 truncate max-w-full leading-normal">
                {latest.action}
              </span>
              {visibleErrors.length > 1 && (
                <span className="text-[10px] font-bold text-red-600 shrink-0">
                  +{visibleErrors.length - 1} more
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--ink-main)] mt-0.5 break-words leading-relaxed">
              {latest.message}
            </p>
            {(latest.endpoint || latest.component) && (
              <p className="text-[10px] font-mono text-[var(--ink-muted)] mt-1 truncate">
                {[latest.endpoint, latest.component].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => dismissCapturedError(latest.id)}
          aria-label="Dismiss error"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {isExpanded && latest.details && (
        <pre className="mt-2.5 p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] text-[10px] font-mono text-[var(--ink-muted)] whitespace-pre-wrap break-words max-h-36 overflow-y-auto">
          {latest.details}
        </pre>
      )}

      <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => void handleCopy(latest)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--ink-main)] text-white text-[11px] font-bold hover:brightness-110 cursor-pointer"
          >
            {copiedId === latest.id ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-300" />
                <span>Copied for AI Fix</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Error for AI Fix</span>
              </>
            )}
          </button>

          {latest.onRetry && (
            <button
              type="button"
              onClick={() => {
                const retryFn = latest.onRetry;
                dismissCapturedError(latest.id);
                if (retryFn) void retryFn();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[11px] font-bold text-[var(--ink-main)] hover:bg-[var(--bg-pill)] cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {latest.details && (
            <button
              type="button"
              onClick={() => setExpandedId(isExpanded ? null : latest.id)}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg text-[10px] font-bold text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <span>{isExpanded ? 'Hide' : 'Details'}</span>
              {isExpanded ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          )}

          {visibleErrors.length > 1 && (
            <button
              type="button"
              onClick={() => dismissAllVisibleErrors()}
              className="px-2 py-1 rounded-lg text-[10px] font-bold text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              Dismiss all
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface AdminErrorInspectorProps {
  forceOpen?: boolean;
  onClosePanel?: () => void;
  onNotify?: (message: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

export function AdminErrorInspector({
  forceOpen = false,
  onClosePanel,
  onNotify,
}: AdminErrorInspectorProps) {
  const allErrors = useCapturedErrors();
  const activeErrors = allErrors.filter((item) => !item.dismissed);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const listToShow = forceOpen ? allErrors : activeErrors;

  if (!forceOpen && activeErrors.length === 0) {
    return null;
  }

  const handleCopyOne = async (err: CapturedAppError) => {
    const ok = await copyTextToClipboard(formatErrorForAiFix(err));
    if (ok) {
      setCopiedKey(err.id);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === err.id ? null : prev));
      }, 2200);
      onNotify?.('Error details copied for AI Fix.', 'success');
    } else {
      onNotify?.('Failed to copy to clipboard.', 'warn');
    }
  };

  const handleCopyAll = async () => {
    if (listToShow.length === 0) return;
    const ok = await copyTextToClipboard(formatAllErrorsForAiFix(listToShow));
    if (ok) {
      setCopiedKey('all');
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === 'all' ? null : prev));
      }, 2200);
      onNotify?.('All captured error logs copied for AI Fix.', 'success');
    } else {
      onNotify?.('Failed to copy to clipboard.', 'warn');
    }
  };

  return (
    <div
      role="region"
      aria-label="Captured Error Inspector"
      className="rounded-2xl bg-red-50/90 border border-red-200 p-3 space-y-2.5 text-[var(--ink-main)]"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <div className="text-xs font-extrabold text-red-900">
            Error Capture &amp; AI Fix Helper ({listToShow.length})
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {listToShow.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => void handleCopyAll()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--ink-main)] text-white text-[10px] font-bold hover:brightness-110 cursor-pointer"
              >
                {copiedKey === 'all' ? (
                  <Check className="w-3 h-3 text-emerald-300" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copiedKey === 'all' ? 'Copied All' : 'Copy All for AI Fix'}</span>
              </button>

              <button
                type="button"
                onClick={() => clearCapturedErrors()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-red-200 text-[10px] font-bold text-red-700 hover:bg-red-100 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear</span>
              </button>
            </>
          )}

          {onClosePanel && (
            <button
              type="button"
              onClick={onClosePanel}
              aria-label="Close error log"
              className="w-6 h-6 rounded-lg flex items-center justify-center text-red-700 hover:bg-red-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {listToShow.length === 0 ? (
        <div className="rounded-xl bg-white/90 border border-red-100 px-3 py-2.5 text-[11px] text-[var(--ink-muted)]">
          No runtime, API, or database errors captured in this session.
        </div>
      ) : (
        <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
          {listToShow.map((err) => {
            const expanded = expandedId === err.id;
            return (
              <div
                key={err.id}
                className="rounded-xl bg-white border border-red-200/80 p-2.5 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-extrabold text-red-800 break-words">
                      {err.action}
                      {err.endpoint ? (
                        <span className="ml-1.5 font-mono text-[10px] font-semibold text-red-600">
                          ({err.endpoint})
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-[var(--ink-main)] mt-0.5 break-words">
                      {err.message}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyOne(err)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--ink-main)] text-white text-[10px] font-bold hover:brightness-110 cursor-pointer"
                    >
                      {copiedKey === err.id ? (
                        <Check className="w-3 h-3 text-emerald-300" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedKey === err.id ? 'Copied' : 'Copy Error for AI Fix'}</span>
                    </button>

                    {!err.dismissed && (
                      <button
                        type="button"
                        onClick={() => dismissCapturedError(err.id)}
                        aria-label="Dismiss item"
                        className="w-6 h-6 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between text-[10px] text-[var(--ink-muted)]">
                  <span>{new Date(err.timestamp).toLocaleTimeString()}</span>
                  {err.details && (
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : err.id)}
                      className="font-bold text-red-700 hover:underline cursor-pointer"
                    >
                      {expanded ? 'Hide details' : 'Show details'}
                    </button>
                  )}
                </div>

                {expanded && err.details && (
                  <pre className="p-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-soft)] text-[10px] font-mono text-[var(--ink-muted)] whitespace-pre-wrap break-words max-h-28 overflow-y-auto">
                    {err.details}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
