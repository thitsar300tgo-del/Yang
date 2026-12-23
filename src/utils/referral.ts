import type {
  CustomerReferralStats,
  ReferralRecord,
  ReferralSettings,
  ReferralTier,
  TopReferrerSummary,
} from '../types/store';
import { sanitizeMediaUrl } from './crypto.js';

export const REFERRAL_STORAGE_KEY = 'yanyan_ref_code_v1';

export const DEFAULT_REFERRAL_TIERS: ReferralTier[] = [
  { id: 'tier-1', requiredFriends: 1, rewardAmountMmk: 1000 },
  { id: 'tier-2', requiredFriends: 2, rewardAmountMmk: 1500 },
  { id: 'tier-3', requiredFriends: 3, rewardAmountMmk: 2000 },
];

export const DEFAULT_REFERRAL_SETTINGS: ReferralSettings = {
  enabled: true,
  rewardAmountMmk: 1000,
  minOrderAmountMmk: 5000,
  tiers: DEFAULT_REFERRAL_TIERS,
  bannerImageUrl: undefined,
};

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeReferralCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  if (!cleaned) return '';
  if (/^YY-[A-Z0-9]{4,8}$/.test(cleaned)) return cleaned;
  if (/^YY[A-Z0-9]{4,8}$/.test(cleaned)) return `YY-${cleaned.slice(2)}`;
  if (/^[A-Z0-9]{4,8}$/.test(cleaned)) return cleaned;
  return '';
}

export function generateReferralCode(seed?: string): string {
  if (seed && seed.trim()) {
    let hash = 2166136261;
    const input = seed.trim();
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    let out = '';
    let value = Math.abs(hash);
    for (let i = 0; i < 4; i += 1) {
      out += CODE_CHARS[value % CODE_CHARS.length];
      value = Math.floor(value / CODE_CHARS.length) + ((hash >>> (i * 3)) & 0xff) + 7;
    }
    return `YY-${out}`;
  }
  let out = '';
  for (let i = 0; i < 4; i += 1) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return `YY-${out}`;
}

export function sanitizeReferralTiers(
  raw: unknown,
  fallbackRewardMmk = DEFAULT_REFERRAL_SETTINGS.rewardAmountMmk,
): ReferralTier[] {
  if (!Array.isArray(raw)) {
    const cleanFallback =
      Number.isFinite(fallbackRewardMmk) && fallbackRewardMmk > 0
        ? Math.min(Math.round(fallbackRewardMmk), 1_000_000)
        : DEFAULT_REFERRAL_SETTINGS.rewardAmountMmk;
    if (cleanFallback !== DEFAULT_REFERRAL_SETTINGS.rewardAmountMmk) {
      return [
        { id: 'tier-1', requiredFriends: 1, rewardAmountMmk: cleanFallback },
        { id: 'tier-2', requiredFriends: 2, rewardAmountMmk: cleanFallback + 500 },
        { id: 'tier-3', requiredFriends: 3, rewardAmountMmk: cleanFallback + 1000 },
      ];
    }
    return DEFAULT_REFERRAL_TIERS.map((t) => ({ ...t }));
  }

  const byCount = new Map<number, ReferralTier>();
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const reqFriends = Math.round(
      Number(obj.requiredFriends ?? obj.required_friends ?? obj.friends),
    );
    const reward = Math.round(
      Number(obj.rewardAmountMmk ?? obj.reward_amount_mmk ?? obj.reward),
    );
    if (!Number.isFinite(reqFriends) || reqFriends < 1 || reqFriends > 10_000) return;
    if (!Number.isFinite(reward) || reward < 0) return;
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim().slice(0, 64)
        : `tier-${reqFriends}-${idx + 1}`;
    byCount.set(reqFriends, {
      id,
      requiredFriends: reqFriends,
      rewardAmountMmk: Math.min(reward, 1_000_000),
    });
  });

  const sorted = Array.from(byCount.values()).sort(
    (a, b) => a.requiredFriends - b.requiredFriends,
  );
  if (sorted.length === 0) {
    return DEFAULT_REFERRAL_TIERS.map((t) => ({ ...t }));
  }
  return sorted.slice(0, 20);
}

