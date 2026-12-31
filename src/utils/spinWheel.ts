import type {
  RechargeRecord,
  SpinDepositRule,
  SpinWheelSegment,
  SpinWheelSettings,
} from '../types/store.js';

export interface SpinWheelPaletteColor {
  hex: string;
  name: string;
}

// 48 curated distinct colors (covering 45-50 color palette swatches for Admin selection)
export const SPIN_WHEEL_COLOR_PALETTE: SpinWheelPaletteColor[] = [
  { hex: '#ef4444', name: 'Red' },
  { hex: '#dc2626', name: 'Crimson' },
  { hex: '#b91c1c', name: 'Ruby' },
  { hex: '#f43f5e', name: 'Rose' },
  { hex: '#e11d48', name: 'Carmine' },
  { hex: '#fb7185', name: 'Coral Pink' },
  { hex: '#f97316', name: 'Orange' },
  { hex: '#ea580c', name: 'Tangerine' },
  { hex: '#c2410c', name: 'Burnt Orange' },
  { hex: '#fb923c', name: 'Apricot' },
  { hex: '#f59e0b', name: 'Amber' },
  { hex: '#d97706', name: 'Gold Amber' },
  { hex: '#b45309', name: 'Bronze' },
  { hex: '#eab308', name: 'Yellow' },
  { hex: '#facc15', name: 'Sunburst' },
  { hex: '#ca8a04', name: 'Mustard' },
  { hex: '#84cc16', name: 'Lime' },
  { hex: '#65a30d', name: 'Olive Lime' },
  { hex: '#4d7c0f', name: 'Moss Green' },
  { hex: '#22c55e', name: 'Green' },
  { hex: '#16a34a', name: 'Emerald' },
  { hex: '#15803d', name: 'Forest' },
  { hex: '#10b981', name: 'Mint Emerald' },
  { hex: '#059669', name: 'Jade' },
  { hex: '#14b8a6', name: 'Teal' },
  { hex: '#0d9488', name: 'Deep Teal' },
  { hex: '#06b6d4', name: 'Cyan' },
  { hex: '#0891b2', name: 'Turquoise' },
  { hex: '#0ea5e9', name: 'Sky Blue' },
  { hex: '#0284c7', name: 'Cerulean' },
  { hex: '#38bdf8', name: 'Azure' },
  { hex: '#3b82f6', name: 'Blue' },
  { hex: '#2563eb', name: 'Royal Blue' },
  { hex: '#1d4ed8', name: 'Cobalt' },
  { hex: '#6366f1', name: 'Indigo' },
  { hex: '#4f46e5', name: 'Deep Indigo' },
  { hex: '#8b5cf6', name: 'Violet' },
  { hex: '#7c3aed', name: 'Electric Violet' },
  { hex: '#a855f7', name: 'Purple' },
  { hex: '#9333ea', name: 'Orchid' },
  { hex: '#c084fc', name: 'Lavender' },
  { hex: '#d946ef', name: 'Fuchsia' },
  { hex: '#ec4899', name: 'Magenta' },
  { hex: '#db2777', name: 'Hot Pink' },
  { hex: '#78716c', name: 'Warm Stone' },
  { hex: '#475569', name: 'Slate' },
  { hex: '#334155', name: 'Charcoal' },
  { hex: '#292012', name: 'Espresso' },
];

export const LUCKY_SPIN_MAX_PRIZE_MMK = 50000;

export const DEFAULT_SPIN_WHEEL_SEGMENTS: SpinWheelSegment[] = [
  {
    id: 'spin-seg-100',
    label: '100 MMK',
    bonusAmountMmk: 100,
    weight: 55,
    color: '#7e22ce',
    enabled: true,
  },
  {
    id: 'spin-seg-500',
    label: '500 MMK',
    bonusAmountMmk: 500,
    weight: 25,
    color: '#6d28d9',
    enabled: true,
  },
  {
    id: 'spin-seg-1000',
    label: '1,000 MMK',
    bonusAmountMmk: 1000,
    weight: 12,
    color: '#4f46e5',
    enabled: true,
  },
  {
    id: 'spin-seg-5000',
    label: '5,000 MMK',
    bonusAmountMmk: 5000,
    weight: 5,
    color: '#9333ea',
    enabled: true,
  },
  {
    id: 'spin-seg-10000',
    label: '10,000 MMK',
    bonusAmountMmk: 10000,
    weight: 2.5,
    color: '#a21caf',
    enabled: true,
  },
  {
    id: 'spin-seg-50000',
    label: '50,000 MMK',
    bonusAmountMmk: 50000,
    weight: 0.5,
    color: '#d97706',
    enabled: true,
  },
];

