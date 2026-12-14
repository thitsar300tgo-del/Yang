import type { BackgroundThemeOption } from '../types/store.js';

export const DEFAULT_CLASSIC_THEME_HEX = '#FDF8EE';

export interface LuxuryThemeDefinition extends BackgroundThemeOption {
  accentEnd: string;
  bgBase: string;
  bgGradient: string;
  headerGradient: string;
  bannerGradient: string;
  navGlassBg: string;
  cardBg: string;
  cardBorder: string;
  accentGradient: string;
  accentText: string;
  accentInk: string;
  metallicTextGradient: string;
  glowShadow: string;
  accentGlowShadow: string;
  glowColor: string;
}

export const LUXURY_THEME_PALETTE: LuxuryThemeDefinition[] = [
  {
    id: 'pearl-rose',
    label: 'Pearl Rose 💖',
    myanmarLabel: 'ပုလဲနှင်းဆီ',
    color: '#FF85A2',
    accentEnd: '#FFC2D1',
    bgBase: '#210715',
    bgGradient:
      'radial-gradient(circle at 16% 14%, rgba(255, 194, 209, 0.17) 0%, transparent 42%), radial-gradient(circle at 84% 80%, rgba(255, 133, 162, 0.14) 0%, transparent 46%), linear-gradient(135deg, #1c0512 0%, #3a0d24 50%, #15020c 100%)',
    headerGradient:
      'linear-gradient(90deg, rgba(28, 5, 18, 0.92) 0%, rgba(58, 13, 36, 0.92) 100%)',
    bannerGradient:
      'linear-gradient(135deg, rgba(255, 133, 162, 0.16) 0%, rgba(58, 13, 36, 0.85) 100%)',
    navGlassBg: 'rgba(28, 5, 18, 0.90)',
    cardBg: 'rgba(255, 133, 162, 0.08)',
    cardBorder: 'rgba(255, 133, 162, 0.25)',
    accentGradient: 'linear-gradient(135deg, #FF85A2 0%, #FFC2D1 100%)',
    accentText: '#FFC2D1',
    accentInk: '#2D0518',
    metallicTextGradient:
      'linear-gradient(135deg, #FFF5F8 0%, #FFC2D1 52%, #FF85A2 100%)',
    glowShadow: '0 8px 30px rgba(255, 133, 162, 0.18)',
    accentGlowShadow: '0 4px 20px rgba(255, 133, 162, 0.34)',
    glowColor: 'rgba(255, 133, 162, 0.40)',
  },
  {
    id: 'icy-blue',
    label: 'Icy Blue 💙',
    myanmarLabel: 'ရေခဲနီလာပြာ',
    color: '#00D2FF',
    accentEnd: '#33B5FF',
    bgBase: '#04142E',
    bgGradient:
      'radial-gradient(circle at 18% 12%, rgba(51, 181, 255, 0.16) 0%, transparent 42%), radial-gradient(circle at 84% 82%, rgba(0, 210, 255, 0.13) 0%, transparent 46%), linear-gradient(135deg, #020f26 0%, #061c3d 50%, #010a17 100%)',
    headerGradient:
      'linear-gradient(90deg, rgba(2, 15, 38, 0.92) 0%, rgba(6, 28, 61, 0.92) 100%)',
    bannerGradient:
      'linear-gradient(135deg, rgba(0, 145, 255, 0.18) 0%, rgba(6, 28, 61, 0.86) 100%)',
    navGlassBg: 'rgba(2, 15, 38, 0.90)',
    cardBg: 'rgba(0, 145, 255, 0.08)',
    cardBorder: 'rgba(0, 145, 255, 0.25)',
    accentGradient: 'linear-gradient(135deg, #00D2FF 0%, #33B5FF 100%)',
    accentText: '#7CE2FF',
    accentInk: '#01172E',
    metallicTextGradient:
      'linear-gradient(135deg, #F0FAFF 0%, #7CE2FF 50%, #00D2FF 100%)',
    glowShadow: '0 8px 30px rgba(0, 145, 255, 0.18)',
    accentGlowShadow: '0 4px 20px rgba(0, 210, 255, 0.34)',
    glowColor: 'rgba(0, 210, 255, 0.38)',
  },
  {
    id: 'royal-lavender',
    label: 'Royal Lavender 💜',
    myanmarLabel: 'တော်ဝင်ခရမ်းနု',
    color: '#C77DFF',
    accentEnd: '#9D4EDD',
    bgBase: '#140724',
    bgGradient:
      'radial-gradient(circle at 16% 14%, rgba(199, 125, 255, 0.17) 0%, transparent 42%), radial-gradient(circle at 84% 80%, rgba(157, 78, 221, 0.15) 0%, transparent 46%), linear-gradient(135deg, #0d041a 0%, #1c0a33 50%, #06020c 100%)',
    headerGradient:
      'linear-gradient(90deg, rgba(13, 4, 26, 0.92) 0%, rgba(28, 10, 51, 0.92) 100%)',
    bannerGradient:
      'linear-gradient(135deg, rgba(157, 78, 221, 0.18) 0%, rgba(28, 10, 51, 0.86) 100%)',
    navGlassBg: 'rgba(13, 4, 26, 0.90)',
    cardBg: 'rgba(157, 78, 221, 0.08)',
    cardBorder: 'rgba(157, 78, 221, 0.25)',
    accentGradient: 'linear-gradient(135deg, #C77DFF 0%, #9D4EDD 100%)',
    accentText: '#E0AAFF',
    accentInk: '#140429',
    metallicTextGradient:
      'linear-gradient(135deg, #FAF5FF 0%, #E0AAFF 50%, #C77DFF 100%)',
    glowShadow: '0 8px 30px rgba(157, 78, 221, 0.22)',
    accentGlowShadow: '0 4px 20px rgba(199, 125, 255, 0.34)',
    glowColor: 'rgba(199, 125, 255, 0.40)',
  },
  {
    id: 'gold-champagne',
    label: 'Gold Champagne 💛',
    myanmarLabel: 'ရွှေစင်ရှန်ပိန်',
    color: '#FFD700',
    accentEnd: '#D4AF37',
    bgBase: '#1C1203',
    bgGradient:
      'radial-gradient(circle at 18% 14%, rgba(255, 215, 0, 0.15) 0%, transparent 42%), radial-gradient(circle at 82% 80%, rgba(212, 175, 55, 0.14) 0%, transparent 46%), linear-gradient(135deg, #140d02 0%, #291a05 50%, #0d0801 100%)',
    headerGradient:
      'linear-gradient(90deg, rgba(20, 13, 2, 0.92) 0%, rgba(41, 26, 5, 0.92) 100%)',
    bannerGradient:
      'linear-gradient(135deg, rgba(212, 175, 55, 0.18) 0%, rgba(41, 26, 5, 0.88) 100%)',
    navGlassBg: 'rgba(20, 13, 2, 0.90)',
    cardBg: 'rgba(212, 175, 55, 0.08)',
    cardBorder: 'rgba(212, 175, 55, 0.25)',
    accentGradient: 'linear-gradient(135deg, #FFD700 0%, #D4AF37 100%)',
    accentText: '#FFE47A',
    accentInk: '#1F1302',
    metallicTextGradient:
      'linear-gradient(135deg, #FFFBEB 0%, #FFE47A 50%, #D4AF37 100%)',
    glowShadow: '0 8px 30px rgba(212, 175, 55, 0.20)',
    accentGlowShadow: '0 4px 20px rgba(255, 215, 0, 0.32)',
    glowColor: 'rgba(255, 215, 0, 0.38)',
  },
  {
    id: 'mint-dream',
    label: 'Mint Dream 💚',
    myanmarLabel: 'မြစိမ်းအိပ်မက်',
    color: '#00F5D4',
    accentEnd: '#2EC4B6',
    bgBase: '#041C13',
    bgGradient:
      'radial-gradient(circle at 16% 14%, rgba(0, 245, 212, 0.15) 0%, transparent 42%), radial-gradient(circle at 84% 80%, rgba(46, 196, 182, 0.13) 0%, transparent 46%), linear-gradient(135deg, #02140e 0%, #062b1e 50%, #010d07 100%)',
    headerGradient:
      'linear-gradient(90deg, rgba(2, 20, 14, 0.92) 0%, rgba(6, 43, 30, 0.92) 100%)',
    bannerGradient:
      'linear-gradient(135deg, rgba(0, 245, 212, 0.16) 0%, rgba(6, 43, 30, 0.86) 100%)',
    navGlassBg: 'rgba(2, 20, 14, 0.90)',
    cardBg: 'rgba(0, 245, 212, 0.08)',
    cardBorder: 'rgba(0, 245, 212, 0.25)',
    accentGradient: 'linear-gradient(135deg, #00F5D4 0%, #2EC4B6 100%)',
    accentText: '#7BFCE8',
    accentInk: '#022117',
    metallicTextGradient:
      'linear-gradient(135deg, #ECFDF5 0%, #7BFCE8 50%, #00F5D4 100%)',
    glowShadow: '0 8px 30px rgba(0, 245, 212, 0.18)',
    accentGlowShadow: '0 4px 20px rgba(0, 245, 212, 0.32)',
    glowColor: 'rgba(0, 245, 212, 0.38)',
  },
  {
    id: 'sky-purple',
    label: 'Sky Purple 🔮',
    myanmarLabel: 'ကောင်းကင်ခရမ်း',
    color: '#E0AAFF',
    accentEnd: '#9D4EDD',
    bgBase: '#150526',
    bgGradient:
      'radial-gradient(circle at 16% 14%, rgba(224, 170, 255, 0.16) 0%, transparent 42%), radial-gradient(circle at 84% 80%, rgba(123, 44, 191, 0.16) 0%, transparent 46%), linear-gradient(135deg, #0e031a 0%, #200738 50%, #07010d 100%)',
    headerGradient:
      'linear-gradient(90deg, rgba(14, 3, 26, 0.92) 0%, rgba(32, 7, 56, 0.92) 100%)',
    bannerGradient:
      'linear-gradient(135deg, rgba(123, 44, 191, 0.20) 0%, rgba(32, 7, 56, 0.86) 100%)',
    navGlassBg: 'rgba(14, 3, 26, 0.90)',
    cardBg: 'rgba(123, 44, 191, 0.08)',
    cardBorder: 'rgba(123, 44, 191, 0.25)',
    accentGradient: 'linear-gradient(135deg, #E0AAFF 0%, #9D4EDD 100%)',
    accentText: '#ECC7FF',
    accentInk: '#19052B',
    metallicTextGradient:
      'linear-gradient(135deg, #FDF4FF 0%, #ECC7FF 50%, #C77DFF 100%)',
    glowShadow: '0 8px 30px rgba(123, 44, 191, 0.24)',
    accentGlowShadow: '0 4px 20px rgba(224, 170, 255, 0.34)',
    glowColor: 'rgba(224, 170, 255, 0.38)',
  },
  {
    id: 'rose-gold',
    label: 'Rose Gold 💕',
    myanmarLabel: 'နှင်းဆီရွှေရောင်',
    color: '#F4A261',
    accentEnd: '#B76E79',
    bgBase: '#20090F',
    bgGradient:
      'radial-gradient(circle at 16% 14%, rgba(255, 183, 197, 0.15) 0%, transparent 42%), radial-gradient(circle at 84% 80%, rgba(244, 162, 97, 0.13) 0%, transparent 46%), linear-gradient(135deg, #17070b 0%, #2e1017 50%, #0f0306 100%)',
    headerGradient:
      'linear-gradient(90deg, rgba(23, 7, 11, 0.92) 0%, rgba(46, 16, 23, 0.92) 100%)',
    bannerGradient:
      'linear-gradient(135deg, rgba(255, 183, 197, 0.16) 0%, rgba(46, 16, 23, 0.86) 100%)',
    navGlassBg: 'rgba(23, 7, 11, 0.90)',
    cardBg: 'rgba(255, 183, 197, 0.08)',
    cardBorder: 'rgba(255, 183, 197, 0.25)',
    accentGradient: 'linear-gradient(135deg, #F4A261 0%, #B76E79 100%)',
    accentText: '#FFD0C7',
    accentInk: '#21080E',
    metallicTextGradient:
      'linear-gradient(135deg, #FFF5F5 0%, #FFD0C7 50%, #F4A261 100%)',
    glowShadow: '0 8px 30px rgba(255, 183, 197, 0.18)',
    accentGlowShadow: '0 4px 20px rgba(244, 162, 97, 0.32)',
    glowColor: 'rgba(244, 162, 97, 0.38)',
  },
  {
    id: 'icy-mint',
    label: 'Icy Mint 💎',
    myanmarLabel: 'စိန်ရေခဲစိမ်း',
    color: '#00E5FF',
    accentEnd: '#18FFFF',
    bgBase: '#021920',
    bgGradient:
      'radial-gradient(circle at 16% 14%, rgba(24, 255, 255, 0.15) 0%, transparent 42%), radial-gradient(circle at 84% 80%, rgba(0, 229, 255, 0.14) 0%, transparent 46%), linear-gradient(135deg, #011217 0%, #04242e 50%, #010c10 100%)',
    headerGradient:
      'linear-gradient(90deg, rgba(1, 18, 23, 0.92) 0%, rgba(4, 36, 46, 0.92) 100%)',
    bannerGradient:
      'linear-gradient(135deg, rgba(0, 229, 255, 0.16) 0%, rgba(4, 36, 46, 0.86) 100%)',
    navGlassBg: 'rgba(1, 18, 23, 0.90)',
    cardBg: 'rgba(0, 229, 255, 0.08)',
    cardBorder: 'rgba(0, 229, 255, 0.25)',
    accentGradient: 'linear-gradient(135deg, #00E5FF 0%, #18FFFF 100%)',
    accentText: '#84FFFF',
    accentInk: '#011D24',
    metallicTextGradient:
      'linear-gradient(135deg, #ECFEFF 0%, #84FFFF 50%, #00E5FF 100%)',
    glowShadow: '0 8px 30px rgba(0, 229, 255, 0.20)',
    accentGlowShadow: '0 4px 20px rgba(24, 255, 255, 0.34)',
    glowColor: 'rgba(0, 229, 255, 0.40)',
  },
  {
    id: 'royal-blue',
    label: 'Royal Blue 🌌',
    myanmarLabel: 'တော်ဝင်နီလာနက်',
    color: '#1976D2',
    accentEnd: '#42A5F5',
    bgBase: '#040E24',
    bgGradient:
      'radial-gradient(circle at 16% 14%, rgba(66, 165, 245, 0.16) 0%, transparent 42%), radial-gradient(circle at 84% 80%, rgba(25, 118, 210, 0.16) 0%, transparent 46%), linear-gradient(135deg, #020a1c 0%, #061536 50%, #01050e 100%)',
    headerGradient:
      'linear-gradient(90deg, rgba(2, 10, 28, 0.92) 0%, rgba(6, 21, 54, 0.92) 100%)',
    bannerGradient:
      'linear-gradient(135deg, rgba(13, 71, 161, 0.22) 0%, rgba(6, 21, 54, 0.88) 100%)',
    navGlassBg: 'rgba(2, 10, 28, 0.90)',
    cardBg: 'rgba(13, 71, 161, 0.08)',
    cardBorder: 'rgba(13, 71, 161, 0.25)',
    accentGradient: 'linear-gradient(135deg, #1976D2 0%, #42A5F5 100%)',
    accentText: '#82C7FF',
    accentInk: '#FFFFFF',
    metallicTextGradient:
      'linear-gradient(135deg, #EFF6FF 0%, #93C5FD 50%, #42A5F5 100%)',
    glowShadow: '0 8px 30px rgba(25, 118, 210, 0.25)',
    accentGlowShadow: '0 4px 20px rgba(66, 165, 245, 0.36)',
    glowColor: 'rgba(66, 165, 245, 0.40)',
  },
  {
    id: 'sunset-purple',
    label: 'Sunset Purple 🍇',
    myanmarLabel: 'ဆည်းဆာခရမ်းရင့်',
    color: '#FF4081',
    accentEnd: '#880E4F',
    bgBase: '#1B0220',
    bgGradient:
      'radial-gradient(circle at 16% 14%, rgba(255, 64, 129, 0.16) 0%, transparent 42%), radial-gradient(circle at 84% 80%, rgba(136, 14, 79, 0.16) 0%, transparent 46%), linear-gradient(135deg, #120114 0%, #29042e 50%, #0a000b 100%)',
    headerGradient:
      'linear-gradient(90deg, rgba(18, 1, 20, 0.92) 0%, rgba(41, 4, 46, 0.92) 100%)',
    bannerGradient:
      'linear-gradient(135deg, rgba(255, 64, 129, 0.18) 0%, rgba(41, 4, 46, 0.88) 100%)',
    navGlassBg: 'rgba(18, 1, 20, 0.90)',
    cardBg: 'rgba(255, 64, 129, 0.08)',
    cardBorder: 'rgba(255, 64, 129, 0.25)',
    accentGradient: 'linear-gradient(135deg, #FF4081 0%, #880E4F 100%)',
    accentText: '#FF85B3',
    accentInk: '#FFFFFF',
    metallicTextGradient:
      'linear-gradient(135deg, #FFF1F7 0%, #FF85B3 50%, #FF4081 100%)',
    glowShadow: '0 8px 30px rgba(255, 64, 129, 0.24)',
    accentGlowShadow: '0 4px 20px rgba(255, 64, 129, 0.36)',
    glowColor: 'rgba(255, 64, 129, 0.40)',
  },
];

