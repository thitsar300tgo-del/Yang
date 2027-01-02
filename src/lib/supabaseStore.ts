import type {
  AvatarPreset,
  BannedUserRecord,
  CustomerWalletRecord,
  GameInputMode,
  GameItem,
  GameRewardTier,
  GameSessionSummary,
  GamesHubSettings,
  HubSpinEntryType,
  HubSpinHistoryRecord,
  HubSpinSegment,
  MainBannerSettings,
  MiniGameId,
  SpinChanceAccountSummary,
  SpinChanceGrantRecord,
  NewsEventItem,
  TicketPackId,
  OrderRecord,
  OrderStatus,
  PaymentAccount,
  PromoSlide,
  RechargeRecord,
  CustomerReferralStats,
  ReferralRecord,
  ReferralSettings,
  SeasonalManagerSettings,
  ServerRegion,
  ShopSettings,
  SpinWheelSegment,
  SpinWheelSettings,
  SupportContactSettings,
  TelegramWebhookStatus,
  TopReferrerSummary,
  UserAccount,
  UserWarningLevel,
  UserWarningRecord,
  VipClaimRecord,
  VipTier,
  WalletHistoryRecord,
  GiftCodeFormInput,
  GiftCodeRecord,
  GiftCodeRedemptionRecord,
} from '../types/store';
import {
  DEFAULT_BAN_REASON,
  extractBannedReasonFromError,
  formatAccountBannedMessage,
} from '../utils/ban';
import { DEFAULT_WARNING_REASON, normalizeWarningLevel } from '../utils/warning';
import { hashSecret, sanitizeMediaUrl } from '../utils/crypto';
import { compressImageToBlob } from '../utils/imageHelper';
import { deriveUserIdFromPhone, normalizePhone } from '../utils/phone';
import {
  resolveMainBannerSettings,
  sanitizeNewsEvents,
} from '../utils/newsAndBanner';
import { resolveSeasonalManagerSettings } from '../utils/seasonalOverlay';
import { sanitizeAvatarPresets } from '../utils/avatars';
import {
  clearStoredRefCode,
  emptyCustomerReferralStats,
  normalizeReferralCode,
  sanitizeReferralSettings,
} from '../utils/referral';
import {
  MAX_GAME_REWARD_MMK,
  sanitizeGamesHubSettings,
} from '../utils/gamesHub';
import { getMyanmarDateKey, resolveSpinWheelSettings } from '../utils/spinWheel';
import { normalizeStoreThemeHex } from '../utils/storeTheme';
import { belongsToUser, sanitizeVipClaims, sanitizeVipTiers } from '../utils/vip';
import {
  isSupabaseConfigured,
  supabase,
  uploadReceiptToStorage,
} from './supabaseClient';
import {
  HEADER_TOO_LARGE_USER_MESSAGE,
  MAX_AUTH_TOKEN_LENGTH,
  captureAppError,
  fetchWithAutoRetry,
  isHeaderTooLargeError,
  isTransientFetchFailure,
  retryOnTransientError,
  sanitizeRequestHeaders,
} from '../utils/errorCapture';

async function getCompactAccessToken(
  providedToken?: string,
): Promise<{ token: string | null; tooLarge: boolean }> {
  let raw = typeof providedToken === 'string' ? providedToken.trim() : '';
  if (!raw && supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      raw = sessionData?.session?.access_token?.trim() || '';
    } catch {
      return { token: null, tooLarge: false };
    }
  }
  if (!raw) return { token: null, tooLarge: false };
  if (raw.length > MAX_AUTH_TOKEN_LENGTH) {
    return { token: null, tooLarge: true };
  }
  return { token: raw, tooLarge: false };
}

export { deriveUserIdFromPhone, normalizePhone };

interface DbOrderRow {
  id: string;
  order_code: string;
  user_id: string | null;
  user_name: string | null;
  user_phone: string | null;
  user_email: string | null;
  game_id: string;
  game_title: string;
  pack_id: string;
  pack_name: string;
  server_region: string;
  game_id_value: string;
  server_id_value: string | null;
  player_name?: string | null;
  receipt_url?: string | null;
  quantity: number;
  unit_amount: number;
  original_amount?: number | null;
  discount_percent?: number | null;
  discount_amount?: number | null;
  vip_level?: string | null;
  total_amount: number;
  status: string;
  admin_note: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

interface DbRechargeRow {
  id: string;
  recharge_code: string;
  user_id: string | null;
  user_name: string | null;
  user_phone: string | null;
  user_email: string | null;
  payment_method: string;
  account_number: string;
  amount: number;
  receipt_url: string | null;
  receipt_name: string | null;
  status: string;
  admin_note: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
  wallet_credited?: boolean | null;
}

interface DbShopSettingsRow {
  id: string;
  shop_name: string;
  shop_tagline: string | null;
  shop_bio: string | null;
  logo_url: string | null;
  bg_theme: string | null;
  admin_pin_hash: string | null;
  support_contact?: unknown;
  vip_levels?: unknown;
  spin_wheel?: unknown;
  custom_items: unknown;
  payment_methods: unknown;
  promotions: unknown;
  giveaways: unknown;
}

interface DbUserActivityRow {
  user_id: string;
  account_name: string;
  phone_number: string;
  email: string | null;
  password_hash: string;
  wallet_balance: number;
  last_login_at: string;
}

interface DbVipClaimRow {
  id: string;
  user_id: string;
  user_name: string | null;
  user_phone: string | null;
  user_email: string | null;
  tier_id: string;
  tier_name: string;
  bonus_amount: number;
  claimed_at: string;
}

interface DbBannedUserRow {
  id: string;
  user_id: string | null;
  email: string | null;
  phone: string | null;
  user_name: string | null;
  reason: string;
  banned_by: string | null;
  is_active: boolean;
  created_at: string;
  updated_at?: string | null;
}

interface DbUserWarningRow {
  id: string;
  user_id: string | null;
  email: string | null;
  phone: string | null;
  user_name: string | null;
  warning_level: number;
  reason: string;
  custom_message: string | null;
  sent_by: string | null;
  is_active: boolean;
  created_at: string;
  updated_at?: string | null;
}

export function formatDbTimestamp(isoOrStr: string | null | undefined): string {
  if (!isoOrStr) return '';
  const date = new Date(isoOrStr);
  if (Number.isNaN(date.getTime())) return isoOrStr;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function normalizeStatus(raw: string | null | undefined): OrderStatus {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  const lower = trimmed.toLowerCase();
  if (
    trimmed === 'အတည်ပြုပြီး' ||
    trimmed === 'ပြီးစီးပါပြီ' ||
    lower === 'approved' ||
    lower === 'completed'
  ) {
    return 'အတည်ပြုပြီး';
  }
  if (
    trimmed === 'လုပ်ဆောင်နေပါသည်' ||
    lower === 'processing' ||
    lower === 'in_progress'
  ) {
    return 'လုပ်ဆောင်နေပါသည်';
  }
  if (trimmed === 'ပယ်ဖျက်ပြီး' || lower === 'rejected' || lower === 'cancelled' || lower === 'refunded') {
    return 'ပယ်ဖျက်ပြီး';
  }
  return 'စစ်ဆေးဆဲ';
}

function normalizeServer(raw: string | null | undefined): ServerRegion {
  return raw === 'Myanmar' ? 'Myanmar' : 'Global';
}

function extractOrderPlayerName(
  row: Pick<DbOrderRow, 'player_name' | 'receipt_url'>,
): string | undefined {
  if (typeof row.player_name === 'string' && row.player_name.trim()) {
    return row.player_name.trim();
  }
  if (typeof row.receipt_url === 'string' && row.receipt_url.startsWith('ign:')) {
    try {
      const decoded = decodeURIComponent(row.receipt_url.slice(4)).trim();
      return decoded || undefined;
    } catch {
      return row.receipt_url.slice(4).trim() || undefined;
    }
  }
  return undefined;
}

export function mapOrderRowToRecord(row: DbOrderRow): OrderRecord {
  const baseStatus = normalizeStatus(row.status);
  const effectiveStatus: OrderStatus =
    baseStatus === 'စစ်ဆေးဆဲ' &&
    typeof row.reviewed_by === 'string' &&
    row.reviewed_by.startsWith('[PROCESSING]')
      ? 'လုပ်ဆောင်နေပါသည်'
      : baseStatus;

  return {
    id: row.id || `ord-${Date.now()}`,
    orderNo: row.order_code || row.id || '#0000',
    userId: row.user_id || undefined,
    userName: row.user_name || undefined,
    userPhone: row.user_phone || undefined,
    userEmail: row.user_email || undefined,
    gameId: row.game_id || '',
    gameTitle: row.game_title || 'Game Order',
    serverRegion: normalizeServer(row.server_region),
    packageId: row.pack_id || '',
    packageName: row.pack_name || 'Top-Up Package',
    quantity: Math.max(1, Number(row.quantity) || 1),
    unitPriceMmk: Number(row.unit_amount) || 0,
    originalPriceMmk:
      typeof row.original_amount === 'number' ? row.original_amount : undefined,
    discountPercent:
      typeof row.discount_percent === 'number' && row.discount_percent > 0
        ? Number(row.discount_percent)
        : undefined,
    discountAmountMmk:
      typeof row.discount_amount === 'number' && row.discount_amount > 0
        ? row.discount_amount
        : undefined,
    vipLevelName: row.vip_level || undefined,
    totalPriceMmk: Number(row.total_amount) || 0,
    gameUserId: row.game_id_value || '',
    gameServerId: row.server_id_value || undefined,
    playerName: extractOrderPlayerName(row),
    status: effectiveStatus,
    adminNote: row.admin_note || undefined,
    reviewedBy: row.reviewed_by || undefined,
    reviewedAtIso: row.reviewed_at || undefined,
    createdAt: formatDbTimestamp(row.created_at),
  };
}

export function mapRechargeRowToRecord(row: DbRechargeRow): RechargeRecord {
  return {
    id: row.id || `rec-${Date.now()}`,
    rechargeNo: row.recharge_code || row.id || 'RC-0000',
    userId: row.user_id || undefined,
    userName: row.user_name || undefined,
    userPhone: row.user_phone || undefined,
    userEmail: row.user_email || undefined,
    amountMmk: Number(row.amount) || 0,
    provider: row.payment_method || 'Payment',
    accountNumber: row.account_number || '',
    screenshotPreview: sanitizeMediaUrl(row.receipt_url || undefined),
    screenshotName: row.receipt_name || undefined,
    status: normalizeStatus(row.status),
    credited:
      typeof row.wallet_credited === 'boolean'
        ? row.wallet_credited
        : typeof row.reviewed_by === 'string' && row.reviewed_by.includes('[WALLET_OK]'),
    adminNote: row.admin_note || undefined,
    reviewedBy: row.reviewed_by || undefined,
    createdAt: formatDbTimestamp(row.created_at),
    createdAtIso: row.created_at || undefined,
    reviewedAtIso: row.reviewed_at || undefined,
  };
}

export function mapVipClaimRowToRecord(row: DbVipClaimRow): VipClaimRecord {
  return {
    id: row.id || `${row.user_id || ''}::${row.tier_id || ''}`,
    userId: row.user_id || '',
    userName: row.user_name || undefined,
    userPhone: row.user_phone || undefined,
    userEmail: row.user_email || undefined,
    tierId: row.tier_id || '',
    tierName: row.tier_name || row.tier_id || 'VIP',
    bonusAmountMmk: Number(row.bonus_amount) || 0,
    claimedAt: formatDbTimestamp(row.claimed_at),
  };
}

export function mapBannedUserRowToRecord(row: DbBannedUserRow): BannedUserRecord {
  return {
    id: row.id,
    userId: row.user_id || undefined,
    email: row.email || undefined,
    phone: row.phone || undefined,
    userName: row.user_name || undefined,
    reason: row.reason?.trim() || DEFAULT_BAN_REASON,
    bannedBy: row.banned_by || undefined,
    isActive: row.is_active !== false,
    createdAt: formatDbTimestamp(row.created_at),
    updatedAt: row.updated_at ? formatDbTimestamp(row.updated_at) : undefined,
  };
}

export function mapUserWarningRowToRecord(row: DbUserWarningRow): UserWarningRecord {
  return {
    id: row.id,
    userId: row.user_id || undefined,
    email: row.email || undefined,
    phone: row.phone || undefined,
    userName: row.user_name || undefined,
    warningLevel: normalizeWarningLevel(row.warning_level),
    reason: row.reason?.trim() || DEFAULT_WARNING_REASON,
    customMessage: row.custom_message?.trim() || undefined,
    sentBy: row.sent_by || undefined,
    isActive: row.is_active !== false,
    createdAt: formatDbTimestamp(row.created_at),
    createdAtIso: row.created_at || undefined,
    updatedAt: row.updated_at ? formatDbTimestamp(row.updated_at) : undefined,
  };
}

export interface CloudSnapshot {
  hasAuthenticatedSession?: boolean;
  orders: OrderRecord[];
  recharges: RechargeRecord[];
  shopSettings?: Partial<ShopSettings>;
  games?: GameItem[];
  paymentAccounts?: PaymentAccount[];
  promoSlides?: PromoSlide[];
  vipClaims?: VipClaimRecord[];
  banStatus?: BannedUserRecord | null;
  warnings?: UserWarningRecord[];
  userWalletBalance?: number;
  userSpinsUsedToday?: number;
  userAvatar?: { avatarId?: string; avatarUrl?: string };
}

function collectUserIds(
  user: { userId?: string; phone?: string } | null | undefined,
  extraUserIds?: string[],
): string[] {
  const set = new Set<string>();
  const addId = (raw: unknown) => {
    if (typeof raw !== 'string') return;
    const clean = raw.trim();
    if (clean && /^[a-zA-Z0-9_-]{2,120}$/.test(clean)) {
      set.add(clean);
    }
  };
  addId(user?.userId);
  const cleanPhone = normalizePhone(user?.phone || '');
  if (cleanPhone) {
    addId(deriveUserIdFromPhone(cleanPhone));
    addId(`usr-${cleanPhone}`);
  }
  if (Array.isArray(extraUserIds)) {
    for (const id of extraUserIds) addId(id);
  }
  return Array.from(set);
}

function buildSafeOwnerOrFilter(
  user: {
    userId?: string;
    phone?: string;
    email?: string;
  },
  extraUserIds?: string[],
): string | null {
  const clauses: string[] = [];
  for (const uid of collectUserIds(user, extraUserIds)) {
    clauses.push(`user_id.eq.${uid}`);
  }
  const cleanPhone = normalizePhone(user.phone || '');
  if (cleanPhone && /^[0-9+]{5,20}$/.test(cleanPhone)) {
    clauses.push(`user_phone.eq.${cleanPhone}`);
  }
  const cleanEmail = typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
  if (
    cleanEmail &&
    /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleanEmail)
  ) {
    clauses.push(`user_email.ilike.${cleanEmail}`);
  }
  return clauses.length > 0 ? clauses.join(',') : null;
}

function matchesVerifiedCustomer(
  record: { userId?: string; userPhone?: string; userEmail?: string } | null | undefined,
  filterAccount: UserAccount,
  extraUserIds: string[],
): boolean {
  if (!record) return false;
  if (belongsToUser(record, filterAccount)) return true;
  if (
    typeof record.userId === 'string' &&
    record.userId.trim() &&
    extraUserIds.includes(record.userId.trim())
  ) {
    return true;
  }
  return false;
}

function buildSafeActivityOrFilter(user: {
  userId?: string;
  phone?: string;
  email?: string;
}): string | null {
  const clauses: string[] = [];
  const cleanUserId = typeof user.userId === 'string' ? user.userId.trim() : '';
  if (cleanUserId && /^[a-zA-Z0-9_-]{2,120}$/.test(cleanUserId)) {
    clauses.push(`user_id.eq.${cleanUserId}`);
  }
  const cleanPhone = normalizePhone(user.phone || '');
  if (cleanPhone && /^[0-9+]{5,20}$/.test(cleanPhone)) {
    clauses.push(`phone_number.eq.${cleanPhone}`);
  }
  const cleanEmail = typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
  if (
    cleanEmail &&
    /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleanEmail)
  ) {
    clauses.push(`email.ilike.${cleanEmail}`);
  }
  return clauses.length > 0 ? clauses.join(',') : null;
}

function toFilterUserAccount(user: {
  userId: string;
  phone?: string;
  email?: string;
  name?: string;
  verifiedAt?: string;
}): UserAccount {
  return {
    userId: user.userId,
    name: user.name || '',
    phone: user.phone || '',
    email: user.email || '',
    verifiedAt: user.verifiedAt || '',
  };
}

export async function checkCloudBanStatus(params?: {
  userId?: string | null;
  phone?: string | null;
  email?: string | null;
} | null): Promise<BannedUserRecord | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const sbClient = supabase;
  const cleanUid = params?.userId?.trim() || null;
  const cleanPhone = params?.phone ? normalizePhone(params.phone) : null;
  const cleanEmail = params?.email?.trim().toLowerCase() || null;

  if (!cleanUid && !cleanPhone && !cleanEmail) return null;

  try {
    const rpcRes = await retryOnTransientError(
      async () =>
        sbClient.rpc('check_my_ban_status', {
          p_user_id: cleanUid,
          p_phone: cleanPhone,
          p_email: cleanEmail,
        }),
      {
        maxRetries: 1,
        retryDelayMs: 400,
        shouldRetryResult: (res) =>
          Boolean(res.error && isTransientFetchFailure(res.error.message)),
      },
    );
    if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === 'object') {
      const payload = rpcRes.data as {
        banned?: boolean;
        ban?: DbBannedUserRow | null;
      };
      if (payload.banned && payload.ban) {
        return mapBannedUserRowToRecord(payload.ban);
      }
      return null;
    }
  } catch {
    // Fallback to table query if RPC is not migrated yet
  }

  try {
    const clauses: string[] = [];
    if (cleanUid && /^[a-zA-Z0-9_-]{2,120}$/.test(cleanUid)) {
      clauses.push(`user_id.eq.${cleanUid}`);
    }
    if (cleanPhone && /^[0-9+]{5,20}$/.test(cleanPhone)) {
      clauses.push(`phone.eq.${cleanPhone}`);
    }
    if (cleanEmail && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleanEmail)) {
      clauses.push(`email.ilike.${cleanEmail}`);
    }
    if (clauses.length === 0) return null;

    const { data, error } = await retryOnTransientError(
      async () =>
        sbClient
          .from('banned_users')
          .select('*')
          .eq('is_active', true)
          .or(clauses.join(','))
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      {
        maxRetries: 1,
        retryDelayMs: 400,
        shouldRetryResult: (res) =>
          Boolean(res.error && isTransientFetchFailure(res.error.message)),
      },
    );

    if (!error && data) {
      return mapBannedUserRowToRecord(data as DbBannedUserRow);
    }
  } catch {
    // Non-fatal if banned_users table is not migrated yet
  }
  return null;
}

export async function fetchCloudMyWarnings(params?: {
  userId?: string | null;
  phone?: string | null;
  email?: string | null;
} | null): Promise<UserWarningRecord[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const sbClient = supabase;
  const cleanUid = params?.userId?.trim() || null;
  const cleanPhone = params?.phone ? normalizePhone(params.phone) : null;
  const cleanEmail = params?.email?.trim().toLowerCase() || null;

  if (!cleanUid && !cleanPhone && !cleanEmail) return [];

  try {
    const rpcRes = await retryOnTransientError(
      async () =>
        sbClient.rpc('get_my_warnings', {
          p_user_id: cleanUid,
          p_phone: cleanPhone,
          p_email: cleanEmail,
        }),
      {
        maxRetries: 2,
        retryDelayMs: 1500,
        shouldRetryResult: (res) =>
          Boolean(res.error && isTransientFetchFailure(res.error.message)),
      },
    );
    if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === 'object') {
      const payload = rpcRes.data as { warnings?: DbUserWarningRow[] };
      if (Array.isArray(payload.warnings)) {
        return payload.warnings
          .map(mapUserWarningRowToRecord)
          .filter((w) => w.isActive);
      }
    }
  } catch {
    // Fallback to direct table query if RPC is not migrated yet
  }

  try {
    const clauses: string[] = [];
    if (cleanUid && /^[a-zA-Z0-9_-]{2,120}$/.test(cleanUid)) {
      clauses.push(`user_id.eq.${cleanUid}`);
    }
    if (cleanPhone && /^[0-9+]{5,20}$/.test(cleanPhone)) {
      clauses.push(`phone.eq.${cleanPhone}`);
    }
    if (cleanEmail && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleanEmail)) {
      clauses.push(`email.ilike.${cleanEmail}`);
    }
    if (clauses.length === 0) return [];

    const { data, error } = await retryOnTransientError(
      async () =>
        sbClient
          .from('user_warnings')
          .select('*')
          .eq('is_active', true)
          .or(clauses.join(','))
          .order('warning_level', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(20),
      {
        maxRetries: 2,
        retryDelayMs: 1500,
        shouldRetryResult: (res) =>
          Boolean(res.error && isTransientFetchFailure(res.error.message)),
      },
    );

    if (!error && Array.isArray(data)) {
      return (data as DbUserWarningRow[]).map(mapUserWarningRowToRecord);
    }
  } catch {
    // Non-fatal if user_warnings table is not migrated yet
  }
  return [];
}

