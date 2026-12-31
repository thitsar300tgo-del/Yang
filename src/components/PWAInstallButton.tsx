import { useEffect, useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  shopName?: string;
  shopLogo?: string;
}

export function PWAInstallButton({ shopName, shopLogo }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [logoSrc, setLogoSrc] = useState(shopLogo || '/pwa-192x192.png');

  useEffect(() => {
    setLogoSrc(shopLogo || '/pwa-192x192.png');
  }, [shopLogo]);

  if (isInstalled) {
    return null;
  }

  return (
    <>
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 shadow-[var(--theme-card-shadow)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] overflow-hidden flex items-center justify-center shrink-0">
            <img
              src={logoSrc}
              alt={shopName || 'Yan Yan Gaming Shop'}
              referrerPolicy="no-referrer"
              onError={() => {
                if (logoSrc !== '/pwa-192x192.png') {
                  setLogoSrc('/pwa-192x192.png');
                }
              }}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--ink-main)] truncate">
              Install {shopName || 'App'}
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
            onClick={() => setShowGuide(true)}
            className="px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs font-bold text-[var(--ink-main)] inline-flex items-center gap-1.5 shrink-0 hover:brightness-95 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[var(--theme-accent-text)]" />
            <span>Add to Home</span>
          </button>
        )}
      </div>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setShowGuide(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={logoSrc}
                  alt={shopName || 'Yan Yan Gaming Shop'}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-xl object-cover border border-[var(--border-soft)] shrink-0"
                />
                <h3 className="text-sm font-extrabold text-[var(--ink-main)] truncate">
                  {isIOS ? 'Add to iPhone / iPad' : 'Install App on Home Screen'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--ink-soft)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                1. Safari browser ၏ အောက်ခြေရှိ <strong>Share</strong> ခလုတ်ကို နှိပ်ပါ။
                <br />
                2. အောက်သို့ ဆွဲချပြီး <strong>Add to Home Screen</strong> ကို ရွေးချယ်ပါ။
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                1. Browser ညာဘက်အပေါ်ထောင့်ရှိ Menu (<strong>⋮</strong>) ခလုတ်ကို နှိပ်ပါ။
                <br />
                2. <strong>Install app</strong> သို့မဟုတ် <strong>Add to Home screen</strong> ကို ရွေးချယ်ပါ။
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold cursor-pointer"
            >
              နားလည်ပါပြီ (Close)
            </button>
          </div>
        </div>
      )}
    </>
  );
}