export const DEFAULT_SPIN_DEPOSIT_RULES: SpinDepositRule[] = [
  {
    id: 'spin-rule-10k',
    minDailyDepositMmk: 10000,
    spinCount: 1,
    enabled: true,
  },
  {
    id: 'spin-rule-30k',
    minDailyDepositMmk: 30000,
    spinCount: 3,
    enabled: true,
  },
  {
    id: 'spin-rule-50k',
    minDailyDepositMmk: 50000,
    spinCount: 5,
    enabled: true,
  },
];

export const LUCKY_SPIN_SCHEMA_VERSION = 2;

export const DEFAULT_SPIN_WHEEL_SETTINGS: SpinWheelSettings = {
  schemaVersion: LUCKY_SPIN_SCHEMA_VERSION,
  enabled: true,
  title: 'Lucky Spin Wheel',
  subtitle: 'ကံစမ်းမဲဘီးလှည့်ပြီး 50,000 MMK အထိ Wallet Bonus ရယူပါ',
  dailyLimitPerUser: 0,
  depositRulesEnabled: true,
  maxSpinsPerDay: 5,
  depositRules: DEFAULT_SPIN_DEPOSIT_RULES,
  guaranteedSegmentId: null,
  segments: DEFAULT_SPIN_WHEEL_SEGMENTS,
};

export function needsLuckySpinSchemaUpgrade(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return true;
  }
  const obj = raw as Record<string, unknown>;
  const ver = Number(obj.schemaVersion);
  return !Number.isFinite(ver) || Math.floor(ver) < LUCKY_SPIN_SCHEMA_VERSION;
}

export function sanitizeHexColor(raw: unknown, fallback = '#f59e0b'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function getContrastTextColor(hexColor: string): '#ffffff' | '#292012' {
  const safe = sanitizeHexColor(hexColor, '#f59e0b');
  const r = parseInt(safe.slice(1, 3), 16) / 255;
  const g = parseInt(safe.slice(3, 5), 16) / 255;
  const b = parseInt(safe.slice(5, 7), 16) / 255;
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  const luminance =
    0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.44 ? '#292012' : '#ffffff';
}

export function sanitizeSpinWheelSegments(raw: unknown): SpinWheelSegment[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_SPIN_WHEEL_SEGMENTS;
  }

  const parsed = raw
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === 'object'),
    )
    .map((item, idx): SpinWheelSegment | null => {
      const id =
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 64)
          : `spin-seg-${idx + 1}`;
      const label =
        typeof item.label === 'string' && item.label.trim()
          ? item.label.trim().slice(0, 32)
          : '';
      const bonusNum = Math.round(Number(item.bonusAmountMmk) || 0);
      const bonusAmountMmk = Math.max(0, Math.min(10_000_000, bonusNum));
      const weightNum = Number(item.weight);
      const weight =
        Number.isFinite(weightNum) && weightNum >= 0
          ? Math.min(1000, Math.round(weightNum * 10) / 10)
          : 0;
      const fallbackColor =
        SPIN_WHEEL_COLOR_PALETTE[idx % SPIN_WHEEL_COLOR_PALETTE.length].hex;
      const color = sanitizeHexColor(item.color, fallbackColor);
      const enabled = item.enabled !== false;

      if (!label && bonusAmountMmk <= 0) return null;

      return {
        id,
        label: label || `${bonusAmountMmk.toLocaleString('en-US')} MMK`,
        bonusAmountMmk,
        weight,
        color,
        enabled,
      };
    })
    .filter((item): item is SpinWheelSegment => item !== null);

  return parsed.length > 0 ? parsed : DEFAULT_SPIN_WHEEL_SEGMENTS;
}