async function fetchCustomerHistoryFromServer(accessToken: string): Promise<{
  ok: boolean;
  serviceRoleConfigured?: boolean;
  orders: OrderRecord[];
  recharges: RechargeRecord[];
  vipClaims: VipClaimRecord[];
  banStatus: BannedUserRecord | null;
  warnings: UserWarningRecord[];
  userWalletBalance?: number;
  resolvedUserIds?: string[];
}> {
  try {
    const auth = await getCompactAccessToken(accessToken);
    if (auth.tooLarge || !auth.token) {
      return {
        ok: false,
        orders: [],
        recharges: [],
        vipClaims: [],
        banStatus: null,
        warnings: [],
      };
    }
    const res = await fetchWithAutoRetry(
      '/api/customer/history',
      {
        method: 'POST',
        cache: 'no-store',
        headers: sanitizeRequestHeaders({
          'Content-Type': 'application/json',
          'Cache-Control': 'no-cache',
          Authorization: `Bearer ${auth.token}`,
        }),
      },
      { maxRetries: 2, retryDelayMs: 1500 },
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      serviceRoleConfigured?: boolean;
      orders?: DbOrderRow[];
      recharges?: DbRechargeRow[];
      vipClaims?: DbVipClaimRow[];
      banStatus?: DbBannedUserRow | null;
      warnings?: DbUserWarningRow[];
      userWalletBalance?: number;
      resolvedUserIds?: string[];
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        serviceRoleConfigured: data.serviceRoleConfigured,
        orders: [],
        recharges: [],
        vipClaims: [],
        banStatus: null,
        warnings: [],
      };
    }

    return {
      ok: true,
      serviceRoleConfigured: data.serviceRoleConfigured,
      orders: Array.isArray(data.orders) ? data.orders.map(mapOrderRowToRecord) : [],
      recharges: Array.isArray(data.recharges)
        ? data.recharges.map(mapRechargeRowToRecord)
        : [],
      vipClaims: Array.isArray(data.vipClaims)
        ? data.vipClaims.map(mapVipClaimRowToRecord)
        : [],
      banStatus: data.banStatus ? mapBannedUserRowToRecord(data.banStatus) : null,
      warnings: Array.isArray(data.warnings)
        ? data.warnings.map(mapUserWarningRowToRecord).filter((w) => w.isActive)
        : [],
      userWalletBalance:
        data.userWalletBalance !== null &&
        data.userWalletBalance !== undefined &&
        Number.isFinite(Number(data.userWalletBalance))
          ? Math.max(0, Math.round(Number(data.userWalletBalance)))
          : undefined,
      resolvedUserIds: Array.isArray(data.resolvedUserIds) ? data.resolvedUserIds : undefined,
    };
  } catch {
    return {
      ok: false,
      orders: [],
      recharges: [],
      vipClaims: [],
      banStatus: null,
      warnings: [],
    };
  }
}

const SETTINGS_CACHE_TTL_MS = 60_000;
let cachedShopSettingsData: unknown = null;
let cachedShopSettingsAt = 0;

export function invalidateShopSettingsCache(): void {
  cachedShopSettingsData = null;
  cachedShopSettingsAt = 0;
}

export async function fetchCloudSnapshot(
  user?: {
    userId: string;
    phone?: string;
    email?: string;
    name?: string;
    verifiedAt?: string;
  } | null,
  options?: { skipSettingsCache?: boolean },
): Promise<CloudSnapshot | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const sbClient = supabase;

  let session = (await supabase.auth.getSession().catch(() => ({ data: { session: null } })))?.data
    ?.session ?? null;

  if (!session && user?.userId) {
    const refreshed = await supabase.auth.refreshSession().catch(() => ({
      data: { session: null },
    }));
    session = refreshed?.data?.session ?? null;
  }

  const hasAuthenticatedSession = Boolean(session?.access_token && session?.user);
  const authUser = session?.user;
  const authMeta = (authUser?.user_metadata || {}) as Record<string, unknown>;
  const mergedPhone =
    normalizePhone(user?.phone || '') ||
    normalizePhone(
      authMeta.normalized_phone ?? authMeta.phone_number ?? authUser?.phone ?? '',
    );
  const mergedEmail =
    (typeof user?.email === 'string' && user.email.trim().toLowerCase()) ||
    (typeof authUser?.email === 'string' && authUser.email.trim().toLowerCase()) ||
    '';

  const effectiveIdentity = user?.userId
    ? {
        userId: user.userId,
        phone: mergedPhone,
        email: mergedEmail,
        name: user.name,
        verifiedAt: user.verifiedAt,
      }
    : null;

  const extraUserIds = effectiveIdentity
    ? collectUserIds(effectiveIdentity, authUser?.id ? [authUser.id] : [])
    : [];
  const ownerOrFilter = effectiveIdentity
    ? buildSafeOwnerOrFilter(effectiveIdentity, extraUserIds)
    : null;
  const activityOrFilter = effectiveIdentity
    ? buildSafeActivityOrFilter(effectiveIdentity)
    : null;
  const hasAuthenticatedCustomer = Boolean(
    effectiveIdentity?.userId && hasAuthenticatedSession && ownerOrFilter,
  );
  const filterAccount = effectiveIdentity ? toFilterUserAccount(effectiveIdentity) : null;

  const useCachedSettings =
    !options?.skipSettingsCache &&
    cachedShopSettingsData !== null &&
    Date.now() - cachedShopSettingsAt < SETTINGS_CACHE_TTL_MS;

  const settingsPromise = useCachedSettings
    ? Promise.resolve({ data: cachedShopSettingsData, error: null })
    : retryOnTransientError(
        async () =>
          sbClient
            .from('shop_settings')
            .select('*')
            .eq('id', 'default')
            .maybeSingle(),
        {
          maxRetries: 1,
          retryDelayMs: 400,
          shouldRetryResult: (res) => Boolean(res.error && isTransientFetchFailure(res.error.message)),
        },
      );

  let orders: OrderRecord[] = [];
  let recharges: RechargeRecord[] = [];
  let vipClaims: VipClaimRecord[] = [];
  let banStatus: BannedUserRecord | null = null;
  let warnings: UserWarningRecord[] = [];
  let userWalletBalance: number | undefined;
  let settingsRes: { data: unknown; error: unknown };

  const serverHistoryPromise =
    hasAuthenticatedCustomer && session?.access_token
      ? fetchCustomerHistoryFromServer(session.access_token)
      : Promise.resolve(null);

  const [serverHistory, fetchedSettingsRes] = await Promise.all([
    serverHistoryPromise,
    settingsPromise,
  ]);
  settingsRes = fetchedSettingsRes;
  if (!useCachedSettings && !settingsRes.error && settingsRes.data) {
    cachedShopSettingsData = settingsRes.data;
    cachedShopSettingsAt = Date.now();
  }

  if (serverHistory && serverHistory.ok && filterAccount) {
    const serverIds = collectUserIds(effectiveIdentity, [
      ...extraUserIds,
      ...(serverHistory.resolvedUserIds || []),
    ]);
    orders = serverHistory.orders.filter((ord) =>
      matchesVerifiedCustomer(ord, filterAccount, serverIds),
    );
    recharges = serverHistory.recharges.filter((rec) =>
      matchesVerifiedCustomer(rec, filterAccount, serverIds),
    );
    vipClaims = serverHistory.vipClaims.filter((claim) =>
      matchesVerifiedCustomer(claim, filterAccount, serverIds),
    );
    banStatus = serverHistory.banStatus;
    warnings = serverHistory.warnings;
    userWalletBalance = serverHistory.userWalletBalance;
  } else {
    const sbClient = supabase;
    const [ordersRes, rechargesRes, userRes, vipClaimsRes, fetchedBan, fetchedWarnings] =
      await Promise.all([
        hasAuthenticatedCustomer && ownerOrFilter
          ? retryOnTransientError(
              async () =>
                sbClient
                  .from('orders')
                  .select('*')
                  .or(ownerOrFilter)
                  .order('created_at', { ascending: false })
                  .limit(500),
              {
                maxRetries: 2,
                retryDelayMs: 1500,
                shouldRetryResult: (res) =>
                  Boolean(res.error && isTransientFetchFailure(res.error.message)),
              },
            )
          : Promise.resolve({ data: [] as DbOrderRow[], error: null }),
        hasAuthenticatedCustomer && ownerOrFilter
          ? retryOnTransientError(
              async () =>
                sbClient
                  .from('recharges')
                  .select('*')
                  .or(ownerOrFilter)
                  .order('created_at', { ascending: false })
                  .limit(500),
              {
                maxRetries: 2,
                retryDelayMs: 1500,
                shouldRetryResult: (res) =>
                  Boolean(res.error && isTransientFetchFailure(res.error.message)),
              },
            )
          : Promise.resolve({ data: [] as DbRechargeRow[], error: null }),
        hasAuthenticatedCustomer && activityOrFilter
          ? Promise.resolve(
              supabase
                .from('users_activity')
                .select('user_id, account_name, phone_number, email, wallet_balance, last_login_at')
                .or(activityOrFilter)
                .order('last_login_at', { ascending: false })
                .limit(1)
                .maybeSingle(),
            ).catch(() => ({ data: null, error: null }))
          : Promise.resolve({ data: null, error: null }),
        hasAuthenticatedCustomer && ownerOrFilter
          ? Promise.resolve(
              supabase
                .from('vip_claims')
                .select('*')
                .or(ownerOrFilter)
                .order('claimed_at', { ascending: false })
                .limit(200),
            ).catch(() => ({ data: null, error: null }))
          : Promise.resolve({ data: [] as DbVipClaimRow[], error: null }),
        effectiveIdentity
          ? checkCloudBanStatus({
              userId: effectiveIdentity.userId,
              phone: effectiveIdentity.phone,
              email: effectiveIdentity.email,
            }).catch(() => null)
          : Promise.resolve(null),
        effectiveIdentity
          ? fetchCloudMyWarnings({
              userId: effectiveIdentity.userId,
              phone: effectiveIdentity.phone,
              email: effectiveIdentity.email,
            }).catch(() => [] as UserWarningRecord[])
          : Promise.resolve([] as UserWarningRecord[]),
      ]);

    if (ordersRes.error || rechargesRes.error) {
      throw ordersRes.error || rechargesRes.error;
    }

    const mappedOrders = ((ordersRes.data || []) as DbOrderRow[]).map(mapOrderRowToRecord);
    const mappedRecharges = ((rechargesRes.data || []) as DbRechargeRow[]).map(
      mapRechargeRowToRecord,
    );

    orders = filterAccount
      ? mappedOrders.filter((ord) =>
          matchesVerifiedCustomer(ord, filterAccount, extraUserIds),
        )
      : [];
    recharges = filterAccount
      ? mappedRecharges.filter((rec) =>
          matchesVerifiedCustomer(rec, filterAccount, extraUserIds),
        )
      : [];

    if (filterAccount && !vipClaimsRes.error && Array.isArray(vipClaimsRes.data)) {
      vipClaims = (vipClaimsRes.data as DbVipClaimRow[])
        .map(mapVipClaimRowToRecord)
        .filter((claim) => matchesVerifiedCustomer(claim, filterAccount, extraUserIds));
    }

    banStatus = fetchedBan;
    warnings = fetchedWarnings;
    const rawDirectBal =
      !userRes.error && userRes.data
        ? (userRes.data as { wallet_balance?: unknown }).wallet_balance
        : undefined;
    userWalletBalance =
      rawDirectBal !== null &&
      rawDirectBal !== undefined &&
      rawDirectBal !== '' &&
      Number.isFinite(Number(rawDirectBal))
        ? Math.max(0, Math.round(Number(rawDirectBal)))
        : undefined;
  }

  let shopSettings: Partial<ShopSettings> | undefined;
  let games: GameItem[] | undefined;
  let paymentAccounts: PaymentAccount[] | undefined;
  let promoSlides: PromoSlide[] | undefined;

  if (settingsRes.data) {
    const s = settingsRes.data as DbShopSettingsRow;
    const rawSupportObj =
      s.support_contact &&
      typeof s.support_contact === 'object' &&
      !Array.isArray(s.support_contact)
        ? (s.support_contact as Record<string, unknown>)
        : undefined;
    const rawSupport =
      rawSupportObj && Object.keys(rawSupportObj).length > 0
        ? (rawSupportObj as unknown as SupportContactSettings)
        : undefined;

    let vipLevels: VipTier[] | undefined;
    if (Array.isArray(s.vip_levels) && s.vip_levels.length > 0) {
      vipLevels = sanitizeVipTiers(s.vip_levels);
    } else if (
      rawSupportObj &&
      Array.isArray(rawSupportObj.vipLevelsFallback)
    ) {
      vipLevels = sanitizeVipTiers(rawSupportObj.vipLevelsFallback);
    }

    if (
      filterAccount &&
      vipClaims.length === 0 &&
      rawSupportObj &&
      Array.isArray(rawSupportObj.vipClaimsFallback)
    ) {
      vipClaims = sanitizeVipClaims(rawSupportObj.vipClaimsFallback).filter((claim) =>
        belongsToUser(claim, filterAccount),
      );
    }

    let spinWheel: SpinWheelSettings | undefined;
    if (
      s.spin_wheel &&
      typeof s.spin_wheel === 'object' &&
      !Array.isArray(s.spin_wheel) &&
      Object.keys(s.spin_wheel as Record<string, unknown>).length > 0
    ) {
      spinWheel = resolveSpinWheelSettings(s.spin_wheel);
    } else if (
      rawSupportObj &&
      rawSupportObj.spinWheelFallback &&
      typeof rawSupportObj.spinWheelFallback === 'object' &&
      !Array.isArray(rawSupportObj.spinWheelFallback) &&
      Object.keys(rawSupportObj.spinWheelFallback as Record<string, unknown>).length > 0
    ) {
      spinWheel = resolveSpinWheelSettings(rawSupportObj.spinWheelFallback);
    }

    const rawGiveawaysObj =
      s.giveaways && typeof s.giveaways === 'object' && !Array.isArray(s.giveaways)
        ? (s.giveaways as Record<string, unknown>)
        : undefined;

    let mainBanner: MainBannerSettings | undefined;
    const rawMainBanner =
      rawGiveawaysObj?.mainBanner &&
      typeof rawGiveawaysObj.mainBanner === 'object' &&
      !Array.isArray(rawGiveawaysObj.mainBanner)
        ? rawGiveawaysObj.mainBanner
        : rawSupportObj?.mainBannerFallback &&
            typeof rawSupportObj.mainBannerFallback === 'object' &&
            !Array.isArray(rawSupportObj.mainBannerFallback)
          ? rawSupportObj.mainBannerFallback
          : undefined;
    if (rawMainBanner) {
      mainBanner = resolveMainBannerSettings(rawMainBanner);
    }

    let newsEvents: NewsEventItem[] | undefined;
    const rawNewsEvents = Array.isArray(rawGiveawaysObj?.newsEvents)
      ? rawGiveawaysObj.newsEvents
      : Array.isArray(rawSupportObj?.newsEventsFallback)
        ? rawSupportObj.newsEventsFallback
        : undefined;
    if (rawNewsEvents !== undefined) {
      newsEvents = sanitizeNewsEvents(rawNewsEvents);
    }

    let seasonalManager: SeasonalManagerSettings | undefined;
    const rawSeasonalManager =
      rawGiveawaysObj?.seasonalManager &&
      typeof rawGiveawaysObj.seasonalManager === 'object' &&
      !Array.isArray(rawGiveawaysObj.seasonalManager)
        ? rawGiveawaysObj.seasonalManager
        : rawSupportObj?.seasonalManagerFallback &&
            typeof rawSupportObj.seasonalManagerFallback === 'object' &&
            !Array.isArray(rawSupportObj.seasonalManagerFallback)
          ? rawSupportObj.seasonalManagerFallback
          : undefined;
    if (rawSeasonalManager) {
      seasonalManager = resolveSeasonalManagerSettings(rawSeasonalManager);
    }

    let avatarPresets: AvatarPreset[] | undefined;
    const rawAvatarPresets = Array.isArray(rawGiveawaysObj?.avatarPresets)
      ? rawGiveawaysObj.avatarPresets
      : Array.isArray(rawSupportObj?.avatarPresetsFallback)
        ? rawSupportObj.avatarPresetsFallback
        : undefined;
    if (rawAvatarPresets !== undefined) {
      avatarPresets = sanitizeAvatarPresets(rawAvatarPresets);
    }

    let referralSettings: ReferralSettings | undefined;
    const rawReferralSettings =
      rawGiveawaysObj?.referralSettings &&
      typeof rawGiveawaysObj.referralSettings === 'object' &&
      !Array.isArray(rawGiveawaysObj.referralSettings)
        ? rawGiveawaysObj.referralSettings
        : rawSupportObj?.referralSettingsFallback &&
            typeof rawSupportObj.referralSettingsFallback === 'object' &&
            !Array.isArray(rawSupportObj.referralSettingsFallback)
          ? rawSupportObj.referralSettingsFallback
          : undefined;
    if (rawReferralSettings) {
      referralSettings = sanitizeReferralSettings(rawReferralSettings);
    }

    let gamesHubSettings: GamesHubSettings | undefined;
    const rawGamesHubSettings =
      rawGiveawaysObj?.gamesHubSettings &&
      typeof rawGiveawaysObj.gamesHubSettings === 'object' &&
      !Array.isArray(rawGiveawaysObj.gamesHubSettings)
        ? rawGiveawaysObj.gamesHubSettings
        : rawSupportObj?.gamesHubSettingsFallback &&
            typeof rawSupportObj.gamesHubSettingsFallback === 'object' &&
            !Array.isArray(rawSupportObj.gamesHubSettingsFallback)
          ? rawSupportObj.gamesHubSettingsFallback
          : undefined;
    if (rawGamesHubSettings) {
      gamesHubSettings = sanitizeGamesHubSettings(rawGamesHubSettings);
    }

    shopSettings = {
      shopName: s.shop_name || undefined,
      shopTagline: s.shop_tagline || undefined,
      shopBio: s.shop_bio || undefined,
      shopLogo: sanitizeMediaUrl(s.logo_url || undefined),
      bgColor: s.bg_theme ? normalizeStoreThemeHex(s.bg_theme) : undefined,
      adminPinHash: s.admin_pin_hash || undefined,
      supportContact: rawSupport,
      vipLevels,
      spinWheel,
      mainBanner,
      newsEvents,
      seasonalManager,
      avatarPresets,
      referralSettings,
      gamesHubSettings,
    };
    if (Array.isArray(s.custom_items) && s.custom_items.length > 0) {
      games = s.custom_items
        .filter((g): g is GameItem => Boolean(g && typeof g === 'object'))
        .map((g) => ({
          ...g,
          title: g.title || 'Game',
          shortTitle: g.shortTitle || g.title || 'Game',
          subtitle: g.subtitle || '',
          currencyName: g.currencyName || 'Coins',
          sectionHeadings: Array.isArray(g.sectionHeadings)
            ? Array.from(
                new Set(
                  g.sectionHeadings
                    .filter((h): h is string => typeof h === 'string')
                    .map((h) => h.trim())
                    .filter(Boolean),
                ),
              )
            : undefined,
          packages: {
            Global: Array.isArray(g.packages?.Global) ? g.packages.Global : [],
            Myanmar: Array.isArray(g.packages?.Myanmar) ? g.packages.Myanmar : [],
          },
        }));
    }
    if (Array.isArray(s.payment_methods) && s.payment_methods.length > 0) {
      paymentAccounts = s.payment_methods
        .filter((p): p is PaymentAccount => Boolean(p && typeof p === 'object'))
        .map((p) => {
          const rawObj = p as unknown as Record<string, unknown>;
          const rawLogo =
            typeof rawObj.logoUrl === 'string'
              ? rawObj.logoUrl
              : typeof rawObj.logo_url === 'string'
                ? rawObj.logo_url
                : undefined;
          const cleanLogo = sanitizeMediaUrl(rawLogo);
          return {
            ...p,
            provider: p.provider || 'Payment',
            accountNumber: p.accountNumber || '',
            accountName: p.accountName || '',
            shortCode: p.shortCode || 'PAY',
            guideSteps: Array.isArray(p.guideSteps) ? p.guideSteps : [],
            ...(cleanLogo ? { logoUrl: cleanLogo } : { logoUrl: undefined }),
          };
        });
    }
    if (Array.isArray(s.promotions) && s.promotions.length > 0) {
      promoSlides = s.promotions.filter((sl): sl is PromoSlide =>
        Boolean(sl && typeof sl === 'object'),
      );
    }
  }

  let userSpinsUsedToday: number | undefined;
  const uid = user?.userId;
  if (uid && settingsRes.data) {
    const s = settingsRes.data as DbShopSettingsRow;
    const supportObj =
      s.support_contact &&
      typeof s.support_contact === 'object' &&
      !Array.isArray(s.support_contact)
        ? (s.support_contact as Record<string, unknown>)
        : undefined;
    const usage =
      supportObj?.spinUsageByDay &&
      typeof supportObj.spinUsageByDay === 'object' &&
      !Array.isArray(supportObj.spinUsageByDay)
        ? (supportObj.spinUsageByDay as Record<string, unknown>)
        : undefined;
    const todayKey = getMyanmarDateKey();
    if (
      usage &&
      usage.date === todayKey &&
      usage.counts &&
      typeof usage.counts === 'object' &&
      !Array.isArray(usage.counts)
    ) {
      const entry = (usage.counts as Record<string, unknown>)[uid] as
        | { count?: unknown; lastAt?: unknown }
        | undefined;
      if (entry && typeof entry === 'object') {
        const count = Math.max(0, Math.floor(Number(entry.count) || 0));
        const lastAt = typeof entry.lastAt === 'string' ? entry.lastAt : '';
        const resetAt = shopSettings?.spinWheel?.limitsResetAt;
        userSpinsUsedToday =
          resetAt && (!lastAt || lastAt <= resetAt) ? 0 : count;
      } else {
        userSpinsUsedToday = 0;
      }
    }
  }

  const metaAvatarId =
    typeof authMeta.avatar_id === 'string' && authMeta.avatar_id.trim()
      ? authMeta.avatar_id.trim()
      : undefined;
  const metaAvatarUrl = sanitizeMediaUrl(
    typeof authMeta.avatar_url === 'string' ? authMeta.avatar_url : undefined,
  );
  const userAvatar = hasAuthenticatedSession
    ? {
        ...(metaAvatarId ? { avatarId: metaAvatarId } : {}),
        ...(metaAvatarUrl ? { avatarUrl: metaAvatarUrl } : {}),
      }
    : undefined;

  return {
    hasAuthenticatedSession,
    orders,
    recharges,
    shopSettings,
    games,
    paymentAccounts,
    promoSlides,
    vipClaims,
    banStatus,
    warnings,
    userWalletBalance,
    userSpinsUsedToday,
    userAvatar,
  };
}