// Map any legacy 20-color palette hexes cleanly to their upgraded 10 luxury counterparts
const LEGACY_HEX_UPGRADE_MAP: Record<string, string> = {
  '#FFFFFF': '#FF85A2',
  '#FF9EBB': '#FF85A2',
  '#7DBFFF': '#00D2FF',
  '#7DBFF': '#00D2FF',
  '#60A5FA': '#00D2FF',
  '#B794F4': '#C77DFF',
  '#D8B4FE': '#C77DFF',
  '#F7D794': '#FFD700',
  '#A7F3D0': '#00F5D4',
  '#00C896': '#00F5D4',
  '#6A0DAD': '#E0AAFF',
  '#8A2BE2': '#E0AAFF',
  '#FFB6B9': '#F4A261',
  '#FF7F50': '#F4A261',
  '#00E6D6': '#00E5FF',
  '#0D9488': '#00E5FF',
  '#0B6FFF': '#1976D2',
  '#0A2342': '#1976D2',
  '#E0115F': '#FF4081',
  '#4B0082': '#FF4081',
};

export function normalizeStoreThemeHex(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_CLASSIC_THEME_HEX;
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed) return DEFAULT_CLASSIC_THEME_HEX;

  if (LEGACY_HEX_UPGRADE_MAP[trimmed]) {
    return LEGACY_HEX_UPGRADE_MAP[trimmed];
  }

  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  if (LEGACY_HEX_UPGRADE_MAP[withHash]) {
    return LEGACY_HEX_UPGRADE_MAP[withHash];
  }
  if (/^#[0-9A-F]{6}$/.test(withHash)) {
    return withHash;
  }
  if (/^#[0-9A-F]{3}$/.test(withHash)) {
    const r = withHash[1];
    const g = withHash[2];
    const b = withHash[3];
    const expanded = `#${r}${r}${g}${g}${b}${b}`;
    return LEGACY_HEX_UPGRADE_MAP[expanded] || expanded;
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
  return getRelativeLuminance(hexColor) <= 0.38 ? '#FFFFFF' : '#18181B';
}