export function sanitizeSpinDepositRules(raw: unknown): SpinDepositRule[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_SPIN_DEPOSIT_RULES;
  }

  return raw
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === 'object'),
    )
    .map((item, idx): SpinDepositRule | null => {
      const id =
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 64)
          : `spin-rule-${idx + 1}`;
      const minNum = Math.round(Number(item.minDailyDepositMmk) || 0);
      const minDailyDepositMmk = Math.max(1, Math.min(100_000_000, minNum));
      const countNum = Math.floor(Number(item.spinCount) || 0);
      const spinCount = Math.max(1, Math.min(100, countNum));
      if (!Number.isFinite(minNum) || minNum <= 0 || countNum <= 0) return null;
      return {
        id,
        minDailyDepositMmk,
        spinCount,
        enabled: item.enabled !== false,
      };
    })
    .filter((item): item is SpinDepositRule => item !== null)
    .sort((a, b) => a.minDailyDepositMmk - b.minDailyDepositMmk);
}

export function resolveSpinWheelSettings(raw: unknown): SpinWheelSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return DEFAULT_SPIN_WHEEL_SETTINGS;
  }

  const obj = raw as Record<string, unknown>;
  const limitsResetAt =
    typeof obj.limitsResetAt === 'string' && obj.limitsResetAt.trim()
      ? obj.limitsResetAt.trim()
      : undefined;

  // One-time migration guard: upgrade any unversioned / legacy (< v2) spin_wheel
  // payload (e.g., old 100..3,000 MMK prizes, 100,100=10 tier, Max 10/day) to the
  // restored Lucky Spin defaults while keeping explicit pause toggle & reset marker.
  // Any config saved with schemaVersion >= LUCKY_SPIN_SCHEMA_VERSION preserves all
  // subsequent admin edits untouched.
  if (needsLuckySpinSchemaUpgrade(obj)) {
    return {
      ...DEFAULT_SPIN_WHEEL_SETTINGS,
      schemaVersion: LUCKY_SPIN_SCHEMA_VERSION,
      enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
      depositRules: DEFAULT_SPIN_DEPOSIT_RULES.map((r) => ({ ...r })),
      segments: DEFAULT_SPIN_WHEEL_SEGMENTS.map((s) => ({ ...s })),
      guaranteedSegmentId: null,
      ...(limitsResetAt ? { limitsResetAt } : {}),
    };
  }

  const segments = sanitizeSpinWheelSegments(obj.segments);
  const rawLimit = Number(obj.dailyLimitPerUser);
  const dailyLimitPerUser =
    Number.isFinite(rawLimit) && rawLimit >= 0
      ? Math.min(100, Math.floor(rawLimit))
      : 0;

  const depositRulesEnabled = obj.depositRulesEnabled !== false;
  const rawMaxPerDay = Number(obj.maxSpinsPerDay);
  const maxSpinsPerDay =
    Number.isFinite(rawMaxPerDay) && rawMaxPerDay >= 0
      ? Math.min(100, Math.floor(rawMaxPerDay))
      : DEFAULT_SPIN_WHEEL_SETTINGS.maxSpinsPerDay ?? 5;
  const depositRules = sanitizeSpinDepositRules(obj.depositRules);

  return {
    schemaVersion: LUCKY_SPIN_SCHEMA_VERSION,
    enabled: obj.enabled !== false,
    title:
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim().slice(0, 60)
        : DEFAULT_SPIN_WHEEL_SETTINGS.title,
    subtitle:
      typeof obj.subtitle === 'string' && obj.subtitle.trim()
        ? obj.subtitle.trim().slice(0, 120)
        : DEFAULT_SPIN_WHEEL_SETTINGS.subtitle,
    dailyLimitPerUser,
    depositRulesEnabled,
    maxSpinsPerDay,
    depositRules,
    // Always null: pure weighted probability only (no forced guaranteed-win override)
    guaranteedSegmentId: null,
    limitsResetAt,
    segments,
  };
}

export function getActiveSpinSegments(settings: SpinWheelSettings): SpinWheelSegment[] {
  const safeSegments = Array.isArray(settings.segments)
    ? settings.segments
    : DEFAULT_SPIN_WHEEL_SEGMENTS;
  const enabled = safeSegments.filter((s) => s && s.enabled !== false);
  return enabled.length > 0 ? enabled : safeSegments;
}