export const DUPLICATE_ACCOUNT_ERROR =
  'ဒီဖုန်းနံပါတ် (သို့မဟုတ် ဒီ Gmail) နဲ့ အကောင့်ဖွင့်ပြီးသား ဖြစ်နေပါတယ်။ Sign In ဘက်ကနေ ဖုန်းနံပါတ်နဲ့ Password နဲ့ ဝင်ပါ။';

export const INVALID_SIGN_IN_ERROR =
  'ဖုန်းနံပါတ် သို့မဟုတ် Password မှားယွင်းနေပါသည်။';

const AUTH_DIRECTORY_STORAGE_KEY = 'yanyan_auth_directory_v1';

interface LocalDirectoryEntry {
  phone: string;
  email: string;
  name: string;
}

function readLocalDirectory(): LocalDirectoryEntry[] {
  try {
    const raw = window.localStorage.getItem(AUTH_DIRECTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalDirectoryEntry[]) : [];
  } catch {
    return [];
  }
}

function saveLocalDirectoryEntry(entry: LocalDirectoryEntry): void {
  try {
    const existing = readLocalDirectory().filter(
      (item) =>
        item.phone !== entry.phone &&
        item.email.toLowerCase() !== entry.email.toLowerCase(),
    );
    window.localStorage.setItem(
      AUTH_DIRECTORY_STORAGE_KEY,
      JSON.stringify([entry, ...existing].slice(0, 50)),
    );
  } catch {
    // Ignore localStorage quota errors
  }
}

export function removeLocalDirectoryEntry(params: {
  phone?: string | null;
  email?: string | null;
}): void {
  try {
    const cleanPhone = params.phone ? normalizePhone(params.phone) : '';
    const cleanEmail = params.email ? params.email.trim().toLowerCase() : '';
    if (!cleanPhone && !cleanEmail) return;
    const filtered = readLocalDirectory().filter((item) => {
      if (cleanPhone && normalizePhone(item.phone) === cleanPhone) return false;
      if (cleanEmail && item.email.trim().toLowerCase() === cleanEmail) return false;
      return true;
    });
    window.localStorage.setItem(AUTH_DIRECTORY_STORAGE_KEY, JSON.stringify(filtered));
  } catch {
    // Ignore localStorage quota errors
  }
}

function formatSupabaseAuthError(
  err: { message?: string } | null | undefined,
  fallback: string,
): string {
  const rawMessage = err?.message?.trim();
  if (!rawMessage) return fallback;

  const lower = rawMessage.toLowerCase();
  if (
    lower.includes('rate limit') ||
    lower.includes('security purposes') ||
    lower.includes('only request this after') ||
    lower.includes('too many requests')
  ) {
    return `တောင်းဆိုမှု များနေပါသည် — ${rawMessage}`;
  }
  if (lower.includes('invalid') || lower.includes('expired') || lower.includes('token')) {
    return `OTP မမှန်ကန်ပါ သို့မဟုတ် သက်တမ်းကုန်ဆုံးသွားပါပြီ — ${rawMessage}`;
  }
  if (lower.includes('signups not allowed')) {
    return `Email signup ပိတ်ထားပါသည် — ${rawMessage}`;
  }
  return rawMessage;
}

export async function checkSignUpDuplicate(params: {
  phone: string;
  email: string;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;

  const normalizedPhone = normalizePhone(params.phone);
  const cleanEmail = params.email.trim().toLowerCase();

  let rpcCheckedCleanly = false;
  let tableReadSucceeded = false;

  // 1. Check via Security-Definer RPC (checks profiles, users_activity, and confirmed auth.users)
  try {
    const { data, error } = await supabase.rpc('check_account_exists', {
      p_phone: normalizedPhone,
      p_email: cleanEmail,
    });
    if (!error && data && typeof data === 'object') {
      const res = data as { exists?: boolean; phone_exists?: boolean; email_exists?: boolean };
      if (res.exists || res.phone_exists || res.email_exists) {
        throw new Error(DUPLICATE_ACCOUNT_ERROR);
      }
      rpcCheckedCleanly = true;
      // Cloud DB authoritatively confirmed neither phone nor email exists (e.g. account was deleted)
      removeLocalDirectoryEntry({ phone: normalizedPhone, email: cleanEmail });
    }
  } catch (err) {
    if (err instanceof Error && err.message === DUPLICATE_ACCOUNT_ERROR) {
      throw err;
    }
    // Non-fatal if RPC is not installed yet
  }

  // 2. Check profiles table directly (safe non-fatal try/catch)
  try {
    const { data: phoneMatch, error: phoneErr } = await supabase
      .from('profiles')
      .select('id')
      .eq('phone_number', normalizedPhone)
      .limit(1)
      .maybeSingle();

    if (phoneMatch) {
      throw new Error(DUPLICATE_ACCOUNT_ERROR);
    }

    const { data: emailMatch, error: emailErr } = await supabase
      .from('profiles')
      .select('id')
      .ilike('email', cleanEmail)
      .limit(1)
      .maybeSingle();

    if (emailMatch) {
      throw new Error(DUPLICATE_ACCOUNT_ERROR);
    }

    if (!phoneErr && !emailErr) {
      tableReadSucceeded = true;
    }
  } catch (err) {
    if (err instanceof Error && err.message === DUPLICATE_ACCOUNT_ERROR) {
      throw err;
    }
  }

  // 3. Check users_activity table directly (safe non-fatal try/catch)
  try {
    const { data: actPhone, error: actPhoneErr } = await supabase
      .from('users_activity')
      .select('user_id')
      .eq('phone_number', normalizedPhone)
      .limit(1)
      .maybeSingle();

    if (actPhone) {
      throw new Error(DUPLICATE_ACCOUNT_ERROR);
    }

    const { data: actEmail, error: actEmailErr } = await supabase
      .from('users_activity')
      .select('user_id')
      .ilike('email', cleanEmail)
      .limit(1)
      .maybeSingle();

    if (actEmail) {
      throw new Error(DUPLICATE_ACCOUNT_ERROR);
    }

    if (!actPhoneErr && !actEmailErr) {
      tableReadSucceeded = true;
    }
  } catch (err) {
    if (err instanceof Error && err.message === DUPLICATE_ACCOUNT_ERROR) {
      throw err;
    }
  }

  // 4. Local directory fallback ONLY if cloud checks couldn't verify (offline / RLS blocked)
  if (!rpcCheckedCleanly && !tableReadSucceeded) {
    const localMatch = readLocalDirectory().find(
      (entry) =>
        entry.phone === normalizedPhone ||
        entry.email.toLowerCase() === cleanEmail,
    );
    if (localMatch) {
      throw new Error(DUPLICATE_ACCOUNT_ERROR);
    }
  }
}

export async function sendGmailOtp(params: {
  name: string;
  phone: string;
  email: string;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Gmail OTP ပေးပို့ရန် Supabase Auth (VITE_SUPABASE_URL နှင့် VITE_SUPABASE_ANON_KEY) ကို ချိတ်ဆက်ထားရန် လိုအပ်ပါသည်။',
    );
  }

  const cleanName = params.name.trim();
  const normalizedPhone = normalizePhone(params.phone);
  const cleanEmail = params.email.trim().toLowerCase();

  await checkSignUpDuplicate({
    phone: normalizedPhone,
    email: cleanEmail,
  });

  const { error } = await supabase.auth.signInWithOtp({
    email: cleanEmail,
    options: {
      shouldCreateUser: true,
      data: {
        name: cleanName,
        full_name: cleanName,
        phone_number: normalizedPhone,
        normalized_phone: normalizedPhone,
        email: cleanEmail,
      },
    },
  });

  if (error) {
    throw new Error(
      formatSupabaseAuthError(error, 'Gmail OTP ပေးပို့ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။'),
    );
  }
}

export async function verifyGmailOtp(params: {
  email: string;
  token: string;
}): Promise<{ authUserId: string }> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Gmail OTP စစ်ဆေးရန် Supabase Auth ကို ချိတ်ဆက်ထားရန် လိုအပ်ပါသည်။',
    );
  }

  const cleanEmail = params.email.trim().toLowerCase();
  const cleanToken = params.token.trim();

  if (!/^\d{6}$/.test(cleanToken)) {
    throw new Error('6-digit OTP Code (ဂဏန်း ၆ လုံး) အပြည့်အစုံ ထည့်သွင်းပါ။');
  }

  const { data, error } = await supabase.auth.verifyOtp({
    email: cleanEmail,
    token: cleanToken,
    type: 'email',
  });

  if (error) {
    throw new Error(
      formatSupabaseAuthError(error, 'OTP Code စစ်ဆေးရာတွင် အမှားဖြစ်ပေါ်ပါသည်။'),
    );
  }

  if (!data?.user) {
    throw new Error('Supabase Auth session verification did not return a user.');
  }

  return { authUserId: data.user.id };
}

export async function completeSignUpAccount(params: {
  authUserId: string;
  name: string;
  phone: string;
  email: string;
  password: string;
  referralCode?: string;
}): Promise<{
  account: UserAccount;
  walletBalance?: number;
  referralApplyError?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Sign Up ပြီးမြောက်ရန် Supabase Auth ကို ချိတ်ဆက်ထားရန် လိုအပ်ပါသည်။',
    );
  }

  const cleanName = params.name.trim();
  const normalizedPhone = normalizePhone(params.phone);
  const cleanEmail = params.email.trim().toLowerCase();
  const userId = deriveUserIdFromPhone(normalizedPhone);
  const nowIso = new Date().toISOString();

  const activeBan = await checkCloudBanStatus({
    userId,
    phone: normalizedPhone,
    email: cleanEmail,
  });
  if (activeBan) {
    await supabase.auth.signOut().catch(() => {});
    throw new Error(formatAccountBannedMessage(activeBan.reason));
  }

  // Set real Supabase Auth password + user_metadata so Sign In via signInWithPassword works
  const { error: updateAuthErr } = await supabase.auth.updateUser({
    password: params.password,
    data: {
      name: cleanName,
      full_name: cleanName,
      phone_number: normalizedPhone,
      normalized_phone: normalizedPhone,
      email: cleanEmail,
    },
  });

  if (
    updateAuthErr &&
    !updateAuthErr.message?.toLowerCase().includes('different from the old password')
  ) {
    throw new Error(
      formatSupabaseAuthError(
        updateAuthErr,
        'အကောင့် Password သတ်မှတ်ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
      ),
    );
  }

  // Persist to profiles table (non-fatal if table isn't created yet)
  try {
    const { error: profileErr } = await supabase.from('profiles').upsert(
      {
        id: params.authUserId,
        name: cleanName,
        phone_number: normalizedPhone,
        email: cleanEmail,
        updated_at: nowIso,
      },
      { onConflict: 'id' },
    );

    if (profileErr && profileErr.code === '23505') {
      throw new Error(DUPLICATE_ACCOUNT_ERROR);
    }
  } catch (err) {
    if (err instanceof Error && err.message === DUPLICATE_ACCOUNT_ERROR) {
      throw err;
    }
  }

  // Persist to users_activity safely (non-fatal if restricted by RLS/permissions)
  const passwordHash = await hashSecret(params.password);
  let walletBalance: number | undefined;
  try {
    const { data: inserted, error: insertErr } = await supabase
      .from('users_activity')
      .insert({
        user_id: userId,
        account_name: cleanName,
        phone_number: normalizedPhone,
        email: cleanEmail,
        password_hash: passwordHash,
        wallet_balance: 0,
        last_login_at: nowIso,
      })
      .select('wallet_balance')
      .maybeSingle();

    if (!insertErr && inserted && typeof inserted.wallet_balance === 'number') {
      walletBalance = inserted.wallet_balance;
    }
  } catch {
    // Non-fatal if users_activity is restricted by RLS
  }

  saveLocalDirectoryEntry({
    phone: normalizedPhone,
    email: cleanEmail,
    name: cleanName,
  });

  let ownReferralCode: string | undefined;
  let referredBy: string | undefined;
  let referralApplyError: string | undefined;
  const candidateRefCode = normalizeReferralCode(params.referralCode);
  if (candidateRefCode) {
    const applyRes = await applyCustomerReferralCode(candidateRefCode);
    if (applyRes.ok) {
      ownReferralCode = applyRes.referralCode;
      referredBy = applyRes.referredBy;
    } else {
      referralApplyError = applyRes.error;
    }
  }

  return {
    account: {
      userId,
      name: cleanName,
      phone: normalizedPhone,
      email: cleanEmail,
      verifiedAt: nowIso,
      lastLoginAt: nowIso,
      referralCode: ownReferralCode,
      referredBy,
    },
    walletBalance,
    referralApplyError,
  };
}

async function resolveEmailAndNameByPhone(
  normalizedPhone: string,
): Promise<{ email: string; name?: string } | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  // 1. Check Security-Definer RPC first (covers profiles, users_activity & auth.users)
  try {
    const { data, error } = await supabase.rpc('resolve_email_by_phone', {
      p_phone: normalizedPhone,
    });
    if (!error && typeof data === 'string' && data.trim().includes('@')) {
      return { email: data.trim().toLowerCase() };
    }
  } catch {
    // Fallback to table queries
  }

  // 2. Check profiles table
  try {
    const { data: profileRow } = await supabase
      .from('profiles')
      .select('email, name')
      .eq('phone_number', normalizedPhone)
      .maybeSingle();

    if (profileRow && typeof profileRow.email === 'string' && profileRow.email.trim()) {
      return {
        email: profileRow.email.trim().toLowerCase(),
        name: typeof profileRow.name === 'string' ? profileRow.name : undefined,
      };
    }
  } catch {
    // Non-fatal
  }

  // 3. Check users_activity table
  try {
    const { data: actRow } = await supabase
      .from('users_activity')
      .select('email, account_name')
      .eq('phone_number', normalizedPhone)
      .maybeSingle();

    if (actRow && typeof actRow.email === 'string' && actRow.email.trim()) {
      return {
        email: actRow.email.trim().toLowerCase(),
        name: typeof actRow.account_name === 'string' ? actRow.account_name : undefined,
      };
    }
  } catch {
    // Non-fatal
  }

  // 4. Local directory fallback (covers same-browser Sign In when table reads are RLS-locked)
  const localMatch = readLocalDirectory().find((entry) => entry.phone === normalizedPhone);
  if (localMatch?.email) {
    return {
      email: localMatch.email.trim().toLowerCase(),
      name: localMatch.name,
    };
  }

  return null;
}

export async function signInWithPhonePassword(params: {
  phone: string;
  password: string;
}): Promise<{
  account: UserAccount;
  walletBalance?: number;
}> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'အကောင့်ဝင်ရန် Supabase Auth (VITE_SUPABASE_URL နှင့် VITE_SUPABASE_ANON_KEY) ကို ချိတ်ဆက်ထားရန် လိုအပ်ပါသည်။',
    );
  }

  const normalizedPhone = normalizePhone(params.phone);
  if (!/^09\d{7,10}$/.test(normalizedPhone) || !params.password) {
    throw new Error(INVALID_SIGN_IN_ERROR);
  }

  const resolved = await resolveEmailAndNameByPhone(normalizedPhone);
  if (!resolved?.email) {
    throw new Error(INVALID_SIGN_IN_ERROR);
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: resolved.email,
    password: params.password,
  });

  if (error || !data?.user) {
    const msgLower = error?.message?.toLowerCase() || '';
    if (msgLower.includes('rate limit') || msgLower.includes('too many requests')) {
      throw new Error(formatSupabaseAuthError(error, INVALID_SIGN_IN_ERROR));
    }
    throw new Error(INVALID_SIGN_IN_ERROR);
  }

  const meta = (data.user.user_metadata || {}) as Record<string, unknown>;
  const resolvedName =
    resolved.name ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    resolved.email.split('@')[0];

  const userId = deriveUserIdFromPhone(normalizedPhone);
  const activeBan = await checkCloudBanStatus({
    userId,
    phone: normalizedPhone,
    email: resolved.email,
  });
  if (activeBan) {
    await supabase.auth.signOut().catch(() => {});
    throw new Error(formatAccountBannedMessage(activeBan.reason));
  }

  const nowIso = new Date().toISOString();
  let walletBalance: number | undefined;

  // Refresh last_login_at & read cloud wallet balance safely
  try {
    const { data: actRow } = await supabase
      .from('users_activity')
      .select('user_id, account_name, wallet_balance')
      .eq('phone_number', normalizedPhone)
      .maybeSingle();

    if (actRow) {
      if (typeof actRow.wallet_balance === 'number') {
        walletBalance = actRow.wallet_balance;
      }
      await supabase
        .from('users_activity')
        .update({ last_login_at: nowIso })
        .eq('user_id', actRow.user_id);
    }
  } catch {
    // Non-fatal if users_activity is restricted by RLS
  }

  // Always fall back to the server-side authoritative wallet read if RLS blocked direct query
  if (walletBalance === undefined && data.session?.access_token) {
    try {
      const serverHist = await fetchCustomerHistoryFromServer(data.session.access_token);
      if (
        serverHist.ok &&
        typeof serverHist.userWalletBalance === 'number' &&
        Number.isFinite(serverHist.userWalletBalance)
      ) {
        walletBalance = Math.max(0, Math.round(serverHist.userWalletBalance));
      }
    } catch {
      // Non-fatal; useStoreState will immediately trigger a forced refresh right after login
    }
  }

  saveLocalDirectoryEntry({
    phone: normalizedPhone,
    email: resolved.email,
    name: resolvedName,
  });

  const avatarId =
    typeof meta.avatar_id === 'string' && meta.avatar_id.trim()
      ? meta.avatar_id.trim()
      : undefined;
  const avatarUrl = sanitizeMediaUrl(
    typeof meta.avatar_url === 'string' ? meta.avatar_url : undefined,
  );

  return {
    account: {
      userId,
      name: resolvedName,
      phone: normalizedPhone,
      email: resolved.email,
      verifiedAt: data.user.email_confirmed_at || nowIso,
      lastLoginAt: nowIso,
      ...(avatarId ? { avatarId } : {}),
      ...(avatarUrl ? { avatarUrl } : {}),
    },
    walletBalance,
  };
}

export async function saveCustomerAvatarToCloud(params: {
  avatarId?: string | null;
  avatarUrl?: string | null;
}): Promise<{ avatarId?: string; avatarUrl?: string }> {
  const cleanId =
    typeof params.avatarId === 'string' && params.avatarId.trim()
      ? params.avatarId.trim()
      : undefined;
  const cleanUrl = sanitizeMediaUrl(
    typeof params.avatarUrl === 'string' ? params.avatarUrl : undefined,
  );

  if (!isSupabaseConfigured || !supabase) {
    return {
      ...(cleanId ? { avatarId: cleanId } : {}),
      ...(cleanUrl ? { avatarUrl: cleanUrl } : {}),
    };
  }

  let sessionRes = await supabase.auth.getSession().catch(() => ({
    data: { session: null },
  }));
  let session = sessionRes?.data?.session ?? null;

  if (!session) {
    const refreshed = await supabase.auth.refreshSession().catch(() => ({
      data: { session: null },
    }));
    session = refreshed?.data?.session ?? null;
  }

  if (!session?.user) {
    throw new Error(
      'Avatar ကို Supabase ထဲသို့ သိမ်းဆည်းရန် အကောင့် Session မရှိသေးပါ။ ကျေးဇူးပြု၍ Logout လုပ်ပြီး ပြန်လည် Login ဝင်ပါ။',
    );
  }

  // Keep user_metadata compact for JWT headers: avoid storing oversized inline data URLs in auth metadata
  const metadataUrl =
    cleanUrl && (!cleanUrl.startsWith('data:') || cleanUrl.length <= 2000)
      ? cleanUrl
      : undefined;

  const { error } = await supabase.auth.updateUser({
    data: {
      avatar_id: cleanId || null,
      avatar_url: metadataUrl || null,
    },
  });

  if (error) {
    throw new Error(
      formatSupabaseAuthError(
        error,
        'Avatar ကို Supabase ထဲသို့ သိမ်းဆည်းရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
      ),
    );
  }

  return {
    ...(cleanId ? { avatarId: cleanId } : {}),
    ...(cleanUrl ? { avatarUrl: cleanUrl } : {}),
  };
}

export const RESET_ACCOUNT_MISMATCH_ERROR =
  'ထည့်သွင်းထားသော ဖုန်းနံပါတ်နှင့် Gmail အကောင့် ကိုက်ညီသော အကောင့်မတွေ့ရှိပါ။';

