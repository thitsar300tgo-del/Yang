import type {
  ActiveMiniGameId,
  GameRewardTier,
  GamesHubSettings,
  MiniGameConfig,
  MiniGameId,
  TicketPackConfig,
  TicketPackId,
} from '../types/store';

export const MINI_GAME_ORDER: ActiveMiniGameId[] = [
  'spinWheel',
  'diamondRainCatch',
  'lanternSkyRunner',
  'lethweiComboClash',
  'thingyanSplashBattle',
];

export const ARCADE_SCORE_GAME_IDS: ActiveMiniGameId[] = [
  'diamondRainCatch',
  'lanternSkyRunner',
  'lethweiComboClash',
  'thingyanSplashBattle',
];

export const TICKET_COST_PER_PLAY = 1;
export const TICKET_PRICE_MMK = 350;
export const MAX_GAME_REWARD_MMK = 1000;

/** Universal score thresholds across all score-based mini-games. */
export const UNIVERSAL_SCORE_THRESHOLDS = {
  bronze: 1000,
  silver: 5000,
  gold: 10000,
} as const;

/** Single highest tier earned only (never cumulative). Hard max = 1,000 MMK. */
export const GAME_REWARD_AMOUNTS: Record<GameRewardTier, number> = {
  none: 0,
  bronze: 100,
  silver: 500,
  gold: 1000,
};

/** Difficulty ramp breakpoints shared by client engines and help text. */
export const GAME_DIFFICULTY_RAMP = {
  extremeAtScore: 2000,
  brutalAtScore: 5000,
} as const;

/** Every pack is strictly tickets * TICKET_PRICE_MMK (350 MMK each). */
export const GAME_TICKET_PACKS: TicketPackConfig[] = [
  {
    id: 'single',
    tickets: 1,
    priceMmk: 1 * TICKET_PRICE_MMK,
    label: '1 Ticket',
    subLabel: `${TICKET_PRICE_MMK} MMK / play`,
  },
  {
    id: 'pack5',
    tickets: 5,
    priceMmk: 5 * TICKET_PRICE_MMK,
    label: '5 Tickets',
    subLabel: `${TICKET_PRICE_MMK} MMK / play`,
  },
  {
    id: 'pack10',
    tickets: 10,
    priceMmk: 10 * TICKET_PRICE_MMK,
    label: '10 Tickets',
    subLabel: `${TICKET_PRICE_MMK} MMK / play`,
  },
];

export const GAME_TICKET_PACK_MAP: Record<TicketPackId, TicketPackConfig> = {
  single: GAME_TICKET_PACKS[0],
  pack5: GAME_TICKET_PACKS[1],
  pack10: GAME_TICKET_PACKS[2],
};

export function isValidMiniGameId(value: unknown): value is ActiveMiniGameId {
  return (
    typeof value === 'string' &&
    MINI_GAME_ORDER.includes(value as ActiveMiniGameId)
  );
}

export function isValidArcadeScoreGameId(value: unknown): value is ActiveMiniGameId {
  return (
    typeof value === 'string' &&
    ARCADE_SCORE_GAME_IDS.includes(value as ActiveMiniGameId)
  );
}

export function isValidTicketPackId(value: unknown): value is TicketPackId {
  return value === 'single' || value === 'pack5' || value === 'pack10';
}

