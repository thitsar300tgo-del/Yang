import type {
  GameItem,
  OrderRecord,
  OrderStatus,
  PaymentAccount,
  PromoSlide,
  RechargeRecord,
  ServerRegion,
  ShopSettings,
  SpinWheelSegment,
  SpinWheelSettings,
  SupportContactSettings,
  UserAccount,
  VipClaimRecord,
  VipTier,
} from '../types/store';
import { hashSecret, sanitizeMediaUrl } from '../utils/crypto';
import { compressImageToBlob } from '../utils/imageHelper';
import { deriveUserIdFromPhone, normalizePhone } from '../utils/phone';
import { getMyanmarDateKey, resolveSpinWheelSettings } from '../utils/spinWheel';
import { normalizeStoreThemeHex } from '../utils/storeTheme';
import { sanitizeVipClaims, sanitizeVipTiers } from '../utils/vip';
import {
  isSupabaseConfigured,
  supabase,
  uploadReceiptToStorage,
} from './supabaseClient';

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
  reviewed_at?: string | null;
  created_at: string;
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
  const str = typeof raw === 'string' ? raw : '';
  const lower = str.trim().toLowerCase();
  if (str === 'အတည်ပြုပြီး' || lower === 'approved' || lower === 'completed') {
    return 'အတည်ပြုပြီး';
  }
  if (
    str === 'လုပ်ဆောင်နေပါသည်' ||
    lower === 'processing' ||
    lower === 'in_progress'
  ) {
    return 'လုပ်ဆောင်နေပါသည်';
  }
  if (str === 'ပယ်ဖျက်ပြီး' || lower === 'rejected' || lower === 'cancelled' || lower === 'refunded') {
    return 'ပယ်ဖျက်ပြီး';
  }
  return 'စစ်ဆေးဆဲ';
}