export function getActiveSpinDepositRules(settings: SpinWheelSettings): SpinDepositRule[] {
  const safeRules = Array.isArray(settings.depositRules)
    ? settings.depositRules
    : DEFAULT_SPIN_DEPOSIT_RULES;
  return safeRules
    .filter(
      (r) =>
        r &&
        r.enabled !== false &&
        Number(r.minDailyDepositMmk) > 0 &&
        Number(r.spinCount) > 0,
    )
    .sort((a, b) => a.minDailyDepositMmk - b.minDailyDepositMmk);
}

/**
 * Selects the winning Spin Wheel segment using weighted random selection
 * among active segments with `weight > 0` (larger prizes rarer; no forced guaranteed-win).
 */
export function selectSpinWheelWinner(
  settings: SpinWheelSettings,
  randomSource: () => number = Math.random,
): { segment: SpinWheelSegment; index: number; activeSegments: SpinWheelSegment[] } {
  const activeSegments = getActiveSpinSegments(settings);

  const positiveWeights = activeSegments.map((s) =>
    Math.max(0, Number(s.weight) || 0),
  );
  const totalWeight = positiveWeights.reduce((acc, w) => acc + w, 0);

  if (totalWeight <= 0) {
    let lowestIndex = 0;
    for (let i = 1; i < activeSegments.length; i += 1) {
      if (
        (Number(activeSegments[i].bonusAmountMmk) || 0) <
        (Number(activeSegments[lowestIndex].bonusAmountMmk) || 0)
      ) {
        lowestIndex = i;
      }
    }
    return {
      segment: activeSegments[lowestIndex],
      index: lowestIndex,
      activeSegments,
    };
  }

  const randVal = Math.max(0, Math.min(0.999999999, randomSource())) * totalWeight;
  let cumulative = 0;
  for (let i = 0; i < activeSegments.length; i += 1) {
    const w = positiveWeights[i];
    if (w <= 0) continue;
    cumulative += w;
    if (randVal < cumulative) {
      return {
        segment: activeSegments[i],
        index: i,
        activeSegments,
      };
    }
  }

  const lastPositiveIdx = positiveWeights.reduce(
    (best, w, idx) => (w > 0 ? idx : best),
    0,
  );
  return {
    segment: activeSegments[lastPositiveIdx],
    index: lastPositiveIdx,
    activeSegments,
  };
}

/**
 * Calculates the exact clockwise CSS rotation angle so segment `segmentIndex`
 * lands squarely under the top 12-o'clock pointer.
 */
export function computeWheelTargetRotation(
  currentRotation: number,
  segmentIndex: number,
  totalSegments: number,
): number {
  const count = Math.max(1, totalSegments);
  const sliceDeg = 360 / count;
  const centerDeg = (segmentIndex + 0.5) * sliceDeg;
  const safeJitter = (Math.random() - 0.5) * sliceDeg * 0.52;
  const desiredMod = (((360 - (centerDeg + safeJitter)) % 360) + 360) % 360;
  const currentMod = ((currentRotation % 360) + 360) % 360;
  const deltaMod = (desiredMod - currentMod + 360) % 360;
  const extraTurns = (5 + Math.floor(Math.random() * 3)) * 360;
  return currentRotation + extraTurns + deltaMod;
}

export function getMyanmarDateKey(date: Date = new Date()): string {
  // UTC+6:30 (Myanmar Standard Time) — resets cleanly at 12:00 AM MMT
  const mmOffsetMs = 6.5 * 60 * 60 * 1000;
  const shifted = new Date(date.getTime() + mmOffsetMs);
  return shifted.toISOString().slice(0, 10);
}

export function getRecordMyanmarDateKey(rawTimestamp: string | null | undefined): string | null {
  if (!rawTimestamp || typeof rawTimestamp !== 'string') return null;
  const trimmed = rawTimestamp.trim();
  if (!trimmed) return null;

  // ISO strings with explicit timezone/Z -> shift accurately to UTC+6:30
  if (trimmed.includes('T') && (trimmed.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(trimmed))) {
    const d = new Date(trimmed);
    if (!Number.isNaN(d.getTime())) {
      return getMyanmarDateKey(d);
    }
  }

  // Local display timestamps formatted as "YYYY-MM-DD HH:mm" -> parse in runtime local TZ or extract YYYY-MM-DD
  const parsed = new Date(trimmed.replace(' ', 'T'));
  if (!Number.isNaN(parsed.getTime())) {
    return getMyanmarDateKey(parsed);
  }

  const dateMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  return dateMatch ? dateMatch[1] : null;
}

