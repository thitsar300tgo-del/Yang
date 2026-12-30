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
  const cleanFallback =
    Number.isFinite(fallbackRewardMmk) && fallbackRewardMmk >= 0
      ? Math.min(Math.round(fallbackRewardMmk), 1_000_000)
      : DEFAULT_REFERRAL_SETTINGS.rewardAmountMmk;

  if (!Array.isArray(raw)) {
    return [{ id: 'tier-1', requiredFriends: 1, rewardAmountMmk: cleanFallback }];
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
    return [{ id: 'tier-1', requiredFriends: 1, rewardAmountMmk: cleanFallback }];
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
  const rewardRaw = obj.rewardAmountMmk ?? obj.reward_amount_mmk;
  const hasExplicitReward =
    rewardRaw !== undefined &&
    rewardRaw !== null &&
    rewardRaw !== '' &&
    Number.isFinite(Number(rewardRaw)) &&
    Number(rewardRaw) >= 0;
  const minNum = Number(obj.minOrderAmountMmk ?? obj.min_order_amount_mmk);
  const parsedTiers = sanitizeReferralTiers(
    obj.tiers,
    hasExplicitReward ? Number(rewardRaw) : DEFAULT_REFERRAL_SETTINGS.rewardAmountMmk,
  );
  const baseReward = hasExplicitReward
    ? Math.min(Math.round(Number(rewardRaw)), 1_000_000)
    : parsedTiers[0]?.rewardAmountMmk ?? DEFAULT_REFERRAL_SETTINGS.rewardAmountMmk;
  const rawBanner =
    typeof obj.bannerImageUrl === 'string'
      ? obj.bannerImageUrl
      : typeof obj.banner_image_url === 'string'
        ? obj.banner_image_url
        : undefined;
  const bannerImageUrl = sanitizeMediaUrl(rawBanner?.trim() || undefined);

  return {
    enabled,
    rewardAmountMmk: baseReward,
    minOrderAmountMmk:
      Number.isFinite(minNum) && minNum >= 0
        ? Math.min(Math.round(minNum), 50_000_000)
        : DEFAULT_REFERRAL_SETTINGS.minOrderAmountMmk,
    tiers: [{ id: 'tier-1', requiredFriends: 1, rewardAmountMmk: baseReward }],
    bannerImageUrl,
  };
}

export function getPerMemberReferralReward(
  settings?: Partial<ReferralSettings> | null,
): number {
  const direct = Number(settings?.rewardAmountMmk);
  if (Number.isFinite(direct) && direct > 0) {
    return Math.min(Math.round(direct), 1_000_000);
  }
  const firstTier = Number(settings?.tiers?.[0]?.rewardAmountMmk);
  if (Number.isFinite(firstTier) && firstTier > 0) {
    return Math.min(Math.round(firstTier), 1_000_000);
  }
  if (direct === 0) return 0;
  return DEFAULT_REFERRAL_SETTINGS.rewardAmountMmk;
}

export function isReferralClaimable(
  rec: ReferralRecord,
  minOrderAmountMmk = 0,
): boolean {
  if (!rec || rec.status === 'credited') return false;
  const reward = Math.max(0, Math.round(Number(rec.rewardAmount) || 0));
  if (reward <= 0) return false;
  if (rec.status === 'claimable') return true;
  // Backward-compatible check when DB check constraint hasn't been migrated yet:
  // a pending record with qualifying_ref and qualifying_amount >= minOrderAmountMmk is immediately claimable.
  const threshold = Math.max(0, Number(minOrderAmountMmk) || 0);
  const qualifiedAmt = Number(rec.qualifyingAmount) || 0;
  return Boolean(rec.qualifyingRef) && qualifiedAmt > 0 && qualifiedAmt >= threshold;
}

export function emptyCustomerReferralStats(): CustomerReferralStats {
  return {
    totalInvited: 0,
    claimableCount: 0,
    claimableAmountMmk: 0,
    pendingCount: 0,
    claimedCount: 0,
    successfulFriends: 0,
    totalEarnedMmk: 0,
  };
}

