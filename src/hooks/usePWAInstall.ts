import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DAILY_DISMISS_STORAGE_KEY = 'yanyan_pwa_install_dismissed_date_v1';

function getLocalCalendarDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function detectStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function detectEmbeddedPreview(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.self !== window.top) return true;
  } catch {
    return true;
  }
  const host = window.location.hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.includes('ais-dev') ||
    host.includes('ais-pre') ||
    host.includes('scf.usercontent') ||
    host.includes('aistudio')
  );
}

function readDismissedDate(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(DAILY_DISMISS_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandaloneMode());
  const [isEmbeddedPreview] = useState<boolean>(() => detectEmbeddedPreview());
  const [isIOS, setIsIOS] = useState<boolean>(false);
  const [isDismissedToday, setIsDismissedToday] = useState<boolean>(
    () => readDismissedDate() === getLocalCalendarDateKey(),
  );

  useEffect(() => {
    setIsInstalled(detectStandaloneMode());

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIOSDevice);

    const todayKey = getLocalCalendarDateKey();
    setIsDismissedToday(readDismissedDate() === todayKey);

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true);
      }
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const checkDayRollover = () => {
      setIsDismissedToday(readDismissedDate() === getLocalCalendarDateKey());
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('focus', checkDayRollover);
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleDisplayModeChange);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('focus', checkDayRollover);
      if (typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', handleDisplayModeChange);
      }
    };
  }, []);

  const dismissDailyPrompt = useCallback(() => {
    const todayKey = getLocalCalendarDateKey();
    try {
      window.localStorage.setItem(DAILY_DISMISS_STORAGE_KEY, todayKey);
    } catch {
      // Ignore storage quota errors gracefully
    }
    setIsDismissedToday(true);
  }, []);

  const install = useCallback(async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    dismissDailyPrompt();
    return false;
  }, [deferredPrompt, dismissDailyPrompt]);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isEmbeddedPreview,
    isIOS,
    isDismissedToday,
    dismissDailyPrompt,
    install,
  };
}