export function isApprovedRechargeStatus(status: string | null | undefined): boolean {
  const s = (status || '').trim();
  const lower = s.toLowerCase();
  return s === 'အတည်ပြုပြီး' || lower === 'approved' || lower === 'completed';
}

export function computeTodayApprovedDepositMmk(params: {
  recharges: RechargeRecord[];
  matchesUser: (r: RechargeRecord) => boolean;
  todayKey?: string;
}): number {
  const targetDay = params.todayKey || getMyanmarDateKey();
  if (!Array.isArray(params.recharges)) return 0;

  return params.recharges.reduce((sum, rec) => {
    if (!rec || !isApprovedRechargeStatus(rec.status)) return sum;
    if (!params.matchesUser(rec)) return sum;
    const timestamp = rec.reviewedAtIso || rec.createdAtIso || rec.createdAt;
    const recDay = getRecordMyanmarDateKey(timestamp);
    if (recDay !== targetDay) return sum;
    return sum + Math.max(0, Number(rec.amountMmk) || 0);
  }, 0);
}

export interface SpinEligibilitySummary {
  depositRulesEnabled: boolean;
  todayApprovedDepositMmk: number;
  maxSpinsPerDay: number;
  spinsUsedToday: number;
  rechargeEarnedSpinsToday: number;
  adminBonusSpinsToday: number;
  earnedSpinsToday: number | null;
  remainingSpinsToday: number | null;
  activeRules: SpinDepositRule[];
  matchedRule: SpinDepositRule | null;
  nextRule: SpinDepositRule | null;
  neededMoreMmk: number;
  nextRuleEffectiveSpins: number;
  additionalSpinsForNextRule: number;
  canSpin: boolean;
  blockReason: string | null;
}

export function computeEarnedSpinsFromRechargeAmount(
  depositMmk: number,
  settings: SpinWheelSettings,
): {
  earnedSpins: number;
  matchedRule: SpinDepositRule | null;
} {
  const resolved = resolveSpinWheelSettings(settings);
  const deposit = Math.max(0, Math.round(Number(depositMmk) || 0));
  const activeRules = getActiveSpinDepositRules(resolved);
  const maxPerDay = Math.max(0, Math.floor(Number(resolved.maxSpinsPerDay) || 0));

  let matchedRule: SpinDepositRule | null = null;
  for (const rule of activeRules) {
    if (deposit >= rule.minDailyDepositMmk) {
      matchedRule = rule;
    }
  }
  const rawRuleSpins = matchedRule ? matchedRule.spinCount : 0;
  const earnedSpins = maxPerDay > 0 ? Math.min(rawRuleSpins, maxPerDay) : rawRuleSpins;
  return { earnedSpins, matchedRule };
}

