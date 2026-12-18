import type {
  SeasonalControlMode,
  SeasonalDensity,
  SeasonalEffectType,
  SeasonalManagerSettings,
  SeasonalPreset,
  SeasonalSpeed,
} from '../types/store.js';
import { sanitizeMediaUrl } from './crypto.js';

export type BannerSeason =
  | 'thingyan'
  | 'christmas'
  | 'thadingyut'
  | 'newyear'
  | 'none';
export type BannerSeasonSetting = 'auto' | BannerSeason;

export const BANNER_SEASON_OPTIONS: Array<{
  value: BannerSeasonSetting;
  label: string;
  description: string;
}> = [
  {
    value: 'auto',
    label: 'Auto Detect (Filename / Title)',
    description:
      'Banner image filename, alt text, သို့မဟုတ် title မှ အလိုအလျောက် စစ်ဆေးပေးမည်',
  },
  {
    value: 'none',
    label: 'None (No Overlay)',
    description: 'ပုံမှန် Banner အဖြစ် Effect မထည့်ဘဲ ပြသမည်',
  },
  {
    value: 'thingyan',
    label: 'Thingyan (Water Splash & Petals)',
    description:
      'ပိတောက်ပန်းပွင့်ဖတ်လေးများနှင့် ရေစက်လှိုင်းနုနုလေးများ ညင်သာစွာ ကျဆင်းမည်',
  },
  {
    value: 'thadingyut',
    label: 'Thadingyut (Floating Lanterns & Candle Glow)',
    description:
      'သီတင်းကျွတ် မီးပုံးပျံနွေးနွေးလေးများနှင့် ဖယောင်းတိုင်အလင်းနုလေးများ လွင့်မျောမည်',
  },
  {
    value: 'christmas',
    label: 'Christmas (Snow & Twinkling Lights)',
    description:
      'နှင်းပွင့်နုလေးများနှင့် မှိတ်တုတ်ကြယ်စင်/မီးလုံးနုလေးများ ညင်သာစွာ ပြသမည်',
  },
  {
    value: 'newyear',
    label: 'New Year (Sparkling Confetti & Light Bursts)',
    description:
      'ရွှေရောင် Confetti စက္ကူစလေးများနှင့် အလင်းပွင့်လေးများ ညင်သာစွာ လင်းလက်မည်',
  },
];

export const SEASONAL_EFFECT_OPTIONS: Array<{
  value: SeasonalEffectType;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    value: 'christmas',
    label: 'Christmas (Falling Snow + Twinkling Stars/Lights)',
    shortLabel: 'Snow & Twinkling Lights',
    description: 'နှင်းပွင့်နုလေးများ + မှိတ်တုတ်ကြယ်စင်နှင့် မီးလုံးနုလေးများ',
  },
  {
    value: 'thingyan',
    label: 'Thingyan (Water Splash Shimmer + Floating Petals)',
    shortLabel: 'Water Shimmer & Petals',
    description: 'ရေစက်လှိုင်းနုလေးများ + ပိတောက်ပန်းပွင့်ဖတ်လေးများ',
  },
  {
    value: 'thadingyut',
    label: 'Thadingyut (Floating Lanterns + Soft Candle Glow)',
    shortLabel: 'Floating Lanterns & Glow',
    description: 'မီးပုံးပျံနွေးနွေးလေးများ + ဖယောင်းတိုင်အလင်းနုလေးများ',
  },
  {
    value: 'newyear',
    label: 'New Year (Sparkling Confetti + Light Bursts)',
    shortLabel: 'Confetti & Light Bursts',
    description: 'Confetti အပိုင်းအစလေးများ + Sparkle အလင်းပွင့်လေးများ',
  },
  {
    value: 'none',
    label: 'None (Image Only / No Effect)',
    shortLabel: 'No Effect',
    description: 'Animation Effect မထည့်ဘဲ ပုံသီးသန့်သာ ပြသမည်',
  },
];

export const DEFAULT_SEASONAL_PRESETS: SeasonalPreset[] = [
  {
    id: 'christmas',
    name: 'Christmas',
    subtitle: 'Merry Christmas · Gentle Snow & Starlight',
    occasionKey: 'christmas',
    effectType: 'christmas',
    imageUrl: undefined,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'thingyan',
    name: 'Thingyan',
    subtitle: 'Happy Thingyan · Padauk Petals & Water Splash',
    occasionKey: 'thingyan',
    effectType: 'thingyan',
    imageUrl: undefined,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'thadingyut',
    name: 'Thadingyut',
    subtitle: 'Thadingyut Lighting Festival · Floating Lanterns',
    occasionKey: 'thadingyut',
    effectType: 'thadingyut',
    imageUrl: undefined,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'newyear',
    name: 'New Year',
    subtitle: 'Happy New Year · Sparkling Confetti & Bursts',
    occasionKey: 'newyear',
    effectType: 'newyear',
    imageUrl: undefined,
    enabled: true,
    isBuiltIn: true,
  },
];