interface DailyPWAInstallPromptProps {
  shopName?: string;
  shopLogo?: string;
  onNotify?: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

export function DailyPWAInstallPrompt({
  shopName,
  shopLogo,
  onNotify,
}: DailyPWAInstallPromptProps) {
  const {
    isInstallable,
    isInstalled,
    isEmbeddedPreview,
    isIOS,
    isDismissedToday,
    dismissDailyPrompt,
    install,
  } = usePWAInstall();
  const [readyToShow, setReadyToShow] = useState(false);
  const [showManualSteps, setShowManualSteps] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [logoSrc, setLogoSrc] = useState(shopLogo || '/pwa-192x192.png');

  useEffect(() => {
    setLogoSrc(shopLogo || '/pwa-192x192.png');
  }, [shopLogo]);

  useEffect(() => {
    if (isInstalled || isDismissedToday || isEmbeddedPreview) {
      setReadyToShow(false);
      return;
    }
    let timer: number | null = null;
    let triggered = false;

    const scheduleAfterInteraction = () => {
      if (triggered) return;
      triggered = true;
      window.removeEventListener('pointerdown', scheduleAfterInteraction);
      window.removeEventListener('keydown', scheduleAfterInteraction);
      window.removeEventListener('scroll', scheduleAfterInteraction);
      timer = window.setTimeout(() => {
        setReadyToShow(true);
      }, 12000);
    };

    window.addEventListener('pointerdown', scheduleAfterInteraction, { passive: true });
    window.addEventListener('keydown', scheduleAfterInteraction, { passive: true });
    window.addEventListener('scroll', scheduleAfterInteraction, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', scheduleAfterInteraction);
      window.removeEventListener('keydown', scheduleAfterInteraction);
      window.removeEventListener('scroll', scheduleAfterInteraction);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [isInstalled, isDismissedToday, isEmbeddedPreview]);

  if (isInstalled || isDismissedToday || isEmbeddedPreview || !readyToShow) {
    return null;
  }

  const displayName = shopName || 'Yan Yan Gaming Shop';

  const handleInstallClick = async () => {
    if (isInstallable) {
      setIsInstalling(true);
      try {
        const accepted = await install();
        if (accepted) {
          onNotify?.(`${displayName} App ကို Home Screen တွင် ထည့်သွင်းပြီးပါပြီ။`, 'success');
        }
      } finally {
        setIsInstalling(false);
      }
      return;
    }
    setShowManualSteps((prev) => !prev);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-pwa-install-title"
      onClick={dismissDailyPrompt}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[400px] rounded-3xl sm:rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl p-4 sm:p-5 space-y-4"
      >
        {/* Top Row: Website Logo + Title + Daily Dismiss X */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] shadow-xs overflow-hidden flex items-center justify-center shrink-0">
              <img
                src={logoSrc}
                alt={displayName}
                referrerPolicy="no-referrer"
                onError={() => {
                  if (logoSrc !== '/pwa-192x192.png') {
                    setLogoSrc('/pwa-192x192.png');
                  }
                }}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[var(--theme-accent-text)]">
                <Smartphone className="w-3 h-3" />
                <span>Install Web App</span>
              </div>
              <h2
                id="daily-pwa-install-title"
                className="text-sm font-extrabold text-[var(--ink-main)] truncate mt-0.5"
              >
                {displayName}
              </h2>
              <p className="text-[11px] text-[var(--ink-muted)] leading-snug mt-0.5">
                Home Screen ပေါ်တွင် App အဖြစ် ထည့်သွင်းပြီး ပိုမိုမြန်ဆန်စွာ အသုံးပြုပါ။
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={dismissDailyPrompt}
            aria-label="Close install app prompt for today"
            className="w-10 h-10 -mr-1.5 -mt-1.5 rounded-xl flex items-center justify-center text-[var(--ink-soft)] hover:text-[var(--ink-main)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Manual Browser Instructions when native prompt isn't auto-exposed (e.g., iOS Safari or fallback) */}
        {(showManualSteps || isIOS) && !isInstallable && (
          <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] p-3 text-[11px] leading-relaxed text-[var(--ink-main)] space-y-1.5">
            {isIOS ? (
              <>
                <div className="font-bold flex items-center gap-1.5">
                  <Share className="w-3.5 h-3.5 text-[var(--theme-accent-text)] shrink-0" />
                  <span>iPhone / iPad (Safari) တွင် ထည့်သွင်းနည်း</span>
                </div>
                <p className="text-[var(--ink-muted)]">
                  1. Browser အောက်ခြေရှိ <strong>Share</strong> ခလုတ်ကို နှိပ်ပါ။
                  <br />
                  2. <strong>Add to Home Screen</strong> ကို ရွေးချယ်ပြီး <strong>Add</strong> နှိပ်ပါ။
                </p>
              </>
            ) : (
              <>
                <div className="font-bold flex items-center gap-1.5">
                  <MoreVertical className="w-3.5 h-3.5 text-[var(--theme-accent-text)] shrink-0" />
                  <span>Browser မှတစ်ဆင့် ထည့်သွင်းနည်း</span>
                </div>
                <p className="text-[var(--ink-muted)]">
                  1. Browser ညာဘက်အပေါ် Menu (<strong>⋮</strong>) ကို နှိပ်ပါ။
                  <br />
                  2. <strong>Install app</strong> သို့မဟုတ် <strong>Add to Home screen</strong> ကို ရွေးချယ်ပါ။
                </p>
              </>
            )}
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={dismissDailyPrompt}
            className="flex-1 h-11 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs font-bold text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
          >
            နောက်မှ (Later)
          </button>
          <button
            type="button"
            disabled={isInstalling}
            onClick={() => void handleInstallClick()}
            className="flex-[1.35] h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm hover:brightness-95 active:scale-[0.98] disabled:opacity-60 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>
              {isInstalling
                ? 'Installing...'
                : isInstallable
                  ? 'Install App'
                  : showManualSteps
                    ? 'Hide Guide'
                    : 'ထည့်သွင်းနည်းကြည့်မည်'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