export function evaluateInstantReferralClaimBatch(params: {
  records: ReferralRecord[];
  minOrderAmountMmk: number;
  targetReferralId?: string;
  alreadyCreditedLedgerIds?: Set<string>;
  referrerIds?: string[];
}): {
  eligible: ReferralRecord[];
  totalAmountMmk: number;
  skippedAlreadyCredited: string[];
} {
  const targetId = params.targetReferralId?.trim() || '';
  const ledger = params.alreadyCreditedLedgerIds || new Set<string>();
  const referrerSet = new Set((params.referrerIds || []).filter(Boolean));
  const eligible: ReferralRecord[] = [];
  const skippedAlreadyCredited: string[] = [];
  let totalAmountMmk = 0;

  for (const rec of params.records) {
    if (targetId && rec.id !== targetId) continue;
    if (rec.status === 'credited') continue;
    if (!isReferralClaimable(rec, params.minOrderAmountMmk)) continue;
    if (
      rec.referrerId &&
      rec.referredUserId &&
      rec.referrerId === rec.referredUserId
    ) {
      continue;
    }
    if (referrerSet.size > 0 && referrerSet.has(rec.referredUserId)) {
      continue;
    }
    const ledgerId = `wh-ref-user-${(rec.referredUserId || rec.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)}`;
    if (ledger.has(ledgerId)) {
      skippedAlreadyCredited.push(rec.id);
      continue;
    }
    const reward = Math.max(0, Math.round(Number(rec.rewardAmount) || 0));
    if (reward <= 0) continue;
    eligible.push(rec);
    totalAmountMmk += reward;
  }

  return { eligible, totalAmountMmk, skippedAlreadyCredited };
}

export function getTierRewardForFriendCount(
  settings: ReferralSettings,
  _qualifiedFriendCount?: number,
): { rewardAmountMmk: number; matchedTier: ReferralTier | null } {
  const rewardAmountMmk = getPerMemberReferralReward(settings);
  return {
    rewardAmountMmk,
    matchedTier: { id: 'instant-per-friend', requiredFriends: 1, rewardAmountMmk },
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
  const rewardAmountMmk = getPerMemberReferralReward(settings);
  const currentCount = Math.max(0, Math.round(qualifiedFriendCount));
  return {
    tiers: [{ id: 'instant-per-friend', requiredFriends: 1, rewardAmountMmk }],
    currentCount,
    maxTarget: 1,
    progressPercent: currentCount >= 1 ? 100 : 0,
    nextTier: null,
    remainingFriends: 0,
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
      ? `Yan Yan Gaming Shop မှာ ကျွန်တော့် Invite Code (${code}) နဲ့ အကောင့်ဖွင့်ပြီး ပထမဆုံး Order / Recharge လုပ်လိုက်ရင် သူငယ်ချင်း ၁ ယောက် = +${rewardAmountMmk.toLocaleString('en-US')} MMK ချက်ချင်း Claim နိုင်ပါတယ် 🎮✨`
      : `Yan Yan Gaming Shop မှာ ကျွန်တော့် Invite Code (${code}) နဲ့ အကောင့်ဖွင့်ပြီး လျင်မြန်စွာ Top-Up လုပ်လိုက်ပါ 🎮✨`;
  return `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
}

export function computeReferralStats(
  records: ReferralRecord[],
  minOrderAmountMmk = 0,
): CustomerReferralStats {
  let claimableCount = 0;
  let claimableAmountMmk = 0;
  let pendingCount = 0;
  let claimedCount = 0;
  let totalEarnedMmk = 0;

  for (const rec of records) {
    if (rec.status === 'credited') {
      claimedCount += 1;
      totalEarnedMmk += Math.max(0, Math.round(Number(rec.rewardAmount) || 0));
    } else if (isReferralClaimable(rec, minOrderAmountMmk)) {
      claimableCount += 1;
      claimableAmountMmk += Math.max(0, Math.round(Number(rec.rewardAmount) || 0));
    } else {
      pendingCount += 1;
    }
  }

  return {
    totalInvited: records.length,
    claimableCount,
    claimableAmountMmk,
    pendingCount,
    claimedCount,
    successfulFriends: claimedCount + claimableCount,
    totalEarnedMmk,
  };
}

export function computeTopReferrers(
  records: ReferralRecord[],
  minOrderAmountMmk = 0,
): TopReferrerSummary[] {
  const map = new Map<string, TopReferrerSummary>();
  for (const rec of records) {
    const key = rec.referrerId || rec.referrerCode || 'unknown';
    const existing: TopReferrerSummary = map.get(key) || {
      referrerId: rec.referrerId,
      referrerName: rec.referrerName || 'Customer',
      referralCode: rec.referrerCode,
      totalInvited: 0,
      claimableCount: 0,
      pendingCount: 0,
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
      existing.totalEarnedMmk += Math.max(0, Math.round(Number(rec.rewardAmount) || 0));
    } else if (isReferralClaimable(rec, minOrderAmountMmk)) {
      existing.claimableCount = (existing.claimableCount || 0) + 1;
    } else {
      existing.pendingCount = (existing.pendingCount || 0) + 1;
    }
    map.set(key, existing);
  }
  return Array.from(map.values()).sort(
    (a, b) =>
      b.totalEarnedMmk - a.totalEarnedMmk ||
      b.creditedCount - a.creditedCount ||
      (b.claimableCount || 0) - (a.claimableCount || 0) ||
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
