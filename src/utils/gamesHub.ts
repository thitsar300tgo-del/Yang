import type {
  GameRewardTier,
  GamesHubSettings,
  MiniGameConfig,
  MiniGameId,
  TicketPackConfig,
  TicketPackId,
} from '../types/store';

export const MINI_GAME_ORDER: MiniGameId[] = [
  'diamondRainCatch',
  'lanternSkyRunner',
  'lethweiComboClash',
  'thingyanSplashBattle',
  'heroMemoryMatch',
];

export const TICKET_COST_PER_PLAY = 1;
export const MAX_GAME_REWARD_MMK = 99;

export const GAME_REWARD_AMOUNTS: Record<GameRewardTier, number> = {
  none: 0,
  bronze: 15,
  silver: 40,
  gold: 99,
};

export const GAME_TICKET_PACKS: TicketPackConfig[] = [
  {
    id: 'single',
    tickets: 1,
    priceMmk: 200,
    label: '1 Ticket',
    subLabel: '200 MMK / play',
  },
  {
    id: 'pack5',
    tickets: 5,
    priceMmk: 950,
    label: '5 Tickets',
    subLabel: '190 MMK / play',
    savingsMmk: 50,
  },
  {
    id: 'pack10',
    tickets: 10,
    priceMmk: 1800,
    label: '10 Tickets',
    subLabel: '180 MMK / play',
    savingsMmk: 200,
  },
];

export const GAME_TICKET_PACK_MAP: Record<TicketPackId, TicketPackConfig> = {
  single: GAME_TICKET_PACKS[0],
  pack5: GAME_TICKET_PACKS[1],
  pack10: GAME_TICKET_PACKS[2],
};

export function isValidMiniGameId(value: unknown): value is MiniGameId {
  return (
    typeof value === 'string' &&
    MINI_GAME_ORDER.includes(value as MiniGameId)
  );
}

export function isValidTicketPackId(value: unknown): value is TicketPackId {
  return value === 'single' || value === 'pack5' || value === 'pack10';
}

export const DEFAULT_MINI_GAME_CONFIGS: Record<MiniGameId, MiniGameConfig> = {
  diamondRainCatch: {
    id: 'diamondRainCatch',
    name: 'Diamond Rain Catch',
    myanmarName: 'စိန်မိုးဖမ်းပွဲ',
    subtitle: 'Fast falling diamonds & more bombs',
    howToPlay:
      'Drag the smaller basket or use arrow keys to catch diamonds (38s). Bombs (-25 pts) fall faster & more often.',
    durationSec: 38,
    enabled: true,
    ticketCost: 1,
    tierThresholds: {
      bronze: 160,
      silver: 310,
      gold: 480,
    },
    maxPossibleScore: 1400,
    minDurationMs: 6000,
    accentHex: '#0284c7',
  },
  lanternSkyRunner: {
    id: 'lanternSkyRunner',
    name: 'Lantern Sky Runner',
    myanmarName: 'မီးပုံးကောင်းကင်ပြေးပွဲ',
    subtitle: 'Faster pace, 2 lives & taller hazards',
    howToPlay:
      'Tap, click, or press Space to jump (double jump supported). Faster rooftops, taller hazards, and only 2 HP!',
    durationSec: 0,
    enabled: true,
    ticketCost: 1,
    tierThresholds: {
      bronze: 180,
      silver: 360,
      gold: 580,
    },
    maxPossibleScore: 3500,
    minDurationMs: 5000,
    accentHex: '#d97706',
  },
  lethweiComboClash: {
    id: 'lethweiComboClash',
    name: 'Lethwei Combo Clash',
    myanmarName: 'လက်ဝှေ့ ကွန်ဘိုတိုက်ပွဲ',
    subtitle: 'Tight strike shot clock & 4–7 hit combos',
    howToPlay:
      'Hit the prompted strikes (1-4 / A-S-D-F) before the shot clock expires (38s). Wrong or late strikes lose 12 pts & reset combo.',
    durationSec: 38,
    enabled: true,
    ticketCost: 1,
    tierThresholds: {
      bronze: 180,
      silver: 340,
      gold: 520,
    },
    maxPossibleScore: 2200,
    minDurationMs: 6000,
    accentHex: '#dc2626',
  },
  thingyanSplashBattle: {
    id: 'thingyanSplashBattle',
    name: 'Thingyan Splash Battle',
    myanmarName: 'သင်္ကြန် ရေပက်ပြိုင်ပွဲ',
    subtitle: 'Smaller fast targets & miss penalties',
    howToPlay:
      'Tap fast-moving SPLASH (+12) & GOLD (+24) bowls (34s). Avoid SKIP decoys (-22) and missed background taps (-5).',
    durationSec: 34,
    enabled: true,
    ticketCost: 1,
    tierThresholds: {
      bronze: 160,
      silver: 310,
      gold: 480,
    },
    maxPossibleScore: 1600,
    minDurationMs: 6000,
    accentHex: '#0891b2',
  },
  heroMemoryMatch: {
    id: 'heroMemoryMatch',
    name: 'Hero Memory Match',
    myanmarName: 'သူရဲကောင်း မှတ်ဉာဏ်ကတ်',
    subtitle: 'Match all 10 hero pairs in 42s',
    howToPlay:
      'Match all 10 pairs (20 cards) within 42s. Shorter flip previews & steeper move penalties guard Gold (99 MMK).',
    durationSec: 42,
    enabled: true,
    ticketCost: 1,
    tierThresholds: {
      bronze: 180,
      silver: 255,
      gold: 310,
    },
    maxPossibleScore: 420,
    minDurationMs: 6000,
    accentHex: '#059669',
  },
};

export function createDefaultGamesHubSettings(): GamesHubSettings {
  const games = {} as Record<MiniGameId, MiniGameConfig>;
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

  const games = {} as Record<MiniGameId, MiniGameConfig>;
  for (const id of MINI_GAME_ORDER) {
    const base = defaults.games[id];
    const incoming =
      rawGames[id] && typeof rawGames[id] === 'object'
        ? (rawGames[id] as Record<string, unknown>)
        : {};
    games[id] = {
      ...base,
      enabled: typeof incoming.enabled === 'boolean' ? incoming.enabled : base.enabled,
      // Keep pricing, ticket cost, and reward tiers strictly locked to exact spec
      ticketCost: 1,
      tierThresholds: { ...base.tierThresholds },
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
 * Pure, deterministic reward tier evaluator.
 * Server ALWAYS runs this independently on clamped score — never trusts client reward.
 * Hard cap is strictly <100 (99 MMK maximum) per play.
 */
export function evaluateGameReward(
  gameId: MiniGameId,
  rawScore: unknown,
): { clampedScore: number; tier: GameRewardTier; rewardMmk: number } {
  const config = DEFAULT_MINI_GAME_CONFIGS[gameId];
  if (!config) {
    return { clampedScore: 0, tier: 'none', rewardMmk: 0 };
  }
  const num = Number(rawScore);
  const clampedScore = Number.isFinite(num)
    ? Math.max(0, Math.min(config.maxPossibleScore, Math.round(num)))
    : 0;

  let tier: GameRewardTier = 'none';
  if (clampedScore >= config.tierThresholds.gold) {
    tier = 'gold';
  } else if (clampedScore >= config.tierThresholds.silver) {
    tier = 'silver';
  } else if (clampedScore >= config.tierThresholds.bronze) {
    tier = 'bronze';
  }

  const rewardMmk = Math.min(99, MAX_GAME_REWARD_MMK, Math.max(0, GAME_REWARD_AMOUNTS[tier]));
  return { clampedScore, tier, rewardMmk };
}