export function computeSpinEligibility(params: {
  settings: SpinWheelSettings;
  todayApprovedDepositMmk: number;
  spinsUsedToday: number;
  adminBonusSpinsToday?: number;
}): SpinEligibilitySummary {
  const settings = resolveSpinWheelSettings(params.settings);
  const depositRulesEnabled = settings.depositRulesEnabled !== false;
  const activeRules = getActiveSpinDepositRules(settings);
  const deposit = Math.max(0, Math.round(Number(params.todayApprovedDepositMmk) || 0));
  const used = Math.max(0, Math.floor(Number(params.spinsUsedToday) || 0));
  const adminBonus = Math.max(0, Math.floor(Number(params.adminBonusSpinsToday) || 0));
  const maxPerDay = Math.max(0, Math.floor(Number(settings.maxSpinsPerDay) || 0));

  if (!depositRulesEnabled) {
    const limit = Math.max(0, Math.floor(Number(settings.dailyLimitPerUser) || 0));
    const effectiveLimit = limit > 0 ? limit : maxPerDay > 0 ? maxPerDay : 0;
    const baseSpins = effectiveLimit > 0 ? effectiveLimit : null;
    const earned = baseSpins !== null ? baseSpins + adminBonus : null;
    const remaining = earned !== null ? Math.max(0, earned - used) : null;
    const canSpin = settings.enabled && (remaining === null || remaining > 0);
    const blockReason = !settings.enabled
      ? 'Spin Wheel ကို ယာယီပိတ်ထားပါသည်။'
      : remaining !== null && remaining <= 0
        ? `ယနေ့ Spin လှည့်ခွင့် (${earned} ကြိမ်) ပြည့်သွားပါပြီ။ မနက်ဖြန် ည ၁၂:၀၀ (MMT) တွင် အသစ်ပြန်စပါမည်။`
        : null;

    return {
      depositRulesEnabled: false,
      todayApprovedDepositMmk: deposit,
      maxSpinsPerDay: maxPerDay,
      spinsUsedToday: used,
      rechargeEarnedSpinsToday: baseSpins ?? 0,
      adminBonusSpinsToday: adminBonus,
      earnedSpinsToday: earned,
      remainingSpinsToday: remaining,
      activeRules,
      matchedRule: null,
      nextRule: null,
      neededMoreMmk: 0,
      nextRuleEffectiveSpins: 0,
      additionalSpinsForNextRule: 0,
      canSpin,
      blockReason,
    };
  }

  const { earnedSpins: cappedRechargeEarned, matchedRule } =
    computeEarnedSpinsFromRechargeAmount(deposit, settings);
  const totalAvailableToday = cappedRechargeEarned + adminBonus;
  const remaining = Math.max(0, totalAvailableToday - used);

  let nextRule: SpinDepositRule | null = null;
  let nextRuleEffectiveSpins = 0;
  let additionalSpinsForNextRule = 0;

  for (const rule of activeRules) {
    if (rule.minDailyDepositMmk > deposit) {
      const candidateSpins =
        maxPerDay > 0 ? Math.min(rule.spinCount, maxPerDay) : rule.spinCount;
      if (candidateSpins > cappedRechargeEarned) {
        nextRule = rule;
        nextRuleEffectiveSpins = candidateSpins;
        additionalSpinsForNextRule = candidateSpins - cappedRechargeEarned;
        break;
      }
    }
  }

  const neededMoreMmk = nextRule
    ? Math.max(0, nextRule.minDailyDepositMmk - deposit)
    : 0;

  let blockReason: string | null = null;
  if (!settings.enabled) {
    blockReason = 'Spin Wheel ကို ယာယီပိတ်ထားပါသည်။';
  } else if (activeRules.length === 0 && adminBonus <= 0) {
    blockReason =
      'ယနေ့အတွက် Spin Wheel Rule သတ်မှတ်ထားခြင်း မရှိသေးပါ။';
  } else if (remaining <= 0) {
    if (totalAvailableToday === 0) {
      blockReason = nextRule
        ? `ယနေ့အတွက် လှည့်ခွင့်မရှိသေးပါ — အနည်းဆုံး ${neededMoreMmk.toLocaleString('en-US')} MMK ငွေဖြည့်သွင်းပြီး Spin ${nextRuleEffectiveSpins} ကြိမ် ရယူပါ။`
        : 'ယနေ့အတွက် လှည့်ခွင့်မရှိသေးပါ — သတ်မှတ်ငွေပမာဏ ထပ်မံဖြည့်သွင်းပါ။';
    } else if (nextRule && neededMoreMmk > 0) {
      blockReason = `ယနေ့အတွက် လှည့်ခွင့် (${totalAvailableToday} ကြိမ်) ပြည့်သွားပါပြီ — နောက်ထပ် ${neededMoreMmk.toLocaleString('en-US')} MMK ထပ်မံဖြည့်သွင်းပါက စုစုပေါင်း ${nextRuleEffectiveSpins + adminBonus} ကြိမ် (+${additionalSpinsForNextRule} ကြိမ်) ထပ်ရပါမည်။`;
    } else {
      blockReason = `ယနေ့အတွက် လှည့်ခွင့်မရှိတော့ပါ (${used}/${totalAvailableToday} ကြိမ် ပြည့်သွားပါပြီ) — မနက်ဖြန် ည ၁၂:၀၀ (MMT) တွင် အသစ်ပြန်စပါမည်။`;
    }
  }

  return {
    depositRulesEnabled: true,
    todayApprovedDepositMmk: deposit,
    maxSpinsPerDay: maxPerDay,
    spinsUsedToday: used,
    rechargeEarnedSpinsToday: cappedRechargeEarned,
    adminBonusSpinsToday: adminBonus,
    earnedSpinsToday: totalAvailableToday,
    remainingSpinsToday: remaining,
    activeRules,
    matchedRule,
    nextRule,
    neededMoreMmk,
    nextRuleEffectiveSpins,
    additionalSpinsForNextRule,
    canSpin: settings.enabled && remaining > 0,
    blockReason,
  };
}