export const DEFAULT_SEASONAL_MANAGER_SETTINGS: SeasonalManagerSettings = {
  enabled: true,
  mode: 'auto_date',
  activePresetId: 'christmas',
  showTopGarland: true,
  showAmbientOverlay: true,
  showHeroShowcase: false,
  density: 'medium',
  speed: 'normal',
  presets: DEFAULT_SEASONAL_PRESETS.map((p) => ({ ...p })),
};

const EXPLICIT_SEASON_ALIASES: Record<string, BannerSeason> = {
  thingyan: 'thingyan',
  padauk: 'thingyan',
  'water-festival': 'thingyan',
  water_festival: 'thingyan',
  thadingyut: 'thadingyut',
  lantern: 'thadingyut',
  lanterns: 'thadingyut',
  tazaungdaing: 'thadingyut',
  christmas: 'christmas',
  xmas: 'christmas',
  winter: 'christmas',
  newyear: 'newyear',
  'new-year': 'newyear',
  new_year: 'newyear',
  none: 'none',
  off: 'none',
  default: 'none',
};

const SEASON_KEYWORDS: Array<{
  season: Exclude<BannerSeason, 'none'>;
  patterns: RegExp[];
}> = [
  {
    season: 'thingyan',
    patterns: [
      /\bthingyan\b/i,
      /\bpadauk\b/i,
      /water[\s_-]?festival/i,
      /\bsongkran\b/i,
      /သင်္ကြန်/,
      /သင်ကြန်/,
      /ပိတောက်/,
      /ရေကစား/,
    ],
  },
  {
    season: 'thadingyut',
    patterns: [
      /\bthadingyut\b/i,
      /\btazaungdaing\b/i,
      /\blanterns?\b/i,
      /\bcandlelight\b/i,
      /သီတင်းကျွတ်/,
      /တန်ဆောင်တိုင်/,
      /မီးပုံး/,
      /မီးထွန်း/,
    ],
  },
  {
    season: 'christmas',
    patterns: [
      /\bchristmas\b/i,
      /\bxmas\b/i,
      /\bsanta\b/i,
      /\bsnow(y|fall|flake)?\b/i,
      /\bwinter[\s_-]?(fest|event|sale|promo|theme|banner)\b/i,
      /ခရစ္စမတ်/,
      /ခရစ်စမတ်/,
    ],
  },
  {
    season: 'newyear',
    patterns: [
      /new[\s_-]?year/i,
      /\bhny\b/i,
      /\bcountdown\b/i,
      /\bconfetti\b/i,
      /နှစ်သစ်/,
    ],
  },
];

export function normalizeBannerSeasonSetting(raw: unknown): BannerSeasonSetting {
  if (typeof raw !== 'string') return 'auto';
  const normalized = raw.trim().toLowerCase();
  if (!normalized || normalized === 'auto') return 'auto';
  return EXPLICIT_SEASON_ALIASES[normalized] ?? 'auto';
}

export function normalizeSeasonalEffectType(raw: unknown): SeasonalEffectType {
  if (typeof raw !== 'string') return 'none';
  const normalized = raw.trim().toLowerCase();
  return EXPLICIT_SEASON_ALIASES[normalized] ?? 'none';
}

export function normalizeSeasonalControlMode(raw: unknown): SeasonalControlMode {
  if (raw === 'manual' || raw === 'off' || raw === 'auto_date') {
    return raw;
  }
  return 'auto_date';
}

export function normalizeSeasonalDensity(raw: unknown): SeasonalDensity {
  if (raw === 'low' || raw === 'medium' || raw === 'high') {
    return raw;
  }
  return 'medium';
}

export function normalizeSeasonalSpeed(raw: unknown): SeasonalSpeed {
  if (raw === 'slow' || raw === 'normal' || raw === 'fast') {
    return raw;
  }
  return 'normal';
}

function extractFilenameHint(src?: string | null): string {
  if (!src || typeof src !== 'string') return '';
  const trimmed = src.trim();
  if (!trimmed || trimmed.startsWith('data:')) return '';
  try {
    const withoutQuery = trimmed.split('#')[0].split('?')[0];
    return decodeURIComponent(withoutQuery);
  } catch {
    return trimmed;
  }
}

export interface DetectBannerSeasonInput {
  explicitSeason?: BannerSeasonSetting | string | null;
  dataSeason?: string | null;
  src?: string | null;
  alt?: string | null;
  textHints?: Array<string | null | undefined>;
}