function normalizeServer(raw: string | null | undefined): ServerRegion {
  return raw === 'Myanmar' ? 'Myanmar' : 'Global';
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
    status: effectiveStatus,
    adminNote: row.admin_note || undefined,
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
    adminNote: row.admin_note || undefined,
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

export interface CloudSnapshot {
  orders: OrderRecord[];
  recharges: RechargeRecord[];
  shopSettings?: Partial<ShopSettings>;
  games?: GameItem[];
  paymentAccounts?: PaymentAccount[];
  promoSlides?: PromoSlide[];
  vipClaims?: VipClaimRecord[];
  userWalletBalance?: number;
  userSpinsUsedToday?: number;
}

export async function fetchCloudSnapshot(
  userId?: string,
): Promise<CloudSnapshot | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  const [ordersRes, rechargesRes, settingsRes, userRes, vipClaimsRes] = await Promise.all([
    supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('recharges')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('shop_settings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle(),
    userId
      ? Promise.resolve(
          supabase
            .from('users_activity')
            .select('user_id, account_name, phone_number, email, wallet_balance, last_login_at')
            .eq('user_id', userId)
            .maybeSingle(),
        ).catch(() => ({ data: null, error: null }))
      : Promise.resolve({ data: null, error: null }),
    Promise.resolve(
      supabase
        .from('vip_claims')
        .select('*')
        .order('claimed_at', { ascending: false })
        .limit(200),
    ).catch(() => ({ data: null, error: null })),
  ]);

  if (ordersRes.error || rechargesRes.error) {
    throw ordersRes.error || rechargesRes.error;
  }

  const orders = ((ordersRes.data || []) as DbOrderRow[]).map(mapOrderRowToRecord);
  const recharges = ((rechargesRes.data || []) as DbRechargeRow[]).map(
    mapRechargeRowToRecord,
  );

  let shopSettings: Partial<ShopSettings> | undefined;
  let games: GameItem[] | undefined;
  let paymentAccounts: PaymentAccount[] | undefined;
  let promoSlides: PromoSlide[] | undefined;
  let vipClaims: VipClaimRecord[] | undefined;

  if (!vipClaimsRes.error && Array.isArray(vipClaimsRes.data)) {
    vipClaims = (vipClaimsRes.data as DbVipClaimRow[]).map(mapVipClaimRowToRecord);
  }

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
      vipClaims === undefined &&
      rawSupportObj &&
      Array.isArray(rawSupportObj.vipClaimsFallback)
    ) {
      vipClaims = sanitizeVipClaims(rawSupportObj.vipClaimsFallback);
    }

    let spinWheel: SpinWheelSettings | undefined;
    if (s.spin_wheel && typeof s.spin_wheel === 'object' && !Array.isArray(s.spin_wheel)) {
      spinWheel = resolveSpinWheelSettings(s.spin_wheel);
    } else if (
      rawSupportObj &&
      rawSupportObj.spinWheelFallback &&
      typeof rawSupportObj.spinWheelFallback === 'object'
    ) {
      spinWheel = resolveSpinWheelSettings(rawSupportObj.spinWheelFallback);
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
          packages: {
            Global: Array.isArray(g.packages?.Global) ? g.packages.Global : [],
            Myanmar: Array.isArray(g.packages?.Myanmar) ? g.packages.Myanmar : [],
          },
        }));
    }
    if (Array.isArray(s.payment_methods) && s.payment_methods.length > 0) {
      paymentAccounts = s.payment_methods
        .filter((p): p is PaymentAccount => Boolean(p && typeof p === 'object'))
        .map((p) => ({
          ...p,
          provider: p.provider || 'Payment',
          accountNumber: p.accountNumber || '',
          accountName: p.accountName || '',
          shortCode: p.shortCode || 'PAY',
          guideSteps: Array.isArray(p.guideSteps) ? p.guideSteps : [],
        }));
    }
    if (Array.isArray(s.promotions) && s.promotions.length > 0) {
      promoSlides = s.promotions.filter((sl): sl is PromoSlide =>
        Boolean(sl && typeof sl === 'object'),
      );
    }
  }

  let userSpinsUsedToday: number | undefined;
  if (userId && settingsRes.data) {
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
      const entry = (usage.counts as Record<string, unknown>)[userId] as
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

  const userWalletBalance =
    !userRes.error &&
    userRes.data &&
    typeof (userRes.data as { wallet_balance?: unknown }).wallet_balance === 'number'
      ? (userRes.data as { wallet_balance: number }).wallet_balance
      : undefined;

  return {
    orders,
    recharges,
    shopSettings,
    games,
    paymentAccounts,
    promoSlides,
    vipClaims,
    userWalletBalance,
    userSpinsUsedToday,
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
    }
  } catch (err) {
    if (err instanceof Error && err.message === DUPLICATE_ACCOUNT_ERROR) {
      throw err;
    }
    // Non-fatal if RPC is not installed yet
  }

  // 2. Check profiles table directly (safe non-fatal try/catch)
  try {
    const { data: phoneMatch } = await supabase
      .from('profiles')
      .select('id')
      .eq('phone_number', normalizedPhone)
      .limit(1)
      .maybeSingle();

    if (phoneMatch) {
      throw new Error(DUPLICATE_ACCOUNT_ERROR);
    }

    const { data: emailMatch } = await supabase
      .from('profiles')
      .select('id')
      .ilike('email', cleanEmail)
      .limit(1)
      .maybeSingle();

    if (emailMatch) {
      throw new Error(DUPLICATE_ACCOUNT_ERROR);
    }
  } catch (err) {
    if (err instanceof Error && err.message === DUPLICATE_ACCOUNT_ERROR) {
      throw err;
    }
  }

  // 3. Check users_activity table directly (safe non-fatal try/catch)
  try {
    const { data: actPhone } = await supabase
      .from('users_activity')
      .select('user_id')
      .eq('phone_number', normalizedPhone)
      .limit(1)
      .maybeSingle();

    if (actPhone) {
      throw new Error(DUPLICATE_ACCOUNT_ERROR);
    }

    const { data: actEmail } = await supabase
      .from('users_activity')
      .select('user_id')
      .ilike('email', cleanEmail)
      .limit(1)
      .maybeSingle();

    if (actEmail) {
      throw new Error(DUPLICATE_ACCOUNT_ERROR);
    }
  } catch (err) {
    if (err instanceof Error && err.message === DUPLICATE_ACCOUNT_ERROR) {
      throw err;
    }
  }

  // 4. Local directory fallback (covers preview instances where RLS blocks anon reads)
  const localMatch = readLocalDirectory().find(
    (entry) =>
      entry.phone === normalizedPhone ||
      entry.email.toLowerCase() === cleanEmail,
  );
  if (localMatch) {
    throw new Error(DUPLICATE_ACCOUNT_ERROR);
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
}): Promise<{
  account: UserAccount;
  walletBalance?: number;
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

  return {
    account: {
      userId,
      name: cleanName,
      phone: normalizedPhone,
      email: cleanEmail,
      verifiedAt: nowIso,
      lastLoginAt: nowIso,
    },
    walletBalance,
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

  saveLocalDirectoryEntry({
    phone: normalizedPhone,
    email: resolved.email,
    name: resolvedName,
  });

  return {
    account: {
      userId,
      name: resolvedName,
      phone: normalizedPhone,
      email: resolved.email,
      verifiedAt: data.user.email_confirmed_at || nowIso,
      lastLoginAt: nowIso,
    },
    walletBalance,
  };
}

export async function syncShopSettingsToCloud(params: {
  shopSettings: ShopSettings;
  games: GameItem[];
  paymentAccounts: PaymentAccount[];
  promoSlides: PromoSlide[];
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;

  const basePayload = {
    id: 'default',
    shop_name: params.shopSettings.shopName,
    shop_tagline: params.shopSettings.shopTagline,
    shop_bio: params.shopSettings.shopBio,
    logo_url: sanitizeMediaUrl(params.shopSettings.shopLogo) || null,
    bg_theme: normalizeStoreThemeHex(params.shopSettings.bgColor),
    admin_pin_hash: params.shopSettings.adminPinHash || null,
    custom_items: params.games,
    payment_methods: params.paymentAccounts,
    promotions: params.promoSlides,
    updated_at: new Date().toISOString(),
  };

  let existingSupportObj: Record<string, unknown> = {};
  try {
    const { data: existingRow } = await supabase
      .from('shop_settings')
      .select('support_contact')
      .eq('id', 'default')
      .maybeSingle();
    if (
      existingRow?.support_contact &&
      typeof existingRow.support_contact === 'object' &&
      !Array.isArray(existingRow.support_contact)
    ) {
      existingSupportObj = existingRow.support_contact as Record<string, unknown>;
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

  const supportWithFallback: Record<string, unknown> = {
    ...(existingSupportObj.vipClaimsFallback !== undefined
      ? { vipClaimsFallback: existingSupportObj.vipClaimsFallback }
      : {}),
    ...(existingSupportObj.spinUsageByDay !== undefined
      ? { spinUsageByDay: existingSupportObj.spinUsageByDay }
      : {}),
    ...(params.shopSettings.supportContact || {}),
    ...(vipPayload ? { vipLevelsFallback: vipPayload } : {}),
    ...(spinWheelPayload ? { spinWheelFallback: spinWheelPayload } : {}),
  };

  const fullPayload = {
    ...basePayload,
    support_contact: supportWithFallback,
    ...(vipPayload ? { vip_levels: vipPayload } : {}),
    ...(spinWheelPayload ? { spin_wheel: spinWheelPayload } : {}),
  };

  let { error } = await supabase.from('shop_settings').upsert(fullPayload, {
    onConflict: 'id',
  });

  if (
    error &&
    (error.message?.includes('spin_wheel') || error.message?.includes('vip_levels'))
  ) {
    const { spin_wheel: _omitSpin, vip_levels: _omitVip, ...compatPayload } = fullPayload;
    const retryCompat = await supabase
      .from('shop_settings')
      .upsert(compatPayload, { onConflict: 'id' });
    error = retryCompat.error;
  }

  if (error) {
    if (error.message?.includes('support_contact')) {
      const retry = await supabase
        .from('shop_settings')
        .upsert(basePayload, { onConflict: 'id' });
      if (retry.error) throw retry.error;
      return;
    }
    throw error;
  }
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
}): Promise<OrderRecord> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured');
  }

  let strategy = cachedOrderRpcStrategy || 'full19';

  if (strategy === 'full19') {
    const rpcRes = await supabase.rpc('place_order_atomic', {
      p_id: params.id,
      p_user_id: params.user?.userId || null,
      p_user_name: params.user?.name || null,
      p_user_phone: params.user?.phone || null,
      p_user_email: params.user?.email || null,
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
    });

    if (!rpcRes.error && rpcRes.data) {
      cachedOrderRpcStrategy = 'full19';
      const mapped = mapOrderRowToRecord(rpcRes.data as DbOrderRow);
      return {
        ...mapped,
        originalPriceMmk: mapped.originalPriceMmk ?? params.originalPriceMmk,
        discountPercent: mapped.discountPercent ?? params.discountPercent,
        discountAmountMmk: mapped.discountAmountMmk ?? params.discountAmountMmk,
        vipLevelName: mapped.vipLevelName ?? params.vipLevelName,
      };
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
    const rpcRes = await supabase.rpc('place_order_atomic', {
      p_id: params.id,
      p_user_id: params.user?.userId || null,
      p_user_name: params.user?.name || null,
      p_user_phone: params.user?.phone || null,
      p_user_email: params.user?.email || null,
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
    });

    if (!rpcRes.error && rpcRes.data) {
      cachedOrderRpcStrategy = 'legacy15';
      const mapped = mapOrderRowToRecord(rpcRes.data as DbOrderRow);
      return {
        ...mapped,
        originalPriceMmk: mapped.originalPriceMmk ?? params.originalPriceMmk,
        discountPercent: mapped.discountPercent ?? params.discountPercent,
        discountAmountMmk: mapped.discountAmountMmk ?? params.discountAmountMmk,
        vipLevelName: mapped.vipLevelName ?? params.vipLevelName,
      };
    }

    if (rpcRes.error?.message?.toLowerCase().includes('insufficient wallet balance')) {
      throw new Error('Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။');
    }

    strategy = 'direct';
  }

  // Fallback if SQL RPC hasn't been installed yet: direct insert using sequence default
  const baseInsert = {
    id: params.id,
    user_id: params.user?.userId || null,
    user_name: params.user?.name || null,
    user_phone: params.user?.phone || null,
    user_email: params.user?.email || null,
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

  let { data: inserted, error: insertErr } = await supabase
    .from('orders')
    .insert(cachedOrderInsertCols === 'base' ? baseInsert : fullInsert)
    .select()
    .single();

  if (
    insertErr &&
    cachedOrderInsertCols !== 'base' &&
    (insertErr.message?.includes('original_amount') ||
      insertErr.message?.includes('discount_percent') ||
      insertErr.message?.includes('vip_level'))
  ) {
    cachedOrderInsertCols = 'base';
    const retry = await supabase
      .from('orders')
      .insert(baseInsert)
      .select()
      .single();
    inserted = retry.data;
    insertErr = retry.error;
  } else if (!insertErr && cachedOrderInsertCols === null) {
    cachedOrderInsertCols = 'full';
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
  return {
    ...mapped,
    originalPriceMmk: mapped.originalPriceMmk ?? params.originalPriceMmk,
    discountPercent: mapped.discountPercent ?? params.discountPercent,
    discountAmountMmk: mapped.discountAmountMmk ?? params.discountAmountMmk,
    vipLevelName: mapped.vipLevelName ?? params.vipLevelName,
  };
}

export async function createCloudRecharge(params: {
  id: string;
  user: UserAccount | null;
  amountMmk: number;
  provider: string;
  accountNumber: string;
  receiptFile?: File;
  precompressedBlob?: Blob;
  receiptName?: string;
}): Promise<RechargeRecord> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured');
  }

  let receiptUrl: string | null = null;
  if (params.precompressedBlob || params.receiptFile) {
    const blobToUpload =
      params.precompressedBlob ||
      (params.receiptFile ? await compressImageToBlob(params.receiptFile, 840) : null);
    if (blobToUpload) {
      const uploaded = await uploadReceiptToStorage(blobToUpload, {
        folder: 'slips',
        fileName: params.receiptName || params.receiptFile?.name || 'receipt.jpg',
      });
      receiptUrl = uploaded.publicUrl;
    }
  }

  const { data: inserted, error } = await supabase
    .from('recharges')
    .insert({
      id: params.id,
      user_id: params.user?.userId || null,
      user_name: params.user?.name || null,
      user_phone: params.user?.phone || null,
      user_email: params.user?.email || null,
      payment_method: params.provider,
      account_number: params.accountNumber,
      amount: params.amountMmk,
      receipt_url: receiptUrl,
      receipt_name: params.receiptName || params.receiptFile?.name || null,
      status: 'စစ်ဆေးဆဲ',
    })
    .select()
    .single();

  if (error) {
    const detail = [error.message, error.details, error.hint]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join(' · ');
    throw new Error(`Database Error (recharges): ${detail || 'Insert failed'}`);
  }
  return mapRechargeRowToRecord(inserted as DbRechargeRow);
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
    const res = await fetch('/api/telegram/notify-recharge', {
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
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      reason?: string;
      warning?: string;
      fallbackToText?: boolean;
      skipped?: boolean;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        skipped: data.skipped,
        error: data.error || data.reason || `Telegram API HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      fallbackToText: data.fallbackToText,
      warning: data.warning,
    };
  } catch (err) {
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
    const res = await fetch('/api/telegram/notify-order', {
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
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      reason?: string;
      skipped?: boolean;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        skipped: data.skipped,
        error: data.error || data.reason || `Telegram API HTTP ${res.status}`,
      };
    }

    return { ok: true };
  } catch (err) {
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

  const rpcRes = await supabase.rpc('admin_approve_recharge_atomic', {
    p_recharge_id: rechargeId,
  });

  if (!rpcRes.error && rpcRes.data) {
    return mapRechargeRowToRecord(rpcRes.data as DbRechargeRow);
  }

  // Fallback guarded transition if SQL RPC isn't present
  const nowIso = new Date().toISOString();
  let { data: updated, error } = await supabase
    .from('recharges')
    .update({ status: 'အတည်ပြုပြီး', reviewed_at: nowIso })
    .eq('id', rechargeId)
    .eq('status', 'စစ်ဆေးဆဲ')
    .select()
    .maybeSingle();

  if (error && error.message?.includes('reviewed_at')) {
    const retry = await supabase
      .from('recharges')
      .update({ status: 'အတည်ပြုပြီး' })
      .eq('id', rechargeId)
      .eq('status', 'စစ်ဆေးဆဲ')
      .select()
      .maybeSingle();
    updated = retry.data;
    error = retry.error;
  }

  if (error) throw error;
  if (!updated) return null;
  const row = updated as DbRechargeRow;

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
          (Number(row.amount) || 0);
        await supabase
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

  const { data: updated, error } = await supabase
    .from('recharges')
    .update({
      status: 'ပယ်ဖျက်ပြီး',
      admin_note: adminNote,
    })
    .eq('id', rechargeId)
    .eq('status', 'စစ်ဆေးဆဲ')
    .select()
    .maybeSingle();

  if (error) throw error;
  return updated ? mapRechargeRowToRecord(updated as DbRechargeRow) : null;
}

export async function approveCloudOrder(
  orderId: string,
): Promise<OrderRecord | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  const { data: updated, error } = await supabase
    .from('orders')
    .update({ status: 'အတည်ပြုပြီး', reviewed_by: 'admin_panel' })
    .eq('id', orderId)
    .in('status', ['စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'pending', 'processing'])
    .select()
    .maybeSingle();

  if (error) throw error;
  return updated ? mapOrderRowToRecord(updated as DbOrderRow) : null;
}

export async function rejectCloudOrder(
  orderId: string,
  adminNote: string,
): Promise<OrderRecord | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  const rpcRes = await supabase.rpc('admin_reject_order_atomic', {
    p_order_id: orderId,
    p_admin_note: adminNote,
  });

  if (!rpcRes.error && rpcRes.data) {
    return mapOrderRowToRecord(rpcRes.data as DbOrderRow);
  }

  const { data: updated, error } = await supabase
    .from('orders')
    .update({
      status: 'ပယ်ဖျက်ပြီး',
      admin_note: adminNote,
      reviewed_by: 'admin_panel',
    })
    .eq('id', orderId)
    .in('status', ['စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'pending', 'processing'])
    .select()
    .maybeSingle();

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
  bonusAmountMmk?: number;
  walletBalance?: number | null;
  spinsUsedToday?: number;
  dailyLimitPerUser?: number;
  todayApprovedDepositMmk?: number;
  earnedSpinsToday?: number | null;
  remainingSpinsToday?: number | null;
  error?: string;
}

export async function playCloudSpinWheel(params: {
  user: UserAccount;
}): Promise<PlaySpinWheelResponse> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Supabase is not configured' };
  }

  let accessToken: string | undefined;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    accessToken = sessionData?.session?.access_token;
  } catch {
    // Proceed cleanly if session fetch fails
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch('/api/spin-wheel/play', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      userId: params.user.userId,
      userName: params.user.name,
      userPhone: params.user.phone,
      userEmail: params.user.email,
    }),
  });

  const data = (await res.json().catch(() => null)) as PlaySpinWheelResponse | null;
  if (!res.ok || !data) {
    return {
      ok: false,
      error: data?.error || `Spin Wheel error (HTTP ${res.status})`,
    };
  }
  return data;
}