export function mapSpinWheelSegmentsToHubSegments(
  settings: SpinWheelSettings,
): HubSpinSegment[] {
  const active = getActiveSpinSegments(resolveSpinWheelSettings(settings));
  return active.map((seg) => {
    const rewardMmk = Math.max(0, Math.round(Number(seg.bonusAmountMmk) || 0));
    const formatted = rewardMmk.toLocaleString('en-US');
    return {
      id: seg.id,
      label: seg.label || `${formatted} MMK`,
      myanmarLabel: `${formatted} ကျပ် Wallet Bonus`,
      shortLabel: seg.label || `${formatted} MMK`,
      prizeType: rewardMmk > 0 ? 'wallet' : 'none',
      rewardMmk,
      ticketsAwarded: 0,
      chancesAwarded: 0,
      weight: Math.max(0, Number(seg.weight) || 0),
      color: sanitizeHexColor(seg.color, '#7e22ce'),
      accentColor: rewardMmk >= 10000 ? '#fef3c7' : '#f3e8ff',
    };
  });
}

/**
 * Games Hub Spin Wheel (Purple Shop Edition)
 *
 * Weighted odds (sum = 1000 basis points = 100.0%):
 * - Try Again         : 29.0% (0 MMK)
 * - 100 MMK           : 26.0% (100 MMK)
 * - +1 Ticket         : 15.0% (+1 game ticket)
 * - 200 MMK           : 14.5% (200 MMK)
 * - +1 Spin Chance    :  8.0% (+1 spin chance)
 * - 500 MMK           :  6.0% (500 MMK)
 * - 1,000 MMK Jackpot :  1.5% (1,000 MMK max cap)
 *
 * Expected Cash Value math per 350 MMK ticket spin:
 * - Direct MMK payout EV = (0*0.29) + (100*0.26) + (200*0.145) + (500*0.06) + (1000*0.015) = 100.0 MMK
 * - Replay factor from +1 Ticket (15%) + +1 Spin Chance (8%) = 1 / (1 - 0.23) = 1.2987x
 * - Effective expected MMK paid out over replay chain = 100.0 * 1.2987 = ~129.87 MMK per 350 MMK ticket (~37.1% RTP)
 * - Single-spin expected wallet + ticket face equivalent = 100 + 0.15*350 + 0.08*130 = ~162.9 MMK (< 350 MMK ticket price)
 */
import type { HubSpinSegment } from '../types/store';

export const HUB_SPIN_MAX_REWARD_MMK = 1000;
export const HUB_SPIN_TOTAL_WEIGHT = 1000;

