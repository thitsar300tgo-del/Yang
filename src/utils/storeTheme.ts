import type { BackgroundThemeOption } from '../types/store.js';

export const DEFAULT_CLASSIC_THEME_HEX = '#FDF8EE';

export const LUXURY_THEME_PALETTE: BackgroundThemeOption[] = [
  { id: 'pearl-white', label: 'Pearl White', myanmarLabel: 'ပုလဲဖြူ', color: '#FFFFFF' },
  { id: 'icy-blue', label: 'Icy Blue', myanmarLabel: 'ရေခဲပြာ', color: '#7DBFFF' },
  { id: 'royal-lavender', label: 'Royal Lavender', myanmarLabel: 'ခရမ်းနု', color: '#B794F4' },
  { id: 'rose-pink', label: 'Rose Pink', myanmarLabel: 'နှင်းဆီပန်း', color: '#FF9EBB' },
  { id: 'champagne-gold', label: 'Champagne Gold', myanmarLabel: 'ရွှေဖျော့', color: '#F7D794' },
  { id: 'mint-green', label: 'Mint Green', myanmarLabel: 'ပူစီနံစိမ်း', color: '#A7F3D0' },
  { id: 'sky-blue', label: 'Sky Blue', myanmarLabel: 'မိုးကောင်းကင်ပြာ', color: '#60A5FA' },
  { id: 'peach-coral', label: 'Peach Coral', myanmarLabel: 'မက်မွန်ပန်း', color: '#FFB6B9' },
  { id: 'royal-purple', label: 'Royal Purple', myanmarLabel: 'တော်ဝင်ခရမ်း', color: '#6A0DAD' },
  { id: 'elegant-teal', label: 'Elegant Teal', myanmarLabel: 'စိမ်းပြာရင့်', color: '#0D9488' },
  { id: 'aurora-gold', label: 'Aurora Gold', myanmarLabel: 'ရွှေတောက်ပ', color: '#FFD700' },
  { id: 'sapphire-ocean', label: 'Sapphire Ocean', myanmarLabel: 'နီလာပြာ', color: '#0B6FFF' },
  { id: 'amethyst-dream', label: 'Amethyst Dream', myanmarLabel: 'ခရမ်းရောင်တောက်', color: '#8A2BE2' },
  { id: 'ruby-rose', label: 'Ruby Rose', myanmarLabel: 'ပတ္တမြားနီ', color: '#E0115F' },
  { id: 'emerald-shine', label: 'Emerald Shine', myanmarLabel: 'မြစိမ်းတောက်', color: '#00C896' },
  { id: 'galaxy-purple', label: 'Galaxy Purple', myanmarLabel: 'နဂါးငွေ့တန်းခရမ်း', color: '#4B0082' },
  { id: 'ice-mint', label: 'Ice Mint', myanmarLabel: 'ရေခဲစိမ်းပြာ', color: '#00E6D6' },
  { id: 'sunset-peach', label: 'Sunset Peach', myanmarLabel: 'နေဝင်ဆည်းဆာ', color: '#FF7F50' },
  { id: 'royal-navy', label: 'Royal Navy', myanmarLabel: 'နက်ပြာရင့်', color: '#0A2342' },
  { id: 'blush-lavender', label: 'Blush Lavender', myanmarLabel: 'ခရမ်းဖျော့', color: '#D8B4FE' },
];

export function normalizeStoreThemeHex(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_CLASSIC_THEME_HEX;
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed) return DEFAULT_CLASSIC_THEME_HEX;

  // Handle legacy/shorthand 5-char '#7DBFF' -> exact valid 6-digit CSS hex '#7DBFFF'
  if (trimmed === '#7DBFF' || trimmed === '7DBFF') {
    return '#7DBFFF';
  }

  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  if (/^#[0-9A-F]{6}$/.test(withHash)) {
    return withHash;
  }
  if (/^#[0-9A-F]{3}$/.test(withHash)) {
    const r = withHash[1];
    const g = withHash[2];
    const b = withHash[3];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return DEFAULT_CLASSIC_THEME_HEX;
}