async function syncPasswordHashToCloud(params: {
  accessToken?: string;
  phone: string;
  passwordHash: string;
}): Promise<void> {
  if (params.accessToken) {
    try {
      await fetchWithAutoRetry(
        '/api/customer/password-action',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${params.accessToken}`,
          },
          body: JSON.stringify({
            action: 'sync_password_hash',
            phone: params.phone,
            passwordHash: params.passwordHash,
          }),
        },
        { maxRetries: 2, retryDelayMs: 1500 },
      );
    } catch {
      // Fallback below
    }
  }

  if (supabase) {
    try {
      await supabase
        .from('users_activity')
        .update({
          password_hash: params.passwordHash,
          last_login_at: new Date().toISOString(),
        })
        .eq('phone_number', params.phone);
    } catch {
      // Non-fatal if RLS blocks direct update
    }
  }
}

export async function sendPasswordResetOtp(params: {
  phone: string;
  email: string;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'စကားဝှက်ပြန်လည်သတ်မှတ်ရန် Supabase Auth ချိတ်ဆက်ထားရန် လိုအပ်ပါသည်။',
    );
  }

  const normalizedPhone = normalizePhone(params.phone);
  const cleanEmail = params.email.trim().toLowerCase();

  if (!/^09\d{7,10}$/.test(normalizedPhone)) {
    throw new Error('09 ဖြင့်စသော ဖုန်းနံပါတ် မှန်ကန်စွာ ထည့်သွင်းပါ။');
  }
  if (!/^[^\s@]+@gmail\.com$/i.test(cleanEmail) || cleanEmail.length < 11) {
    throw new Error('@gmail.com အကောင့် မှန်ကန်စွာ ထည့်သွင်းပါ။');
  }

  const userId = deriveUserIdFromPhone(normalizedPhone);
  const activeBan = await checkCloudBanStatus({
    userId,
    phone: normalizedPhone,
    email: cleanEmail,
  });
  if (activeBan) {
    throw new Error(formatAccountBannedMessage(activeBan.reason));
  }

  let serverVerified = false;
  try {
    const resp = await fetchWithAutoRetry(
      '/api/customer/password-action',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_reset_target',
          phone: normalizedPhone,
          email: cleanEmail,
        }),
      },
      { maxRetries: 2, retryDelayMs: 1500 },
    );
    const json = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      matched?: boolean;
      serviceRoleConfigured?: boolean;
      error?: string;
    };

    if (resp.ok && json.ok && json.matched) {
      serverVerified = true;
    } else if (resp.status === 400 || resp.status === 403 || resp.status === 404) {
      throw new Error(json.error || RESET_ACCOUNT_MISMATCH_ERROR);
    }
  } catch (err) {
    if (
      err instanceof Error &&
      err.message &&
      (err.message === RESET_ACCOUNT_MISMATCH_ERROR ||
        err.message.includes('Banned') ||
        err.message.includes('ဖုန်းနံပါတ်'))
    ) {
      throw err;
    }
    // Fall back to client RPC/table lookup if server route/service_role is unavailable
  }

  if (!serverVerified) {
    const resolved = await resolveEmailAndNameByPhone(normalizedPhone);
    if (!resolved?.email || resolved.email.toLowerCase() !== cleanEmail) {
      throw new Error(RESET_ACCOUNT_MISMATCH_ERROR);
    }
  }

  const { error } = await supabase.auth.signInWithOtp({
    email: cleanEmail,
    options: {
      shouldCreateUser: false,
    },
  });

  if (error) {
    const lower = error.message?.toLowerCase() || '';
    if (lower.includes('signups not allowed')) {
      throw new Error(RESET_ACCOUNT_MISMATCH_ERROR);
    }
    throw new Error(
      formatSupabaseAuthError(
        error,
        'Reset OTP Code ပေးပို့ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
      ),
    );
  }
}

export async function completePasswordResetWithOtp(params: {
  phone: string;
  email: string;
  token: string;
  newPassword: string;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'စကားဝှက်ပြန်လည်သတ်မှတ်ရန် Supabase Auth ချိတ်ဆက်ထားရန် လိုအပ်ပါသည်။',
    );
  }

  const normalizedPhone = normalizePhone(params.phone);
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanToken = params.token.trim();
  const cleanPassword = params.newPassword;

  if (!/^09\d{7,10}$/.test(normalizedPhone)) {
    throw new Error('09 ဖြင့်စသော ဖုန်းနံပါတ် မှန်ကန်စွာ ထည့်သွင်းပါ။');
  }
  if (!/^\d{6}$/.test(cleanToken)) {
    throw new Error('6-digit OTP Code (ဂဏန်း ၆ လုံး) အပြည့်အစုံ ထည့်သွင်းပါ။');
  }
  if (cleanPassword.trim().length < 6) {
    throw new Error('စကားဝှက်အသစ်သည် အနည်းဆုံး စာလုံး ၆ လုံး ရှိရပါမည်။');
  }

  const { data, error } = await supabase.auth.verifyOtp({
    email: cleanEmail,
    token: cleanToken,
    type: 'email',
  });

  if (error || !data?.user) {
    throw new Error(
      formatSupabaseAuthError(error, 'OTP Code စစ်ဆေးရာတွင် အမှားဖြစ်ပေါ်ပါသည်။'),
    );
  }

  const meta = (data.user.user_metadata || {}) as Record<string, unknown>;
  const metaPhone = normalizePhone(
    meta.normalized_phone ?? meta.phone_number ?? data.user.phone ?? '',
  );
  const authEmail = (data.user.email || '').trim().toLowerCase();

  if (authEmail !== cleanEmail || (metaPhone && metaPhone !== normalizedPhone)) {
    await supabase.auth.signOut().catch(() => {});
    throw new Error(RESET_ACCOUNT_MISMATCH_ERROR);
  }

  const activeBan = await checkCloudBanStatus({
    userId: deriveUserIdFromPhone(normalizedPhone),
    phone: normalizedPhone,
    email: cleanEmail,
  });
  if (activeBan) {
    await supabase.auth.signOut().catch(() => {});
    throw new Error(formatAccountBannedMessage(activeBan.reason));
  }

  const { error: updateErr } = await supabase.auth.updateUser({
    password: cleanPassword,
  });

  if (updateErr) {
    const lower = updateErr.message?.toLowerCase() || '';
    if (lower.includes('different from the old password')) {
      await supabase.auth.signOut().catch(() => {});
      throw new Error('စကားဝှက်အသစ်သည် ယခင်စကားဝှက်ဟောင်းနှင့် မတူညီအောင် ရွေးချယ်ပါ။');
    }
    await supabase.auth.signOut().catch(() => {});
    throw new Error(
      formatSupabaseAuthError(
        updateErr,
        'စကားဝှက်အသစ် သတ်မှတ်ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
      ),
    );
  }

  const passwordHash = await hashSecret(cleanPassword);
  await syncPasswordHashToCloud({
    accessToken: data.session?.access_token,
    phone: normalizedPhone,
    passwordHash,
  });

  // Sign out cleanly so customer signs in using their newly set password
  await supabase.auth.signOut().catch(() => {});
}

export async function changeAccountPassword(params: {
  email?: string;
  phone: string;
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'စကားဝှက်ပြောင်းရန် Supabase Auth ချိတ်ဆက်ထားရန် လိုအပ်ပါသည်။',
    );
  }

  const normalizedPhone = normalizePhone(params.phone);
  const currentPassword = params.currentPassword;
  const newPassword = params.newPassword;

  if (!currentPassword) {
    throw new Error('လက်ရှိ Password ကို ထည့်သွင်းပါ။');
  }
  if (newPassword.trim().length < 6) {
    throw new Error('စကားဝှက်အသစ်သည် အနည်းဆုံး စာလုံး ၆ လုံး ရှိရပါမည်။');
  }
  if (currentPassword === newPassword) {
    throw new Error('စကားဝှက်အသစ်သည် ယခင်စကားဝှက်ဟောင်းနှင့် မတူညီအောင် ရွေးချယ်ပါ။');
  }

  let cleanEmail = (params.email || '').trim().toLowerCase();
  if (!cleanEmail && normalizedPhone) {
    const resolved = await resolveEmailAndNameByPhone(normalizedPhone);
    cleanEmail = resolved?.email?.trim().toLowerCase() || '';
  }

  if (!cleanEmail) {
    throw new Error('အကောင့် Gmail အချက်အလက် မတွေ့ရှိပါ။');
  }

  // Re-authenticate to verify current password
  const { data: verifyData, error: verifyErr } =
    await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password: currentPassword,
    });

  if (verifyErr || !verifyData?.user) {
    const lower = verifyErr?.message?.toLowerCase() || '';
    if (lower.includes('rate limit') || lower.includes('too many requests')) {
      throw new Error(
        formatSupabaseAuthError(
          verifyErr,
          'လက်ရှိ Password မှားယွင်းနေပါသည်။',
        ),
      );
    }
    throw new Error('လက်ရှိ Password (Current Password) မှားယွင်းနေပါသည်။');
  }

  const { error: updateErr } = await supabase.auth.updateUser({
    password: newPassword,
  });

  if (updateErr) {
    const lower = updateErr.message?.toLowerCase() || '';
    if (lower.includes('different from the old password')) {
      throw new Error('စကားဝှက်အသစ်သည် ယခင်စကားဝှက်ဟောင်းနှင့် မတူညီအောင် ရွေးချယ်ပါ။');
    }
    throw new Error(
      formatSupabaseAuthError(
        updateErr,
        'စကားဝှက်ပြောင်းလဲရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
      ),
    );
  }

  const passwordHash = await hashSecret(newPassword);
  await syncPasswordHashToCloud({
    accessToken: verifyData.session?.access_token,
    phone: normalizedPhone,
    passwordHash,
  });
}

export async function syncShopSettingsToCloud(params: {
  shopSettings: ShopSettings;
  games: GameItem[];
  paymentAccounts: PaymentAccount[];
  promoSlides: PromoSlide[];
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;

  const sanitizedPaymentMethods = (params.paymentAccounts || []).map((p) => {
    const cleanLogo = sanitizeMediaUrl(p.logoUrl);
    const { logoUrl: _drop, ...rest } = p;
    return cleanLogo ? { ...rest, logoUrl: cleanLogo } : rest;
  });

  const basePayload = {
    id: 'default',
    shop_name: params.shopSettings.shopName,
    shop_tagline: params.shopSettings.shopTagline,
    shop_bio: params.shopSettings.shopBio,
    logo_url: sanitizeMediaUrl(params.shopSettings.shopLogo) || null,
    bg_theme: normalizeStoreThemeHex(params.shopSettings.bgColor),
    admin_pin_hash: params.shopSettings.adminPinHash || null,
    custom_items: params.games,
    payment_methods: sanitizedPaymentMethods,
    promotions: params.promoSlides,
    updated_at: new Date().toISOString(),
  };

  let existingSupportObj: Record<string, unknown> = {};
  let existingGiveawaysObj: Record<string, unknown> = {};
  try {
    const { data: existingRow } = await supabase
      .from('shop_settings')
      .select('support_contact, giveaways')
      .eq('id', 'default')
      .maybeSingle();
    if (
      existingRow?.support_contact &&
      typeof existingRow.support_contact === 'object' &&
      !Array.isArray(existingRow.support_contact)
    ) {
      existingSupportObj = existingRow.support_contact as Record<string, unknown>;
    }
    if (
      existingRow?.giveaways &&
      typeof existingRow.giveaways === 'object' &&
      !Array.isArray(existingRow.giveaways)
    ) {
      existingGiveawaysObj = existingRow.giveaways as Record<string, unknown>;
    }
  } catch {
    // Non-fatal
  }

  const vipPayload = Array.isArray(params.shopSettings.vipLevels)
    ? params.shopSettings.vipLevels
    : undefined;
  const spinWheelPayload = params.shopSettings.spinWheel
    ? resolveSpinWheelSettings(params.shopSettings.spinWheel)
    : undefined;
  const mainBannerPayload = params.shopSettings.mainBanner
    ? resolveMainBannerSettings(params.shopSettings.mainBanner)
    : existingSupportObj.mainBannerFallback
      ? resolveMainBannerSettings(existingSupportObj.mainBannerFallback)
      : existingGiveawaysObj.mainBanner
        ? resolveMainBannerSettings(existingGiveawaysObj.mainBanner)
        : undefined;
  const newsEventsPayload =
    params.shopSettings.newsEvents !== undefined
      ? sanitizeNewsEvents(params.shopSettings.newsEvents)
      : Array.isArray(existingSupportObj.newsEventsFallback)
        ? sanitizeNewsEvents(existingSupportObj.newsEventsFallback)
        : Array.isArray(existingGiveawaysObj.newsEvents)
          ? sanitizeNewsEvents(existingGiveawaysObj.newsEvents)
          : undefined;
  const seasonalManagerPayload = params.shopSettings.seasonalManager
    ? resolveSeasonalManagerSettings(params.shopSettings.seasonalManager)
    : existingSupportObj.seasonalManagerFallback
      ? resolveSeasonalManagerSettings(existingSupportObj.seasonalManagerFallback)
      : existingGiveawaysObj.seasonalManager
        ? resolveSeasonalManagerSettings(existingGiveawaysObj.seasonalManager)
        : undefined;
  const avatarPresetsPayload =
    params.shopSettings.avatarPresets !== undefined
      ? sanitizeAvatarPresets(params.shopSettings.avatarPresets)
      : Array.isArray(existingSupportObj.avatarPresetsFallback)
        ? sanitizeAvatarPresets(existingSupportObj.avatarPresetsFallback)
        : Array.isArray(existingGiveawaysObj.avatarPresets)
          ? sanitizeAvatarPresets(existingGiveawaysObj.avatarPresets)
          : undefined;
  const referralSettingsPayload = params.shopSettings.referralSettings
    ? sanitizeReferralSettings(params.shopSettings.referralSettings)
    : existingSupportObj.referralSettingsFallback
      ? sanitizeReferralSettings(existingSupportObj.referralSettingsFallback)
      : existingGiveawaysObj.referralSettings
        ? sanitizeReferralSettings(existingGiveawaysObj.referralSettings)
        : undefined;
  const gamesHubSettingsPayload = params.shopSettings.gamesHubSettings
    ? sanitizeGamesHubSettings(params.shopSettings.gamesHubSettings)
    : existingSupportObj.gamesHubSettingsFallback
      ? sanitizeGamesHubSettings(existingSupportObj.gamesHubSettingsFallback)
      : existingGiveawaysObj.gamesHubSettings
        ? sanitizeGamesHubSettings(existingGiveawaysObj.gamesHubSettings)
        : undefined;

  const giveawaysPayload =
    mainBannerPayload !== undefined ||
    newsEventsPayload !== undefined ||
    seasonalManagerPayload !== undefined ||
    avatarPresetsPayload !== undefined ||
    referralSettingsPayload !== undefined ||
    gamesHubSettingsPayload !== undefined
      ? {
          ...existingGiveawaysObj,
          ...(mainBannerPayload !== undefined ? { mainBanner: mainBannerPayload } : {}),
          ...(newsEventsPayload !== undefined ? { newsEvents: newsEventsPayload } : {}),
          ...(seasonalManagerPayload !== undefined
            ? { seasonalManager: seasonalManagerPayload }
            : {}),
          ...(avatarPresetsPayload !== undefined
            ? { avatarPresets: avatarPresetsPayload }
            : {}),
          ...(referralSettingsPayload !== undefined
            ? { referralSettings: referralSettingsPayload }
            : {}),
          ...(gamesHubSettingsPayload !== undefined
            ? { gamesHubSettings: gamesHubSettingsPayload }
            : {}),
        }
      : undefined;

  const supportWithFallback: Record<string, unknown> = {
    ...(existingSupportObj.vipClaimsFallback !== undefined
      ? { vipClaimsFallback: existingSupportObj.vipClaimsFallback }
      : {}),
    ...(existingSupportObj.spinUsageByDay !== undefined
      ? { spinUsageByDay: existingSupportObj.spinUsageByDay }
      : {}),
    ...(existingSupportObj.referralsFallback !== undefined
      ? { referralsFallback: existingSupportObj.referralsFallback }
      : {}),
    ...(params.shopSettings.supportContact || {}),
    ...(vipPayload ? { vipLevelsFallback: vipPayload } : {}),
    ...(spinWheelPayload ? { spinWheelFallback: spinWheelPayload } : {}),
    ...(mainBannerPayload !== undefined ? { mainBannerFallback: mainBannerPayload } : {}),
    ...(newsEventsPayload !== undefined ? { newsEventsFallback: newsEventsPayload } : {}),
    ...(seasonalManagerPayload !== undefined
      ? { seasonalManagerFallback: seasonalManagerPayload }
      : {}),
    ...(avatarPresetsPayload !== undefined
      ? { avatarPresetsFallback: avatarPresetsPayload }
      : {}),
    ...(referralSettingsPayload !== undefined
      ? { referralSettingsFallback: referralSettingsPayload }
      : {}),
    ...(gamesHubSettingsPayload !== undefined
      ? { gamesHubSettingsFallback: gamesHubSettingsPayload }
      : {}),
  };

  const fullPayload = {
    ...basePayload,
    support_contact: supportWithFallback,
    ...(giveawaysPayload ? { giveaways: giveawaysPayload } : {}),
    ...(vipPayload ? { vip_levels: vipPayload } : {}),
    ...(spinWheelPayload ? { spin_wheel: spinWheelPayload } : {}),
  };

  const sbClient = supabase;
  let { error } = await retryOnTransientError(
    async () =>
      sbClient.from('shop_settings').upsert(fullPayload, {
        onConflict: 'id',
      }),
    {
      maxRetries: 2,
      retryDelayMs: 1500,
      shouldRetryResult: (res) =>
        Boolean(res.error && isTransientFetchFailure(res.error.message)),
    },
  );

  if (
    error &&
    (error.message?.includes('spin_wheel') ||
      error.message?.includes('vip_levels') ||
      error.message?.includes('giveaways'))
  ) {
    const {
      spin_wheel: _omitSpin,
      vip_levels: _omitVip,
      giveaways: _omitGiveaways,
      ...compatPayload
    } = fullPayload;
    const retryCompat = await retryOnTransientError(
      async () =>
        sbClient
          .from('shop_settings')
          .upsert(compatPayload, { onConflict: 'id' }),
      {
        maxRetries: 2,
        retryDelayMs: 1500,
        shouldRetryResult: (res) =>
          Boolean(res.error && isTransientFetchFailure(res.error.message)),
      },
    );
    error = retryCompat.error;
  }

  if (error) {
    if (error.message?.includes('support_contact')) {
      const retry = await retryOnTransientError(
        async () =>
          sbClient
            .from('shop_settings')
            .upsert(basePayload, { onConflict: 'id' }),
        {
          maxRetries: 2,
          retryDelayMs: 1500,
          shouldRetryResult: (res) =>
            Boolean(res.error && isTransientFetchFailure(res.error.message)),
        },
      );
      if (retry.error) throw retry.error;
      invalidateShopSettingsCache();
      return;
    }
    throw error;
  }
  invalidateShopSettingsCache();
}

let cachedOrderRpcStrategy: 'full19' | 'legacy15' | 'direct' | null = null;
let cachedOrderInsertCols: 'full' | 'base' | null = null;

function isRpcSignatureOrMissingError(message: string | undefined): boolean {
  const m = (message || '').toLowerCase();
  return (
    m.includes('function') ||
    m.includes('signature') ||
    m.includes('could not find') ||
    m.includes('does not exist') ||
    m.includes('schema cache') ||
    m.includes('42883') ||
    m.includes('pgrst202')
  );
}

async function persistOrderPlayerNameBestEffort(
  orderId: string,
  playerName: string | undefined,
): Promise<void> {
  if (!supabase || !playerName) return;
  try {
    const res = await supabase
      .from('orders')
      .update({ player_name: playerName })
      .eq('id', orderId);
    if (res.error && res.error.message?.toLowerCase().includes('player_name')) {
      await supabase
        .from('orders')
        .update({ receipt_url: `ign:${encodeURIComponent(playerName)}` })
        .eq('id', orderId);
    }
  } catch {
    // Non-fatal; server notify-order handler also persists playerName via service role
  }
}

export async function createCloudOrder(params: {
  id: string;
  user: UserAccount | null;
  gameId: string;
  gameTitle: string;
  serverRegion: ServerRegion;
  packageId: string;
  packageName: string;
  quantity: number;
  unitPriceMmk: number;
  originalPriceMmk?: number;
  discountPercent?: number;
  discountAmountMmk?: number;
  vipLevelName?: string;
  totalPriceMmk: number;
  gameUserId: string;
  gameServerId?: string;
  playerName?: string;
}): Promise<OrderRecord> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured');
  }

  const cleanPlayerName = params.playerName?.trim() || undefined;
  // Ban check is enforced atomically inside place_order_atomic; only run pre-flight check on direct insert fallback.

  const normalizedUserPhone = normalizePhone(params.user?.phone || '') || params.user?.phone || null;
  const normalizedUserEmail =
    typeof params.user?.email === 'string' && params.user.email.trim()
      ? params.user.email.trim().toLowerCase()
      : null;
  const resolvedUserId =
    params.user?.userId || (normalizedUserPhone ? deriveUserIdFromPhone(normalizedUserPhone) : null);

  const sbClient = supabase;
  const mapCreatedOrder = (row: DbOrderRow): OrderRecord => {
    const mapped = mapOrderRowToRecord(row);
    if (cleanPlayerName && !mapped.playerName) {
      void persistOrderPlayerNameBestEffort(mapped.id, cleanPlayerName);
    }
    return {
      ...mapped,
      playerName: mapped.playerName ?? cleanPlayerName,
      originalPriceMmk: mapped.originalPriceMmk ?? params.originalPriceMmk,
      discountPercent: mapped.discountPercent ?? params.discountPercent,
      discountAmountMmk: mapped.discountAmountMmk ?? params.discountAmountMmk,
      vipLevelName: mapped.vipLevelName ?? params.vipLevelName,
    };
  };

  const isDuplicateOrderError = (
    err: { code?: string; message?: string } | null | undefined,
  ): boolean => {
    if (!err) return false;
    if (err.code === '23505') return true;
    const msg = (err.message || '').toLowerCase();
    return msg.includes('duplicate key') || msg.includes('unique constraint');
  };

  const recoverExistingOrderById = async (): Promise<OrderRecord | null> => {
    try {
      const existing = await sbClient
        .from('orders')
        .select('*')
        .eq('id', params.id)
        .maybeSingle();
      if (!existing.error && existing.data) {
        return mapCreatedOrder(existing.data as DbOrderRow);
      }
    } catch {
      // Ignore recovery lookup error
    }
    return null;
  };

  let strategy = cachedOrderRpcStrategy || 'full19';

  if (strategy === 'full19') {
    const rpcRes = await retryOnTransientError(
      async () =>
        sbClient.rpc('place_order_atomic', {
          p_id: params.id,
          p_user_id: resolvedUserId,
          p_user_name: params.user?.name || null,
          p_user_phone: normalizedUserPhone,
          p_user_email: normalizedUserEmail,
          p_game_id: params.gameId,
          p_game_title: params.gameTitle,
          p_pack_id: params.packageId,
          p_pack_name: params.packageName,
          p_server_region: params.serverRegion,
          p_game_id_value: params.gameUserId,
          p_server_id_value: params.gameServerId || null,
          p_quantity: params.quantity,
          p_unit_amount: params.unitPriceMmk,
          p_total_amount: params.totalPriceMmk,
          p_original_amount: params.originalPriceMmk ?? null,
          p_discount_percent: params.discountPercent ?? 0,
          p_discount_amount: params.discountAmountMmk ?? 0,
          p_vip_level: params.vipLevelName ?? null,
        }),
      {
        maxRetries: 1,
        retryDelayMs: 400,
        shouldRetryResult: (res) =>
          Boolean(res.error && isTransientFetchFailure(res.error.message)),
      },
    );

    if (!rpcRes.error && rpcRes.data) {
      cachedOrderRpcStrategy = 'full19';
      return mapCreatedOrder(rpcRes.data as DbOrderRow);
    }

    if (isDuplicateOrderError(rpcRes.error)) {
      const existing = await recoverExistingOrderById();
      if (existing) {
        cachedOrderRpcStrategy = 'full19';
        return existing;
      }
    }

    const bannedReason = extractBannedReasonFromError(rpcRes.error?.message);
    if (bannedReason) {
      throw new Error(formatAccountBannedMessage(bannedReason));
    }

    if (rpcRes.error?.message?.toLowerCase().includes('insufficient wallet balance')) {
      throw new Error('Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။');
    }

    if (isRpcSignatureOrMissingError(rpcRes.error?.message)) {
      strategy = 'legacy15';
    } else {
      strategy = 'direct';
    }
  }

  if (strategy === 'legacy15') {
    const rpcRes = await retryOnTransientError(
      async () =>
        sbClient.rpc('place_order_atomic', {
          p_id: params.id,
          p_user_id: resolvedUserId,
          p_user_name: params.user?.name || null,
          p_user_phone: normalizedUserPhone,
          p_user_email: normalizedUserEmail,
          p_game_id: params.gameId,
          p_game_title: params.gameTitle,
          p_pack_id: params.packageId,
          p_pack_name: params.packageName,
          p_server_region: params.serverRegion,
          p_game_id_value: params.gameUserId,
          p_server_id_value: params.gameServerId || null,
          p_quantity: params.quantity,
          p_unit_amount: params.unitPriceMmk,
          p_total_amount: params.totalPriceMmk,
        }),
      {
        maxRetries: 1,
        retryDelayMs: 400,
        shouldRetryResult: (res) =>
          Boolean(res.error && isTransientFetchFailure(res.error.message)),
      },
    );

    if (!rpcRes.error && rpcRes.data) {
      cachedOrderRpcStrategy = 'legacy15';
      return mapCreatedOrder(rpcRes.data as DbOrderRow);
    }

    if (isDuplicateOrderError(rpcRes.error)) {
      const existing = await recoverExistingOrderById();
      if (existing) {
        cachedOrderRpcStrategy = 'legacy15';
        return existing;
      }
    }

    const bannedReasonLegacy = extractBannedReasonFromError(rpcRes.error?.message);
    if (bannedReasonLegacy) {
      throw new Error(formatAccountBannedMessage(bannedReasonLegacy));
    }

    if (rpcRes.error?.message?.toLowerCase().includes('insufficient wallet balance')) {
      throw new Error('Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။');
    }

    strategy = 'direct';
  }

  // Fallback if SQL RPC hasn't been installed yet: direct insert using sequence default
  const activeBan = await checkCloudBanStatus(params.user);
  if (activeBan) {
    throw new Error(formatAccountBannedMessage(activeBan.reason));
  }

  const baseInsert = {
    id: params.id,
    user_id: resolvedUserId,
    user_name: params.user?.name || null,
    user_phone: normalizedUserPhone,
    user_email: normalizedUserEmail,
    game_id: params.gameId,
    game_title: params.gameTitle,
    pack_id: params.packageId,
    pack_name: params.packageName,
    server_region: params.serverRegion,
    game_id_value: params.gameUserId,
    server_id_value: params.gameServerId || null,
    quantity: params.quantity,
    unit_amount: params.unitPriceMmk,
    total_amount: params.totalPriceMmk,
    status: 'စစ်ဆေးဆဲ',
  };

  const fullInsert = {
    ...baseInsert,
    ...(params.originalPriceMmk !== undefined ? { original_amount: params.originalPriceMmk } : {}),
    ...(params.discountPercent ? { discount_percent: params.discountPercent } : {}),
    ...(params.discountAmountMmk ? { discount_amount: params.discountAmountMmk } : {}),
    ...(params.vipLevelName ? { vip_level: params.vipLevelName } : {}),
  };

  let { data: inserted, error: insertErr } = await retryOnTransientError(
    async () =>
      sbClient
        .from('orders')
        .insert(cachedOrderInsertCols === 'base' ? baseInsert : fullInsert)
        .select()
        .single(),
    {
      maxRetries: 1,
      retryDelayMs: 400,
      shouldRetryResult: (res) =>
        Boolean(res.error && isTransientFetchFailure(res.error.message)),
    },
  );

  if (
    insertErr &&
    cachedOrderInsertCols !== 'base' &&
    (insertErr.message?.includes('original_amount') ||
      insertErr.message?.includes('discount_percent') ||
      insertErr.message?.includes('vip_level'))
  ) {
    cachedOrderInsertCols = 'base';
    const retry = await retryOnTransientError(
      async () => sbClient.from('orders').insert(baseInsert).select().single(),
      {
        maxRetries: 1,
        retryDelayMs: 400,
        shouldRetryResult: (res) =>
          Boolean(res.error && isTransientFetchFailure(res.error.message)),
      },
    );
    inserted = retry.data;
    insertErr = retry.error;
  } else if (!insertErr && cachedOrderInsertCols === null) {
    cachedOrderInsertCols = 'full';
  }

  if (insertErr && (insertErr.code === '42501' || insertErr.message?.toLowerCase().includes('row-level security'))) {
    // Retry insert without .select() in case customer SELECT RLS rejects unauthenticated/sessionless readback
    const { error: insertOnlyErr } = await retryOnTransientError(
      async () =>
        sbClient
          .from('orders')
          .insert(cachedOrderInsertCols === 'base' ? baseInsert : fullInsert),
      {
        maxRetries: 1,
        retryDelayMs: 400,
        shouldRetryResult: (res) =>
          Boolean(res.error && isTransientFetchFailure(res.error.message)),
      },
    );
    if (!insertOnlyErr) {
      const nowIso = new Date().toISOString();
      inserted = {
        ...fullInsert,
        order_code: `#${params.id.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase() || 'NEW'}`,
        admin_note: null,
        created_at: nowIso,
      };
      insertErr = null;
    } else {
      insertErr = insertOnlyErr;
    }
  }

  if (insertErr && isDuplicateOrderError(insertErr)) {
    const existing = await recoverExistingOrderById();
    if (existing) {
      cachedOrderRpcStrategy = 'direct';
      return existing;
    }
  }

  if (insertErr) {
    const detail = [insertErr.message, insertErr.details, insertErr.hint]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join(' · ');
    throw new Error(`Database Error (orders): ${detail || 'Insert failed'}`);
  }

  cachedOrderRpcStrategy = 'direct';

  if (params.user?.userId) {
    try {
      const { data: userRow } = await supabase
        .from('users_activity')
        .select('wallet_balance')
        .eq('user_id', params.user.userId)
        .maybeSingle();

      if (userRow) {
        const nextBal = Math.max(
          0,
          (Number((userRow as { wallet_balance: number }).wallet_balance) || 0) -
            params.totalPriceMmk,
        );
        await supabase
          .from('users_activity')
          .update({ wallet_balance: nextBal })
          .eq('user_id', params.user.userId);
      }
    } catch {
      // Non-fatal if users_activity is restricted by RLS
    }
  }

  const mapped = mapOrderRowToRecord(inserted as DbOrderRow);
  if (cleanPlayerName && !mapped.playerName) {
    void persistOrderPlayerNameBestEffort(mapped.id, cleanPlayerName);
  }
  return {
    ...mapped,
    playerName: mapped.playerName ?? cleanPlayerName,
    originalPriceMmk: mapped.originalPriceMmk ?? params.originalPriceMmk,
    discountPercent: mapped.discountPercent ?? params.discountPercent,
    discountAmountMmk: mapped.discountAmountMmk ?? params.discountAmountMmk,
    vipLevelName: mapped.vipLevelName ?? params.vipLevelName,
  };
}