export const HUB_SPIN_SEGMENTS: HubSpinSegment[] = [
  {
    id: 'try_again',
    label: 'Try Again',
    myanmarLabel: 'ကံမကောင်းသေးပါ',
    shortLabel: '0 MMK',
    prizeType: 'none',
    rewardMmk: 0,
    ticketsAwarded: 0,
    chancesAwarded: 0,
    weight: 290,
    color: '#3b2459',
    accentColor: '#a78bfa',
  },
  {
    id: 'mmk_100',
    label: '100 MMK',
    myanmarLabel: '၁၀၀ ကျပ်',
    shortLabel: '100 MMK',
    prizeType: 'wallet',
    rewardMmk: 100,
    ticketsAwarded: 0,
    chancesAwarded: 0,
    weight: 260,
    color: '#6d28d9',
    accentColor: '#ddd6fe',
  },
  {
    id: 'plus_ticket',
    label: '+1 Ticket',
    myanmarLabel: 'လက်မှတ် +၁',
    shortLabel: '+1 Ticket',
    prizeType: 'ticket',
    rewardMmk: 0,
    ticketsAwarded: 1,
    chancesAwarded: 0,
    weight: 150,
    color: '#4f46e5',
    accentColor: '#c7d2fe',
  },
  {
    id: 'mmk_200',
    label: '200 MMK',
    myanmarLabel: '၂၀၀ ကျပ်',
    shortLabel: '200 MMK',
    prizeType: 'wallet',
    rewardMmk: 200,
    ticketsAwarded: 0,
    chancesAwarded: 0,
    weight: 145,
    color: '#7e22ce',
    accentColor: '#f3e8ff',
  },
  {
    id: 'plus_chance',
    label: '+1 Spin Chance',
    myanmarLabel: 'Spin အခွင့် +၁',
    shortLabel: '+1 Spin',
    prizeType: 'spin_chance',
    rewardMmk: 0,
    ticketsAwarded: 0,
    chancesAwarded: 1,
    weight: 80,
    color: '#a21caf',
    accentColor: '#fbcfe8',
  },
  {
    id: 'mmk_500',
    label: '500 MMK',
    myanmarLabel: '၅၀၀ ကျပ်',
    shortLabel: '500 MMK',
    prizeType: 'wallet',
    rewardMmk: 500,
    ticketsAwarded: 0,
    chancesAwarded: 0,
    weight: 60,
    color: '#9333ea',
    accentColor: '#fde68a',
  },
  {
    id: 'mmk_1000',
    label: '1,000 MMK',
    myanmarLabel: '၁,၀၀၀ ကျပ်',
    shortLabel: '1,000 MMK',
    prizeType: 'wallet',
    rewardMmk: 1000,
    ticketsAwarded: 0,
    chancesAwarded: 0,
    weight: 15,
    color: '#d97706',
    accentColor: '#fef3c7',
  },
];

export const HUB_SPIN_SEGMENT_MAP: Record<string, HubSpinSegment> = Object.fromEntries(
  HUB_SPIN_SEGMENTS.map((seg) => [seg.id, seg]),
);

export const HUB_SPIN_EV_SUMMARY = {
  ticketPriceMmk: 350,
  maxPrizeMmk: HUB_SPIN_MAX_REWARD_MMK,
  directCashEvMmk: 100,
  effectiveCashRtpMmk: 130,
  hitRatePercent: 71.0,
} as const;

export function selectHubSpinSegmentWeighted(randomFloat: number): {
  segment: HubSpinSegment;
  index: number;
} {
  const totalWeight = HUB_SPIN_SEGMENTS.reduce((sum, s) => sum + s.weight, 0);
  const clamped = Number.isFinite(randomFloat)
    ? Math.max(0, Math.min(0.999999999, randomFloat))
    : 0;
  let roll = clamped * totalWeight;
  for (let i = 0; i < HUB_SPIN_SEGMENTS.length; i++) {
    roll -= HUB_SPIN_SEGMENTS[i].weight;
    if (roll <= 0) {
      return { segment: HUB_SPIN_SEGMENTS[i], index: i };
    }
  }
  return { segment: HUB_SPIN_SEGMENTS[0], index: 0 };
}

/**
 * Computes an absolute CSS rotation angle (in degrees, monotonically increasing)
 * that lands the wheel cleanly with `segmentIndex` centered under the 12-o'clock pointer.
 */
export function computeHubWheelTargetRotation(
  currentRotationDeg: number,
  segmentIndex: number,
  totalSegments = HUB_SPIN_SEGMENTS.length,
  extraSpins = 6,
): number {
  const count = Math.max(1, totalSegments);
  const sliceDeg = 360 / count;
  const normalizedTarget = ((360 - (segmentIndex * sliceDeg + sliceDeg / 2)) % 360 + 360) % 360;
  const currentMod = ((currentRotationDeg % 360) + 360) % 360;
  let deltaMod = normalizedTarget - currentMod;
  if (deltaMod < 0) deltaMod += 360;
  // Subtle natural jitter within +-22% of slice width so consecutive hits look organic
  const maxJitter = sliceDeg * 0.16;
  const jitter = (Math.random() * 2 - 1) * maxJitter;
  return currentRotationDeg + extraSpins * 360 + deltaMod + jitter;
}