export function getRelativeLuminance(hexColor: string): number {
  const safe = normalizeStoreThemeHex(hexColor);
  const r = parseInt(safe.slice(1, 3), 16) / 255;
  const g = parseInt(safe.slice(3, 5), 16) / 255;
  const b = parseInt(safe.slice(5, 7), 16) / 255;
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function getStoreThemeContrastInk(hexColor: string): '#FFFFFF' | '#18181B' {
  return getRelativeLuminance(hexColor) <= 0.30 ? '#FFFFFF' : '#18181B';
}

export function getStoreThemeOption(rawHex: unknown): BackgroundThemeOption | null {
  const normalized = normalizeStoreThemeHex(rawHex);
  return (
    LUXURY_THEME_PALETTE.find(
      (item) => item.color.toUpperCase() === normalized,
    ) || null
  );
}

export function getStoreThemeDisplayName(rawHex: unknown): string {
  const normalized = normalizeStoreThemeHex(rawHex);
  if (normalized === DEFAULT_CLASSIC_THEME_HEX) {
    return 'Warm Cream (Default)';
  }
  const found = getStoreThemeOption(normalized);
  return found ? found.label : normalized;
}

export interface ComputedStoreTheme {
  exactHex: string;
  luminance: number;
  isDarkCanvas: boolean;
  isPearlWhite: boolean;
  isClassicDefault: boolean;
  cssVars: Record<string, string>;
}

export function computeStoreThemeTokens(rawHex: unknown): ComputedStoreTheme {
  const exactHex = normalizeStoreThemeHex(rawHex);
  const luminance = getRelativeLuminance(exactHex);
  const isClassicDefault = exactHex === DEFAULT_CLASSIC_THEME_HEX;
  const isPearlWhite = exactHex === '#FFFFFF';
  const isDarkCanvas = !isClassicDefault && luminance <= 0.30;
  const isReadableOnWhite = !isClassicDefault && luminance <= 0.28;

  if (isClassicDefault) {
    return {
      exactHex,
      luminance,
      isDarkCanvas: false,
      isPearlWhite: false,
      isClassicDefault: true,
      cssVars: {
        '--theme-exact': exactHex,
        '--bg-page': '#fdf8ee',
        '--bg-surface': '#ffffff',
        '--bg-subtle': '#fffaf0',
        '--bg-pill': '#fef3c7',
        '--bg-pill-ink': '#b45309',
        '--ink-main': '#292012',
        '--ink-muted': '#786446',
        '--ink-soft': '#9c8665',
        '--border-soft': '#f3e4c3',
        '--border-strong': '#e8cfa0',
        '--theme-page-ink': '#292012',
        '--theme-page-ink-muted': '#786446',
        '--theme-header-bg': '#d97706',
        '--theme-header-ink': '#ffffff',
        '--theme-header-ink-muted': 'rgba(255, 251, 235, 0.92)',
        '--theme-header-border': 'rgba(255, 255, 255, 0.20)',
        '--theme-header-pill-bg': '#292012',
        '--theme-header-pill-ink': '#fef3c7',
        '--theme-accent-bg': '#d97706',
        '--theme-accent-ink': '#ffffff',
        '--theme-accent-text': '#d97706',
        '--theme-banner-bg': '#452707',
        '--theme-banner-ink': '#ffffff',
        '--theme-banner-ink-muted': 'rgba(254, 243, 199, 0.90)',
        '--theme-banner-border': 'rgba(251, 191, 36, 0.25)',
        '--theme-card-shadow': '0 2px 8px rgba(180, 115, 12, 0.06)',
      },
    };
  }

  const contrastInkOnExact = isDarkCanvas ? '#FFFFFF' : '#18181B';
  const mutedInkOnExact = isDarkCanvas
    ? 'rgba(255, 255, 255, 0.82)'
    : 'rgba(24, 24, 27, 0.72)';

  const accentBg = isPearlWhite ? '#18181B' : exactHex;
  const accentInk = isPearlWhite ? '#FFFFFF' : contrastInkOnExact;
  const accentTextOnWhite = isPearlWhite
    ? '#18181B'
    : isReadableOnWhite
      ? exactHex
      : '#18181B';

  const bannerBg = isPearlWhite ? '#18181B' : exactHex;
  const bannerInk = isPearlWhite ? '#FFFFFF' : contrastInkOnExact;
  const bannerInkMuted = isPearlWhite
    ? 'rgba(255, 255, 255, 0.80)'
    : mutedInkOnExact;
  const bannerBorder = isPearlWhite
    ? '#27272A'
    : isDarkCanvas
      ? 'rgba(255, 255, 255, 0.28)'
      : 'rgba(24, 24, 27, 0.16)';

  return {
    exactHex,
    luminance,
    isDarkCanvas,
    isPearlWhite,
    isClassicDefault: false,
    cssVars: {
      '--theme-exact': exactHex,
      '--bg-page': exactHex,
      '--bg-surface': '#FFFFFF',
      '--bg-subtle': '#F4F5F7',
      '--bg-pill': isPearlWhite ? '#F4F4F5' : exactHex,
      '--bg-pill-ink': isPearlWhite ? '#18181B' : contrastInkOnExact,
      '--ink-main': '#18181B',
      '--ink-muted': '#52525B',
      '--ink-soft': '#71717A',
      '--border-soft': isPearlWhite ? '#E4E4E7' : 'rgba(24, 24, 27, 0.13)',
      '--border-strong': isPearlWhite ? '#D4D4D8' : 'rgba(24, 24, 27, 0.24)',
      '--theme-page-ink': contrastInkOnExact,
      '--theme-page-ink-muted': mutedInkOnExact,
      '--theme-header-bg': exactHex,
      '--theme-header-ink': contrastInkOnExact,
      '--theme-header-ink-muted': mutedInkOnExact,
      '--theme-header-border': isDarkCanvas
        ? 'rgba(255, 255, 255, 0.22)'
        : 'rgba(24, 24, 27, 0.13)',
      '--theme-header-pill-bg': isDarkCanvas ? '#FFFFFF' : '#18181B',
      '--theme-header-pill-ink': isDarkCanvas
        ? exactHex
        : isPearlWhite
          ? '#FFFFFF'
          : exactHex,
      '--theme-accent-bg': accentBg,
      '--theme-accent-ink': accentInk,
      '--theme-accent-text': accentTextOnWhite,
      '--theme-banner-bg': bannerBg,
      '--theme-banner-ink': bannerInk,
      '--theme-banner-ink-muted': bannerInkMuted,
      '--theme-banner-border': bannerBorder,
      '--theme-card-shadow': isDarkCanvas
        ? '0 4px 16px rgba(0, 0, 0, 0.24)'
        : '0 2px 10px rgba(24, 24, 27, 0.06)',
    },
  };
}

export function applyStoreThemeToDocument(rawHex: unknown): ComputedStoreTheme {
  const computed = computeStoreThemeTokens(rawHex);
  if (typeof document !== 'undefined') {
    const rootStyle = document.documentElement.style;
    for (const [key, value] of Object.entries(computed.cssVars)) {
      rootStyle.setProperty(key, value);
    }
    document.documentElement.setAttribute(
      'data-store-theme-dark',
      computed.isDarkCanvas ? 'true' : 'false',
    );
  }
  return computed;
}