/**
 * Automatically resolves a single isolated seasonal effect
 * ('thingyan' | 'thadingyut' | 'christmas' | 'newyear' | 'none')
 * from explicit selection, data-season attribute, image filename/URL, alt text, or banner copy.
 */
export function detectBannerSeason(input: DetectBannerSeasonInput): BannerSeason {
  if (input.explicitSeason && input.explicitSeason !== 'auto') {
    const resolved = normalizeBannerSeasonSetting(input.explicitSeason);
    if (resolved !== 'auto') return resolved;
  }

  if (
    input.dataSeason &&
    input.dataSeason.trim() &&
    input.dataSeason.trim().toLowerCase() !== 'auto'
  ) {
    const rawAttr = input.dataSeason.trim().toLowerCase();
    if (EXPLICIT_SEASON_ALIASES[rawAttr]) {
      return EXPLICIT_SEASON_ALIASES[rawAttr];
    }
    for (const rule of SEASON_KEYWORDS) {
      if (rule.patterns.some((re) => re.test(rawAttr))) {
        return rule.season;
      }
    }
  }

  const candidates = [
    extractFilenameHint(input.src),
    input.alt || '',
    ...(input.textHints || []).filter(
      (v): v is string => typeof v === 'string' && v.trim().length > 0,
    ),
  ].filter(Boolean);

  for (const candidate of candidates) {
    for (const rule of SEASON_KEYWORDS) {
      if (rule.patterns.some((re) => re.test(candidate))) {
        return rule.season;
      }
    }
  }

  return 'none';
}

export interface DateSeasonInfo {
  season: BannerSeason;
  dateLabel: string;
  windowLabel: string;
}

/**
 * Auto-detects the active seasonal festival window from the current calendar date:
 * - Thingyan: April 1 – April 21
 * - Thadingyut: October 10 – November 15
 * - Christmas: December 1 – December 26
 * - New Year: December 27 – January 10
 */
export function detectSeasonByDate(dateInput?: Date): DateSeasonInfo {
  const now = dateInput instanceof Date && !Number.isNaN(dateInput.getTime())
    ? dateInput
    : new Date();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const dateLabel = now.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  if (month === 4 && day >= 1 && day <= 21) {
    return {
      season: 'thingyan',
      dateLabel,
      windowLabel: 'Thingyan Season (Apr 1 – Apr 21)',
    };
  }
  if ((month === 10 && day >= 10) || (month === 11 && day <= 15)) {
    return {
      season: 'thadingyut',
      dateLabel,
      windowLabel: 'Thadingyut Season (Oct 10 – Nov 15)',
    };
  }
  if (month === 12 && day >= 1 && day <= 26) {
    return {
      season: 'christmas',
      dateLabel,
      windowLabel: 'Christmas Season (Dec 1 – Dec 26)',
    };
  }
  if ((month === 12 && day >= 27) || (month === 1 && day <= 10)) {
    return {
      season: 'newyear',
      dateLabel,
      windowLabel: 'New Year Season (Dec 27 – Jan 10)',
    };
  }

  return {
    season: 'none',
    dateLabel,
    windowLabel: 'Off-Season (Manual mode can preview or activate any preset)',
  };
}

export function sanitizeSeasonalPresets(raw?: unknown): SeasonalPreset[] {
  const builtInMap = new Map<string, SeasonalPreset>(
    DEFAULT_SEASONAL_PRESETS.map((p) => [p.id, { ...p }]),
  );
  const customPresets: SeasonalPreset[] = [];
  const seenIds = new Set<string>(DEFAULT_SEASONAL_PRESETS.map((p) => p.id));

  if (Array.isArray(raw)) {
    raw.forEach((item, idx) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return;
      const obj = item as Record<string, unknown>;
      const rawId =
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim()
          : `custom-season-${idx + 1}`;

      const builtInBase = builtInMap.get(rawId);
      const imageUrl =
        typeof obj.imageUrl === 'string'
          ? sanitizeMediaUrl(obj.imageUrl)
          : undefined;
      const enabled =
        typeof obj.enabled === 'boolean'
          ? obj.enabled
          : builtInBase?.enabled ?? true;
      const subtitle =
        typeof obj.subtitle === 'string'
          ? obj.subtitle.trim()
          : builtInBase?.subtitle;

      if (builtInBase) {
        builtInMap.set(rawId, {
          ...builtInBase,
          name:
            typeof obj.name === 'string' && obj.name.trim()
              ? obj.name.trim()
              : builtInBase.name,
          subtitle,
          // Keep built-in occasion presets locked to their own dedicated effect
          effectType: builtInBase.effectType,
          imageUrl,
          enabled,
          isBuiltIn: true,
        });
        return;
      }

      const id = seenIds.has(rawId) ? `${rawId}-${idx}` : rawId;
      seenIds.add(id);
      const name =
        typeof obj.name === 'string' && obj.name.trim()
          ? obj.name.trim()
          : `Custom Theme ${customPresets.length + 1}`;
      const effectType = normalizeSeasonalEffectType(obj.effectType);

      customPresets.push({
        id,
        name,
        subtitle,
        occasionKey: 'custom',
        effectType: effectType === 'none' && !imageUrl ? 'newyear' : effectType,
        ...(imageUrl ? { imageUrl } : {}),
        enabled,
        isBuiltIn: false,
      });
    });
  }

  return [
    ...DEFAULT_SEASONAL_PRESETS.map((p) => builtInMap.get(p.id) || { ...p }),
    ...customPresets,
  ];
}

