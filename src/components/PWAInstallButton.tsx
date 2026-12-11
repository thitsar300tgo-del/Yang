import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  return (
    <>
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 shadow-[var(--theme-card-shadow)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--ink-main)] truncate">
              Install App
            </div>
            <div className="text-[11px] text-[var(--ink-muted)] truncate">
              {isIOS
                ? 'iPhone / iPad Home Screen တွင် ထည့်သွင်းအသုံးပြုရန်'
                : 'ဖုန်း Home Screen ပေါ်တွင် App အဖြစ် ထည့်သွင်းအသုံးပြုရန်'}
            </div>
          </div>
        </div>

        {isInstallable ? (
          <button
            type="button"
            onClick={() => void install()}
            className="px-3.5 py-2 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 hover:brightness-95 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Install</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className="px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs font-bold text-[var(--ink-main)] inline-flex items-center gap-1.5 shrink-0 hover:brightness-95 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[var(--theme-accent-text)]" />
            <span>Add to Home</span>
          </button>
        )}
      </div>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-[var(--ink-main)]">
                Add to iPhone / iPad Home Screen
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--ink-soft)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
              1. Safari browser ၏ အောက်ခြေရှိ <strong>Share</strong> ခလုတ်ကို နှိပ်ပါ။
              <br />
              2. အောက်သို့ ဆွဲချပြီး <strong>Add to Home Screen</strong> ကို ရွေးချယ်ပါ။
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full h-10 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}