let cachedRechargeRpcMissing = false;

export async function createCloudRecharge(params: {
  id: string;
  user: UserAccount | null;
  amountMmk: number;
  provider: string;
  accountNumber: string;
  receiptFile?: File;
  precompressedBlob?: Blob;
  precompressedBlobPromise?: Promise<Blob>;
  receiptName?: string;
}): Promise<RechargeRecord> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured');
  }

  const cleanAmount = Math.round(Number(params.amountMmk));
  if (!Number.isFinite(cleanAmount) || cleanAmount < 1000 || cleanAmount > 50_000_000) {
    throw new Error('ငွေပမာဏကို 1,000 MMK မှ 50,000,000 MMK အတွင်း မှန်ကန်စွာ ထည့်သွင်းပါ။');
  }
  const cleanProvider = (params.provider || '').trim();
  if (!/kbz|kpay|\bkp\b|wave|\bwv\b/i.test(cleanProvider)) {
    throw new Error('KBZPay သို့မဟုတ် WavePay ငွေပေးချေမှု နည်းလမ်းကိုသာ ရွေးချယ်ပါ။');
  }
  const cleanAccountNumber = (params.accountNumber || '').trim();
  if (cleanAccountNumber.replace(/[^0-9]/g, '').length < 6) {
    throw new Error('ဖုန်းနံပါတ် / အကောင့်နံပါတ် မပြည့်စုံပါ။');
  }
  if (!params.receiptFile && !params.precompressedBlob && !params.precompressedBlobPromise) {
    throw new Error('ငွေလွှဲပြေစာ Screenshot ပုံကို Upload တင်ပေးပါ။');
  }

  const resolvedReceiptName =
    params.receiptName || params.receiptFile?.name || null;

  const uploadTask = async (): Promise<string | null> => {
    if (!params.precompressedBlob && !params.precompressedBlobPromise && !params.receiptFile) {
      return null;
    }
    try {
      let blobToUpload: Blob | null = params.precompressedBlob ?? null;
      if (!blobToUpload && params.precompressedBlobPromise) {
        try {
          blobToUpload = await params.precompressedBlobPromise;
        } catch {
          blobToUpload = params.receiptFile ?? null;
        }
      }
      if (!blobToUpload && params.receiptFile) {
        blobToUpload = await compressImageToBlob(params.receiptFile, 840);
      }
      if (blobToUpload) {
        const uploaded = await uploadReceiptToStorage(blobToUpload, {
          folder: 'slips',
          fileName: resolvedReceiptName || 'receipt.jpg',
        });
        return uploaded.publicUrl;
      }
      return null;
    } catch (uploadErr) {
      const reason =
        uploadErr instanceof Error && uploadErr.message
          ? uploadErr.message
          : 'Receipt upload failed';
      throw new Error(`ပြေစာပုံ Upload မအောင်မြင်ပါ (${reason})။ PNG/JPG ပုံဖြင့် ပြန်စမ်းပါ။`);
    }
  };

  // Run ban check and receipt compression/upload in parallel to eliminate sequential round-trip delay
  const [activeBan, receiptUrl] = await Promise.all([
    checkCloudBanStatus(params.user),
    uploadTask(),
  ]);
  if (activeBan) {
    throw new Error(formatAccountBannedMessage(activeBan.reason));
  }

  const normalizedUserPhone = normalizePhone(params.user?.phone || '') || params.user?.phone || null;
  const normalizedUserEmail =
    typeof params.user?.email === 'string' && params.user.email.trim()
      ? params.user.email.trim().toLowerCase()
      : null;
  const resolvedUserId =
    params.user?.userId || (normalizedUserPhone ? deriveUserIdFromPhone(normalizedUserPhone) : null);

  const sbClient = supabase;
  const isDuplicateError = (err: { code?: string; message?: string } | null | undefined) =>
    Boolean(
      err &&
        (err.code === '23505' || /duplicate key|already exists/i.test(err.message || '')),
    );

  // 1. Primary path: SECURITY DEFINER RPC submit_recharge_request (bypasses RLS insert+select edge cases safely)
  if (!cachedRechargeRpcMissing) {
    const rpcRes = await retryOnTransientError(
      async () =>
        sbClient.rpc('submit_recharge_request', {
          p_id: params.id,
          p_user_id: resolvedUserId,
          p_user_name: params.user?.name || null,
          p_user_phone: normalizedUserPhone,
          p_user_email: normalizedUserEmail,
          p_payment_method: cleanProvider,
          p_account_number: cleanAccountNumber,
          p_amount: cleanAmount,
          p_receipt_url: receiptUrl,
          p_receipt_name: resolvedReceiptName,
        }),
      {
        maxRetries: 1,
        retryDelayMs: 400,
        shouldRetryResult: (res) =>
          Boolean(res.error && isTransientFetchFailure(res.error.message)),
      },
    );

    if (!rpcRes.error && rpcRes.data) {
      return mapRechargeRowToRecord(rpcRes.data as DbRechargeRow);
    }

    if (isDuplicateError(rpcRes.error)) {
      const { data: existingDup } = await sbClient
        .from('recharges')
        .select('*')
        .eq('id', params.id)
        .maybeSingle();
      if (existingDup) {
        return mapRechargeRowToRecord(existingDup as DbRechargeRow);
      }
      const nowIso = new Date().toISOString();
      return {
        id: params.id,
        rechargeNo: `RC-${params.id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'NEW'}`,
        userId: params.user?.userId,
        userName: params.user?.name,
        userPhone: params.user?.phone,
        userEmail: params.user?.email,
        amountMmk: cleanAmount,
        provider: cleanProvider,
        accountNumber: cleanAccountNumber,
        screenshotPreview: sanitizeMediaUrl(receiptUrl || undefined),
        screenshotName: resolvedReceiptName || undefined,
        status: 'စစ်ဆေးဆဲ',
        createdAt: formatDbTimestamp(nowIso),
        createdAtIso: nowIso,
      };
    }

    const bannedReason = extractBannedReasonFromError(rpcRes.error?.message);
    if (bannedReason) {
      throw new Error(formatAccountBannedMessage(bannedReason));
    }

    if (rpcRes.error && !isRpcSignatureOrMissingError(rpcRes.error.message)) {
      const detail = [rpcRes.error.message, rpcRes.error.details, rpcRes.error.hint]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .join(' · ');
      throw new Error(`Database Error (recharges): ${detail || 'Submit failed'}`);
    }

    if (rpcRes.error && isRpcSignatureOrMissingError(rpcRes.error.message)) {
      cachedRechargeRpcMissing = true;
    }
  }

  // 2. Fallback direct insert (and insert without .select() if SELECT RLS denies readback)
  const insertPayload = {
    id: params.id,
    user_id: resolvedUserId,
    user_name: params.user?.name || null,
    user_phone: normalizedUserPhone,
    user_email: normalizedUserEmail,
    payment_method: cleanProvider,
    account_number: cleanAccountNumber,
    amount: cleanAmount,
    receipt_url: receiptUrl,
    receipt_name: resolvedReceiptName,
    status: 'စစ်ဆေးဆဲ',
  };

  const { data: inserted, error } = await retryOnTransientError(
    async () =>
      sbClient
        .from('recharges')
        .insert(insertPayload)
        .select()
        .single(),
    {
      maxRetries: 1,
      retryDelayMs: 400,
      shouldRetryResult: (res) =>
        Boolean(res.error && isTransientFetchFailure(res.error.message)),
    },
  );

  if (!error && inserted) {
    return mapRechargeRowToRecord(inserted as DbRechargeRow);
  }

  if (isDuplicateError(error)) {
    const { data: existingDup } = await sbClient
      .from('recharges')
      .select('*')
      .eq('id', params.id)
      .maybeSingle();
    if (existingDup) {
      return mapRechargeRowToRecord(existingDup as DbRechargeRow);
    }
    const nowIso = new Date().toISOString();
    return {
      id: params.id,
      rechargeNo: `RC-${params.id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'NEW'}`,
      userId: params.user?.userId,
      userName: params.user?.name,
      userPhone: params.user?.phone,
      userEmail: params.user?.email,
      amountMmk: cleanAmount,
      provider: cleanProvider,
      accountNumber: cleanAccountNumber,
      screenshotPreview: sanitizeMediaUrl(receiptUrl || undefined),
      screenshotName: resolvedReceiptName || undefined,
      status: 'စစ်ဆေးဆဲ',
      createdAt: formatDbTimestamp(nowIso),
      createdAtIso: nowIso,
    };
  }

  if (
    error &&
    (error.code === '42501' || error.message?.toLowerCase().includes('row-level security'))
  ) {
    const { error: insertOnlyErr } = await retryOnTransientError(
      async () =>
        sbClient
          .from('recharges')
          .insert(insertPayload),
      {
        maxRetries: 1,
        retryDelayMs: 400,
        shouldRetryResult: (res) =>
          Boolean(res.error && isTransientFetchFailure(res.error.message)),
      },
    );

    if (!insertOnlyErr || isDuplicateError(insertOnlyErr)) {
      const nowIso = new Date().toISOString();
      return {
        id: params.id,
        rechargeNo: `RC-${params.id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'NEW'}`,
        userId: params.user?.userId,
        userName: params.user?.name,
        userPhone: params.user?.phone,
        userEmail: params.user?.email,
        amountMmk: cleanAmount,
        provider: cleanProvider,
        accountNumber: cleanAccountNumber,
        screenshotPreview: sanitizeMediaUrl(receiptUrl || undefined),
        screenshotName: resolvedReceiptName || undefined,
        status: 'စစ်ဆေးဆဲ',
        createdAt: formatDbTimestamp(nowIso),
        createdAtIso: nowIso,
      };
    }

    const detail = [insertOnlyErr.message, insertOnlyErr.details, insertOnlyErr.hint]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join(' · ');
    throw new Error(`Database Error (recharges): ${detail || 'RLS policy blocked insert'}`);
  }

  const detail = [error?.message, error?.details, error?.hint]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' · ');
  throw new Error(`Database Error (recharges): ${detail || 'Insert failed'}`);
}

export interface TelegramRechargePayload {
  id: string;
  recharge_code?: string;
  user_id?: string | null;
  user_name?: string | null;
  user_phone?: string | null;
  user_email?: string | null;
  payment_method: string;
  account_number: string;
  amount: number;
  receipt_url?: string | null;
  receipt_name?: string | null;
  status?: string;
  created_at?: string;
}

export interface TelegramNotifyResult {
  ok: boolean;
  error?: string;
  warning?: string;
  fallbackToText?: boolean;
  skipped?: boolean;
}

export async function notifyTelegramRecharge(
  payload: TelegramRechargePayload,
): Promise<TelegramNotifyResult> {
  if (!payload?.id) {
    return { ok: false, error: 'Missing recharge ID' };
  }
  try {
    const res = await fetchWithAutoRetry(
      '/api/telegram/notify-recharge',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rechargeId: payload.id,
          id: payload.id,
          recharge_code: payload.recharge_code,
          user_id: payload.user_id ?? null,
          user_name: payload.user_name ?? null,
          user_phone: payload.user_phone ?? null,
          user_email: payload.user_email ?? null,
          payment_method: payload.payment_method,
          account_number: payload.account_number,
          amount: payload.amount,
          receipt_url: payload.receipt_url ?? null,
          receipt_name: payload.receipt_name ?? null,
          status: payload.status ?? 'စစ်ဆေးဆဲ',
          created_at: payload.created_at ?? new Date().toISOString(),
        }),
      },
      { maxRetries: 2, retryDelayMs: 1500 },
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      reason?: string;
      warning?: string;
      fallbackToText?: boolean;
      skipped?: boolean;
    };

    if (!res.ok || !data.ok) {
      const errMsg = data.error || data.reason || `Telegram API HTTP ${res.status}`;
      if (!data.skipped && res.status !== 403) {
        captureAppError({
          source: 'api',
          action: 'Recharge Telegram Notification',
          message: errMsg,
          endpoint: '/api/telegram/notify-recharge',
          details: `HTTP Status: ${res.status}`,
        });
      }
      return {
        ok: false,
        skipped: data.skipped,
        error: errMsg,
      };
    }

    return {
      ok: true,
      fallbackToText: data.fallbackToText,
      warning: data.warning,
    };
  } catch (err) {
    captureAppError({
      source: 'api',
      action: 'Recharge Telegram Notification',
      error: err,
      endpoint: '/api/telegram/notify-recharge',
    });
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Failed to connect to Telegram notification endpoint',
    };
  }
}