export const DEFAULT_MINI_GAME_CONFIGS: Record<ActiveMiniGameId, MiniGameConfig> = {
  spinWheel: {
    id: 'spinWheel',
    name: 'Lucky Spin Wheel',
    myanmarName: 'ကံစမ်းမဲ လှည့်စက်',
    subtitle: 'Featured · Win up to 50,000 MMK',
    howToPlay:
      'Earn spins from approved wallet recharges: 10,000 MMK = 1 spin, 30,000 MMK = 3 spins, 50,000 MMK = 5 spins (Max 5/day, resets 12:00 AM MMT). Prizes: 100 – 50,000 MMK.',
    durationSec: 0,
    enabled: true,
    ticketCost: 0,
    tierThresholds: { ...UNIVERSAL_SCORE_THRESHOLDS },
    maxPossibleScore: 50000,
    minDurationMs: 0,
    accentHex: '#7c3aed',
  },
  diamondRainCatch: {
    id: 'diamondRainCatch',
    name: 'Diamond Rain Catch',
    myanmarName: 'စိန်မိုးဖမ်းပွဲ',
    subtitle: 'Catch gems (60s) · Extreme speed after 2,000 pts',
    howToPlay:
      'Drag basket or use arrow keys (60s). Cyan +65, Gold +150, combo bonus from x5. Past 2,000 pts: sharper speed, narrower basket, swaying bombs (-350 / -600).',
    durationSec: 60,
    enabled: true,
    ticketCost: 1,
    tierThresholds: { ...UNIVERSAL_SCORE_THRESHOLDS },
    maxPossibleScore: 18000,
    minDurationMs: 8000,
    accentHex: '#0284c7',
  },
  lanternSkyRunner: {
    id: 'lanternSkyRunner',
    name: 'Lantern Sky Runner',
    myanmarName: 'မီးပုံးကောင်းကင်ပြေးပွဲ',
    subtitle: '2 HP endless run · Brutal sky hazards past 2,000 pts',
    howToPlay:
      'Tap or press Space to jump (double jump). Lanterns +120, Gold +260, distance ticks up fast. Past 2,000 pts: extreme pace, taller barriers & sky hazards!',
    durationSec: 0,
    enabled: true,
    ticketCost: 1,
    tierThresholds: { ...UNIVERSAL_SCORE_THRESHOLDS },
    maxPossibleScore: 22000,
    minDurationMs: 6000,
    accentHex: '#d97706',
  },
  lethweiComboClash: {
    id: 'lethweiComboClash',
    name: 'Lethwei Combo Clash',
    myanmarName: 'လက်ဝှေ့ ကွန်ဘိုတိုက်ပွဲ',
    subtitle: 'Strike combos (65s) · Shuffled pads & shot clock past 2,000 pts',
    howToPlay:
      'Hit prompted strikes (1-4 / A-S-D-F) for 65s. Combos boost up to +220/hit. Past 2,000 pts: 5–8 hit chains, sub-1s clock, shuffling pads & -360/-600 penalties!',
    durationSec: 65,
    enabled: true,
    ticketCost: 1,
    tierThresholds: { ...UNIVERSAL_SCORE_THRESHOLDS },
    maxPossibleScore: 28000,
    minDurationMs: 8000,
    accentHex: '#dc2626',
  },
  thingyanSplashBattle: {
    id: 'thingyanSplashBattle',
    name: 'Thingyan Splash Battle',
    myanmarName: 'သင်္ကြန် ရေပက်ပြိုင်ပွဲ',
    subtitle: 'Water targets (55s) · Smaller & faster past 2,000 pts',
    howToPlay:
      'Tap SPLASH (+90) & GOLD (+210) bowls (55s) with streak bonuses. Past 2,000 pts: tiny fast targets, up to 48% SKIP decoys (-360/-600) & steeper miss penalties!',
    durationSec: 55,
    enabled: true,
    ticketCost: 1,
    tierThresholds: { ...UNIVERSAL_SCORE_THRESHOLDS },
    maxPossibleScore: 18000,
    minDurationMs: 8000,
    accentHex: '#0891b2',
  },
};

const LEGACY_HERO_MEMORY_CONFIG: MiniGameConfig = {
  id: 'heroMemoryMatch',
  name: 'Hero Memory Match',
  myanmarName: 'သူရဲကောင်း မှတ်ဉာဏ်ကတ်',
  subtitle: 'Retired mode',
  howToPlay: 'Historical session record.',
  durationSec: 55,
  enabled: false,
  ticketCost: 1,
  tierThresholds: { ...UNIVERSAL_SCORE_THRESHOLDS },
  maxPossibleScore: 20000,
  minDurationMs: 8000,
  accentHex: '#059669',
};

