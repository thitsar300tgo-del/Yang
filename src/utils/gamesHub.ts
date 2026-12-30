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
export const MAX_GAME_REWARD_MMK = 100;

export const GAME_REWARD_AMOUNTS: Record<GameRewardTier, number> = {
  none: 0,
  bronze: 25,
  silver: 50,
  gold: 100,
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
    subtitle: 'Catch falling diamonds & dodge bombs',
    howToPlay: 'Drag basket or use arrow keys to catch diamonds (45s). Avoid dark bombs.',
    durationSec: 45,
    enabled: true,
    ticketCost: 1,
    tierThresholds: {
      bronze: 60,
      silver: 140,
      gold: 240,
    },
    maxPossibleScore: 1800,
    minDurationMs: 4000,
    accentHex: '#0284c7',
  },
  lanternSkyRunner: {
    id: 'lanternSkyRunner',
    name: 'Lantern Sky Runner',
    myanmarName: 'မီးပုံးကောင်းကင်ပြေးပွဲ',
    subtitle: 'Jump rooftop obstacles & collect lanterns',
    howToPlay: 'Tap, click, or press Space to jump across clouds. Collect lanterns & survive.',
    durationSec: 0,
    enabled: true,
    ticketCost: 1,
    tierThresholds: {
      bronze: 70,
      silver: 160,
      gold: 280,
    },
    maxPossibleScore: 5000,
    minDurationMs: 3000,
    accentHex: '#d97706',
  },
  lethweiComboClash: {
    id: 'lethweiComboClash',
    name: 'Lethwei Combo Clash',
    myanmarName: 'လက်ဝှေ့ ကွန်ဘိုတိုက်ပွဲ',
    subtitle: 'Hit strike sequences fast for combo score',
    howToPlay: 'Tap the prompted strike buttons (or press 1-4 / A-S-D-F) in order to build combos.',
    durationSec: 45,
    enabled: true,
    ticketCost: 1,
    tierThresholds: {
      bronze: 75,
      silver: 170,
      gold: 290,
    },
    maxPossibleScore: 3000,
    minDurationMs: 4000,
    accentHex: '#dc2626',
  },
  thingyanSplashBattle: {
    id: 'thingyanSplashBattle',
    name: 'Thingyan Splash Battle',
    myanmarName: 'သင်္ကြန် ရေပက်ပြိုင်ပွဲ',
    subtitle: 'Splash moving targets before time runs out',
    howToPlay: 'Tap moving water targets & golden bowls (40s). Avoid smiling flower decoys.',
    durationSec: 40,
    enabled: true,
    ticketCost: 1,
    tierThresholds: {
      bronze: 70,
      silver: 150,
      gold: 260,
    },
    maxPossibleScore: 2500,
    minDurationMs: 4000,
    accentHex: '#0891b2',
  },
  heroMemoryMatch: {
    id: 'heroMemoryMatch',
    name: 'Hero Memory Match',
    myanmarName: 'သူရဲကောင်း မှတ်ဉာဏ်ကတ်',
    subtitle: 'Match all 8 hero pairs with fewer moves',
    howToPlay: 'Flip two cards to match pairs. Fewer moves & faster finish unlock Gold 100 MMK.',
    durationSec: 60,
    enabled: true,
    ticketCost: 1,
    tierThresholds: {
      bronze: 70,
      silver: 150,
      gold: 230,
    },
    maxPossibleScore: 1000,
    minDurationMs: 3000,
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
 * Hard cap is strictly 100 MMK per play.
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

  const rewardMmk = Math.min(MAX_GAME_REWARD_MMK, Math.max(0, GAME_REWARD_AMOUNTS[tier]));
  return { clampedScore, tier, rewardMmk };
}