export function resolveSeasonalManagerSettings(
  raw?: unknown,
): SeasonalManagerSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...DEFAULT_SEASONAL_MANAGER_SETTINGS,
      presets: DEFAULT_SEASONAL_PRESETS.map((p) => ({ ...p })),
    };
  }
  const obj = raw as Record<string, unknown>;
  const presets = sanitizeSeasonalPresets(obj.presets);
  const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : true;
  const mode = normalizeSeasonalControlMode(obj.mode);
  const showTopGarland =
    typeof obj.showTopGarland === 'boolean' ? obj.showTopGarland : true;
  const showAmbientOverlay =
    typeof obj.showAmbientOverlay === 'boolean' ? obj.showAmbientOverlay : true;
  const showHeroShowcase =
    typeof obj.showHeroShowcase === 'boolean' ? obj.showHeroShowcase : false;
  const density = normalizeSeasonalDensity(obj.density);
  const speed = normalizeSeasonalSpeed(obj.speed);

  const requestedActiveId =
    typeof obj.activePresetId === 'string' ? obj.activePresetId.trim() : '';
  const activePresetId = presets.some((p) => p.id === requestedActiveId)
    ? requestedActiveId
    : presets[0]?.id || 'christmas';

  return {
    enabled,
    mode,
    activePresetId,
    showTopGarland,
    showAmbientOverlay,
    showHeroShowcase,
    density,
    speed,
    presets,
  };
}

export interface ActiveSeasonalResolution {
  isActive: boolean;
  mode: SeasonalControlMode;
  effectType: SeasonalEffectType;
  activePreset: SeasonalPreset | null;
  autoDateInfo: DateSeasonInfo;
  showTopGarland: boolean;
  showAmbientOverlay: boolean;
  showHeroShowcase: boolean;
  density: SeasonalDensity;
  speed: SeasonalSpeed;
}

export function resolveActiveSeasonalPresentation(
  rawSettings?: SeasonalManagerSettings | null,
  dateInput?: Date,
): ActiveSeasonalResolution {
  const settings = resolveSeasonalManagerSettings(rawSettings);
  const autoDateInfo = detectSeasonByDate(dateInput);

  const baseMeta = {
    mode: settings.mode,
    autoDateInfo,
    showTopGarland: settings.showTopGarland,
    showAmbientOverlay: settings.showAmbientOverlay,
    showHeroShowcase: settings.showHeroShowcase,
    density: settings.density,
    speed: settings.speed,
  };

  if (!settings.enabled || settings.mode === 'off') {
    return {
      ...baseMeta,
      isActive: false,
      effectType: 'none',
      activePreset: null,
    };
  }

  if (settings.mode === 'manual') {
    const manualPreset =
      settings.presets.find(
        (p) => p.id === settings.activePresetId && p.enabled !== false,
      ) ||
      settings.presets.find((p) => p.enabled !== false) ||
      null;

    if (!manualPreset) {
      return {
        ...baseMeta,
        isActive: false,
        effectType: 'none',
        activePreset: null,
      };
    }

    return {
      ...baseMeta,
      isActive: Boolean(
        manualPreset.effectType !== 'none' ||
          (settings.showHeroShowcase && manualPreset.imageUrl),
      ),
      effectType: manualPreset.effectType,
      activePreset: manualPreset,
    };
  }

  // auto_date mode
  if (autoDateInfo.season === 'none') {
    return {
      ...baseMeta,
      isActive: false,
      effectType: 'none',
      activePreset: null,
    };
  }

  const matchedPreset =
    settings.presets.find(
      (p) =>
        p.enabled !== false &&
        (p.id === autoDateInfo.season || p.occasionKey === autoDateInfo.season),
    ) || null;

  if (!matchedPreset) {
    return {
      ...baseMeta,
      isActive: false,
      effectType: 'none',
      activePreset: null,
    };
  }

  return {
    ...baseMeta,
    isActive: Boolean(
      matchedPreset.effectType !== 'none' ||
        (settings.showHeroShowcase && matchedPreset.imageUrl),
    ),
    effectType: matchedPreset.effectType,
    activePreset: matchedPreset,
  };
}
