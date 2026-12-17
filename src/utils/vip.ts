import { normalizePhone } from './phone.js';
import type {
  OrderRecord,
  UserAccount,
  VipBadgeColor,
  VipClaimRecord,
  VipTier,
} from '../types/store.js';

export interface VipColorPreset {
  id: VipBadgeColor;
  label: string;
  myanmarLabel: string;
  badgeClass: string;
  cardGradient: string;
  barClass: string;
  dotColor: string;
}

export const VIP_COLOR_PRESETS: VipColorPreset[] = [
  {
    id: 'amber',
    label: 'Gold Amber',
    myanmarLabel: 'ရွှေရောင် (Gold)',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
    cardGradient: 'from-amber-500 to-amber-600',
    barClass: 'bg-gradient-to-r from-amber-400 to-amber-600',
    dotColor: '#d97706',
  },
  {
    id: 'sky',
    label: 'Diamond Blue',
    myanmarLabel: 'မိုးပြာရောင် (Diamond)',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-300',
    cardGradient: 'from-sky-500 to-blue-600',
    barClass: 'bg-gradient-to-r from-sky-400 to-blue-600',
    dotColor: '#0284c7',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    myanmarLabel: 'မြစိမ်းရောင် (Emerald)',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    cardGradient: 'from-emerald-500 to-teal-600',
    barClass: 'bg-gradient-to-r from-emerald-400 to-teal-600',
    dotColor: '#059669',
  },
  {
    id: 'purple',
    label: 'Royal Purple',
    myanmarLabel: 'ခရမ်းရောင် (Royal)',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-300',
    cardGradient: 'from-purple-500 to-indigo-600',
    barClass: 'bg-gradient-to-r from-purple-400 to-indigo-600',
    dotColor: '#7c3aed',
  },
  {
    id: 'rose',
    label: 'Ruby Rose',
    myanmarLabel: 'ပတ္တမြားရောင် (Ruby)',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-300',
    cardGradient: 'from-rose-500 to-pink-600',
    barClass: 'bg-gradient-to-r from-rose-400 to-pink-600',
    dotColor: '#e11d48',
  },
  {
    id: 'stone',
    label: 'Obsidian Silver',
    myanmarLabel: 'ငွေရောင် (Silver)',
    badgeClass: 'bg-stone-100 text-stone-800 border-stone-300',
    cardGradient: 'from-stone-700 to-stone-900',
    barClass: 'bg-gradient-to-r from-stone-600 to-stone-800',
    dotColor: '#44403c',
  },
];

export const DEFAULT_VIP_TIERS: VipTier[] = [
  {
    id: 'vip-1',
    name: 'VIP 1',
    requiredAmountMmk: 30000,
    discountPercent: 1,
    bonusAmountMmk: 5,
    badgeColor: 'amber',
    badgeIcon: '⭐',
    enabled: true,
  },
];

export function getVipColorPreset(color: VipBadgeColor | string | undefined): VipColorPreset {
  return (
    VIP_COLOR_PRESETS.find((preset) => preset.id === color) ||
    VIP_COLOR_PRESETS[0]
  );
}

export function sanitizeVipTiers(raw: unknown): VipTier[] {
  if (!Array.isArray(raw)) return DEFAULT_VIP_TIERS;
  const validColors = new Set<string>(VIP_COLOR_PRESETS.map((p) => p.id));

  const cleaned: VipTier[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 40) : '';
    const req = Number(obj.requiredAmountMmk);
    const disc = Number(obj.discountPercent);
    const bonusRaw = obj.bonusAmountMmk !== undefined ? Number(obj.bonusAmountMmk) : 0;
    if (!name || !Number.isFinite(req) || req < 0 || !Number.isFinite(disc) || disc < 0) {
      continue;
    }
    const colorRaw = typeof obj.badgeColor === 'string' ? obj.badgeColor : 'amber';
    cleaned.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 60)
          : `vip-${cleaned.length + 1}`,
      name,
      requiredAmountMmk: Math.round(req),
      discountPercent: Math.min(90, Math.round(disc * 100) / 100),
      bonusAmountMmk: Number.isFinite(bonusRaw) && bonusRaw >= 0 ? Math.round(bonusRaw) : 0,
      badgeColor: (validColors.has(colorRaw) ? colorRaw : 'amber') as VipBadgeColor,
      badgeIcon:
        typeof obj.badgeIcon === 'string' && obj.badgeIcon.trim()
          ? obj.badgeIcon.trim().slice(0, 4)
          : '⭐',
      enabled: obj.enabled !== false,
    });
  }

  return cleaned.sort((a, b) => a.requiredAmountMmk - b.requiredAmountMmk);
}