export function sanitizeReferralSettings(raw: unknown): ReferralSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...DEFAULT_REFERRAL_SETTINGS,
      tiers: DEFAULT_REFERRAL_TIERS.map((t) => ({ ...t })),
    };
  }
  const obj = raw as Record<string, unknown>;
  const enabled = obj.enabled !== false;
  const rewardNum = Number(obj.rewardAmountMmk ?? obj.reward_amount_mmk);
  const minNum = Number(obj.minOrderAmountMmk ?? obj.min_order_amount_mmk);
  const baseReward =
    Number.isFinite(rewardNum) && rewardNum >= 0
      ? Math.min(Math.round(rewardNum), 1_000_000)
      : DEFAULT_REFERRAL_SETTINGS.rewardAmountMmk;
  const tiers = sanitizeReferralTiers(obj.tiers, baseReward);
  const rawBanner =
    typeof obj.bannerImageUrl === 'string'
      ? obj.bannerImageUrl
      : typeof obj.banner_image_url === 'string'
        ? obj.banner_image_url
        : undefined;
  const bannerImageUrl = sanitizeMediaUrl(rawBanner?.trim() || undefined);

  return {
    enabled,
    rewardAmountMmk: tiers[0]?.rewardAmountMmk ?? baseReward,
    minOrderAmountMmk:
      Number.isFinite(minNum) && minNum >= 0
        ? Math.min(Math.round(minNum), 50_000_000)
        : DEFAULT_REFERRAL_SETTINGS.minOrderAmountMmk,
    tiers,
    bannerImageUrl,
  };
}

export function getTierRewardForFriendCount(
  settings: ReferralSettings,
  qualifiedFriendCount: number,
): { rewardAmountMmk: number; matchedTier: ReferralTier | null } {
  const tiers = sanitizeReferralTiers(settings.tiers, settings.rewardAmountMmk);
  const count = Math.max(1, Math.round(qualifiedFriendCount));
  const exact = tiers.find((t) => t.requiredFriends === count);
  if (exact) {
    return { rewardAmountMmk: exact.rewardAmountMmk, matchedTier: exact };
  }
  // If between tiers or above the highest tier, use the highest reached tier reward
  const reached = tiers.filter((t) => t.requiredFriends <= count);
  if (reached.length > 0) {
    const highest = reached[reached.length - 1];
    return { rewardAmountMmk: highest.rewardAmountMmk, matchedTier: highest };
  }
  return {
    rewardAmountMmk: tiers[0]?.rewardAmountMmk ?? settings.rewardAmountMmk ?? 0,
    matchedTier: tiers[0] || null,
  };
}

export function getReferralMilestoneProgress(
  settings: ReferralSettings,
  qualifiedFriendCount: number,
): {
  tiers: ReferralTier[];
  currentCount: number;
  maxTarget: number;
  progressPercent: number;
  nextTier: ReferralTier | null;
  remainingFriends: number;
} {
  const tiers = sanitizeReferralTiers(settings.tiers, settings.rewardAmountMmk);
  const currentCount = Math.max(0, Math.round(qualifiedFriendCount));
  const maxTarget = tiers[tiers.length - 1]?.requiredFriends || 1;
  const nextTier = tiers.find((t) => t.requiredFriends > currentCount) || null;
  const remainingFriends = nextTier ? Math.max(0, nextTier.requiredFriends - currentCount) : 0;
  const progressPercent = Math.min(100, Math.round((currentCount / maxTarget) * 100));
  return {
    tiers,
    currentCount,
    maxTarget,
    progressPercent,
    nextTier,
    remainingFriends,
  };
}