export interface TelegramOrderPayload {
  id: string;
  order_code?: string;
  user_id?: string | null;
  user_name?: string | null;
  user_phone?: string | null;
  user_email?: string | null;
  game_id: string;
  game_title: string;
  pack_id: string;
  pack_name: string;
  server_region: string;
  game_id_value: string;
  server_id_value?: string | null;
  player_name?: string | null;
  input_mode?: GameInputMode | null;
  id_label?: string | null;
  server_id_label?: string | null;
  quantity: number;
  unit_amount: number;
  original_amount?: number | null;
  discount_percent?: number | null;
  discount_amount?: number | null;
  vip_level?: string | null;
  total_amount: number;
  status?: string;
  created_at?: string;
}

export async function notifyTelegramOrder(
  payload: TelegramOrderPayload,
): Promise<TelegramNotifyResult> {
  if (!payload?.id) {
    return { ok: false, error: 'Missing order ID' };
  }
  try {
    const res = await fetchWithAutoRetry(
      '/api/telegram/notify-order',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: payload.id,
          id: payload.id,
          order_code: payload.order_code,
          user_id: payload.user_id ?? null,
          user_name: payload.user_name ?? null,
          user_phone: payload.user_phone ?? null,
          user_email: payload.user_email ?? null,
          game_id: payload.game_id,
          game_title: payload.game_title,
          pack_id: payload.pack_id,
          pack_name: payload.pack_name,
          server_region: payload.server_region,
          game_id_value: payload.game_id_value,
          server_id_value: payload.server_id_value ?? null,
          player_name: payload.player_name ?? null,
          input_mode: payload.input_mode ?? null,
          id_label: payload.id_label ?? null,
          server_id_label: payload.server_id_label ?? null,
          quantity: payload.quantity,
          unit_amount: payload.unit_amount,
          original_amount: payload.original_amount ?? null,
          discount_percent: payload.discount_percent ?? 0,
          discount_amount: payload.discount_amount ?? 0,
          vip_level: payload.vip_level ?? null,
          total_amount: payload.total_amount,
          status: payload.status ?? 'စစ်ဆေးဆဲ',
          created_at: payload.created_at ?? new Date().toISOString(),
        }),
      },
      { maxRetries: 2, retryDelayMs: 1500 },
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      reason?: string;
      skipped?: boolean;
    };

    if (!res.ok || !data.ok) {
      const errMsg = data.error || data.reason || `Telegram API HTTP ${res.status}`;
      if (!data.skipped && res.status !== 403) {
        captureAppError({
          source: 'api',
          action: 'Order Telegram Notification',
          message: errMsg,
          endpoint: '/api/telegram/notify-order',
          details: `HTTP Status: ${res.status}`,
        });
      }
      return {
        ok: false,
        skipped: data.skipped,
        error: errMsg,
      };
    }

    return { ok: true };
  } catch (err) {
    captureAppError({
      source: 'api',
      action: 'Order Telegram Notification',
      error: err,
      endpoint: '/api/telegram/notify-order',
    });
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Failed to connect to Telegram order notification endpoint',
    };
  }
}

export async function approveCloudRecharge(
  rechargeId: string,
): Promise<RechargeRecord | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const sbClient = supabase;

  const rpcRes = await retryOnTransientError(
    async () =>
      sbClient.rpc('admin_approve_recharge_atomic', {
        p_recharge_id: rechargeId,
      }),
    {
      maxRetries: 2,
      retryDelayMs: 1500,
      shouldRetryResult: (res) =>
        Boolean(res.error && isTransientFetchFailure(res.error.message)),
    },
  );

  if (!rpcRes.error && rpcRes.data) {
    return mapRechargeRowToRecord(rpcRes.data as DbRechargeRow);
  }

  // Fallback guarded transition if SQL RPC isn't present
  const nowIso = new Date().toISOString();
  let { data: updated, error } = await retryOnTransientError(
    async () =>
      sbClient
        .from('recharges')
        .update({ status: 'အတည်ပြုပြီး', reviewed_at: nowIso })
        .eq('id', rechargeId)
        .eq('status', 'စစ်ဆေးဆဲ')
        .select()
        .maybeSingle(),
    {
      maxRetries: 2,
      retryDelayMs: 1500,
      shouldRetryResult: (res) =>
        Boolean(res.error && isTransientFetchFailure(res.error.message)),
    },
  );

  if (error && error.message?.includes('reviewed_at')) {
    const retry = await retryOnTransientError(
      async () =>
        sbClient
          .from('recharges')
          .update({ status: 'အတည်ပြုပြီး' })
          .eq('id', rechargeId)
          .eq('status', 'စစ်ဆေးဆဲ')
          .select()
          .maybeSingle(),
      {
        maxRetries: 2,
        retryDelayMs: 1500,
        shouldRetryResult: (res) =>
          Boolean(res.error && isTransientFetchFailure(res.error.message)),
      },
    );
    updated = retry.data;
    error = retry.error;
  }

  if (error) throw error;
  if (!updated) return null;
  const row = updated as DbRechargeRow;

  if (row.user_id) {
    try {
      const { data: userRow } = await sbClient
        .from('users_activity')
        .select('wallet_balance')
        .eq('user_id', row.user_id)
        .maybeSingle();

      if (userRow) {
        const nextBal =
          (Number((userRow as { wallet_balance: number }).wallet_balance) || 0) +
          (Number(row.amount) || 0);
        await sbClient
          .from('users_activity')
          .update({ wallet_balance: nextBal })
          .eq('user_id', row.user_id);
      }
    } catch {
      // Non-fatal if users_activity is restricted by RLS
    }
  }

  return mapRechargeRowToRecord(row);
}

export async function rejectCloudRecharge(
  rechargeId: string,
  adminNote: string,
): Promise<RechargeRecord | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const sbClient = supabase;

  const rpcRes = await retryOnTransientError(
    async () =>
      sbClient.rpc('admin_reject_recharge_atomic', {
        p_recharge_id: rechargeId,
        p_admin_note: adminNote,
      }),
    {
      maxRetries: 2,
      retryDelayMs: 1500,
      shouldRetryResult: (res) =>
        Boolean(res.error && isTransientFetchFailure(res.error.message)),
    },
  );

  if (!rpcRes.error && rpcRes.data) {
    return mapRechargeRowToRecord(rpcRes.data as DbRechargeRow);
  }

  const { data: updated, error } = await retryOnTransientError(
    async () =>
      sbClient
        .from('recharges')
        .update({
          status: 'ပယ်ဖျက်ပြီး',
          admin_note: adminNote,
        })
        .eq('id', rechargeId)
        .in('status', ['စစ်ဆေးဆဲ', 'pending'])
        .select()
        .maybeSingle(),
    {
      maxRetries: 2,
      retryDelayMs: 1500,
      shouldRetryResult: (res) =>
        Boolean(res.error && isTransientFetchFailure(res.error.message)),
    },
  );

  if (error) throw error;
  return updated ? mapRechargeRowToRecord(updated as DbRechargeRow) : null;
}

export async function approveCloudOrder(
  orderId: string,
): Promise<OrderRecord | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const sbClient = supabase;

  const rpcRes = await retryOnTransientError(
    async () =>
      sbClient.rpc('admin_approve_order_atomic', {
        p_order_id: orderId,
      }),
    {
      maxRetries: 2,
      retryDelayMs: 1500,
      shouldRetryResult: (res) =>
        Boolean(res.error && isTransientFetchFailure(res.error.message)),
    },
  );

  if (!rpcRes.error && rpcRes.data) {
    return mapOrderRowToRecord(rpcRes.data as DbOrderRow);
  }

  const { data: updated, error } = await retryOnTransientError(
    async () =>
      sbClient
        .from('orders')
        .update({ status: 'အတည်ပြုပြီး', reviewed_by: 'admin_panel' })
        .eq('id', orderId)
        .in('status', ['စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'pending', 'processing'])
        .select()
        .maybeSingle(),
    {
      maxRetries: 2,
      retryDelayMs: 1500,
      shouldRetryResult: (res) =>
        Boolean(res.error && isTransientFetchFailure(res.error.message)),
    },
  );

  if (error) throw error;
  return updated ? mapOrderRowToRecord(updated as DbOrderRow) : null;
}

export async function rejectCloudOrder(
  orderId: string,
  adminNote: string,
): Promise<OrderRecord | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const sbClient = supabase;

  const rpcRes = await retryOnTransientError(
    async () =>
      sbClient.rpc('admin_reject_order_atomic', {
        p_order_id: orderId,
        p_admin_note: adminNote,
      }),
    {
      maxRetries: 2,
      retryDelayMs: 1500,
      shouldRetryResult: (res) =>
        Boolean(res.error && isTransientFetchFailure(res.error.message)),
    },
  );

  if (!rpcRes.error && rpcRes.data) {
    return mapOrderRowToRecord(rpcRes.data as DbOrderRow);
  }

  const { data: updated, error } = await retryOnTransientError(
    async () =>
      sbClient
        .from('orders')
        .update({
          status: 'ပယ်ဖျက်ပြီး',
          admin_note: adminNote,
          reviewed_by: 'admin_panel',
        })
        .eq('id', orderId)
        .in('status', ['စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'pending', 'processing'])
        .select()
        .maybeSingle(),
    {
      maxRetries: 2,
      retryDelayMs: 1500,
      shouldRetryResult: (res) =>
        Boolean(res.error && isTransientFetchFailure(res.error.message)),
    },
  );

  if (error) throw error;
  if (!updated) return null;
  const row = updated as DbOrderRow;

  if (row.user_id) {
    try {
      const { data: userRow } = await supabase
        .from('users_activity')
        .select('wallet_balance')
        .eq('user_id', row.user_id)
        .maybeSingle();

      if (userRow) {
        const nextBal =
          (Number((userRow as { wallet_balance: number }).wallet_balance) || 0) +
          (Number(row.total_amount) || 0);
        await supabase
          .from('users_activity')
          .update({ wallet_balance: nextBal })
          .eq('user_id', row.user_id);
      }
    } catch {
      // Non-fatal if users_activity is restricted by RLS
    }
  }

  return mapOrderRowToRecord(row);
}

async function updateFallbackClaimsInShopSettings(
  updater: (existing: VipClaimRecord[]) => VipClaimRecord[],
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    const { data } = await supabase
      .from('shop_settings')
      .select('support_contact')
      .eq('id', 'default')
      .maybeSingle();

    const currentSupport =
      data?.support_contact &&
      typeof data.support_contact === 'object' &&
      !Array.isArray(data.support_contact)
        ? (data.support_contact as Record<string, unknown>)
        : {};

    const existingList = Array.isArray(currentSupport.vipClaimsFallback)
      ? sanitizeVipClaims(currentSupport.vipClaimsFallback)
      : [];
    const nextList = updater(existingList);

    await supabase
      .from('shop_settings')
      .update({
        support_contact: {
          ...currentSupport,
          vipClaimsFallback: nextList,
        },
      })
      .eq('id', 'default');
  } catch {
    // Non-fatal fallback
  }
}

export async function claimCloudVipBonus(params: {
  user: UserAccount;
  tier: VipTier;
}): Promise<{
  claim: VipClaimRecord;
  bonusAmountMmk: number;
  walletBalance?: number;
}> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured');
  }

  const rpcRes = await supabase.rpc('claim_vip_bonus_atomic', {
    p_user_id: params.user.userId,
    p_user_name: params.user.name,
    p_user_phone: params.user.phone,
    p_user_email: params.user.email,
    p_tier_id: params.tier.id,
  });

  if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === 'object') {
    const payload = rpcRes.data as {
      claim?: DbVipClaimRow;
      bonus_amount?: number;
      wallet_balance?: number | null;
    };
    const claim = payload.claim
      ? mapVipClaimRowToRecord(payload.claim)
      : {
          id: `${params.user.userId}::${params.tier.id}`,
          userId: params.user.userId,
          userName: params.user.name,
          userPhone: params.user.phone,
          userEmail: params.user.email,
          tierId: params.tier.id,
          tierName: params.tier.name,
          bonusAmountMmk: Number(payload.bonus_amount) || Number(params.tier.bonusAmountMmk) || 0,
          claimedAt: formatDbTimestamp(new Date().toISOString()),
        };

    return {
      claim,
      bonusAmountMmk: claim.bonusAmountMmk,
      walletBalance:
        typeof payload.wallet_balance === 'number' ? payload.wallet_balance : undefined,
    };
  }

  const errMsg = rpcRes.error?.message || '';
  const bannedReason = extractBannedReasonFromError(errMsg);
  if (bannedReason) {
    throw new Error(formatAccountBannedMessage(bannedReason));
  }
  const errLower = errMsg.toLowerCase();
  if (errLower.includes('already claimed')) {
    throw new Error('ဒီ VIP Level Bonus ကို ရယူပြီးသား ဖြစ်ပါသည်။');
  }
  if (errLower.includes('not reached') || errLower.includes('threshold')) {
    throw new Error('Completed Order သုံးစွဲပမာဏ မပြည့်မီသေးပါ။');
  }
  if (errLower.includes('paused') || errLower.includes('no bonus')) {
    throw new Error(errMsg);
  }

  // Fallback when SQL RPC / vip_claims table hasn't been migrated yet
  const claimId = `${params.user.userId}::${params.tier.id}`;
  const bonusAmount = Math.max(0, Math.round(Number(params.tier.bonusAmountMmk) || 0));
  if (bonusAmount <= 0) {
    throw new Error('ဒီ VIP Level အတွက် Bonus သတ်မှတ်ထားခြင်း မရှိပါ။');
  }

  const nowIso = new Date().toISOString();
  const { data: insertedClaim, error: insertErr } = await supabase
    .from('vip_claims')
    .insert({
      id: claimId,
      user_id: params.user.userId,
      user_name: params.user.name,
      user_phone: params.user.phone,
      user_email: params.user.email,
      tier_id: params.tier.id,
      tier_name: params.tier.name,
      bonus_amount: bonusAmount,
      claimed_at: nowIso,
    })
    .select()
    .single();

  if (insertErr) {
    if (insertErr.code === '23505') {
      throw new Error('ဒီ VIP Level Bonus ကို ရယူပြီးသား ဖြစ်ပါသည်။');
    }
    // If vip_claims table doesn't exist yet, store in shop_settings fallback
    const fallbackClaim: VipClaimRecord = {
      id: claimId,
      userId: params.user.userId,
      userName: params.user.name,
      userPhone: params.user.phone,
      userEmail: params.user.email,
      tierId: params.tier.id,
      tierName: params.tier.name,
      bonusAmountMmk: bonusAmount,
      claimedAt: formatDbTimestamp(nowIso),
    };
    await updateFallbackClaimsInShopSettings((list) => {
      if (list.some((c) => c.id === claimId)) return list;
      return [fallbackClaim, ...list];
    });
  }

  let nextBalance: number | undefined;
  try {
    const { data: userRow } = await supabase
      .from('users_activity')
      .select('wallet_balance')
      .eq('user_id', params.user.userId)
      .maybeSingle();

    if (userRow) {
      nextBalance =
        (Number((userRow as { wallet_balance: number }).wallet_balance) || 0) +
        bonusAmount;
      await supabase
        .from('users_activity')
        .update({ wallet_balance: nextBalance })
        .eq('user_id', params.user.userId);
    }
  } catch {
    // Non-fatal if users_activity is restricted by RLS
  }

  const claim: VipClaimRecord = insertedClaim
    ? mapVipClaimRowToRecord(insertedClaim as DbVipClaimRow)
    : {
        id: claimId,
        userId: params.user.userId,
        userName: params.user.name,
        userPhone: params.user.phone,
        userEmail: params.user.email,
        tierId: params.tier.id,
        tierName: params.tier.name,
        bonusAmountMmk: bonusAmount,
        claimedAt: formatDbTimestamp(nowIso),
      };

  return {
    claim,
    bonusAmountMmk: bonusAmount,
    walletBalance: nextBalance,
  };
}

export async function resetCloudVipClaim(claimId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.from('vip_claims').delete().eq('id', claimId);
  } catch {
    // Non-fatal if vip_claims table isn't installed yet
  }
  await updateFallbackClaimsInShopSettings((list) =>
    list.filter((item) => item.id !== claimId),
  );
}

export async function resetAllCloudVipClaims(): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.from('vip_claims').delete().neq('id', '');
  } catch {
    // Non-fatal if vip_claims table isn't installed yet
  }
  await updateFallbackClaimsInShopSettings(() => []);
}

export interface PlaySpinWheelResponse {
  ok: boolean;
  segment?: SpinWheelSegment;
  segmentIndex?: number;
  bonusAmountMmk?: number;
  walletBalance?: number | null;
  spinsUsedToday?: number;
  dailyLimitPerUser?: number;
  todayApprovedDepositMmk?: number;
  earnedSpinsToday?: number | null;
  adminBonusSpinsToday?: number;
  remainingSpinsToday?: number | null;
  maxSpinsPerDay?: number;
  error?: string;
}

