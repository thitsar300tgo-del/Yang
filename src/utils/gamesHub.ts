import type {
  GamesHubSettings,
  MiniGameConfig,
  MiniGameId,
  PlinkoRiskLevel,
  SlotJackpotRule,
  WheelSegmentConfig,
} from '../types/store.js';

export const MINI_GAME_ORDER: MiniGameId[] = [
  'golden777',
  'aviator',
  'plinko',
  'mines25',
  'luckyWheel',
];

export const MINI_GAME_ARTWORK: Record<MiniGameId, string> = {
  golden777: '/src/assets/images/yy_game_golden_777_1798276893638.jpg',
  aviator: '/src/assets/images/yy_game_aviator_1798276893815.jpg',
  plinko: '/src/assets/images/yy_game_plinko_1798276894307.jpg',
  mines25: '/src/assets/images/yy_game_mines_25_1798276894670.jpg',
  luckyWheel: '/src/assets/images/yy_game_lucky_wheel_1798276894968.jpg',
};

export const DEFAULT_WHEEL_COLORS = [
  '#1b0e30',
  '#5b21b6',
  '#2a1348',
  '#7c3aed',
  '#1b0e30',
  '#b45309',
  '#4c1d95',
  '#eab308',
];

export const DEFAULT_LUCKY_WHEEL_SEGMENTS: WheelSegmentConfig[] = [
  { id: 'seg-0', label: '0x', mult: 0, weight: 24, isLoss: true, color: '#1b0e30' },
  { id: 'seg-1', label: '1.5x', mult: 1.5, weight: 20, isLoss: false, color: '#5b21b6' },
  { id: 'seg-2', label: '0.5x', mult: 0.5, weight: 16, isLoss: false, color: '#2a1348' },
  { id: 'seg-3', label: '3x', mult: 3, weight: 11, isLoss: false, color: '#7c3aed' },
  { id: 'seg-4', label: '0x', mult: 0, weight: 22, isLoss: true, color: '#1b0e30' },
  { id: 'seg-5', label: '5x', mult: 5, weight: 5, isLoss: false, color: '#b45309' },
  { id: 'seg-6', label: '1x', mult: 1, weight: 14, isLoss: false, color: '#4c1d95' },
  { id: 'seg-7', label: '12x', mult: 12, weight: 2, isLoss: false, color: '#eab308' },
];

export function normalizeWheelSegments(raw: unknown): WheelSegmentConfig[] {
  if (!Array.isArray(raw) || raw.length < 2) {
    return DEFAULT_LUCKY_WHEEL_SEGMENTS.map((s) => ({ ...s }));
  }
  const cleaned: WheelSegmentConfig[] = raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 16)
    .map((item, idx) => {
      const multRaw = Number(item.mult);
      const isLoss = Boolean(item.isLoss) || !Number.isFinite(multRaw) || multRaw <= 0;
      const mult = isLoss ? 0 : Number(Math.min(200, Math.max(0.1, multRaw)).toFixed(2));
      const weightRaw = Number(item.weight);
      const weight = Number.isFinite(weightRaw) ? Math.min(100, Math.max(0.1, Number(weightRaw.toFixed(1)))) : 10;
      const rawLabel = typeof item.label === 'string' && item.label.trim() ? item.label.trim() : `${mult}x`;
      const color =
        typeof item.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.color.trim())
          ? item.color.trim()
          : DEFAULT_WHEEL_COLORS[idx % DEFAULT_WHEEL_COLORS.length];
      return {
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `seg-${idx}`,
        label: rawLabel.slice(0, 14),
        mult,
        weight,
        isLoss,
        color,
      };
    });
  return cleaned.length >= 2 ? cleaned : DEFAULT_LUCKY_WHEEL_SEGMENTS.map((s) => ({ ...s }));
}