export function getStoreThemeOption(rawHex: unknown): LuxuryThemeDefinition | null {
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
  isLuxuryGlass: boolean;
  isPearlWhite: boolean;
  isClassicDefault: boolean;
  cssVars: Record<string, string>;
}

export function computeStoreThemeTokens(rawHex: unknown): ComputedStoreTheme {
  const exactHex = normalizeStoreThemeHex(rawHex);
  const luminance = getRelativeLuminance(exactHex);
  const isClassicDefault = exactHex === DEFAULT_CLASSIC_THEME_HEX;

  if (isClassicDefault) {
    return {
      exactHex,
      luminance,
      isDarkCanvas: false,
      isLuxuryGlass: false,
      isPearlWhite: false,
      isClassicDefault: true,
      cssVars: {
        '--theme-exact': exactHex,
        '--bg-page': '#fdf8ee',
        '--bg-page-gradient': 'none',
        '--bg-surface': '#ffffff',
        '--bg-subtle': '#fffaf0',
        '--bg-nav-glass': 'rgba(255, 255, 255, 0.95)',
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
        '--theme-header-gradient': 'none',
        '--theme-header-ink': '#ffffff',
        '--theme-header-ink-muted': 'rgba(255, 251, 235, 0.92)',
        '--theme-header-border': 'rgba(255, 255, 255, 0.20)',
        '--theme-header-pill-bg': '#292012',
        '--theme-header-pill-ink': '#fef3c7',
        '--theme-accent-bg': '#d97706',
        '--theme-accent-gradient': 'none',
        '--theme-accent-ink': '#ffffff',
        '--theme-accent-text': '#d97706',
        '--theme-accent-glow': 'none',
        '--theme-banner-bg': '#452707',
        '--theme-banner-gradient': 'none',
        '--theme-banner-ink': '#ffffff',
        '--theme-banner-ink-muted': 'rgba(254, 243, 199, 0.90)',
        '--theme-banner-border': 'rgba(251, 191, 36, 0.25)',
        '--theme-card-shadow': '0 2px 8px rgba(180, 115, 12, 0.06)',
        '--theme-metallic-text': 'none',
        '--theme-glow-color': 'rgba(217, 119, 6, 0.22)',
        '--success-bg': '#dcfce7',
        '--success-text': '#15803d',
        '--warn-bg': '#fef3c7',
        '--warn-text': '#b45309',
      },
    };
  }

  const luxuryPreset = getStoreThemeOption(exactHex);
  if (luxuryPreset) {
    return {
      exactHex,
      luminance,
      isDarkCanvas: true,
      isLuxuryGlass: true,
      isPearlWhite: false,
      isClassicDefault: false,
      cssVars: {
        '--theme-exact': luxuryPreset.color,
        '--bg-page': luxuryPreset.bgBase,
        '--bg-page-gradient': luxuryPreset.bgGradient,
        '--bg-surface': luxuryPreset.cardBg,
        '--bg-subtle': 'rgba(255, 255, 255, 0.06)',
        '--bg-nav-glass': luxuryPreset.navGlassBg,
        '--bg-pill': luxuryPreset.cardBg,
        '--bg-pill-ink': luxuryPreset.accentText,
        '--ink-main': '#FFFFFF',
        '--ink-muted': 'rgba(248, 250, 252, 0.80)',
        '--ink-soft': 'rgba(248, 250, 252, 0.58)',
        '--border-soft': luxuryPreset.cardBorder,
        '--border-strong': 'rgba(255, 255, 255, 0.16)',
        '--theme-page-ink': '#FFFFFF',
        '--theme-page-ink-muted': 'rgba(248, 250, 252, 0.78)',
        '--theme-header-bg': luxuryPreset.bgBase,
        '--theme-header-gradient': luxuryPreset.headerGradient,
        '--theme-header-ink': '#FFFFFF',
        '--theme-header-ink-muted': 'rgba(248, 250, 252, 0.78)',
        '--theme-header-border': luxuryPreset.cardBorder,
        '--theme-header-pill-bg': 'rgba(255, 255, 255, 0.11)',
        '--theme-header-pill-ink': '#FFFFFF',
        '--theme-accent-bg': luxuryPreset.color,
        '--theme-accent-gradient': luxuryPreset.accentGradient,
        '--theme-accent-ink': luxuryPreset.accentInk,
        '--theme-accent-text': luxuryPreset.accentText,
        '--theme-accent-glow': luxuryPreset.accentGlowShadow,
        '--theme-banner-bg': luxuryPreset.bgBase,
        '--theme-banner-gradient': luxuryPreset.bannerGradient,
        '--theme-banner-ink': '#FFFFFF',
        '--theme-banner-ink-muted': 'rgba(248, 250, 252, 0.84)',
        '--theme-banner-border': luxuryPreset.cardBorder,
        '--theme-card-shadow': luxuryPreset.glowShadow,
        '--theme-metallic-text': luxuryPreset.metallicTextGradient,
        '--theme-glow-color': luxuryPreset.glowColor,
        '--success-bg': 'rgba(34, 197, 94, 0.18)',
        '--success-text': '#86EFAC',
        '--warn-bg': 'rgba(251, 191, 36, 0.18)',
        '--warn-text': '#FDE68A',
      },
    };
  }

  // Fallback for any arbitrary custom hex outside the 10 presets
  const isDarkCanvas = luminance <= 0.30;
  const contrastInkOnExact = isDarkCanvas ? '#FFFFFF' : '#18181B';
  const mutedInkOnExact = isDarkCanvas
    ? 'rgba(255, 255, 255, 0.82)'
    : 'rgba(24, 24, 27, 0.72)';

  return {
    exactHex,
    luminance,
    isDarkCanvas,
    isLuxuryGlass: isDarkCanvas,
    isPearlWhite: false,
    isClassicDefault: false,
    cssVars: {
      '--theme-exact': exactHex,
      '--bg-page': exactHex,
      '--bg-page-gradient': isDarkCanvas
        ? `linear-gradient(135deg, ${exactHex} 0%, #09090b 100%)`
        : 'none',
      '--bg-surface': isDarkCanvas ? 'rgba(255, 255, 255, 0.08)' : '#FFFFFF',
      '--bg-subtle': isDarkCanvas ? 'rgba(255, 255, 255, 0.06)' : '#F4F5F7',
      '--bg-nav-glass': isDarkCanvas ? 'rgba(15, 23, 42, 0.90)' : 'rgba(255, 255, 255, 0.95)',
      '--bg-pill': exactHex,
      '--bg-pill-ink': contrastInkOnExact,
      '--ink-main': isDarkCanvas ? '#FFFFFF' : '#18181B',
      '--ink-muted': isDarkCanvas ? 'rgba(255, 255, 255, 0.78)' : '#52525B',
      '--ink-soft': isDarkCanvas ? 'rgba(255, 255, 255, 0.56)' : '#71717A',
      '--border-soft': isDarkCanvas ? 'rgba(255, 255, 255, 0.14)' : 'rgba(24, 24, 27, 0.13)',
      '--border-strong': isDarkCanvas ? 'rgba(255, 255, 255, 0.24)' : 'rgba(24, 24, 27, 0.24)',
      '--theme-page-ink': contrastInkOnExact,
      '--theme-page-ink-muted': mutedInkOnExact,
      '--theme-header-bg': exactHex,
      '--theme-header-gradient': 'none',
      '--theme-header-ink': contrastInkOnExact,
      '--theme-header-ink-muted': mutedInkOnExact,
      '--theme-header-border': isDarkCanvas
        ? 'rgba(255, 255, 255, 0.22)'
        : 'rgba(24, 24, 27, 0.13)',
      '--theme-header-pill-bg': isDarkCanvas ? 'rgba(255,255,255,0.14)' : '#18181B',
      '--theme-header-pill-ink': '#FFFFFF',
      '--theme-accent-bg': exactHex,
      '--theme-accent-gradient': 'none',
      '--theme-accent-ink': contrastInkOnExact,
      '--theme-accent-text': isDarkCanvas ? '#FFFFFF' : '#18181B',
      '--theme-accent-glow': 'none',
      '--theme-banner-bg': exactHex,
      '--theme-banner-gradient': 'none',
      '--theme-banner-ink': contrastInkOnExact,
      '--theme-banner-ink-muted': mutedInkOnExact,
      '--theme-banner-border': isDarkCanvas
        ? 'rgba(255, 255, 255, 0.28)'
        : 'rgba(24, 24, 27, 0.16)',
      '--theme-card-shadow': isDarkCanvas
        ? '0 8px 24px rgba(0, 0, 0, 0.28)'
        : '0 2px 10px rgba(24, 24, 27, 0.06)',
      '--theme-metallic-text': 'none',
      '--theme-glow-color': 'rgba(255, 255, 255, 0.2)',
      '--success-bg': '#dcfce7',
      '--success-text': '#15803d',
      '--warn-bg': '#fef3c7',
      '--warn-text': '#b45309',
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
    document.documentElement.setAttribute(
      'data-store-theme-luxury',
      computed.isLuxuryGlass ? 'true' : 'false',
    );
  }
  return computed;
}