export function getMiniGameConfig(gameId: MiniGameId): MiniGameConfig {
  if (gameId === 'heroMemoryMatch') {
    return LEGACY_HERO_MEMORY_CONFIG;
  }
  return DEFAULT_MINI_GAME_CONFIGS[gameId] || DEFAULT_MINI_GAME_CONFIGS.spinWheel;
}

export function createDefaultGamesHubSettings(): GamesHubSettings {
  const games = {} as Record<ActiveMiniGameId, MiniGameConfig>;
  for (const id of MINI_GAME_ORDER) {
    const base = DEFAULT_MINI_GAME_CONFIGS[id];
    games[id] = {
      ...base,
      tierThresholds: { ...base.tierThresholds },
    };
  }
  return {
    globalEnabled: true,
    updatedAt: new Date().toISOString(),
    games,
  };
}

export const DEFAULT_GAMES_HUB_SETTINGS: GamesHubSettings = createDefaultGamesHubSettings();

export function sanitizeGamesHubSettings(raw?: unknown): GamesHubSettings {
  const defaults = createDefaultGamesHubSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  const rawGames =
    obj.games && typeof obj.games === 'object'
      ? (obj.games as Record<string, unknown>)
      : {};

  const games = {} as Record<ActiveMiniGameId, MiniGameConfig>;
  for (const id of MINI_GAME_ORDER) {
    const base = defaults.games[id];
    const incoming =
      rawGames[id] && typeof rawGames[id] === 'object'
        ? (rawGames[id] as Record<string, unknown>)
        : {};
    games[id] = {
      ...base,
      enabled: typeof incoming.enabled === 'boolean' ? incoming.enabled : base.enabled,
      // Spin Wheel uses recharge-earned daily spins (0 tickets); 4 arcade games cost 1 ticket (350 MMK)
      ticketCost: id === 'spinWheel' ? 0 : 1,
      tierThresholds: { ...UNIVERSAL_SCORE_THRESHOLDS },
      maxPossibleScore: base.maxPossibleScore,
      minDurationMs: base.minDurationMs,
    };
  }

  return {
    globalEnabled: typeof obj.globalEnabled === 'boolean' ? obj.globalEnabled : true,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : defaults.updatedAt,
    games,
  };
}

/**
 * Pure, deterministic universal reward tier evaluator.
 * Server ALWAYS runs this independently on clamped score — never trusts client reward.
 * Single highest tier only:
 *   < 1000   => 0 MMK (none)
 *   >= 1000  => 100 MMK (bronze)
 *   >= 5000  => 500 MMK (silver)
 *   >= 10000 => 1000 MMK (gold, hard max)
 */
export function evaluateGameReward(
  gameId: MiniGameId,
  rawScore: unknown,
): { clampedScore: number; tier: GameRewardTier; rewardMmk: number } {
  const config = getMiniGameConfig(gameId);
  if (!config || gameId === 'spinWheel') {
    return { clampedScore: 0, tier: 'none', rewardMmk: 0 };
  }
  const num = Number(rawScore);
  const clampedScore = Number.isFinite(num)
    ? Math.max(0, Math.min(config.maxPossibleScore, Math.round(num)))
    : 0;

  let tier: GameRewardTier = 'none';
  if (clampedScore >= UNIVERSAL_SCORE_THRESHOLDS.gold) {
    tier = 'gold';
  } else if (clampedScore >= UNIVERSAL_SCORE_THRESHOLDS.silver) {
    tier = 'silver';
  } else if (clampedScore >= UNIVERSAL_SCORE_THRESHOLDS.bronze) {
    tier = 'bronze';
  }

  const rewardMmk = Math.min(
    MAX_GAME_REWARD_MMK,
    Math.max(0, GAME_REWARD_AMOUNTS[tier]),
  );
  return { clampedScore, tier, rewardMmk };
}