export function normalizeMinesAllowedCounts(
  raw: unknown,
  minCount = 1,
  maxCount = 24,
): number[] {
  const safeMin = Math.min(23, Math.max(1, Math.round(minCount)));
  const safeMax = Math.min(24, Math.max(safeMin, Math.round(maxCount)));
  const source = Array.isArray(raw) ? raw : [1, 3, 5, 10];
  const unique = Array.from(
    new Set(
      source
        .map((n) => Math.round(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= safeMin && n <= safeMax),
    ),
  ).sort((a, b) => a - b);
  return unique.length > 0 ? unique.slice(0, 6) : [safeMin];
}

export function createDefaultGamesHubSettings(): GamesHubSettings {
  return {
    globalEnabled: true,
    updatedAt: new Date().toISOString(),
    games: {
      golden777: {
        id: 'golden777',
        name: 'Golden 777',
        myanmarName: 'ရွှေ ၇၇၇ စလော့',
        subtitle: 'Slot · Lever / Double-up',
        image: MINI_GAME_ARTWORK.golden777,
        enabled: true,
        minBetMmk: 500,
        maxBetMmk: 100_000,
        poolCostMmk: 50_000,
        targetProfitPercent: 10,
        winBiasPercent: -4,
        payoutBonusPercent: 5,
        doubleUpOddsPercent: 46,
        zeroRiskChancePercent: 0,
        multiplierCap: 100,
        jackpotPoolMmk: 250_000,
        jackpotContributionPercent: 5,
        jackpotTriggerChancePercent: 1.5,
        slotNoWinWeightPercent: 58,
        slotJackpotRule: 'random_odds',
        slotJackpotMinBetMmk: 1000,
      },
      aviator: {
        id: 'aviator',
        name: 'Aviator',
        myanmarName: 'အေဗီယေတာ ဂျက်',
        subtitle: 'Crash · Cash out',
        image: MINI_GAME_ARTWORK.aviator,
        enabled: true,
        minBetMmk: 500,
        maxBetMmk: 100_000,
        poolCostMmk: 100_000,
        targetProfitPercent: 8,
        winBiasPercent: -5,
        payoutBonusPercent: 0,
        doubleUpOddsPercent: 45,
        zeroRiskChancePercent: 0,
        multiplierCap: 50,
        jackpotPoolMmk: 300_000,
        jackpotContributionPercent: 3,
        jackpotTriggerChancePercent: 1.0,
        aviatorEarlyCrashPercent: 12,
      },
      plinko: {
        id: 'plinko',
        name: 'Plinko',
        myanmarName: 'ပလင်ကို ဘောလုံး',
        subtitle: 'Drop · Multiplier',
        image: MINI_GAME_ARTWORK.plinko,
        enabled: true,
        minBetMmk: 500,
        maxBetMmk: 50_000,
        poolCostMmk: 60_000,
        targetProfitPercent: 7,
        winBiasPercent: -3,
        payoutBonusPercent: 5,
        doubleUpOddsPercent: 45,
        zeroRiskChancePercent: 0,
        multiplierCap: 33,
        jackpotPoolMmk: 150_000,
        jackpotContributionPercent: 4,
        jackpotTriggerChancePercent: 1.0,
        plinkoLowBucketWeightPercent: 55,
        plinkoDefaultRisk: 'high',
      },
      mines25: {
        id: 'mines25',
        name: 'Mines 25',
        myanmarName: 'မိုင်း ၂၅ စိန်ခဲ',
        subtitle: 'Gem Hunt · Cash out',
        image: MINI_GAME_ARTWORK.mines25,
        enabled: true,
        minBetMmk: 500,
        maxBetMmk: 100_000,
        poolCostMmk: 80_000,
        targetProfitPercent: 9,
        winBiasPercent: -5,
        payoutBonusPercent: 4,
        doubleUpOddsPercent: 45,
        zeroRiskChancePercent: 0,
        multiplierCap: 35,
        jackpotPoolMmk: 200_000,
        jackpotContributionPercent: 4,
        jackpotTriggerChancePercent: 1.2,
        minesAllowedCounts: [1, 3, 5, 10],
        minesMinCount: 1,
        minesMaxCount: 15,
        minesDefaultCount: 3,
      },
      luckyWheel: {
        id: 'luckyWheel',
        name: 'Lucky Wheel',
        myanmarName: 'ကံစမ်းဘီး လှည့်မယ်',
        subtitle: 'Wheel · 0x risk',
        image: MINI_GAME_ARTWORK.luckyWheel,
        enabled: true,
        minBetMmk: 500,
        maxBetMmk: 100_000,
        poolCostMmk: 40_000,
        targetProfitPercent: 12,
        winBiasPercent: -4,
        payoutBonusPercent: 8,
        doubleUpOddsPercent: 45,
        zeroRiskChancePercent: 32,
        multiplierCap: 20,
        jackpotPoolMmk: 180_000,
        jackpotContributionPercent: 5,
        jackpotTriggerChancePercent: 1.5,
        wheelSegments: DEFAULT_LUCKY_WHEEL_SEGMENTS.map((s) => ({ ...s })),
      },
    },
  };
}

export const DEFAULT_GAMES_HUB_SETTINGS: GamesHubSettings = createDefaultGamesHubSettings();

function clampNum(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizePlinkoRisk(raw: unknown, fallback: PlinkoRiskLevel): PlinkoRiskLevel {
  return raw === 'low' || raw === 'medium' || raw === 'high' ? raw : fallback;
}

function normalizeSlotJackpotRule(raw: unknown, fallback: SlotJackpotRule): SlotJackpotRule {
  return raw === 'random_odds' || raw === 'min_bet_threshold' || raw === 'high_streak' ? raw : fallback;
}

export function sanitizeMiniGameConfig(
  id: MiniGameId,
  raw: unknown,
  fallback: MiniGameConfig,
): MiniGameConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const minBetMmk = Math.round(clampNum(src.minBetMmk, 100, 100_000, fallback.minBetMmk));
  const maxBetMmk = Math.round(
    clampNum(src.maxBetMmk, minBetMmk, 1_000_000, Math.max(minBetMmk, fallback.maxBetMmk)),
  );

  const minesMinCount = Math.round(clampNum(src.minesMinCount, 1, 20, fallback.minesMinCount ?? 1));
  const minesMaxCount = Math.round(
    clampNum(src.minesMaxCount, minesMinCount, 24, fallback.minesMaxCount ?? 15),
  );
  const minesAllowedCounts = normalizeMinesAllowedCounts(
    src.minesAllowedCounts ?? fallback.minesAllowedCounts,
    minesMinCount,
    minesMaxCount,
  );
  const defaultMineFallback = fallback.minesDefaultCount ?? minesAllowedCounts[0] ?? 3;
  const minesDefaultCount = minesAllowedCounts.includes(Math.round(Number(src.minesDefaultCount)))
    ? Math.round(Number(src.minesDefaultCount))
    : minesAllowedCounts.includes(defaultMineFallback)
      ? defaultMineFallback
      : minesAllowedCounts[0];

  return {
    id,
    name: fallback.name,
    myanmarName: fallback.myanmarName,
    subtitle: fallback.subtitle,
    image: MINI_GAME_ARTWORK[id],
    enabled: typeof src.enabled === 'boolean' ? src.enabled : fallback.enabled,
    minBetMmk,
    maxBetMmk,
    poolCostMmk: Math.round(clampNum(src.poolCostMmk, 0, 50_000_000, fallback.poolCostMmk)),
    targetProfitPercent: Math.round(
      clampNum(src.targetProfitPercent, 2, 35, fallback.targetProfitPercent),
    ),
    winBiasPercent: Math.round(clampNum(src.winBiasPercent, -30, 30, fallback.winBiasPercent)),
    payoutBonusPercent: Math.round(
      clampNum(src.payoutBonusPercent, 0, 50, fallback.payoutBonusPercent),
    ),
    doubleUpOddsPercent: Math.round(
      clampNum(src.doubleUpOddsPercent, 10, 85, fallback.doubleUpOddsPercent),
    ),
    zeroRiskChancePercent: Math.round(
      clampNum(src.zeroRiskChancePercent, 5, 75, fallback.zeroRiskChancePercent),
    ),
    multiplierCap: Number(clampNum(src.multiplierCap, 2, 200, fallback.multiplierCap).toFixed(1)),
    jackpotPoolMmk: Math.round(clampNum(src.jackpotPoolMmk, 0, 100_000_000, fallback.jackpotPoolMmk)),
    jackpotContributionPercent: Number(
      clampNum(src.jackpotContributionPercent, 0, 20, fallback.jackpotContributionPercent).toFixed(1),
    ),
    jackpotTriggerChancePercent: Number(
      clampNum(src.jackpotTriggerChancePercent, 0, 10, fallback.jackpotTriggerChancePercent).toFixed(1),
    ),
    ...(id === 'mines25'
      ? {
          minesAllowedCounts,
          minesMinCount,
          minesMaxCount,
          minesDefaultCount,
        }
      : {}),
    ...(id === 'luckyWheel'
      ? {
          wheelSegments: normalizeWheelSegments(src.wheelSegments ?? fallback.wheelSegments),
        }
      : {}),
    ...(id === 'aviator'
      ? {
          aviatorEarlyCrashPercent: Math.round(
            clampNum(src.aviatorEarlyCrashPercent, 0, 60, fallback.aviatorEarlyCrashPercent ?? 12),
          ),
        }
      : {}),
    ...(id === 'plinko'
      ? {
          plinkoLowBucketWeightPercent: Math.round(
            clampNum(src.plinkoLowBucketWeightPercent, 10, 95, fallback.plinkoLowBucketWeightPercent ?? 55),
          ),
          plinkoDefaultRisk: normalizePlinkoRisk(
            src.plinkoDefaultRisk,
            fallback.plinkoDefaultRisk ?? 'high',
          ),
        }
      : {}),
    ...(id === 'golden777'
      ? {
          slotNoWinWeightPercent: Math.round(
            clampNum(src.slotNoWinWeightPercent, 10, 95, fallback.slotNoWinWeightPercent ?? 58),
          ),
          slotJackpotRule: normalizeSlotJackpotRule(
            src.slotJackpotRule,
            fallback.slotJackpotRule ?? 'random_odds',
          ),
          slotJackpotMinBetMmk: Math.round(
            clampNum(src.slotJackpotMinBetMmk, 100, 1_000_000, fallback.slotJackpotMinBetMmk ?? 1000),
          ),
        }
      : {}),
  };
}

export function sanitizeGamesHubSettings(raw: unknown): GamesHubSettings {
  const defaults = createDefaultGamesHubSettings();
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawGames =
    src.games && typeof src.games === 'object' ? (src.games as Record<string, unknown>) : {};

  const games = {} as Record<MiniGameId, MiniGameConfig>;
  for (const id of MINI_GAME_ORDER) {
    games[id] = sanitizeMiniGameConfig(id, rawGames[id], defaults.games[id]);
  }

  return {
    globalEnabled: typeof src.globalEnabled === 'boolean' ? src.globalEnabled : defaults.globalEnabled,
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : new Date().toISOString(),
    games,
  };
}

export function getImpliedRtpPercent(cfg: MiniGameConfig): number {
  return Math.max(60, Math.min(98, 100 - cfg.targetProfitPercent));
}

export function getWinFactor(cfg: MiniGameConfig): number {
  const rtpNorm = (getImpliedRtpPercent(cfg) - 65) / 33; // 0 -> 1
  const bias = cfg.winBiasPercent / 100; // -0.3 -> +0.3
  return Math.min(0.95, Math.max(0.2, 0.36 + rtpNorm * 0.42 + bias * 0.42));
}

export function getHouseEdgeFraction(cfg: MiniGameConfig): number {
  const base = cfg.targetProfitPercent / 100;
  const biasAdj = -cfg.winBiasPercent * 0.002;
  return Math.min(0.4, Math.max(0.02, base + biasAdj));
}