export function captureRefCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    const code = normalizeReferralCode(params.get('ref'));
    if (code) {
      window.localStorage.setItem(REFERRAL_STORAGE_KEY, code);
      return code;
    }
    return getStoredRefCode();
  } catch {
    return '';
  }
}

export function getStoredRefCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    return normalizeReferralCode(window.localStorage.getItem(REFERRAL_STORAGE_KEY));
  } catch {
    return '';
  }
}

export function clearStoredRefCode(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(REFERRAL_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function buildReferralLink(code: string): string {
  const cleanCode = normalizeReferralCode(code);
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://yanyangamingshop.com';
  if (!cleanCode) return origin;
  return `${origin}/?ref=${encodeURIComponent(cleanCode)}`;
}

export function buildTelegramShareUrl(link: string, code: string, rewardAmountMmk: number): string {
  const text =
    rewardAmountMmk > 0
      ? `Yan Yan Gaming Shop မှာ ကျွန်တော့် Invite Code (${code}) နဲ့ အကောင့်ဖွင့်ပြီး ပထမဆုံး Order တင်လိုက်ရင် Bonus ${rewardAmountMmk.toLocaleString('en-US')} MMK အထိ ရရှိနိုင်ပါတယ် 🎮✨`
      : `Yan Yan Gaming Shop မှာ ကျွန်တော့် Invite Code (${code}) နဲ့ အကောင့်ဖွင့်ပြီး လျင်မြန်စွာ Top-Up လုပ်လိုက်ပါ 🎮✨`;
  return `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
}

export function computeReferralStats(records: ReferralRecord[]): CustomerReferralStats {
  let successfulFriends = 0;
  let totalEarnedMmk = 0;
  for (const rec of records) {
    if (rec.status === 'credited') {
      successfulFriends += 1;
      totalEarnedMmk += Math.max(0, Number(rec.rewardAmount) || 0);
    }
  }
  return {
    totalInvited: records.length,
    successfulFriends,
    totalEarnedMmk,
  };
}

export function computeTopReferrers(records: ReferralRecord[]): TopReferrerSummary[] {
  const map = new Map<string, TopReferrerSummary>();
  for (const rec of records) {
    const key = rec.referrerId || rec.referrerCode || 'unknown';
    const existing: TopReferrerSummary = map.get(key) || {
      referrerId: rec.referrerId,
      referrerName: rec.referrerName || 'Customer',
      referralCode: rec.referrerCode,
      totalInvited: 0,
      creditedCount: 0,
      totalEarnedMmk: 0,
    };
    existing.totalInvited += 1;
    if (!existing.referralCode && rec.referrerCode) {
      existing.referralCode = rec.referrerCode;
    }
    if (rec.referrerName && existing.referrerName === 'Customer') {
      existing.referrerName = rec.referrerName;
    }
    if (rec.status === 'credited') {
      existing.creditedCount += 1;
      existing.totalEarnedMmk += Math.max(0, Number(rec.rewardAmount) || 0);
    }
    map.set(key, existing);
  }
  return Array.from(map.values()).sort(
    (a, b) =>
      b.totalEarnedMmk - a.totalEarnedMmk ||
      b.creditedCount - a.creditedCount ||
      b.totalInvited - a.totalInvited,
  );
}

export function formatReferralDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function maskReferredFriendName(name?: string, phone?: string): string {
  const cleanName = (name || '').trim();
  if (cleanName) {
    if (cleanName.length <= 2) return `${cleanName[0] || 'U'}*`;
    const parts = cleanName.split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0]} ${parts[1][0]?.toUpperCase() || ''}.`;
    }
    return `${cleanName.slice(0, 2)}***${cleanName.slice(-1)}`;
  }
  const cleanPhone = (phone || '').replace(/\D/g, '');
  if (cleanPhone.length >= 6) {
    return `${cleanPhone.slice(0, 4)}***${cleanPhone.slice(-2)}`;
  }
  return 'Friend';
}
