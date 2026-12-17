export type BannerSeason = 'thingyan' | 'christmas' | 'newyear' | 'none';
export type BannerSeasonSetting = 'auto' | BannerSeason;

export const BANNER_SEASON_OPTIONS: Array<{
  value: BannerSeasonSetting;
  label: string;
  description: string;
}> = [
  {
    value: 'auto',
    label: 'Auto Detect (Filename / Title)',
    description: 'Banner image filename, alt text, သို့မဟုတ် title မှ အလိုအလျောက် စစ်ဆေးပေးမည်',
  },
  {
    value: 'none',
    label: 'None (No Overlay)',
    description: 'ပုံမှန် Banner အဖြစ် Effect မထည့်ဘဲ ပြသမည်',
  },
  {
    value: 'thingyan',
    label: 'Thingyan (Petals & Water Mist)',
    description: 'ပိတောက်ပန်းပွင့်ဖတ်လေးများနှင့် ရေစက်နုနုလေးများ ညင်သာစွာ ကျဆင်းမည်',
  },
  {
    value: 'christmas',
    label: 'Christmas (Snow & Fairy Lights)',
    description: 'နှင်းပွင့်နုလေးများနှင့် မှိတ်တုတ်မီးလုံးနုလေးများ ညင်သာစွာ ပြသမည်',
  },
  {
    value: 'newyear',
    label: 'New Year (Soft Sparkles)',
    description: 'ရွှေရောင်နု Sparkle အလင်းစက်လေးများ ညင်သာစွာ လင်းလက်မည်',
  },
];

const EXPLICIT_SEASON_ALIASES: Record<string, BannerSeason> = {
  thingyan: 'thingyan',
  padauk: 'thingyan',
  'water-festival': 'thingyan',
  water_festival: 'thingyan',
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

const SEASON_KEYWORDS: Array<{ season: Exclude<BannerSeason, 'none'>; patterns: RegExp[] }> = [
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
 * Automatically resolves a single isolated seasonal effect ('thingyan' | 'christmas' | 'newyear' | 'none')
 * from explicit selection, data-season attribute, image filename/URL, alt text, or banner copy.
 */
export function detectBannerSeason(input: DetectBannerSeasonInput): BannerSeason {
  if (input.explicitSeason && input.explicitSeason !== 'auto') {
    const resolved = normalizeBannerSeasonSetting(input.explicitSeason);
    if (resolved !== 'auto') return resolved;
  }

  if (input.dataSeason && input.dataSeason.trim() && input.dataSeason.trim().toLowerCase() !== 'auto') {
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

  // Order of priority: filename/URL -> alt text -> banner title/badge text hints
  const candidates = [
    extractFilenameHint(input.src),
    input.alt || '',
    ...(input.textHints || []).filter((v): v is string => typeof v === 'string' && v.trim().length > 0),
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