export async function playCloudSpinWheel(params: {
  user: UserAccount;
  requestId?: string;
}): Promise<PlaySpinWheelResponse> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Supabase is not configured' };
  }

  const auth = await getCompactAccessToken();
  if (auth.tooLarge) {
    return { ok: false, error: HEADER_TOO_LARGE_USER_MESSAGE };
  }

  const headers = sanitizeRequestHeaders({
    'Content-Type': 'application/json',
    ...(auth.token ? { Authorization: `Bearer ${auth.token}` } : {}),
  });

  const requestId =
    params.requestId && /^[A-Za-z0-9_-]{8,96}$/.test(params.requestId)
      ? params.requestId
      : `lspin_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  const res = await fetch('/api/customer/history?action=spin-wheel-play', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      requestId,
      userId: params.user.userId,
      userName: params.user.name,
      userPhone: params.user.phone,
      userEmail: params.user.email,
    }),
  });

  const data = (await res.json().catch(() => null)) as PlaySpinWheelResponse | null;
  if (!res.ok || !data) {
    const rawErr = data?.error || `Spin Wheel error (HTTP ${res.status})`;
    return {
      ok: false,
      error: isHeaderTooLargeError(res.status, rawErr)
        ? HEADER_TOO_LARGE_USER_MESSAGE
        : rawErr,
    };
  }
  return {
    ...data,
    ...(data.error && isHeaderTooLargeError(res.status, data.error)
      ? { error: HEADER_TOO_LARGE_USER_MESSAGE }
      : {}),
  };
}

interface DbCustomerWalletRow {
  user_id: string;
  account_name?: string | null;
  phone_number?: string | null;
  email?: string | null;
  wallet_balance?: number | null;
  last_login_at?: string | null;
  is_admin?: boolean | null;
}

function mapCustomerWalletRowToRecord(row: DbCustomerWalletRow): CustomerWalletRecord {
  return {
    userId: row.user_id,
    userName: row.account_name || undefined,
    userPhone: row.phone_number || undefined,
    userEmail: row.email || undefined,
    walletBalance: Math.max(0, Math.round(Number(row.wallet_balance) || 0)),
    lastLoginAt: row.last_login_at ? formatDbTimestamp(row.last_login_at) : undefined,
    isProtectedAdmin: Boolean(row.is_admin),
  };
}

export interface AdminCloudSnapshotResponse {
  ok: boolean;
  serviceRoleConfigured?: boolean;
  orders: OrderRecord[];
  recharges: RechargeRecord[];
  vipClaims: VipClaimRecord[];
  bannedUsers: BannedUserRecord[];
  userWarnings: UserWarningRecord[];
  customerWallets: CustomerWalletRecord[];
  referralSettings?: ReferralSettings;
  referrals?: ReferralRecord[];
  topReferrers?: TopReferrerSummary[];
  error?: string;
}

export async function fetchAdminCloudSnapshot(
  adminPin: string,
): Promise<AdminCloudSnapshotResponse> {
  try {
    const res = await fetchWithAutoRetry(
      '/api/admin/snapshot',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminPin }),
      },
      { maxRetries: 2, retryDelayMs: 1500 },
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      serviceRoleConfigured?: boolean;
      orders?: DbOrderRow[];
      recharges?: DbRechargeRow[];
      vipClaims?: DbVipClaimRow[];
      bannedUsers?: DbBannedUserRow[];
      userWarnings?: DbUserWarningRow[];
      customerWallets?: DbCustomerWalletRow[];
      referralSettings?: ReferralSettings;
      referrals?: ReferralRecord[];
      topReferrers?: TopReferrerSummary[];
      error?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        serviceRoleConfigured: data.serviceRoleConfigured,
        orders: [],
        recharges: [],
        vipClaims: [],
        bannedUsers: [],
        userWarnings: [],
        customerWallets: [],
        error: data.error || `Admin snapshot error (HTTP ${res.status})`,
      };
    }

    return {
      ok: true,
      serviceRoleConfigured: data.serviceRoleConfigured,
      orders: Array.isArray(data.orders) ? data.orders.map(mapOrderRowToRecord) : [],
      recharges: Array.isArray(data.recharges)
        ? data.recharges.map(mapRechargeRowToRecord)
        : [],
      vipClaims: Array.isArray(data.vipClaims)
        ? data.vipClaims.map(mapVipClaimRowToRecord)
        : [],
      bannedUsers: Array.isArray(data.bannedUsers)
        ? data.bannedUsers.map(mapBannedUserRowToRecord)
        : [],
      userWarnings: Array.isArray(data.userWarnings)
        ? data.userWarnings.map(mapUserWarningRowToRecord)
        : [],
      customerWallets: Array.isArray(data.customerWallets)
        ? data.customerWallets.map(mapCustomerWalletRowToRecord)
        : [],
      referralSettings: data.referralSettings
        ? sanitizeReferralSettings(data.referralSettings)
        : undefined,
      referrals: Array.isArray(data.referrals) ? data.referrals : [],
      topReferrers: Array.isArray(data.topReferrers) ? data.topReferrers : [],
    };
  } catch (err) {
    return {
      ok: false,
      orders: [],
      recharges: [],
      vipClaims: [],
      bannedUsers: [],
      userWarnings: [],
      customerWallets: [],
      error:
        err instanceof Error
          ? err.message
          : 'Failed to connect to admin snapshot endpoint',
    };
  }
}

export type AdminActionKind =
  | 'approve_recharge'
  | 'reject_recharge'
  | 'approve_order'
  | 'process_order'
  | 'reject_order'
  | 'reset_vip_claim'
  | 'reset_all_vip_claims'
  | 'ban_user'
  | 'unban_user'
  | 'send_warning'
  | 'clear_warning'
  | 'deduct_wallet'
  | 'add_wallet'
  | 'delete_user_account'
  | 'save_referral_settings'
  | 'get_telegram_status'
  | 'sync_telegram_webhook';

export interface DeletedAccountSummary {
  userId: string;
  userName?: string | null;
  phone?: string | null;
  email?: string | null;
  walletBalance?: number;
  authDeletedCount?: number;
  activityDeletedCount?: number;
  profileDeletedCount?: number;
  ordersDeletedCount?: number;
  rechargesDeletedCount?: number;
  vipClaimsDeletedCount?: number;
  referralsDeletedCount?: number;
  giftRedemptionsDeletedCount?: number;
  giftSlicesDeletedCount?: number;
  spinHistoryDeletedCount?: number;
  spinGrantsDeletedCount?: number;
  spinChancesDeletedCount?: number;
  gameTicketsDeletedCount?: number;
  gamePurchasesDeletedCount?: number;
  gameSessionsDeletedCount?: number;
  bansDeletedCount?: number;
  warningsDeletedCount?: number;
  storageFilesDeletedCount?: number;
  fallbackRecordsCleaned?: number;
  tombstoneRecorded?: boolean;
}

export async function performAdminCloudAction(params: {
  adminPin: string;
  action: AdminActionKind;
  id?: string;
  reason?: string;
  userId?: string;
  email?: string;
  phone?: string;
  userName?: string;
  confirmText?: string;
  actorUserId?: string;
  actorEmail?: string;
  actorPhone?: string;
  warningLevel?: UserWarningLevel;
  customMessage?: string;
  amount?: number;
  adjustmentId?: string;
  origin?: string;
  settings?: ReferralSettings;
}): Promise<{
  ok: boolean;
  duplicate?: boolean;
  alreadyProcessed?: boolean;
  message?: string;
  adjustmentId?: string;
  serviceRoleConfigured?: boolean;
  order?: OrderRecord;
  recharge?: RechargeRecord;
  bannedUser?: BannedUserRecord;
  userWarning?: UserWarningRecord;
  customerWallet?: CustomerWalletRecord;
  previousBalance?: number;
  newBalance?: number;
  actualDeducted?: number;
  actualAdded?: number;
  deletedAccount?: DeletedAccountSummary | null;
  telegramStatus?: TelegramWebhookStatus;
  referralSettings?: ReferralSettings;
  error?: string;
}> {
  try {
    const isNonIdempotentMutation =
      params.action === 'add_wallet' || params.action === 'deduct_wallet';
    const res = await fetchWithAutoRetry(
      '/api/admin/action',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminPin: params.adminPin,
          action: params.action,
          id: params.id,
          reason: params.reason,
          userId: params.userId,
          email: params.email,
          phone: params.phone,
          userName: params.userName,
          confirmText: params.confirmText,
          actorUserId: params.actorUserId,
          actorEmail: params.actorEmail,
          actorPhone: params.actorPhone,
          warningLevel: params.warningLevel,
          customMessage: params.customMessage,
          amount: params.amount,
          adjustmentId: params.adjustmentId,
          origin: params.origin,
          settings: params.settings,
        }),
      },
      { maxRetries: isNonIdempotentMutation || params.action === 'delete_user_account' ? 0 : 2, retryDelayMs: 1500 },
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      duplicate?: boolean;
      alreadyProcessed?: boolean;
      message?: string;
      adjustmentId?: string;
      serviceRoleConfigured?: boolean;
      row?: Record<string, unknown>;
      customerWallet?: DbCustomerWalletRow | null;
      previousBalance?: number;
      newBalance?: number;
      actualDeducted?: number;
      actualAdded?: number;
      deletedAccount?: DeletedAccountSummary | null;
      telegramStatus?: TelegramWebhookStatus;
      error?: string;
    };

    if (!res.ok || !data.ok) {
      const rawErrMsg = data.error || `Admin action error (HTTP ${res.status})`;
      const errMsg = isHeaderTooLargeError(res.status, rawErrMsg)
        ? HEADER_TOO_LARGE_USER_MESSAGE
        : rawErrMsg;
      if (res.status !== 401 && !data.duplicate) {
        captureAppError({
          source: 'admin',
          action: `Admin Action (${params.action})`,
          message: errMsg,
          endpoint: '/api/admin/action',
          details: `HTTP Status: ${res.status}`,
        });
      }
      return {
        ok: false,
        duplicate: Boolean(data.duplicate),
        alreadyProcessed: Boolean(data.alreadyProcessed),
        serviceRoleConfigured: data.serviceRoleConfigured,
        previousBalance:
          typeof data.previousBalance === 'number' ? data.previousBalance : undefined,
        newBalance:
          typeof data.newBalance === 'number' ? data.newBalance : undefined,
        actualAdded:
          typeof data.actualAdded === 'number' ? data.actualAdded : undefined,
        error: errMsg,
      };
    }

    const row = data.row;
    const isRecharge =
      params.action === 'approve_recharge' ||
      params.action === 'reject_recharge' ||
      params.action === 'add_wallet';
    const isOrder =
      params.action === 'approve_order' ||
      params.action === 'process_order' ||
      params.action === 'reject_order';
    const isBan =
      params.action === 'ban_user' || params.action === 'unban_user';
    const isWarning =
      params.action === 'send_warning' || params.action === 'clear_warning';

    return {
      ok: true,
      duplicate: Boolean(data.duplicate),
      alreadyProcessed: Boolean(data.alreadyProcessed),
      message: data.message,
      adjustmentId: data.adjustmentId,
      recharge: isRecharge && row ? mapRechargeRowToRecord(row as unknown as DbRechargeRow) : undefined,
      order: isOrder && row ? mapOrderRowToRecord(row as unknown as DbOrderRow) : undefined,
      bannedUser: isBan && row ? mapBannedUserRowToRecord(row as unknown as DbBannedUserRow) : undefined,
      userWarning: isWarning && row ? mapUserWarningRowToRecord(row as unknown as DbUserWarningRow) : undefined,
      customerWallet: data.customerWallet
        ? mapCustomerWalletRowToRecord(data.customerWallet)
        : undefined,
      previousBalance:
        typeof data.previousBalance === 'number' ? data.previousBalance : undefined,
      newBalance:
        typeof data.newBalance === 'number' ? data.newBalance : undefined,
      actualDeducted:
        typeof data.actualDeducted === 'number' ? data.actualDeducted : undefined,
      actualAdded:
        typeof data.actualAdded === 'number' ? data.actualAdded : undefined,
      deletedAccount: data.deletedAccount ?? null,
      telegramStatus: data.telegramStatus,
    };
  } catch (err) {
    captureAppError({
      source: 'admin',
      action: `Admin Action (${params.action})`,
      error: err,
      endpoint: '/api/admin/action',
    });
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Failed to connect to admin action endpoint',
    };
  }
}

export interface CustomerReferralResponse {
  ok: boolean;
  referralCode?: string;
  referredBy?: string | null;
  settings?: ReferralSettings;
  referrals: ReferralRecord[];
  stats: CustomerReferralStats;
  walletHistory: WalletHistoryRecord[];
  error?: string;
}

export interface ClaimReferralBonusesResponse {
  ok: boolean;
  duplicate?: boolean;
  claimedCount?: number;
  claimedAmountMmk?: number;
  claimedReferralIds?: string[];
  walletBalance?: number;
  referrals?: ReferralRecord[];
  stats?: CustomerReferralStats;
  walletHistory?: WalletHistoryRecord[];
  error?: string;
}

export async function fetchCustomerReferralData(): Promise<CustomerReferralResponse> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      referrals: [],
      stats: emptyCustomerReferralStats(),
      walletHistory: [],
      error: 'Supabase is not configured.',
    };
  }
  try {
    const auth = await getCompactAccessToken();
    if (auth.tooLarge) {
      return {
        ok: false,
        referrals: [],
        stats: emptyCustomerReferralStats(),
        walletHistory: [],
        error: HEADER_TOO_LARGE_USER_MESSAGE,
      };
    }
    if (!auth.token) {
      return {
        ok: false,
        referrals: [],
        stats: emptyCustomerReferralStats(),
        walletHistory: [],
        error: 'Authentication required.',
      };
    }
    const res = await fetch('/api/customer/referral', {
      method: 'GET',
      headers: sanitizeRequestHeaders({
        Authorization: `Bearer ${auth.token}`,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<CustomerReferralResponse>;
    if (!res.ok || !data.ok) {
      const rawErr = data.error || `Referral load failed (HTTP ${res.status})`;
      return {
        ok: false,
        referrals: [],
        stats: emptyCustomerReferralStats(),
        walletHistory: [],
        error: isHeaderTooLargeError(res.status, rawErr)
          ? HEADER_TOO_LARGE_USER_MESSAGE
          : rawErr,
      };
    }
    return {
      ok: true,
      referralCode: data.referralCode,
      referredBy: data.referredBy ?? null,
      settings: data.settings ? sanitizeReferralSettings(data.settings) : undefined,
      referrals: Array.isArray(data.referrals) ? data.referrals : [],
      stats: {
        ...emptyCustomerReferralStats(),
        ...(data.stats || {}),
      },
      walletHistory: Array.isArray(data.walletHistory) ? data.walletHistory : [],
    };
  } catch (err) {
    return {
      ok: false,
      referrals: [],
      stats: emptyCustomerReferralStats(),
      walletHistory: [],
      error: err instanceof Error ? err.message : 'Referral request failed',
    };
  }
}

export async function claimCustomerReferralBonuses(
  referralId?: string,
): Promise<ClaimReferralBonusesResponse> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Supabase is not configured.' };
  }
  try {
    const auth = await getCompactAccessToken();
    if (auth.tooLarge) {
      return { ok: false, error: HEADER_TOO_LARGE_USER_MESSAGE };
    }
    if (!auth.token) {
      return { ok: false, error: 'Authentication required.' };
    }
    const res = await fetch('/api/customer/referral', {
      method: 'POST',
      headers: sanitizeRequestHeaders({
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth.token}`,
      }),
      body: JSON.stringify({
        action: 'claim',
        ...(referralId ? { referralId } : {}),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<ClaimReferralBonusesResponse>;
    const normalizedStats = data.stats
      ? { ...emptyCustomerReferralStats(), ...data.stats }
      : undefined;
    if (!res.ok || !data.ok) {
      const rawErr = data.error || `Bonus claim failed (HTTP ${res.status})`;
      return {
        ok: false,
        duplicate: Boolean(data.duplicate || res.status === 409),
        walletBalance: typeof data.walletBalance === 'number' ? data.walletBalance : undefined,
        referrals: Array.isArray(data.referrals) ? data.referrals : undefined,
        stats: normalizedStats,
        walletHistory: Array.isArray(data.walletHistory) ? data.walletHistory : undefined,
        error: isHeaderTooLargeError(res.status, rawErr)
          ? HEADER_TOO_LARGE_USER_MESSAGE
          : rawErr,
      };
    }
    return {
      ok: true,
      claimedCount: Number(data.claimedCount) || 0,
      claimedAmountMmk: Number(data.claimedAmountMmk) || 0,
      claimedReferralIds: Array.isArray(data.claimedReferralIds)
        ? data.claimedReferralIds
        : [],
      walletBalance: typeof data.walletBalance === 'number' ? data.walletBalance : undefined,
      referrals: Array.isArray(data.referrals) ? data.referrals : undefined,
      stats: normalizedStats,
      walletHistory: Array.isArray(data.walletHistory) ? data.walletHistory : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Bonus claim request failed',
    };
  }
}