export function sanitizeVipClaims(raw: unknown): VipClaimRecord[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: VipClaimRecord[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const userId = typeof obj.userId === 'string' ? obj.userId.trim() : '';
    const tierId = typeof obj.tierId === 'string' ? obj.tierId.trim() : '';
    const bonus = Number(obj.bonusAmountMmk);
    if (!userId || !tierId || !Number.isFinite(bonus) || bonus < 0) continue;
    const dedupeKey = `${userId}::${tierId}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    cleaned.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : dedupeKey,
      userId,
      userName: typeof obj.userName === 'string' ? obj.userName : undefined,
      userPhone: typeof obj.userPhone === 'string' ? obj.userPhone : undefined,
      userEmail: typeof obj.userEmail === 'string' ? obj.userEmail : undefined,
      tierId,
      tierName: typeof obj.tierName === 'string' && obj.tierName.trim() ? obj.tierName : tierId,
      bonusAmountMmk: Math.round(bonus),
      claimedAt: typeof obj.claimedAt === 'string' ? obj.claimedAt : '',
    });
  }
  return cleaned;
}

export function resolveVipTiers(tiers: VipTier[] | null | undefined): VipTier[] {
  if (!Array.isArray(tiers)) return DEFAULT_VIP_TIERS;
  return sanitizeVipTiers(tiers);
}

export function belongsToUser(
  record: { userId?: string; userPhone?: string; userEmail?: string } | null | undefined,
  user: UserAccount | null | undefined,
): boolean {
  if (!record || !user) return false;
  if (
    typeof record.userId === 'string' &&
    typeof user.userId === 'string' &&
    record.userId.trim() &&
    record.userId === user.userId
  ) {
    return true;
  }
  if (typeof record.userPhone === 'string' && typeof user.phone === 'string') {
    const a = normalizePhone(record.userPhone);
    const b = normalizePhone(user.phone);
    if (a && b && a === b) return true;
  }
  if (typeof record.userEmail === 'string' && typeof user.email === 'string') {
    const aEmail = record.userEmail.trim().toLowerCase();
    const bEmail = user.email.trim().toLowerCase();
    if (aEmail && bEmail && aEmail === bEmail) {
      return true;
    }
  }
  return false;
}

export interface CustomerVipSummary {
  totalSpentMmk: number;
  qualifyingAmountMmk: number;
  completedOrdersCount: number;
  currentTier: VipTier | null;
  nextTier: VipTier | null;
  unlockedTiers: VipTier[];
  claimableTiers: VipTier[];
  claimedTierIds: string[];
  remainingToNextMmk: number;
  progressPercent: number;
  activeTiers: VipTier[];
}

export function computeCustomerVipSummary(params: {
  user: UserAccount | null;
  orders: OrderRecord[];
  vipTiers: VipTier[] | undefined;
  vipClaims?: VipClaimRecord[];
}): CustomerVipSummary {
  const sortedAll = resolveVipTiers(params.vipTiers);
  const activeTiers = sortedAll.filter((t) => t.enabled !== false);

  if (!params.user) {
    const firstTier = activeTiers[0] || null;
    return {
      totalSpentMmk: 0,
      qualifyingAmountMmk: 0,
      completedOrdersCount: 0,
      currentTier: null,
      nextTier: firstTier,
      unlockedTiers: [],
      claimableTiers: [],
      claimedTierIds: [],
      remainingToNextMmk: firstTier ? firstTier.requiredAmountMmk : 0,
      progressPercent: 0,
      activeTiers,
    };
  }

  // Strictly count ONLY completed ('အတည်ပြုပြီး') Game / Gear item orders
  const safeOrders = Array.isArray(params.orders) ? params.orders : [];
  const safeClaims = Array.isArray(params.vipClaims) ? params.vipClaims : [];
  let totalSpentMmk = 0;
  let completedOrdersCount = 0;
  for (const ord of safeOrders) {
    if (!ord) continue;
    if (
      (ord.status === 'အတည်ပြုပြီး' || ord.status === 'ပြီးစီးပါပြီ') &&
      belongsToUser(ord, params.user)
    ) {
      totalSpentMmk += Math.max(0, Number(ord.totalPriceMmk) || 0);
      completedOrdersCount += 1;
    }
  }

  const qualifyingAmountMmk = totalSpentMmk;

  const unlockedTiers = activeTiers.filter(
    (tier) => qualifyingAmountMmk >= (Number(tier.requiredAmountMmk) || 0),
  );
  const currentTier =
    unlockedTiers.length > 0 ? unlockedTiers[unlockedTiers.length - 1] : null;

  const claimedTierIds: string[] = [];
  for (const claim of safeClaims) {
    if (!claim) continue;
    if (
      belongsToUser(claim, params.user) &&
      typeof claim.tierId === 'string' &&
      !claimedTierIds.includes(claim.tierId)
    ) {
      claimedTierIds.push(claim.tierId);
    }
  }

  const claimableTiers = unlockedTiers.filter(
    (tier) =>
      Math.max(0, Number(tier.bonusAmountMmk) || 0) > 0 &&
      !claimedTierIds.includes(tier.id),
  );

  const nextTier =
    activeTiers.find((tier) => (Number(tier.requiredAmountMmk) || 0) > qualifyingAmountMmk) ||
    null;

  const remainingToNextMmk = nextTier
    ? Math.max(0, (Number(nextTier.requiredAmountMmk) || 0) - qualifyingAmountMmk)
    : 0;

  let progressPercent = 100;
  if (nextTier) {
    const floor = currentTier ? currentTier.requiredAmountMmk : 0;
    const span = Math.max(1, nextTier.requiredAmountMmk - floor);
    const progressed = Math.max(0, qualifyingAmountMmk - floor);
    progressPercent = Math.min(100, Math.max(0, Math.round((progressed / span) * 100)));
  } else if (activeTiers.length === 0) {
    progressPercent = 0;
  }

  return {
    totalSpentMmk,
    qualifyingAmountMmk,
    completedOrdersCount,
    currentTier,
    nextTier,
    unlockedTiers,
    claimableTiers,
    claimedTierIds,
    remainingToNextMmk,
    progressPercent,
    activeTiers,
  };
}

export interface VipDiscountCalculation {
  originalTotalMmk: number;
  discountPercent: number;
  discountAmountMmk: number;
  finalAmountMmk: number;
  vipLevelName?: string;
}

export function calculateVipDiscount(
  originalTotalMmk: number,
  tier: VipTier | null | undefined,
): VipDiscountCalculation {
  const numericOriginal = Number(originalTotalMmk);
  const safeOriginal = Number.isFinite(numericOriginal)
    ? Math.max(0, Math.round(numericOriginal))
    : 0;
  const rawPct = tier ? Number(tier.discountPercent) : 0;
  if (!tier || tier.enabled === false || !Number.isFinite(rawPct) || rawPct <= 0) {
    return {
      originalTotalMmk: safeOriginal,
      discountPercent: 0,
      discountAmountMmk: 0,
      finalAmountMmk: safeOriginal,
    };
  }

  const safePercent = Math.min(90, Math.max(0, rawPct));
  const discountAmountMmk = Math.round(safeOriginal * (safePercent / 100));
  const finalAmountMmk = Math.max(0, safeOriginal - discountAmountMmk);

  return {
    originalTotalMmk: safeOriginal,
    discountPercent: safePercent,
    discountAmountMmk,
    finalAmountMmk,
    vipLevelName: tier.name,
  };
}