export async function applyCustomerReferralCode(
  rawCode: string,
): Promise<{
  ok: boolean;
  duplicate?: boolean;
  referral?: ReferralRecord;
  referralCode?: string;
  referredBy?: string;
  error?: string;
}> {
  const cleanCode = normalizeReferralCode(rawCode);
  if (!cleanCode) {
    return {
      ok: false,
      error: 'မိတ်ဆက်ကုတ် (Referral Code) ပုံစံ မမှန်ကန်ပါ။ (ဥပမာ: YY-AB12)',
    };
  }
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Supabase is not configured.' };
  }
  try {
    const auth = await getCompactAccessToken();
    if (auth.tooLarge) {
      return { ok: false, error: HEADER_TOO_LARGE_USER_MESSAGE };
    }
    if (!auth.token) {
      return { ok: false, error: 'Authentication required.' };
    }
    const res = await fetch('/api/customer/referral', {
      method: 'POST',
      headers: sanitizeRequestHeaders({
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth.token}`,
      }),
      body: JSON.stringify({ action: 'apply', referralCode: cleanCode }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      duplicate?: boolean;
      referral?: ReferralRecord;
      referralCode?: string;
      referredBy?: string;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      const rawErr = data.error || `Referral apply failed (HTTP ${res.status})`;
      return {
        ok: false,
        duplicate: Boolean(data.duplicate || res.status === 409),
        error: isHeaderTooLargeError(res.status, rawErr)
          ? HEADER_TOO_LARGE_USER_MESSAGE
          : rawErr,
      };
    }
    clearStoredRefCode();
    return {
      ok: true,
      referral: data.referral,
      referralCode: data.referralCode,
      referredBy: data.referredBy,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Referral apply failed',
    };
  }
}

export async function saveCustomerReferralCodeToCloud(params: {
  userId?: string;
  referralCode: string;
}): Promise<{ ok: boolean; error?: string }> {
  const cleanCode = normalizeReferralCode(params.referralCode);
  if (!cleanCode) {
    return { ok: false, error: 'Invalid referral code' };
  }
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Supabase is not configured' };
  }
  try {
    const { data: userRes } = await supabase.auth.getUser();
    const authUser = userRes?.user;
    if (authUser) {
      const existingMeta = (authUser.user_metadata || {}) as Record<string, unknown>;
      if (existingMeta.referral_code !== cleanCode) {
        await supabase.auth
          .updateUser({
            data: {
              referral_code: cleanCode,
            },
          })
          .catch(() => {});
      }
      await Promise.resolve(
        supabase
          .from('profiles')
          .update({ referral_code: cleanCode })
          .eq('id', authUser.id),
      ).catch(() => {});
    }
    if (params.userId) {
      await Promise.resolve(
        supabase
          .from('users_activity')
          .update({ referral_code: cleanCode })
          .eq('user_id', params.userId),
      ).catch(() => {});
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not save referral code',
    };
  }
}

export interface ServerLuckySpinStatus {
  todayKey: string;
  todayApprovedDepositMmk: number;
  spinsUsedToday: number;
  adminBonusSpinsToday: number;
  rechargeEarnedSpinsToday: number;
  earnedSpinsToday: number | null;
  remainingSpinsToday: number | null;
  maxSpinsPerDay: number;
  canSpin: boolean;
  blockReason: string | null;
}

export interface ServerGamesStatusResponse {
  ok: boolean;
  walletBalance?: number;
  ticketBalance?: number;
  spinChanceBalance?: number;
  recentSessions?: GameSessionSummary[];
  recentSpins?: HubSpinHistoryRecord[];
  spinSegments?: HubSpinSegment[];
  spinWheelSettings?: SpinWheelSettings;
  luckySpin?: ServerLuckySpinStatus;
  schemaNeedsMigration?: boolean;
  error?: string;
}

export async function fetchGamesStatusFromServer(): Promise<ServerGamesStatusResponse> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Server is not configured.' };
  }
  try {
    const auth = await getCompactAccessToken();
    if (auth.tooLarge) {
      return { ok: false, error: HEADER_TOO_LARGE_USER_MESSAGE };
    }
    if (!auth.token) {
      return { ok: false, error: 'Please sign in to access Games Hub.' };
    }
    const res = await fetch('/api/customer/history?action=games-status', {
      method: 'GET',
      cache: 'no-store',
      headers: sanitizeRequestHeaders({
        'Cache-Control': 'no-cache',
        Authorization: `Bearer ${auth.token}`,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as ServerGamesStatusResponse;
    if (!res.ok || !data?.ok) {
      const rawErr = data?.error || `Failed to load games (${res.status})`;
      return {
        ok: false,
        error: isHeaderTooLargeError(res.status, rawErr)
          ? HEADER_TOO_LARGE_USER_MESSAGE
          : rawErr,
      };
    }
    return {
      ok: true,
      walletBalance:
        typeof data.walletBalance === 'number' && Number.isFinite(data.walletBalance)
          ? Math.max(0, Math.round(data.walletBalance))
          : undefined,
      ticketBalance:
        typeof data.ticketBalance === 'number' && Number.isFinite(data.ticketBalance)
          ? Math.max(0, Math.floor(data.ticketBalance))
          : 0,
      spinChanceBalance:
        typeof data.spinChanceBalance === 'number' && Number.isFinite(data.spinChanceBalance)
          ? Math.max(0, Math.floor(data.spinChanceBalance))
          : 0,
      recentSessions: Array.isArray(data.recentSessions) ? data.recentSessions : [],
      recentSpins: Array.isArray(data.recentSpins) ? data.recentSpins : [],
      spinSegments: Array.isArray(data.spinSegments) ? data.spinSegments : undefined,
      spinWheelSettings:
        data.spinWheelSettings && typeof data.spinWheelSettings === 'object'
          ? resolveSpinWheelSettings(data.spinWheelSettings)
          : undefined,
      luckySpin:
        data.luckySpin && typeof data.luckySpin === 'object'
          ? (data.luckySpin as ServerLuckySpinStatus)
          : undefined,
      schemaNeedsMigration: Boolean(data.schemaNeedsMigration),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error.' };
  }
}

export async function playHubSpinWheelOnServer(params: {
  requestId: string;
}): Promise<{
  ok: boolean;
  duplicate?: boolean;
  spin?: HubSpinHistoryRecord;
  segment?: HubSpinSegment;
  segmentIndex?: number;
  entryType?: HubSpinEntryType;
  bonusAmountMmk?: number;
  walletBalance?: number;
  ticketBalance?: number;
  spinChanceBalance?: number;
  spinsUsedToday?: number;
  earnedSpinsToday?: number | null;
  adminBonusSpinsToday?: number;
  remainingSpinsToday?: number | null;
  todayApprovedDepositMmk?: number;
  maxSpinsPerDay?: number;
  noSpinsRemaining?: boolean;
  insufficientBalance?: boolean;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Server is not configured.' };
  }
  try {
    const auth = await getCompactAccessToken();
    if (auth.tooLarge) {
      return { ok: false, error: HEADER_TOO_LARGE_USER_MESSAGE };
    }
    if (!auth.token) {
      return { ok: false, error: 'Spin Wheel လှည့်ရန် အကောင့်အရင် ဝင်ရောက်ပေးပါ။' };
    }
    const res = await fetch('/api/customer/history?action=spin-wheel-play', {
      method: 'POST',
      cache: 'no-store',
      headers: sanitizeRequestHeaders({
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
        Authorization: `Bearer ${auth.token}`,
      }),
      body: JSON.stringify({ requestId: params.requestId }),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const wb =
      typeof data.walletBalance === 'number' && Number.isFinite(data.walletBalance)
        ? Math.max(0, Math.round(data.walletBalance))
        : undefined;
    const tb =
      typeof data.ticketBalance === 'number' && Number.isFinite(data.ticketBalance)
        ? Math.max(0, Math.floor(data.ticketBalance))
        : undefined;
    const scb =
      typeof data.spinChanceBalance === 'number' && Number.isFinite(data.spinChanceBalance)
        ? Math.max(0, Math.floor(data.spinChanceBalance))
        : undefined;
    const remaining =
      typeof data.remainingSpinsToday === 'number' && Number.isFinite(data.remainingSpinsToday)
        ? Math.max(0, Math.floor(data.remainingSpinsToday))
        : data.remainingSpinsToday === null
          ? null
          : undefined;
    const earned =
      typeof data.earnedSpinsToday === 'number' && Number.isFinite(data.earnedSpinsToday)
        ? Math.max(0, Math.floor(data.earnedSpinsToday))
        : data.earnedSpinsToday === null
          ? null
          : undefined;
    const used =
      typeof data.spinsUsedToday === 'number' && Number.isFinite(data.spinsUsedToday)
        ? Math.max(0, Math.floor(data.spinsUsedToday))
        : undefined;
    const adminBonus =
      typeof data.adminBonusSpinsToday === 'number' && Number.isFinite(data.adminBonusSpinsToday)
        ? Math.max(0, Math.floor(data.adminBonusSpinsToday))
        : undefined;
    const depositToday =
      typeof data.todayApprovedDepositMmk === 'number' &&
      Number.isFinite(data.todayApprovedDepositMmk)
        ? Math.max(0, Math.round(data.todayApprovedDepositMmk))
        : undefined;
    const maxPerDay =
      typeof data.maxSpinsPerDay === 'number' && Number.isFinite(data.maxSpinsPerDay)
        ? Math.max(0, Math.floor(data.maxSpinsPerDay))
        : undefined;

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        walletBalance: wb,
        ticketBalance: tb,
        spinChanceBalance: scb,
        spinsUsedToday: used,
        earnedSpinsToday: earned,
        adminBonusSpinsToday: adminBonus,
        remainingSpinsToday: remaining,
        todayApprovedDepositMmk: depositToday,
        maxSpinsPerDay: maxPerDay,
        noSpinsRemaining: Boolean(data.noSpinsRemaining),
        insufficientBalance: Boolean(data.insufficientBalance),
        error: isHeaderTooLargeError(res.status, data.error)
          ? HEADER_TOO_LARGE_USER_MESSAGE
          : typeof data.error === 'string'
            ? data.error
            : `Spin error (${res.status})`,
      };
    }

    const validEntryTypes = new Set<string>([
      'lucky_spin',
      'recharge_spin',
      'admin_spin',
      'spin_chance',
      'ticket',
    ]);
    return {
      ok: true,
      duplicate: Boolean(data.duplicate),
      spin: data.spin as HubSpinHistoryRecord | undefined,
      segment: data.segment as HubSpinSegment | undefined,
      segmentIndex: typeof data.segmentIndex === 'number' ? data.segmentIndex : undefined,
      entryType:
        typeof data.entryType === 'string' && validEntryTypes.has(data.entryType)
          ? (data.entryType as HubSpinEntryType)
          : 'recharge_spin',
      bonusAmountMmk:
        typeof data.bonusAmountMmk === 'number' && Number.isFinite(data.bonusAmountMmk)
          ? Math.max(0, Math.round(data.bonusAmountMmk))
          : undefined,
      walletBalance: wb,
      ticketBalance: tb,
      spinChanceBalance: remaining ?? scb,
      spinsUsedToday: used,
      earnedSpinsToday: earned,
      adminBonusSpinsToday: adminBonus,
      remainingSpinsToday: remaining,
      todayApprovedDepositMmk: depositToday,
      maxSpinsPerDay: maxPerDay,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error. ထပ်မံကြိုးစားပါ။',
    };
  }
}

export async function purchaseGameTicketsOnServer(params: {
  packId: TicketPackId;
  requestId: string;
}): Promise<{
  ok: boolean;
  walletBalance?: number;
  ticketBalance?: number;
  ticketsAdded?: number;
  costMmk?: number;
  duplicate?: boolean;
  schemaNeedsMigration?: boolean;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Server is not configured.' };
  }
  try {
    const auth = await getCompactAccessToken();
    if (auth.tooLarge) {
      return { ok: false, error: HEADER_TOO_LARGE_USER_MESSAGE };
    }
    if (!auth.token) {
      return { ok: false, error: 'Please sign in to buy game tickets.' };
    }
    const res = await fetch('/api/customer/history?action=games-tickets-purchase', {
      method: 'POST',
      cache: 'no-store',
      headers: sanitizeRequestHeaders({
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
        Authorization: `Bearer ${auth.token}`,
      }),
      body: JSON.stringify({
        packId: params.packId,
        requestId: params.requestId,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const wb = typeof data.walletBalance === 'number' && Number.isFinite(data.walletBalance)
      ? Math.max(0, Math.round(data.walletBalance))
      : undefined;
    const tb = typeof data.ticketBalance === 'number' && Number.isFinite(data.ticketBalance)
      ? Math.max(0, Math.floor(data.ticketBalance))
      : undefined;
    if (!res.ok || !data.ok) {
      const rawErr = typeof data.error === 'string' ? data.error : `Purchase error (${res.status})`;
      return {
        ok: false,
        walletBalance: wb,
        ticketBalance: tb,
        error: isHeaderTooLargeError(res.status, rawErr)
          ? HEADER_TOO_LARGE_USER_MESSAGE
          : rawErr,
      };
    }
    return {
      ok: true,
      walletBalance: wb,
      ticketBalance: tb,
      ticketsAdded: typeof data.ticketsAdded === 'number' ? data.ticketsAdded : undefined,
      costMmk: typeof data.costMmk === 'number' ? data.costMmk : undefined,
      duplicate: Boolean(data.duplicate),
      schemaNeedsMigration: Boolean(data.schemaNeedsMigration),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Purchase failed.' };
  }
}

export async function startGameSessionOnServer(params: {
  gameId: MiniGameId;
  requestId: string;
}): Promise<{
  ok: boolean;
  sessionId?: string;
  walletBalance?: number;
  ticketBalance?: number;
  duplicate?: boolean;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Server is not configured.' };
  }
  try {
    const auth = await getCompactAccessToken();
    if (auth.tooLarge) {
      return { ok: false, error: HEADER_TOO_LARGE_USER_MESSAGE };
    }
    if (!auth.token) {
      return { ok: false, error: 'Please sign in to play.' };
    }
    const res = await fetch('/api/customer/history?action=games-session-start', {
      method: 'POST',
      cache: 'no-store',
      headers: sanitizeRequestHeaders({
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
        Authorization: `Bearer ${auth.token}`,
      }),
      body: JSON.stringify({
        gameId: params.gameId,
        requestId: params.requestId,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const wb = typeof data.walletBalance === 'number' && Number.isFinite(data.walletBalance)
      ? Math.max(0, Math.round(data.walletBalance))
      : undefined;
    const tb = typeof data.ticketBalance === 'number' && Number.isFinite(data.ticketBalance)
      ? Math.max(0, Math.floor(data.ticketBalance))
      : undefined;
    if (!res.ok || !data.ok) {
      const rawErr = typeof data.error === 'string' ? data.error : `Could not start (${res.status})`;
      return {
        ok: false,
        walletBalance: wb,
        ticketBalance: tb,
        error: isHeaderTooLargeError(res.status, rawErr)
          ? HEADER_TOO_LARGE_USER_MESSAGE
          : rawErr,
      };
    }
    return {
      ok: true,
      sessionId: typeof data.sessionId === 'string' ? data.sessionId : params.requestId,
      walletBalance: wb,
      ticketBalance: tb,
      duplicate: Boolean(data.duplicate),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Start failed.' };
  }
}

export async function completeGameSessionOnServer(params: {
  sessionId: string;
  score: number;
}): Promise<{
  ok: boolean;
  sessionId?: string;
  gameId?: MiniGameId;
  score?: number;
  tier?: GameRewardTier;
  rewardMmk?: number;
  walletBalance?: number;
  ticketBalance?: number;
  duplicate?: boolean;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Server is not configured.' };
  }
  try {
    const auth = await getCompactAccessToken();
    if (auth.tooLarge) {
      return { ok: false, error: HEADER_TOO_LARGE_USER_MESSAGE };
    }
    if (!auth.token) {
      return { ok: false, error: 'Please sign in to claim reward.' };
    }
    const res = await fetch('/api/customer/history?action=games-session-complete', {
      method: 'POST',
      cache: 'no-store',
      headers: sanitizeRequestHeaders({
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
        Authorization: `Bearer ${auth.token}`,
      }),
      body: JSON.stringify({
        sessionId: params.sessionId,
        score: Math.max(0, Math.round(params.score)),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const wb = typeof data.walletBalance === 'number' && Number.isFinite(data.walletBalance)
      ? Math.max(0, Math.round(data.walletBalance))
      : undefined;
    const tb = typeof data.ticketBalance === 'number' && Number.isFinite(data.ticketBalance)
      ? Math.max(0, Math.floor(data.ticketBalance))
      : undefined;
    if (!res.ok || !data.ok) {
      const rawErr = typeof data.error === 'string' ? data.error : `Claim failed (${res.status})`;
      return {
        ok: false,
        walletBalance: wb,
        ticketBalance: tb,
        error: isHeaderTooLargeError(res.status, rawErr)
          ? HEADER_TOO_LARGE_USER_MESSAGE
          : rawErr,
      };
    }
    return {
      ok: true,
      sessionId: typeof data.sessionId === 'string' ? data.sessionId : params.sessionId,
      gameId: typeof data.gameId === 'string' ? (data.gameId as MiniGameId) : undefined,
      score: typeof data.score === 'number' ? data.score : Math.round(params.score),
      tier: (data.tier as GameRewardTier) || 'none',
      rewardMmk:
        typeof data.rewardMmk === 'number'
          ? Math.min(MAX_GAME_REWARD_MMK, Math.max(0, data.rewardMmk))
          : 0,
      walletBalance: wb,
      ticketBalance: tb,
      duplicate: Boolean(data.duplicate),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Claim failed.' };
  }
}

export async function redeemGiftCodeOnServer(params: {
  code: string;
  requestId: string;
}): Promise<{
  ok: boolean;
  code?: string;
  redemptionId?: string;
  amountMmk?: number;
  walletBalance?: number;
  walletHistory?: WalletHistoryRecord[];
  duplicate?: boolean;
  errorCode?: string;
  schemaNeedsMigration?: boolean;
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Server is not configured.' };
  }
  try {
    const auth = await getCompactAccessToken();
    if (auth.tooLarge) {
      return {
        ok: false,
        errorCode: 'HEADER_TOO_LARGE',
        error: HEADER_TOO_LARGE_USER_MESSAGE,
      };
    }
    if (!auth.token) {
      return {
        ok: false,
        errorCode: 'UNAUTHORIZED',
        error: 'Gift code ထုတ်ယူရန် အကောင့်အရင် ဝင်ရောက်ပေးပါ။',
      };
    }
    const res = await fetch('/api/customer/history?action=gift-code-redeem', {
      method: 'POST',
      cache: 'no-store',
      headers: sanitizeRequestHeaders({
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
        Authorization: `Bearer ${auth.token}`,
      }),
      body: JSON.stringify({
        code: params.code,
        requestId: params.requestId,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const wb =
      typeof data.walletBalance === 'number' && Number.isFinite(data.walletBalance)
        ? Math.max(0, Math.round(data.walletBalance))
        : undefined;
    if (!res.ok || !data.ok) {
      const rawErr =
        typeof data.error === 'string'
          ? data.error
          : `Gift code ထုတ်ယူ၍မရပါ (${res.status})`;
      return {
        ok: false,
        walletBalance: wb,
        errorCode: isHeaderTooLargeError(res.status, rawErr)
          ? 'HEADER_TOO_LARGE'
          : typeof data.errorCode === 'string'
            ? data.errorCode
            : undefined,
        schemaNeedsMigration: Boolean(data.schemaNeedsMigration),
        error: isHeaderTooLargeError(res.status, rawErr)
          ? HEADER_TOO_LARGE_USER_MESSAGE
          : rawErr,
      };
    }
    return {
      ok: true,
      code: typeof data.code === 'string' ? data.code : undefined,
      redemptionId:
        typeof data.redemptionId === 'string' ? data.redemptionId : undefined,
      amountMmk:
        typeof data.amountMmk === 'number' && Number.isFinite(data.amountMmk)
          ? Math.max(0, Math.round(data.amountMmk))
          : 0,
      walletBalance: wb,
      walletHistory: Array.isArray(data.walletHistory)
        ? (data.walletHistory as WalletHistoryRecord[])
        : undefined,
      duplicate: Boolean(data.duplicate),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error. ထပ်မံကြိုးစားပါ။',
    };
  }
}

async function postAdminGiftCodeRequest(
  payload: Record<string, unknown>,
): Promise<Record<string, unknown> & { ok: boolean; status: number }> {
  try {
    const res = await fetch('/api/admin/action', {
      method: 'POST',
      cache: 'no-store',
      headers: sanitizeRequestHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const ok = Boolean(res.ok && data.ok);
    const rawError = typeof data.error === 'string' ? data.error : undefined;
    return {
      ...data,
      ok,
      status: res.status,
      ...(!ok && isHeaderTooLargeError(res.status, rawError)
        ? { error: HEADER_TOO_LARGE_USER_MESSAGE }
        : {}),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error.';
    return {
      ok: false,
      status: 0,
      error: isHeaderTooLargeError(0, msg) ? HEADER_TOO_LARGE_USER_MESSAGE : msg,
    };
  }
}

export async function listGiftCodesAdminApi(adminPin: string): Promise<{
  ok: boolean;
  giftCodes?: GiftCodeRecord[];
  fallbackStorage?: boolean;
  schemaNeedsMigration?: boolean;
  error?: string;
}> {
  const data = await postAdminGiftCodeRequest({ adminPin, action: 'gift_codes_list' });
  if (!data.ok) {
    return {
      ok: false,
      schemaNeedsMigration: Boolean(data.schemaNeedsMigration),
      error: typeof data.error === 'string' ? data.error : `Failed (${data.status})`,
    };
  }
  return {
    ok: true,
    giftCodes: Array.isArray(data.giftCodes) ? (data.giftCodes as GiftCodeRecord[]) : [],
    fallbackStorage: Boolean(data.fallbackStorage),
  };
}

export async function createGiftCodeAdminApi(
  adminPin: string,
  giftCode: GiftCodeFormInput,
): Promise<{
  ok: boolean;
  giftCode?: GiftCodeRecord;
  fallbackStorage?: boolean;
  schemaNeedsMigration?: boolean;
  error?: string;
}> {
  const data = await postAdminGiftCodeRequest({
    adminPin,
    action: 'gift_code_create',
    giftCode,
  });
  if (!data.ok) {
    return {
      ok: false,
      schemaNeedsMigration: Boolean(data.schemaNeedsMigration),
      error: typeof data.error === 'string' ? data.error : `Failed (${data.status})`,
    };
  }
  return {
    ok: true,
    giftCode: data.giftCode as GiftCodeRecord,
    fallbackStorage: Boolean(data.fallbackStorage),
  };
}

export async function updateGiftCodeAdminApi(
  adminPin: string,
  id: string,
  giftCode: Partial<GiftCodeFormInput>,
): Promise<{
  ok: boolean;
  giftCode?: GiftCodeRecord;
  fallbackStorage?: boolean;
  error?: string;
}> {
  const data = await postAdminGiftCodeRequest({
    adminPin,
    action: 'gift_code_update',
    id,
    giftCode,
  });
  if (!data.ok) {
    return {
      ok: false,
      error: typeof data.error === 'string' ? data.error : `Failed (${data.status})`,
    };
  }
  return {
    ok: true,
    giftCode: data.giftCode as GiftCodeRecord,
    fallbackStorage: Boolean(data.fallbackStorage),
  };
}

export async function toggleGiftCodeAdminApi(
  adminPin: string,
  id: string,
  isActive: boolean,
): Promise<{
  ok: boolean;
  giftCode?: GiftCodeRecord;
  fallbackStorage?: boolean;
  error?: string;
}> {
  const data = await postAdminGiftCodeRequest({
    adminPin,
    action: 'gift_code_toggle',
    id,
    isActive,
  });
  if (!data.ok) {
    return {
      ok: false,
      error: typeof data.error === 'string' ? data.error : `Failed (${data.status})`,
    };
  }
  return {
    ok: true,
    giftCode: data.giftCode as GiftCodeRecord,
    fallbackStorage: Boolean(data.fallbackStorage),
  };
}

export async function deleteGiftCodeAdminApi(
  adminPin: string,
  id: string,
): Promise<{ ok: boolean; deletedId?: string; error?: string }> {
  const data = await postAdminGiftCodeRequest({
    adminPin,
    action: 'gift_code_delete',
    id,
  });
  if (!data.ok) {
    return {
      ok: false,
      error: typeof data.error === 'string' ? data.error : `Failed (${data.status})`,
    };
  }
  return {
    ok: true,
    deletedId: typeof data.deletedId === 'string' ? data.deletedId : id,
  };
}

export async function fetchGiftCodeRedemptionsAdminApi(
  adminPin: string,
  id: string,
): Promise<{
  ok: boolean;
  redemptions?: GiftCodeRedemptionRecord[];
  error?: string;
}> {
  const data = await postAdminGiftCodeRequest({
    adminPin,
    action: 'gift_code_redemptions',
    id,
  });
  if (!data.ok) {
    return {
      ok: false,
      error: typeof data.error === 'string' ? data.error : `Failed (${data.status})`,
    };
  }
  return {
    ok: true,
    redemptions: Array.isArray(data.redemptions)
      ? (data.redemptions as GiftCodeRedemptionRecord[])
      : [],
  };
}

export async function fetchAdminSpinChancesOverviewApi(
  adminPin: string,
  search = '',
): Promise<{
  ok: boolean;
  todayKey?: string;
  accounts?: SpinChanceAccountSummary[];
  totalAccounts?: number;
  grants?: SpinChanceGrantRecord[];
  spins?: HubSpinHistoryRecord[];
  segments?: HubSpinSegment[];
  spinWheelSettings?: SpinWheelSettings;
  evSummary?: {
    ticketPriceMmk: number;
    maxPrizeMmk: number;
    directCashEvMmk: number;
    effectiveCashRtpMmk: number;
    hitRatePercent: number;
  };
  error?: string;
}> {
  const data = await postAdminGiftCodeRequest({
    adminPin,
    action: 'spin_chances_overview',
    search,
  });
  if (!data.ok) {
    return {
      ok: false,
      error: typeof data.error === 'string' ? data.error : `Failed (${data.status})`,
    };
  }
  return {
    ok: true,
    todayKey: typeof data.todayKey === 'string' ? data.todayKey : undefined,
    accounts: Array.isArray(data.accounts) ? (data.accounts as SpinChanceAccountSummary[]) : [],
    totalAccounts: typeof data.totalAccounts === 'number' ? data.totalAccounts : undefined,
    grants: Array.isArray(data.grants) ? (data.grants as SpinChanceGrantRecord[]) : [],
    spins: Array.isArray(data.spins) ? (data.spins as HubSpinHistoryRecord[]) : [],
    segments: Array.isArray(data.segments) ? (data.segments as HubSpinSegment[]) : undefined,
    spinWheelSettings:
      data.spinWheelSettings && typeof data.spinWheelSettings === 'object'
        ? resolveSpinWheelSettings(data.spinWheelSettings)
        : undefined,
    evSummary: data.evSummary as
      | {
          ticketPriceMmk: number;
          maxPrizeMmk: number;
          directCashEvMmk: number;
          effectiveCashRtpMmk: number;
          hitRatePercent: number;
        }
      | undefined,
  };
}

export async function adjustAdminSpinChanceApi(
  adminPin: string,
  params: {
    targetUserId: string;
    delta: number;
    reason?: string;
    requestId: string;
  },
): Promise<{
  ok: boolean;
  duplicate?: boolean;
  targetUserId?: string;
  balanceBefore?: number;
  balanceAfter?: number;
  delta?: number;
  grant?: SpinChanceGrantRecord;
  error?: string;
}> {
  const data = await postAdminGiftCodeRequest({
    adminPin,
    action: 'spin_chance_adjust',
    targetUserId: params.targetUserId,
    delta: params.delta,
    reason: params.reason || '',
    requestId: params.requestId,
  });
  if (!data.ok) {
    return {
      ok: false,
      error: typeof data.error === 'string' ? data.error : `Failed (${data.status})`,
    };
  }
  return {
    ok: true,
    duplicate: Boolean(data.duplicate),
    targetUserId: typeof data.targetUserId === 'string' ? data.targetUserId : params.targetUserId,
    balanceBefore: typeof data.balanceBefore === 'number' ? data.balanceBefore : undefined,
    balanceAfter: typeof data.balanceAfter === 'number' ? data.balanceAfter : undefined,
    delta: typeof data.delta === 'number' ? data.delta : params.delta,
    grant: data.grant as SpinChanceGrantRecord | undefined,
  };
}

export async function resetAdminUserSpinsTodayApi(
  adminPin: string,
  targetUserId: string,
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const data = await postAdminGiftCodeRequest({
    adminPin,
    action: 'lucky_spin_user_reset',
    targetUserId,
  });
  if (!data.ok) {
    return {
      ok: false,
      error: typeof data.error === 'string' ? data.error : `Failed (${data.status})`,
    };
  }
  return {
    ok: true,
    message: typeof data.message === 'string' ? data.message : 'Reset completed.',
  };
}

export async function resetAdminAllSpinsTodayApi(
  adminPin: string,
): Promise<{ ok: boolean; resetAt?: string; message?: string; error?: string }> {
  const data = await postAdminGiftCodeRequest({
    adminPin,
    action: 'lucky_spin_reset_all_today',
  });
  if (!data.ok) {
    return {
      ok: false,
      error: typeof data.error === 'string' ? data.error : `Failed (${data.status})`,
    };
  }
  return {
    ok: true,
    resetAt: typeof data.resetAt === 'string' ? data.resetAt : undefined,
    message: typeof data.message === 'string' ? data.message : 'All today spins reset.',
  };
}






