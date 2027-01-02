import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SpinWheelSettings } from '../../src/types/store.js';
import {
  DEFAULT_SPIN_WHEEL_SETTINGS,
  HUB_SPIN_EV_SUMMARY,
  HUB_SPIN_MAX_REWARD_MMK,
  HUB_SPIN_SEGMENT_MAP,
  HUB_SPIN_SEGMENTS,
  LUCKY_SPIN_MAX_PRIZE_MMK,
  LUCKY_SPIN_SCHEMA_VERSION,
  computeEarnedSpinsFromRechargeAmount,
  computeSpinEligibility,
  getMyanmarDateKey,
  getRecordMyanmarDateKey,
  isApprovedRechargeStatus,
  mapSpinWheelSegmentsToHubSegments,
  needsLuckySpinSchemaUpgrade,
  resolveSpinWheelSettings,
  selectHubSpinSegmentWeighted,
  selectSpinWheelWinner,
} from '../../src/utils/spinWheel.js';
import { deriveUserIdFromPhone, normalizePhone } from '../../src/utils/phone.js';
import {
  DEFAULT_BAN_REASON,
  formatAccountBannedMessage,
} from '../../src/utils/ban.js';
import {
  DEFAULT_WARNING_REASON,
  normalizeWarningLevel,
} from '../../src/utils/warning.js';
import type {
  ReferralRecord,
  ReferralSettings,
  WalletHistoryRecord,
} from '../../src/types/store.js';
import {
  DEFAULT_REFERRAL_SETTINGS,
  computeReferralStats,
  computeTopReferrers,
  generateReferralCode,
  getPerMemberReferralReward,
  isReferralClaimable,
  normalizeReferralCode,
  sanitizeReferralSettings,
} from '../../src/utils/referral.js';
import type {
  GameRewardTier,
  GameSessionSummary,
  HubSpinEntryType,
  HubSpinHistoryRecord,
  HubSpinPrizeType,
  MiniGameId,
  SpinChanceAccountSummary,
  SpinChanceGrantRecord,
  TicketPackId,
} from '../../src/types/store.js';
import {
  ARCADE_SCORE_GAME_IDS,
  DEFAULT_MINI_GAME_CONFIGS,
  GAME_TICKET_PACKS,
  GAME_TICKET_PACK_MAP,
  MAX_GAME_REWARD_MMK,
  MINI_GAME_ORDER,
  TICKET_COST_PER_PLAY,
  evaluateGameReward,
  getMiniGameConfig,
  isValidArcadeScoreGameId,
  isValidMiniGameId,
  isValidTicketPackId,
  sanitizeGamesHubSettings,
} from '../../src/utils/gamesHub.js';
import type {
  GiftCodeRecord,
  GiftCodeRedemptionRecord,
  GiftCodeType,
} from '../../src/types/store.js';
import {
  generateRandomSplitSlices,
  getGiftCodeRemainingUses,
  getGiftCodeStatus,
  mapGiftCodeErrorCode,
  normalizeGiftCode,
  normalizeGiftCodeType,
  validateGiftCodeFormat,
  validateGiftCodeInput,
} from '../../src/utils/giftCodes.js';

function cleanEnvValue(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export const TELEGRAM_BOT_TOKEN = cleanEnvValue(process.env.TELEGRAM_BOT_TOKEN);
export const TELEGRAM_CHAT_ID = cleanEnvValue(process.env.TELEGRAM_CHAT_ID);
export const TELEGRAM_ADMIN_USER_ID = cleanEnvValue(
  process.env.TELEGRAM_ADMIN_USER_ID,
);
export const TELEGRAM_WEBHOOK_SECRET = cleanEnvValue(
  process.env.TELEGRAM_WEBHOOK_SECRET,
);
export const TELEGRAM_USE_WEBHOOK =
  cleanEnvValue(process.env.TELEGRAM_USE_WEBHOOK).toLowerCase() === 'true';

function isAuthorizedTelegramAdminUser(userId: number | string | null | undefined): boolean {
  if (!TELEGRAM_ADMIN_USER_ID) return true;
  const allowedIds = TELEGRAM_ADMIN_USER_ID.split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  if (allowedIds.length === 0) return true;
  const actual = userId !== null && userId !== undefined ? String(userId).trim() : '';
  return Boolean(actual && allowedIds.includes(actual));
}

const DEFAULT_SUPABASE_URL = 'https://oegxdymcqrhetlyxjptu.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_JzjmjxOfGJazmq_HwCkgEA_Mh1ghVpS';
const DEFAULT_ADMIN_PIN = '1234';

export const SUPABASE_URL =
  cleanEnvValue(process.env.SUPABASE_URL) ||
  cleanEnvValue(process.env.VITE_SUPABASE_URL) ||
  DEFAULT_SUPABASE_URL;

export const SUPABASE_SERVICE_ROLE_KEY = cleanEnvValue(
  process.env.SUPABASE_SERVICE_ROLE_KEY,
);
export const HAS_SERVICE_ROLE_KEY = Boolean(SUPABASE_SERVICE_ROLE_KEY);

const SUPABASE_KEY =
  SUPABASE_SERVICE_ROLE_KEY ||
  cleanEnvValue(process.env.SUPABASE_ANON_KEY) ||
  cleanEnvValue(process.env.VITE_SUPABASE_ANON_KEY) ||
  DEFAULT_SUPABASE_ANON_KEY;

const DEFAULT_REJECT_NOTE =
  'ငွေဖြည့်သွင်းမှု အချက်အလက် မကိုက်ညီပါသဖြင့် ပယ်ဖျက်ထားပါသည်။';
const DEFAULT_ORDER_REJECT_NOTE =
  'Order ပယ်ဖျက်ပြီး Wallet ထဲသို့ ငွေပြန်အမ်းပြီးပါပြီ။';
const PROCESSING_REVIEWER_PREFIX = '[PROCESSING]';

export interface DbRechargeRow {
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
  telegram_chat_id: string | null;
  telegram_message_id: number | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  wallet_credited?: boolean;
}

export interface DbOrderRow {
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
  telegram_chat_id: string | null;
  telegram_message_id: number | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  input_mode?: string | null;
  id_label?: string | null;
  server_id_label?: string | null;
}

export interface DbBannedUserRow {
  id: string;
  user_id: string | null;
  email: string | null;
  phone: string | null;
  user_name: string | null;
  reason: string;
  banned_by: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbUserWarningRow {
  id: string;
  user_id: string | null;
  email: string | null;
  phone: string | null;
  user_name: string | null;
  warning_level: number;
  reason: string;
  custom_message: string | null;
  sent_by: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface TelegramUser {
  id: number;
  is_bot?: boolean;
  username?: string;
  first_name?: string;
  last_name?: string;
}

interface TelegramMessage {
  message_id: number;
  chat: { id: number | string };
  from?: TelegramUser;
  text?: string;
  caption?: string;
  photo?: unknown[];
  reply_to_message?: TelegramMessage;
}

interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  data?: string;
}

export interface TelegramUpdate {
  update_id: number;
  callback_query?: TelegramCallbackQuery;
  message?: TelegramMessage;
  edited_message?: TelegramMessage;
}

interface TelegramApiResponse<T = unknown> {
  ok: boolean;
  error_code?: number;
  result?: T;
  description?: string;
}

export interface HandlerResult {
  statusCode: number;
  payload: Record<string, unknown>;
}

export const supabaseAdmin: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

const promptMessageToRechargeId = new Map<number, string>();
const promptMessageToOrderId = new Map<number, string>();
const promptMessageToDeductTarget = new Map<
  number,
  { kind: 'order' | 'recharge'; id: string }
>();
const recentRechargePayloads = new Map<string, DbRechargeRow>();
const recentOrderPayloads = new Map<string, DbOrderRow>();
const inFlightTelegramCallbackLocks = new Set<string>();
const WALLET_CREDITED_MARKER = '[WALLET_OK]';
const creditedRechargeIds = new Set<string>();
const creditedRechargeRefs = new Set<string>();
const inFlightRechargeApproveIds = new Set<string>();
const completedAdjustmentIds = new Set<string>();
const inFlightAdjustmentIds = new Set<string>();
const inFlightReferralApplyKeys = new Set<string>();
const inFlightReferralCreditKeys = new Set<string>();
const inFlightReferralClaimKeys = new Set<string>();
const inFlightGamePurchaseIds = new Set<string>();
const inFlightGameSessionIds = new Set<string>();
const inFlightGameCompleteIds = new Set<string>();
const ALLOWED_SCORE_MINI_GAME_IDS = new Set<string>(ARCADE_SCORE_GAME_IDS);
const TELEGRAM_CALLBACK_MAX_BYTES = 64;
const spinPlayLocks = new Set<string>();
const spinUsageTodayCache = new Map<
  string,
  { dateKey: string; count: number; lastAt: string }
>();
const spinUserMutexQueue = new Map<string, Promise<void>>();
const spinUserRateLimitMap = new Map<string, { windowStartMs: number; count: number; lastSpinMs: number }>();

interface PendingTelegramDeleteRequest {
  token: string;
  chatId: string;
  userId?: string;
  phone?: string;
  email?: string;
  userName?: string;
  walletBalance: number;
  createdAtMs: number;
}

const pendingDeleteAccountRequests = new Map<string, PendingTelegramDeleteRequest>();
const PENDING_DELETE_TTL_MS = 15 * 60 * 1000;

function cleanupExpiredDeleteRequests(): void {
  const now = Date.now();
  for (const [token, entry] of pendingDeleteAccountRequests.entries()) {
    if (now - entry.createdAtMs > PENDING_DELETE_TTL_MS) {
      pendingDeleteAccountRequests.delete(token);
    }
  }
}

function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isSafeReceiptUrl(rawUrl: string | null | undefined): rawUrl is string {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    const supabaseHost = new URL(SUPABASE_URL).hostname.toLowerCase();
    return (
      host === supabaseHost ||
      host.endsWith('.supabase.co') ||
      host.endsWith('.supabase.in')
    );
  } catch {
    return false;
  }
}

function truncatePlainText(raw: string | null | undefined, maxLen: number): string {
  if (!raw) return '';
  const clean = String(raw).trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 3))}...`;
}

function formatReviewerName(user: TelegramUser | undefined): string {
  if (!user) return 'telegram_bot';
  if (user.username) return `@${user.username}`;
  const full = [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
  return full || `tg_${user.id}`;
}

function formatMmkAmount(amount: number): string {
  return `${Number(amount || 0).toLocaleString('en-US')} MMK`;
}

function formatReadableTimestamp(isoStr: string | null | undefined): string {
  const date = isoStr ? new Date(isoStr) : new Date();
  if (Number.isNaN(date.getTime())) return isoStr || '';
  return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

function normalizeTextField(val: unknown, maxLen = 160): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function verifyPbkdf2Hash(plainText: string, storedHash: string): boolean {
  const normalized = plainText.trim();
  if (!storedHash || !storedHash.startsWith('pbkdf2_sha256$')) {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 4) return false;
  const iterations = Number(parts[1]);
  const saltHex = parts[2];
  const expectedHex = parts[3];
  if (
    !Number.isFinite(iterations) ||
    iterations < 10_000 ||
    !/^[0-9a-fA-F]+$/.test(saltHex) ||
    !/^[0-9a-fA-F]+$/.test(expectedHex)
  ) {
    return false;
  }
  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  const candidate = crypto.pbkdf2Sync(normalized, salt, iterations, 32, 'sha256');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export async function verifyAdminPinServer(candidatePin: unknown): Promise<boolean> {
  const clean = typeof candidatePin === 'string' ? candidatePin.trim() : '';
  if (!clean || clean.length > 64) return false;

  const { data } = await supabaseAdmin
    .from('shop_settings')
    .select('admin_pin_hash')
    .eq('id', 'default')
    .maybeSingle();

  const storedHash =
    data && typeof (data as { admin_pin_hash?: unknown }).admin_pin_hash === 'string'
      ? (data as { admin_pin_hash: string }).admin_pin_hash.trim()
      : '';

  if (storedHash) {
    return verifyPbkdf2Hash(clean, storedHash);
  }
  return clean === DEFAULT_ADMIN_PIN;
}

async function findActiveBanOnServer(params: {
  userId?: string | null;
  phone?: string | null;
  email?: string | null;
}): Promise<DbBannedUserRow | null> {
  const cleanUserId = normalizeTextField(params.userId, 120);
  const rawPhone = normalizeTextField(params.phone, 40);
  const cleanPhone = rawPhone ? normalizePhone(rawPhone) : '';
  const rawEmail = normalizeTextField(params.email, 160);
  const cleanEmail = rawEmail ? rawEmail.toLowerCase() : '';

  const checks: Array<PromiseLike<{ data: DbBannedUserRow | null; error: unknown }>> = [];
  if (cleanUserId) {
    checks.push(
      supabaseAdmin
        .from('banned_users')
        .select('*')
        .eq('is_active', true)
        .eq('user_id', cleanUserId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    );
  }
  if (cleanPhone) {
    checks.push(
      supabaseAdmin
        .from('banned_users')
        .select('*')
        .eq('is_active', true)
        .eq('phone', cleanPhone)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    );
  }
  if (cleanEmail) {
    checks.push(
      supabaseAdmin
        .from('banned_users')
        .select('*')
        .eq('is_active', true)
        .ilike('email', cleanEmail)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    );
  }

  if (checks.length === 0) return null;
  try {
    const results = await Promise.all(checks);
    for (const res of results) {
      if (!res.error && res.data) {
        return res.data;
      }
    }
  } catch {
    // Non-fatal if banned_users table is not migrated yet
  }
  return null;
}

function buildRechargeMessageHtml(row: DbRechargeRow): string {
  const statusUpper = (row.status || '').trim();
  const isApproved =
    statusUpper === 'အတည်ပြုပြီး' ||
    statusUpper === 'ပြီးစီးပါပြီ' ||
    statusUpper.toLowerCase() === 'approved' ||
    statusUpper.toLowerCase() === 'completed';
  const isRejected =
    statusUpper === 'ပယ်ဖျက်ပြီး' ||
    statusUpper.toLowerCase() === 'rejected' ||
    statusUpper.toLowerCase() === 'cancelled';

  const reviewerLabel = formatStoredReviewer(row.reviewed_by)
    ? truncatePlainText(formatStoredReviewer(row.reviewed_by), 48)
    : 'Admin';
  const headerLine = isApproved
    ? `✅ <b>RECHARGE COMPLETED — ${escapeHtml(row.recharge_code)}</b>`
    : isRejected
      ? `❌ <b>RECHARGE REJECTED — ${escapeHtml(row.recharge_code)}</b>`
      : `💰 <b>NEW RECHARGE REQUEST — ${escapeHtml(row.recharge_code)}</b>`;

  const statusLabel = isApproved
    ? `✅ အတည်ပြုပြီး (Approved by ${escapeHtml(reviewerLabel)})`
    : isRejected
      ? `❌ ပယ်ဖျက်ပြီး (Rejected by ${escapeHtml(reviewerLabel)})`
      : '⏳ စစ်ဆေးဆဲ (Admin အတည်ပြုရန် စောင့်ဆိုင်းနေသည်)';

  const renderMessage = (noteMaxLen: number): string => {
    const lines = [
      headerLine,
      '',
      `🆔 <b>Code:</b> <code>${escapeHtml(truncatePlainText(row.recharge_code, 40))}</code>`,
      `👤 <b>Name:</b> ${escapeHtml(truncatePlainText(row.user_name || 'Guest', 60))}`,
      `📞 <b>Phone:</b> <code>${escapeHtml(truncatePlainText(row.user_phone || '-', 32))}</code>`,
      `💳 <b>Payment:</b> ${escapeHtml(truncatePlainText(row.payment_method, 48))} (<code>${escapeHtml(truncatePlainText(row.account_number, 48))}</code>)`,
      `💵 <b>Amount:</b> <b>+${escapeHtml(formatMmkAmount(row.amount))}</b>`,
      `📌 <b>Status:</b> ${statusLabel}`,
    ];

    if (isSafeReceiptUrl(row.receipt_url)) {
      lines.push(`🖼 <b>Receipt:</b> <a href="${escapeHtml(row.receipt_url)}">View Receipt Image</a>`);
    }

    if (row.admin_note) {
      lines.push(`📝 <b>Admin Note:</b> ${escapeHtml(truncatePlainText(row.admin_note, noteMaxLen))}`);
    }

    if (row.reviewed_by && (isApproved || isRejected)) {
      lines.push(
        `👮 <b>Reviewed by:</b> ${escapeHtml(truncatePlainText(formatStoredReviewer(row.reviewed_by) || 'Admin', 48))} · ${escapeHtml(
          formatReadableTimestamp(row.reviewed_at),
        )}`,
      );
    } else {
      lines.push(`🕒 <b>Created:</b> ${escapeHtml(formatReadableTimestamp(row.created_at))}`);
    }

    if (isRejected) {
      lines.push('');
      lines.push('💬 <i>မှတ်ချက်ပြောင်းလဲ/ထည့်သွင်းလိုပါက ဤစာကို Reply ပြန်၍ ရေးပို့နိုင်ပါသည်။</i>');
    }

    return lines.join('\n');
  };

  for (const noteLimit of [260, 140, 60]) {
    const html = renderMessage(noteLimit);
    if (html.length <= 1000) return html;
  }
  return renderMessage(30);
}

function formatStoredReviewer(raw: string | null | undefined): string {
  if (!raw) return '';
  let clean = raw.trim();
  if (clean.startsWith(PROCESSING_REVIEWER_PREFIX)) {
    clean = clean.slice(PROCESSING_REVIEWER_PREFIX.length).trim();
  }
  return clean.replace(/\s*\[WALLET_OK\]\s*/gi, ' ').trim();
}

function getEffectiveOrderStatus(row: DbOrderRow): string {
  const raw = (row.status || '').trim();
  const lower = raw.toLowerCase();
  if (
    raw === 'အတည်ပြုပြီး' ||
    raw === 'ပြီးစီးပါပြီ' ||
    lower === 'approved' ||
    lower === 'completed'
  ) {
    return 'အတည်ပြုပြီး';
  }
  if (
    raw === 'ပယ်ဖျက်ပြီး' ||
    lower === 'rejected' ||
    lower === 'cancelled' ||
    lower === 'refunded'
  ) {
    return 'ပယ်ဖျက်ပြီး';
  }
  if (
    raw === 'လုပ်ဆောင်နေပါသည်' ||
    lower === 'processing' ||
    lower === 'in_progress' ||
    ((raw === 'စစ်ဆေးဆဲ' || lower === 'pending') &&
      typeof row.reviewed_by === 'string' &&
      row.reviewed_by.startsWith(PROCESSING_REVIEWER_PREFIX))
  ) {
    return 'လုပ်ဆောင်နေပါသည်';
  }
  return 'စစ်ဆေးဆဲ';
}

function resolveOrderPlayerName(
  row: Pick<DbOrderRow, 'player_name' | 'receipt_url'>,
): string | null {
  if (typeof row.player_name === 'string' && row.player_name.trim()) {
    return row.player_name.trim();
  }
  if (typeof row.receipt_url === 'string' && row.receipt_url.startsWith('ign:')) {
    try {
      const decoded = decodeURIComponent(row.receipt_url.slice(4)).trim();
      return decoded || null;
    } catch {
      return row.receipt_url.slice(4).trim() || null;
    }
  }
  return null;
}

function buildOrderMessageHtml(row: DbOrderRow): string {
  const effectiveStatus = getEffectiveOrderStatus(row);
  const isApproved = effectiveStatus === 'အတည်ပြုပြီး';
  const isProcessing = effectiveStatus === 'လုပ်ဆောင်နေပါသည်';
  const isRejected = effectiveStatus === 'ပယ်ဖျက်ပြီး';

  const displayReviewer = formatStoredReviewer(row.reviewed_by) || 'Admin';
  const headerLine = isApproved
    ? `✅ <b>ORDER COMPLETED — ${escapeHtml(row.order_code)}</b>`
    : isRejected
      ? `❌ <b>ORDER REJECTED — ${escapeHtml(row.order_code)}</b>`
      : isProcessing
        ? `⚙️ <b>ORDER PROCESSING — ${escapeHtml(row.order_code)}</b>`
        : `🛒 <b>NEW GAME ORDER — ${escapeHtml(row.order_code)}</b>`;

  const statusLabel = isApproved
    ? `✅ အတည်ပြုပြီး (Approved by ${escapeHtml(displayReviewer)})`
    : isRejected
      ? `❌ ပယ်ဖျက်ပြီး (Rejected by ${escapeHtml(displayReviewer)})`
      : isProcessing
        ? '⚙️ လုပ်ဆောင်နေပါသည် (Processing)'
        : '⏳ စစ်ဆေးဆဲ (Admin အတည်ပြုရန် စောင့်ဆိုင်းနေသည်)';

  const cleanGameIdVal = (row.game_id_value || '').trim();
  const cleanServerIdVal = (row.server_id_value || '').trim();
  const hasDistinctServerId = Boolean(cleanServerIdVal && cleanServerIdVal !== cleanGameIdVal);

  const playerIdDisplay =
    cleanGameIdVal === 'No ID Required' || row.input_mode === 'none'
      ? 'No ID Required'
      : hasDistinctServerId
        ? `${cleanGameIdVal} (${cleanServerIdVal})`
        : cleanGameIdVal || cleanServerIdVal;

  const accountFieldLabel =
    cleanGameIdVal === 'No ID Required' || row.input_mode === 'none'
      ? 'Account Info'
      : row.input_mode === 'server_only'
        ? row.server_id_label?.trim() || 'Server ID'
        : hasDistinctServerId
          ? `${row.id_label?.trim() || 'Player ID'} / ${row.server_id_label?.trim() || 'Server ID'}`
          : row.id_label?.trim() || 'Player ID';

  const playerNameDisplay = resolveOrderPlayerName(row);

  const customerParts = [
    truncatePlainText(row.user_name || 'Guest', 60),
    row.user_phone ? `(${truncatePlainText(row.user_phone, 32)})` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const lines = [
    headerLine,
    '',
    `🆔 <b>Order No:</b> <code>${escapeHtml(truncatePlainText(row.order_code, 40))}</code>`,
    `🎮 <b>Game &amp; Package:</b> ${escapeHtml(truncatePlainText(row.game_title, 80))} - ${escapeHtml(truncatePlainText(row.pack_name, 100))} × ${escapeHtml(row.quantity)} (${escapeHtml(truncatePlainText(row.server_region, 32))})`,
    `🪪 <b>${escapeHtml(truncatePlainText(accountFieldLabel, 80))}:</b> <code>${escapeHtml(truncatePlainText(playerIdDisplay, 100))}</code>`,
  ];

  if (playerNameDisplay) {
    lines.push(
      `🕹 <b>Player Name:</b> <code>${escapeHtml(truncatePlainText(playerNameDisplay, 100))}</code>`,
    );
  }

  const hasVipDiscount = Boolean(row.discount_amount && row.discount_amount > 0);
  const effectiveOriginal =
    row.original_amount && row.original_amount > 0
      ? row.original_amount
      : row.total_amount + (row.discount_amount || 0);
  const vipPctLabel = String(row.discount_percent || 0);

  if (hasVipDiscount) {
    lines.push(
      `👑 <b>VIP Level:</b> ${escapeHtml(truncatePlainText(row.vip_level || 'VIP', 40))} (-${escapeHtml(vipPctLabel)}% OFF)`,
      `💰 <b>Original Price:</b> <s>${escapeHtml(formatMmkAmount(effectiveOriginal))}</s>`,
      `🏷 <b>VIP Discount:</b> -${escapeHtml(formatMmkAmount(row.discount_amount || 0))} (-${escapeHtml(vipPctLabel)}%)`,
      `💵 <b>Final Paid:</b> <b>${escapeHtml(formatMmkAmount(row.total_amount))}</b>`,
    );
  } else {
    if (row.vip_level) {
      lines.push(
        `👑 <b>VIP Level:</b> ${escapeHtml(truncatePlainText(row.vip_level, 40))}`,
      );
    }
    lines.push(
      `💵 <b>Final Paid:</b> <b>${escapeHtml(formatMmkAmount(row.total_amount))}</b>`,
    );
  }

  lines.push(
    `👤 <b>Customer:</b> ${escapeHtml(customerParts)}`,
    `📌 <b>Status:</b> ${statusLabel}`,
  );

  if (row.admin_note) {
    lines.push(`📝 <b>Admin Note:</b> ${escapeHtml(truncatePlainText(row.admin_note, 320))}`);
  }

  const storedReviewer = formatStoredReviewer(row.reviewed_by);
  if (storedReviewer && (isApproved || isRejected)) {
    lines.push(
      `👮 <b>Reviewed by:</b> ${escapeHtml(storedReviewer)} · ${escapeHtml(
        formatReadableTimestamp(row.reviewed_at),
      )}`,
    );
  } else if (storedReviewer && isProcessing) {
    lines.push(
      `👮 <b>Processing by:</b> ${escapeHtml(storedReviewer)} · ${escapeHtml(
        formatReadableTimestamp(row.reviewed_at),
      )}`,
    );
  } else {
    lines.push(`🕒 <b>Created:</b> ${escapeHtml(formatReadableTimestamp(row.created_at))}`);
  }

  if (isRejected) {
    lines.push('');
    lines.push('💬 <i>မှတ်ချက်ပြောင်းလဲ/ထည့်သွင်းလိုပါက ဤစာကို Reply ပြန်၍ ရေးပို့နိုင်ပါသည်။</i>');
  }

  return lines.join('\n');
}

function clampTelegramCallbackBytes(raw: string): string {
  if (Buffer.byteLength(raw, 'utf8') <= TELEGRAM_CALLBACK_MAX_BYTES) {
    return raw;
  }
  let end = raw.length;
  while (end > 0 && Buffer.byteLength(raw.slice(0, end), 'utf8') > TELEGRAM_CALLBACK_MAX_BYTES) {
    end -= 1;
  }
  return raw.slice(0, end);
}

function buildTelegramCallbackData(
  prefix: string,
  primaryId: string,
  fallbackCode?: string | null,
): string {
  const cleanPrimary = typeof primaryId === 'string' ? primaryId.trim() : '';
  const cleanFallback = typeof fallbackCode === 'string' ? fallbackCode.trim() : '';
  const isPlaceholderCode =
    !cleanFallback ||
    cleanFallback === '#...' ||
    cleanFallback === '#NEW' ||
    cleanFallback === 'RC-...' ||
    cleanFallback === 'RC-NEW';

  // Prefer short non-placeholder sequence code when compact, or compact primaryId if <= 64 bytes
  if (cleanPrimary) {
    const primaryCandidate = `${prefix}${cleanPrimary}`;
    if (Buffer.byteLength(primaryCandidate, 'utf8') <= TELEGRAM_CALLBACK_MAX_BYTES) {
      return primaryCandidate;
    }
  }
  if (!isPlaceholderCode) {
    const fallbackCandidate = `${prefix}${cleanFallback}`;
    if (Buffer.byteLength(fallbackCandidate, 'utf8') <= TELEGRAM_CALLBACK_MAX_BYTES) {
      return fallbackCandidate;
    }
  }
  return clampTelegramCallbackBytes(`${prefix}#MSG`);
}

function isRechargeApprovedStatus(raw: string | null | undefined): boolean {
  const trimmed = (raw || '').trim();
  const lower = trimmed.toLowerCase();
  return (
    trimmed === 'အတည်ပြုပြီး' ||
    trimmed === 'ပြီးစီးပါပြီ' ||
    lower === 'approved' ||
    lower === 'completed'
  );
}

function isRechargeRejectedStatus(raw: string | null | undefined): boolean {
  const trimmed = (raw || '').trim();
  const lower = trimmed.toLowerCase();
  return (
    trimmed === 'ပယ်ဖျက်ပြီး' ||
    lower === 'rejected' ||
    lower === 'cancelled' ||
    lower === 'refunded'
  );
}

function getRechargeInlineKeyboard(row: DbRechargeRow) {
  const isApproved = isRechargeApprovedStatus(row.status);
  const isRejected = isRechargeRejectedStatus(row.status);

  if (isApproved || isRejected) {
    return {
      inline_keyboard: [],
    };
  }

  return {
    inline_keyboard: [
      [
        {
          text: '✅ လက်ခံမည်',
          callback_data: buildTelegramCallbackData('rc_ok:', row.id, row.recharge_code),
        },
        {
          text: '❌ ငြင်းပယ်မည်',
          callback_data: buildTelegramCallbackData('rc_no:', row.id, row.recharge_code),
        },
      ],
      [
        {
          text: '💸 ငွေနှုတ်မည်',
          callback_data: buildTelegramCallbackData('wdm_r:', row.id, row.recharge_code),
        },
      ],
    ],
  };
}

function getOrderInlineKeyboard(row: DbOrderRow) {
  const effectiveStatus = getEffectiveOrderStatus(row);
  const isFinal =
    effectiveStatus === 'အတည်ပြုပြီး' || effectiveStatus === 'ပယ်ဖျက်ပြီး';

  if (isFinal) {
    return { inline_keyboard: [] };
  }

  const isProcessing = effectiveStatus === 'လုပ်ဆောင်နေပါသည်';
  const deductRow = [
    {
      text: '💸 ငွေနှုတ်မည်',
      callback_data: buildTelegramCallbackData('wdm_o:', row.id, row.order_code),
    },
  ];

  if (isProcessing) {
    return {
      inline_keyboard: [
        [
          {
            text: '✅ ပြီးစီးပါပြီ',
            callback_data: buildTelegramCallbackData('ord_ok:', row.id, row.order_code),
          },
          {
            text: '❌ ပယ်ဖျက်မည်',
            callback_data: buildTelegramCallbackData('ord_no:', row.id, row.order_code),
          },
        ],
        deductRow,
      ],
    };
  }

  return {
    inline_keyboard: [
      [
        {
          text: '⚙️ လုပ်ဆောင်နေပါသည်',
          callback_data: buildTelegramCallbackData('ord_pr:', row.id, row.order_code),
        },
        {
          text: '✅ အတည်ပြုမည်',
          callback_data: buildTelegramCallbackData('ord_ok:', row.id, row.order_code),
        },
      ],
      [
        {
          text: '❌ ပယ်ဖျက်မည်',
          callback_data: buildTelegramCallbackData('ord_no:', row.id, row.order_code),
        },
      ],
      deductRow,
    ],
  };
}

function getWalletDeductKeyboard(entityType: 'o' | 'r', entityId: string) {
  return {
    inline_keyboard: [
      [
        {
          text: '-500 MMK',
          callback_data: buildTelegramCallbackData(`wda_${entityType}:500:`, entityId),
        },
        {
          text: '-1,000 MMK',
          callback_data: buildTelegramCallbackData(`wda_${entityType}:1000:`, entityId),
        },
      ],
      [
        {
          text: '-2,000 MMK',
          callback_data: buildTelegramCallbackData(`wda_${entityType}:2000:`, entityId),
        },
        {
          text: '-5,000 MMK',
          callback_data: buildTelegramCallbackData(`wda_${entityType}:5000:`, entityId),
        },
      ],
      [
        {
          text: '✏️ Custom Amount',
          callback_data: buildTelegramCallbackData(`wdc_${entityType}:`, entityId),
        },
        {
          text: '⬅️ Back',
          callback_data: buildTelegramCallbackData(`wdb_${entityType}:`, entityId),
        },
      ],
    ],
  };
}

async function telegramApi<T = unknown>(
  method: string,
  payload: Record<string, unknown>,
  timeoutMs = 15000,
  externalSignal?: AbortSignal,
): Promise<TelegramApiResponse<T>> {
  if (!TELEGRAM_BOT_TOKEN) {
    return { ok: false, description: 'TELEGRAM_BOT_TOKEN is not configured' };
  }
  if (externalSignal?.aborted) {
    return { ok: false, description: 'Aborted' };
  }

  const maxAttempts = method === 'getUpdates' ? 1 : 2;
  let lastDesc = 'Telegram request failed';

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/${method}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        },
      );
      const data = (await res.json().catch(() => ({
        ok: false,
        error_code: res.status,
        description: `Invalid JSON response (HTTP ${res.status})`,
      }))) as TelegramApiResponse<T>;
      if (!data.ok) {
        if (data.error_code === undefined && !res.ok) {
          data.error_code = res.status;
        }
        const desc = data.description || `HTTP ${res.status}`;
        const isExpectedGetUpdatesConflict =
          method === 'getUpdates' &&
          (data.error_code === 409 || desc.toLowerCase().includes('conflict'));
        if (
          !isExpectedGetUpdatesConflict &&
          !desc.toLowerCase().includes('message is not modified')
        ) {
          console.warn(`[telegramApi:${method}] failed:`, desc);
        }
        if (
          attempt < maxAttempts - 1 &&
          (res.status === 502 || res.status === 503 || res.status === 504) &&
          !externalSignal?.aborted
        ) {
          lastDesc = desc;
          await new Promise((r) => setTimeout(r, 700));
          continue;
        }
      }
      return data;
    } catch (err) {
      if (externalSignal?.aborted) {
        return { ok: false, description: 'Aborted' };
      }
      lastDesc = err instanceof Error ? err.message : 'Telegram request failed';
      console.error(`[telegramApi:${method}] exception (attempt ${attempt + 1}):`, lastDesc);
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }

  return {
    ok: false,
    description: lastDesc,
  };
}

function stripTelegramHtmlTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

async function clearTelegramInlineKeyboard(
  chatId: string | number,
  messageId: number,
): Promise<void> {
  await telegramApi('editMessageReplyMarkup', {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: { inline_keyboard: [] },
  }).catch(() => {});
}

async function editRechargeTelegramMessage(
  chatId: string | number,
  messageId: number,
  row: DbRechargeRow,
  preferCaption: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const html = buildRechargeMessageHtml(row);
  const markup = getRechargeInlineKeyboard(row);
  const isFinal = markup.inline_keyboard.length === 0;

  if (preferCaption) {
    const capRes = await telegramApi('editMessageCaption', {
      chat_id: chatId,
      message_id: messageId,
      caption: html,
      parse_mode: 'HTML',
      reply_markup: markup,
    });
    const capDesc = (capRes.description || '').toLowerCase();
    if (capRes.ok || capDesc.includes('message is not modified')) {
      if (isFinal && capDesc.includes('message is not modified')) {
        await clearTelegramInlineKeyboard(chatId, messageId);
      }
      return { ok: true };
    }
    if (capDesc.includes("can't parse entities")) {
      const plainCap = await telegramApi('editMessageCaption', {
        chat_id: chatId,
        message_id: messageId,
        caption: stripTelegramHtmlTags(html),
        reply_markup: markup,
      });
      if (plainCap.ok) return { ok: true };
    }
  }

  const textRes = await telegramApi('editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text: html,
    parse_mode: 'HTML',
    disable_web_page_preview: false,
    reply_markup: markup,
  });

  const textDesc = (textRes.description || '').toLowerCase();
  if (textRes.ok || textDesc.includes('message is not modified')) {
    if (isFinal && textDesc.includes('message is not modified')) {
      await clearTelegramInlineKeyboard(chatId, messageId);
    }
    return { ok: true };
  }

  if (textDesc.includes("can't parse entities")) {
    const plainTextRes = await telegramApi('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text: stripTelegramHtmlTags(html),
      disable_web_page_preview: false,
      reply_markup: markup,
    });
    if (plainTextRes.ok) return { ok: true };
  }

  if (!preferCaption) {
    const fallbackCap = await telegramApi('editMessageCaption', {
      chat_id: chatId,
      message_id: messageId,
      caption: html,
      parse_mode: 'HTML',
      reply_markup: markup,
    });
    const fbDesc = (fallbackCap.description || '').toLowerCase();
    if (fallbackCap.ok || fbDesc.includes('message is not modified')) {
      if (isFinal && fbDesc.includes('message is not modified')) {
        await clearTelegramInlineKeyboard(chatId, messageId);
      }
      return { ok: true };
    }
  }

  if (isFinal) {
    await clearTelegramInlineKeyboard(chatId, messageId);
  }
  console.warn('[editRechargeTelegramMessage] failed:', {
    chatId,
    messageId,
    rechargeId: row.id,
    error: textRes.description,
  });
  return { ok: false, error: textRes.description };
}

async function editOrderTelegramMessage(
  chatId: string | number,
  messageId: number,
  row: DbOrderRow,
): Promise<{ ok: boolean; error?: string }> {
  const cached = recentOrderPayloads.get(row.id);
  const effectiveRow: DbOrderRow = cached
    ? {
        ...row,
        player_name: resolveOrderPlayerName(row) ?? resolveOrderPlayerName(cached),
        input_mode: row.input_mode ?? cached.input_mode ?? null,
        id_label: row.id_label ?? cached.id_label ?? null,
        server_id_label: row.server_id_label ?? cached.server_id_label ?? null,
        original_amount:
          row.original_amount && row.original_amount > 0
            ? row.original_amount
            : cached.original_amount ?? null,
        discount_percent:
          row.discount_percent && row.discount_percent > 0
            ? row.discount_percent
            : cached.discount_percent ?? 0,
        discount_amount:
          row.discount_amount && row.discount_amount > 0
            ? row.discount_amount
            : cached.discount_amount ?? 0,
        vip_level: row.vip_level ?? cached.vip_level ?? null,
      }
    : row;

  const html = buildOrderMessageHtml(effectiveRow);
  const markup = getOrderInlineKeyboard(effectiveRow);
  const isFinal = markup.inline_keyboard.length === 0;

  const textRes = await telegramApi('editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text: html,
    parse_mode: 'HTML',
    reply_markup: markup,
  });

  const textDesc = (textRes.description || '').toLowerCase();
  if (textRes.ok || textDesc.includes('message is not modified')) {
    if (isFinal && textDesc.includes('message is not modified')) {
      await clearTelegramInlineKeyboard(chatId, messageId);
    }
    return { ok: true };
  }

  if (textDesc.includes("can't parse entities")) {
    const plainRes = await telegramApi('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text: stripTelegramHtmlTags(html),
      reply_markup: markup,
    });
    if (plainRes.ok) return { ok: true };
  }

  if (textDesc.includes('there is no text')) {
    const capRes = await telegramApi('editMessageCaption', {
      chat_id: chatId,
      message_id: messageId,
      caption: html,
      parse_mode: 'HTML',
      reply_markup: markup,
    });
    const capDesc = (capRes.description || '').toLowerCase();
    if (capRes.ok || capDesc.includes('message is not modified')) {
      if (isFinal && capDesc.includes('message is not modified')) {
        await clearTelegramInlineKeyboard(chatId, messageId);
      }
      return { ok: true };
    }
  }

  if (isFinal) {
    await clearTelegramInlineKeyboard(chatId, messageId);
  }
  console.warn('[editOrderTelegramMessage] failed:', {
    chatId,
    messageId,
    orderId: row.id,
    error: textRes.description,
  });
  return { ok: false, error: textRes.description };
}

function parseIncomingRechargePayload(rawBody: unknown): {
  id: string;
  rechargeCode: string | null;
  payloadRow: DbRechargeRow | null;
} {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<
    string,
    unknown
  >;
  const nested =
    body.recharge && typeof body.recharge === 'object'
      ? (body.recharge as Record<string, unknown>)
      : {};
  const src: Record<string, unknown> = { ...nested, ...body };

  const rawId =
    typeof src.id === 'string'
      ? src.id.trim()
      : typeof src.rechargeId === 'string'
        ? src.rechargeId.trim()
        : '';

  const rawCode = normalizeTextField(src.recharge_code ?? src.rechargeNo, 64);
  const paymentMethod = normalizeTextField(src.payment_method ?? src.provider, 80);
  const accountNumber = normalizeTextField(
    src.account_number ?? src.accountNumber,
    80,
  );
  const numericAmount = Number(src.amount ?? src.amountMmk);

  if (
    !rawId ||
    !paymentMethod ||
    !accountNumber ||
    !Number.isFinite(numericAmount) ||
    numericAmount <= 0
  ) {
    return {
      id: rawId,
      rechargeCode: rawCode,
      payloadRow: null,
    };
  }

  const rawReceipt = normalizeTextField(
    src.receipt_url ?? src.screenshotPreview,
    1024,
  );
  const fallbackCode =
    rawCode || `RC-${rawId.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'NEW'}`;

  return {
    id: rawId,
    rechargeCode: rawCode,
    payloadRow: {
      id: rawId,
      recharge_code: fallbackCode,
      user_id: normalizeTextField(src.user_id ?? src.userId, 120),
      user_name: normalizeTextField(src.user_name ?? src.userName, 120),
      user_phone: normalizeTextField(src.user_phone ?? src.userPhone, 40),
      user_email: normalizeTextField(src.user_email ?? src.userEmail, 160),
      payment_method: paymentMethod,
      account_number: accountNumber,
      amount: Math.round(numericAmount),
      receipt_url: isSafeReceiptUrl(rawReceipt) ? rawReceipt : null,
      receipt_name: normalizeTextField(src.receipt_name ?? src.screenshotName, 200),
      status: normalizeTextField(src.status, 40) || 'စစ်ဆေးဆဲ',
      admin_note: null,
      telegram_chat_id: null,
      telegram_message_id: null,
      reviewed_by: null,
      reviewed_at: null,
      created_at:
        normalizeTextField(src.created_at ?? src.createdAt, 64) ||
        new Date().toISOString(),
    },
  };
}

function normalizeWalletProviderLabel(raw?: string | null): string {
  const s = (raw || '').trim();
  if (!s) return 'Payment';
  if (/wave|wv\b/i.test(s)) return 'WavePay';
  if (/kbz|kpay|\bkp\b/i.test(s)) return 'KBZPay';
  return s;
}

function extractRechargeCodeFromMessageText(messageText?: string | null): string | null {
  if (!messageText) return null;
  const tagMatch = messageText.match(/\[REF:([^\]\s]+)\]/i);
  if (tagMatch?.[1]) return tagMatch[1].trim();
  const codeLineMatch = messageText.match(
    /(?:Code|Ref|TxID|Txn|TID):\s*(RC-[A-Za-z0-9-]+|WP-[A-Za-z0-9-]+|WV-[A-Za-z0-9-]+|WAVE-[A-Za-z0-9-]+|KP-[A-Za-z0-9-]+|KPAY-[A-Za-z0-9-]+|KBZ-[A-Za-z0-9-]+)/i,
  );
  if (codeLineMatch?.[1]) return codeLineMatch[1].trim().toUpperCase();
  const match = messageText.match(
    /\b(RC-[A-Za-z0-9-]{3,}|WP-[A-Za-z0-9-]{3,}|WV-[A-Za-z0-9-]{3,}|WAVE-[A-Za-z0-9-]{3,}|KP-[A-Za-z0-9-]{3,}|KPAY-[A-Za-z0-9-]{3,}|KBZ-[A-Za-z0-9-]{3,})\b/i,
  );
  return match?.[1] ? match[1].toUpperCase() : null;
}

function extractPaymentRefCandidates(text?: string | null): string[] {
  if (!text) return [];
  const out = new Set<string>();
  const matches = text.matchAll(
    /\b(?:RC|WP|WV|WAVE|KP|KPAY|KBZ)-[A-Za-z0-9-]{3,}\b/gi,
  );
  for (const m of matches) {
    if (m[0]) out.add(m[0].toUpperCase());
  }
  const numMatches = text.matchAll(/(?:ref|txid|txn|tid|reference)[\s:#-]*([0-9]{6,20})/gi);
  for (const m of numMatches) {
    if (m[1]) {
      out.add(m[1]);
      out.add(`RC-${m[1]}`);
    }
  }
  return Array.from(out).slice(0, 8);
}

async function lookupRechargeRecord(
  identifier: string,
  messageId?: number | null,
  messageText?: string | null,
): Promise<{ row: DbRechargeRow | null; error?: string }> {
  const clean = typeof identifier === 'string' ? identifier.trim() : '';
  let lastError: string | undefined;

  try {
    if (clean && clean !== '#MSG' && clean.length <= 128 && !/[\r\n\0]/.test(clean)) {
      const byId = await supabaseAdmin
        .from('recharges')
        .select('*')
        .eq('id', clean)
        .maybeSingle();

      if (byId.data) {
        return { row: byId.data as DbRechargeRow };
      }
      if (byId.error) {
        lastError = byId.error.message;
        console.error('[lookupRechargeRecord] byId error:', clean, byId.error.message);
      }

      const codeVariants = Array.from(
        new Set(
          /^\d{3,}$/.test(clean)
            ? [clean, `RC-${clean}`, `#${clean}`]
            : [clean, clean.toUpperCase()],
        ),
      );

      const byCode = await supabaseAdmin
        .from('recharges')
        .select('*')
        .in('recharge_code', codeVariants)
        .limit(1)
        .maybeSingle();

      if (byCode.data) {
        return { row: byCode.data as DbRechargeRow };
      }
      if (byCode.error && !lastError) {
        lastError = byCode.error.message;
        console.error('[lookupRechargeRecord] byCode error:', clean, byCode.error.message);
      }
    }

    if (typeof messageId === 'number' && Number.isFinite(messageId) && messageId > 0) {
      const byMsg = await supabaseAdmin
        .from('recharges')
        .select('*')
        .eq('telegram_message_id', messageId)
        .limit(1)
        .maybeSingle();
      if (byMsg.data) {
        return { row: byMsg.data as DbRechargeRow };
      }
      if (byMsg.error && !lastError) {
        lastError = byMsg.error.message;
        console.error('[lookupRechargeRecord] byMsg error:', messageId, byMsg.error.message);
      }
    }

    const extractedCode = extractRechargeCodeFromMessageText(messageText);
    const refCandidates = Array.from(
      new Set([
        ...(extractedCode ? [extractedCode] : []),
        ...extractPaymentRefCandidates(messageText),
      ]),
    );
    // Also check WavePay / KBZPay wallet hint, account suffix, user_id, or exact amount on pending records
    const providerHint = normalizeWalletProviderLabel(messageText);
    const hasProviderHint = providerHint === 'WavePay' || providerHint === 'KBZPay';
    const textDigits = (messageText || '').replace(/\D+/g, '');
    const amountMatches = Array.from((messageText || '').matchAll(/\b([1-9][0-9]{0,2}(?:,[0-9]{3})+|[1-9][0-9]{3,7})\b/g))
      .map((m) => Number(m[1].replace(/,/g, '')))
      .filter((n) => Number.isFinite(n) && n >= 100);
    if (refCandidates.length > 0 || hasProviderHint || (clean && /^usr_/i.test(clean))) {
      if (refCandidates.length > 0) {
        const byExtracted = await supabaseAdmin
          .from('recharges')
          .select('*')
          .in('recharge_code', refCandidates)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (byExtracted.data) {
          return { row: byExtracted.data as DbRechargeRow };
        }
      }
      if (clean && (UUID_REGEX.test(clean) || /^usr_/i.test(clean))) {
        const byUserPending = await supabaseAdmin
          .from('recharges')
          .select('*')
          .eq('user_id', clean)
          .in('status', ['စစ်ဆေးဆဲ', 'pending', 'Pending'])
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (byUserPending.data) {
          return { row: byUserPending.data as DbRechargeRow };
        }
      }
      if (hasProviderHint) {
        const recentPending = await supabaseAdmin
          .from('recharges')
          .select('*')
          .in('status', ['စစ်ဆေးဆဲ', 'pending', 'Pending'])
          .order('created_at', { ascending: false })
          .limit(20);
        const rows = (recentPending.data || []) as DbRechargeRow[];
        const matched = rows.find((r) => {
          const matchesProvider =
            normalizeWalletProviderLabel(r.payment_method) === providerHint;
          if (!matchesProvider) return false;
          const acctSuffix = (r.account_number || '').replace(/\D+/g, '').slice(-4);
          const hasAcctMatch = acctSuffix.length === 4 && textDigits.includes(acctSuffix);
          const rowUserId = (r.user_id || '').trim();
          const hasUserMatch =
            Boolean(rowUserId) && Boolean(messageText && messageText.includes(rowUserId));
          const hasAmountMatch =
            amountMatches.length > 0 && amountMatches.includes(Math.round(Number(r.amount) || 0));
          return hasAcctMatch || (hasUserMatch && hasAmountMatch);
        });
        if (matched) {
          return { row: matched };
        }
      }
    }

    if (clean && recentRechargePayloads.has(clean)) {
      const cached = recentRechargePayloads.get(clean)!;
      const ensured = await ensureRechargeRowInDb({
        id: cached.id,
        rechargeCode: cached.recharge_code,
        payloadRow: cached,
      });
      if (ensured.row) {
        return { row: ensured.row };
      }
      if (ensured.dbWarning && !lastError) {
        lastError = ensured.dbWarning;
      }
    }

    return { row: null, error: lastError };
  } catch (err) {
    return {
      row: null,
      error: err instanceof Error ? err.message : 'Recharge lookup failed',
    };
  }
}

async function getRechargeByIdentifier(
  identifier: string,
  messageId?: number | null,
  messageText?: string | null,
): Promise<DbRechargeRow | null> {
  const res = await lookupRechargeRecord(identifier, messageId, messageText);
  return res.row;
}

async function ensureRechargeRowInDb(params: {
  id: string;
  rechargeCode: string | null;
  payloadRow: DbRechargeRow | null;
}): Promise<{ row: DbRechargeRow | null; dbWarning?: string }> {
  const byId = await getRechargeByIdentifier(params.id);
  if (byId) {
    return { row: byId };
  }

  if (params.rechargeCode) {
    const byCode = await getRechargeByIdentifier(params.rechargeCode);
    if (byCode) {
      return { row: byCode };
    }
  }

  if (!params.payloadRow) {
    return { row: null };
  }

  const upsertData: Record<string, unknown> = {
    id: params.payloadRow.id,
    user_id: params.payloadRow.user_id,
    user_name: params.payloadRow.user_name,
    user_phone: params.payloadRow.user_phone,
    user_email: params.payloadRow.user_email,
    payment_method: params.payloadRow.payment_method,
    account_number: params.payloadRow.account_number,
    amount: params.payloadRow.amount,
    receipt_url: params.payloadRow.receipt_url,
    receipt_name: params.payloadRow.receipt_name,
    status: params.payloadRow.status || 'စစ်ဆေးဆဲ',
  };
  if (params.rechargeCode && params.rechargeCode !== 'RC-...') {
    upsertData.recharge_code = params.rechargeCode;
  }

  const { data: upserted, error: upsertErr } = await supabaseAdmin
    .from('recharges')
    .upsert(upsertData, { onConflict: 'id' })
    .select()
    .maybeSingle();

  if (!upsertErr && upserted) {
    return { row: upserted as DbRechargeRow };
  }

  return {
    row: null,
    dbWarning: upsertErr?.message || undefined,
  };
}

async function saveRechargeTelegramMessage(
  rechargeId: string,
  chatId: string,
  messageId: number,
): Promise<void> {
  if (HAS_SERVICE_ROLE_KEY) {
    const { error } = await supabaseAdmin
      .from('recharges')
      .update({
        telegram_chat_id: chatId,
        telegram_message_id: messageId,
      })
      .eq('id', rechargeId);

    if (!error) return;
  }

  const rpcRes = await supabaseAdmin.rpc('telegram_set_recharge_message', {
    p_recharge_id: rechargeId,
    p_chat_id: chatId,
    p_message_id: messageId,
  });

  if (!rpcRes.error) return;

  await supabaseAdmin
    .from('recharges')
    .update({
      telegram_chat_id: chatId,
      telegram_message_id: messageId,
    })
    .eq('id', rechargeId);
}

export interface ActivityWalletRow {
  user_id: string;
  account_name: string | null;
  phone_number: string | null;
  email: string | null;
  wallet_balance: number;
  last_login_at?: string | null;
}

function collectPhoneVariants(rawPhone?: string | null): string[] {
  const out = new Set<string>();
  const trimmed = typeof rawPhone === 'string' ? rawPhone.trim() : '';
  if (!trimmed) return [];
  const norm = normalizePhone(trimmed);
  if (norm) {
    out.add(norm);
    if (norm.startsWith('09')) {
      out.add(`959${norm.slice(2)}`);
    } else if (norm.startsWith('959')) {
      out.add(`09${norm.slice(3)}`);
    }
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 6) out.add(digits);
  return Array.from(out);
}

function parseTelegramTargetIdentifier(raw: string): {
  userId?: string;
  userPhone?: string;
  userEmail?: string;
} {
  const clean = raw.trim();
  if (!clean) return {};
  if (clean.includes('@')) {
    return { userEmail: clean.toLowerCase() };
  }
  const digits = clean.replace(/\D/g, '');
  if (digits.length >= 7 && (digits.startsWith('09') || digits.startsWith('959') || digits.startsWith('9'))) {
    return {
      userPhone: normalizePhone(clean),
      userId: clean,
    };
  }
  return { userId: clean };
}

async function findCustomerActivityRow(params: {
  userId?: string | null;
  userPhone?: string | null;
  userEmail?: string | null;
}): Promise<{ row: ActivityWalletRow | null; profileExists?: boolean; error?: string }> {
  const rawUserId = normalizeTextField(params.userId, 120);
  const phoneVariants = collectPhoneVariants(params.userPhone);
  const cleanEmail = params.userEmail ? params.userEmail.trim().toLowerCase() : '';

  const userIdCandidates = new Set<string>();
  if (rawUserId) userIdCandidates.add(rawUserId);
  for (const p of phoneVariants) {
    userIdCandidates.add(deriveUserIdFromPhone(p));
    userIdCandidates.add(`usr-${p}`);
  }

  const selectCols =
    'user_id, account_name, phone_number, email, wallet_balance, last_login_at';

  try {
    if (userIdCandidates.size > 0) {
      const { data, error } = await supabaseAdmin
        .from('users_activity')
        .select(selectCols)
        .in('user_id', Array.from(userIdCandidates))
        .order('last_login_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) return { row: null, error: error.message };
      if (data) return { row: data as ActivityWalletRow };
    }

    if (phoneVariants.length > 0) {
      const { data, error } = await supabaseAdmin
        .from('users_activity')
        .select(selectCols)
        .in('phone_number', phoneVariants)
        .order('last_login_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) return { row: null, error: error.message };
      if (data) return { row: data as ActivityWalletRow };
    }

    if (cleanEmail) {
      const { data, error } = await supabaseAdmin
        .from('users_activity')
        .select(selectCols)
        .ilike('email', cleanEmail)
        .order('last_login_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) return { row: null, error: error.message };
      if (data) return { row: data as ActivityWalletRow };
    }

    // Bridge via profiles table if user_id is a Supabase Auth UUID or profile phone/email matches
    type ProfileBridge = {
      id?: string | null;
      phone_number?: string | null;
      email?: string | null;
    };
    let profileRow: ProfileBridge | null = null;
    if (rawUserId) {
      const { data } = await supabaseAdmin
        .from('profiles')
        .select('id, phone_number, email')
        .eq('id', rawUserId)
        .maybeSingle();
      if (data) profileRow = data as ProfileBridge;
    }
    if (!profileRow && phoneVariants.length > 0) {
      const { data } = await supabaseAdmin
        .from('profiles')
        .select('id, phone_number, email')
        .in('phone_number', phoneVariants)
        .limit(1)
        .maybeSingle();
      if (data) profileRow = data as ProfileBridge;
    }
    if (!profileRow && cleanEmail) {
      const { data } = await supabaseAdmin
        .from('profiles')
        .select('id, phone_number, email')
        .ilike('email', cleanEmail)
        .limit(1)
        .maybeSingle();
      if (data) profileRow = data as ProfileBridge;
    }

    if (profileRow) {
      const bridgePhones = collectPhoneVariants(profileRow.phone_number);
      const bridgeIds = new Set<string>();
      if (profileRow.id?.trim()) bridgeIds.add(profileRow.id.trim());
      for (const bp of bridgePhones) {
        bridgeIds.add(deriveUserIdFromPhone(bp));
        bridgeIds.add(`usr-${bp}`);
      }
      if (bridgeIds.size > 0) {
        const { data } = await supabaseAdmin
          .from('users_activity')
          .select(selectCols)
          .in('user_id', Array.from(bridgeIds))
          .order('last_login_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (data) return { row: data as ActivityWalletRow };
      }
      if (bridgePhones.length > 0) {
        const { data } = await supabaseAdmin
          .from('users_activity')
          .select(selectCols)
          .in('phone_number', bridgePhones)
          .order('last_login_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (data) return { row: data as ActivityWalletRow };
      }
      if (profileRow.email?.trim()) {
        const { data } = await supabaseAdmin
          .from('users_activity')
          .select(selectCols)
          .ilike('email', profileRow.email.trim().toLowerCase())
          .order('last_login_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (data) return { row: data as ActivityWalletRow };
      }
    }

    return { row: null, profileExists: Boolean(profileRow) };
  } catch (err) {
    console.error('[findCustomerActivityRow] lookup failed:', err);
    return {
      row: null,
      error: 'Customer lookup failed',
    };
  }
}

async function adjustUserWalletOnServer(params: {
  userId?: string | null;
  userPhone?: string | null;
  userEmail?: string | null;
  userName?: string | null;
  deltaMmk: number;
}): Promise<{
  ok: boolean;
  previousBalance?: number;
  newBalance?: number;
  actualDelta?: number;
  matchedRow?: ActivityWalletRow;
  error?: string;
}> {
  const userId = params.userId?.trim() || null;
  const cleanPhone = params.userPhone ? normalizePhone(params.userPhone) : '';
  const cleanEmail = params.userEmail ? params.userEmail.trim().toLowerCase() : '';
  const delta = Math.round(Number(params.deltaMmk) || 0);
  if (!Number.isFinite(delta) || delta === 0) {
    return { ok: false, error: 'Wallet ပမာဏ မှန်ကန်စွာ ထည့်သွင်းပါ။' };
  }
  if (!userId && !cleanPhone && !cleanEmail) {
    return {
      ok: false,
      error: 'Customer Email, Phone, သို့မဟုတ် User ID မရှိသဖြင့် Wallet ပြင်ဆင်၍မရပါ။',
    };
  }

  try {
    const lookup = await findCustomerActivityRow({
      userId,
      userPhone: cleanPhone || params.userPhone,
      userEmail: cleanEmail,
    });
    if (lookup.error) {
      return { ok: false, error: lookup.error };
    }

    const applyUpdate = async (initialRow: ActivityWalletRow) => {
      let currentRow: ActivityWalletRow = initialRow;
      for (let attempt = 0; attempt < 4; attempt++) {
        const currentBal = Math.max(0, Math.round(Number(currentRow.wallet_balance) || 0));
        if (delta < 0 && currentBal <= 0) {
          return {
            ok: false,
            previousBalance: 0,
            newBalance: 0,
            actualDelta: 0,
            matchedRow: currentRow,
            error: 'Customer Wallet လက်ကျန်ငွေ 0 MMK ဖြစ်နေပါသဖြင့် ထပ်မံနှုတ်ယူ၍မရပါ။',
          };
        }
        const nextBal = Math.max(0, currentBal + delta);
        const actualDelta = nextBal - currentBal;

        // Always use compare-and-swap on wallet_balance to prevent lost updates / double-write races
        const { data: updated, error: updErr } = await supabaseAdmin
          .from('users_activity')
          .update({ wallet_balance: nextBal })
          .eq('user_id', currentRow.user_id)
          .eq('wallet_balance', currentRow.wallet_balance)
          .select('user_id, account_name, phone_number, email, wallet_balance, last_login_at')
          .maybeSingle();

        if (updErr) {
          console.error('[adjustUserWalletOnServer] update failed:', updErr.message);
          return { ok: false, error: 'Wallet balance update failed.' };
        }

        if (updated) {
          return {
            ok: true,
            previousBalance: currentBal,
            newBalance: nextBal,
            actualDelta,
            matchedRow: updated as ActivityWalletRow,
          };
        }

        const { data: fresh, error: freshErr } = await supabaseAdmin
          .from('users_activity')
          .select('user_id, account_name, phone_number, email, wallet_balance, last_login_at')
          .eq('user_id', currentRow.user_id)
          .maybeSingle();
        if (freshErr || !fresh) {
          if (freshErr) {
            console.error('[adjustUserWalletOnServer] reload failed:', freshErr.message);
          }
          return {
            ok: false,
            error: 'Concurrent wallet update failed',
          };
        }
        currentRow = fresh as ActivityWalletRow;
      }

      return {
        ok: false,
        error: 'Wallet is busy with concurrent updates. Please try again.',
      };
    };

    if (lookup.row) {
      return await applyUpdate(lookup.row);
    }

    if (delta > 0 && HAS_SERVICE_ROLE_KEY && (userId || cleanPhone || cleanEmail)) {
      const insertUserId =
        userId ||
        (cleanPhone
          ? deriveUserIdFromPhone(cleanPhone)
          : `usr_${crypto.createHash('sha256').update(cleanEmail).digest('hex').slice(0, 12)}`);
      const { data: inserted, error: insErr } = await supabaseAdmin
        .from('users_activity')
        .insert({
          user_id: insertUserId,
          account_name: params.userName?.trim() || 'Customer',
          phone_number: cleanPhone || insertUserId,
          email: cleanEmail || null,
          password_hash: 'supabase_auth_managed',
          wallet_balance: delta,
          last_login_at: new Date().toISOString(),
        })
        .select('user_id, account_name, phone_number, email, wallet_balance, last_login_at')
        .single();

      if (!insErr && inserted) {
        return {
          ok: true,
          previousBalance: 0,
          newBalance: delta,
          actualDelta: delta,
          matchedRow: inserted as ActivityWalletRow,
        };
      }

      const retryLookup = await findCustomerActivityRow({
        userId: insertUserId,
        userPhone: cleanPhone,
        userEmail: cleanEmail,
      });
      if (retryLookup.row) {
        return await applyUpdate(retryLookup.row);
      }
      if (insErr) {
        console.error('[adjustUserWalletOnServer] insert failed:', insErr.message);
      }
      return {
        ok: false,
        error: 'Customer wallet setup failed',
      };
    }

    if (delta < 0 && lookup.profileExists) {
      return {
        ok: false,
        previousBalance: 0,
        newBalance: 0,
        actualDelta: 0,
        error: 'Customer Wallet လက်ကျန်ငွေ 0 MMK ဖြစ်နေပါသဖြင့် ထပ်မံနှုတ်ယူ၍မရပါ။',
      };
    }

    return {
      ok: false,
      error: 'သက်ဆိုင်ရာ Customer Wallet အကောင့်ကို Supabase တွင် ရှာမတွေ့ပါ။',
    };
  } catch (err) {
    console.error('[adjustUserWalletOnServer] unexpected error:', err);
    return {
      ok: false,
      error: 'Wallet balance update failed',
    };
  }
}

async function creditUserWalletOnServer(
  row: DbRechargeRow,
): Promise<{
  ok: boolean;
  previousBalance?: number;
  newBalance?: number;
  actualDelta?: number;
  matchedRow?: ActivityWalletRow;
  error?: string;
}> {
  const amount = Number(row.amount) || 0;
  if (!Number.isFinite(amount) || amount <= 0) return { ok: true, actualDelta: 0 };
  return adjustUserWalletOnServer({
    userId: row.user_id,
    userPhone: row.user_phone,
    userEmail: row.user_email,
    userName: row.user_name,
    deltaMmk: amount,
  });
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface MatchedAuthUserSummary {
  id: string;
  email: string | null;
  phone: string | null;
  name: string | null;
}

async function findAuthUsersMatchingTarget(params: {
  authUserIds?: string[];
  phones?: string[];
  emails?: string[];
}): Promise<MatchedAuthUserSummary[]> {
  if (!HAS_SERVICE_ROLE_KEY) return [];

  const targetIds = new Set(
    (params.authUserIds || []).map((id) => id.trim()).filter((id) => UUID_REGEX.test(id)),
  );
  const targetPhones = new Set<string>();
  for (const p of params.phones || []) {
    for (const v of collectPhoneVariants(p)) {
      targetPhones.add(v);
    }
  }
  const targetEmails = new Set(
    (params.emails || []).map((e) => e.trim().toLowerCase()).filter(Boolean),
  );

  if (targetIds.size === 0 && targetPhones.size === 0 && targetEmails.size === 0) {
    return [];
  }

  const matchedMap = new Map<string, MatchedAuthUserSummary>();
  const addUser = (u: {
    id?: string;
    email?: string | null;
    phone?: string | null;
    user_metadata?: Record<string, unknown> | null;
  }) => {
    const id = typeof u.id === 'string' ? u.id.trim() : '';
    if (!id) return;
    const meta = (u.user_metadata || {}) as Record<string, unknown>;
    const cleanEmail =
      (typeof u.email === 'string' && u.email.trim().toLowerCase()) ||
      (typeof meta.email === 'string' && meta.email.trim().toLowerCase()) ||
      null;
    const rawPhone =
      (typeof meta.normalized_phone === 'string' && meta.normalized_phone) ||
      (typeof meta.phone_number === 'string' && meta.phone_number) ||
      (typeof u.phone === 'string' && u.phone) ||
      '';
    const cleanPhone = normalizePhone(rawPhone) || null;
    const cleanName =
      (typeof meta.name === 'string' && meta.name.trim()) ||
      (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
      null;

    matchedMap.set(id, {
      id,
      email: cleanEmail,
      phone: cleanPhone,
      name: cleanName,
    });
  };

  // Direct fetch by UUID if we already have candidate UUIDs
  for (const uid of targetIds) {
    try {
      const { data } = await supabaseAdmin.auth.admin.getUserById(uid);
      if (data?.user) {
        addUser(data.user);
      }
    } catch {
      // Ignore single-ID lookup error and continue
    }
  }

  // Scan auth.users pages if looking by phone or email (or to catch duplicate/orphan auth rows)
  if (targetPhones.size > 0 || targetEmails.size > 0) {
    const PER_PAGE = 200;
    const MAX_PAGES = 30;
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      try {
        const { data, error } = await supabaseAdmin.auth.admin.listUsers({
          page,
          perPage: PER_PAGE,
        });
        if (error || !data?.users || data.users.length === 0) break;

        for (const u of data.users) {
          const meta = (u.user_metadata || {}) as Record<string, unknown>;
          const uEmail = (u.email || (typeof meta.email === 'string' ? meta.email : '') || '')
            .trim()
            .toLowerCase();
          const uPhoneVariants = [
            ...collectPhoneVariants(u.phone || ''),
            ...collectPhoneVariants(
              typeof meta.normalized_phone === 'string' ? meta.normalized_phone : '',
            ),
            ...collectPhoneVariants(
              typeof meta.phone_number === 'string' ? meta.phone_number : '',
            ),
          ];

          const matches =
            targetIds.has(u.id) ||
            (uEmail && targetEmails.has(uEmail)) ||
            uPhoneVariants.some((v) => targetPhones.has(v));

          if (matches) {
            addUser(u);
          }
        }

        if (data.users.length < PER_PAGE) break;
      } catch {
        break;
      }
    }
  }

  return Array.from(matchedMap.values());
}

interface ResolvedAdminCustomer {
  found: boolean;
  activityRows: ActivityWalletRow[];
  profileRows: Array<{
    id: string;
    name: string | null;
    phone_number: string | null;
    email: string | null;
  }>;
  authUsers: MatchedAuthUserSummary[];
  canonicalUserId: string | null;
  canonicalPhone: string | null;
  canonicalEmail: string | null;
  canonicalName: string | null;
  walletBalance: number;
  allUserIds: string[];
  allPhones: string[];
  allEmails: string[];
  allAuthIds: string[];
}

async function resolveCustomerAccountForAdmin(params: {
  userId?: string | null;
  userPhone?: string | null;
  userEmail?: string | null;
  includeAuthLookup?: boolean;
}): Promise<ResolvedAdminCustomer> {
  const rawUserId = normalizeTextField(params.userId, 120);
  const initialPhones = collectPhoneVariants(params.userPhone);
  const cleanEmail = params.userEmail ? params.userEmail.trim().toLowerCase() : '';

  const userIdSet = new Set<string>();
  const phoneSet = new Set<string>(initialPhones);
  const emailSet = new Set<string>();
  const authIdSet = new Set<string>();

  if (rawUserId) {
    userIdSet.add(rawUserId);
    if (UUID_REGEX.test(rawUserId)) {
      authIdSet.add(rawUserId);
    }
  }
  for (const p of initialPhones) {
    userIdSet.add(deriveUserIdFromPhone(p));
    userIdSet.add(`usr-${p}`);
  }
  if (cleanEmail) {
    emailSet.add(cleanEmail);
  }

  const activityMap = new Map<string, ActivityWalletRow>();
  const profileMap = new Map<
    string,
    { id: string; name: string | null; phone_number: string | null; email: string | null }
  >();

  const collectFromActivity = (rows: ActivityWalletRow[] | null | undefined) => {
    for (const r of rows || []) {
      if (!r?.user_id) continue;
      activityMap.set(r.user_id, r);
      userIdSet.add(r.user_id);
      if (UUID_REGEX.test(r.user_id)) authIdSet.add(r.user_id);
      for (const pv of collectPhoneVariants(r.phone_number)) {
        phoneSet.add(pv);
        userIdSet.add(deriveUserIdFromPhone(pv));
        userIdSet.add(`usr-${pv}`);
      }
      if (r.email?.trim()) emailSet.add(r.email.trim().toLowerCase());
    }
  };

  const collectFromProfiles = (
    rows:
      | Array<{
          id: string;
          name: string | null;
          phone_number: string | null;
          email: string | null;
        }>
      | null
      | undefined,
  ) => {
    for (const p of rows || []) {
      if (!p?.id) continue;
      profileMap.set(p.id, p);
      authIdSet.add(p.id);
      userIdSet.add(p.id);
      for (const pv of collectPhoneVariants(p.phone_number)) {
        phoneSet.add(pv);
        userIdSet.add(deriveUserIdFromPhone(pv));
        userIdSet.add(`usr-${pv}`);
      }
      if (p.email?.trim()) emailSet.add(p.email.trim().toLowerCase());
    }
  };

  // Pass 1: query users_activity & profiles by initial hints
  const selectActivity =
    'user_id, account_name, phone_number, email, wallet_balance, last_login_at';
  if (userIdSet.size > 0) {
    const { data } = await supabaseAdmin
      .from('users_activity')
      .select(selectActivity)
      .in('user_id', Array.from(userIdSet));
    collectFromActivity(data as ActivityWalletRow[] | null);
  }
  if (phoneSet.size > 0) {
    const { data } = await supabaseAdmin
      .from('users_activity')
      .select(selectActivity)
      .in('phone_number', Array.from(phoneSet));
    collectFromActivity(data as ActivityWalletRow[] | null);
  }
  if (emailSet.size > 0) {
    for (const em of Array.from(emailSet)) {
      const { data } = await supabaseAdmin
        .from('users_activity')
        .select(selectActivity)
        .ilike('email', em);
      collectFromActivity(data as ActivityWalletRow[] | null);
    }
  }

  try {
    if (authIdSet.size > 0) {
      const { data } = await supabaseAdmin
        .from('profiles')
        .select('id, name, phone_number, email')
        .in('id', Array.from(authIdSet));
      collectFromProfiles(
        data as Array<{
          id: string;
          name: string | null;
          phone_number: string | null;
          email: string | null;
        }> | null,
      );
    }
    if (phoneSet.size > 0) {
      const { data } = await supabaseAdmin
        .from('profiles')
        .select('id, name, phone_number, email')
        .in('phone_number', Array.from(phoneSet));
      collectFromProfiles(
        data as Array<{
          id: string;
          name: string | null;
          phone_number: string | null;
          email: string | null;
        }> | null,
      );
    }
    if (emailSet.size > 0) {
      for (const em of Array.from(emailSet)) {
        const { data } = await supabaseAdmin
          .from('profiles')
          .select('id, name, phone_number, email')
          .ilike('email', em);
        collectFromProfiles(
          data as Array<{
            id: string;
            name: string | null;
            phone_number: string | null;
            email: string | null;
          }> | null,
        );
      }
    }
  } catch {
    // Non-fatal if profiles table is not migrated yet
  }

  // Pass 2: cross-check newly discovered phone/email/ids across both tables
  if (phoneSet.size > 0 || emailSet.size > 0 || userIdSet.size > 0) {
    if (userIdSet.size > 0) {
      const { data } = await supabaseAdmin
        .from('users_activity')
        .select(selectActivity)
        .in('user_id', Array.from(userIdSet));
      collectFromActivity(data as ActivityWalletRow[] | null);
    }
    if (phoneSet.size > 0) {
      const { data } = await supabaseAdmin
        .from('users_activity')
        .select(selectActivity)
        .in('phone_number', Array.from(phoneSet));
      collectFromActivity(data as ActivityWalletRow[] | null);
    }
  }

  let authUsers: MatchedAuthUserSummary[] = [];
  if (
    params.includeAuthLookup ||
    (activityMap.size === 0 && profileMap.size === 0)
  ) {
    authUsers = await findAuthUsersMatchingTarget({
      authUserIds: Array.from(authIdSet),
      phones: Array.from(phoneSet),
      emails: Array.from(emailSet),
    });
    for (const au of authUsers) {
      authIdSet.add(au.id);
      userIdSet.add(au.id);
      for (const pv of collectPhoneVariants(au.phone)) {
        phoneSet.add(pv);
        userIdSet.add(deriveUserIdFromPhone(pv));
        userIdSet.add(`usr-${pv}`);
      }
      if (au.email) emailSet.add(au.email.toLowerCase());
    }
  }

  const activityRows = Array.from(activityMap.values()).sort(
    (a, b) => (b.wallet_balance || 0) - (a.wallet_balance || 0),
  );
  const profileRows = Array.from(profileMap.values());
  const primaryActivity = activityRows[0] || null;
  const primaryProfile = profileRows[0] || null;
  const primaryAuth = authUsers[0] || null;

  const canonicalPhone =
    normalizePhone(
      primaryActivity?.phone_number ||
        primaryProfile?.phone_number ||
        primaryAuth?.phone ||
        params.userPhone ||
        '',
    ) || null;
  const canonicalEmail =
    (
      primaryActivity?.email ||
      primaryProfile?.email ||
      primaryAuth?.email ||
      cleanEmail ||
      ''
    )
      .trim()
      .toLowerCase() || null;
  const canonicalName =
    primaryActivity?.account_name?.trim() ||
    primaryProfile?.name?.trim() ||
    primaryAuth?.name?.trim() ||
    null;
  const canonicalUserId =
    primaryActivity?.user_id ||
    (canonicalPhone ? deriveUserIdFromPhone(canonicalPhone) : null) ||
    primaryProfile?.id ||
    primaryAuth?.id ||
    rawUserId ||
    null;

  const found =
    activityRows.length > 0 || profileRows.length > 0 || authUsers.length > 0;

  return {
    found,
    activityRows,
    profileRows,
    authUsers,
    canonicalUserId,
    canonicalPhone,
    canonicalEmail,
    canonicalName,
    walletBalance: primaryActivity
      ? Math.max(0, Math.round(Number(primaryActivity.wallet_balance) || 0))
      : 0,
    allUserIds: Array.from(userIdSet),
    allPhones: Array.from(phoneSet),
    allEmails: Array.from(emailSet),
    allAuthIds: Array.from(authIdSet),
  };
}

async function addCustomerBalanceOnServer(params: {
  userId?: string | null;
  userPhone?: string | null;
  userEmail?: string | null;
  userName?: string | null;
  amount: number;
  note?: string | null;
  reviewer?: string | null;
  adjustmentId?: string | null;
}): Promise<{
  ok: boolean;
  adjustmentId?: string;
  duplicate?: boolean;
  previousBalance?: number;
  newBalance?: number;
  actualAdded?: number;
  customerWallet?: ActivityWalletRow;
  rechargeRow?: DbRechargeRow;
  error?: string;
}> {
  const amount = Math.round(Number(params.amount) || 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    return {
      ok: false,
      error: 'ပေါင်းထည့်မည့် MMK ပမာဏကို 0 ထက်ကြီးသော ဂဏန်းဖြင့် ထည့်သွင်းပါ။',
    };
  }
  const cleanUserId = params.userId?.trim() || null;
  const cleanPhone = params.userPhone ? normalizePhone(params.userPhone) : '';
  const cleanEmail = params.userEmail ? params.userEmail.trim().toLowerCase() : '';
  if (!cleanUserId && !cleanPhone && !cleanEmail) {
    return {
      ok: false,
      error: 'Customer Email, Phone, သို့မဟုတ် User ID အနည်းဆုံး တစ်ခု ထည့်သွင်းပါ။',
    };
  }

  const rawAdjId = normalizeTextField(params.adjustmentId, 80) || '';
  const adjustmentId =
    rawAdjId && /^[a-zA-Z0-9_-]{6,80}$/.test(rawAdjId)
      ? rawAdjId
      : `adj-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const rechargeId = `rec-adm-${adjustmentId}`;

  if (inFlightAdjustmentIds.has(adjustmentId)) {
    return {
      ok: false,
      adjustmentId,
      error: 'ဤ Admin adjustment ကို လုပ်ဆောင်နေဆဲ ဖြစ်ပါသည်။ ခဏစောင့်ပါ။',
    };
  }

  inFlightAdjustmentIds.add(adjustmentId);
  try {
    const resolved = await resolveCustomerAccountForAdmin({
      userId: cleanUserId,
      userPhone: cleanPhone || params.userPhone,
      userEmail: cleanEmail,
      includeAuthLookup: true,
    });

    if (!resolved.found) {
      return {
        ok: false,
        adjustmentId,
        error:
          'သက်ဆိုင်ရာ Customer Account ကို ရှာမတွေ့ပါ (Phone Number, Email, သို့မဟုတ် User ID မှန်ကန်စွာ စစ်ဆေးပါ)။',
      };
    }

    const canonicalLookup = await findCustomerActivityRow({
      userId: resolved.canonicalUserId || cleanUserId,
      userPhone: resolved.canonicalPhone || cleanPhone || params.userPhone,
      userEmail: resolved.canonicalEmail || cleanEmail,
    });
    const currentBal = canonicalLookup.row
      ? Math.max(0, Math.round(Number(canonicalLookup.row.wallet_balance) || 0))
      : 0;

    // Strict idempotency check in memory + persistent recharges row
    let alreadyApplied = completedAdjustmentIds.has(adjustmentId);
    let existingRechargeRow: DbRechargeRow | undefined;

    try {
      const { data: existingRec } = await supabaseAdmin
        .from('recharges')
        .select('*')
        .eq('id', rechargeId)
        .maybeSingle();
      if (existingRec) {
        alreadyApplied = true;
        existingRechargeRow = existingRec as DbRechargeRow;
      }
    } catch {
      // Non-fatal lookup error
    }

    if (alreadyApplied) {
      completedAdjustmentIds.add(adjustmentId);
      return {
        ok: true,
        adjustmentId,
        duplicate: true,
        previousBalance: currentBal,
        newBalance: currentBal,
        actualAdded: 0,
        customerWallet: canonicalLookup.row || undefined,
        rechargeRow: existingRechargeRow,
      };
    }

    const creditRes = await adjustUserWalletOnServer({
      userId: resolved.canonicalUserId || cleanUserId,
      userPhone: resolved.canonicalPhone || cleanPhone || params.userPhone,
      userEmail: resolved.canonicalEmail || cleanEmail,
      userName: resolved.canonicalName || params.userName,
      deltaMmk: amount,
    });

    if (!creditRes.ok || !creditRes.matchedRow) {
      return {
        ok: false,
        adjustmentId,
        error: creditRes.error || 'Wallet balance update failed',
      };
    }

    const matched = creditRes.matchedRow;
    const actualAdded = Math.max(0, creditRes.actualDelta ?? amount);
    const nowIso = new Date().toISOString();
    const cleanNote = normalizeTextField(params.note, 300);
    const reviewer = normalizeTextField(params.reviewer, 80) || 'admin_panel';
    const reviewerWithMarker = withWalletCreditedMarker(reviewer);

    completedAdjustmentIds.add(adjustmentId);
    if (completedAdjustmentIds.size > 1000) {
      const oldest = completedAdjustmentIds.values().next().value;
      if (oldest) completedAdjustmentIds.delete(oldest);
    }

    // Log display history row in recharges marked [WALLET_OK] so deposit approvals never touch it
    const baseInsertPayload = {
      id: rechargeId,
      user_id: matched.user_id,
      user_name: matched.account_name || resolved.canonicalName || params.userName || 'Customer',
      user_phone: matched.phone_number || resolved.canonicalPhone || null,
      user_email: matched.email || resolved.canonicalEmail || null,
      payment_method: 'Admin Added',
      account_number: 'Admin Added',
      amount: actualAdded,
      receipt_url: null,
      receipt_name: 'Admin Added',
      status: 'အတည်ပြုပြီး',
      admin_note: cleanNote
        ? `Admin Added · ${cleanNote}`
        : 'Admin Added (Admin မှ Wallet ထဲသို့ တိုက်ရိုက် ငွေပေါင်းထည့်ပေးထားပါသည်)',
      reviewed_by: reviewerWithMarker,
      reviewed_at: nowIso,
    };

    let rechargeRow: DbRechargeRow | undefined;
    const firstInsert = await supabaseAdmin
      .from('recharges')
      .insert(baseInsertPayload)
      .select()
      .maybeSingle();

    if (!firstInsert.error && firstInsert.data) {
      rechargeRow = { ...(firstInsert.data as DbRechargeRow), wallet_credited: true };
    } else {
      const fallbackCode = `ADM-${adjustmentId.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase()}`;
      const secondInsert = await supabaseAdmin
        .from('recharges')
        .insert({ ...baseInsertPayload, recharge_code: fallbackCode })
        .select()
        .maybeSingle();
      if (!secondInsert.error && secondInsert.data) {
        rechargeRow = { ...(secondInsert.data as DbRechargeRow), wallet_credited: true };
      } else {
        console.error(
          '[addCustomerBalanceOnServer] Failed to log Admin Added recharge history:',
          firstInsert.error?.message || secondInsert.error?.message,
        );
      }
    }

    if (rechargeRow) {
      markRechargeCreditedInMemory(rechargeRow);
    }

    return {
      ok: true,
      adjustmentId,
      duplicate: false,
      previousBalance: creditRes.previousBalance ?? 0,
      newBalance: creditRes.newBalance ?? matched.wallet_balance,
      actualAdded,
      customerWallet: matched,
      rechargeRow,
    };
  } catch (err) {
    console.error('[adminAddBalance] unexpected error:', err);
    return {
      ok: false,
      adjustmentId,
      error: 'Admin add balance failed',
    };
  } finally {
    inFlightAdjustmentIds.delete(adjustmentId);
  }
}

const deletedAccountUidHashesCache = new Set<string>();
const MAX_DELETED_ACCOUNT_HASHES = 1000;

function hashDeletedUid(uid: string): string {
  return crypto.createHash('sha256').update(`yy-del-uid-v1:${uid.trim()}`).digest('hex').slice(0, 32);
}

function getConfiguredAdminEmailSet(): Set<string> {
  const raw = [
    cleanEnvValue(process.env.ADMIN_EMAIL),
    cleanEnvValue(process.env.ADMIN_EMAILS),
  ]
    .filter(Boolean)
    .join(',');
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

function isAuthUserMarkedAdmin(u: {
  email?: string | null;
  app_metadata?: Record<string, unknown> | null;
  user_metadata?: Record<string, unknown> | null;
}): boolean {
  const appMeta = (u.app_metadata || {}) as Record<string, unknown>;
  const userMeta = (u.user_metadata || {}) as Record<string, unknown>;
  const appRole = typeof appMeta.role === 'string' ? appMeta.role.trim().toLowerCase() : '';
  const userRole = typeof userMeta.role === 'string' ? userMeta.role.trim().toLowerCase() : '';
  if (
    appRole === 'admin' ||
    appRole === 'super_admin' ||
    userRole === 'admin' ||
    userRole === 'super_admin' ||
    appMeta.is_admin === true ||
    userMeta.is_admin === true
  ) {
    return true;
  }
  const adminEmails = getConfiguredAdminEmailSet();
  const em = (u.email || '').trim().toLowerCase();
  if (em && adminEmails.has(em)) return true;
  return false;
}

function extractReceiptStoragePath(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('ign:') || trimmed.startsWith('data:')) return null;
  try {
    const parsed = new URL(trimmed);
    const markerPublic = '/storage/v1/object/public/receipts/';
    const markerSign = '/storage/v1/object/sign/receipts/';
    const idxPub = parsed.pathname.indexOf(markerPublic);
    const idxSign = parsed.pathname.indexOf(markerSign);
    let rel = '';
    if (idxPub >= 0) {
      rel = parsed.pathname.slice(idxPub + markerPublic.length);
    } else if (idxSign >= 0) {
      rel = parsed.pathname.slice(idxSign + markerSign.length);
    } else {
      return null;
    }
    const decoded = decodeURIComponent(rel).replace(/^\/+/, '');
    if (!decoded || decoded.includes('..') || decoded.includes('\\')) return null;
    return decoded;
  } catch {
    return null;
  }
}

function isIgnorableMissingSchemaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; details?: string };
  const code = String(e.code || '').toUpperCase();
  const msg = `${e.message || ''} ${e.details || ''}`.toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the column') ||
    msg.includes('schema cache')
  );
}

async function isUidTombstoned(
  candidateIds: Array<string | null | undefined>,
  scObj?: Record<string, unknown> | null,
): Promise<boolean> {
  const cleanIds = candidateIds.map((v) => (typeof v === 'string' ? v.trim() : '')).filter(Boolean);
  if (cleanIds.length === 0) return false;
  const hashes = cleanIds.map(hashDeletedUid);
  if (hashes.some((h) => deletedAccountUidHashesCache.has(h))) return true;

  let persistedHashes: string[] = [];
  if (scObj && Array.isArray(scObj.deletedAccountHashes)) {
    persistedHashes = scObj.deletedAccountHashes.filter((x): x is string => typeof x === 'string');
  } else {
    try {
      const { data } = await supabaseAdmin
        .from('shop_settings')
        .select('support_contact')
        .eq('id', 'default')
        .maybeSingle();
      const sc =
        data?.support_contact &&
        typeof data.support_contact === 'object' &&
        !Array.isArray(data.support_contact)
          ? (data.support_contact as Record<string, unknown>)
          : null;
      if (sc && Array.isArray(sc.deletedAccountHashes)) {
        persistedHashes = sc.deletedAccountHashes.filter((x): x is string => typeof x === 'string');
      }
    } catch {
      return false;
    }
  }
  if (persistedHashes.length === 0) return false;
  for (const h of persistedHashes) deletedAccountUidHashesCache.add(h);
  return hashes.some((h) => deletedAccountUidHashesCache.has(h));
}

async function recordDeletedAccountUidTombstones(userIds: string[]): Promise<boolean> {
  const newHashes = Array.from(
    new Set(userIds.map((u) => u.trim()).filter(Boolean).map(hashDeletedUid)),
  );
  if (newHashes.length === 0) return false;
  for (const h of newHashes) deletedAccountUidHashesCache.add(h);
  try {
    const { data } = await supabaseAdmin
      .from('shop_settings')
      .select('support_contact')
      .eq('id', 'default')
      .maybeSingle();
    const sc =
      data?.support_contact &&
      typeof data.support_contact === 'object' &&
      !Array.isArray(data.support_contact)
        ? { ...(data.support_contact as Record<string, unknown>) }
        : {};
    const existing = Array.isArray(sc.deletedAccountHashes)
      ? sc.deletedAccountHashes.filter((x): x is string => typeof x === 'string')
      : [];
    const merged = Array.from(new Set([...newHashes, ...existing])).slice(
      0,
      MAX_DELETED_ACCOUNT_HASHES,
    );
    const { error } = await supabaseAdmin
      .from('shop_settings')
      .update({
        support_contact: {
          ...sc,
          deletedAccountHashes: merged,
        },
      })
      .eq('id', 'default');
    return !error;
  } catch {
    return false;
  }
}

async function deleteCustomerAccountOnServer(params: {
  userId?: string | null;
  userPhone?: string | null;
  userEmail?: string | null;
  confirmText?: string | null;
  confirmedViaTelegram?: boolean;
  actorUserId?: string | null;
  actorEmail?: string | null;
  actorPhone?: string | null;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  deletedAccount?: {
    userId: string;
    userName: string | null;
    phone: string | null;
    email: string | null;
    walletBalance: number;
    authDeletedCount: number;
    activityDeletedCount: number;
    profileDeletedCount: number;
    ordersDeletedCount: number;
    rechargesDeletedCount: number;
    vipClaimsDeletedCount: number;
    referralsDeletedCount: number;
    giftRedemptionsDeletedCount: number;
    giftSlicesDeletedCount: number;
    spinHistoryDeletedCount: number;
    spinGrantsDeletedCount: number;
    spinChancesDeletedCount: number;
    gameTicketsDeletedCount: number;
    gamePurchasesDeletedCount: number;
    gameSessionsDeletedCount: number;
    bansDeletedCount: number;
    warningsDeletedCount: number;
    storageFilesDeletedCount: number;
    fallbackRecordsCleaned: number;
    tombstoneRecorded: boolean;
  };
  error?: string;
}> {
  const cleanUserId = params.userId?.trim() || null;
  const cleanPhone = params.userPhone ? normalizePhone(params.userPhone) : '';
  const cleanEmail = params.userEmail ? params.userEmail.trim().toLowerCase() : '';

  if (!cleanUserId && !cleanPhone && !cleanEmail) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Please provide the target customer Email, Phone, or User ID.',
    };
  }

  // Enforce explicit confirmation phrase on API calls (Telegram uses single-use confirmation token)
  if (!params.confirmedViaTelegram && params.confirmText !== 'DELETE') {
    return {
      ok: false,
      statusCode: 400,
      error: 'Confirmation required: type DELETE exactly to permanently delete this account.',
    };
  }

  // Block deleting internal system store sentinel rows
  if (
    cleanUserId === GIFT_CODE_SYS_STORE_USER_ID ||
    cleanUserId === SPIN_CHANCE_SYS_STORE_USER_ID
  ) {
    return {
      ok: false,
      statusCode: 403,
      error: 'System store accounts cannot be deleted.',
    };
  }

  try {
    const resolved = await resolveCustomerAccountForAdmin({
      userId: cleanUserId,
      userPhone: cleanPhone || params.userPhone,
      userEmail: cleanEmail,
      includeAuthLookup: true,
    });

    if (!resolved.found) {
      return {
        ok: false,
        statusCode: 404,
        error: 'Customer account not found.',
      };
    }

    // Protect internal system IDs even if discovered indirectly
    if (
      resolved.allUserIds.includes(GIFT_CODE_SYS_STORE_USER_ID) ||
      resolved.allUserIds.includes(SPIN_CHANCE_SYS_STORE_USER_ID)
    ) {
      return {
        ok: false,
        statusCode: 403,
        error: 'System store accounts cannot be deleted.',
      };
    }

    // Protect admin accounts and prevent self-deletion
    const adminEmails = getConfiguredAdminEmailSet();
    if (resolved.allEmails.some((em) => adminEmails.has(em.trim().toLowerCase()))) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Admin accounts are protected and cannot be deleted.',
      };
    }

    for (const authUser of resolved.authUsers) {
      try {
        const { data: fullAuth } = await supabaseAdmin.auth.admin.getUserById(authUser.id);
        if (fullAuth?.user && isAuthUserMarkedAdmin(fullAuth.user)) {
          return {
            ok: false,
            statusCode: 403,
            error: 'Admin accounts are protected and cannot be deleted.',
          };
        }
      } catch {
        // Continue if single lookup fails; still checked via email list below
      }
    }

    const actorUserId = params.actorUserId?.trim() || '';
    const actorEmail = params.actorEmail?.trim().toLowerCase() || '';
    const actorPhone = params.actorPhone ? normalizePhone(params.actorPhone) : '';
    if (
      (actorUserId &&
        (resolved.allUserIds.includes(actorUserId) || resolved.allAuthIds.includes(actorUserId))) ||
      (actorEmail && resolved.allEmails.includes(actorEmail)) ||
      (actorPhone && resolved.allPhones.includes(actorPhone))
    ) {
      return {
        ok: false,
        statusCode: 403,
        error: 'You cannot delete your own currently signed-in account.',
      };
    }

    const allIds = Array.from(new Set([...resolved.allUserIds, ...resolved.allAuthIds].filter(Boolean)));
    const allPhones = Array.from(new Set(resolved.allPhones.filter(Boolean)));
    const allEmails = Array.from(new Set(resolved.allEmails.map((e) => e.trim().toLowerCase()).filter(Boolean)));
    const idSet = new Set(allIds);
    const phoneSet = new Set(allPhones);
    const emailSet = new Set(allEmails);

    // Snapshot primary identity rows so we can roll back if Auth or primary delete fails
    const activitySnapshotRes =
      allIds.length > 0
        ? await Promise.resolve(
            supabaseAdmin.from('users_activity').select('*').in('user_id', allIds),
          ).catch(() => ({ data: null, error: null }))
        : { data: null, error: null };
    const activityBackupRows = Array.isArray(activitySnapshotRes.data)
      ? (activitySnapshotRes.data as Array<Record<string, unknown>>)
      : [];

    const profileSnapshotRes =
      resolved.allAuthIds.length > 0
        ? await Promise.resolve(
            supabaseAdmin.from('profiles').select('*').in('id', resolved.allAuthIds),
          ).catch(() => ({ data: null, error: null }))
        : { data: null, error: null };
    const profileBackupRows = Array.isArray(profileSnapshotRes.data)
      ? (profileSnapshotRes.data as Array<Record<string, unknown>>)
      : [];

    // Collect uploaded receipt file paths BEFORE deleting recharge rows
    const receiptStoragePaths = new Set<string>();
    const collectReceiptUrls = (rows: unknown) => {
      if (!Array.isArray(rows)) return;
      for (const r of rows) {
        const url =
          r && typeof r === 'object' ? (r as { receipt_url?: unknown }).receipt_url : null;
        if (typeof url === 'string') {
          const storagePath = extractReceiptStoragePath(url);
          if (storagePath) receiptStoragePaths.add(storagePath);
        }
      }
    };
    if (allIds.length > 0) {
      const { data } = await supabaseAdmin
        .from('recharges')
        .select('receipt_url')
        .in('user_id', allIds);
      collectReceiptUrls(data);
    }
    if (allPhones.length > 0) {
      const { data } = await supabaseAdmin
        .from('recharges')
        .select('receipt_url')
        .in('user_phone', allPhones);
      collectReceiptUrls(data);
    }
    for (const em of allEmails) {
      const { data } = await supabaseAdmin
        .from('recharges')
        .select('receipt_url')
        .ilike('user_email', em);
      collectReceiptUrls(data);
    }

    // Track hard errors on critical operations so we roll back & fail honestly
    const hardErrors: string[] = [];

    const deleteByCriteria = async (
      table: string,
      selectCol: string,
      opts: {
        idCols?: string[];
        phoneCols?: string[];
        emailCols?: string[];
        critical?: boolean;
      },
    ): Promise<number> => {
      const seen = new Set<string>();
      const recordRows = (data: unknown) => {
        if (!Array.isArray(data)) return;
        for (const row of data) {
          const val =
            row && typeof row === 'object'
              ? String((row as Record<string, unknown>)[selectCol] ?? '')
              : '';
          if (val) seen.add(val);
          else seen.add(`row-${seen.size}`);
        }
      };

      const runDelete = async (
        builder: PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>,
      ) => {
        try {
          const { data, error } = await builder;
          if (error) {
            if (!isIgnorableMissingSchemaError(error) && opts.critical) {
              hardErrors.push(`${table}: ${error.message || error.code || 'delete failed'}`);
            }
            return;
          }
          recordRows(data);
        } catch (err) {
          if (opts.critical) {
            hardErrors.push(
              `${table}: ${err instanceof Error ? err.message : 'delete failed'}`,
            );
          }
        }
      };

      for (const col of opts.idCols || []) {
        if (allIds.length > 0) {
          await runDelete(
            supabaseAdmin.from(table).delete().in(col, allIds).select(selectCol),
          );
        }
      }
      for (const col of opts.phoneCols || []) {
        if (allPhones.length > 0) {
          await runDelete(
            supabaseAdmin.from(table).delete().in(col, allPhones).select(selectCol),
          );
        }
      }
      for (const col of opts.emailCols || []) {
        for (const em of allEmails) {
          await runDelete(
            supabaseAdmin.from(table).delete().ilike(col, em).select(selectCol),
          );
        }
      }
      return seen.size;
    };

    // 1. Delete Supabase Auth identity FIRST (immediately invalidates all sessions/refresh tokens
    // and prevents deleting DB data if Auth refuses to remove the account).
    let authDeletedCount = 0;
    for (const authUser of resolved.authUsers) {
      const { error: delAuthErr } = await supabaseAdmin.auth.admin.deleteUser(authUser.id);
      if (delAuthErr) {
        const msg = delAuthErr.message?.toLowerCase() || '';
        if (!msg.includes('not found') && !msg.includes('does not exist')) {
          return {
            ok: false,
            statusCode: 500,
            error: `Auth delete failed (no data was removed): ${delAuthErr.message}`,
          };
        }
      } else {
        authDeletedCount += 1;
      }
    }

    // 2. Cascade hard-delete all dependent database tables
    const ordersDeletedCount = await deleteByCriteria('orders', 'id', {
      idCols: ['user_id'],
      phoneCols: ['user_phone'],
      emailCols: ['user_email'],
      critical: true,
    });
    const rechargesDeletedCount = await deleteByCriteria('recharges', 'id', {
      idCols: ['user_id'],
      phoneCols: ['user_phone'],
      emailCols: ['user_email'],
      critical: true,
    });
    const vipClaimsDeletedCount = await deleteByCriteria('vip_claims', 'id', {
      idCols: ['user_id'],
      phoneCols: ['user_phone'],
      emailCols: ['user_email'],
    });
    const referralsDeletedCount = await deleteByCriteria('referrals', 'id', {
      idCols: ['referrer_id', 'referred_user_id'],
      phoneCols: ['referred_user_phone'],
    });
    const giftRedemptionsDeletedCount = await deleteByCriteria('gift_code_redemptions', 'id', {
      idCols: ['user_id'],
      phoneCols: ['user_phone'],
      emailCols: ['user_email'],
    });
    // Delete claimed slice rows belonging to the deleted user so no user reference remains
    // while keeping total pool / paid_out_mmk accurate and preventing double-claims
    const giftSlicesDeletedCount = await deleteByCriteria('gift_code_slices', 'id', {
      idCols: ['claimed_by_user_id'],
    });
    const spinHistoryDeletedCount = await deleteByCriteria('spin_wheel_history', 'id', {
      idCols: ['user_id'],
      phoneCols: ['user_phone'],
      emailCols: ['user_email'],
    });
    const spinGrantsDeletedCount = await deleteByCriteria('spin_chance_grants', 'id', {
      idCols: ['target_user_id'],
      phoneCols: ['target_phone'],
      emailCols: ['target_email'],
    });
    const spinChancesDeletedCount = await deleteByCriteria('user_spin_chances', 'user_id', {
      idCols: ['user_id'],
    });
    const gameTicketsDeletedCount = await deleteByCriteria('user_game_tickets', 'user_id', {
      idCols: ['user_id'],
    });
    const gamePurchasesDeletedCount = await deleteByCriteria('game_ticket_purchases', 'id', {
      idCols: ['user_id'],
    });
    const gameSessionsDeletedCount = await deleteByCriteria('game_play_sessions', 'id', {
      idCols: ['user_id'],
    });
    const bansDeletedCount = await deleteByCriteria('banned_users', 'id', {
      idCols: ['user_id'],
      phoneCols: ['phone'],
      emailCols: ['email'],
    });
    const warningsDeletedCount = await deleteByCriteria('user_warnings', 'id', {
      idCols: ['user_id'],
      phoneCols: ['phone'],
      emailCols: ['email'],
    });

    // 3. Delete profile & primary activity/wallet rows
    const profileDeletedCount = await deleteByCriteria('profiles', 'id', {
      idCols: ['id'],
      phoneCols: ['phone_number'],
      emailCols: ['email'],
    });
    const activityDeletedCount = await deleteByCriteria('users_activity', 'user_id', {
      idCols: ['user_id'],
      phoneCols: ['phone_number'],
      emailCols: ['email'],
      critical: true,
    });

    if (hardErrors.length > 0) {
      // Best-effort rollback of primary identity rows so the account is not left half-deleted
      try {
        if (activityBackupRows.length > 0) {
          await supabaseAdmin.from('users_activity').upsert(activityBackupRows, { onConflict: 'user_id' });
        }
        if (profileBackupRows.length > 0) {
          await supabaseAdmin.from('profiles').upsert(profileBackupRows, { onConflict: 'id' });
        }
      } catch {
        // Ignore rollback failure
      }
      return {
        ok: false,
        statusCode: 500,
        error: `Account deletion failed and rolled back primary records: ${hardErrors[0]}`,
      };
    }

    // 4. Clean all fallback JSON stores in shop_settings, SYS-* gift_codes stores, and gcsplit_* metadata
    let fallbackRecordsCleaned = 0;

    const matchesAnyUser = (obj: Record<string, unknown>): boolean => {
      const uidVals = [
        obj.userId,
        obj.user_id,
        obj.targetUserId,
        obj.target_user_id,
        obj.referrerId,
        obj.referrer_id,
        obj.referredUserId,
        obj.referred_user_id,
      ];
      for (const v of uidVals) {
        if (typeof v === 'string' && v.trim() && idSet.has(v.trim())) return true;
      }
      const phoneVals = [
        obj.userPhone,
        obj.user_phone,
        obj.phone,
        obj.targetPhone,
        obj.target_phone,
        obj.referredUserPhone,
        obj.referred_user_phone,
      ];
      for (const v of phoneVals) {
        if (typeof v === 'string' && v.trim()) {
          const np = normalizePhone(v);
          if (np && phoneSet.has(np)) return true;
        }
      }
      const emailVals = [obj.userEmail, obj.user_email, obj.email, obj.targetEmail, obj.target_email];
      for (const v of emailVals) {
        if (typeof v === 'string' && v.trim() && emailSet.has(v.trim().toLowerCase())) return true;
      }
      return false;
    };

    try {
      const { data: settingsData } = await supabaseAdmin
        .from('shop_settings')
        .select('support_contact')
        .eq('id', 'default')
        .maybeSingle();
      if (
        settingsData?.support_contact &&
        typeof settingsData.support_contact === 'object' &&
        !Array.isArray(settingsData.support_contact)
      ) {
        const sc = { ...(settingsData.support_contact as Record<string, unknown>) };
        let scDirty = false;

        if (Array.isArray(sc.vipClaimsFallback)) {
          const next = sc.vipClaimsFallback.filter(
            (item) => !(item && typeof item === 'object' && matchesAnyUser(item as Record<string, unknown>)),
          );
          if (next.length !== sc.vipClaimsFallback.length) {
            fallbackRecordsCleaned += sc.vipClaimsFallback.length - next.length;
            sc.vipClaimsFallback = next;
            scDirty = true;
          }
        }
        if (Array.isArray(sc.referralsFallback)) {
          const next = sc.referralsFallback.filter(
            (item) => !(item && typeof item === 'object' && matchesAnyUser(item as Record<string, unknown>)),
          );
          if (next.length !== sc.referralsFallback.length) {
            fallbackRecordsCleaned += sc.referralsFallback.length - next.length;
            sc.referralsFallback = next;
            scDirty = true;
          }
        }
        if (sc.arcadeStateFallback && typeof sc.arcadeStateFallback === 'object') {
          const fb = sc.arcadeStateFallback as Record<string, unknown>;
          const nextTickets =
            fb.tickets && typeof fb.tickets === 'object'
              ? { ...(fb.tickets as Record<string, unknown>) }
              : {};
          const nextPurchases =
            fb.purchases && typeof fb.purchases === 'object'
              ? { ...(fb.purchases as Record<string, unknown>) }
              : {};
          const nextSessions =
            fb.sessions && typeof fb.sessions === 'object'
              ? { ...(fb.sessions as Record<string, unknown>) }
              : {};
          let arcadeDirty = false;
          for (const key of Object.keys(nextTickets)) {
            if (idSet.has(key)) {
              delete nextTickets[key];
              fallbackRecordsCleaned += 1;
              arcadeDirty = true;
            }
          }
          for (const [key, val] of Object.entries(nextPurchases)) {
            if (val && typeof val === 'object' && matchesAnyUser(val as Record<string, unknown>)) {
              delete nextPurchases[key];
              fallbackRecordsCleaned += 1;
              arcadeDirty = true;
            }
          }
          for (const [key, val] of Object.entries(nextSessions)) {
            if (val && typeof val === 'object' && matchesAnyUser(val as Record<string, unknown>)) {
              delete nextSessions[key];
              fallbackRecordsCleaned += 1;
              arcadeDirty = true;
            }
          }
          if (arcadeDirty) {
            sc.arcadeStateFallback = {
              tickets: nextTickets,
              purchases: nextPurchases,
              sessions: nextSessions,
            };
            scDirty = true;
          }
        }

        if (scDirty) {
          await supabaseAdmin
            .from('shop_settings')
            .update({ support_contact: sc })
            .eq('id', 'default');
        }
      }
    } catch {
      // Non-fatal fallback cleanup
    }

    // Scrub SystemSpinStore fallback (SYS-*)
    try {
      const spinClean = await mutateSystemSpinStoreCas<number>(supabaseAdmin, (store) => {
        let removed = 0;
        const nextChances = { ...store.chances };
        for (const k of Object.keys(nextChances)) {
          if (idSet.has(k)) {
            delete nextChances[k];
            removed += 1;
          }
        }
        const nextSpins = store.spins.filter((s) => {
          const hit = matchesAnyUser(s as unknown as Record<string, unknown>);
          if (hit) removed += 1;
          return !hit;
        });
        const nextGrants = store.grants.filter((g) => {
          const hit = matchesAnyUser(g as unknown as Record<string, unknown>);
          if (hit) removed += 1;
          return !hit;
        });
        const nextDailyUsage: typeof store.dailyUsage = {};
        for (const [dayKey, dayMap] of Object.entries(store.dailyUsage || {})) {
          const filteredDay: Record<string, LuckySpinDailyUserEntry> = {};
          for (const [uKey, entry] of Object.entries(dayMap || {})) {
            if (idSet.has(uKey)) {
              removed += 1;
            } else {
              filteredDay[uKey] = entry;
            }
          }
          if (Object.keys(filteredDay).length > 0) nextDailyUsage[dayKey] = filteredDay;
        }
        const nextGrantedRecharges: typeof store.grantedRecharges = {};
        for (const [rid, entry] of Object.entries(store.grantedRecharges || {})) {
          if (entry && idSet.has(entry.userId)) {
            removed += 1;
          } else {
            nextGrantedRecharges[rid] = entry;
          }
        }
        if (removed === 0) return { commit: false, result: 0 };
        return {
          commit: true,
          nextStore: {
            ...store,
            chances: nextChances,
            spins: nextSpins,
            grants: nextGrants,
            dailyUsage: nextDailyUsage,
            grantedRecharges: nextGrantedRecharges,
          },
          result: removed,
        };
      });
      if (spinClean.ok) fallbackRecordsCleaned += spinClean.result;
    } catch {
      // Non-fatal fallback cleanup
    }

    // Scrub SystemGiftCodeStore fallback (SYS-*)
    try {
      const gcClean = await mutateSystemGiftCodeStoreCas<number>(supabaseAdmin, (store) => {
        let removed = 0;
        const nextRedemptions = store.redemptions.filter((r) => {
          const hit =
            matchesAnyUser(r as unknown as Record<string, unknown>) ||
            (Array.isArray(r.candidateUserIds) && r.candidateUserIds.some((c) => idSet.has(c)));
          if (hit) removed += 1;
          return !hit;
        });
        if (removed === 0) return { commit: false, result: 0 };
        return {
          commit: true,
          nextStore: { ...store, redemptions: nextRedemptions },
          result: removed,
        };
      });
      if (gcClean.ok) fallbackRecordsCleaned += gcClean.result;
    } catch {
      // Non-fatal fallback cleanup
    }

    // Scrub pre-migration gcsplit_* metadata claims referencing the deleted user
    try {
      const { data: metaRows } = await supabaseAdmin
        .from('gift_codes')
        .select('id, note')
        .like('id', `${GIFT_CODE_META_PREFIX}%`);
      for (const metaRow of metaRows || []) {
        const noteStr = typeof metaRow?.note === 'string' ? metaRow.note : '';
        if (!noteStr.startsWith('{')) continue;
        try {
          const meta = JSON.parse(noteStr) as RandomSplitMetaPayload;
          if (meta?._kind !== 'random_split_meta' || !meta.claims) continue;
          let changed = false;
          const nextClaims: Record<string, RandomSplitMetaClaim> = {};
          for (const [idxKey, claim] of Object.entries(meta.claims)) {
            if (claim && idSet.has(claim.userId)) {
              changed = true;
              fallbackRecordsCleaned += 1;
            } else {
              nextClaims[idxKey] = claim;
            }
          }
          if (changed) {
            await supabaseAdmin
              .from('gift_codes')
              .update({
                note: JSON.stringify({ ...meta, claims: nextClaims }),
                updated_at: new Date().toISOString(),
              })
              .eq('id', metaRow.id);
          }
        } catch {
          // Ignore malformed meta row
        }
      }
    } catch {
      // Non-fatal cleanup
    }

    // 5. Remove uploaded receipt files from Supabase Storage bucket 'receipts'
    let storageFilesDeletedCount = 0;
    if (receiptStoragePaths.size > 0) {
      try {
        const pathArr = Array.from(receiptStoragePaths);
        const { data: removedFiles, error: storageErr } = await supabaseAdmin.storage
          .from('receipts')
          .remove(pathArr);
        if (!storageErr) {
          storageFilesDeletedCount = Array.isArray(removedFiles)
            ? removedFiles.length
            : pathArr.length;
        }
      } catch {
        // Non-fatal if storage file was already missing
      }
    }

    // 6. Clear all server-side in-memory caches for deleted account
    for (const uid of allIds) {
      spinUsageTodayCache.delete(uid);
      spinPlayLocks.delete(uid);
    }
    for (const [key, row] of recentOrderPayloads.entries()) {
      if (matchesAnyUser(row as unknown as Record<string, unknown>)) {
        recentOrderPayloads.delete(key);
      }
    }
    for (const [key, row] of recentRechargePayloads.entries()) {
      if (matchesAnyUser(row as unknown as Record<string, unknown>)) {
        recentRechargePayloads.delete(key);
      }
    }
    for (const [tok, req] of pendingDeleteAccountRequests.entries()) {
      if (
        (req.userId && idSet.has(req.userId)) ||
        (req.phone && phoneSet.has(normalizePhone(req.phone))) ||
        (req.email && emailSet.has(req.email.trim().toLowerCase()))
      ) {
        pendingDeleteAccountRequests.delete(tok);
      }
    }

    // 7. Record minimal SHA-256 hashed UID tombstones (NO email, phone, or name)
    // so stale JWT tokens, caches, or syncs can never resurrect this account.
    const tombstoneRecorded = await recordDeletedAccountUidTombstones(allIds);

    return {
      ok: true,
      deletedAccount: {
        userId: resolved.canonicalUserId || cleanUserId || '-',
        userName: resolved.canonicalName,
        phone: resolved.canonicalPhone,
        email: resolved.canonicalEmail,
        walletBalance: resolved.walletBalance,
        authDeletedCount,
        activityDeletedCount,
        profileDeletedCount,
        ordersDeletedCount,
        rechargesDeletedCount,
        vipClaimsDeletedCount,
        referralsDeletedCount,
        giftRedemptionsDeletedCount,
        giftSlicesDeletedCount,
        spinHistoryDeletedCount,
        spinGrantsDeletedCount,
        spinChancesDeletedCount,
        gameTicketsDeletedCount,
        gamePurchasesDeletedCount,
        gameSessionsDeletedCount,
        bansDeletedCount,
        warningsDeletedCount,
        storageFilesDeletedCount,
        fallbackRecordsCleaned,
        tombstoneRecorded,
      },
    };
  } catch (err) {
    console.error('[deleteCustomerAccountOnServer] unexpected error:', err);
    return {
      ok: false,
      statusCode: 500,
      error: 'Account deletion failed',
    };
  }
}

function extractValidRpcRow<T extends { id?: string | null }>(
  data: unknown,
): T | null {
  const candidate = Array.isArray(data) ? data[0] : data;
  if (!candidate || typeof candidate !== 'object') return null;
  const rawId = (candidate as { id?: unknown }).id;
  if (typeof rawId !== 'string' || !rawId.trim()) {
    return null;
  }
  return candidate as T;
}

function applyStatusMatchFilter<T extends { eq: (col: string, val: unknown) => T; is: (col: string, val: null) => T }>(
  query: T,
  status: string | null | undefined,
): T {
  if (status === null || status === undefined) {
    return query.is('status', null);
  }
  return query.eq('status', status);
}

function resolveEffectiveRpcIdentifier(
  rawIdentifier: string,
  existingId: string | undefined,
  fallbackExtractedCode: string | null,
): string {
  if (existingId && existingId.trim()) return existingId.trim();
  const clean = typeof rawIdentifier === 'string' ? rawIdentifier.trim() : '';
  if (clean && clean !== '#MSG') return clean;
  if (fallbackExtractedCode && fallbackExtractedCode.trim()) {
    return fallbackExtractedCode.trim();
  }
  return clean;
}

function normalizeRechargeRefKey(ref: string | null | undefined): string {
  const clean = typeof ref === 'string' ? ref.trim().toUpperCase() : '';
  if (!clean || clean === 'RC-...' || clean === 'RC-NEW' || clean === 'RC-0000') return '';
  return clean;
}

function markRechargeCreditedInMemory(row: DbRechargeRow): void {
  if (row.id) creditedRechargeIds.add(row.id);
  const refKey = normalizeRechargeRefKey(row.recharge_code);
  if (refKey) creditedRechargeRefs.add(refKey);
}

async function hasRechargeWalletBeenCredited(row: DbRechargeRow): Promise<boolean> {
  if (creditedRechargeIds.has(row.id)) return true;
  const refKey = normalizeRechargeRefKey(row.recharge_code);
  if (refKey && creditedRechargeRefs.has(refKey)) return true;
  if (
    row.payment_method === 'Admin Added' ||
    row.payment_method === 'Gift Code' ||
    /^rec-(adm|gc)-/i.test((row.id || '').trim()) ||
    /^(ADM|GFT)-/i.test((row.recharge_code || '').trim())
  ) {
    markRechargeCreditedInMemory(row);
    return true;
  }
  if (typeof row.reviewed_by === 'string' && row.reviewed_by.includes(WALLET_CREDITED_MARKER)) {
    markRechargeCreditedInMemory(row);
    return true;
  }
  if (refKey) {
    try {
      const { data: refData, error: refErr } = await supabaseAdmin
        .from('recharges')
        .select('id')
        .eq('recharge_code', refKey)
        .ilike('reviewed_by', `%${WALLET_CREDITED_MARKER}%`)
        .limit(1)
        .maybeSingle();
      if (!refErr && refData) {
        markRechargeCreditedInMemory(row);
        return true;
      }
    } catch {
      // ignore lookup fallback
    }
  }
  return false;
}

function withWalletCreditedMarker(reviewer: string): string {
  const clean = formatStoredReviewer(reviewer) || 'Admin';
  return `${clean} ${WALLET_CREDITED_MARKER}`;
}

async function updateRechargeApprovedRowWithFallback(params: {
  id: string;
  existingStatus?: string | null;
  reviewerWithMarker: string;
  nowIso: string;
  chatId: string | null;
  messageId: number | null;
}): Promise<{ data: DbRechargeRow | null; error: { message: string; code?: string } | null }> {
  const fullPatch: Record<string, unknown> = {
    status: 'အတည်ပြုပြီး',
    reviewed_by: params.reviewerWithMarker,
    reviewed_at: params.nowIso,
  };
  if (params.chatId) fullPatch.telegram_chat_id = params.chatId;
  if (params.messageId) fullPatch.telegram_message_id = params.messageId;

  const runUpdate = async (patch: Record<string, unknown>) => {
    const base = supabaseAdmin.from('recharges').update(patch).eq('id', params.id);
    const filtered = params.existingStatus
      ? applyStatusMatchFilter(base, params.existingStatus)
      : base.in('status', ['စစ်ဆေးဆဲ', 'pending', 'Pending']);
    const res = await filtered.select().maybeSingle();
    return {
      data: (res.data as DbRechargeRow | null) ?? null,
      error: res.error ? { message: res.error.message, code: res.error.code } : null,
    };
  };

  let res = await runUpdate(fullPatch);
  if (res.error && isStatusCheckConstraintError(res.error)) {
    res = await runUpdate({ ...fullPatch, status: 'approved' });
  }
  if (
    res.error &&
    /column .* does not exist|schema cache/i.test(res.error.message || '')
  ) {
    const minimalPatch: Record<string, unknown> = {
      status: 'အတည်ပြုပြီး',
      reviewed_by: params.reviewerWithMarker,
      reviewed_at: params.nowIso,
    };
    res = await runUpdate(minimalPatch);
    if (res.error && isStatusCheckConstraintError(res.error)) {
      res = await runUpdate({ ...minimalPatch, status: 'approved' });
    }
    if (
      res.error &&
      /column .* does not exist|schema cache/i.test(res.error.message || '')
    ) {
      res = await runUpdate({ status: 'အတည်ပြုပြီး' });
      if (res.error && isStatusCheckConstraintError(res.error)) {
        res = await runUpdate({ status: 'approved' });
      }
    }
  }
  return res;
}

async function annotateAndReconcileApprovedRecharges(
  rows: DbRechargeRow[],
  options?: { allowCredit?: boolean },
): Promise<{ rows: DbRechargeRow[]; creditedAny: boolean }> {
  // Never auto-credit wallets from read/poll endpoints unless explicitly requested.
  const allowCredit = options?.allowCredit === true;
  let creditedAny = false;
  const out: DbRechargeRow[] = [];

  for (const row of rows) {
    if (!row || !row.id) continue;
    if (!isRechargeApprovedStatus(row.status)) {
      out.push({ ...row, wallet_credited: false });
      continue;
    }

    const alreadyCredited = await hasRechargeWalletBeenCredited(row);
    if (alreadyCredited) {
      out.push({ ...row, wallet_credited: true });
      continue;
    }

    if (!allowCredit || !HAS_SERVICE_ROLE_KEY || inFlightRechargeApproveIds.has(row.id)) {
      out.push({ ...row, wallet_credited: false });
      continue;
    }

    // Reconcile approved recharge whose wallet credit had not completed yet (e.g. RC-0094)
    inFlightRechargeApproveIds.add(row.id);
    try {
      const stillCredited = await hasRechargeWalletBeenCredited(row);
      if (stillCredited) {
        out.push({ ...row, wallet_credited: true });
        continue;
      }
      const creditRes = await creditUserWalletOnServer(row);
      if (!creditRes.ok) {
        console.error(
          '[annotateAndReconcileApprovedRecharges] failed for:',
          row.recharge_code || row.id,
          creditRes.error,
        );
        out.push({ ...row, wallet_credited: false });
        continue;
      }
      const nowIso = new Date().toISOString();
      const nextReviewer = withWalletCreditedMarker(row.reviewed_by || 'Telegram');
      creditedRechargeIds.add(row.id);
      try {
        await supabaseAdmin
          .from('recharges')
          .update({
            reviewed_by: nextReviewer,
            reviewed_at: row.reviewed_at || nowIso,
          })
          .eq('id', row.id);
      } catch {
        // Non-fatal if reviewed_by column is unavailable in older schema
      }
      const updatedRow: DbRechargeRow = {
        ...row,
        reviewed_by: nextReviewer,
        wallet_credited: true,
      };
      recentRechargePayloads.set(updatedRow.id, updatedRow);
      creditedAny = true;
      out.push(updatedRow);
    } finally {
      inFlightRechargeApproveIds.delete(row.id);
    }
  }

  return { rows: out, creditedAny };
}

async function approveRechargeInDb(
  identifier: string,
  reviewer: string,
  chatId: string | null,
  messageId: number | null,
  messageText?: string | null,
): Promise<{
  row: DbRechargeRow | null;
  existing: DbRechargeRow | null;
  alreadyProcessed?: boolean;
  duplicate?: boolean;
  previousBalance?: number;
  newBalance?: number;
  actualAdded?: number;
  error?: string;
}> {
  let lockKey = '';
  const readCurrentBalanceFor = async (rec: DbRechargeRow | null): Promise<number | undefined> => {
    if (!rec) return undefined;
    try {
      const lookup = await findCustomerActivityRow({
        userId: rec.user_id,
        userPhone: rec.user_phone,
        userEmail: rec.user_email,
      });
      if (lookup.row && Number.isFinite(Number(lookup.row.wallet_balance))) {
        return Math.max(0, Math.round(Number(lookup.row.wallet_balance)));
      }
    } catch {
      // ignore read failure
    }
    return undefined;
  };
  try {
    const lookup = await lookupRechargeRecord(identifier, messageId, messageText);
    const existing = lookup.row;
    const extractedCode = extractRechargeCodeFromMessageText(messageText);
    const targetId = resolveEffectiveRpcIdentifier(identifier, existing?.id, extractedCode);
    const displayId = (identifier && identifier !== '#MSG' ? identifier : targetId) || '#MSG';

    if (!existing) {
      if (HAS_SERVICE_ROLE_KEY) {
        return {
          row: null,
          existing: null,
          error: lookup.error || `Order not found (${displayId})`,
        };
      }
      if (!targetId || targetId === '#MSG') {
        return {
          row: null,
          existing: null,
          error: lookup.error || `Order not found (${displayId})`,
        };
      }
    }

    if (existing && isRechargeRejectedStatus(existing.status)) {
      const currentBal = await readCurrentBalanceFor(existing);
      return {
        row: null,
        existing,
        alreadyProcessed: true,
        duplicate: true,
        previousBalance: currentBal,
        newBalance: currentBal,
        actualAdded: 0,
        error: `Recharge ${existing.recharge_code || existing.id} ကို ပယ်ဖျက်ပြီးသား ဖြစ်ပါသည်။`,
      };
    }

    // Never allow deposit approval flow to touch Admin Added (ADM-) or Gift Code (GFT-) credits
    if (
      existing &&
      (existing.payment_method === 'Admin Added' ||
        existing.payment_method === 'Gift Code' ||
        /^ADM-/i.test((existing.recharge_code || '').trim()) ||
        /^rec-adm-/i.test((existing.id || '').trim()) ||
        /^GFT-/i.test((existing.recharge_code || '').trim()) ||
        /^rec-gc-/i.test((existing.id || '').trim()))
    ) {
      const currentBal = await readCurrentBalanceFor(existing);
      return {
        row: null,
        existing,
        alreadyProcessed: true,
        duplicate: true,
        previousBalance: currentBal,
        newBalance: currentBal,
        actualAdded: 0,
        error: `Pre-credited record (${existing.recharge_code || existing.id}) ကို Recharge approve ဖြင့် ထပ်မံပေါင်း၍ မရပါ။`,
      };
    }

    lockKey = existing?.id || targetId;
    if (lockKey && inFlightRechargeApproveIds.has(lockKey)) {
      return {
        row: null,
        existing,
        error: `ဤ Recharge (${existing?.recharge_code || lockKey}) ကို အတည်ပြုနေဆဲ ဖြစ်ပါသည်။ ခဏစောင့်ပါ။`,
      };
    }
    if (lockKey) {
      inFlightRechargeApproveIds.add(lockKey);
    }

    const nowIso = new Date().toISOString();
    const reviewerWithMarker = withWalletCreditedMarker(reviewer);

    // Idempotency guard for already-approved recharges:
    // Block all duplicates strictly; only recover if an earlier run explicitly crashed in [PROCESSING].
    if (existing && isRechargeApprovedStatus(existing.status)) {
      const alreadyCredited = await hasRechargeWalletBeenCredited(existing);
      const interruptedProcessing =
        typeof existing.reviewed_by === 'string' &&
        /^\[PROCESSING\]/i.test(existing.reviewed_by.trim()) &&
        !existing.reviewed_by.includes(WALLET_CREDITED_MARKER);
      if (alreadyCredited || !interruptedProcessing) {
        const currentBal = await readCurrentBalanceFor(existing);
        return {
          row: null,
          existing,
          alreadyProcessed: true,
          duplicate: true,
          previousBalance: currentBal,
          newBalance: currentBal,
          actualAdded: 0,
          error: `Duplicate blocked: Recharge ${existing.recharge_code || existing.id} ကို အတည်ပြုပြီး ငွေထည့်သွင်းပြီးသား ဖြစ်ပါသည်။`,
        };
      }
      const recoverWallet = await creditUserWalletOnServer(existing);
      if (!recoverWallet.ok) {
        console.error(
          '[approveRechargeInDb] recovery wallet credit failed:',
          existing.id,
          recoverWallet.error,
        );
        return {
          row: null,
          existing,
          error: recoverWallet.error || 'Wallet credit recovery failed',
        };
      }
      markRechargeCreditedInMemory(existing);
      const stampPatch: Record<string, unknown> = {
        reviewed_by: withWalletCreditedMarker(existing.reviewed_by || reviewer),
        reviewed_at: existing.reviewed_at || nowIso,
      };
      if (chatId && !existing.telegram_chat_id) stampPatch.telegram_chat_id = chatId;
      if (messageId && !existing.telegram_message_id) stampPatch.telegram_message_id = messageId;
      let stampedData: DbRechargeRow | null = null;
      try {
        const stamped = await supabaseAdmin
          .from('recharges')
          .update(stampPatch)
          .eq('id', existing.id)
          .select()
          .maybeSingle();
        stampedData = (stamped?.data as DbRechargeRow | null) ?? null;
      } catch {
        stampedData = null;
      }
      const recoveredRow = stampedData || {
        ...existing,
        reviewed_by: withWalletCreditedMarker(existing.reviewed_by || reviewer),
      };
      recentRechargePayloads.set(recoveredRow.id, recoveredRow);
      void recordIdempotentRechargeSpinGrantServer(recoveredRow).catch(() => {});
      void tryCreditReferralBonusOnQualifyingActivity({
        referredUserId: recoveredRow.user_id || '',
        referredPhone: recoveredRow.user_phone || '',
        referredEmail: recoveredRow.user_email || '',
        qualifyingType: 'recharge',
        qualifyingRef: recoveredRow.recharge_code || recoveredRow.id,
        amountMmk: Number(recoveredRow.amount) || 0,
      }).catch(() => {});
      return {
        row: recoveredRow,
        existing,
        previousBalance: recoverWallet.previousBalance,
        newBalance: recoverWallet.newBalance,
        actualAdded: recoverWallet.actualDelta ?? Math.max(0, Math.round(Number(recoveredRow.amount) || 0)),
      };
    }

    if (HAS_SERVICE_ROLE_KEY && existing) {
      // Check idempotency BEFORE claiming status so duplicate orderId/txId records never double-credit
      if (await hasRechargeWalletBeenCredited(existing)) {
        const currentBal = await readCurrentBalanceFor(existing);
        return {
          row: null,
          existing,
          alreadyProcessed: true,
          duplicate: true,
          previousBalance: currentBal,
          newBalance: currentBal,
          actualAdded: 0,
          error: `Duplicate blocked: Recharge ${existing.recharge_code || existing.id} အတွက် Wallet ထဲသို့ ငွေထည့်သွင်းပြီးသား ဖြစ်ပါသည်။`,
        };
      }

      // Claim the status transition atomically FIRST with [PROCESSING] marker
      // so concurrent Telegram webhooks / Admin clicks across instances cannot both credit.
      const processingReviewer = `[PROCESSING] ${formatStoredReviewer(reviewer) || 'Admin'}`;
      const claimRes = await updateRechargeApprovedRowWithFallback({
        id: existing.id,
        existingStatus: existing.status,
        reviewerWithMarker: processingReviewer,
        nowIso,
        chatId,
        messageId,
      });

      if (!claimRes.data) {
        if (claimRes.error) {
          return { row: null, existing, error: claimRes.error.message };
        }
        const refreshed = await lookupRechargeRecord(existing.id, messageId, messageText);
        const latest = refreshed.row || existing;
        const doneAlready =
          isRechargeApprovedStatus(latest.status) || isRechargeRejectedStatus(latest.status);
        return {
          row: null,
          existing: latest,
          alreadyProcessed: doneAlready,
          error: doneAlready
            ? undefined
            : `Database status update matched 0 rows (current status: ${latest.status || 'empty'}).`,
        };
      }

      const claimedRow = claimRes.data;
      const walletRes = await creditUserWalletOnServer(claimedRow);
      if (!walletRes.ok) {
        console.error(
          '[approveRechargeInDb] wallet credit failed after claim, reverting status:',
          claimedRow.id,
          walletRes.error,
        );
        try {
          await supabaseAdmin
            .from('recharges')
            .update({
              status: existing.status || 'စစ်ဆေးဆဲ',
              reviewed_by: existing.reviewed_by ?? null,
              reviewed_at: existing.reviewed_at ?? null,
            })
            .eq('id', claimedRow.id);
        } catch {
          // Non-fatal rollback error
        }
        return {
          row: null,
          existing,
          error: walletRes.error || 'Wallet credit failed',
        };
      }

      markRechargeCreditedInMemory(claimedRow);

      let finalizedRow: DbRechargeRow = {
        ...claimedRow,
        reviewed_by: reviewerWithMarker,
        wallet_credited: true,
      };
      try {
        const { data: stamped } = await supabaseAdmin
          .from('recharges')
          .update({ reviewed_by: reviewerWithMarker })
          .eq('id', claimedRow.id)
          .select()
          .maybeSingle();
        if (stamped) {
          finalizedRow = { ...(stamped as DbRechargeRow), wallet_credited: true };
        }
      } catch {
        // Non-fatal if reviewed_by column is unavailable in older schema
      }

      recentRechargePayloads.set(finalizedRow.id, finalizedRow);
      void recordIdempotentRechargeSpinGrantServer(finalizedRow).catch(() => {});
      void tryCreditReferralBonusOnQualifyingActivity({
        referredUserId: finalizedRow.user_id || '',
        referredPhone: finalizedRow.user_phone || '',
        referredEmail: finalizedRow.user_email || '',
        qualifyingType: 'recharge',
        qualifyingRef: finalizedRow.recharge_code || finalizedRow.id,
        amountMmk: Number(finalizedRow.amount) || 0,
      }).catch(() => {});
      return {
        row: finalizedRow,
        existing,
        previousBalance: walletRes.previousBalance,
        newBalance: walletRes.newBalance,
        actualAdded: walletRes.actualDelta ?? Math.max(0, Math.round(Number(finalizedRow.amount) || 0)),
      };
    }

    // Non-service-role RPC path: snapshot wallet balance first so we never double-credit
    // AND can automatically recover if telegram_approve_recharge didn't credit the wallet.
    let preWalletBalance: number | null = null;
    if (existing) {
      const preLookup = await findCustomerActivityRow({
        userId: existing.user_id,
        userPhone: existing.user_phone,
        userEmail: existing.user_email,
      }).catch(() => ({ row: null }));
      if (preLookup?.row) {
        preWalletBalance = Math.max(0, Math.round(Number(preLookup.row.wallet_balance) || 0));
      }
    }

    const rpcRes = await supabaseAdmin.rpc('telegram_approve_recharge', {
      p_recharge_identifier: targetId,
      p_reviewer: reviewerWithMarker,
      p_chat_id: chatId,
      p_message_id: messageId,
    });

    const rpcRow = !rpcRes.error ? extractValidRpcRow<DbRechargeRow>(rpcRes.data) : null;
    if (rpcRow) {
      const expectedAmount = Math.round(Number(rpcRow.amount) || 0);
      let walletAlreadyIncreased = false;
      let finalNewBal: number | undefined;
      let finalPrevBal: number | undefined = preWalletBalance ?? undefined;
      let finalAdded = 0;
      if (preWalletBalance !== null && expectedAmount > 0) {
        const postLookup = await findCustomerActivityRow({
          userId: rpcRow.user_id,
          userPhone: rpcRow.user_phone,
          userEmail: rpcRow.user_email,
        }).catch(() => ({ row: null }));
        if (postLookup?.row) {
          const postBal = Math.max(0, Math.round(Number(postLookup.row.wallet_balance) || 0));
          finalNewBal = postBal;
          walletAlreadyIncreased = postBal >= preWalletBalance + expectedAmount;
          if (walletAlreadyIncreased) finalAdded = postBal - preWalletBalance;
        }
      }
      if (!walletAlreadyIncreased && !(await hasRechargeWalletBeenCredited(rpcRow))) {
        const walletRes = await creditUserWalletOnServer(rpcRow);
        if (!walletRes.ok) {
          console.error('[approveRechargeInDb] RPC wallet sync failed:', rpcRow.id, walletRes.error);
          return {
            row: null,
            existing: rpcRow,
            error: walletRes.error || 'Wallet balance sync failed after RPC approval',
          };
        }
        finalPrevBal = walletRes.previousBalance;
        finalNewBal = walletRes.newBalance;
        finalAdded = walletRes.actualDelta ?? expectedAmount;
      } else if (finalNewBal === undefined) {
        finalNewBal = await readCurrentBalanceFor(rpcRow);
      }
      creditedRechargeIds.add(rpcRow.id);
      recentRechargePayloads.set(rpcRow.id, rpcRow);
      void recordIdempotentRechargeSpinGrantServer(rpcRow).catch(() => {});
      void tryCreditReferralBonusOnQualifyingActivity({
        referredUserId: rpcRow.user_id || '',
        referredPhone: rpcRow.user_phone || '',
        referredEmail: rpcRow.user_email || '',
        qualifyingType: 'recharge',
        qualifyingRef: rpcRow.recharge_code || rpcRow.id,
        amountMmk: Number(rpcRow.amount) || 0,
      }).catch(() => {});
      return {
        row: rpcRow,
        existing,
        previousBalance: finalPrevBal,
        newBalance: finalNewBal,
        actualAdded: finalAdded,
      };
    }

    if (rpcRes.error) {
      console.error('[approveRechargeInDb] RPC telegram_approve_recharge error:', targetId, rpcRes.error.message);
    }

    const fallbackAmount = existing ? Math.round(Number(existing.amount) || 0) : 0;
    let fallbackCreditRes: {
      previousBalance?: number;
      newBalance?: number;
      actualDelta?: number;
    } = {};
    if (existing && fallbackAmount > 0) {
      const preCredit = await creditUserWalletOnServer(existing);
      if (!preCredit.ok) {
        return {
          row: null,
          existing,
          error: preCredit.error || 'Wallet credit failed',
        };
      }
      fallbackCreditRes = preCredit;
    }

    const fallbackRes = await updateRechargeApprovedRowWithFallback({
      id: targetId,
      existingStatus: existing?.status,
      reviewerWithMarker,
      nowIso,
      chatId,
      messageId,
    });

    if (fallbackRes.data) {
      const row = fallbackRes.data;
      if (!existing && Math.round(Number(row.amount) || 0) > 0) {
        const postCredit = await creditUserWalletOnServer(row);
        if (!postCredit.ok) {
          await supabaseAdmin
            .from('recharges')
            .update({ status: 'စစ်ဆေးဆဲ', reviewed_by: null, reviewed_at: null })
            .eq('id', row.id);
          return {
            row: null,
            existing,
            error: postCredit.error || 'Wallet credit failed',
          };
        }
        fallbackCreditRes = postCredit;
      }
      creditedRechargeIds.add(row.id);
      recentRechargePayloads.set(row.id, row);
      void recordIdempotentRechargeSpinGrantServer(row).catch(() => {});
      void tryCreditReferralBonusOnQualifyingActivity({
        referredUserId: row.user_id || '',
        referredPhone: row.user_phone || '',
        referredEmail: row.user_email || '',
        qualifyingType: 'recharge',
        qualifyingRef: row.recharge_code || row.id,
        amountMmk: Number(row.amount) || 0,
      }).catch(() => {});
      return {
        row,
        existing,
        previousBalance: fallbackCreditRes.previousBalance,
        newBalance: fallbackCreditRes.newBalance,
        actualAdded: fallbackCreditRes.actualDelta ?? Math.max(0, Math.round(Number(row.amount) || 0)),
      };
    }

    if (existing && fallbackAmount > 0) {
      await adjustUserWalletOnServer({
        userId: existing.user_id,
        userPhone: existing.user_phone,
        userEmail: existing.user_email,
        userName: existing.user_name,
        deltaMmk: -fallbackAmount,
      }).catch(() => {});
    }

    const refreshed = await lookupRechargeRecord(targetId, messageId, messageText);
    if (
      refreshed.row &&
      (isRechargeApprovedStatus(refreshed.row.status) ||
        isRechargeRejectedStatus(refreshed.row.status))
    ) {
      const currentBal = await readCurrentBalanceFor(refreshed.row);
      return {
        row: null,
        existing: refreshed.row,
        alreadyProcessed: true,
        duplicate: true,
        previousBalance: currentBal,
        newBalance: currentBal,
        actualAdded: 0,
        error: `Duplicate blocked: Recharge ${refreshed.row.recharge_code || refreshed.row.id} သည် ${refreshed.row.status} ဖြစ်ပြီးသား ဖြစ်ပါသည်။`,
      };
    }

    return {
      row: null,
      existing: refreshed.row || existing,
      error:
        rpcRes.error?.message ||
        fallbackRes.error?.message ||
        lookup.error ||
        `Order not found (${displayId})`,
    };
  } catch (err) {
    return {
      row: null,
      existing: null,
      error: err instanceof Error ? err.message : 'Recharge approval failed',
    };
  } finally {
    if (lockKey) {
      inFlightRechargeApproveIds.delete(lockKey);
    }
  }
}

async function rejectRechargeInDb(
  identifier: string,
  adminNote: string,
  reviewer: string,
  chatId: string | null,
  messageId: number | null,
  messageText?: string | null,
): Promise<{
  row: DbRechargeRow | null;
  existing: DbRechargeRow | null;
  alreadyProcessed?: boolean;
  error?: string;
}> {
  try {
    const lookup = await lookupRechargeRecord(identifier, messageId, messageText);
    const existing = lookup.row;
    if (!existing) {
      if (lookup.error && HAS_SERVICE_ROLE_KEY) {
        return { row: null, existing: null, error: lookup.error };
      }
      if (HAS_SERVICE_ROLE_KEY) {
        return { row: null, existing: null };
      }
    }

    if (
      existing &&
      (isRechargeApprovedStatus(existing.status) || isRechargeRejectedStatus(existing.status))
    ) {
      return { row: null, existing, alreadyProcessed: true };
    }

    const extractedCode = extractRechargeCodeFromMessageText(messageText);
    const targetId = resolveEffectiveRpcIdentifier(identifier, existing?.id, extractedCode);
    const nowIso = new Date().toISOString();

    if (HAS_SERVICE_ROLE_KEY && existing) {
      const updatePatch: Record<string, unknown> = {
        status: 'ပယ်ဖျက်ပြီး',
        admin_note: adminNote,
        reviewed_by: reviewer,
        reviewed_at: nowIso,
      };
      if (chatId) updatePatch.telegram_chat_id = chatId;
      if (messageId) updatePatch.telegram_message_id = messageId;

      let { data: updated, error } = await applyStatusMatchFilter(
        supabaseAdmin.from('recharges').update(updatePatch).eq('id', targetId),
        existing.status,
      )
        .select()
        .maybeSingle();

      if (error && isStatusCheckConstraintError(error)) {
        const retry = await applyStatusMatchFilter(
          supabaseAdmin
            .from('recharges')
            .update({ ...updatePatch, status: 'rejected' })
            .eq('id', targetId),
          existing.status,
        )
          .select()
          .maybeSingle();
        updated = retry.data;
        error = retry.error;
      }

      if (updated) {
        const row = updated as DbRechargeRow;
        recentRechargePayloads.set(row.id, row);
        return { row, existing };
      }

      if (error) {
        console.error('[rejectRechargeInDb] db update error:', targetId, error.message);
        return { row: null, existing, error: error.message };
      }

      const refreshed = await lookupRechargeRecord(targetId, messageId, messageText);
      const latest = refreshed.row || existing;
      const doneAlready =
        isRechargeApprovedStatus(latest.status) || isRechargeRejectedStatus(latest.status);
      return {
        row: null,
        existing: latest,
        alreadyProcessed: doneAlready,
        error: doneAlready
          ? undefined
          : `Database status update matched 0 rows (current status: ${latest.status || 'empty'}).`,
      };
    }

    const rpcRes = await supabaseAdmin.rpc('telegram_reject_recharge', {
      p_recharge_identifier: targetId,
      p_admin_note: adminNote,
      p_reviewer: reviewer,
      p_chat_id: chatId,
      p_message_id: messageId,
    });

    const rpcRow = !rpcRes.error ? extractValidRpcRow<DbRechargeRow>(rpcRes.data) : null;
    if (rpcRow) {
      recentRechargePayloads.set(rpcRow.id, rpcRow);
      return { row: rpcRow, existing };
    }

    if (rpcRes.error) {
      console.error('[rejectRechargeInDb] RPC telegram_reject_recharge error:', targetId, rpcRes.error.message);
    }

    const updatePatch: Record<string, unknown> = {
      status: 'ပယ်ဖျက်ပြီး',
      admin_note: adminNote,
      reviewed_by: reviewer,
      reviewed_at: nowIso,
    };
    if (chatId) updatePatch.telegram_chat_id = chatId;
    if (messageId) updatePatch.telegram_message_id = messageId;

    const fallbackQuery = supabaseAdmin
      .from('recharges')
      .update(updatePatch)
      .eq('id', targetId);
    const { data: updated, error } = existing
      ? await applyStatusMatchFilter(fallbackQuery, existing.status).select().maybeSingle()
      : await fallbackQuery.in('status', ['စစ်ဆေးဆဲ', 'pending', 'Pending']).select().maybeSingle();

    if (updated) {
      const row = updated as DbRechargeRow;
      recentRechargePayloads.set(row.id, row);
      return { row, existing };
    }

    const refreshed = await lookupRechargeRecord(targetId, messageId, messageText);
    if (
      refreshed.row &&
      (isRechargeApprovedStatus(refreshed.row.status) ||
        isRechargeRejectedStatus(refreshed.row.status))
    ) {
      return { row: null, existing: refreshed.row, alreadyProcessed: true };
    }

    return {
      row: null,
      existing: refreshed.row || existing,
      error: rpcRes.error?.message || error?.message || lookup.error,
    };
  } catch (err) {
    return {
      row: null,
      existing: null,
      error: err instanceof Error ? err.message : 'Recharge rejection failed',
    };
  }
}

async function updateRechargeNoteInDb(params: {
  rechargeIdentifier?: string;
  replyToMessageId?: number;
  adminNote: string;
  reviewer: string;
}): Promise<DbRechargeRow | null> {
  const cleanNote = params.adminNote.trim();
  if (!cleanNote) return null;

  if (!HAS_SERVICE_ROLE_KEY) {
    const rpcRes = await supabaseAdmin.rpc('telegram_update_recharge_note', {
      p_recharge_identifier: params.rechargeIdentifier || null,
      p_admin_note: cleanNote,
      p_reviewer: params.reviewer,
      p_reply_to_message_id: params.replyToMessageId ?? null,
    });

    const rpcRow = !rpcRes.error ? extractValidRpcRow<DbRechargeRow>(rpcRes.data) : null;
    if (rpcRow) {
      return rpcRow;
    }
  }

  let targetRow: DbRechargeRow | null = null;
  if (params.rechargeIdentifier) {
    targetRow = await getRechargeByIdentifier(params.rechargeIdentifier);
  }
  if (!targetRow && params.replyToMessageId) {
    const { data } = await supabaseAdmin
      .from('recharges')
      .select('*')
      .eq('telegram_message_id', params.replyToMessageId)
      .maybeSingle();
    targetRow = (data as DbRechargeRow | null) || null;
  }

  if (!targetRow) return null;

  const isPending =
    targetRow.status === 'စစ်ဆေးဆဲ' || targetRow.status.toLowerCase() === 'pending';

  const { data: updated } = await supabaseAdmin
    .from('recharges')
    .update({
      status: isPending ? 'ပယ်ဖျက်ပြီး' : targetRow.status,
      admin_note: cleanNote,
      reviewed_by: params.reviewer,
      reviewed_at: targetRow.reviewed_at || new Date().toISOString(),
    })
    .eq('id', targetRow.id)
    .select()
    .maybeSingle();

  if (updated) {
    const row = updated as DbRechargeRow;
    recentRechargePayloads.set(row.id, row);
    return row;
  }
  return null;
}

function parseIncomingOrderPayload(rawBody: unknown): {
  id: string;
  orderCode: string | null;
  payloadRow: DbOrderRow | null;
} {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<
    string,
    unknown
  >;
  const nested =
    body.order && typeof body.order === 'object'
      ? (body.order as Record<string, unknown>)
      : {};
  const src: Record<string, unknown> = { ...nested, ...body };

  const rawId =
    typeof src.id === 'string'
      ? src.id.trim()
      : typeof src.orderId === 'string'
        ? src.orderId.trim()
        : '';

  const rawCode = normalizeTextField(src.order_code ?? src.orderNo, 64);
  const gameId = normalizeTextField(src.game_id ?? src.gameId, 80) || 'game';
  const gameTitle = normalizeTextField(src.game_title ?? src.gameTitle, 120);
  const packId = normalizeTextField(src.pack_id ?? src.packageId, 120) || 'pack';
  const packName = normalizeTextField(src.pack_name ?? src.packageName, 160);
  const gameIdValue = normalizeTextField(
    src.game_id_value ?? src.gameUserId,
    120,
  );
  const quantity = Math.max(1, Math.round(Number(src.quantity) || 1));
  const totalAmount = Number(src.total_amount ?? src.totalPriceMmk);
  const unitAmount = Number(
    src.unit_amount ??
      src.unitPriceMmk ??
      (Number.isFinite(totalAmount) ? totalAmount / quantity : 0),
  );

  if (
    !rawId ||
    !gameTitle ||
    !packName ||
    !gameIdValue ||
    !Number.isFinite(totalAmount) ||
    totalAmount < 0
  ) {
    return {
      id: rawId,
      orderCode: rawCode,
      payloadRow: null,
    };
  }

  const fallbackCode =
    rawCode || `#${rawId.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase() || 'NEW'}`;

  const originalAmtRaw = Number(src.original_amount ?? src.originalPriceMmk);
  const discountPctRaw = Number(src.discount_percent ?? src.discountPercent);
  const discountAmtRaw = Number(src.discount_amount ?? src.discountAmountMmk);

  return {
    id: rawId,
    orderCode: rawCode,
    payloadRow: {
      id: rawId,
      order_code: fallbackCode,
      user_id: normalizeTextField(src.user_id ?? src.userId, 120),
      user_name: normalizeTextField(src.user_name ?? src.userName, 120),
      user_phone: normalizeTextField(src.user_phone ?? src.userPhone, 40),
      user_email: normalizeTextField(src.user_email ?? src.userEmail, 160),
      game_id: gameId,
      game_title: gameTitle,
      pack_id: packId,
      pack_name: packName,
      server_region:
        normalizeTextField(src.server_region ?? src.serverRegion, 40) === 'Myanmar'
          ? 'Myanmar'
          : 'Global',
      game_id_value: gameIdValue,
      server_id_value: normalizeTextField(
        src.server_id_value ?? src.gameServerId,
        80,
      ),
      player_name: normalizeTextField(src.player_name ?? src.playerName, 100),
      quantity,
      unit_amount:
        Number.isFinite(unitAmount) && unitAmount >= 0 ? Math.round(unitAmount) : 0,
      original_amount:
        Number.isFinite(originalAmtRaw) && originalAmtRaw > 0
          ? Math.round(originalAmtRaw)
          : null,
      discount_percent:
        Number.isFinite(discountPctRaw) && discountPctRaw > 0
          ? Math.min(90, Math.round(discountPctRaw * 100) / 100)
          : 0,
      discount_amount:
        Number.isFinite(discountAmtRaw) && discountAmtRaw > 0
          ? Math.round(discountAmtRaw)
          : 0,
      vip_level: normalizeTextField(src.vip_level ?? src.vipLevelName, 60),
      total_amount: Math.round(totalAmount),
      status: normalizeTextField(src.status, 40) || 'စစ်ဆေးဆဲ',
      admin_note: null,
      telegram_chat_id: null,
      telegram_message_id: null,
      reviewed_by: null,
      reviewed_at: null,
      created_at:
        normalizeTextField(src.created_at ?? src.createdAt, 64) ||
        new Date().toISOString(),
      input_mode: normalizeTextField(src.input_mode ?? src.inputMode, 32),
      id_label: normalizeTextField(src.id_label ?? src.idLabel, 80),
      server_id_label: normalizeTextField(src.server_id_label ?? src.serverIdLabel, 80),
    },
  };
}

function extractOrderCodeFromMessageText(messageText?: string | null): string | null {
  if (!messageText) return null;
  const tagMatch = messageText.match(/\[ORD:([^\]\s]+)\]/i);
  if (tagMatch?.[1]) return tagMatch[1].trim();
  const orderLineMatch = messageText.match(
    /(?:Order No:|ORDER\s+(?:COMPLETED|REJECTED|PROCESSING|GAME ORDER)\s+—)\s*(#[0-9A-Za-z-]+|ORD-[0-9A-Za-z-]+)/i,
  );
  if (orderLineMatch?.[1]) return orderLineMatch[1].trim();
  const ordCodeMatch = messageText.match(/\b(ORD-[0-9A-Za-z]{3,})\b/i);
  if (ordCodeMatch?.[1]) return ordCodeMatch[1].trim().toUpperCase();
  const hashCodeMatch = messageText.match(/(?:^|[\s—-])(#[0-9A-Za-z]{3,})\b/);
  return hashCodeMatch?.[1] ? hashCodeMatch[1].trim() : null;
}

async function lookupOrderRecord(
  identifier: string,
  messageId?: number | null,
  messageText?: string | null,
): Promise<{ row: DbOrderRow | null; error?: string }> {
  const clean = typeof identifier === 'string' ? identifier.trim() : '';
  let lastError: string | undefined;

  try {
    if (clean && clean !== '#MSG' && clean.length <= 128 && !/[\r\n\0]/.test(clean)) {
      const byId = await supabaseAdmin
        .from('orders')
        .select('*')
        .eq('id', clean)
        .maybeSingle();

      if (byId.data) {
        return { row: byId.data as DbOrderRow };
      }
      if (byId.error) {
        lastError = byId.error.message;
        console.error('[lookupOrderRecord] byId error:', clean, byId.error.message);
      }

      const codeVariants = Array.from(
        new Set(
          /^\d{3,}$/.test(clean)
            ? [clean, `#${clean}`, `ORD-${clean}`]
            : [clean, clean.toUpperCase()],
        ),
      );

      const byCode = await supabaseAdmin
        .from('orders')
        .select('*')
        .in('order_code', codeVariants)
        .limit(1)
        .maybeSingle();

      if (byCode.data) {
        return { row: byCode.data as DbOrderRow };
      }
      if (byCode.error && !lastError) {
        lastError = byCode.error.message;
        console.error('[lookupOrderRecord] byCode error:', clean, byCode.error.message);
      }
    }

    if (typeof messageId === 'number' && Number.isFinite(messageId) && messageId > 0) {
      const byMsg = await supabaseAdmin
        .from('orders')
        .select('*')
        .eq('telegram_message_id', messageId)
        .limit(1)
        .maybeSingle();
      if (byMsg.data) {
        return { row: byMsg.data as DbOrderRow };
      }
      if (byMsg.error && !lastError) {
        lastError = byMsg.error.message;
        console.error('[lookupOrderRecord] byMsg error:', messageId, byMsg.error.message);
      }
    }

    const extractedCode = extractOrderCodeFromMessageText(messageText);
    if (extractedCode) {
      const byExtracted = await supabaseAdmin
        .from('orders')
        .select('*')
        .eq('order_code', extractedCode)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (byExtracted.data) {
        return { row: byExtracted.data as DbOrderRow };
      }
    }

    if (clean && recentOrderPayloads.has(clean)) {
      const cached = recentOrderPayloads.get(clean)!;
      const ensured = await ensureOrderRowInDb({
        id: cached.id,
        orderCode: cached.order_code,
        payloadRow: cached,
      });
      if (ensured.row) {
        return { row: ensured.row };
      }
      if (ensured.dbWarning && !lastError) {
        lastError = ensured.dbWarning;
      }
    }

    return { row: null, error: lastError };
  } catch (err) {
    return {
      row: null,
      error: err instanceof Error ? err.message : 'Order lookup failed',
    };
  }
}

async function getOrderByIdentifier(
  identifier: string,
  messageId?: number | null,
  messageText?: string | null,
): Promise<DbOrderRow | null> {
  const res = await lookupOrderRecord(identifier, messageId, messageText);
  return res.row;
}

async function saveOrderPlayerName(
  orderId: string,
  playerName: string | null | undefined,
): Promise<void> {
  const cleanName = typeof playerName === 'string' ? playerName.trim() : '';
  if (!cleanName || !HAS_SERVICE_ROLE_KEY) return;
  try {
    const res = await supabaseAdmin
      .from('orders')
      .update({ player_name: cleanName })
      .eq('id', orderId);
    if (res.error && res.error.message?.toLowerCase().includes('player_name')) {
      await supabaseAdmin
        .from('orders')
        .update({ receipt_url: `ign:${encodeURIComponent(cleanName)}` })
        .eq('id', orderId);
    }
  } catch (err) {
    console.warn('[saveOrderPlayerName] non-fatal:', err);
  }
}

async function ensureOrderRowInDb(params: {
  id: string;
  orderCode: string | null;
  payloadRow: DbOrderRow | null;
}): Promise<{ row: DbOrderRow | null; dbWarning?: string }> {
  const payloadPlayerName = params.payloadRow
    ? resolveOrderPlayerName(params.payloadRow)
    : null;

  const payloadInputMode = params.payloadRow?.input_mode ?? null;
  const payloadIdLabel = params.payloadRow?.id_label ?? null;
  const payloadServerIdLabel = params.payloadRow?.server_id_label ?? null;
  const payloadOriginalAmount = params.payloadRow?.original_amount ?? null;
  const payloadDiscountPercent = params.payloadRow?.discount_percent ?? 0;
  const payloadDiscountAmount = params.payloadRow?.discount_amount ?? 0;
  const payloadVipLevel = params.payloadRow?.vip_level ?? null;

  const byId = await getOrderByIdentifier(params.id);
  if (byId) {
    if (payloadPlayerName && !resolveOrderPlayerName(byId)) {
      await saveOrderPlayerName(byId.id, payloadPlayerName);
    }
    return {
      row: {
        ...byId,
        player_name: resolveOrderPlayerName(byId) ?? payloadPlayerName,
        input_mode: byId.input_mode ?? payloadInputMode,
        id_label: byId.id_label ?? payloadIdLabel,
        server_id_label: byId.server_id_label ?? payloadServerIdLabel,
        original_amount:
          byId.original_amount && byId.original_amount > 0
            ? byId.original_amount
            : payloadOriginalAmount,
        discount_percent:
          byId.discount_percent && byId.discount_percent > 0
            ? byId.discount_percent
            : payloadDiscountPercent,
        discount_amount:
          byId.discount_amount && byId.discount_amount > 0
            ? byId.discount_amount
            : payloadDiscountAmount,
        vip_level: byId.vip_level ?? payloadVipLevel,
      },
    };
  }

  if (params.orderCode) {
    const byCode = await getOrderByIdentifier(params.orderCode);
    if (byCode) {
      if (payloadPlayerName && !resolveOrderPlayerName(byCode)) {
        await saveOrderPlayerName(byCode.id, payloadPlayerName);
      }
      return {
        row: {
          ...byCode,
          player_name: resolveOrderPlayerName(byCode) ?? payloadPlayerName,
          input_mode: byCode.input_mode ?? payloadInputMode,
          id_label: byCode.id_label ?? payloadIdLabel,
          server_id_label: byCode.server_id_label ?? payloadServerIdLabel,
          original_amount:
            byCode.original_amount && byCode.original_amount > 0
              ? byCode.original_amount
              : payloadOriginalAmount,
          discount_percent:
            byCode.discount_percent && byCode.discount_percent > 0
              ? byCode.discount_percent
              : payloadDiscountPercent,
          discount_amount:
            byCode.discount_amount && byCode.discount_amount > 0
              ? byCode.discount_amount
              : payloadDiscountAmount,
          vip_level: byCode.vip_level ?? payloadVipLevel,
        },
      };
    }
  }

  if (!params.payloadRow) {
    return { row: null };
  }

  const upsertData: Record<string, unknown> = {
    id: params.payloadRow.id,
    user_id: params.payloadRow.user_id,
    user_name: params.payloadRow.user_name,
    user_phone: params.payloadRow.user_phone,
    user_email: params.payloadRow.user_email,
    game_id: params.payloadRow.game_id,
    game_title: params.payloadRow.game_title,
    pack_id: params.payloadRow.pack_id,
    pack_name: params.payloadRow.pack_name,
    server_region: params.payloadRow.server_region,
    game_id_value: params.payloadRow.game_id_value,
    server_id_value: params.payloadRow.server_id_value,
    quantity: params.payloadRow.quantity,
    unit_amount: params.payloadRow.unit_amount,
    total_amount: params.payloadRow.total_amount,
    status: params.payloadRow.status || 'စစ်ဆေးဆဲ',
  };
  if (params.orderCode && params.orderCode !== '#...') {
    upsertData.order_code = params.orderCode;
  }

  let { data: upserted, error: upsertErr } = await supabaseAdmin
    .from('orders')
    .upsert(
      {
        ...upsertData,
        ...(payloadPlayerName ? { player_name: payloadPlayerName } : {}),
        ...(params.payloadRow.original_amount
          ? { original_amount: params.payloadRow.original_amount }
          : {}),
        ...(params.payloadRow.discount_percent
          ? { discount_percent: params.payloadRow.discount_percent }
          : {}),
        ...(params.payloadRow.discount_amount
          ? { discount_amount: params.payloadRow.discount_amount }
          : {}),
        ...(params.payloadRow.vip_level ? { vip_level: params.payloadRow.vip_level } : {}),
      },
      { onConflict: 'id' },
    )
    .select()
    .maybeSingle();

  if (
    upsertErr &&
    (upsertErr.message?.includes('original_amount') ||
      upsertErr.message?.includes('discount_percent') ||
      upsertErr.message?.includes('vip_level') ||
      upsertErr.message?.includes('player_name'))
  ) {
    const fallbackUpsert = {
      ...upsertData,
      ...(payloadPlayerName
        ? { receipt_url: `ign:${encodeURIComponent(payloadPlayerName)}` }
        : {}),
    };
    const retry = await supabaseAdmin
      .from('orders')
      .upsert(fallbackUpsert, { onConflict: 'id' })
      .select()
      .maybeSingle();
    upserted = retry.data;
    upsertErr = retry.error;
  }

  if (!upsertErr && upserted) {
    const row = upserted as DbOrderRow;
    return {
      row: {
        ...row,
        player_name: resolveOrderPlayerName(row) ?? payloadPlayerName,
        original_amount: row.original_amount ?? params.payloadRow.original_amount ?? null,
        discount_percent: row.discount_percent ?? params.payloadRow.discount_percent ?? 0,
        discount_amount: row.discount_amount ?? params.payloadRow.discount_amount ?? 0,
        vip_level: row.vip_level ?? params.payloadRow.vip_level ?? null,
      },
    };
  }

  return {
    row: null,
    dbWarning: upsertErr?.message || undefined,
  };
}

async function saveOrderTelegramMessage(
  orderId: string,
  chatId: string,
  messageId: number,
): Promise<void> {
  if (HAS_SERVICE_ROLE_KEY) {
    const { error } = await supabaseAdmin
      .from('orders')
      .update({
        telegram_chat_id: chatId,
        telegram_message_id: messageId,
      })
      .eq('id', orderId);
    if (!error) return;
  }

  try {
    const rpcRes = await supabaseAdmin.rpc('telegram_set_order_message', {
      p_order_id: orderId,
      p_chat_id: chatId,
      p_message_id: messageId,
    });
    if (!rpcRes.error) return;
  } catch {
    // Fallback to direct update if RPC is unavailable
  }

  await supabaseAdmin
    .from('orders')
    .update({
      telegram_chat_id: chatId,
      telegram_message_id: messageId,
    })
    .eq('id', orderId);
}

async function refundOrderWalletOnServer(
  row: DbOrderRow,
): Promise<{ ok: boolean; error?: string }> {
  const amount = Number(row.total_amount) || 0;
  if (!Number.isFinite(amount) || amount <= 0) return { ok: true };
  return adjustUserWalletOnServer({
    userId: row.user_id,
    userPhone: row.user_phone,
    userEmail: row.user_email,
    userName: row.user_name,
    deltaMmk: amount,
  });
}

function isStatusCheckConstraintError(
  err: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!err) return false;
  if (err.code === '23514') return true;
  const msg = (err.message || '').toLowerCase();
  return (
    msg.includes('orders_status_check') ||
    msg.includes('recharges_status_check') ||
    msg.includes('check constraint')
  );
}

async function processOrderInDb(
  identifier: string,
  reviewer: string,
  chatId: string | null,
  messageId: number | null,
  messageText?: string | null,
): Promise<{
  row: DbOrderRow | null;
  existing: DbOrderRow | null;
  alreadyProcessed?: boolean;
  error?: string;
}> {
  try {
    const lookup = await lookupOrderRecord(identifier, messageId, messageText);
    const existing = lookup.row;
    if (!existing && lookup.error && HAS_SERVICE_ROLE_KEY) {
      return { row: null, existing: null, error: lookup.error };
    }

    if (existing && getEffectiveOrderStatus(existing) !== 'စစ်ဆေးဆဲ') {
      return { row: null, existing, alreadyProcessed: true };
    }

    const extractedCode = extractOrderCodeFromMessageText(messageText);
    const targetId = resolveEffectiveRpcIdentifier(identifier, existing?.id, extractedCode);
    const nowIso = new Date().toISOString();

    if (!HAS_SERVICE_ROLE_KEY) {
      const rpcRes = await supabaseAdmin.rpc('telegram_process_order', {
        p_order_identifier: targetId,
        p_reviewer: reviewer,
        p_chat_id: chatId,
        p_message_id: messageId,
      });

      const rpcRow = !rpcRes.error ? extractValidRpcRow<DbOrderRow>(rpcRes.data) : null;
      if (rpcRow) {
        recentOrderPayloads.set(rpcRow.id, rpcRow);
        return { row: rpcRow, existing };
      }
      if (rpcRes.error) {
        console.error('[processOrderInDb] RPC telegram_process_order error:', targetId, rpcRes.error.message);
      }
    }

    if (!existing && HAS_SERVICE_ROLE_KEY) {
      return { row: null, existing: null };
    }

    const updatePatch: Record<string, unknown> = {
      status: 'လုပ်ဆောင်နေပါသည်',
      reviewed_by: reviewer,
      reviewed_at: nowIso,
    };
    if (chatId) updatePatch.telegram_chat_id = chatId;
    if (messageId) updatePatch.telegram_message_id = messageId;

    const baseQuery = supabaseAdmin
      .from('orders')
      .update(updatePatch)
      .eq('id', targetId);
    const primaryRes = existing
      ? await applyStatusMatchFilter(baseQuery, existing.status).select().maybeSingle()
      : await baseQuery.in('status', ['စစ်ဆေးဆဲ', 'pending', 'Pending']).select().maybeSingle();

    if (primaryRes.data) {
      const row = primaryRes.data as DbOrderRow;
      recentOrderPayloads.set(row.id, row);
      return { row, existing };
    }

    if (isStatusCheckConstraintError(primaryRes.error)) {
      const engQuery = supabaseAdmin
        .from('orders')
        .update({
          ...updatePatch,
          status: 'processing',
        })
        .eq('id', targetId);
      const englishRes = existing
        ? await applyStatusMatchFilter(engQuery, existing.status).select().maybeSingle()
        : await engQuery.in('status', ['စစ်ဆေးဆဲ', 'pending', 'Pending']).select().maybeSingle();

      if (englishRes.data) {
        const row = englishRes.data as DbOrderRow;
        recentOrderPayloads.set(row.id, row);
        return { row, existing };
      }

      if (isStatusCheckConstraintError(englishRes.error)) {
        const markerPatch: Record<string, unknown> = {
          reviewed_by: `${PROCESSING_REVIEWER_PREFIX}${reviewer}`,
          reviewed_at: nowIso,
        };
        if (chatId) markerPatch.telegram_chat_id = chatId;
        if (messageId) markerPatch.telegram_message_id = messageId;

        const markerQuery = supabaseAdmin
          .from('orders')
          .update(markerPatch)
          .eq('id', targetId);
        const markerRes = existing
          ? await applyStatusMatchFilter(markerQuery, existing.status).select().maybeSingle()
          : await markerQuery.in('status', ['စစ်ဆေးဆဲ', 'pending', 'Pending']).select().maybeSingle();

        if (markerRes.data) {
          const storedRow = markerRes.data as DbOrderRow;
          const effectiveRow: DbOrderRow = {
            ...storedRow,
            status: 'လုပ်ဆောင်နေပါသည်',
            reviewed_by: `${PROCESSING_REVIEWER_PREFIX}${reviewer}`,
          };
          recentOrderPayloads.set(effectiveRow.id, effectiveRow);
          return { row: effectiveRow, existing };
        }

        return {
          row: null,
          existing,
          error: markerRes.error?.message || englishRes.error?.message,
        };
      }

      return {
        row: null,
        existing,
        error: englishRes.error?.message,
      };
    }

    if (primaryRes.error) {
      console.error('[processOrderInDb] db update error:', targetId, primaryRes.error.message);
      return { row: null, existing, error: primaryRes.error.message };
    }

    const refreshed = await lookupOrderRecord(targetId, messageId, messageText);
    const latest = refreshed.row || existing;
    const doneAlready = latest ? getEffectiveOrderStatus(latest) !== 'စစ်ဆေးဆဲ' : false;
    return {
      row: null,
      existing: latest,
      alreadyProcessed: doneAlready,
      error: doneAlready
        ? undefined
        : lookup.error ||
          (latest
            ? `Database status update matched 0 rows (current status: ${latest.status || 'empty'}).`
            : undefined),
    };
  } catch (err) {
    return {
      row: null,
      existing: null,
      error: err instanceof Error ? err.message : 'Order processing update failed',
    };
  }
}

async function approveOrderInDb(
  identifier: string,
  reviewer: string,
  chatId: string | null,
  messageId: number | null,
  messageText?: string | null,
): Promise<{
  row: DbOrderRow | null;
  existing: DbOrderRow | null;
  alreadyProcessed?: boolean;
  error?: string;
}> {
  try {
    const lookup = await lookupOrderRecord(identifier, messageId, messageText);
    const existing = lookup.row;
    if (!existing && lookup.error && HAS_SERVICE_ROLE_KEY) {
      return { row: null, existing: null, error: lookup.error };
    }

    if (existing) {
      const eff = getEffectiveOrderStatus(existing);
      if (eff === 'အတည်ပြုပြီး' || eff === 'ပယ်ဖျက်ပြီး') {
        return { row: null, existing, alreadyProcessed: true };
      }
    } else if (HAS_SERVICE_ROLE_KEY) {
      return { row: null, existing: null };
    }

    const extractedCode = extractOrderCodeFromMessageText(messageText);
    const targetId = resolveEffectiveRpcIdentifier(identifier, existing?.id, extractedCode);
    const nowIso = new Date().toISOString();

    if (HAS_SERVICE_ROLE_KEY && existing) {
      const updatePatch: Record<string, unknown> = {
        status: 'အတည်ပြုပြီး',
        reviewed_by: reviewer,
        reviewed_at: nowIso,
      };
      if (chatId) updatePatch.telegram_chat_id = chatId;
      if (messageId) updatePatch.telegram_message_id = messageId;

      let { data: updated, error } = await applyStatusMatchFilter(
        supabaseAdmin.from('orders').update(updatePatch).eq('id', targetId),
        existing.status,
      )
        .select()
        .maybeSingle();

      if (error && isStatusCheckConstraintError(error)) {
        const retry = await applyStatusMatchFilter(
          supabaseAdmin
            .from('orders')
            .update({ ...updatePatch, status: 'approved' })
            .eq('id', targetId),
          existing.status,
        )
          .select()
          .maybeSingle();
        updated = retry.data;
        error = retry.error;
      }

      if (updated) {
        const row = updated as DbOrderRow;
        recentOrderPayloads.set(row.id, row);
        void tryCreditReferralBonusOnQualifyingActivity({
          referredUserId: row.user_id || '',
          referredPhone: row.user_phone || '',
          referredEmail: row.user_email || '',
          qualifyingType: 'order',
          qualifyingRef: row.order_code || row.id,
          amountMmk: Number(row.total_amount) || 0,
        }).catch(() => {});
        return { row, existing };
      }
      if (error) {
        console.error('[approveOrderInDb] db update error:', targetId, error.message);
        return { row: null, existing, error: error.message };
      }
      const refreshed = await lookupOrderRecord(targetId, messageId, messageText);
      const latest = refreshed.row || existing;
      const latestEff = latest ? getEffectiveOrderStatus(latest) : '';
      const doneAlready = latestEff === 'အတည်ပြုပြီး' || latestEff === 'ပယ်ဖျက်ပြီး';
      return {
        row: null,
        existing: latest,
        alreadyProcessed: doneAlready,
        error: doneAlready
          ? undefined
          : `Database status update matched 0 rows (current status: ${latest.status || 'empty'}).`,
      };
    }

    const rpcRes = await supabaseAdmin.rpc('telegram_approve_order', {
      p_order_identifier: targetId,
      p_reviewer: reviewer,
      p_admin_note: null,
    });

    const rpcRow = !rpcRes.error ? extractValidRpcRow<DbOrderRow>(rpcRes.data) : null;
    if (rpcRow) {
      if (chatId && messageId && rpcRow.telegram_message_id !== messageId) {
        await saveOrderTelegramMessage(rpcRow.id, chatId, messageId).catch(() => {});
        rpcRow.telegram_chat_id = chatId;
        rpcRow.telegram_message_id = messageId;
      }
      recentOrderPayloads.set(rpcRow.id, rpcRow);
      return { row: rpcRow, existing };
    }

    if (rpcRes.error) {
      console.error('[approveOrderInDb] RPC telegram_approve_order error:', targetId, rpcRes.error.message);
    }

    const updatePatch: Record<string, unknown> = {
      status: 'အတည်ပြုပြီး',
      reviewed_by: reviewer,
      reviewed_at: nowIso,
    };
    if (chatId) updatePatch.telegram_chat_id = chatId;
    if (messageId) updatePatch.telegram_message_id = messageId;

    const fallbackQuery = supabaseAdmin
      .from('orders')
      .update(updatePatch)
      .eq('id', targetId);
    const { data: updated, error } = existing
      ? await applyStatusMatchFilter(fallbackQuery, existing.status).select().maybeSingle()
      : await fallbackQuery
          .in('status', ['စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'pending', 'processing'])
          .select()
          .maybeSingle();

    if (updated) {
      const row = updated as DbOrderRow;
      recentOrderPayloads.set(row.id, row);
      void tryCreditReferralBonusOnQualifyingActivity({
        referredUserId: row.user_id || '',
        referredPhone: row.user_phone || '',
        referredEmail: row.user_email || '',
        qualifyingType: 'order',
        qualifyingRef: row.order_code || row.id,
        amountMmk: Number(row.total_amount) || 0,
      }).catch(() => {});
      return { row, existing };
    }

    const refreshed = await lookupOrderRecord(targetId, messageId, messageText);
    if (refreshed.row) {
      const eff = getEffectiveOrderStatus(refreshed.row);
      if (eff === 'အတည်ပြုပြီး' || eff === 'ပယ်ဖျက်ပြီး') {
        return { row: null, existing: refreshed.row, alreadyProcessed: true };
      }
    }

    return {
      row: null,
      existing: refreshed.row || existing,
      error: rpcRes.error?.message || error?.message || lookup.error,
    };
  } catch (err) {
    return {
      row: null,
      existing: null,
      error: err instanceof Error ? err.message : 'Order approval failed',
    };
  }
}

async function rejectOrderInDb(
  identifier: string,
  adminNote: string,
  reviewer: string,
  chatId: string | null,
  messageId: number | null,
  messageText?: string | null,
): Promise<{
  row: DbOrderRow | null;
  existing: DbOrderRow | null;
  alreadyProcessed?: boolean;
  error?: string;
}> {
  try {
    const lookup = await lookupOrderRecord(identifier, messageId, messageText);
    const existing = lookup.row;
    if (!existing && lookup.error && HAS_SERVICE_ROLE_KEY) {
      return { row: null, existing: null, error: lookup.error };
    }

    if (existing) {
      const eff = getEffectiveOrderStatus(existing);
      if (eff === 'အတည်ပြုပြီး' || eff === 'ပယ်ဖျက်ပြီး') {
        return { row: null, existing, alreadyProcessed: true };
      }
    } else if (HAS_SERVICE_ROLE_KEY) {
      return { row: null, existing: null };
    }

    const extractedCode = extractOrderCodeFromMessageText(messageText);
    const targetId = resolveEffectiveRpcIdentifier(identifier, existing?.id, extractedCode);
    const nowIso = new Date().toISOString();

    if (HAS_SERVICE_ROLE_KEY && existing) {
      const updatePatch: Record<string, unknown> = {
        status: 'ပယ်ဖျက်ပြီး',
        admin_note: adminNote,
        reviewed_by: reviewer,
        reviewed_at: nowIso,
      };
      if (chatId) updatePatch.telegram_chat_id = chatId;
      if (messageId) updatePatch.telegram_message_id = messageId;

      let { data: updated, error } = await applyStatusMatchFilter(
        supabaseAdmin.from('orders').update(updatePatch).eq('id', targetId),
        existing.status,
      )
        .select()
        .maybeSingle();

      if (error && isStatusCheckConstraintError(error)) {
        const retry = await applyStatusMatchFilter(
          supabaseAdmin
            .from('orders')
            .update({ ...updatePatch, status: 'rejected' })
            .eq('id', targetId),
          existing.status,
        )
          .select()
          .maybeSingle();
        updated = retry.data;
        error = retry.error;
      }

      if (updated) {
        const row = updated as DbOrderRow;
        const refundRes = await refundOrderWalletOnServer(row);
        if (!refundRes.ok) {
          console.error('[rejectOrderInDb] wallet refund failed, rolling back:', row.id, refundRes.error);
          await supabaseAdmin
            .from('orders')
            .update({
              status: existing.status || 'စစ်ဆေးဆဲ',
              admin_note: existing.admin_note ?? null,
              reviewed_by: existing.reviewed_by ?? null,
              reviewed_at: existing.reviewed_at ?? null,
            })
            .eq('id', row.id);
          return {
            row: null,
            existing,
            error: refundRes.error || 'Wallet refund failed',
          };
        }
        recentOrderPayloads.set(row.id, row);
        return { row, existing };
      }
      if (error) {
        console.error('[rejectOrderInDb] db update error:', targetId, error.message);
        return { row: null, existing, error: error.message };
      }
      const refreshed = await lookupOrderRecord(targetId, messageId, messageText);
      const latest = refreshed.row || existing;
      const latestEff = latest ? getEffectiveOrderStatus(latest) : '';
      const doneAlready = latestEff === 'အတည်ပြုပြီး' || latestEff === 'ပယ်ဖျက်ပြီး';
      return {
        row: null,
        existing: latest,
        alreadyProcessed: doneAlready,
        error: doneAlready
          ? undefined
          : `Database status update matched 0 rows (current status: ${latest.status || 'empty'}).`,
      };
    }

    const rpcRes = await supabaseAdmin.rpc('telegram_reject_order', {
      p_order_identifier: targetId,
      p_admin_note: adminNote,
      p_reviewer: reviewer,
    });

    const rpcRow = !rpcRes.error ? extractValidRpcRow<DbOrderRow>(rpcRes.data) : null;
    if (rpcRow) {
      if (chatId && messageId && rpcRow.telegram_message_id !== messageId) {
        await saveOrderTelegramMessage(rpcRow.id, chatId, messageId).catch(() => {});
        rpcRow.telegram_chat_id = chatId;
        rpcRow.telegram_message_id = messageId;
      }
      recentOrderPayloads.set(rpcRow.id, rpcRow);
      return { row: rpcRow, existing };
    }

    if (rpcRes.error) {
      console.error('[rejectOrderInDb] RPC telegram_reject_order error:', targetId, rpcRes.error.message);
    }

    const updatePatch: Record<string, unknown> = {
      status: 'ပယ်ဖျက်ပြီး',
      admin_note: adminNote,
      reviewed_by: reviewer,
      reviewed_at: nowIso,
    };
    if (chatId) updatePatch.telegram_chat_id = chatId;
    if (messageId) updatePatch.telegram_message_id = messageId;

    const fallbackQuery = supabaseAdmin
      .from('orders')
      .update(updatePatch)
      .eq('id', targetId);
    const { data: updated, error } = existing
      ? await applyStatusMatchFilter(fallbackQuery, existing.status).select().maybeSingle()
      : await fallbackQuery
          .in('status', ['စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'pending', 'processing'])
          .select()
          .maybeSingle();

    if (updated) {
      const row = updated as DbOrderRow;
      const refundRes = await refundOrderWalletOnServer(row);
      if (!refundRes.ok) {
        await supabaseAdmin
          .from('orders')
          .update({
            status: existing?.status || 'စစ်ဆေးဆဲ',
            admin_note: existing?.admin_note ?? null,
            reviewed_by: existing?.reviewed_by ?? null,
            reviewed_at: existing?.reviewed_at ?? null,
          })
          .eq('id', row.id);
        return {
          row: null,
          existing,
          error: refundRes.error || 'Wallet refund failed',
        };
      }
      recentOrderPayloads.set(row.id, row);
      return { row, existing };
    }

    const refreshed = await lookupOrderRecord(targetId, messageId, messageText);
    if (refreshed.row) {
      const eff = getEffectiveOrderStatus(refreshed.row);
      if (eff === 'အတည်ပြုပြီး' || eff === 'ပယ်ဖျက်ပြီး') {
        return { row: null, existing: refreshed.row, alreadyProcessed: true };
      }
    }

    return {
      row: null,
      existing: refreshed.row || existing,
      error: rpcRes.error?.message || error?.message || lookup.error,
    };
  } catch (err) {
    return {
      row: null,
      existing: null,
      error: err instanceof Error ? err.message : 'Order rejection failed',
    };
  }
}

async function updateOrderNoteInDb(params: {
  orderIdentifier?: string;
  replyToMessageId?: number;
  adminNote: string;
  reviewer: string;
}): Promise<DbOrderRow | null> {
  const cleanNote = params.adminNote.trim();
  if (!cleanNote) return null;

  if (!HAS_SERVICE_ROLE_KEY) {
    const rpcRes = await supabaseAdmin.rpc('telegram_update_order_note', {
      p_order_identifier: params.orderIdentifier || null,
      p_admin_note: cleanNote,
      p_reviewer: params.reviewer,
      p_reply_to_message_id: params.replyToMessageId ?? null,
    });
    const rpcRow = !rpcRes.error ? extractValidRpcRow<DbOrderRow>(rpcRes.data) : null;
    if (rpcRow) {
      recentOrderPayloads.set(rpcRow.id, rpcRow);
      return rpcRow;
    }
  }

  const lookup = await lookupOrderRecord(
    params.orderIdentifier || '',
    params.replyToMessageId,
  );
  const targetRow = lookup.row;
  if (!targetRow) return null;

  const keepProcessingPrefix =
    typeof targetRow.reviewed_by === 'string' &&
    targetRow.reviewed_by.startsWith(PROCESSING_REVIEWER_PREFIX) &&
    getEffectiveOrderStatus(targetRow) === 'လုပ်ဆောင်နေပါသည်';

  const { data: updated } = await supabaseAdmin
    .from('orders')
    .update({
      admin_note: cleanNote,
      reviewed_by: keepProcessingPrefix
        ? `${PROCESSING_REVIEWER_PREFIX}${params.reviewer}`
        : params.reviewer,
      reviewed_at: targetRow.reviewed_at || new Date().toISOString(),
    })
    .eq('id', targetRow.id)
    .select()
    .maybeSingle();

  if (updated) {
    const row = updated as DbOrderRow;
    recentOrderPayloads.set(row.id, row);
    return row;
  }
  return null;
}

async function resolveEntityForWalletDeduction(
  kind: 'o' | 'r',
  identifier: string,
  messageId?: number | null,
  messageText?: string | null,
): Promise<{
  id: string;
  code: string;
  userId?: string | null;
  userPhone?: string | null;
  userEmail?: string | null;
  userName?: string | null;
  orderRow?: DbOrderRow;
  rechargeRow?: DbRechargeRow;
  error?: string;
} | null> {
  if (kind === 'o') {
    const lookup = await lookupOrderRecord(identifier, messageId, messageText);
    if (!lookup.row) {
      return lookup.error ? { id: identifier, code: identifier, error: lookup.error } : null;
    }
    const order = lookup.row;
    return {
      id: order.id,
      code: order.order_code,
      userId: order.user_id,
      userPhone: order.user_phone,
      userEmail: order.user_email,
      userName: order.user_name,
      orderRow: order,
    };
  }
  const lookup = await lookupRechargeRecord(identifier, messageId, messageText);
  if (!lookup.row) {
    return lookup.error ? { id: identifier, code: identifier, error: lookup.error } : null;
  }
  const recharge = lookup.row;
  return {
    id: recharge.id,
    code: recharge.recharge_code,
    userId: recharge.user_id,
    userPhone: recharge.user_phone,
    userEmail: recharge.user_email,
    userName: recharge.user_name,
    rechargeRow: recharge,
  };
}

function createCallbackAnswerer(callbackQueryId: string) {
  let answered = false;
  let inFlightPromise: Promise<TelegramApiResponse> | null = null;
  return {
    get isAnswered() {
      return answered;
    },
    async answer(text?: string, showAlert = false): Promise<TelegramApiResponse> {
      if (!callbackQueryId || !TELEGRAM_BOT_TOKEN) {
        answered = true;
        return { ok: false, description: 'Missing callback_query_id or bot token' };
      }
      if (answered && inFlightPromise) {
        return inFlightPromise;
      }
      if (answered) {
        return { ok: true };
      }

      const payload: Record<string, unknown> = {
        callback_query_id: callbackQueryId,
      };
      if (text) {
        payload.text = text.slice(0, 195);
        if (showAlert) {
          payload.show_alert = true;
        }
      }

      const promise = telegramApi('answerCallbackQuery', payload, 6000)
        .then((res) => {
          if (res.ok) {
            answered = true;
          } else {
            const desc = (res.description || '').toLowerCase();
            // Telegram only accepts one answer per callback query; if already expired/answered, lock to avoid futile retries
            if (
              desc.includes('query is too old') ||
              desc.includes('query_id_invalid') ||
              desc.includes('already answered')
            ) {
              answered = true;
            }
            console.error('[answerCallbackQuery] Telegram API error:', {
              callbackQueryId,
              errorCode: res.error_code,
              description: res.description,
            });
          }
          return res;
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          console.error('[answerCallbackQuery] exception:', callbackQueryId, msg);
          return { ok: false, description: msg };
        });

      inFlightPromise = promise;
      answered = true;
      const res = await promise;
      if (!res.ok) {
        const desc = (res.description || '').toLowerCase();
        const permanent =
          desc.includes('query is too old') ||
          desc.includes('query_id_invalid') ||
          desc.includes('already answered');
        if (!permanent) {
          answered = false;
          inFlightPromise = null;
        }
      }
      return res;
    },
    async waitSettled(): Promise<void> {
      if (inFlightPromise) {
        await inFlightPromise.catch(() => {});
      }
    },
  };
}

function resolveInstantCallbackToast(action: string): string | undefined {
  switch (action) {
    case 'rc_ok':
    case 'rec_approve':
    case 'ord_ok':
    case 'ord_approve':
    case 'ord_complete':
      return '⏳ အတည်ပြုနေပါသည်...';
    case 'rc_no':
    case 'rec_reject':
    case 'ord_no':
    case 'ord_reject':
      return '⏳ ပယ်ဖျက်နေပါသည်...';
    case 'ord_pr':
    case 'ord_process':
      return '⏳ Processing ပြောင်းနေပါသည်...';
    case 'wdm_o':
    case 'wdm_r':
      return '💸 Customer Wallet မှ နှုတ်မည့် MMK ပမာဏကို ရွေးချယ်ပါ။';
    case 'wda_o':
    case 'wda_r':
    case 'wdc_o':
    case 'wdc_r':
    case 'delacc_ok':
    case 'delacc_no':
      return '⏳ လုပ်ဆောင်နေပါသည်...';
    default:
      return undefined;
  }
}

function isSupportedTelegramCallbackAction(action: string): boolean {
  return Boolean(resolveInstantCallbackToast(action) || action === 'wdb_o' || action === 'wdb_r');
}

function parseTelegramCallbackData(rawData: string): {
  action: string;
  rest: string;
  valid: boolean;
} {
  const trimmed = typeof rawData === 'string' ? rawData.trim() : '';
  const firstColon = trimmed.indexOf(':');
  if (firstColon <= 0) {
    return { action: '', rest: '', valid: false };
  }
  const action = trimmed.slice(0, firstColon).trim();
  const rest = trimmed.slice(firstColon + 1).trim();
  return {
    action,
    rest,
    valid: Boolean(action && rest && isSupportedTelegramCallbackAction(action)),
  };
}

function parseReplyCommandIntent(rawText: string):
  | { kind: 'approve' }
  | { kind: 'process' }
  | { kind: 'reject'; reason?: string }
  | { kind: 'note'; note: string } {
  const clean = rawText.trim();
  if (
    /^(?:\/approve|approve|ok|confirm|done|complete|အတည်ပြု(?:မည်|မယ်|ပါ)?|လက်ခံ(?:မည်|မယ်|ပါ)?)$/i.test(
      clean,
    )
  ) {
    return { kind: 'approve' };
  }
  if (/^(?:\/process(?:ing)?|process(?:ing)?|လုပ်ဆောင်(?:နေပါသည်|မယ်|မည်)?)$/i.test(clean)) {
    return { kind: 'process' };
  }
  const rejectMatch = clean.match(
    /^(?:\/reject|reject|no|cancel|decline|လက်မခံ(?:ဘူး|ပါ|မယ်|မည်)?|ပယ်ဖျက်(?:မည်|မယ်|ပါ)?|ငြင်းပယ်(?:မည်|မယ်|ပါ)?)(?:\s+([\s\S]+))?$/i,
  );
  if (rejectMatch) {
    return {
      kind: 'reject',
      reason: rejectMatch[1]?.trim() || undefined,
    };
  }
  return { kind: 'note', note: clean };
}

async function sendTelegramActionErrorReply(
  chatId: string,
  replyToMessageId: number,
  codeLabel: string,
  errorReason: string,
): Promise<void> {
  const res = await telegramApi('sendMessage', {
    chat_id: chatId,
    reply_to_message_id: replyToMessageId,
    text: `❌ <b>လုပ်ဆောင်မှု မအောင်မြင်ပါ${codeLabel ? ` (${escapeHtml(codeLabel)})` : ''}</b>\n⚠️ <b>Error:</b> <code>${escapeHtml(truncatePlainText(errorReason, 400))}</code>`,
    parse_mode: 'HTML',
  }).catch(() => ({ ok: false, description: 'sendMessage failed' }));
  if (!res.ok) {
    console.error('[sendTelegramActionErrorReply] failed:', chatId, replyToMessageId, res.description);
  }
}

interface CallbackOutcome {
  toast?: string;
  alertError?: string;
  replyError?: { codeLabel: string; message: string };
}

export async function handleTelegramUpdate(update: TelegramUpdate): Promise<void> {
  const configuredChatId = TELEGRAM_CHAT_ID.trim();

  if (update.callback_query) {
    const cb = update.callback_query;
    const msg = cb.message;
    const chatId = msg ? String(msg.chat.id).trim() : '';
    const cbResponder = createCallbackAnswerer(cb.id);
    const dataStr = typeof cb.data === 'string' ? cb.data : '';
    const parsedCb = parseTelegramCallbackData(dataStr);

    console.info('[telegram/callback] Received:', {
      updateId: update.update_id,
      callbackQueryId: cb.id,
      chatId: chatId || null,
      messageId: msg?.message_id ?? null,
      action: parsedCb.action || null,
      hasData: Boolean(dataStr),
    });

    if (!TELEGRAM_BOT_TOKEN || !configuredChatId) {
      console.error('[telegram/callback] Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID');
      await cbResponder.answer('❌ Bot configuration (TOKEN / CHAT_ID) မပြည့်စုံပါ။', true);
      return;
    }

    if (!msg || chatId !== configuredChatId || !isAuthorizedTelegramAdminUser(cb.from?.id)) {
      console.warn('[telegram/callback] Unauthorized or missing message chat:', {
        receivedChatId: chatId,
        expectedChatLast4: configuredChatId.slice(-4),
        hasMessage: Boolean(msg),
        adminUserAuthorized: isAuthorizedTelegramAdminUser(cb.from?.id),
      });
      await cbResponder.answer(
        !msg
          ? '⚠️ ဤ message ကို inline mode မှ ပြင်ဆင်၍မရပါ။'
          : '❌ Unauthorized Telegram admin (ခွင့်ပြုထားသော Admin မဟုတ်ပါ)။',
        true,
      );
      return;
    }

    if (!parsedCb.valid) {
      console.warn('[telegram/callback] Invalid or unsupported callback_data:', {
        callbackQueryId: cb.id,
        rawData: dataStr.slice(0, 80),
      });
      await cbResponder.answer(
        '⚠️ ခလုတ်ဒေတာ မှားယွင်းနေပါသည် (သို့) ဗားရှင်းဟောင်း ဖြစ်နေပါသည်။ စာကို Reply ပြန်၍ approve / reject ဟု ရေးပို့နိုင်ပါသည်။',
        true,
      );
      return;
    }

    const { action, rest } = parsedCb;
    const reviewer = formatReviewerName(cb.from);
    const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;
    const msgText = msg.text || msg.caption || '';

    const lockKey = `msg:${chatId}:${msg.message_id}`;
    if (inFlightTelegramCallbackLocks.has(lockKey)) {
      await cbResponder.answer('⏳ လုပ်ဆောင်နေဆဲဖြစ်ပါသည်... ခဏစောင့်ပါ။', false);
      return;
    }
    inFlightTelegramCallbackLocks.add(lockKey);

    let safetyAnswerTimer: ReturnType<typeof setTimeout> | null = null;
    const stopSafetyTimer = () => {
      if (safetyAnswerTimer) {
        clearTimeout(safetyAnswerTimer);
        safetyAnswerTimer = null;
      }
    };

    try {
      // Immediately acknowledge callback_query so the Telegram button stops spinning and never times out
      await cbResponder.answer(
        resolveInstantCallbackToast(action) || '⏳ လုပ်ဆောင်နေပါသည်...',
        false,
      );

      const executeCallbackAction = async (): Promise<CallbackOutcome> => {
        // Telegram Delete Account Confirmation Callbacks
        if (action === 'delacc_ok' || action === 'delacc_no') {
          cleanupExpiredDeleteRequests();
          const token = rest;
          const pendingReq = pendingDeleteAccountRequests.get(token);

          if (action === 'delacc_no') {
            pendingDeleteAccountRequests.delete(token);
            await telegramApi('editMessageText', {
              chat_id: chatId,
              message_id: msg.message_id,
              text: `❎ <b>Account Deletion Cancelled</b>\n👮 <b>Cancelled by:</b> ${escapeHtml(reviewer)}`,
              parse_mode: 'HTML',
              reply_markup: { inline_keyboard: [] },
            });
            return { toast: '❎ Account deletion cancelled.' };
          }

          if (!pendingReq || pendingReq.chatId !== chatId) {
            await clearTelegramInlineKeyboard(chatId, msg.message_id);
            await telegramApi('sendMessage', {
              chat_id: chatId,
              reply_to_message_id: msg.message_id,
              text: '⚠️ Confirmation expired or already processed. Please run <code>/deleteaccount</code> again.',
              parse_mode: 'HTML',
            });
            return { alertError: '⚠️ Confirmation expired or already processed.' };
          }

          pendingDeleteAccountRequests.delete(token);
          const delRes = await deleteCustomerAccountOnServer({
            userId: pendingReq.userId,
            userPhone: pendingReq.phone,
            userEmail: pendingReq.email,
            confirmedViaTelegram: true,
          });

          if (!delRes.ok || !delRes.deletedAccount) {
            const errMsg = delRes.error || 'Account deletion failed';
            await telegramApi('editMessageText', {
              chat_id: chatId,
              message_id: msg.message_id,
              text: `❌ <b>Account ဖျက်သိမ်း၍ မရပါ:</b> ${escapeHtml(errMsg)}`,
              parse_mode: 'HTML',
              reply_markup: { inline_keyboard: [] },
            });
            return { alertError: `❌ ${errMsg}` };
          }

          const info = delRes.deletedAccount;
          await telegramApi('editMessageText', {
            chat_id: chatId,
            message_id: msg.message_id,
            text: `🗑 <b>Account Deleted Permanently</b>\n\n👤 <b>Name:</b> ${escapeHtml(info.userName || 'Customer')}\n📞 <b>Phone:</b> <code>${escapeHtml(info.phone || '-')}</code>\n📧 <b>Email:</b> <code>${escapeHtml(info.email || '-')}</code>\n🆔 <b>UID:</b> <code>${escapeHtml(info.userId)}</code>\n💰 <b>Previous Balance:</b> ${escapeHtml(formatMmkAmount(info.walletBalance))}\n🧹 <b>Cleared:</b> Auth (${info.authDeletedCount}), Activity (${info.activityDeletedCount}), Profiles (${info.profileDeletedCount}), Orders (${info.ordersDeletedCount}), Recharges (${info.rechargesDeletedCount}), Spins (${info.spinHistoryDeletedCount}), Files (${info.storageFilesDeletedCount})\n👮 <b>Deleted by:</b> ${escapeHtml(reviewer)}`,
            parse_mode: 'HTML',
            reply_markup: { inline_keyboard: [] },
          });
          return { toast: '🗑 Account deleted permanently.' };
        }

        // Wallet deduct submenu / preset / custom / back callbacks
        if (action === 'wdm_o' || action === 'wdm_r') {
          const entityType = action === 'wdm_o' ? 'o' : 'r';
          const entityId = rest;
          if (!entityId) {
            return {
              alertError: '❌ Missing record identifier.',
              replyError: { codeLabel: '', message: 'Missing record identifier.' },
            };
          }
          await telegramApi('editMessageReplyMarkup', {
            chat_id: chatId,
            message_id: msg.message_id,
            reply_markup: getWalletDeductKeyboard(entityType, entityId),
          });
          return { toast: '💸 Customer Wallet မှ နှုတ်မည့် MMK ပမာဏကို ရွေးချယ်ပါ။' };
        }

        if (action === 'wdb_o' || action === 'wdb_r') {
          const entityType = action === 'wdb_o' ? 'o' : 'r';
          const entityId = rest;
          const target = await resolveEntityForWalletDeduction(
            entityType,
            entityId,
            msg.message_id,
            msgText,
          );
          if (target?.orderRow) {
            await telegramApi('editMessageReplyMarkup', {
              chat_id: chatId,
              message_id: msg.message_id,
              reply_markup: getOrderInlineKeyboard(target.orderRow),
            });
          } else if (target?.rechargeRow) {
            await telegramApi('editMessageReplyMarkup', {
              chat_id: chatId,
              message_id: msg.message_id,
              reply_markup: getRechargeInlineKeyboard(target.rechargeRow),
            });
          } else {
            await telegramApi('editMessageReplyMarkup', {
              chat_id: chatId,
              message_id: msg.message_id,
              reply_markup: {
                inline_keyboard: [
                  [
                    {
                      text: '💸 ငွေနှုတ်မည်',
                      callback_data: buildTelegramCallbackData(`wdm_${entityType}:`, entityId || '#MSG'),
                    },
                  ],
                ],
              },
            });
          }
          return { toast: '⬅️ Back' };
        }

        if (action === 'wda_o' || action === 'wda_r') {
          const entityType = action === 'wda_o' ? 'o' : 'r';
          const secondColon = rest.indexOf(':');
          const rawAmt = secondColon > 0 ? Number(rest.slice(0, secondColon)) : 0;
          const entityId = secondColon > 0 ? rest.slice(secondColon + 1).trim() : '';
          if (!entityId || !Number.isFinite(rawAmt) || rawAmt <= 0) {
            return {
              alertError: '❌ Invalid deduction amount.',
              replyError: { codeLabel: '', message: 'Invalid deduction amount.' },
            };
          }
          const target = await resolveEntityForWalletDeduction(
            entityType,
            entityId,
            msg.message_id,
            msgText,
          );
          if (!target || target.error) {
            const msgErr = target?.error ? `Database Error: ${target.error}` : 'Record not found in database.';
            return {
              alertError: `❌ ${msgErr}`,
              replyError: { codeLabel: entityId, message: msgErr },
            };
          }
          const deductRes = await adjustUserWalletOnServer({
            userId: target.userId,
            userPhone: target.userPhone,
            userEmail: target.userEmail,
            userName: target.userName,
            deltaMmk: -Math.round(rawAmt),
          });
          if (!deductRes.ok) {
            const errMsg = deductRes.error || 'Wallet deduction failed';
            return {
              alertError: `❌ ${errMsg}`,
              replyError: { codeLabel: target.code, message: errMsg },
            };
          }
          const deductedAmt = Math.abs(deductRes.actualDelta || 0);
          const newBal = deductRes.newBalance ?? 0;
          if (target.orderRow) {
            await telegramApi('editMessageReplyMarkup', {
              chat_id: chatId,
              message_id: msg.message_id,
              reply_markup: getOrderInlineKeyboard(target.orderRow),
            });
          } else if (target.rechargeRow) {
            await telegramApi('editMessageReplyMarkup', {
              chat_id: chatId,
              message_id: msg.message_id,
              reply_markup: getRechargeInlineKeyboard(target.rechargeRow),
            });
          }
          const custLabel =
            deductRes.matchedRow?.account_name ||
            target.userName ||
            target.userPhone ||
            target.userEmail ||
            'Customer';
          await telegramApi('sendMessage', {
            chat_id: chatId,
            reply_to_message_id: msg.message_id,
            text: `💸 <b>Wallet ငွေနှုတ်ယူပြီးပါပြီ (Silent)</b>\n🆔 <b>Ref:</b> <code>${escapeHtml(target.code)}</code>\n👤 <b>Customer:</b> ${escapeHtml(custLabel)}${deductRes.matchedRow?.phone_number ? ` (<code>${escapeHtml(deductRes.matchedRow.phone_number)}</code>)` : ''}\n➖ <b>Deducted:</b> <b>-${escapeHtml(formatMmkAmount(deductedAmt))}</b>\n💰 <b>Balance:</b> ${escapeHtml(formatMmkAmount(deductRes.previousBalance || 0))} → <b>${escapeHtml(formatMmkAmount(newBal))}</b>\n👮 <b>By:</b> ${escapeHtml(reviewer)}`,
            parse_mode: 'HTML',
          });
          return { toast: `💸 -${formatMmkAmount(deductedAmt)} နှုတ်ယူပြီးပါပြီ` };
        }

        if (action === 'wdc_o' || action === 'wdc_r') {
          const entityType = action === 'wdc_o' ? 'o' : 'r';
          const entityId = rest;
          const target = await resolveEntityForWalletDeduction(
            entityType,
            entityId,
            msg.message_id,
            msgText,
          );
          if (!target || target.error) {
            const msgErr = target?.error ? `Database Error: ${target.error}` : 'Record not found in database.';
            return {
              alertError: `❌ ${msgErr}`,
              replyError: { codeLabel: entityId, message: msgErr },
            };
          }
          const lookup = await findCustomerActivityRow({
            userId: target.userId,
            userPhone: target.userPhone,
            userEmail: target.userEmail,
          });
          const balText = lookup.row
            ? formatMmkAmount(lookup.row.wallet_balance)
            : '0 MMK';
          const canonicalId = target.id;
          const tag = entityType === 'o' ? `WDED_O:${canonicalId}` : `WDED_R:${canonicalId}`;
          const promptRes = await telegramApi<TelegramMessage>('sendMessage', {
            chat_id: chatId,
            reply_to_message_id: msg.message_id,
            text: `💸 <b>Custom Wallet Deduction — ${escapeHtml(target.code)}</b>\n💰 လက်ရှိ Wallet လက်ကျန်: <b>${escapeHtml(balText)}</b>\n✏️ နှုတ်ယူလိုသော MMK ပမာဏ (ဥပမာ <code>500</code> သို့မဟုတ် <code>1500</code>) ကို <b>ဤစာ</b> ကို Reply ပြန်၍ ပို့ပါ။\n<code>[${escapeHtml(tag)}]</code>`,
            parse_mode: 'HTML',
            reply_markup: {
              force_reply: true,
              selective: true,
            },
          });
          if (promptRes.ok && promptRes.result?.message_id) {
            promptMessageToDeductTarget.set(promptRes.result.message_id, {
              kind: entityType === 'o' ? 'order' : 'recharge',
              id: canonicalId,
            });
          }
          return { toast: '✏️ Reply တွင် MMK ပမာဏ ရေးပို့ပါ' };
        }

        const entityId = rest;
        const isRechargeApproveAction = action === 'rc_ok' || action === 'rec_approve';
        const isRechargeRejectAction = action === 'rc_no' || action === 'rec_reject';
        const isOrderProcessAction = action === 'ord_pr' || action === 'ord_process';
        const isOrderApproveAction =
          action === 'ord_ok' || action === 'ord_approve' || action === 'ord_complete';
        const isOrderRejectAction = action === 'ord_no' || action === 'ord_reject';

        if (isRechargeApproveAction) {
          const result = await approveRechargeInDb(
            entityId,
            reviewer,
            chatId,
            msg.message_id,
            msgText,
          );

          if (result.row) {
            await editRechargeTelegramMessage(chatId, msg.message_id, result.row, hasPhoto);
            const balNote =
              typeof result.newBalance === 'number'
                ? ` · Balance: ${formatMmkAmount(result.newBalance)}`
                : '';
            return { toast: `✅ ${result.row.recharge_code} အတည်ပြုပြီးပါပြီ${balNote}` };
          }

          if (result.alreadyProcessed && result.existing) {
            await editRechargeTelegramMessage(chatId, msg.message_id, result.existing, hasPhoto);
            await clearTelegramInlineKeyboard(chatId, msg.message_id);
            const alreadyApproved = isRechargeApprovedStatus(result.existing.status);
            const balNote =
              typeof result.newBalance === 'number'
                ? `\n💰 <b>Current Balance:</b> ${escapeHtml(formatMmkAmount(result.newBalance))}`
                : '';
            const reasonNote = result.error
              ? `\nℹ️ ${escapeHtml(result.error)}`
              : '';
            const alreadyNotice = alreadyApproved
              ? `✅ ဒီ Recharge (<code>${escapeHtml(result.existing.recharge_code)}</code>) ကို အတည်ပြုပြီးသား ဖြစ်ပါသည်${balNote}${reasonNote}`
              : `❌ ဒီ Recharge (<code>${escapeHtml(result.existing.recharge_code)}</code>) ကို ပယ်ဖျက်ပြီးသား ဖြစ်ပါသည်${balNote}${reasonNote}`;
            await telegramApi('sendMessage', {
              chat_id: chatId,
              reply_to_message_id: msg.message_id,
              text: alreadyNotice,
              parse_mode: 'HTML',
            }).catch(() => {});
            return {
              alertError:
                result.error ||
                (alreadyApproved
                  ? `✅ ${result.existing.recharge_code} ကို အတည်ပြုပြီးသား ဖြစ်ပါသည်`
                  : `❌ ${result.existing.recharge_code} ကို ပယ်ဖျက်ပြီးသား ဖြစ်ပါသည်`),
            };
          }

          const errMsg = result.error
            ? result.error
            : HAS_SERVICE_ROLE_KEY
              ? `Order not found (${entityId}) — Database ထဲတွင် မတွေ့ပါ။`
              : 'SUPABASE_SERVICE_ROLE_KEY မထည့်ရသေးပါသဖြင့် Status update မလုပ်နိုင်ပါ။';
          console.error('[telegram/callback] Recharge approve failed:', {
            entityId,
            error: errMsg,
          });
          return {
            alertError: `❌ ${errMsg}`,
            replyError: { codeLabel: entityId, message: errMsg },
          };
        }

        if (isRechargeRejectAction) {
          const result = await rejectRechargeInDb(
            entityId,
            DEFAULT_REJECT_NOTE,
            reviewer,
            chatId,
            msg.message_id,
            msgText,
          );

          if (result.row) {
            await editRechargeTelegramMessage(chatId, msg.message_id, result.row, hasPhoto);

            const promptRes = await telegramApi<TelegramMessage>('sendMessage', {
              chat_id: chatId,
              reply_to_message_id: msg.message_id,
              text: `❌ <b>${escapeHtml(result.row.recharge_code)}</b> ကို ငြင်းပယ်ပြီးပါပြီ။\n💬 Customer ထံပြမည့် Admin မှတ်ချက် (အကြောင်းပြချက်) ရေးလိုပါက <b>ဤစာ</b> ကို Reply ပြန်၍ ရေးပို့ပါ။\n<code>[REF:${escapeHtml(result.row.id)}]</code>`,
              parse_mode: 'HTML',
              reply_markup: {
                force_reply: true,
                selective: true,
              },
            });

            if (promptRes.ok && promptRes.result?.message_id) {
              promptMessageToRechargeId.set(promptRes.result.message_id, result.row.id);
            }
            return { toast: `❌ ${result.row.recharge_code} ငြင်းပယ်ပြီးပါပြီ` };
          }

          if (result.alreadyProcessed && result.existing && !result.error) {
            await editRechargeTelegramMessage(chatId, msg.message_id, result.existing, hasPhoto);
            await clearTelegramInlineKeyboard(chatId, msg.message_id);
            const alreadyApproved = isRechargeApprovedStatus(result.existing.status);
            const alreadyNotice = alreadyApproved
              ? `✅ ဒီ Recharge (<code>${escapeHtml(result.existing.recharge_code)}</code>) ကို အတည်ပြုပြီးသား ဖြစ်ပါသည်`
              : `❌ ဒီ Recharge (<code>${escapeHtml(result.existing.recharge_code)}</code>) ကို ပယ်ဖျက်ပြီးသား ဖြစ်ပါသည်`;
            await telegramApi('sendMessage', {
              chat_id: chatId,
              reply_to_message_id: msg.message_id,
              text: alreadyNotice,
              parse_mode: 'HTML',
            }).catch(() => {});
            return {
              alertError: alreadyApproved
                ? `✅ ${result.existing.recharge_code} ကို အတည်ပြုပြီးသား ဖြစ်ပါသည်`
                : `❌ ${result.existing.recharge_code} ကို ပယ်ဖျက်ပြီးသား ဖြစ်ပါသည်`,
            };
          }

          const errMsg = result.error
            ? result.error
            : HAS_SERVICE_ROLE_KEY
              ? 'Recharge record ကို Database ထဲတွင် ရှာမတွေ့ပါ။'
              : 'SUPABASE_SERVICE_ROLE_KEY မထည့်ရသေးပါသဖြင့် Status update မလုပ်နိုင်ပါ။';
          console.error('[telegram/callback] Recharge reject failed:', {
            entityId,
            error: errMsg,
          });
          return {
            alertError: `❌ ${errMsg}`,
            replyError: { codeLabel: entityId, message: errMsg },
          };
        }

        if (isOrderProcessAction) {
          const result = await processOrderInDb(
            entityId,
            reviewer,
            chatId,
            msg.message_id,
            msgText,
          );

          if (result.row) {
            await editOrderTelegramMessage(chatId, msg.message_id, result.row);
            return { toast: `⚙️ ${result.row.order_code} Processing ပြောင်းပြီးပါပြီ` };
          }

          if (result.alreadyProcessed && result.existing && !result.error) {
            await editOrderTelegramMessage(chatId, msg.message_id, result.existing);
            const eff = getEffectiveOrderStatus(result.existing);
            if (eff === 'အတည်ပြုပြီး' || eff === 'ပယ်ဖျက်ပြီး') {
              await clearTelegramInlineKeyboard(chatId, msg.message_id);
            }
            const alreadyNotice =
              eff === 'အတည်ပြုပြီး'
                ? `✅ ဒီ Order (<code>${escapeHtml(result.existing.order_code)}</code>) ကို အတည်ပြုပြီးသား ဖြစ်ပါသည်`
                : eff === 'ပယ်ဖျက်ပြီး'
                  ? `❌ ဒီ Order (<code>${escapeHtml(result.existing.order_code)}</code>) ကို ပယ်ဖျက်ပြီးသား ဖြစ်ပါသည်`
                  : `⚙️ ဒီ Order (<code>${escapeHtml(result.existing.order_code)}</code>) ကို လုပ်ဆောင်နေပါသည် အဖြစ် ပြောင်းပြီးသား ဖြစ်ပါသည်`;
            await telegramApi('sendMessage', {
              chat_id: chatId,
              reply_to_message_id: msg.message_id,
              text: alreadyNotice,
              parse_mode: 'HTML',
            }).catch(() => {});
            return { alertError: stripTelegramHtmlTags(alreadyNotice) };
          }

          const errMsg = result.error
            ? result.error
            : HAS_SERVICE_ROLE_KEY
              ? 'Order record ကို Database ထဲတွင် ရှာမတွေ့ပါ။'
              : 'SUPABASE_SERVICE_ROLE_KEY မထည့်ရသေးပါသဖြင့် Order update မလုပ်နိုင်ပါ။';
          console.error('[telegram/callback] Order process failed:', {
            entityId,
            error: errMsg,
          });
          return {
            alertError: `❌ ${errMsg}`,
            replyError: { codeLabel: entityId, message: errMsg },
          };
        }

        if (isOrderApproveAction) {
          const result = await approveOrderInDb(
            entityId,
            reviewer,
            chatId,
            msg.message_id,
            msgText,
          );

          if (result.row) {
            await editOrderTelegramMessage(chatId, msg.message_id, result.row);
            return { toast: `✅ ${result.row.order_code} အတည်ပြုပြီးပါပြီ` };
          }

          if (result.alreadyProcessed && result.existing && !result.error) {
            await editOrderTelegramMessage(chatId, msg.message_id, result.existing);
            await clearTelegramInlineKeyboard(chatId, msg.message_id);
            const eff = getEffectiveOrderStatus(result.existing);
            const alreadyNotice =
              eff === 'ပယ်ဖျက်ပြီး'
                ? `❌ ဒီ Order (<code>${escapeHtml(result.existing.order_code)}</code>) ကို ပယ်ဖျက်ပြီးသား ဖြစ်ပါသည်`
                : `✅ ဒီ Order (<code>${escapeHtml(result.existing.order_code)}</code>) ကို အတည်ပြုပြီးသား ဖြစ်ပါသည်`;
            await telegramApi('sendMessage', {
              chat_id: chatId,
              reply_to_message_id: msg.message_id,
              text: alreadyNotice,
              parse_mode: 'HTML',
            }).catch(() => {});
            return { alertError: stripTelegramHtmlTags(alreadyNotice) };
          }

          const errMsg = result.error
            ? result.error
            : HAS_SERVICE_ROLE_KEY
              ? 'Order record ကို Database ထဲတွင် ရှာမတွေ့ပါ။'
              : 'SUPABASE_SERVICE_ROLE_KEY မထည့်ရသေးပါသဖြင့် Order update မလုပ်နိုင်ပါ။';
          console.error('[telegram/callback] Order approve failed:', {
            entityId,
            error: errMsg,
          });
          return {
            alertError: `❌ ${errMsg}`,
            replyError: { codeLabel: entityId, message: errMsg },
          };
        }

        if (isOrderRejectAction) {
          const result = await rejectOrderInDb(
            entityId,
            DEFAULT_ORDER_REJECT_NOTE,
            reviewer,
            chatId,
            msg.message_id,
            msgText,
          );

          if (result.row) {
            await editOrderTelegramMessage(chatId, msg.message_id, result.row);

            const promptRes = await telegramApi<TelegramMessage>('sendMessage', {
              chat_id: chatId,
              reply_to_message_id: msg.message_id,
              text: `❌ <b>${escapeHtml(result.row.order_code)}</b> ကို ပယ်ဖျက်ပြီး Wallet ငွေပြန်အမ်းပြီးပါပြီ။\n💬 Customer ထံပြမည့် Admin မှတ်ချက် ရေးလိုပါက <b>ဤစာ</b> ကို Reply ပြန်၍ ရေးပို့ပါ။\n<code>[ORD:${escapeHtml(result.row.id)}]</code>`,
              parse_mode: 'HTML',
              reply_markup: {
                force_reply: true,
                selective: true,
              },
            });

            if (promptRes.ok && promptRes.result?.message_id) {
              promptMessageToOrderId.set(promptRes.result.message_id, result.row.id);
            }
            return { toast: `❌ ${result.row.order_code} ပယ်ဖျက်ပြီး Wallet ငွေပြန်အမ်းပြီးပါပြီ` };
          }

          if (result.alreadyProcessed && result.existing && !result.error) {
            await editOrderTelegramMessage(chatId, msg.message_id, result.existing);
            await clearTelegramInlineKeyboard(chatId, msg.message_id);
            const eff = getEffectiveOrderStatus(result.existing);
            const alreadyNotice =
              eff === 'အတည်ပြုပြီး'
                ? `✅ ဒီ Order (<code>${escapeHtml(result.existing.order_code)}</code>) ကို အတည်ပြုပြီးသား ဖြစ်ပါသည်`
                : `❌ ဒီ Order (<code>${escapeHtml(result.existing.order_code)}</code>) ကို ပယ်ဖျက်ပြီးသား ဖြစ်ပါသည်`;
            await telegramApi('sendMessage', {
              chat_id: chatId,
              reply_to_message_id: msg.message_id,
              text: alreadyNotice,
              parse_mode: 'HTML',
            }).catch(() => {});
            return { alertError: stripTelegramHtmlTags(alreadyNotice) };
          }

          const errMsg = result.error
            ? result.error
            : HAS_SERVICE_ROLE_KEY
              ? 'Order record ကို Database ထဲတွင် ရှာမတွေ့ပါ။'
              : 'SUPABASE_SERVICE_ROLE_KEY မထည့်ရသေးပါသဖြင့် Order update မလုပ်နိုင်ပါ။';
          console.error('[telegram/callback] Order reject failed:', {
            entityId,
            error: errMsg,
          });
          return {
            alertError: `❌ ${errMsg}`,
            replyError: { codeLabel: entityId, message: errMsg },
          };
        }

        return { alertError: '⚠️ Unsupported button action.' };
      };

      const outcome = await executeCallbackAction();
      stopSafetyTimer();

      if (!cbResponder.isAnswered) {
        if (outcome.alertError) {
          await cbResponder.answer(outcome.alertError, true);
        } else {
          await cbResponder.answer(outcome.toast || '✅ Done', false);
        }
      }

      if (outcome.replyError) {
        await sendTelegramActionErrorReply(
          chatId,
          msg.message_id,
          outcome.replyError.codeLabel,
          outcome.replyError.message,
        );
      } else if (
        outcome.alertError &&
        cbResponder.isAnswered &&
        !/ပြီးသား/.test(outcome.alertError)
      ) {
        await sendTelegramActionErrorReply(
          chatId,
          msg.message_id,
          rest,
          outcome.alertError.replace(/^[❌⚠️\s]+/, ''),
        );
      }
    } catch (err) {
      stopSafetyTimer();
      const msgTextErr = err instanceof Error ? err.message : 'Telegram action error';
      console.error('[telegram/callback] Unhandled error:', msgTextErr, err);
      if (!cbResponder.isAnswered) {
        await cbResponder.answer(`❌ ${msgTextErr}`, true);
      }
      await sendTelegramActionErrorReply(chatId, msg.message_id, rest, msgTextErr);
    } finally {
      stopSafetyTimer();
      inFlightTelegramCallbackLocks.delete(lockKey);
      await cbResponder.waitSettled();
    }
    return;
  }

  if (!TELEGRAM_BOT_TOKEN || !configuredChatId) return;

  const incomingMsg = update.message || update.edited_message;
  if (incomingMsg) {
    const msg = incomingMsg;
    const chatId = String(msg.chat.id).trim();
    if (
      chatId !== configuredChatId ||
      msg.from?.is_bot ||
      !isAuthorizedTelegramAdminUser(msg.from?.id)
    ) {
      return;
    }

    const noteText = msg.text?.trim();
    if (!noteText) return;

    // Direct Telegram Bot Commands: /deduct <email|phone|userId> <amount> & /balance <email|phone|userId>
    const deductCmdMatch = noteText.match(/^\/deduct(?:@[a-zA-Z0-9_]+)?\s+(\S+)\s+([0-9,]+)$/i);
    if (deductCmdMatch) {
      const targetStr = deductCmdMatch[1].trim();
      const amountNum = Math.round(Number(deductCmdMatch[2].replace(/,/g, '')));
      if (!Number.isFinite(amountNum) || amountNum <= 0) {
        await telegramApi('sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: '⚠️ နှုတ်ယူမည့် MMK ပမာဏ မှန်ကန်စွာ ထည့်ပါ (ဥပမာ: <code>/deduct 09123456789 500</code>)။',
          parse_mode: 'HTML',
        });
        return;
      }
      const parsedTarget = parseTelegramTargetIdentifier(targetStr);
      const deductRes = await adjustUserWalletOnServer({
        userId: parsedTarget.userId,
        userPhone: parsedTarget.userPhone,
        userEmail: parsedTarget.userEmail,
        deltaMmk: -amountNum,
      });
      if (!deductRes.ok) {
        await telegramApi('sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: `❌ <b>Wallet ငွေနှုတ်မရပါ:</b> ${escapeHtml(deductRes.error || 'Failed')}`,
          parse_mode: 'HTML',
        });
        return;
      }
      const deductedAmt = Math.abs(deductRes.actualDelta || 0);
      const newBal = deductRes.newBalance ?? 0;
      const m = deductRes.matchedRow;
      await telegramApi('sendMessage', {
        chat_id: chatId,
        reply_to_message_id: msg.message_id,
        text: `💸 <b>Wallet ငွေနှုတ်ယူပြီးပါပြီ (Silent)</b>\n👤 <b>Customer:</b> ${escapeHtml(m?.account_name || 'Customer')}${m?.phone_number ? ` (<code>${escapeHtml(m.phone_number)}</code>)` : ''}${m?.email ? `\n📧 <b>Email:</b> <code>${escapeHtml(m.email)}</code>` : ''}\n➖ <b>Deducted:</b> <b>-${escapeHtml(formatMmkAmount(deductedAmt))}</b>\n💰 <b>Balance:</b> ${escapeHtml(formatMmkAmount(deductRes.previousBalance || 0))} → <b>${escapeHtml(formatMmkAmount(newBal))}</b>`,
        parse_mode: 'HTML',
      });
      return;
    }

    if (/^\/deduct(?:@[a-zA-Z0-9_]+)?(?:\s|$)/i.test(noteText)) {
      await telegramApi('sendMessage', {
        chat_id: chatId,
        reply_to_message_id: msg.message_id,
        text: 'ℹ️ <b>Usage:</b> <code>/deduct &lt;email|phone|userId&gt; &lt;amount&gt;</code>\nဥပမာ:\n• <code>/deduct 09123456789 500</code>\n• <code>/deduct user@gmail.com 1000</code>',
        parse_mode: 'HTML',
      });
      return;
    }

    const balanceCmdMatch = noteText.match(/^\/balance(?:@[a-zA-Z0-9_]+)?\s+(\S+)$/i);
    if (balanceCmdMatch) {
      const parsedTarget = parseTelegramTargetIdentifier(balanceCmdMatch[1]);
      const lookup = await findCustomerActivityRow(parsedTarget);
      if (!lookup.row) {
        await telegramApi('sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: `❌ Customer <code>${escapeHtml(balanceCmdMatch[1])}</code> ကို ရှာမတွေ့ပါ။`,
          parse_mode: 'HTML',
        });
        return;
      }
      const r = lookup.row;
      await telegramApi('sendMessage', {
        chat_id: chatId,
        reply_to_message_id: msg.message_id,
        text: `💰 <b>Customer Wallet Balance</b>\n👤 <b>Name:</b> ${escapeHtml(r.account_name || 'Customer')}\n📞 <b>Phone:</b> <code>${escapeHtml(r.phone_number || '-')}</code>${r.email ? `\n📧 <b>Email:</b> <code>${escapeHtml(r.email)}</code>` : ''}\n🆔 <b>UID:</b> <code>${escapeHtml(r.user_id)}</code>\n💵 <b>Balance:</b> <b>${escapeHtml(formatMmkAmount(r.wallet_balance))}</b>`,
        parse_mode: 'HTML',
      });
      return;
    }

    // Direct Telegram Bot Command: /addbalance <phone|email|userId> <amount> [note]
    const addBalCmdMatch = noteText.match(
      /^\/addbalance(?:@[a-zA-Z0-9_]+)?\s+(\S+)\s+([0-9,]+)(?:\s+([\s\S]+))?$/i,
    );
    if (addBalCmdMatch) {
      const targetStr = addBalCmdMatch[1].trim();
      const amountNum = Math.round(Number(addBalCmdMatch[2].replace(/,/g, '')));
      const extraNote = addBalCmdMatch[3]?.trim() || '';
      if (!Number.isFinite(amountNum) || amountNum <= 0) {
        await telegramApi('sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: '⚠️ ပေါင်းထည့်မည့် MMK ပမာဏ မှန်ကန်စွာ ထည့်ပါ (ဥပမာ: <code>/addbalance 09123456789 5000</code>)။',
          parse_mode: 'HTML',
        });
        return;
      }
      const parsedTarget = parseTelegramTargetIdentifier(targetStr);
      const addRes = await addCustomerBalanceOnServer({
        userId: parsedTarget.userId,
        userPhone: parsedTarget.userPhone,
        userEmail: parsedTarget.userEmail,
        amount: amountNum,
        note: extraNote || undefined,
        reviewer: formatReviewerName(msg.from),
        adjustmentId: `tg-add-${String(chatId).replace(/[^a-zA-Z0-9_-]/g, '')}-${msg.message_id}`,
      });
      if (!addRes.ok) {
        await telegramApi('sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: `❌ <b>Wallet ငွေပေါင်းထည့်မရပါ:</b> ${escapeHtml(addRes.error || 'Failed')}`,
          parse_mode: 'HTML',
        });
        return;
      }
      const addedAmt = addRes.actualAdded ?? amountNum;
      const prevBal = addRes.previousBalance ?? 0;
      const newBal = addRes.newBalance ?? prevBal + addedAmt;
      const m = addRes.customerWallet;
      const recCode = addRes.rechargeRow?.recharge_code || 'Admin Added';
      await telegramApi('sendMessage', {
        chat_id: chatId,
        reply_to_message_id: msg.message_id,
        text: `✅ <b>Wallet ငွေပေါင်းထည့်ပြီးပါပြီ (Admin Added)</b>\n👤 <b>Customer:</b> ${escapeHtml(m?.account_name || 'Customer')}${m?.phone_number ? ` (<code>${escapeHtml(m.phone_number)}</code>)` : ''}${m?.email ? `\n📧 <b>Email:</b> <code>${escapeHtml(m.email)}</code>` : ''}\n🆔 <b>UID:</b> <code>${escapeHtml(m?.user_id || '-')}</code>\n➕ <b>Added:</b> <b>+${escapeHtml(formatMmkAmount(addedAmt))}</b>\n💰 <b>Balance:</b> ${escapeHtml(formatMmkAmount(prevBal))} → <b>${escapeHtml(formatMmkAmount(newBal))}</b>\n🧾 <b>History:</b> <code>${escapeHtml(recCode)}</code> · Admin Added\n👮 <b>By:</b> ${escapeHtml(formatReviewerName(msg.from))}`,
        parse_mode: 'HTML',
      });
      return;
    }

    if (/^\/addbalance(?:@[a-zA-Z0-9_]+)?(?:\s|$)/i.test(noteText)) {
      await telegramApi('sendMessage', {
        chat_id: chatId,
        reply_to_message_id: msg.message_id,
        text: 'ℹ️ <b>Usage:</b> <code>/addbalance &lt;phone|email|userId&gt; &lt;amount&gt;</code>\nဥပမာ:\n• <code>/addbalance 09123456789 5000</code>\n• <code>/addbalance user@gmail.com 10000</code>',
        parse_mode: 'HTML',
      });
      return;
    }

    // Direct Telegram Bot Command: /deleteaccount <phone|email|userId> (with inline confirmation)
    const delAccCmdMatch = noteText.match(/^\/deleteaccount(?:@[a-zA-Z0-9_]+)?\s+(\S+)$/i);
    if (delAccCmdMatch) {
      const targetStr = delAccCmdMatch[1].trim();
      const parsedTarget = parseTelegramTargetIdentifier(targetStr);
      const resolved = await resolveCustomerAccountForAdmin({
        userId: parsedTarget.userId,
        userPhone: parsedTarget.userPhone,
        userEmail: parsedTarget.userEmail,
        includeAuthLookup: true,
      });

      if (!resolved.found) {
        await telegramApi('sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: `❌ Customer <code>${escapeHtml(targetStr)}</code> ကို ရှာမတွေ့ပါ။`,
          parse_mode: 'HTML',
        });
        return;
      }

      cleanupExpiredDeleteRequests();
      const token = crypto.randomBytes(6).toString('hex');
      pendingDeleteAccountRequests.set(token, {
        token,
        chatId,
        userId: resolved.canonicalUserId || undefined,
        phone: resolved.canonicalPhone || undefined,
        email: resolved.canonicalEmail || undefined,
        userName: resolved.canonicalName || undefined,
        walletBalance: resolved.walletBalance,
        createdAtMs: Date.now(),
      });

      await telegramApi('sendMessage', {
        chat_id: chatId,
        reply_to_message_id: msg.message_id,
        text: `⚠️ <b>Confirm Delete Account</b>\nဒီ Account ကို အပြီးဖျက်မှာ သေချာပါသလား?\n\n👤 <b>Name:</b> ${escapeHtml(resolved.canonicalName || 'Customer')}\n📞 <b>Phone:</b> <code>${escapeHtml(resolved.canonicalPhone || '-')}</code>\n📧 <b>Email:</b> <code>${escapeHtml(resolved.canonicalEmail || '-')}</code>\n🆔 <b>UID:</b> <code>${escapeHtml(resolved.canonicalUserId || '-')}</code>\n💰 <b>Wallet Balance:</b> <b>${escapeHtml(formatMmkAmount(resolved.walletBalance))}</b>\n\n⚠️ <i>users_activity, profiles နှင့် Auth Account အားလုံး အပြီးတိုင် ပျက်သွားမည်ဖြစ်ပြီး မူလ Phone / Email ဖြင့် အကောင့်အသစ် ပြန်ဖွင့်နိုင်ပါမည်။</i>`,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: '🗑 Yes, Delete Account',
                callback_data: `delacc_ok:${token}`,
              },
              {
                text: '❌ Cancel',
                callback_data: `delacc_no:${token}`,
              },
            ],
          ],
        },
      });
      return;
    }

    if (/^\/deleteaccount(?:@[a-zA-Z0-9_]+)?(?:\s|$)/i.test(noteText)) {
      await telegramApi('sendMessage', {
        chat_id: chatId,
        reply_to_message_id: msg.message_id,
        text: 'ℹ️ <b>Usage:</b> <code>/deleteaccount &lt;phone|email|userId&gt;</code>\nဥပမာ:\n• <code>/deleteaccount 09123456789</code>\n• <code>/deleteaccount user@gmail.com</code>',
        parse_mode: 'HTML',
      });
      return;
    }

    if (/^\/(?:help|commands|start)(?:@[a-zA-Z0-9_]+)?(?:\s|$)/i.test(noteText)) {
      await telegramApi('sendMessage', {
        chat_id: chatId,
        reply_to_message_id: msg.message_id,
        text: `🤖 <b>Yan Yan Admin Bot Commands</b>\n\n💰 <b>Check Balance:</b>\n<code>/balance &lt;phone|email|userId&gt;</code>\n\n➕ <b>Add Balance (Admin Added):</b>\n<code>/addbalance &lt;phone|email|userId&gt; &lt;amount&gt;</code>\n\n💸 <b>Deduct Balance (Silent):</b>\n<code>/deduct &lt;phone|email|userId&gt; &lt;amount&gt;</code>\n\n🗑 <b>Delete Customer Account:</b>\n<code>/deleteaccount &lt;phone|email|userId&gt;</code>\n\n💬 <b>Reply-to-Message Fallback:</b>\nOrder / Recharge စာကို Reply ပြန်၍ <code>approve</code> (သို့) <code>process</code> (သို့) <code>reject အကြောင်းပြချက်</code> ဟု ပို့နိုင်ပါသည်။`,
        parse_mode: 'HTML',
      });
      return;
    }

    const replyTo = msg.reply_to_message;
    if (!replyTo) return;

    const replyBody = replyTo.text || replyTo.caption || '';
    const reviewer = formatReviewerName(msg.from);

    // Check Custom Wallet Deduction force_reply prompt
    const deductTagMatch = replyBody.match(/\[WDED_([OR]):([^\]\s]+)\]/);
    const mappedDeduct =
      promptMessageToDeductTarget.get(replyTo.message_id) ||
      (deductTagMatch
        ? {
            kind: (deductTagMatch[1] === 'O' ? 'order' : 'recharge') as
              | 'order'
              | 'recharge',
            id: deductTagMatch[2],
          }
        : undefined);

    if (mappedDeduct) {
      const amountMatch = noteText.replace(/,/g, '').match(/\d+/);
      const amountNum = amountMatch ? Math.round(Number(amountMatch[0])) : 0;
      if (!Number.isFinite(amountNum) || amountNum <= 0) {
        await telegramApi('sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: '⚠️ နှုတ်ယူမည့် MMK ပမာဏ (ဥပမာ 500 သို့မဟုတ် 1000) ကို ဂဏန်းဖြင့် ရေးပို့ပေးပါ။',
        });
        return;
      }

      const entityType = mappedDeduct.kind === 'order' ? 'o' : 'r';
      const target = await resolveEntityForWalletDeduction(
        entityType,
        mappedDeduct.id,
        replyTo.message_id,
      );
      if (!target || target.error) {
        await telegramApi('sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: '❌ သက်ဆိုင်ရာ Order / Recharge ကို ရှာမတွေ့ပါ။',
        });
        return;
      }

      const deductRes = await adjustUserWalletOnServer({
        userId: target.userId,
        userPhone: target.userPhone,
        userEmail: target.userEmail,
        userName: target.userName,
        deltaMmk: -amountNum,
      });

      if (!deductRes.ok) {
        await telegramApi('sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: `❌ <b>Wallet ငွေနှုတ်မရပါ:</b> ${escapeHtml(deductRes.error || 'Failed')}`,
          parse_mode: 'HTML',
        });
        return;
      }

      const deductedAmt = Math.abs(deductRes.actualDelta || 0);
      const newBal = deductRes.newBalance ?? 0;
      const custLabel =
        deductRes.matchedRow?.account_name ||
        target.userName ||
        target.userPhone ||
        target.userEmail ||
        'Customer';
      await telegramApi('sendMessage', {
        chat_id: chatId,
        reply_to_message_id: msg.message_id,
        text: `💸 <b>Wallet ငွေနှုတ်ယူပြီးပါပြီ (Silent)</b>\n🆔 <b>Ref:</b> <code>${escapeHtml(target.code)}</code>\n👤 <b>Customer:</b> ${escapeHtml(custLabel)}${deductRes.matchedRow?.phone_number ? ` (<code>${escapeHtml(deductRes.matchedRow.phone_number)}</code>)` : ''}\n➖ <b>Deducted:</b> <b>-${escapeHtml(formatMmkAmount(deductedAmt))}</b>\n💰 <b>Balance:</b> ${escapeHtml(formatMmkAmount(deductRes.previousBalance || 0))} → <b>${escapeHtml(formatMmkAmount(newBal))}</b>\n👮 <b>By:</b> ${escapeHtml(reviewer)}`,
        parse_mode: 'HTML',
      });
      return;
    }

    const intent = parseReplyCommandIntent(noteText);
    const ordRefMatch = replyBody.match(/\[ORD:([^\]\s]+)\]/);
    const extractedOrderCode = extractOrderCodeFromMessageText(replyBody);
    const mappedOrderId =
      promptMessageToOrderId.get(replyTo.message_id) || ordRefMatch?.[1];

    const refTagMatch = replyBody.match(/\[REF:([^\]\s]+)\]/);
    const extractedRechargeCode = extractRechargeCodeFromMessageText(replyBody);
    const mappedRechargeId =
      promptMessageToRechargeId.get(replyTo.message_id) ||
      refTagMatch?.[1] ||
      extractedRechargeCode ||
      undefined;

    const looksLikeOrderCard = Boolean(
      mappedOrderId ||
        extractedOrderCode ||
        /NEW GAME ORDER|ORDER PROCESSING|ORDER COMPLETED|ORDER REJECTED|Order No:/i.test(
          replyBody,
        ),
    );
    const looksLikeRechargeCard = Boolean(
      mappedRechargeId ||
        /NEW RECHARGE REQUEST|RECHARGE COMPLETED|RECHARGE REJECTED|RC-/i.test(
          replyBody,
        ),
    );

    const resolveReplyTargetKind = async (): Promise<{
      kind: 'order' | 'recharge' | null;
      identifier: string;
    }> => {
      if (mappedOrderId) {
        return { kind: 'order', identifier: mappedOrderId };
      }
      if (mappedRechargeId && !looksLikeOrderCard) {
        return { kind: 'recharge', identifier: mappedRechargeId };
      }
      if (looksLikeOrderCard) {
        const orderIdCandidate = extractedOrderCode || '';
        const orderLookup = await lookupOrderRecord(
          orderIdCandidate,
          replyTo.message_id,
          replyBody,
        );
        if (orderLookup.row || extractedOrderCode) {
          return {
            kind: 'order',
            identifier: orderLookup.row?.id || extractedOrderCode || '',
          };
        }
      }
      if (looksLikeRechargeCard) {
        const recIdCandidate = mappedRechargeId || '';
        const recLookup = await lookupRechargeRecord(
          recIdCandidate,
          replyTo.message_id,
          replyBody,
        );
        if (recLookup.row || recIdCandidate) {
          return {
            kind: 'recharge',
            identifier: recLookup.row?.id || recIdCandidate || '',
          };
        }
      }
      const fallbackOrder = await lookupOrderRecord('', replyTo.message_id, replyBody);
      if (fallbackOrder.row) {
        return { kind: 'order', identifier: fallbackOrder.row.id };
      }
      const fallbackRecharge = await lookupRechargeRecord('', replyTo.message_id, replyBody);
      if (fallbackRecharge.row) {
        return { kind: 'recharge', identifier: fallbackRecharge.row.id };
      }
      return { kind: null, identifier: '' };
    };

    const replyTarget = await resolveReplyTargetKind();
    if (!replyTarget.kind) {
      return;
    }

    if (replyTarget.kind === 'order') {
      const targetOrderIdentifier = replyTarget.identifier || '#MSG';
      if (intent.kind === 'approve') {
        const res = await approveOrderInDb(
          targetOrderIdentifier,
          reviewer,
          chatId,
          replyTo.message_id,
          replyBody,
        );
        if (res.row) {
          const cardMsgId = res.row.telegram_message_id || replyTo.message_id;
          if (cardMsgId) {
            await editOrderTelegramMessage(chatId, cardMsgId, res.row);
          }
          if (replyTo.message_id && replyTo.message_id !== cardMsgId && !ordRefMatch) {
            await editOrderTelegramMessage(chatId, replyTo.message_id, res.row).catch(() => {});
          }
          await telegramApi('sendMessage', {
            chat_id: chatId,
            reply_to_message_id: msg.message_id,
            text: `✅ Order <b>${escapeHtml(res.row.order_code)}</b> ကို Reply command ဖြင့် အတည်ပြုပြီးပါပြီ။`,
            parse_mode: 'HTML',
          });
          return;
        }
        if (res.alreadyProcessed && res.existing && !res.error) {
          const cardMsgId = res.existing.telegram_message_id || replyTo.message_id;
          await editOrderTelegramMessage(chatId, cardMsgId, res.existing);
          await telegramApi('sendMessage', {
            chat_id: chatId,
            reply_to_message_id: msg.message_id,
            text: `ℹ️ Order <b>${escapeHtml(res.existing.order_code)}</b> သည် ပြီးစီးပြီးသား (${escapeHtml(getEffectiveOrderStatus(res.existing))}) ဖြစ်ပါသည်။`,
            parse_mode: 'HTML',
          });
          return;
        }
        await sendTelegramActionErrorReply(
          chatId,
          msg.message_id,
          targetOrderIdentifier,
          res.error || 'Order approve failed via reply.',
        );
        return;
      }

      if (intent.kind === 'process') {
        const res = await processOrderInDb(
          targetOrderIdentifier,
          reviewer,
          chatId,
          replyTo.message_id,
          replyBody,
        );
        if (res.row) {
          const cardMsgId = res.row.telegram_message_id || replyTo.message_id;
          if (cardMsgId) {
            await editOrderTelegramMessage(chatId, cardMsgId, res.row);
          }
          if (replyTo.message_id && replyTo.message_id !== cardMsgId && !ordRefMatch) {
            await editOrderTelegramMessage(chatId, replyTo.message_id, res.row).catch(() => {});
          }
          await telegramApi('sendMessage', {
            chat_id: chatId,
            reply_to_message_id: msg.message_id,
            text: `⚙️ Order <b>${escapeHtml(res.row.order_code)}</b> ကို Processing သို့ ပြောင်းပြီးပါပြီ။`,
            parse_mode: 'HTML',
          });
          return;
        }
        if (res.alreadyProcessed && res.existing && !res.error) {
          const cardMsgId = res.existing.telegram_message_id || replyTo.message_id;
          await editOrderTelegramMessage(chatId, cardMsgId, res.existing);
          await telegramApi('sendMessage', {
            chat_id: chatId,
            reply_to_message_id: msg.message_id,
            text: `ℹ️ Order <b>${escapeHtml(res.existing.order_code)}</b> သည် (${escapeHtml(getEffectiveOrderStatus(res.existing))}) ဖြစ်နေပါသည်။`,
            parse_mode: 'HTML',
          });
          return;
        }
        await sendTelegramActionErrorReply(
          chatId,
          msg.message_id,
          targetOrderIdentifier,
          res.error || 'Order process update failed via reply.',
        );
        return;
      }

      if (intent.kind === 'reject') {
        const res = await rejectOrderInDb(
          targetOrderIdentifier,
          intent.reason || DEFAULT_ORDER_REJECT_NOTE,
          reviewer,
          chatId,
          replyTo.message_id,
          replyBody,
        );
        if (res.row) {
          const cardMsgId = res.row.telegram_message_id || replyTo.message_id;
          if (cardMsgId) {
            await editOrderTelegramMessage(chatId, cardMsgId, res.row);
          }
          if (replyTo.message_id && replyTo.message_id !== cardMsgId && !ordRefMatch) {
            await editOrderTelegramMessage(chatId, replyTo.message_id, res.row).catch(() => {});
          }
          await telegramApi('sendMessage', {
            chat_id: chatId,
            reply_to_message_id: msg.message_id,
            text: `❌ Order <b>${escapeHtml(res.row.order_code)}</b> ကို Reply command ဖြင့် ပယ်ဖျက်ပြီး Wallet ငွေပြန်အမ်းပြီးပါပြီ။\n📝 <b>မှတ်ချက်:</b> ${escapeHtml(res.row.admin_note || DEFAULT_ORDER_REJECT_NOTE)}`,
            parse_mode: 'HTML',
          });
          return;
        }
        if (res.alreadyProcessed && res.existing && !res.error) {
          const cardMsgId = res.existing.telegram_message_id || replyTo.message_id;
          await editOrderTelegramMessage(chatId, cardMsgId, res.existing);
          await telegramApi('sendMessage', {
            chat_id: chatId,
            reply_to_message_id: msg.message_id,
            text: `ℹ️ Order <b>${escapeHtml(res.existing.order_code)}</b> သည် (${escapeHtml(getEffectiveOrderStatus(res.existing))}) ဖြစ်နေပါသည်။`,
            parse_mode: 'HTML',
          });
          return;
        }
        await sendTelegramActionErrorReply(
          chatId,
          msg.message_id,
          targetOrderIdentifier,
          res.error || 'Order reject failed via reply.',
        );
        return;
      }

      const updatedOrder = await updateOrderNoteInDb({
        orderIdentifier: replyTarget.identifier || undefined,
        replyToMessageId: replyTo.message_id,
        adminNote: noteText,
        reviewer,
      });

      if (!updatedOrder) {
        await sendTelegramActionErrorReply(
          chatId,
          msg.message_id,
          replyTarget.identifier || '',
          'Order record ကို ရှာမတွေ့ပါသဖြင့် Admin Note သိမ်းဆည်း၍မရပါ။',
        );
        return;
      }

      if (updatedOrder.telegram_message_id) {
        await editOrderTelegramMessage(
          chatId,
          updatedOrder.telegram_message_id,
          updatedOrder,
        );
      }

      await telegramApi('sendMessage', {
        chat_id: chatId,
        reply_to_message_id: msg.message_id,
        text: `✅ Order <b>${escapeHtml(updatedOrder.order_code)}</b> အတွက် Admin မှတ်ချက်ကို သိမ်းဆည်းပြီးပါပြီ။\n📝 <b>မှတ်ချက်:</b> ${escapeHtml(updatedOrder.admin_note)}`,
        parse_mode: 'HTML',
      });
      return;
    }

    // Recharge Reply-to-Message Fallback (Approve / Reject / Admin Note)
    const targetRechargeIdentifier = replyTarget.identifier || '#MSG';
    if (intent.kind === 'approve') {
      const res = await approveRechargeInDb(
        targetRechargeIdentifier,
        reviewer,
        chatId,
        replyTo.message_id,
        replyBody,
      );
      if (res.row) {
        const cardMsgId = res.row.telegram_message_id || replyTo.message_id;
        const originalHadPhoto = isSafeReceiptUrl(res.row.receipt_url);
        if (cardMsgId) {
          await editRechargeTelegramMessage(chatId, cardMsgId, res.row, originalHadPhoto);
        }
        if (replyTo.message_id && replyTo.message_id !== cardMsgId && !refTagMatch) {
          await editRechargeTelegramMessage(
            chatId,
            replyTo.message_id,
            res.row,
            originalHadPhoto,
          ).catch(() => {});
        }
        const balLine =
          typeof res.newBalance === 'number'
            ? `\n💰 <b>New Balance:</b> ${
                typeof res.previousBalance === 'number'
                  ? `${escapeHtml(formatMmkAmount(res.previousBalance))} → `
                  : ''
              }<b>${escapeHtml(formatMmkAmount(res.newBalance))}</b>`
            : '';
        await telegramApi('sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: `✅ Recharge <b>${escapeHtml(res.row.recharge_code)}</b> ကို Reply command ဖြင့် အတည်ပြုပြီး Customer Wallet ထဲသို့ ငွေထည့်သွင်းပြီးပါပြီ။${balLine}`,
          parse_mode: 'HTML',
        });
        return;
      }
      if (res.alreadyProcessed && res.existing) {
        const cardMsgId = res.existing.telegram_message_id || replyTo.message_id;
        await editRechargeTelegramMessage(
          chatId,
          cardMsgId,
          res.existing,
          isSafeReceiptUrl(res.existing.receipt_url),
        );
        const balLine =
          typeof res.newBalance === 'number'
            ? `\n💰 <b>Current Balance:</b> ${escapeHtml(formatMmkAmount(res.newBalance))}`
            : '';
        const reasonLine = res.error ? `\nℹ️ ${escapeHtml(res.error)}` : '';
        await telegramApi('sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: `ℹ️ Recharge <b>${escapeHtml(res.existing.recharge_code)}</b> သည် ပြီးစီးပြီးသား (${escapeHtml(res.existing.status)}) ဖြစ်ပါသည်။${balLine}${reasonLine}`,
          parse_mode: 'HTML',
        });
        return;
      }
      await sendTelegramActionErrorReply(
        chatId,
        msg.message_id,
        targetRechargeIdentifier,
        res.error || `Order not found (${targetRechargeIdentifier})`,
      );
      return;
    }

    if (intent.kind === 'reject') {
      const res = await rejectRechargeInDb(
        targetRechargeIdentifier,
        intent.reason || DEFAULT_REJECT_NOTE,
        reviewer,
        chatId,
        replyTo.message_id,
        replyBody,
      );
      if (res.row) {
        const cardMsgId = res.row.telegram_message_id || replyTo.message_id;
        const originalHadPhoto = isSafeReceiptUrl(res.row.receipt_url);
        if (cardMsgId) {
          await editRechargeTelegramMessage(chatId, cardMsgId, res.row, originalHadPhoto);
        }
        if (replyTo.message_id && replyTo.message_id !== cardMsgId && !refTagMatch) {
          await editRechargeTelegramMessage(
            chatId,
            replyTo.message_id,
            res.row,
            originalHadPhoto,
          ).catch(() => {});
        }
        await telegramApi('sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: `❌ Recharge <b>${escapeHtml(res.row.recharge_code)}</b> ကို Reply command ဖြင့် ပယ်ဖျက်ပြီးပါပြီ။\n📝 <b>မှတ်ချက်:</b> ${escapeHtml(res.row.admin_note || DEFAULT_REJECT_NOTE)}`,
          parse_mode: 'HTML',
        });
        return;
      }
      if (res.alreadyProcessed && res.existing && !res.error) {
        const cardMsgId = res.existing.telegram_message_id || replyTo.message_id;
        await editRechargeTelegramMessage(
          chatId,
          cardMsgId,
          res.existing,
          isSafeReceiptUrl(res.existing.receipt_url),
        );
        await telegramApi('sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: `ℹ️ Recharge <b>${escapeHtml(res.existing.recharge_code)}</b> သည် ပြီးစီးပြီးသား (${escapeHtml(res.existing.status)}) ဖြစ်ပါသည်။`,
          parse_mode: 'HTML',
        });
        return;
      }
      await sendTelegramActionErrorReply(
        chatId,
        msg.message_id,
        targetRechargeIdentifier,
        res.error || 'Recharge reject failed via reply.',
      );
      return;
    }

    const updated = await updateRechargeNoteInDb({
      rechargeIdentifier: replyTarget.identifier || undefined,
      replyToMessageId: replyTo.message_id,
      adminNote: noteText,
      reviewer,
    });

    if (!updated) {
      await sendTelegramActionErrorReply(
        chatId,
        msg.message_id,
        replyTarget.identifier || '',
        'Recharge record ကို ရှာမတွေ့ပါသဖြင့် Admin Note သိမ်းဆည်း၍မရပါ။',
      );
      return;
    }

    if (updated.telegram_message_id) {
      const originalHadPhoto = isSafeReceiptUrl(updated.receipt_url);
      await editRechargeTelegramMessage(
        chatId,
        updated.telegram_message_id,
        updated,
        originalHadPhoto,
      );
    }

    await telegramApi('sendMessage', {
      chat_id: chatId,
      reply_to_message_id: msg.message_id,
      text: `✅ <b>${escapeHtml(updated.recharge_code)}</b> အတွက် Admin မှတ်ချက်ကို သိမ်းဆည်းပြီး Customer ဘက်သို့ Update လုပ်ပြီးပါပြီ။\n📝 <b>မှတ်ချက်:</b> ${escapeHtml(updated.admin_note)}`,
      parse_mode: 'HTML',
    });
  }
}

export function handleHealth(): HandlerResult {
  return {
    statusCode: 200,
    payload: {
      ok: true,
      telegramConfigured: Boolean(TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID),
      serviceRoleConfigured: HAS_SERVICE_ROLE_KEY,
    },
  };
}

export async function handleNotifyRecharge(rawBody: unknown): Promise<HandlerResult> {
  try {
    const parsed = parseIncomingRechargePayload(rawBody);
    const rechargeId = parsed.id.trim();

    if (!rechargeId || rechargeId.length > 128 || /[\r\n\0]/.test(rechargeId)) {
      return {
        statusCode: 400,
        payload: { ok: false, error: 'Invalid rechargeId' },
      };
    }

    if (parsed.payloadRow) {
      const amt = Number(parsed.payloadRow.amount);
      if (!Number.isFinite(amt) || amt < 1000 || amt > 50_000_000) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            error: 'Invalid recharge amount (must be between 1,000 and 50,000,000 MMK).',
          },
        };
      }
      const method = (parsed.payloadRow.payment_method || '').trim();
      if (method && !/kbz|kpay|\bkp\b|wave|\bwv\b|admin added/i.test(method)) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            error: 'Unsupported payment method (only KBZPay and WavePay are allowed).',
          },
        };
      }
    }

    if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
      return {
        statusCode: 200,
        payload: {
          ok: false,
          skipped: true,
          error:
            'TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are not set in server environment.',
        },
      };
    }

    const [activeBan, ensured] = await Promise.all([
      findActiveBanOnServer({
        userId: parsed.payloadRow?.user_id,
        phone: parsed.payloadRow?.user_phone,
        email: parsed.payloadRow?.user_email,
      }),
      ensureRechargeRowInDb({
        id: rechargeId,
        rechargeCode: parsed.rechargeCode,
        payloadRow: parsed.payloadRow,
      }),
    ]);
    if (activeBan) {
      return {
        statusCode: 403,
        payload: {
          ok: false,
          banned: true,
          error: formatAccountBannedMessage(activeBan.reason),
        },
      };
    }

    const row = ensured.row || parsed.payloadRow;
    if (!row) {
      return {
        statusCode: 404,
        payload: {
          ok: false,
          error:
            'Recharge record not found in database and recharge details were missing from request body.',
        },
      };
    }

    recentRechargePayloads.set(row.id, row);
    if (recentRechargePayloads.size > 200) {
      const oldestKey = recentRechargePayloads.keys().next().value;
      if (oldestKey) recentRechargePayloads.delete(oldestKey);
    }

    if (row.telegram_message_id) {
      return {
        statusCode: 200,
        payload: { ok: true, alreadySent: true, messageId: row.telegram_message_id },
      };
    }

    const captionHtml = buildRechargeMessageHtml(row);
    const inlineKeyboard = getRechargeInlineKeyboard(row);

    let sendRes: TelegramApiResponse<TelegramMessage> | null = null;
    let fallbackToText = false;
    let warningMessage: string | undefined;

    if (row.receipt_url) {
      if (isSafeReceiptUrl(row.receipt_url)) {
        const photoRes = await telegramApi<TelegramMessage>('sendPhoto', {
          chat_id: TELEGRAM_CHAT_ID,
          photo: row.receipt_url,
          caption: captionHtml,
          parse_mode: 'HTML',
          reply_markup: inlineKeyboard,
        });
        if (photoRes.ok) {
          sendRes = photoRes;
        } else {
          fallbackToText = true;
          warningMessage = photoRes.description || 'sendPhoto failed';
        }
      } else {
        fallbackToText = true;
        warningMessage = 'Receipt URL host/protocol not allowed';
      }
    }

    if (!sendRes) {
      const fallbackText =
        row.receipt_url && !isSafeReceiptUrl(row.receipt_url)
          ? `${captionHtml}\n\n🔗 <b>Receipt:</b> ${escapeHtml(row.receipt_url)}`
          : captionHtml;

      sendRes = await telegramApi<TelegramMessage>('sendMessage', {
        chat_id: TELEGRAM_CHAT_ID,
        text: fallbackText,
        parse_mode: 'HTML',
        disable_web_page_preview: false,
        reply_markup: inlineKeyboard,
      });
    }

    if (!sendRes.ok || !sendRes.result?.message_id) {
      const errDetail = [
        sendRes.description || 'Failed to send Telegram message',
        warningMessage ? `sendPhoto fallback reason: ${warningMessage}` : '',
      ]
        .filter(Boolean)
        .join(' · ');

      return {
        statusCode: 502,
        payload: {
          ok: false,
          error: errDetail,
        },
      };
    }

    const messageId = sendRes.result.message_id;
    await saveRechargeTelegramMessage(row.id, TELEGRAM_CHAT_ID, messageId).catch(
      () => {},
    );

    return {
      statusCode: 200,
      payload: {
        ok: true,
        messageId,
        fallbackToText,
        warning: warningMessage,
      },
    };
  } catch (err) {
    console.error('[handleNotifyRecharge] error:', err);
    return {
      statusCode: 500,
      payload: {
        ok: false,
        error: 'Telegram notify error',
      },
    };
  }
}

export async function handleNotifyOrder(rawBody: unknown): Promise<HandlerResult> {
  try {
    const parsed = parseIncomingOrderPayload(rawBody);
    const orderId = parsed.id.trim();

    if (!orderId || orderId.length > 128 || /[\r\n\0]/.test(orderId)) {
      return {
        statusCode: 400,
        payload: { ok: false, error: 'Invalid orderId' },
      };
    }

    if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
      return {
        statusCode: 200,
        payload: {
          ok: false,
          skipped: true,
          error:
            'TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are not set in server environment.',
        },
      };
    }

    const [activeBan, ensured] = await Promise.all([
      findActiveBanOnServer({
        userId: parsed.payloadRow?.user_id,
        phone: parsed.payloadRow?.user_phone,
        email: parsed.payloadRow?.user_email,
      }),
      ensureOrderRowInDb({
        id: orderId,
        orderCode: parsed.orderCode,
        payloadRow: parsed.payloadRow,
      }),
    ]);
    if (activeBan) {
      return {
        statusCode: 403,
        payload: {
          ok: false,
          banned: true,
          error: formatAccountBannedMessage(activeBan.reason),
        },
      };
    }

    const row = ensured.row || parsed.payloadRow;
    if (!row) {
      return {
        statusCode: 404,
        payload: {
          ok: false,
          error:
            'Order record not found in database and order details were missing from request body.',
        },
      };
    }

    recentOrderPayloads.set(row.id, row);
    if (recentOrderPayloads.size > 200) {
      const oldestKey = recentOrderPayloads.keys().next().value;
      if (oldestKey) recentOrderPayloads.delete(oldestKey);
    }

    if (row.telegram_message_id) {
      return {
        statusCode: 200,
        payload: { ok: true, alreadySent: true, messageId: row.telegram_message_id },
      };
    }

    const textHtml = buildOrderMessageHtml(row);
    const inlineKeyboard = getOrderInlineKeyboard(row);

    const sendRes = await telegramApi<TelegramMessage>('sendMessage', {
      chat_id: TELEGRAM_CHAT_ID,
      text: textHtml,
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard,
    });

    if (!sendRes.ok || !sendRes.result?.message_id) {
      return {
        statusCode: 502,
        payload: {
          ok: false,
          error: sendRes.description || 'Failed to send Telegram order notification',
        },
      };
    }

    const messageId = sendRes.result.message_id;
    await saveOrderTelegramMessage(row.id, TELEGRAM_CHAT_ID, messageId).catch(
      (err) => console.error('[handleNotifyOrder] saveOrderTelegramMessage failed:', err),
    );

    return {
      statusCode: 200,
      payload: {
        ok: true,
        messageId,
      },
    };
  } catch (err) {
    console.error('[handleNotifyOrder] error:', err);
    return {
      statusCode: 500,
      payload: {
        ok: false,
        error: 'Telegram order notify error',
      },
    };
  }
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const processedTelegramUpdateIds = new Set<number>();

function recordProcessedUpdateId(updateId?: number): boolean {
  if (typeof updateId !== 'number' || !Number.isFinite(updateId)) return false;
  if (processedTelegramUpdateIds.has(updateId)) return true;
  processedTelegramUpdateIds.add(updateId);
  if (processedTelegramUpdateIds.size > 1000) {
    const oldest = processedTelegramUpdateIds.values().next().value;
    if (typeof oldest === 'number') processedTelegramUpdateIds.delete(oldest);
  }
  return false;
}

export async function handleTelegramWebhook(
  secretHeader: string,
  rawBody: unknown,
): Promise<HandlerResult> {
  if (TELEGRAM_WEBHOOK_SECRET) {
    const cleanHeader = (secretHeader || '').trim();
    if (!timingSafeEqualStrings(cleanHeader, TELEGRAM_WEBHOOK_SECRET)) {
      console.warn('[telegram/webhook] Rejected invalid webhook secret', {
        hasSecretHeader: Boolean(cleanHeader),
      });
      return {
        statusCode: 401,
        payload: { ok: false, error: 'Invalid webhook secret' },
      };
    }
  }

  let parsedUpdate: unknown = rawBody;
  if (typeof rawBody === 'string' && rawBody.trim()) {
    try {
      parsedUpdate = JSON.parse(rawBody);
    } catch (err) {
      console.warn(
        '[telegram/webhook] Failed to parse string update payload:',
        err instanceof Error ? err.message : err,
      );
      parsedUpdate = null;
    }
  }

  try {
    if (parsedUpdate && typeof parsedUpdate === 'object') {
      const upd = parsedUpdate as TelegramUpdate;
      if (recordProcessedUpdateId(upd.update_id)) {
        return {
          statusCode: 200,
          payload: { ok: true, handled: false, duplicate: true },
        };
      }
      if (upd.callback_query || upd.message || upd.edited_message) {
        await handleTelegramUpdate(upd);
      } else {
        console.info('[telegram/webhook] Ignored non-action update:', {
          updateId: upd.update_id ?? null,
          keys: Object.keys(parsedUpdate as Record<string, unknown>),
        });
      }
    } else {
      console.warn('[telegram/webhook] Received empty or non-object update body');
    }
  } catch (err) {
    console.error('[telegram/webhook] Unhandled update error:', err);
    // Keep webhook responsive so Telegram does not retry endlessly
  }
  return {
    statusCode: 200,
    payload: { ok: true },
  };
}

export async function handleSpinWheelPlay(
  authHeader: string,
  rawBody: unknown,
): Promise<HandlerResult> {
  return handleHubSpinWheelPlay(authHeader, rawBody);
}

export async function handleAdminSnapshot(rawBody: unknown): Promise<HandlerResult> {
  try {
    const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<
      string,
      unknown
    >;
    const pinOk = await verifyAdminPinServer(body.adminPin);
    if (!pinOk) {
      return {
        statusCode: 401,
        payload: { ok: false, error: 'Unauthorized Admin PIN' },
      };
    }

    if (!HAS_SERVICE_ROLE_KEY) {
      return {
        statusCode: 503,
        payload: {
          ok: false,
          serviceRoleConfigured: false,
          error:
            'Server environment is missing SUPABASE_SERVICE_ROLE_KEY. Add SUPABASE_SERVICE_ROLE_KEY in Vercel Environment Variables (or server secrets) so the Admin Dashboard can load all customers’ orders and recharges globally.',
        },
      };
    }
    const [
      ordersRes,
      rechargesRes,
      vipClaimsRes,
      bannedUsersRes,
      userWarningsRes,
      customerWalletsRes,
      profilesRes,
      shopSettingsRes,
    ] = await Promise.all([
      supabaseAdmin
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500),
      supabaseAdmin
        .from('recharges')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500),
      Promise.resolve(
        supabaseAdmin
          .from('vip_claims')
          .select('*')
          .order('claimed_at', { ascending: false })
          .limit(500),
      ).catch(() => ({ data: [], error: null })),
      Promise.resolve(
        supabaseAdmin
          .from('banned_users')
          .select('*')
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(500),
      ).catch(() => ({ data: [], error: null })),
      Promise.resolve(
        supabaseAdmin
          .from('user_warnings')
          .select('*')
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(500),
      ).catch(() => ({ data: [], error: null })),
      Promise.resolve(
        supabaseAdmin
          .from('users_activity')
          .select('user_id, account_name, phone_number, email, wallet_balance, last_login_at')
          .neq('user_id', GIFT_CODE_SYS_STORE_USER_ID)
          .neq('user_id', SPIN_CHANCE_SYS_STORE_USER_ID)
          .order('last_login_at', { ascending: false })
          .limit(300),
      ).catch(() => ({ data: [], error: null })),
      Promise.resolve(
        supabaseAdmin
          .from('profiles')
          .select('id, name, phone_number, email, created_at')
          .order('created_at', { ascending: false })
          .limit(300),
      ).catch(() => ({ data: [], error: null })),
      Promise.resolve(
        supabaseAdmin
          .from('shop_settings')
          .select('support_contact')
          .eq('id', 'default')
          .maybeSingle(),
      ).catch(() => ({ data: null, error: null })),
    ]);

    if (ordersRes.error || rechargesRes.error) {
      console.error(
        '[handleAdminSnapshot] query failed:',
        ordersRes.error?.message || rechargesRes.error?.message,
      );
      return {
        statusCode: 500,
        payload: {
          ok: false,
          serviceRoleConfigured: HAS_SERVICE_ROLE_KEY,
          error: 'Admin snapshot query failed',
        },
      };
    }

    const baseWallets = (!customerWalletsRes.error ? customerWalletsRes.data || [] : []) as Array<{
      user_id: string;
      account_name: string | null;
      phone_number: string | null;
      email: string | null;
      wallet_balance: number;
      last_login_at?: string | null;
    }>;

    const seenPhones = new Set(
      baseWallets.map((w) => normalizePhone(w.phone_number || '')).filter(Boolean),
    );
    const seenEmails = new Set(
      baseWallets.map((w) => (w.email || '').trim().toLowerCase()).filter(Boolean),
    );
    const seenUserIds = new Set(baseWallets.map((w) => w.user_id).filter(Boolean));
    const mergedWallets = [...baseWallets];

    if (!profilesRes.error && Array.isArray(profilesRes.data)) {
      for (const p of profilesRes.data as Array<{
        id: string;
        name?: string | null;
        phone_number?: string | null;
        email?: string | null;
        created_at?: string | null;
      }>) {
        const cleanPhone = normalizePhone(p.phone_number || '');
        const cleanEmail = (p.email || '').trim().toLowerCase();
        const derivedId = cleanPhone ? deriveUserIdFromPhone(cleanPhone) : p.id;
        if (
          seenUserIds.has(p.id) ||
          seenUserIds.has(derivedId) ||
          (cleanPhone && seenPhones.has(cleanPhone)) ||
          (cleanEmail && seenEmails.has(cleanEmail))
        ) {
          continue;
        }
        seenUserIds.add(derivedId);
        if (cleanPhone) seenPhones.add(cleanPhone);
        if (cleanEmail) seenEmails.add(cleanEmail);
        mergedWallets.push({
          user_id: derivedId,
          account_name: p.name || 'Customer',
          phone_number: cleanPhone || p.phone_number || null,
          email: cleanEmail || null,
          wallet_balance: 0,
          last_login_at: p.created_at || null,
        });
      }
    }

    const walletByUserId = new Map<string, (typeof mergedWallets)[number]>();
    const walletByPhone = new Map<string, (typeof mergedWallets)[number]>();
    const walletByEmail = new Map<string, (typeof mergedWallets)[number]>();
    for (const w of mergedWallets) {
      if (w.user_id) walletByUserId.set(w.user_id, w);
      const np = normalizePhone(w.phone_number || '');
      if (np) walletByPhone.set(np, w);
      const ne = (w.email || '').trim().toLowerCase();
      if (ne) walletByEmail.set(ne, w);
    }

    type RawVipClaimDb = {
      id: string;
      user_id: string | null;
      user_name: string | null;
      user_phone: string | null;
      user_email: string | null;
      tier_id: string;
      tier_name: string;
      bonus_amount: number;
      claimed_at: string;
    };

    const claimMap = new Map<string, RawVipClaimDb>();
    const dbVipClaims = !vipClaimsRes.error && Array.isArray(vipClaimsRes.data)
      ? (vipClaimsRes.data as RawVipClaimDb[])
      : [];
    for (const c of dbVipClaims) {
      if (!c?.id) continue;
      claimMap.set(c.id, { ...c });
    }

    const scObj =
      shopSettingsRes?.data?.support_contact &&
      typeof shopSettingsRes.data.support_contact === 'object' &&
      !Array.isArray(shopSettingsRes.data.support_contact)
        ? (shopSettingsRes.data.support_contact as Record<string, unknown>)
        : null;
    if (scObj && Array.isArray(scObj.vipClaimsFallback)) {
      for (const rawFallback of scObj.vipClaimsFallback) {
        if (!rawFallback || typeof rawFallback !== 'object') continue;
        const f = rawFallback as Record<string, unknown>;
        const userId = typeof f.userId === 'string' ? f.userId.trim() : '';
        const tierId = typeof f.tierId === 'string' ? f.tierId.trim() : '';
        const claimId =
          typeof f.id === 'string' && f.id.trim()
            ? f.id.trim()
            : userId && tierId
              ? `${userId}::${tierId}`
              : '';
        if (!claimId || claimMap.has(claimId)) continue;
        claimMap.set(claimId, {
          id: claimId,
          user_id: userId || null,
          user_name: typeof f.userName === 'string' ? f.userName : null,
          user_phone: typeof f.userPhone === 'string' ? f.userPhone : null,
          user_email: typeof f.userEmail === 'string' ? f.userEmail : null,
          tier_id: tierId || 'vip',
          tier_name: typeof f.tierName === 'string' ? f.tierName : tierId || 'VIP',
          bonus_amount: Number(f.bonusAmountMmk) || 0,
          claimed_at:
            typeof f.claimedAt === 'string' && f.claimedAt.trim()
              ? f.claimedAt.trim()
              : new Date().toISOString(),
        });
      }
    }

    const enrichedVipClaims = Array.from(claimMap.values())
      .map((claim) => {
        const cleanPhone = normalizePhone(claim.user_phone || '');
        const cleanEmail = (claim.user_email || '').trim().toLowerCase();
        const matchedWallet =
          (claim.user_id ? walletByUserId.get(claim.user_id) : undefined) ||
          (cleanPhone ? walletByPhone.get(cleanPhone) : undefined) ||
          (cleanEmail ? walletByEmail.get(cleanEmail) : undefined);

        return {
          ...claim,
          user_name: claim.user_name || matchedWallet?.account_name || null,
          user_phone: claim.user_phone || matchedWallet?.phone_number || null,
          user_email: claim.user_email || matchedWallet?.email || null,
        };
      })
      .sort((a, b) => {
        const ta = Date.parse(a.claimed_at || '') || 0;
        const tb = Date.parse(b.claimed_at || '') || 0;
        return tb - ta;
      });

    const [referralSettings, referralsList] = await Promise.all([
      loadReferralSettingsServer(),
      loadAllReferralsServer(),
    ]);
    const topReferrers = computeTopReferrers(
      referralsList,
      referralSettings.minOrderAmountMmk,
    );

    const rawAdminRecharges = (rechargesRes.data || []) as DbRechargeRow[];
    const reconciledAdminRecharges = await annotateAndReconcileApprovedRecharges(
      rawAdminRecharges,
      { allowCredit: false },
    );

    // Load minimal SHA-256 UID tombstone set & mark any protected admin accounts
    const tombstoneHashes = new Set<string>(
      scObj && Array.isArray(scObj.deletedAccountHashes)
        ? scObj.deletedAccountHashes.filter((x): x is string => typeof x === 'string')
        : [],
    );
    for (const h of tombstoneHashes) deletedAccountUidHashesCache.add(h);
    const isRowTombstoned = (uid: string | null | undefined): boolean => {
      if (!uid) return false;
      const h = hashDeletedUid(uid);
      return tombstoneHashes.has(h) || deletedAccountUidHashesCache.has(h);
    };

    const adminEmailSet = getConfiguredAdminEmailSet();
    const adminAuthUidSet = new Set<string>();
    try {
      const { data: authList } = await supabaseAdmin.auth.admin.listUsers({ perPage: 200 });
      for (const au of authList?.users || []) {
        if (isAuthUserMarkedAdmin(au)) {
          adminAuthUidSet.add(au.id);
          if (au.email) adminEmailSet.add(au.email.trim().toLowerCase());
        }
      }
    } catch {
      // Non-fatal; deletion endpoint always runs an authoritative admin check
    }

    const filteredMergedWallets = mergedWallets
      .filter((w) => !isRowTombstoned(w.user_id))
      .map((w) => {
        const cleanEm = (w.email || '').trim().toLowerCase();
        const isProtected =
          adminAuthUidSet.has(w.user_id) || Boolean(cleanEm && adminEmailSet.has(cleanEm));
        return {
          ...w,
          is_admin: isProtected,
        };
      });

    return {
      statusCode: 200,
      payload: {
        ok: true,
        serviceRoleConfigured: HAS_SERVICE_ROLE_KEY,
        orders: (ordersRes.data || []).filter((o) => !isRowTombstoned((o as { user_id?: string | null }).user_id)),
        recharges: reconciledAdminRecharges.rows.filter((r) => !isRowTombstoned(r.user_id)),
        vipClaims: enrichedVipClaims.filter((c) => !isRowTombstoned(c.user_id)),
        bannedUsers: !bannedUsersRes.error
          ? (bannedUsersRes.data || []).filter((b) => !isRowTombstoned((b as { user_id?: string | null }).user_id))
          : [],
        userWarnings: !userWarningsRes.error
          ? (userWarningsRes.data || []).filter((w) => !isRowTombstoned((w as { user_id?: string | null }).user_id))
          : [],
        customerWallets: filteredMergedWallets,
        referralSettings,
        referrals: referralsList.filter(
          (ref) => !isRowTombstoned(ref.referrerId) && !isRowTombstoned(ref.referredUserId),
        ),
        topReferrers,
      },
    };
  } catch (err) {
    console.error('[handleAdminSnapshot] unexpected error:', err);
    return {
      statusCode: 500,
      payload: {
        ok: false,
        serviceRoleConfigured: HAS_SERVICE_ROLE_KEY,
        error: 'Admin snapshot failed',
      },
    };
  }
}

export async function handleAdminAction(rawBody: unknown): Promise<HandlerResult> {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<
    string,
    unknown
  >;
  const pinOk = await verifyAdminPinServer(body.adminPin);
  if (!pinOk) {
    return {
      statusCode: 401,
      payload: { ok: false, error: 'Unauthorized Admin PIN' },
    };
  }

  if (!HAS_SERVICE_ROLE_KEY) {
    return {
      statusCode: 503,
      payload: {
        ok: false,
        serviceRoleConfigured: false,
        error:
          'Server environment is missing SUPABASE_SERVICE_ROLE_KEY. Add SUPABASE_SERVICE_ROLE_KEY in Vercel Environment Variables (or server secrets) so admin actions can execute securely via service_role.',
      },
    };
  }

  const action = normalizeTextField(body.action, 48);
  const targetId = normalizeTextField(body.id, 120) || '';
  const reason = normalizeTextField(body.reason, 400) || '';

  try {
    if (action === 'save_referral_settings') {
      const nextSettings = sanitizeReferralSettings(body.settings);
      const saveRes = await saveReferralSettingsServer(nextSettings);
      if (!saveRes.ok) {
        return {
          statusCode: 500,
          payload: { ok: false, error: saveRes.error || 'Failed to save referral settings' },
        };
      }
      return {
        statusCode: 200,
        payload: { ok: true, referralSettings: nextSettings },
      };
    }

    if (
      action === 'gift_codes_list' ||
      action === 'gift_code_create' ||
      action === 'gift_code_update' ||
      action === 'gift_code_toggle' ||
      action === 'gift_code_delete' ||
      action === 'gift_code_redemptions'
    ) {
      return await handleAdminGiftCodeAction({
        action,
        body,
        targetId,
      });
    }

    if (
      action === 'spin_chances_overview' ||
      action === 'spin_chance_adjust' ||
      action === 'lucky_spin_user_reset' ||
      action === 'lucky_spin_reset_all_today'
    ) {
      return await handleAdminSpinAction({
        action,
        body,
      });
    }

    if (action === 'approve_recharge') {
      const res = await approveRechargeInDb(targetId, 'admin_panel', null, null);
      if (!res.row) {
        return {
          statusCode: res.duplicate ? 409 : 400,
          payload: {
            ok: false,
            duplicate: Boolean(res.duplicate),
            alreadyProcessed: Boolean(res.alreadyProcessed),
            previousBalance: res.previousBalance,
            newBalance: res.newBalance,
            actualAdded: res.actualAdded ?? 0,
            error: res.error || 'Recharge cannot be approved',
          },
        };
      }
      if (res.row.telegram_chat_id && res.row.telegram_message_id) {
        await editRechargeTelegramMessage(
          res.row.telegram_chat_id,
          res.row.telegram_message_id,
          res.row,
          Boolean(isSafeReceiptUrl(res.row.receipt_url)),
        ).catch(() => {});
      }
      return {
        statusCode: 200,
        payload: {
          ok: true,
          row: res.row,
          previousBalance: res.previousBalance,
          newBalance: res.newBalance,
          actualAdded: res.actualAdded,
        },
      };
    }

    if (action === 'reject_recharge') {
      const res = await rejectRechargeInDb(
        targetId,
        reason || DEFAULT_REJECT_NOTE,
        'admin_panel',
        null,
        null,
      );
      if (!res.row) {
        return {
          statusCode: 400,
          payload: { ok: false, error: res.error || 'Recharge cannot be rejected' },
        };
      }
      if (res.row.telegram_chat_id && res.row.telegram_message_id) {
        await editRechargeTelegramMessage(
          res.row.telegram_chat_id,
          res.row.telegram_message_id,
          res.row,
          Boolean(isSafeReceiptUrl(res.row.receipt_url)),
        ).catch(() => {});
      }
      return { statusCode: 200, payload: { ok: true, row: res.row } };
    }

    if (action === 'approve_order') {
      const res = await approveOrderInDb(targetId, 'admin_panel', null, null);
      if (!res.row) {
        return {
          statusCode: 400,
          payload: { ok: false, error: res.error || 'Order cannot be approved' },
        };
      }
      if (res.row.telegram_chat_id && res.row.telegram_message_id) {
        await editOrderTelegramMessage(
          res.row.telegram_chat_id,
          res.row.telegram_message_id,
          res.row,
        ).catch(() => {});
      }
      return { statusCode: 200, payload: { ok: true, row: res.row } };
    }

    if (action === 'process_order') {
      const res = await processOrderInDb(targetId, 'admin_panel', null, null);
      if (!res.row) {
        return {
          statusCode: 400,
          payload: { ok: false, error: res.error || 'Order cannot be moved to processing' },
        };
      }
      if (res.row.telegram_chat_id && res.row.telegram_message_id) {
        await editOrderTelegramMessage(
          res.row.telegram_chat_id,
          res.row.telegram_message_id,
          res.row,
        ).catch(() => {});
      }
      return { statusCode: 200, payload: { ok: true, row: res.row } };
    }

    if (action === 'reject_order') {
      const res = await rejectOrderInDb(
        targetId,
        reason || DEFAULT_ORDER_REJECT_NOTE,
        'admin_panel',
        null,
        null,
      );
      if (!res.row) {
        return {
          statusCode: 400,
          payload: { ok: false, error: res.error || 'Order cannot be rejected' },
        };
      }
      if (res.row.telegram_chat_id && res.row.telegram_message_id) {
        await editOrderTelegramMessage(
          res.row.telegram_chat_id,
          res.row.telegram_message_id,
          res.row,
        ).catch(() => {});
      }
      return { statusCode: 200, payload: { ok: true, row: res.row } };
    }

    if (action === 'reset_vip_claim' && targetId) {
      const { error: delErr } = await supabaseAdmin
        .from('vip_claims')
        .delete()
        .eq('id', targetId);
      const delMsg = (delErr?.message || '').toLowerCase();
      if (delErr && !delMsg.includes('does not exist') && !delMsg.includes('schema cache')) {
        return {
          statusCode: 500,
          payload: { ok: false, error: delErr.message || 'Failed to reset VIP claim' },
        };
      }
      // Clean legacy fallback copy in shop_settings.support_contact if present
      try {
        const { data: settingsRow } = await supabaseAdmin
          .from('shop_settings')
          .select('support_contact')
          .eq('id', 'default')
          .maybeSingle();
        const sc =
          settingsRow?.support_contact &&
          typeof settingsRow.support_contact === 'object' &&
          !Array.isArray(settingsRow.support_contact)
            ? (settingsRow.support_contact as Record<string, unknown>)
            : null;
        if (sc && Array.isArray(sc.vipClaimsFallback)) {
          const nextList = sc.vipClaimsFallback.filter(
            (c) => !(c && typeof c === 'object' && (c as { id?: unknown }).id === targetId),
          );
          await supabaseAdmin
            .from('shop_settings')
            .update({
              support_contact: { ...sc, vipClaimsFallback: nextList },
              updated_at: new Date().toISOString(),
            })
            .eq('id', 'default');
        }
      } catch {
        // Non-fatal fallback cleanup
      }
      return { statusCode: 200, payload: { ok: true } };
    }

    if (action === 'reset_all_vip_claims') {
      const { error: delErr } = await supabaseAdmin
        .from('vip_claims')
        .delete()
        .neq('id', '');
      const delMsg = (delErr?.message || '').toLowerCase();
      if (delErr && !delMsg.includes('does not exist') && !delMsg.includes('schema cache')) {
        return {
          statusCode: 500,
          payload: { ok: false, error: delErr.message || 'Failed to reset VIP claims' },
        };
      }
      try {
        const { data: settingsRow } = await supabaseAdmin
          .from('shop_settings')
          .select('support_contact')
          .eq('id', 'default')
          .maybeSingle();
        const sc =
          settingsRow?.support_contact &&
          typeof settingsRow.support_contact === 'object' &&
          !Array.isArray(settingsRow.support_contact)
            ? (settingsRow.support_contact as Record<string, unknown>)
            : null;
        if (sc && Array.isArray(sc.vipClaimsFallback) && sc.vipClaimsFallback.length > 0) {
          await supabaseAdmin
            .from('shop_settings')
            .update({
              support_contact: { ...sc, vipClaimsFallback: [] },
              updated_at: new Date().toISOString(),
            })
            .eq('id', 'default');
        }
      } catch {
        // Non-fatal fallback cleanup
      }
      return { statusCode: 200, payload: { ok: true } };
    }

    if (action === 'ban_user') {
      const banUserId = normalizeTextField(body.userId, 120);
      const rawEmail = normalizeTextField(body.email, 160);
      const banEmail = rawEmail ? rawEmail.toLowerCase() : null;
      const rawPhone = normalizeTextField(body.phone, 40);
      const banPhone = rawPhone ? normalizePhone(rawPhone) : null;
      const banUserName = normalizeTextField(body.userName, 120);
      const banReason = reason || DEFAULT_BAN_REASON;

      if (!banUserId && !banEmail && !banPhone) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            error: 'Provide at least an email, phone number, or user ID to ban.',
          },
        };
      }

      const existing = await findActiveBanOnServer({
        userId: banUserId,
        phone: banPhone,
        email: banEmail,
      });

      if (existing) {
        const { data: updated, error: updErr } = await supabaseAdmin
          .from('banned_users')
          .update({
            user_id: banUserId || existing.user_id,
            email: banEmail || existing.email,
            phone: banPhone || existing.phone,
            user_name: banUserName || existing.user_name,
            reason: banReason,
            banned_by: 'admin_panel',
            is_active: true,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existing.id)
          .select()
          .single();

        if (updErr) {
          return {
            statusCode: 500,
            payload: { ok: false, error: updErr.message || 'Failed to update ban record' },
          };
        }
        return { statusCode: 200, payload: { ok: true, row: updated } };
      }

      const banId = `ban-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const { data: inserted, error: insErr } = await supabaseAdmin
        .from('banned_users')
        .insert({
          id: banId,
          user_id: banUserId,
          email: banEmail,
          phone: banPhone,
          user_name: banUserName,
          reason: banReason,
          banned_by: 'admin_panel',
          is_active: true,
        })
        .select()
        .single();

      if (insErr) {
        return {
          statusCode: 500,
          payload: { ok: false, error: insErr.message || 'Failed to ban account' },
        };
      }
      return { statusCode: 200, payload: { ok: true, row: inserted } };
    }

    if (action === 'unban_user' && targetId) {
      const { data: updated, error: unbanErr } = await supabaseAdmin
        .from('banned_users')
        .update({
          is_active: false,
          updated_at: new Date().toISOString(),
        })
        .eq('id', targetId)
        .select()
        .maybeSingle();

      if (unbanErr) {
        return {
          statusCode: 500,
          payload: { ok: false, error: unbanErr.message || 'Failed to unban account' },
        };
      }
      return { statusCode: 200, payload: { ok: true, row: updated } };
    }

    if (action === 'send_warning') {
      const warnUserId = normalizeTextField(body.userId, 120);
      const rawEmail = normalizeTextField(body.email, 160);
      const warnEmail = rawEmail ? rawEmail.toLowerCase() : null;
      const rawPhone = normalizeTextField(body.phone, 40);
      const warnPhone = rawPhone ? normalizePhone(rawPhone) : null;
      const warnUserName = normalizeTextField(body.userName, 120);
      const warnLevel = normalizeWarningLevel(body.warningLevel);
      const warnReason = reason || DEFAULT_WARNING_REASON;
      const customMessage = normalizeTextField(body.customMessage, 600);

      if (!warnUserId && !warnEmail && !warnPhone) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            error: 'Provide at least an email, phone number, or user ID to send a warning.',
          },
        };
      }

      const warnId = `warn-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const { data: inserted, error: insErr } = await supabaseAdmin
        .from('user_warnings')
        .insert({
          id: warnId,
          user_id: warnUserId,
          email: warnEmail,
          phone: warnPhone,
          user_name: warnUserName,
          warning_level: warnLevel,
          reason: warnReason,
          custom_message: customMessage,
          sent_by: 'admin_panel',
          is_active: true,
        })
        .select()
        .single();

      if (insErr) {
        return {
          statusCode: 500,
          payload: {
            ok: false,
            error: insErr.message || 'Failed to save customer warning',
          },
        };
      }
      return { statusCode: 200, payload: { ok: true, row: inserted } };
    }

    if (action === 'clear_warning' && targetId) {
      const { data: updated, error: clearErr } = await supabaseAdmin
        .from('user_warnings')
        .update({
          is_active: false,
          updated_at: new Date().toISOString(),
        })
        .eq('id', targetId)
        .select()
        .maybeSingle();

      if (clearErr) {
        return {
          statusCode: 500,
          payload: { ok: false, error: clearErr.message || 'Failed to clear warning' },
        };
      }
      return { statusCode: 200, payload: { ok: true, row: updated } };
    }

    if (action === 'deduct_wallet') {
      const dedUserId = normalizeTextField(body.userId, 120);
      const rawEmail = normalizeTextField(body.email, 160);
      const dedEmail = rawEmail ? rawEmail.toLowerCase() : null;
      const rawPhone = normalizeTextField(body.phone, 40);
      const dedPhone = rawPhone ? normalizePhone(rawPhone) : null;
      const dedUserName = normalizeTextField(body.userName, 120);
      const rawAmount = Math.round(Number(body.amount));

      if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            error: 'နှုတ်ယူမည့် MMK ပမာဏကို 0 ထက်ကြီးသော ဂဏန်းဖြင့် ထည့်သွင်းပါ။',
          },
        };
      }

      if (!dedUserId && !dedEmail && !dedPhone) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            error: 'Customer Email, Phone, သို့မဟုတ် User ID အနည်းဆုံး တစ်ခု ထည့်သွင်းပါ။',
          },
        };
      }

      const deductRes = await adjustUserWalletOnServer({
        userId: dedUserId,
        userPhone: dedPhone || rawPhone,
        userEmail: dedEmail,
        userName: dedUserName,
        deltaMmk: -rawAmount,
      });

      if (!deductRes.ok) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            error: deductRes.error || 'Wallet balance deduction failed',
          },
        };
      }

      return {
        statusCode: 200,
        payload: {
          ok: true,
          previousBalance: deductRes.previousBalance ?? 0,
          newBalance: deductRes.newBalance ?? 0,
          actualDeducted: Math.abs(deductRes.actualDelta ?? 0),
          customerWallet: deductRes.matchedRow || null,
        },
      };
    }

    if (action === 'add_wallet') {
      const addUserId = normalizeTextField(body.userId, 120);
      const rawEmail = normalizeTextField(body.email, 160);
      const addEmail = rawEmail ? rawEmail.toLowerCase() : null;
      const rawPhone = normalizeTextField(body.phone, 40);
      const addPhone = rawPhone ? normalizePhone(rawPhone) : null;
      const addUserName = normalizeTextField(body.userName, 120);
      const addNote = normalizeTextField(body.reason, 300);
      const rawAmount = Math.round(Number(body.amount));

      if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            error: 'ပေါင်းထည့်မည့် MMK ပမာဏကို 0 ထက်ကြီးသော ဂဏန်းဖြင့် ထည့်သွင်းပါ။',
          },
        };
      }

      if (!addUserId && !addEmail && !addPhone) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            error: 'Customer Email, Phone, သို့မဟုတ် User ID အနည်းဆုံး တစ်ခု ထည့်သွင်းပါ။',
          },
        };
      }

      const rawAdjId =
        normalizeTextField(body.adjustmentId, 80) ||
        normalizeTextField(body.idempotencyKey, 80) ||
        normalizeTextField(body.requestId, 80);

      const addRes = await addCustomerBalanceOnServer({
        userId: addUserId,
        userPhone: addPhone || rawPhone,
        userEmail: addEmail,
        userName: addUserName,
        amount: rawAmount,
        note: addNote,
        reviewer: 'admin_panel',
        adjustmentId: rawAdjId || undefined,
      });

      if (!addRes.ok) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            error: addRes.error || 'Wallet balance addition failed',
          },
        };
      }

      return {
        statusCode: 200,
        payload: {
          ok: true,
          adjustmentId: addRes.adjustmentId,
          duplicate: Boolean(addRes.duplicate),
          message: addRes.duplicate
            ? `Duplicate blocked: adjustment ID (${addRes.adjustmentId}) ကို ထည့်သွင်းပြီးသား ဖြစ်ပါသည်။`
            : undefined,
          previousBalance: addRes.previousBalance ?? 0,
          newBalance: addRes.newBalance ?? 0,
          actualAdded: addRes.actualAdded ?? (addRes.duplicate ? 0 : rawAmount),
          customerWallet: addRes.customerWallet || null,
          row: addRes.rechargeRow || null,
        },
      };
    }

    if (action === 'delete_user_account') {
      const delUserId = normalizeTextField(body.userId, 120);
      const rawEmail = normalizeTextField(body.email, 160);
      const delEmail = rawEmail ? rawEmail.toLowerCase() : null;
      const rawPhone = normalizeTextField(body.phone, 40);
      const delPhone = rawPhone ? normalizePhone(rawPhone) : null;
      const confirmText = typeof body.confirmText === 'string' ? body.confirmText.trim() : '';
      const actorUserId = normalizeTextField(body.actorUserId, 120);
      const actorEmail = normalizeTextField(body.actorEmail, 160)?.toLowerCase() || null;
      const actorPhone = normalizeTextField(body.actorPhone, 40);

      if (!delUserId && !delEmail && !delPhone) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            error: 'Please provide the target customer Email, Phone, or User ID.',
          },
        };
      }

      if (confirmText !== 'DELETE') {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            error: 'Confirmation required: type DELETE exactly to permanently delete this account.',
          },
        };
      }

      const delRes = await deleteCustomerAccountOnServer({
        userId: delUserId,
        userPhone: delPhone || rawPhone,
        userEmail: delEmail,
        confirmText,
        actorUserId,
        actorEmail,
        actorPhone: actorPhone ? normalizePhone(actorPhone) : null,
      });

      if (!delRes.ok) {
        return {
          statusCode: delRes.statusCode || 400,
          payload: {
            ok: false,
            error: delRes.error || 'Account deletion failed',
          },
        };
      }

      return {
        statusCode: 200,
        payload: {
          ok: true,
          deletedAccount: delRes.deletedAccount || null,
        },
      };
    }

    if (action === 'get_telegram_status') {
      const originRaw = normalizeTextField(body.origin, 300);
      let expectedWebhookUrl: string | undefined;
      if (originRaw) {
        try {
          const parsed = new URL(originRaw);
          if (parsed.protocol === 'https:') {
            expectedWebhookUrl = `${parsed.origin}/api/telegram/webhook`;
          }
        } catch {
          // Ignore malformed origin
        }
      }

      const configured = Boolean(TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID);
      if (!configured) {
        return {
          statusCode: 200,
          payload: {
            ok: true,
            telegramStatus: {
              configured: false,
              webhookUrl: '',
              expectedWebhookUrl,
              pendingUpdateCount: 0,
              secretConfigured: Boolean(TELEGRAM_WEBHOOK_SECRET),
              lastErrorMessage:
                'TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are not set on the server.',
            },
          },
        };
      }

      const infoRes = await telegramApi<{
        url?: string;
        pending_update_count?: number;
        last_error_message?: string;
      }>('getWebhookInfo', {});

      return {
        statusCode: 200,
        payload: {
          ok: true,
          telegramStatus: {
            configured: true,
            webhookUrl: infoRes.result?.url || '',
            expectedWebhookUrl,
            pendingUpdateCount: Number(infoRes.result?.pending_update_count) || 0,
            lastErrorMessage:
              infoRes.result?.last_error_message ||
              (!infoRes.ok ? infoRes.description : undefined),
            secretConfigured: Boolean(TELEGRAM_WEBHOOK_SECRET),
          },
        },
      };
    }

    if (action === 'sync_telegram_webhook') {
      if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            error:
              'TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are not configured on the server.',
          },
        };
      }

      const originRaw = normalizeTextField(body.origin, 300);
      if (!originRaw) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            error: 'Missing HTTPS site URL to register Telegram Webhook.',
          },
        };
      }

      let targetWebhookUrl = '';
      try {
        const parsed = new URL(originRaw);
        if (parsed.protocol !== 'https:') {
          return {
            statusCode: 400,
            payload: {
              ok: false,
              error:
                'Telegram Webhook requires an HTTPS URL (please run Sync Webhook on your live HTTPS Vercel site).',
            },
          };
        }
        targetWebhookUrl = `${parsed.origin}/api/telegram/webhook`;
      } catch {
        return {
          statusCode: 400,
          payload: { ok: false, error: 'Invalid site origin URL.' },
        };
      }

      const setPayload: Record<string, unknown> = {
        url: targetWebhookUrl,
        allowed_updates: ['callback_query', 'message'],
      };
      if (TELEGRAM_WEBHOOK_SECRET) {
        setPayload.secret_token = TELEGRAM_WEBHOOK_SECRET;
      }

      const setRes = await telegramApi('setWebhook', setPayload);
      if (!setRes.ok) {
        return {
          statusCode: 502,
          payload: {
            ok: false,
            error: setRes.description || 'Telegram setWebhook failed',
          },
        };
      }

      const infoRes = await telegramApi<{
        url?: string;
        pending_update_count?: number;
        last_error_message?: string;
      }>('getWebhookInfo', {});

      return {
        statusCode: 200,
        payload: {
          ok: true,
          telegramStatus: {
            configured: true,
            webhookUrl: infoRes.result?.url || targetWebhookUrl,
            expectedWebhookUrl: targetWebhookUrl,
            pendingUpdateCount: Number(infoRes.result?.pending_update_count) || 0,
            lastErrorMessage: infoRes.result?.last_error_message || undefined,
            secretConfigured: Boolean(TELEGRAM_WEBHOOK_SECRET),
          },
        },
      };
    }

    return {
      statusCode: 400,
      payload: { ok: false, error: 'Unsupported admin action' },
    };
  } catch (err) {
    console.error('[handleAdminAction] unexpected error:', err);
    return {
      statusCode: 500,
      payload: {
        ok: false,
        error: 'Admin action failed',
      },
    };
  }
}

function buildVerifiedOrClauses(params: {
  userIdField?: string;
  phoneField?: string;
  emailField?: string;
  userIds: string[];
  phones: string[];
  emails: string[];
}): string | null {
  const clauses: string[] = [];
  if (params.userIdField) {
    for (const uid of params.userIds) {
      if (/^[a-zA-Z0-9_-]{2,120}$/.test(uid)) {
        clauses.push(`${params.userIdField}.eq.${uid}`);
      }
    }
  }
  if (params.phoneField) {
    for (const phone of params.phones) {
      if (/^[0-9+]{5,20}$/.test(phone)) {
        clauses.push(`${params.phoneField}.eq.${phone}`);
      }
    }
  }
  if (params.emailField) {
    for (const email of params.emails) {
      if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) {
        clauses.push(`${params.emailField}.ilike.${email}`);
      }
    }
  }
  return clauses.length > 0 ? clauses.join(',') : null;
}

export async function handleCustomerHistory(authHeader: string): Promise<HandlerResult> {
  try {
    if (!HAS_SERVICE_ROLE_KEY) {
      return {
        statusCode: 503,
        payload: {
          ok: false,
          serviceRoleConfigured: false,
          error: 'Service role is not configured on the server.',
        },
      };
    }

    const bearerMatch = typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(.+)$/i) : null;
    if (!bearerMatch || !bearerMatch[1]?.trim()) {
      return {
        statusCode: 401,
        payload: {
          ok: false,
          error: 'Authentication required to load customer history.',
        },
      };
    }

    const token = bearerMatch[1].trim();
    const { data: authData, error: authErr } = await supabaseAdmin.auth.getUser(token);
    if (authErr || !authData?.user) {
      return {
        statusCode: 401,
        payload: {
          ok: false,
          error: 'Session expired or invalid. Please sign in again.',
        },
      };
    }
    const authUser = authData.user;
    const authUid = normalizeTextField(authUser.id, 120) || '';
    if (await isUidTombstoned([authUid])) {
      return {
        statusCode: 401,
        payload: {
          ok: false,
          error: 'This account has been permanently deleted.',
        },
      };
    }
    const meta = (authUser.user_metadata || {}) as Record<string, unknown>;
    const verifiedEmail =
      normalizeTextField(authUser.email, 160)?.toLowerCase() ||
      normalizeTextField(meta.email, 160)?.toLowerCase() ||
      '';
    const metaPhone = normalizePhone(
      meta.normalized_phone ?? meta.phone_number ?? authUser.phone ?? '',
    );

    const [profileRes, resolvedActivity] = await Promise.all([
      authUid
        ? Promise.resolve(
            supabaseAdmin
              .from('profiles')
              .select('id, name, phone_number, email')
              .eq('id', authUid)
              .maybeSingle(),
          ).catch(() => ({ data: null, error: null }))
        : Promise.resolve({ data: null, error: null }),
      findCustomerActivityRow({
        userId: authUid,
        userPhone: metaPhone,
        userEmail: verifiedEmail,
      }),
    ]);

    const profileData =
      !profileRes.error && profileRes.data
        ? (profileRes.data as {
            id?: string | null;
            name?: string | null;
            phone_number?: string | null;
            email?: string | null;
          })
        : null;

    let activityData: ActivityWalletRow | null = resolvedActivity.row;

    const resolvedPhones = new Set<string>();
    if (metaPhone) resolvedPhones.add(metaPhone);
    const profilePhone = normalizePhone(profileData?.phone_number || '');
    if (profilePhone) resolvedPhones.add(profilePhone);
    const activityPhone = normalizePhone(activityData?.phone_number || '');
    if (activityPhone) resolvedPhones.add(activityPhone);

    const primaryPhone = metaPhone || profilePhone || activityPhone || '';
    if (!activityData && primaryPhone) {
      const retryAct = await findCustomerActivityRow({
        userId: authUid,
        userPhone: primaryPhone,
        userEmail: profileData?.email || verifiedEmail,
      });
      if (retryAct.row) {
        activityData = retryAct.row;
        const extraPhone = normalizePhone(retryAct.row.phone_number || '');
        if (extraPhone) resolvedPhones.add(extraPhone);
      }
    }

    const resolvedUserIds = new Set<string>();
    if (authUid) resolvedUserIds.add(authUid);
    if (activityData?.user_id && /^[a-zA-Z0-9_-]{2,120}$/.test(activityData.user_id.trim())) {
      resolvedUserIds.add(activityData.user_id.trim());
    }
    for (const p of resolvedPhones) {
      resolvedUserIds.add(deriveUserIdFromPhone(p));
      resolvedUserIds.add(`usr-${p}`);
    }

    const resolvedEmails = new Set<string>();
    if (verifiedEmail) resolvedEmails.add(verifiedEmail);
    if (profileData?.email && profileData.email.trim()) {
      resolvedEmails.add(profileData.email.trim().toLowerCase());
    }
    if (activityData?.email && activityData.email.trim()) {
      resolvedEmails.add(activityData.email.trim().toLowerCase());
    }

    const userIdList = Array.from(resolvedUserIds);
    const phoneList = Array.from(resolvedPhones);
    const emailList = Array.from(resolvedEmails);

    const recordOrFilter = buildVerifiedOrClauses({
      userIdField: 'user_id',
      phoneField: 'user_phone',
      emailField: 'user_email',
      userIds: userIdList,
      phones: phoneList,
      emails: emailList,
    });

    const banWarnOrFilter = buildVerifiedOrClauses({
      userIdField: 'user_id',
      phoneField: 'phone',
      emailField: 'email',
      userIds: userIdList,
      phones: phoneList,
      emails: emailList,
    });

    if (!recordOrFilter) {
      return {
        statusCode: 200,
        payload: {
          ok: true,
          serviceRoleConfigured: HAS_SERVICE_ROLE_KEY,
          orders: [],
          recharges: [],
          vipClaims: [],
          banStatus: null,
          warnings: [],
          userWalletBalance:
            typeof activityData?.wallet_balance === 'number'
              ? activityData.wallet_balance
              : undefined,
          resolvedUserIds: userIdList,
        },
      };
    }

    const [ordersRes, rechargesRes, vipClaimsRes, bansRes, warningsRes] = await Promise.all([
      supabaseAdmin
        .from('orders')
        .select('*')
        .or(recordOrFilter)
        .order('created_at', { ascending: false })
        .limit(500),
      supabaseAdmin
        .from('recharges')
        .select('*')
        .or(recordOrFilter)
        .order('created_at', { ascending: false })
        .limit(500),
      Promise.resolve(
        supabaseAdmin
          .from('vip_claims')
          .select('*')
          .or(recordOrFilter)
          .order('claimed_at', { ascending: false })
          .limit(200),
      ).catch(() => ({ data: [], error: null })),
      banWarnOrFilter
        ? Promise.resolve(
            supabaseAdmin
              .from('banned_users')
              .select('*')
              .eq('is_active', true)
              .or(banWarnOrFilter)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle(),
          ).catch(() => ({ data: null, error: null }))
        : Promise.resolve({ data: null, error: null }),
      banWarnOrFilter
        ? Promise.resolve(
            supabaseAdmin
              .from('user_warnings')
              .select('*')
              .eq('is_active', true)
              .or(banWarnOrFilter)
              .order('warning_level', { ascending: false })
              .order('created_at', { ascending: false })
              .limit(20),
          ).catch(() => ({ data: [], error: null }))
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (ordersRes.error || rechargesRes.error) {
      console.error(
        '[handleCustomerHistory] query failed:',
        ordersRes.error?.message || rechargesRes.error?.message,
      );
      return {
        statusCode: 500,
        payload: {
          ok: false,
          serviceRoleConfigured: HAS_SERVICE_ROLE_KEY,
          error: 'Failed to load customer history',
        },
      };
    }

    const rawCustomerRecharges = (rechargesRes.data || []) as DbRechargeRow[];
    const reconciledCustomerRecharges = await annotateAndReconcileApprovedRecharges(
      rawCustomerRecharges,
      { allowCredit: false },
    );

    // Re-read authoritative DB wallet balance after any auto-reconciliation credit
    let finalWalletBalance: number | undefined;
    if (reconciledCustomerRecharges.creditedAny) {
      const refreshedAct = await findCustomerActivityRow({
        userId: authUid,
        userPhone: primaryPhone,
        userEmail: profileData?.email || verifiedEmail,
      });
      if (refreshedAct.row) {
        activityData = refreshedAct.row;
      }
    }
    const rawBal = activityData?.wallet_balance;
    if (rawBal !== null && rawBal !== undefined && rawBal !== ('' as unknown)) {
      const numBal = Number(rawBal);
      if (Number.isFinite(numBal)) {
        finalWalletBalance = Math.max(0, Math.round(numBal));
      }
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        serviceRoleConfigured: HAS_SERVICE_ROLE_KEY,
        orders: ordersRes.data || [],
        recharges: reconciledCustomerRecharges.rows,
        vipClaims: !vipClaimsRes.error ? vipClaimsRes.data || [] : [],
        banStatus: !bansRes.error && bansRes.data ? bansRes.data : null,
        warnings: !warningsRes.error ? warningsRes.data || [] : [],
        userWalletBalance: finalWalletBalance,
        resolvedUserIds: userIdList,
      },
    };
  } catch (err) {
    console.error('[handleCustomerHistory] unexpected error:', err);
    return {
      statusCode: 500,
      payload: {
        ok: false,
        serviceRoleConfigured: HAS_SERVICE_ROLE_KEY,
        error: 'Customer history fetch failed',
      },
    };
  }
}

export async function handleCustomerPasswordAction(
  authHeader: string,
  rawBody: unknown,
): Promise<HandlerResult> {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<
    string,
    unknown
  >;
  const action = typeof body.action === 'string' ? body.action.trim() : '';

  if (action === 'verify_reset_target') {
    const normalizedPhone = normalizePhone(body.phone);
    const cleanEmail =
      typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (
      !/^09\d{7,10}$/.test(normalizedPhone) ||
      !/^[^\s@]+@gmail\.com$/i.test(cleanEmail) ||
      cleanEmail.length < 11
    ) {
      return {
        statusCode: 400,
        payload: {
          ok: false,
          error:
            '09 ဖြင့်စသော ဖုန်းနံပါတ်နှင့် @gmail.com အကောင့် မှန်ကန်စွာ ထည့်သွင်းပါ။',
        },
      };
    }

    if (!HAS_SERVICE_ROLE_KEY) {
      return {
        statusCode: 503,
        payload: {
          ok: false,
          serviceRoleConfigured: false,
          error: 'Service role is not configured on the server.',
        },
      };
    }

    try {
      const derivedUid = deriveUserIdFromPhone(normalizedPhone);
      const legacyUid = `usr-${normalizedPhone}`;

      const banOr = buildVerifiedOrClauses({
        userIdField: 'user_id',
        phoneField: 'phone',
        emailField: 'email',
        userIds: [derivedUid, legacyUid],
        phones: [normalizedPhone],
        emails: [cleanEmail],
      });

      if (banOr) {
        const { data: activeBan } = await supabaseAdmin
          .from('banned_users')
          .select('reason')
          .eq('is_active', true)
          .or(banOr)
          .limit(1)
          .maybeSingle();

        if (activeBan) {
          return {
            statusCode: 403,
            payload: {
              ok: false,
              error: formatAccountBannedMessage(
                typeof activeBan.reason === 'string'
                  ? activeBan.reason
                  : DEFAULT_BAN_REASON,
              ),
            },
          };
        }
      }

      const [rpcRes, profileRes, activityRes] = await Promise.all([
        Promise.resolve(
          supabaseAdmin.rpc('resolve_email_by_phone', {
            p_phone: normalizedPhone,
          }),
        ).catch(() => ({ data: null, error: null })),
        Promise.resolve(
          supabaseAdmin
            .from('profiles')
            .select('id, phone_number, email')
            .or(`phone_number.eq.${normalizedPhone},email.ilike.${cleanEmail}`)
            .limit(10),
        ).catch(() => ({ data: null, error: null })),
        Promise.resolve(
          supabaseAdmin
            .from('users_activity')
            .select('user_id, phone_number, email')
            .or(`phone_number.eq.${normalizedPhone},email.ilike.${cleanEmail}`)
            .limit(10),
        ).catch(() => ({ data: null, error: null })),
      ]);

      let matched = false;
      if (
        !rpcRes.error &&
        typeof rpcRes.data === 'string' &&
        rpcRes.data.trim().toLowerCase() === cleanEmail
      ) {
        matched = true;
      }

      if (!matched && Array.isArray(profileRes.data)) {
        matched = profileRes.data.some((row) => {
          const rPhone = normalizePhone(
            (row as { phone_number?: string | null }).phone_number || '',
          );
          const rEmail =
            typeof (row as { email?: string | null }).email === 'string'
              ? (row as { email: string }).email.trim().toLowerCase()
              : '';
          return rPhone === normalizedPhone && rEmail === cleanEmail;
        });
      }

      if (!matched && Array.isArray(activityRes.data)) {
        matched = activityRes.data.some((row) => {
          const rPhone = normalizePhone(
            (row as { phone_number?: string | null }).phone_number || '',
          );
          const rEmail =
            typeof (row as { email?: string | null }).email === 'string'
              ? (row as { email: string }).email.trim().toLowerCase()
              : '';
          return rPhone === normalizedPhone && rEmail === cleanEmail;
        });
      }

      if (!matched) {
        return {
          statusCode: 404,
          payload: {
            ok: false,
            error:
              'ထည့်သွင်းထားသော ဖုန်းနံပါတ်နှင့် Gmail အကောင့် ကိုက်ညီသော အကောင့်မတွေ့ရှိပါ။',
          },
        };
      }

      return {
        statusCode: 200,
        payload: {
          ok: true,
          matched: true,
        },
      };
    } catch (err) {
      return {
        statusCode: 500,
        payload: {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Account verification failed',
        },
      };
    }
  }

  if (action === 'sync_password_hash') {
    if (!HAS_SERVICE_ROLE_KEY) {
      return {
        statusCode: 503,
        payload: {
          ok: false,
          serviceRoleConfigured: false,
          error: 'Service role is not configured on the server.',
        },
      };
    }

    const bearerMatch =
      typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(.+)$/i) : null;
    if (!bearerMatch || !bearerMatch[1]?.trim()) {
      return {
        statusCode: 401,
        payload: {
          ok: false,
          error: 'Authentication required.',
        },
      };
    }

    const token = bearerMatch[1].trim();
    const { data: authData, error: authErr } = await supabaseAdmin.auth.getUser(token);
    if (authErr || !authData?.user) {
      return {
        statusCode: 401,
        payload: {
          ok: false,
          error: 'Session expired or invalid.',
        },
      };
    }

    const passwordHash =
      typeof body.passwordHash === 'string' ? body.passwordHash.trim() : '';
    if (
      !passwordHash.startsWith('pbkdf2_sha256$') ||
      passwordHash.length > 300
    ) {
      return {
        statusCode: 400,
        payload: {
          ok: false,
          error: 'Invalid password hash format.',
        },
      };
    }

    try {
      const authUser = authData.user;
      const meta = (authUser.user_metadata || {}) as Record<string, unknown>;
      const verifiedEmail =
        normalizeTextField(authUser.email, 160)?.toLowerCase() ||
        normalizeTextField(meta.email, 160)?.toLowerCase() ||
        '';
      const metaPhone = normalizePhone(
        meta.normalized_phone ?? meta.phone_number ?? authUser.phone ?? body.phone ?? '',
      );

      const resolved = await findCustomerActivityRow({
        userId: authUser.id,
        userPhone: metaPhone,
        userEmail: verifiedEmail,
      });

      if (resolved.row?.user_id) {
        await supabaseAdmin
          .from('users_activity')
          .update({
            password_hash: passwordHash,
            last_login_at: new Date().toISOString(),
          })
          .eq('user_id', resolved.row.user_id);
      }

      return {
        statusCode: 200,
        payload: { ok: true },
      };
    } catch (err) {
      return {
        statusCode: 500,
        payload: {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Failed to sync password hash',
        },
      };
    }
  }

  return {
    statusCode: 400,
    payload: { ok: false, error: 'Invalid password action' },
  };
}

interface TelegramPollingController {
  active: boolean;
  abortController: AbortController | null;
}

const POLLING_GLOBAL_KEY = '__yanyanTelegramPollingController';

function getPollingController(): TelegramPollingController {
  const g = globalThis as Record<string, unknown>;
  const existing = g[POLLING_GLOBAL_KEY] as TelegramPollingController | undefined;
  if (existing && typeof existing === 'object') {
    return existing;
  }
  const created: TelegramPollingController = {
    active: false,
    abortController: null,
  };
  g[POLLING_GLOBAL_KEY] = created;
  return created;
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function startTelegramPolling(): Promise<void> {
  if (
    !TELEGRAM_BOT_TOKEN ||
    !TELEGRAM_CHAT_ID ||
    TELEGRAM_USE_WEBHOOK ||
    process.env.DISABLE_TELEGRAM_POLLING === 'true'
  ) {
    return;
  }

  const ctrl = getPollingController();
  if (ctrl.active) {
    return;
  }

  ctrl.active = true;
  const abortController = new AbortController();
  ctrl.abortController = abortController;
  const { signal } = abortController;

  try {
    const webhookInfo = await telegramApi<{ url?: string }>(
      'getWebhookInfo',
      {},
      10000,
      signal,
    );
    if (signal.aborted || !ctrl.active) return;
    if (webhookInfo.ok && webhookInfo.result?.url) {
      ctrl.active = false;
      ctrl.abortController = null;
      return;
    }

    let offset = 0;
    let consecutiveConflicts = 0;

    const pollLoop = async () => {
      try {
        while (ctrl.active && !signal.aborted) {
          try {
            const res = await telegramApi<TelegramUpdate[]>(
              'getUpdates',
              {
                offset,
                timeout: 25,
                allowed_updates: ['callback_query', 'message', 'edited_message'],
              },
              35000,
              signal,
            );

            if (signal.aborted || !ctrl.active) break;

            if (res.ok && Array.isArray(res.result)) {
              consecutiveConflicts = 0;
              for (const upd of res.result) {
                offset = Math.max(offset, upd.update_id + 1);
                await handleTelegramUpdate(upd).catch((err) => {
                  console.error(
                    '[telegram/polling] handleTelegramUpdate failed:',
                    upd.update_id,
                    err instanceof Error ? err.message : err,
                  );
                });
              }
              continue;
            }

            const desc = (res.description || '').toLowerCase();
            const isConflict = res.error_code === 409 || desc.includes('conflict');

            if (isConflict) {
              consecutiveConflicts += 1;

              // Check whether another instance registered a webhook in the meantime
              const latestWebhook = await telegramApi<{ url?: string }>(
                'getWebhookInfo',
                {},
                8000,
                signal,
              );
              if (latestWebhook.ok && latestWebhook.result?.url) {
                break;
              }

              // Stop polling cleanly if another live bot instance owns getUpdates
              if (consecutiveConflicts >= 3) {
                break;
              }

              const backoffMs = consecutiveConflicts === 1 ? 5000 : 12000;
              await sleepWithAbort(backoffMs, signal);
            } else {
              consecutiveConflicts = 0;
              await sleepWithAbort(4000, signal);
            }
          } catch {
            if (signal.aborted || !ctrl.active) break;
            await sleepWithAbort(4000, signal);
          }
        }
      } finally {
        if (ctrl.abortController === abortController) {
          ctrl.active = false;
          ctrl.abortController = null;
        }
      }
    };

    void pollLoop();
  } catch {
    if (ctrl.abortController === abortController) {
      ctrl.active = false;
      ctrl.abortController = null;
    }
  }
}

export function stopTelegramPolling(): void {
  const ctrl = getPollingController();
  ctrl.active = false;
  if (ctrl.abortController) {
    ctrl.abortController.abort();
    ctrl.abortController = null;
  }
}

// ----------------------------------------------------------------------------
// REFERRAL CODE & LINK SYSTEM (Server-side authority + schema fallback)
// ----------------------------------------------------------------------------

function isMissingReferralSchemaError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache') ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the')
  );
}

function mapReferralRow(raw: Record<string, unknown>): ReferralRecord {
  const rawStatus = String(raw.status || 'pending').toLowerCase();
  const statusVal: ReferralRecord['status'] =
    rawStatus === 'credited'
      ? 'credited'
      : rawStatus === 'claimable'
        ? 'claimable'
        : 'pending';
  return {
    id: String(raw.id || ''),
    referrerId: String(raw.referrer_id ?? raw.referrerId ?? ''),
    referrerName:
      typeof (raw.referrer_name ?? raw.referrerName) === 'string'
        ? String(raw.referrer_name ?? raw.referrerName)
        : undefined,
    referrerCode:
      typeof (raw.referrer_code ?? raw.referrerCode) === 'string'
        ? String(raw.referrer_code ?? raw.referrerCode)
        : undefined,
    referredUserId: String(raw.referred_user_id ?? raw.referredUserId ?? ''),
    referredUserName:
      typeof (raw.referred_user_name ?? raw.referredUserName) === 'string'
        ? String(raw.referred_user_name ?? raw.referredUserName)
        : undefined,
    referredUserPhone:
      typeof (raw.referred_user_phone ?? raw.referredUserPhone) === 'string'
        ? String(raw.referred_user_phone ?? raw.referredUserPhone)
        : undefined,
    rewardAmount: Math.max(0, Number(raw.reward_amount ?? raw.rewardAmount) || 0),
    status: statusVal,
    qualifyingType:
      raw.qualifying_type === 'order' || raw.qualifying_type === 'recharge'
        ? raw.qualifying_type
        : raw.qualifyingType === 'order' || raw.qualifyingType === 'recharge'
          ? raw.qualifyingType
          : undefined,
    qualifyingRef:
      typeof (raw.qualifying_ref ?? raw.qualifyingRef) === 'string'
        ? String(raw.qualifying_ref ?? raw.qualifyingRef)
        : undefined,
    qualifyingAmount:
      Number(raw.qualifying_amount ?? raw.qualifyingAmount) > 0
        ? Number(raw.qualifying_amount ?? raw.qualifyingAmount)
        : undefined,
    createdAt: String(raw.created_at ?? raw.createdAt ?? new Date().toISOString()),
    qualifiedAt:
      typeof (raw.qualified_at ?? raw.qualifiedAt) === 'string'
        ? String(raw.qualified_at ?? raw.qualifiedAt)
        : undefined,
    creditedAt:
      typeof (raw.credited_at ?? raw.creditedAt) === 'string'
        ? String(raw.credited_at ?? raw.creditedAt)
        : undefined,
  };
}

async function readShopSettingsJsonServer(): Promise<{
  supportContact: Record<string, unknown>;
  giveaways: Record<string, unknown>;
  row: Record<string, unknown> | null;
}> {
  const { data } = await supabaseAdmin
    .from('shop_settings')
    .select('*')
    .eq('id', 'default')
    .maybeSingle();
  const row = (data && typeof data === 'object' ? data : null) as Record<string, unknown> | null;
  const supportContact =
    row?.support_contact && typeof row.support_contact === 'object' && !Array.isArray(row.support_contact)
      ? ({ ...(row.support_contact as Record<string, unknown>) })
      : {};
  const giveaways =
    row?.giveaways && typeof row.giveaways === 'object' && !Array.isArray(row.giveaways)
      ? ({ ...(row.giveaways as Record<string, unknown>) })
      : {};
  return { supportContact, giveaways, row };
}

async function loadReferralSettingsServer(): Promise<ReferralSettings> {
  try {
    const { supportContact, giveaways, row } = await readShopSettingsJsonServer();
    const fromGiveaways = giveaways.referralSettings;
    const fromSupport = supportContact.referralSettingsFallback;
    if (fromGiveaways && typeof fromGiveaways === 'object' && !Array.isArray(fromGiveaways)) {
      return sanitizeReferralSettings(fromGiveaways);
    }
    if (fromSupport && typeof fromSupport === 'object' && !Array.isArray(fromSupport)) {
      return sanitizeReferralSettings(fromSupport);
    }
    if (row && (row.referral_reward_mmk !== undefined || row.referral_min_order_mmk !== undefined)) {
      return sanitizeReferralSettings({
        enabled: true,
        rewardAmountMmk: row.referral_reward_mmk,
        minOrderAmountMmk: row.referral_min_order_mmk,
      });
    }
    return { ...DEFAULT_REFERRAL_SETTINGS };
  } catch {
    return { ...DEFAULT_REFERRAL_SETTINGS };
  }
}

async function saveReferralSettingsServer(
  settings: ReferralSettings,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const clean = sanitizeReferralSettings(settings);
    const { supportContact, giveaways } = await readShopSettingsJsonServer();
    const nextSupport = {
      ...supportContact,
      referralSettingsFallback: clean,
    };
    const nextGiveaways = {
      ...giveaways,
      referralSettings: clean,
    };
    const payload: Record<string, unknown> = {
      id: 'default',
      support_contact: nextSupport,
      giveaways: nextGiveaways,
      referral_reward_mmk: clean.rewardAmountMmk,
      referral_min_order_mmk: clean.minOrderAmountMmk,
    };
    let { error } = await supabaseAdmin
      .from('shop_settings')
      .upsert(payload, { onConflict: 'id' });
    if (error && isMissingReferralSchemaError(error)) {
      const retry = await supabaseAdmin
        .from('shop_settings')
        .upsert(
          {
            id: 'default',
            support_contact: nextSupport,
            giveaways: nextGiveaways,
          },
          { onConflict: 'id' },
        );
      error = retry.error;
    }
    if (error) {
      console.error('[saveReferralSettingsServer] upsert error:', error.message);
      return { ok: false, error: 'Failed to save referral settings' };
    }
    return { ok: true };
  } catch (err) {
    console.error('[saveReferralSettingsServer] unexpected error:', err);
    return { ok: false, error: 'Failed to save referral settings' };
  }
}

async function loadAllReferralsServer(): Promise<ReferralRecord[]> {
  const byId = new Map<string, ReferralRecord>();
  try {
    const { data, error } = await supabaseAdmin
      .from('referrals')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);
    if (!error && Array.isArray(data)) {
      for (const raw of data) {
        if (!raw || typeof raw !== 'object') continue;
        const mapped = mapReferralRow(raw as Record<string, unknown>);
        if (mapped.id) byId.set(mapped.id, mapped);
      }
    }
  } catch {
    // fallback below
  }
  try {
    const { supportContact } = await readShopSettingsJsonServer();
    const fallbackArr = Array.isArray(supportContact.referralsFallback)
      ? supportContact.referralsFallback
      : [];
    for (const raw of fallbackArr) {
      if (!raw || typeof raw !== 'object') continue;
      const mapped = mapReferralRow(raw as Record<string, unknown>);
      if (mapped.id && !byId.has(mapped.id)) byId.set(mapped.id, mapped);
    }
  } catch {
    // ignore
  }
  return Array.from(byId.values()).sort(
    (a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0),
  );
}

async function saveFallbackReferralRecordServer(record: ReferralRecord): Promise<{ ok: boolean; duplicate?: boolean }> {
  try {
    const { supportContact } = await readShopSettingsJsonServer();
    const existing = Array.isArray(supportContact.referralsFallback)
      ? supportContact.referralsFallback
      : [];
    const targetPhone = record.referredUserPhone ? normalizePhone(record.referredUserPhone) : '';
    const hasExistingForUser = existing.some((item) => {
      if (!item || typeof item !== 'object') return false;
      const row = item as Record<string, unknown>;
      if (row.id === record.id) return false; // allow status update of same record
      const rUid = typeof row.referredUserId === 'string' ? row.referredUserId.trim() : '';
      const rPhone = typeof row.referredUserPhone === 'string' ? normalizePhone(row.referredUserPhone) : '';
      return (
        (rUid && rUid === record.referredUserId) ||
        (Boolean(targetPhone) && Boolean(rPhone) && rPhone === targetPhone)
      );
    });
    if (hasExistingForUser && record.status === 'pending') {
      return { ok: false, duplicate: true };
    }
    const nextList = [
      record,
      ...existing.filter((item) => {
        if (!item || typeof item !== 'object') return false;
        const row = item as Record<string, unknown>;
        return row.id !== record.id;
      }),
    ].slice(0, 500);
    await supabaseAdmin
      .from('shop_settings')
      .update({
        support_contact: {
          ...supportContact,
          referralsFallback: nextList,
        },
      })
      .eq('id', 'default');
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

async function resolveReferralCodeDirectoryServer(): Promise<
  Array<{
    userId: string;
    authId?: string;
    name: string;
    phone: string;
    email: string;
    referralCode: string;
  }>
> {
  const dir = new Map<
    string,
    {
      userId: string;
      authId?: string;
      name: string;
      phone: string;
      email: string;
      referralCode: string;
    }
  >();

  try {
    const { data: profiles } = await supabaseAdmin
      .from('profiles')
      .select('id, name, phone_number, email, referral_code')
      .limit(500);
    if (Array.isArray(profiles)) {
      for (const p of profiles as Array<Record<string, unknown>>) {
        const phone = normalizePhone(String(p.phone_number || ''));
        const userId = phone ? deriveUserIdFromPhone(phone) : String(p.id || '');
        const code =
          normalizeReferralCode(p.referral_code) ||
          generateReferralCode(String(p.id || userId || phone));
        if (!code) continue;
        dir.set(code, {
          userId,
          authId: String(p.id || ''),
          name: String(p.name || 'Customer'),
          phone,
          email: String(p.email || '').trim().toLowerCase(),
          referralCode: code,
        });
      }
    }
  } catch {
    // ignore if column missing
  }

  try {
    const { data: activities } = await supabaseAdmin
      .from('users_activity')
      .select('user_id, account_name, phone_number, email, referral_code')
      .neq('user_id', GIFT_CODE_SYS_STORE_USER_ID)
      .neq('user_id', SPIN_CHANCE_SYS_STORE_USER_ID)
      .limit(500);
    if (Array.isArray(activities)) {
      for (const a of activities as Array<Record<string, unknown>>) {
        const rawUid = String(a.user_id || '');
        if (rawUid === GIFT_CODE_SYS_STORE_USER_ID || rawUid === SPIN_CHANCE_SYS_STORE_USER_ID) continue;
        const phone = normalizePhone(String(a.phone_number || ''));
        const userId = String(a.user_id || (phone ? deriveUserIdFromPhone(phone) : ''));
        const code =
          normalizeReferralCode(a.referral_code) ||
          generateReferralCode(userId || phone);
        if (!code || dir.has(code)) continue;
        dir.set(code, {
          userId,
          name: String(a.account_name || 'Customer'),
          phone,
          email: String(a.email || '').trim().toLowerCase(),
          referralCode: code,
        });
      }
    }
  } catch {
    // ignore if column missing
  }

  // Fallback without referral_code column if not migrated yet
  if (dir.size === 0) {
    try {
      const { data: activities } = await supabaseAdmin
        .from('users_activity')
        .select('user_id, account_name, phone_number, email')
        .neq('user_id', GIFT_CODE_SYS_STORE_USER_ID)
        .neq('user_id', SPIN_CHANCE_SYS_STORE_USER_ID)
        .limit(500);
      if (Array.isArray(activities)) {
        for (const a of activities as Array<Record<string, unknown>>) {
          const rawUid = String(a.user_id || '');
          if (rawUid === GIFT_CODE_SYS_STORE_USER_ID || rawUid === SPIN_CHANCE_SYS_STORE_USER_ID) continue;
          const phone = normalizePhone(String(a.phone_number || ''));
          const userId = String(a.user_id || (phone ? deriveUserIdFromPhone(phone) : ''));
          const code = generateReferralCode(userId || phone);
          if (!code || dir.has(code)) continue;
          dir.set(code, {
            userId,
            name: String(a.account_name || 'Customer'),
            phone,
            email: String(a.email || '').trim().toLowerCase(),
            referralCode: code,
          });
        }
      }
    } catch {
      // ignore
    }
  }

  return Array.from(dir.values());
}

async function ensureUserReferralCodeServer(params: {
  authUid: string;
  userId: string;
  phone: string;
  email: string;
  name: string;
  metaReferralCode?: string;
}): Promise<{ referralCode: string; referredBy?: string }> {
  const existingMetaCode = normalizeReferralCode(params.metaReferralCode);
  let referralCode = existingMetaCode;
  let referredBy = '';

  if (params.authUid) {
    try {
      const { data, error } = await supabaseAdmin
        .from('profiles')
        .select('referral_code, referred_by')
        .eq('id', params.authUid)
        .maybeSingle();
      if (!error && data) {
        const d = data as Record<string, unknown>;
        const dbCode = normalizeReferralCode(d.referral_code);
        if (dbCode) referralCode = dbCode;
        if (typeof d.referred_by === 'string' && d.referred_by.trim()) {
          referredBy = d.referred_by.trim();
        }
      }
    } catch {
      // schema column may not exist yet
    }
  }

  if (!referralCode && (params.userId || params.phone)) {
    try {
      const q = params.userId
        ? supabaseAdmin
            .from('users_activity')
            .select('referral_code, referred_by')
            .eq('user_id', params.userId)
            .maybeSingle()
        : supabaseAdmin
            .from('users_activity')
            .select('referral_code, referred_by')
            .eq('phone_number', params.phone)
            .maybeSingle();
      const { data, error } = await q;
      if (!error && data) {
        const d = data as Record<string, unknown>;
        const dbCode = normalizeReferralCode(d.referral_code);
        if (dbCode) referralCode = dbCode;
        if (!referredBy && typeof d.referred_by === 'string' && d.referred_by.trim()) {
          referredBy = d.referred_by.trim();
        }
      }
    } catch {
      // schema column may not exist yet
    }
  }

  if (!referralCode) {
    referralCode = generateReferralCode(params.userId || params.authUid || params.phone);
  }

  // Persist code best-effort to profiles, users_activity, and auth user metadata
  if (params.authUid) {
    void Promise.resolve(
      supabaseAdmin
        .from('profiles')
        .update({ referral_code: referralCode })
        .eq('id', params.authUid),
    ).catch(() => {});
  }
  if (params.userId) {
    void Promise.resolve(
      supabaseAdmin
        .from('users_activity')
        .update({ referral_code: referralCode })
        .eq('user_id', params.userId),
    ).catch(() => {});
  }
  if (HAS_SERVICE_ROLE_KEY && params.authUid && existingMetaCode !== referralCode) {
    void supabaseAdmin.auth.admin
      .getUserById(params.authUid)
      .then(({ data }) => {
        const prevMeta = (data?.user?.user_metadata || {}) as Record<string, unknown>;
        return supabaseAdmin.auth.admin.updateUserById(params.authUid, {
          user_metadata: {
            ...prevMeta,
            referral_code: referralCode,
          },
        });
      })
      .catch(() => {});
  }

  return { referralCode, referredBy: referredBy || undefined };
}

async function applyReferralCodeServer(params: {
  rawCode: string;
  authUid: string;
  userId: string;
  name: string;
  phone: string;
  email: string;
  ownReferralCode: string;
  existingReferredBy?: string;
}): Promise<{ ok: boolean; duplicate?: boolean; error?: string; referral?: ReferralRecord }> {
  const code = normalizeReferralCode(params.rawCode);
  if (!code) {
    return { ok: false, error: 'မိတ်ဆက်ကုတ် (Referral Code) ပုံစံ မမှန်ကန်ပါ။ (ဥပမာ: YY-AB12)' };
  }
  const cleanOwnCode = normalizeReferralCode(params.ownReferralCode);
  if (cleanOwnCode && code === cleanOwnCode) {
    return { ok: false, error: 'ကိုယ်တိုင်၏ မိတ်ဆက်ကုတ်ကို ပြန်လည်အသုံးပြု၍ မရပါ။' };
  }

  const cleanPhone = normalizePhone(params.phone);
  const cleanEmail = params.email.trim().toLowerCase();
  const canonicalLockKey = params.userId || params.authUid || cleanPhone || cleanEmail;
  if (!canonicalLockKey) {
    return { ok: false, error: 'အကောင့်အချက်အလက် မပြည့်စုံပါ။' };
  }
  if (inFlightReferralApplyKeys.has(canonicalLockKey)) {
    return {
      ok: false,
      duplicate: true,
      error: 'မိတ်ဆက်ကုတ်ကို အတည်ပြုနေဆဲ ဖြစ်ပါသည်။ ခဏစောင့်ပါ။',
    };
  }

  inFlightReferralApplyKeys.add(canonicalLockKey);
  try {
    // Check persistent referred_by flag first so even if referrals row is archived/missing it cannot be claimed twice
    if (params.existingReferredBy && params.existingReferredBy.trim()) {
      return {
        ok: false,
        duplicate: true,
        error: 'ဤအကောင့်သည် မိတ်ဆက်ကုတ် တစ်ကြိမ် အသုံးပြုပြီးသား ဖြစ်ပါသည်။',
      };
    }

    const candidateUserIds = new Set(
      [
        params.userId,
        params.authUid,
        cleanPhone ? deriveUserIdFromPhone(cleanPhone) : '',
        cleanPhone ? `usr-${cleanPhone}` : '',
      ].filter(Boolean),
    );

    const allReferrals = await loadAllReferralsServer();
    const alreadyClaimed = allReferrals.find((r) => {
      const rPhone = r.referredUserPhone ? normalizePhone(r.referredUserPhone) : '';
      return (
        candidateUserIds.has(r.referredUserId) ||
        (Boolean(cleanPhone) && Boolean(rPhone) && rPhone === cleanPhone)
      );
    });
    if (alreadyClaimed) {
      return {
        ok: false,
        duplicate: true,
        error: 'ဤအကောင့်သည် မိတ်ဆက်ကုတ် တစ်ကြိမ် အသုံးပြုပြီးသား ဖြစ်ပါသည်။',
      };
    }

    const directory = await resolveReferralCodeDirectoryServer();
    let referrer = directory.find((entry) => entry.referralCode === code);

    // Also check Supabase Auth users metadata if directory didn't match (covers unmigrated schemas)
    if (!referrer && HAS_SERVICE_ROLE_KEY) {
      try {
        const { data: usersList } = await supabaseAdmin.auth.admin.listUsers({ perPage: 200 });
        for (const u of usersList?.users || []) {
          const meta = (u.user_metadata || {}) as Record<string, unknown>;
          const candidateCode =
            normalizeReferralCode(meta.referral_code) ||
            generateReferralCode(
              normalizePhone(meta.normalized_phone ?? meta.phone_number ?? '')
                ? deriveUserIdFromPhone(normalizePhone(meta.normalized_phone ?? meta.phone_number ?? ''))
                : u.id,
            );
          if (candidateCode === code) {
            const phone = normalizePhone(meta.normalized_phone ?? meta.phone_number ?? u.phone ?? '');
            referrer = {
              userId: phone ? deriveUserIdFromPhone(phone) : u.id,
              authId: u.id,
              name: String(meta.name ?? meta.full_name ?? 'Customer'),
              phone,
              email: String(u.email ?? meta.email ?? '').trim().toLowerCase(),
              referralCode: code,
            };
            break;
          }
        }
      } catch {
        // ignore
      }
    }

    if (!referrer) {
      return { ok: false, error: 'ဤမိတ်ဆက်ကုတ် (Referral Code) ကို ရှာမတွေ့ပါ။' };
    }

    const referrerPhone = referrer.phone ? normalizePhone(referrer.phone) : '';
    const referrerEmail = referrer.email ? referrer.email.trim().toLowerCase() : '';
    const sameUser =
      (referrer.userId && candidateUserIds.has(referrer.userId)) ||
      (referrer.authId && params.authUid && referrer.authId === params.authUid) ||
      (referrerPhone && cleanPhone && referrerPhone === cleanPhone) ||
      (referrerEmail && cleanEmail && referrerEmail === cleanEmail);
    if (sameUser) {
      return { ok: false, error: 'ကိုယ်တိုင်၏ မိတ်ဆက်ကုတ်ကို ပြန်လည်အသုံးပြု၍ မရပါ။' };
    }

    const settings = await loadReferralSettingsServer();
    const perMemberReward = getPerMemberReferralReward(settings);
    const nowIso = new Date().toISOString();
    const record: ReferralRecord = {
      id: `ref-u-${canonicalLockKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)}`,
      referrerId: referrer.userId || referrer.authId || '',
      referrerName: referrer.name || 'Customer',
      referrerCode: referrer.referralCode,
      referredUserId: params.userId || params.authUid,
      referredUserName: params.name || 'Customer',
      referredUserPhone: cleanPhone || undefined,
      rewardAmount: Math.max(0, perMemberReward),
      status: 'pending',
      createdAt: nowIso,
    };

    let insertedInTable = false;
    try {
      const { error } = await supabaseAdmin.from('referrals').insert({
        id: record.id,
        referrer_id: record.referrerId,
        referrer_name: record.referrerName,
        referrer_code: record.referrerCode,
        referred_user_id: record.referredUserId,
        referred_user_name: record.referredUserName,
        referred_user_phone: record.referredUserPhone || null,
        reward_amount: record.rewardAmount,
        status: 'pending',
        created_at: nowIso,
      });
      if (!error) {
        insertedInTable = true;
      } else if (error.code === '23505') {
        return {
          ok: false,
          duplicate: true,
          error: 'ဤအကောင့်သည် မိတ်ဆက်ကုတ် တစ်ကြိမ် အသုံးပြုပြီးသား ဖြစ်ပါသည်။',
        };
      }
    } catch {
      // fallback below
    }

    if (!insertedInTable) {
      const fbRes = await saveFallbackReferralRecordServer(record);
      if (fbRes.duplicate) {
        return {
          ok: false,
          duplicate: true,
          error: 'ဤအကောင့်သည် မိတ်ဆက်ကုတ် တစ်ကြိမ် အသုံးပြုပြီးသား ဖြစ်ပါသည်။',
        };
      }
    }

    if (params.authUid) {
      void Promise.resolve(
        supabaseAdmin
          .from('profiles')
          .update({ referred_by: referrer.referralCode })
          .eq('id', params.authUid),
      ).catch(() => {});
    }
    if (params.userId) {
      void Promise.resolve(
        supabaseAdmin
          .from('users_activity')
          .update({ referred_by: referrer.referralCode })
          .eq('user_id', params.userId),
      ).catch(() => {});
    }

    return { ok: true, referral: record };
  } finally {
    inFlightReferralApplyKeys.delete(canonicalLockKey);
  }
}

function isReferralStatusConstraintOrColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; details?: string };
  const code = String(e.code || '');
  const msg = `${e.message || ''} ${e.details || ''}`.toLowerCase();
  return (
    code === '23514' ||
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('referrals_status_check') ||
    msg.includes('violates check constraint') ||
    msg.includes('qualified_at')
  );
}

async function loadCustomerWalletBalanceAuthoritative(params: {
  userId?: string | null;
  userPhone?: string | null;
  userEmail?: string | null;
}): Promise<number | undefined> {
  try {
    const lookup = await findCustomerActivityRow({
      userId: params.userId,
      userPhone: params.userPhone,
      userEmail: params.userEmail,
    });
    if (lookup.row && Number.isFinite(Number(lookup.row.wallet_balance))) {
      return Math.max(0, Math.round(Number(lookup.row.wallet_balance)));
    }
  } catch {
    // ignore read failure
  }
  return undefined;
}

const GIFT_CODE_SYS_STORE_USER_ID = '__sys_gift_codes_store__';
const SPIN_CHANCE_SYS_STORE_USER_ID = '__sys_spin_wheel_store__';

async function loadCustomerReferralWalletHistory(
  userIds: string | string[],
  db: SupabaseClient = supabaseAdmin,
): Promise<WalletHistoryRecord[]> {
  const idList = Array.from(
    new Set((Array.isArray(userIds) ? userIds : [userIds]).map((v) => v.trim()).filter(Boolean)),
  );
  if (idList.length === 0) return [];
  const primaryUserId = idList[0];
  const entries: WalletHistoryRecord[] = [];
  const [giftRes, refRes, spinRes] = await Promise.all([
    Promise.resolve(
      db
        .from('gift_code_redemptions')
        .select('id, user_id, code, amount_mmk, created_at')
        .in('user_id', idList)
        .order('created_at', { ascending: false })
        .limit(30),
    ).catch(() => ({ data: null, error: null })),
    Promise.resolve(
      db
        .from('referrals')
        .select('id, referrer_id, referred_user_name, reward_amount, credited_at, created_at')
        .in('referrer_id', idList)
        .eq('status', 'credited')
        .order('credited_at', { ascending: false })
        .limit(30),
    ).catch(() => ({ data: null, error: null })),
    Promise.resolve(
      db
        .from('spin_wheel_history')
        .select('id, user_id, segment_label, reward_mmk, entry_type, created_at')
        .in('user_id', idList)
        .gt('reward_mmk', 0)
        .order('created_at', { ascending: false })
        .limit(30),
    ).catch(() => ({ data: null, error: null })),
  ]);

  if (!giftRes?.error && Array.isArray(giftRes?.data)) {
    for (const row of giftRes.data as Array<Record<string, unknown>>) {
      const code = String(row.code || '').trim();
      entries.push({
        id: String(row.id || ''),
        userId: String(row.user_id || primaryUserId),
        amountMmk: Math.max(0, Math.round(Number(row.amount_mmk) || 0)),
        entryType: 'gift_code_redeem',
        description: code ? `Gift Code: ${code}` : 'Gift Code Redeemed',
        referenceId: typeof row.id === 'string' ? row.id : undefined,
        createdAt: String(row.created_at || new Date().toISOString()),
      });
    }
  } else if (giftRes?.error && isGiftCodesTablesMissing(giftRes.error)) {
    const sysRes = await loadSystemGiftCodeStore(db);
    if (!sysRes.error) {
      const idSet = new Set(idList);
      for (const rec of sysRes.store.redemptions) {
        const matchesUser =
          idSet.has(rec.userId) ||
          (Array.isArray(rec.candidateUserIds) && rec.candidateUserIds.some((cid) => idSet.has(cid)));
        if (!matchesUser) continue;
        entries.push({
          id: rec.id,
          userId: rec.userId || primaryUserId,
          amountMmk: rec.amountMmk,
          entryType: 'gift_code_redeem',
          description: rec.code ? `Gift Code: ${rec.code}` : 'Gift Code Redeemed',
          referenceId: rec.id,
          createdAt: rec.createdAt,
        });
      }
    }
  }

  if (!spinRes?.error && Array.isArray(spinRes?.data)) {
    for (const row of spinRes.data as Array<Record<string, unknown>>) {
      const amount = Math.max(0, Math.round(Number(row.reward_mmk) || 0));
      if (amount <= 0) continue;
      const segLabel = String(row.segment_label || `${amount} MMK`).trim();
      entries.push({
        id: `spin-${String(row.id || '')}`,
        userId: String(row.user_id || primaryUserId),
        amountMmk: amount,
        entryType: 'spin_wheel_win',
        description: `Spin Wheel: ${segLabel}`,
        referenceId: typeof row.id === 'string' ? row.id : undefined,
        createdAt: String(row.created_at || new Date().toISOString()),
      });
    }
  } else if (spinRes?.error && isSpinSchemaOrConstraintFallbackError(spinRes.error)) {
    const sysSpin = await loadSystemSpinStore(db);
    if (!sysSpin.error) {
      const idSet = new Set(idList);
      for (const s of sysSpin.store.spins) {
        if (!idSet.has(s.userId) || s.rewardMmk <= 0) continue;
        entries.push({
          id: `spin-${s.id}`,
          userId: s.userId,
          amountMmk: s.rewardMmk,
          entryType: 'spin_wheel_win',
          description: `Spin Wheel: ${s.segmentLabel}`,
          referenceId: s.id,
          createdAt: s.createdAt,
        });
      }
    }
  }

  if (!refRes?.error && Array.isArray(refRes?.data)) {
    for (const row of refRes.data as Array<Record<string, unknown>>) {
      const amount = Math.max(0, Math.round(Number(row.reward_amount) || 0));
      if (amount <= 0) continue;
      const friendName = String(row.referred_user_name || 'Friend').trim() || 'Friend';
      entries.push({
        id: `ref-${String(row.id || '')}`,
        userId: String(row.referrer_id || primaryUserId),
        amountMmk: amount,
        entryType: 'referral_bonus',
        description: `Referral Bonus (${friendName})`,
        referenceId: typeof row.id === 'string' ? row.id : undefined,
        createdAt: String(row.credited_at || row.created_at || new Date().toISOString()),
      });
    }
  }

  entries.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return entries.slice(0, 50);
}

async function tryCreditReferralBonusOnQualifyingActivity(params: {
  referredUserId: string;
  referredPhone: string;
  referredEmail: string;
  qualifyingType: 'order' | 'recharge';
  qualifyingRef: string;
  amountMmk: number;
}): Promise<void> {
  if (!HAS_SERVICE_ROLE_KEY) return;
  const settings = await loadReferralSettingsServer();
  if (!settings.enabled) return;
  if (params.amountMmk < settings.minOrderAmountMmk) return;

  const cleanPhone = normalizePhone(params.referredPhone);
  const candidateIds = Array.from(
    new Set(
      [
        params.referredUserId.trim(),
        cleanPhone ? deriveUserIdFromPhone(cleanPhone) : '',
        cleanPhone ? `usr-${cleanPhone}` : '',
      ].filter(Boolean),
    ),
  );
  if (candidateIds.length === 0 && !cleanPhone) return;

  const lockKey = cleanPhone || candidateIds[0];
  if (inFlightReferralCreditKeys.has(lockKey)) return;
  inFlightReferralCreditKeys.add(lockKey);

  try {
    const allReferrals = await loadAllReferralsServer();
    // Strictly one-time-per-referred-user: stop if ANY referral row for this user is already credited or claimable.
    const alreadyProcessedForUser = allReferrals.some((r) => {
      const rPhone = r.referredUserPhone ? normalizePhone(r.referredUserPhone) : '';
      const matchesUser =
        candidateIds.includes(r.referredUserId) ||
        (Boolean(cleanPhone) && Boolean(rPhone) && rPhone === cleanPhone);
      if (!matchesUser) return false;
      return r.status === 'credited' || isReferralClaimable(r, settings.minOrderAmountMmk);
    });
    if (alreadyProcessedForUser) return;

    const pending = allReferrals.find((r) => {
      if (r.status !== 'pending') return false;
      const rPhone = r.referredUserPhone ? normalizePhone(r.referredUserPhone) : '';
      return (
        candidateIds.includes(r.referredUserId) ||
        (Boolean(cleanPhone) && Boolean(rPhone) && rPhone === cleanPhone)
      );
    });
    if (!pending) return;

    // Never allow self-referral bonus even if a corrupt row existed
    if (pending.referrerId === pending.referredUserId || candidateIds.includes(pending.referrerId)) {
      return;
    }

    // Instant per-member bonus: 1 friend = claimable immediately, NO milestone wait.
    const rewardAmount = getPerMemberReferralReward(settings);
    if (rewardAmount <= 0) return;

    const nowIso = new Date().toISOString();
    const roundedQualifying = Math.round(params.amountMmk);

    let updatedInTable = false;
    let tableUnavailable = false;
    try {
      const { data, error } = await supabaseAdmin
        .from('referrals')
        .update({
          status: 'claimable',
          reward_amount: rewardAmount,
          qualifying_type: params.qualifyingType,
          qualifying_ref: params.qualifyingRef,
          qualifying_amount: roundedQualifying,
          qualified_at: nowIso,
        })
        .eq('id', pending.id)
        .eq('status', 'pending')
        .select()
        .maybeSingle();

      if (error && isMissingReferralSchemaError(error)) {
        tableUnavailable = true;
      } else if (error && isReferralStatusConstraintOrColumnError(error)) {
        // Pre-migration fallback #1: try 'claimable' without qualified_at
        const retryNoCol = await supabaseAdmin
          .from('referrals')
          .update({
            status: 'claimable',
            reward_amount: rewardAmount,
            qualifying_type: params.qualifyingType,
            qualifying_ref: params.qualifyingRef,
            qualifying_amount: roundedQualifying,
          })
          .eq('id', pending.id)
          .eq('status', 'pending')
          .select()
          .maybeSingle();

        if (!retryNoCol.error && retryNoCol.data) {
          updatedInTable = true;
        } else if (
          retryNoCol.error &&
          isReferralStatusConstraintOrColumnError(retryNoCol.error)
        ) {
          // Pre-migration fallback #2: keep status='pending' while populating qualifying fields;
          // isReferralClaimable() treats this as immediately claimable until SQL migration runs.
          const retryPendingQualified = await supabaseAdmin
            .from('referrals')
            .update({
              reward_amount: rewardAmount,
              qualifying_type: params.qualifyingType,
              qualifying_ref: params.qualifyingRef,
              qualifying_amount: roundedQualifying,
            })
            .eq('id', pending.id)
            .eq('status', 'pending')
            .select()
            .maybeSingle();
          if (!retryPendingQualified.error && retryPendingQualified.data) {
            updatedInTable = true;
          }
        }
      } else if (!error && data) {
        updatedInTable = true;
      }
    } catch {
      tableUnavailable = true;
    }

    if (tableUnavailable && !updatedInTable) {
      await saveFallbackReferralRecordServer({
        ...pending,
        status: 'claimable',
        rewardAmount,
        qualifyingType: params.qualifyingType,
        qualifyingRef: params.qualifyingRef,
        qualifyingAmount: roundedQualifying,
        qualifiedAt: nowIso,
      });
    }
  } finally {
    inFlightReferralCreditKeys.delete(lockKey);
  }
}

async function claimInstantReferralBonusesForUser(params: {
  authUid: string;
  userId: string;
  phone: string;
  email: string;
  name: string;
  ownReferralCode: string;
  targetReferralId?: string;
}): Promise<HandlerResult> {
  const claimUserLock = params.userId || params.authUid;
  if (inFlightReferralClaimKeys.has(claimUserLock)) {
    return {
      statusCode: 409,
      payload: {
        ok: false,
        duplicate: true,
        error: 'A referral bonus claim is already in progress. Please wait.',
      },
    };
  }
  inFlightReferralClaimKeys.add(claimUserLock);

  try {
    const [settings, allReferrals] = await Promise.all([
      loadReferralSettingsServer(),
      loadAllReferralsServer(),
    ]);

    const belongsToCaller = (r: ReferralRecord): boolean =>
      r.referrerId === params.userId ||
      r.referrerId === params.authUid ||
      (Boolean(r.referrerCode) && r.referrerCode === params.ownReferralCode);

    const myReferrals = allReferrals.filter(belongsToCaller);
    const targetId = params.targetReferralId?.trim() || '';
    const candidates = myReferrals.filter((r) => {
      if (targetId && r.id !== targetId) return false;
      return isReferralClaimable(r, settings.minOrderAmountMmk);
    });

    if (candidates.length === 0) {
      const [currentBalance, walletHistory] = await Promise.all([
        loadCustomerWalletBalanceAuthoritative({
          userId: params.userId,
          userPhone: params.phone || null,
          userEmail: params.email || null,
        }),
        loadCustomerReferralWalletHistory([params.userId, params.authUid]),
      ]);
      const targetAlreadyCredited =
        Boolean(targetId) &&
        myReferrals.some((r) => r.id === targetId && r.status === 'credited');
      return {
        statusCode: targetAlreadyCredited ? 409 : 400,
        payload: {
          ok: false,
          duplicate: targetAlreadyCredited,
          error: targetAlreadyCredited
            ? 'This referral bonus has already been claimed.'
            : 'No claimable referral bonuses available yet.',
          walletBalance: currentBalance,
          referrals: myReferrals,
          stats: computeReferralStats(myReferrals, settings.minOrderAmountMmk),
          walletHistory,
        },
      };
    }

    const claimedReferralIds: string[] = [];
    let claimedAmountMmk = 0;
    let latestWalletBalance: number | undefined;
    let skippedDuplicate = 0;
    let lastCreditError: string | undefined;
    const callerPhone = normalizePhone(params.phone);

    for (const rec of candidates) {
      // Anti-abuse: self-referral guard
      const recPhone = rec.referredUserPhone ? normalizePhone(rec.referredUserPhone) : '';
      const isSelf =
        rec.referrerId === rec.referredUserId ||
        rec.referredUserId === params.userId ||
        rec.referredUserId === params.authUid ||
        (Boolean(callerPhone) && Boolean(recPhone) && callerPhone === recPhone);
      if (isSelf) continue;

      const recLockKey = `claim:${rec.id}`;
      if (inFlightReferralCreditKeys.has(recLockKey)) {
        skippedDuplicate += 1;
        continue;
      }
      inFlightReferralCreditKeys.add(recLockKey);

      try {
        const rewardAmount = Math.max(
          0,
          Math.round(Number(rec.rewardAmount) || getPerMemberReferralReward(settings)),
        );
        if (rewardAmount <= 0) continue;

        const nowIso = new Date().toISOString();

        // Persistent one-time-per-referred-user check on referrals table
        let alreadyCreditedForUser = false;
        try {
          const { data: existingCredited } = await supabaseAdmin
            .from('referrals')
            .select('id')
            .eq('referred_user_id', rec.referredUserId)
            .eq('status', 'credited')
            .limit(1)
            .maybeSingle();
          if (existingCredited) alreadyCreditedForUser = true;
        } catch {
          // non-fatal lookup fallback
        }

        if (alreadyCreditedForUser) {
          skippedDuplicate += 1;
          await supabaseAdmin
            .from('referrals')
            .update({ status: 'credited', credited_at: nowIso })
            .eq('id', rec.id)
            .in('status', ['pending', 'claimable']);
          continue;
        }

        // Atomically flip status ('pending' | 'claimable') -> 'credited' BEFORE wallet credit
        let flippedInTable = false;
        let tableUnavailable = false;
        const previousStatus = rec.status;
        try {
          const { data, error } = await supabaseAdmin
            .from('referrals')
            .update({
              status: 'credited',
              reward_amount: rewardAmount,
              credited_at: nowIso,
            })
            .eq('id', rec.id)
            .in('status', ['pending', 'claimable'])
            .select()
            .maybeSingle();

          if (error && isMissingReferralSchemaError(error)) {
            tableUnavailable = true;
          } else if (!error && data) {
            flippedInTable = true;
          } else if (!error && !data) {
            // Concurrent claim already credited this referral row
            skippedDuplicate += 1;
            continue;
          } else if (error) {
            lastCreditError = error.message;
            continue;
          }
        } catch {
          tableUnavailable = true;
        }

        if (tableUnavailable) {
          // Re-check fallback state atomically before crediting
          const freshAll = await loadAllReferralsServer();
          const freshRec = freshAll.find((item) => item.id === rec.id);
          if (!freshRec || freshRec.status === 'credited') {
            skippedDuplicate += 1;
            continue;
          }
          const fbSave = await saveFallbackReferralRecordServer({
            ...freshRec,
            status: 'credited',
            rewardAmount,
            creditedAt: nowIso,
          });
          if (!fbSave.ok) {
            lastCreditError = 'Failed to update referral record.';
            continue;
          }
        }

        // Credit referrer's wallet atomically (server-authoritative delta per claimed member)
        const canonicalReferrerId = params.userId || rec.referrerId || params.authUid;
        const creditRes = await adjustUserWalletOnServer({
          userId: canonicalReferrerId,
          userPhone: params.phone || null,
          userEmail: params.email || null,
          userName: params.name || null,
          deltaMmk: rewardAmount,
        });

        if (!creditRes.ok) {
          lastCreditError = creditRes.error || 'Failed to credit wallet.';
          console.error('[referral] Failed to credit referrer wallet on claim:', rec.id, creditRes.error);
          // Roll back status so user can safely retry claiming
          if (flippedInTable) {
            await supabaseAdmin
              .from('referrals')
              .update({ status: previousStatus, credited_at: null })
              .eq('id', rec.id);
          } else if (tableUnavailable) {
            await saveFallbackReferralRecordServer({
              ...rec,
              status: previousStatus,
              creditedAt: undefined,
            });
          }
          continue;
        }

        if (typeof creditRes.newBalance === 'number') {
          latestWalletBalance = Math.max(0, Math.round(creditRes.newBalance));
        }

        claimedReferralIds.push(rec.id);
        claimedAmountMmk += rewardAmount;
      } finally {
        inFlightReferralCreditKeys.delete(recLockKey);
      }
    }

    const [updatedAll, authoritativeBalance, walletHistory] = await Promise.all([
      loadAllReferralsServer(),
      loadCustomerWalletBalanceAuthoritative({
        userId: params.userId,
        userPhone: params.phone || null,
        userEmail: params.email || null,
      }),
      loadCustomerReferralWalletHistory([params.userId, params.authUid]),
    ]);
    const updatedMine = updatedAll.filter(belongsToCaller);
    const updatedStats = computeReferralStats(updatedMine, settings.minOrderAmountMmk);
    const finalBalance =
      typeof authoritativeBalance === 'number' ? authoritativeBalance : latestWalletBalance;

    if (claimedReferralIds.length === 0) {
      return {
        statusCode: skippedDuplicate > 0 ? 409 : 500,
        payload: {
          ok: false,
          duplicate: skippedDuplicate > 0,
          error:
            skippedDuplicate > 0
              ? 'Bonus has already been claimed.'
              : lastCreditError || 'Could not claim referral bonus. Please try again.',
          walletBalance: finalBalance,
          referrals: updatedMine,
          stats: updatedStats,
          walletHistory,
        },
      };
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        claimedCount: claimedReferralIds.length,
        claimedAmountMmk,
        claimedReferralIds,
        walletBalance: finalBalance,
        referrals: updatedMine,
        stats: updatedStats,
        walletHistory,
      },
    };
  } finally {
    inFlightReferralClaimKeys.delete(claimUserLock);
  }
}

export async function handleCustomerReferral(
  authHeader: string,
  method: string,
  rawBody?: unknown,
): Promise<HandlerResult> {
  try {
    if (!HAS_SERVICE_ROLE_KEY) {
      return {
        statusCode: 503,
        payload: {
          ok: false,
          error: 'Service role is not configured on the server.',
        },
      };
    }

    const bearerMatch = typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(.+)$/i) : null;
    if (!bearerMatch || !bearerMatch[1]?.trim()) {
      return {
        statusCode: 401,
        payload: { ok: false, error: 'Authentication required.' },
      };
    }

    const { data: authData, error: authErr } = await supabaseAdmin.auth.getUser(
      bearerMatch[1].trim(),
    );
    if (authErr || !authData?.user) {
      return {
        statusCode: 401,
        payload: { ok: false, error: 'Session expired or invalid.' },
      };
    }

    const authUser = authData.user;
    const authUid = normalizeTextField(authUser.id, 120) || '';
    const meta = (authUser.user_metadata || {}) as Record<string, unknown>;
    const email =
      normalizeTextField(authUser.email, 160)?.toLowerCase() ||
      normalizeTextField(meta.email, 160)?.toLowerCase() ||
      '';
    const phone = normalizePhone(
      meta.normalized_phone ?? meta.phone_number ?? authUser.phone ?? '',
    );
    const name =
      normalizeTextField(meta.name ?? meta.full_name, 100) ||
      (email ? email.split('@')[0] : 'Customer');
    const userId = phone ? deriveUserIdFromPhone(phone) : authUid;

    const ensured = await ensureUserReferralCodeServer({
      authUid,
      userId,
      phone,
      email,
      name,
      metaReferralCode:
        typeof meta.referral_code === 'string' ? meta.referral_code : undefined,
    });

    if (method === 'POST') {
      const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<
        string,
        unknown
      >;
      const action = normalizeTextField(body.action, 40) || '';
      if (action === 'apply') {
        const rawCode = typeof body.referralCode === 'string' ? body.referralCode : '';
        const applyRes = await applyReferralCodeServer({
          rawCode,
          authUid,
          userId,
          name,
          phone,
          email,
          ownReferralCode: ensured.referralCode,
          existingReferredBy: ensured.referredBy,
        });
        if (!applyRes.ok) {
          return {
            statusCode: applyRes.duplicate ? 409 : 400,
            payload: {
              ok: false,
              duplicate: Boolean(applyRes.duplicate),
              error: applyRes.error || 'Referral code invalid.',
            },
          };
        }
        return {
          statusCode: 200,
          payload: {
            ok: true,
            referral: applyRes.referral,
            referralCode: ensured.referralCode,
            referredBy: applyRes.referral?.referrerCode,
          },
        };
      }

      if (action === 'claim') {
        const targetReferralId = normalizeTextField(body.referralId, 120) || undefined;
        return claimInstantReferralBonusesForUser({
          authUid,
          userId,
          phone,
          email,
          name,
          ownReferralCode: ensured.referralCode,
          targetReferralId,
        });
      }

      return {
        statusCode: 400,
        payload: { ok: false, error: 'Unsupported referral action.' },
      };
    }

    const [settings, allReferrals, walletHistory] = await Promise.all([
      loadReferralSettingsServer(),
      loadAllReferralsServer(),
      loadCustomerReferralWalletHistory([userId, authUid]),
    ]);

    const myReferrals = allReferrals.filter(
      (r) =>
        r.referrerId === userId ||
        r.referrerId === authUid ||
        (r.referrerCode && r.referrerCode === ensured.referralCode),
    );
    const asReferred = allReferrals.find(
      (r) =>
        r.referredUserId === userId ||
        r.referredUserId === authUid ||
        (phone && r.referredUserPhone === phone),
    );

    return {
      statusCode: 200,
      payload: {
        ok: true,
        referralCode: ensured.referralCode,
        referredBy: ensured.referredBy || asReferred?.referrerCode || null,
        settings,
        referrals: myReferrals,
        stats: computeReferralStats(myReferrals, settings.minOrderAmountMmk),
        walletHistory,
      },
    };
  } catch (err) {
    console.error('[handleCustomerReferral] unexpected error:', err);
    return {
      statusCode: 500,
      payload: {
        ok: false,
        error: 'Referral request failed',
      },
    };
  }
}

// ---------------------------------------------------------------------------
// Server-Authoritative Mini-Games Ticket & Session Arcade API
// Exact pricing: 350 MMK/ticket (1 = 350 MMK, 5 = 1,750 MMK, 10 = 3,500 MMK)
// Exact universal reward tiers: <1000 => 0, >=1000 => 100, >=5000 => 500, >=10000 => 1000 MMK (HARD MAX = 1000 MMK per play)
// Unlimited plays: no daily play cap, no daily reward cap, no per-game cap
// ---------------------------------------------------------------------------

interface FallbackPurchaseRecord {
  id: string;
  userId: string;
  packId: TicketPackId;
  ticketsAdded: number;
  costMmk: number;
  previousWallet: number;
  newWallet: number;
  previousTickets: number;
  newTickets: number;
  createdAt: string;
}

interface FallbackGameSessionRecord {
  id: string;
  userId: string;
  gameId: MiniGameId;
  ticketCost: number;
  status: 'active' | 'completed';
  score: number | null;
  rewardTier: GameRewardTier | null;
  rewardMmk: number;
  startedAt: string;
  completedAt: string | null;
  createdAt: string;
}

interface FallbackArcadeState {
  tickets: Record<string, number>;
  purchases: Record<string, FallbackPurchaseRecord>;
  sessions: Record<string, FallbackGameSessionRecord>;
}

let arcadeFallbackQueue: Promise<unknown> = Promise.resolve();

function withArcadeFallbackLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = arcadeFallbackQueue.then(fn, fn);
  arcadeFallbackQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function isMissingArcadeRelationError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; details?: string };
  const code = String(e.code || '').toUpperCase();
  const msg = `${e.message || ''} ${e.details || ''}`.toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

async function resolveAuthenticatedArcadeUser(authHeader: string): Promise<
  | {
      ok: true;
      authUid: string;
      resolvedUserId: string;
      candidateUserIds: string[];
      resolvedPhone: string;
      resolvedEmail: string;
      resolvedName: string;
      hasActivityRow: boolean;
      walletBalance: number;
    }
  | { ok: false; statusCode: number; error: string }
> {
  const bearerMatch = (authHeader || '').match(/^Bearer\s+(.+)$/i);
  if (!bearerMatch) {
    return {
      ok: false,
      statusCode: 401,
      error: 'Games Hub တွင် ကစားရန် အကောင့်အရင် ဝင်ရောက်ပေးပါ။',
    };
  }

  const token = bearerMatch[1].trim();
  const { data: authData, error: authErr } = await supabaseAdmin.auth.getUser(token);
  if (authErr || !authData?.user) {
    return {
      ok: false,
      statusCode: 401,
      error: 'Session သက်တမ်းကုန်ဆုံးနေပါသည်။ အကောင့်ပြန်ဝင်ပေးပါ။',
    };
  }

  const authUid = authData.user.id;
  if (await isUidTombstoned([authUid])) {
    return {
      ok: false,
      statusCode: 401,
      error: 'This account has been permanently deleted.',
    };
  }
  const meta = (authData.user.user_metadata || {}) as Record<string, unknown>;
  const verifiedEmail =
    normalizeTextField(authData.user.email, 160)?.toLowerCase() ||
    normalizeTextField(meta.email, 160)?.toLowerCase() ||
    '';

  const profileRes = await Promise.resolve(
    supabaseAdmin
      .from('profiles')
      .select('name, phone_number, email')
      .eq('id', authUid)
      .maybeSingle(),
  ).catch(() => ({ data: null, error: null }));
  const profileRow = (profileRes?.data || null) as {
    name?: string | null;
    phone_number?: string | null;
    email?: string | null;
  } | null;

  const resolvedPhone = normalizePhone(
    profileRow?.phone_number ??
      meta.normalized_phone ??
      meta.phone_number ??
      meta.phone ??
      authData.user.phone ??
      '',
  );
  const resolvedEmail = (
    verifiedEmail ||
    profileRow?.email ||
    ''
  )
    .trim()
    .toLowerCase();
  const fallbackUserId = resolvedPhone ? deriveUserIdFromPhone(resolvedPhone) : authUid;

  const actLookup = await findCustomerActivityRow({
    userId: fallbackUserId,
    userPhone: resolvedPhone,
    userEmail: resolvedEmail,
  });

  const canonicalUserId = actLookup.row?.user_id || fallbackUserId;
  const candidateUserIds = Array.from(
    new Set(
      [
        canonicalUserId,
        fallbackUserId,
        authUid,
        ...(resolvedPhone ? [deriveUserIdFromPhone(resolvedPhone), `usr-${resolvedPhone}`] : []),
      ].filter(Boolean),
    ),
  );
  const resolvedName =
    normalizeTextField(actLookup.row?.account_name, 100) ||
    normalizeTextField(profileRow?.name, 100) ||
    normalizeTextField(meta.name ?? meta.full_name, 100) ||
    (resolvedEmail ? resolvedEmail.split('@')[0] : '') ||
    resolvedPhone ||
    'Customer';
  const walletBalance = actLookup.row
    ? Math.max(0, Math.round(Number(actLookup.row.wallet_balance) || 0))
    : 0;

  return {
    ok: true,
    authUid,
    resolvedUserId: canonicalUserId,
    candidateUserIds,
    resolvedPhone,
    resolvedEmail,
    resolvedName,
    hasActivityRow: Boolean(actLookup.row),
    walletBalance,
  };
}

async function readShopGamesHubSettingsFromDb(db: SupabaseClient = supabaseAdmin) {
  try {
    const { data } = await db
      .from('shop_settings')
      .select('support_contact, giveaways')
      .eq('id', 'default')
      .maybeSingle();
    const sc =
      data?.support_contact && typeof data.support_contact === 'object' && !Array.isArray(data.support_contact)
        ? (data.support_contact as Record<string, unknown>)
        : {};
    const giveaways =
      data?.giveaways && typeof data.giveaways === 'object' && !Array.isArray(data.giveaways)
        ? (data.giveaways as Record<string, unknown>)
        : {};
    const rawGamesHub =
      sc.gamesHubSettingsFallback && typeof sc.gamesHubSettingsFallback === 'object'
        ? sc.gamesHubSettingsFallback
        : giveaways.gamesHubSettings && typeof giveaways.gamesHubSettings === 'object'
          ? giveaways.gamesHubSettings
          : sc.gamesHubFallback;
    return sanitizeGamesHubSettings(rawGamesHub);
  } catch {
    return sanitizeGamesHubSettings();
  }
}

async function readShopSpinWheelSettingsFromDb(
  db: SupabaseClient = supabaseAdmin,
): Promise<SpinWheelSettings> {
  try {
    let data: Record<string, unknown> | null = null;
    let hasSpinWheelColumn = true;
    const primaryRes = await db
      .from('shop_settings')
      .select('spin_wheel, support_contact')
      .eq('id', 'default')
      .maybeSingle();

    if (primaryRes.error) {
      hasSpinWheelColumn = false;
      const fallbackRes = await db
        .from('shop_settings')
        .select('support_contact')
        .eq('id', 'default')
        .maybeSingle();
      data = (fallbackRes.data as Record<string, unknown> | null) ?? null;
    } else {
      data = (primaryRes.data as Record<string, unknown> | null) ?? null;
    }

    const sc =
      data?.support_contact &&
      typeof data.support_contact === 'object' &&
      !Array.isArray(data.support_contact)
        ? { ...(data.support_contact as Record<string, unknown>) }
        : {};

    const rawSpin = data?.spin_wheel;
    const hasRawSpin = Boolean(
      rawSpin &&
        typeof rawSpin === 'object' &&
        !Array.isArray(rawSpin) &&
        Object.keys(rawSpin as Record<string, unknown>).length > 0,
    );
    const rawFallback = sc.spinWheelFallback;
    const hasRawFallback = Boolean(
      rawFallback &&
        typeof rawFallback === 'object' &&
        !Array.isArray(rawFallback) &&
        Object.keys(rawFallback as Record<string, unknown>).length > 0,
    );

    const sourceRaw = hasRawSpin ? rawSpin : hasRawFallback ? rawFallback : null;
    const resolved = resolveSpinWheelSettings(sourceRaw ?? DEFAULT_SPIN_WHEEL_SETTINGS);

    // One-time auto-migration persistence: if the DB holds an unversioned or legacy (< v2)
    // spin_wheel config, persist the upgraded v2 defaults once so DB & client stay in sync.
    // Re-check before writing so a concurrent v2 admin edit is never overwritten.
    if (
      data &&
      ((hasSpinWheelColumn && needsLuckySpinSchemaUpgrade(rawSpin)) ||
        (hasRawFallback && needsLuckySpinSchemaUpgrade(rawFallback)))
    ) {
      try {
        const freshRes = await db
          .from('shop_settings')
          .select(hasSpinWheelColumn ? 'spin_wheel, support_contact' : 'support_contact')
          .eq('id', 'default')
          .maybeSingle();
        const freshData = (freshRes.data as Record<string, unknown> | null) ?? data;
        const freshSpin = freshData?.spin_wheel;
        const freshSc =
          freshData?.support_contact &&
          typeof freshData.support_contact === 'object' &&
          !Array.isArray(freshData.support_contact)
            ? { ...(freshData.support_contact as Record<string, unknown>) }
            : {};

        const shouldUpdateSpinCol =
          hasSpinWheelColumn && needsLuckySpinSchemaUpgrade(freshSpin);
        const shouldUpdateFallback =
          Boolean(freshSc.spinWheelFallback) &&
          needsLuckySpinSchemaUpgrade(freshSc.spinWheelFallback);

        if (shouldUpdateSpinCol || shouldUpdateFallback) {
          const patch: Record<string, unknown> = {};
          const upgradedToSave: SpinWheelSettings = {
            ...resolveSpinWheelSettings(
              shouldUpdateSpinCol ? freshSpin : freshSc.spinWheelFallback,
            ),
            schemaVersion: LUCKY_SPIN_SCHEMA_VERSION,
            guaranteedSegmentId: null,
          };
          if (shouldUpdateSpinCol) {
            patch.spin_wheel = upgradedToSave;
          }
          if (shouldUpdateFallback || !hasSpinWheelColumn) {
            patch.support_contact = {
              ...freshSc,
              spinWheelFallback: upgradedToSave,
            };
          }
          await db.from('shop_settings').update(patch).eq('id', 'default');
          return upgradedToSave;
        }
        if (hasSpinWheelColumn && freshSpin && !needsLuckySpinSchemaUpgrade(freshSpin)) {
          return resolveSpinWheelSettings(freshSpin);
        }
      } catch {
        // Non-fatal: still return upgraded v2 settings in memory
      }
    }

    return resolved;
  } catch {
    return resolveSpinWheelSettings(DEFAULT_SPIN_WHEEL_SETTINGS);
  }
}

async function readFallbackArcadeState(db: SupabaseClient = supabaseAdmin): Promise<{
  supportContact: Record<string, unknown>;
  state: FallbackArcadeState;
}> {
  const { data, error } = await db
    .from('shop_settings')
    .select('support_contact')
    .eq('id', 'default')
    .maybeSingle();
  if (error) {
    throw new Error(error.message || 'Could not load server arcade state');
  }
  const supportContact =
    data?.support_contact && typeof data.support_contact === 'object'
      ? { ...(data.support_contact as Record<string, unknown>) }
      : {};
  const raw =
    supportContact.arcadeStateFallback &&
    typeof supportContact.arcadeStateFallback === 'object'
      ? (supportContact.arcadeStateFallback as Partial<FallbackArcadeState>)
      : {};
  return {
    supportContact,
    state: {
      tickets: raw.tickets && typeof raw.tickets === 'object' ? { ...raw.tickets } : {},
      purchases: raw.purchases && typeof raw.purchases === 'object' ? { ...raw.purchases } : {},
      sessions: raw.sessions && typeof raw.sessions === 'object' ? { ...raw.sessions } : {},
    },
  };
}

async function writeFallbackArcadeState(
  supportContact: Record<string, unknown>,
  state: FallbackArcadeState,
  db: SupabaseClient = supabaseAdmin,
): Promise<void> {
  // Keep recent 150 sessions and 150 purchases per server fallback snapshot to prevent bloat
  const sessionEntries = Object.entries(state.sessions)
    .sort((a, b) => (b[1].createdAt || '').localeCompare(a[1].createdAt || ''))
    .slice(0, 200);
  const purchaseEntries = Object.entries(state.purchases)
    .sort((a, b) => (b[1].createdAt || '').localeCompare(a[1].createdAt || ''))
    .slice(0, 200);

  const trimmedState: FallbackArcadeState = {
    tickets: state.tickets,
    purchases: Object.fromEntries(purchaseEntries),
    sessions: Object.fromEntries(sessionEntries),
  };

  const nextSupport = {
    ...supportContact,
    arcadeStateFallback: trimmedState,
  };

  const { error } = await db
    .from('shop_settings')
    .update({ support_contact: nextSupport })
    .eq('id', 'default');
  if (error) {
    throw new Error(error.message || 'Could not persist server arcade state');
  }
}

function mapSessionRow(row: {
  id: string;
  game_id: string;
  status: string;
  score: number | null;
  reward_tier: string | null;
  reward_mmk: number;
  started_at: string;
  completed_at: string | null;
}): GameSessionSummary {
  return {
    id: row.id,
    gameId: row.game_id as MiniGameId,
    status: row.status === 'completed' ? 'completed' : 'active',
    score: row.score === null || row.score === undefined ? null : Number(row.score),
    rewardTier: (row.reward_tier as GameRewardTier | null) || null,
    rewardMmk: Math.min(MAX_GAME_REWARD_MMK, Math.max(0, Math.round(Number(row.reward_mmk) || 0))),
    startedAt: row.started_at,
    completedAt: row.completed_at,
  };
}

async function getTicketBalanceForUser(
  userId: string,
  db: SupabaseClient = supabaseAdmin,
): Promise<{
  ticketBalance: number;
  schemaNeedsMigration: boolean;
}> {
  const { data, error } = await db
    .from('user_game_tickets')
    .select('ticket_balance')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    if (isMissingArcadeRelationError(error)) {
      const { state } = await readFallbackArcadeState(db);
      return {
        ticketBalance: Math.max(0, Math.floor(Number(state.tickets[userId]) || 0)),
        schemaNeedsMigration: true,
      };
    }
    throw new Error(error.message || 'Could not read ticket balance');
  }

  return {
    ticketBalance: Math.max(0, Math.floor(Number(data?.ticket_balance) || 0)),
    schemaNeedsMigration: false,
  };
}

async function adjustUserTicketBalanceAtomic(
  userId: string,
  delta: number,
  db: SupabaseClient = supabaseAdmin,
): Promise<{
  ok: true;
  previousTickets: number;
  newTickets: number;
  schemaNeedsMigration: false;
} | {
  ok: false;
  error: string;
  ticketBalance: number;
  schemaNeedsMigration?: boolean;
}> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const readRes = await db
      .from('user_game_tickets')
      .select('ticket_balance')
      .eq('user_id', userId)
      .maybeSingle();

    if (readRes.error) {
      if (isMissingArcadeRelationError(readRes.error)) {
        return {
          ok: false,
          error: 'SCHEMA_MISSING',
          ticketBalance: 0,
          schemaNeedsMigration: true,
        };
      }
      return {
        ok: false,
        error: readRes.error.message || 'Could not load ticket balance',
        ticketBalance: 0,
      };
    }

    if (!readRes.data) {
      if (delta < 0) {
        return {
          ok: false,
          error: 'Ticket လက်ကျန် မရှိသေးပါ။ Ticket အရင်ဝယ်ယူပေးပါ။',
          ticketBalance: 0,
        };
      }
      const insertRes = await db
        .from('user_game_tickets')
        .insert({
          user_id: userId,
          ticket_balance: delta,
          updated_at: new Date().toISOString(),
        })
        .select('ticket_balance')
        .maybeSingle();

      if (!insertRes.error && insertRes.data) {
        return {
          ok: true,
          previousTickets: 0,
          newTickets: Math.max(0, Math.floor(Number(insertRes.data.ticket_balance) || delta)),
          schemaNeedsMigration: false,
        };
      }
      // Race on initial insert — retry loop
      continue;
    }

    const prev = Math.max(0, Math.floor(Number(readRes.data.ticket_balance) || 0));
    const next = prev + delta;
    if (next < 0) {
      return {
        ok: false,
        error: 'Ticket လက်ကျန် မလုံလောက်ပါ။ Ticket အရင်ဝယ်ယူပေးပါ။',
        ticketBalance: prev,
      };
    }

    const updRes = await db
      .from('user_game_tickets')
      .update({
        ticket_balance: next,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .eq('ticket_balance', prev)
      .select('ticket_balance')
      .maybeSingle();

    if (updRes.error) {
      return {
        ok: false,
        error: updRes.error.message || 'Ticket update failed',
        ticketBalance: prev,
      };
    }

    if (updRes.data) {
      return {
        ok: true,
        previousTickets: prev,
        newTickets: Math.max(0, Math.floor(Number(updRes.data.ticket_balance) || next)),
        schemaNeedsMigration: false,
      };
    }
    // CAS conflict — retry
  }

  return {
    ok: false,
    error: 'Concurrent ticket update conflict. Please try again.',
    ticketBalance: 0,
  };
}

async function adjustUserTicketUnified(params: {
  userId: string;
  delta: number;
  db?: SupabaseClient;
}): Promise<{
  ok: true;
  previousTickets: number;
  newTickets: number;
} | {
  ok: false;
  error: string;
  ticketBalance: number;
}> {
  const db = params.db ?? supabaseAdmin;
  const nativeRes = await adjustUserTicketBalanceAtomic(params.userId, params.delta, db);
  if (nativeRes.ok) {
    return {
      ok: true,
      previousTickets: nativeRes.previousTickets,
      newTickets: nativeRes.newTickets,
    };
  }
  if (!nativeRes.schemaNeedsMigration) {
    return {
      ok: false,
      error: nativeRes.error,
      ticketBalance: nativeRes.ticketBalance,
    };
  }

  return withArcadeFallbackLock(async () => {
    const { supportContact, state } = await readFallbackArcadeState(db);
    const prev = Math.max(0, Math.floor(Number(state.tickets[params.userId]) || 0));
    const next = prev + params.delta;
    if (next < 0) {
      return {
        ok: false as const,
        error: 'Ticket လက်ကျန် မလုံလောက်ပါ။ Ticket အရင်ဝယ်ယူပေးပါ။',
        ticketBalance: prev,
      };
    }
    state.tickets[params.userId] = next;
    await writeFallbackArcadeState(supportContact, state, db);
    return {
      ok: true as const,
      previousTickets: prev,
      newTickets: next,
    };
  });
}

// =============================================================================
// SPIN WHEEL & SPIN CHANCES (SERVER-AUTHORITATIVE + ZERO-MIGRATION FALLBACK)
// =============================================================================

interface LuckySpinDailyUserEntry {
  used: number;
  bonusGranted: number;
  resetAt?: string | null;
  lastAt?: string | null;
}

interface GrantedRechargeSpinEntry {
  userId: string;
  dateKey: string;
  amountMmk: number;
  grantedAt: string;
}

interface SystemSpinStorePayload {
  _kind: 'sys_spin_wheel_v1';
  v: 1;
  chances: Record<string, number>;
  spins: HubSpinHistoryRecord[];
  grants: SpinChanceGrantRecord[];
  processedGrantRequestIds: Record<string, string>;
  dailyUsage: Record<string, Record<string, LuckySpinDailyUserEntry>>;
  grantedRecharges: Record<string, GrantedRechargeSpinEntry>;
}

const VALID_SPIN_ENTRY_TYPES = new Set<HubSpinEntryType>([
  'lucky_spin',
  'recharge_spin',
  'admin_spin',
  'spin_chance',
  'ticket',
]);

function normalizeSpinEntryType(raw: unknown): HubSpinEntryType {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return VALID_SPIN_ENTRY_TYPES.has(s as HubSpinEntryType)
    ? (s as HubSpinEntryType)
    : 'lucky_spin';
}

function createEmptySystemSpinStore(): SystemSpinStorePayload {
  return {
    _kind: 'sys_spin_wheel_v1',
    v: 1,
    chances: {},
    spins: [],
    grants: [],
    processedGrantRequestIds: {},
    dailyUsage: {},
    grantedRecharges: {},
  };
}

function isMissingSpinRelationError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache') ||
    msg.includes('could not find')
  );
}

function isSpinSchemaOrConstraintFallbackError(
  err: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!err) return false;
  if (isMissingSpinRelationError(err)) return true;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '23514' ||
    msg.includes('violates check constraint') ||
    msg.includes('check constraint')
  );
}

function withSpinUserLock<T>(userId: string, task: () => Promise<T>): Promise<T> {
  const prev = spinUserMutexQueue.get(userId) || Promise.resolve();
  let release!: () => void;
  const nextBarrier = new Promise<void>((res) => {
    release = res;
  });
  const chained = prev.then(() => nextBarrier);
  spinUserMutexQueue.set(userId, chained);

  return prev.then(
    async () => {
      try {
        return await task();
      } finally {
        release();
        if (spinUserMutexQueue.get(userId) === chained) {
          spinUserMutexQueue.delete(userId);
        }
      }
    },
    async () => {
      try {
        return await task();
      } finally {
        release();
        if (spinUserMutexQueue.get(userId) === chained) {
          spinUserMutexQueue.delete(userId);
        }
      }
    },
  );
}

function checkSpinWheelRateLimit(userId: string): { allowed: boolean; error?: string } {
  const now = Date.now();
  const entry = spinUserRateLimitMap.get(userId);
  if (!entry) {
    spinUserRateLimitMap.set(userId, { windowStartMs: now, count: 1, lastSpinMs: now });
    return { allowed: true };
  }
  if (now - entry.lastSpinMs < 550) {
    return {
      allowed: false,
      error: 'Spin Wheel ကို ခဏစောင့်ပြီးမှ ထပ်လှည့်ပါ။',
    };
  }
  if (now - entry.windowStartMs > 60_000) {
    spinUserRateLimitMap.set(userId, { windowStartMs: now, count: 1, lastSpinMs: now });
    return { allowed: true };
  }
  if (entry.count >= 35) {
    return {
      allowed: false,
      error: 'တစ်မိနစ်အတွင်း Spin အကြိမ်ရေ ကန့်သတ်ချက် ပြည့်သွားပါသည်။ ခဏစောင့်ပါ။',
    };
  }
  entry.count += 1;
  entry.lastSpinMs = now;
  return { allowed: true };
}

function parseSystemSpinStore(raw: unknown): SystemSpinStorePayload {
  if (typeof raw !== 'string' || !raw.trim().startsWith('{')) {
    return createEmptySystemSpinStore();
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || parsed._kind !== 'sys_spin_wheel_v1') {
      return createEmptySystemSpinStore();
    }
    const chances: Record<string, number> = {};
    if (parsed.chances && typeof parsed.chances === 'object' && !Array.isArray(parsed.chances)) {
      for (const [uid, val] of Object.entries(parsed.chances as Record<string, unknown>)) {
        const cleanUid = uid.trim();
        if (!cleanUid) continue;
        const n = Math.max(0, Math.floor(Number(val) || 0));
        if (n > 0) chances[cleanUid] = n;
      }
    }
    const spins: HubSpinHistoryRecord[] = [];
    if (Array.isArray(parsed.spins)) {
      for (const s of parsed.spins) {
        if (!s || typeof s !== 'object') continue;
        const o = s as Record<string, unknown>;
        const id = String(o.id || '').trim();
        const userId = String(o.userId || '').trim();
        if (!id || !userId) continue;
        spins.push({
          id,
          userId,
          userName: typeof o.userName === 'string' ? o.userName : null,
          userPhone: typeof o.userPhone === 'string' ? o.userPhone : null,
          userEmail: typeof o.userEmail === 'string' ? o.userEmail : null,
          entryType: normalizeSpinEntryType(o.entryType),
          entryCost: Math.max(0, Math.floor(Number(o.entryCost) || 0)),
          segmentId: String(o.segmentId || 'spin-seg-100'),
          segmentLabel: String(o.segmentLabel || '100 MMK'),
          prizeType:
            o.prizeType === 'wallet' || o.prizeType === 'ticket' || o.prizeType === 'spin_chance'
              ? (o.prizeType as HubSpinPrizeType)
              : 'none',
          rewardMmk: Math.min(10_000_000, Math.max(0, Math.round(Number(o.rewardMmk) || 0))),
          ticketsAwarded: Math.max(0, Math.floor(Number(o.ticketsAwarded) || 0)),
          chancesAwarded: Math.max(0, Math.floor(Number(o.chancesAwarded) || 0)),
          previousWallet: Math.max(0, Math.round(Number(o.previousWallet) || 0)),
          newWallet: Math.max(0, Math.round(Number(o.newWallet) || 0)),
          previousTickets: Math.max(0, Math.floor(Number(o.previousTickets) || 0)),
          newTickets: Math.max(0, Math.floor(Number(o.newTickets) || 0)),
          previousChances: Math.max(0, Math.floor(Number(o.previousChances) || 0)),
          newChances: Math.max(0, Math.floor(Number(o.newChances) || 0)),
          requestId: typeof o.requestId === 'string' && o.requestId ? o.requestId : null,
          createdAt: String(o.createdAt || new Date().toISOString()),
        });
      }
    }
    const grants: SpinChanceGrantRecord[] = [];
    if (Array.isArray(parsed.grants)) {
      for (const g of parsed.grants) {
        if (!g || typeof g !== 'object') continue;
        const o = g as Record<string, unknown>;
        const id = String(o.id || '').trim();
        const targetUserId = String(o.targetUserId || '').trim();
        if (!id || !targetUserId) continue;
        grants.push({
          id,
          targetUserId,
          targetName: typeof o.targetName === 'string' ? o.targetName : null,
          targetPhone: typeof o.targetPhone === 'string' ? o.targetPhone : null,
          targetEmail: typeof o.targetEmail === 'string' ? o.targetEmail : null,
          delta: Math.round(Number(o.delta) || 0),
          balanceBefore: Math.max(0, Math.floor(Number(o.balanceBefore) || 0)),
          balanceAfter: Math.max(0, Math.floor(Number(o.balanceAfter) || 0)),
          reason: typeof o.reason === 'string' ? o.reason : null,
          grantedBy: String(o.grantedBy || 'admin'),
          requestId: typeof o.requestId === 'string' && o.requestId ? o.requestId : null,
          createdAt: String(o.createdAt || new Date().toISOString()),
        });
      }
    }
    const processedGrantRequestIds: Record<string, string> = {};
    if (
      parsed.processedGrantRequestIds &&
      typeof parsed.processedGrantRequestIds === 'object' &&
      !Array.isArray(parsed.processedGrantRequestIds)
    ) {
      for (const [reqId, grantId] of Object.entries(
        parsed.processedGrantRequestIds as Record<string, unknown>,
      )) {
        if (typeof grantId === 'string' && reqId.trim() && grantId.trim()) {
          processedGrantRequestIds[reqId.trim()] = grantId.trim();
        }
      }
    }
    const dailyUsage: Record<string, Record<string, LuckySpinDailyUserEntry>> = {};
    if (parsed.dailyUsage && typeof parsed.dailyUsage === 'object' && !Array.isArray(parsed.dailyUsage)) {
      for (const [dayKey, dayUsers] of Object.entries(parsed.dailyUsage as Record<string, unknown>)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) continue;
        if (!dayUsers || typeof dayUsers !== 'object' || Array.isArray(dayUsers)) continue;
        const usersMap: Record<string, LuckySpinDailyUserEntry> = {};
        for (const [uid, rawEntry] of Object.entries(dayUsers as Record<string, unknown>)) {
          const cleanUid = uid.trim();
          if (!cleanUid || !rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue;
          const e = rawEntry as Record<string, unknown>;
          usersMap[cleanUid] = {
            used: Math.max(0, Math.floor(Number(e.used) || 0)),
            bonusGranted: Math.max(0, Math.floor(Number(e.bonusGranted) || 0)),
            resetAt: typeof e.resetAt === 'string' && e.resetAt ? e.resetAt : null,
            lastAt: typeof e.lastAt === 'string' && e.lastAt ? e.lastAt : null,
          };
        }
        if (Object.keys(usersMap).length > 0) {
          dailyUsage[dayKey] = usersMap;
        }
      }
    }
    const grantedRecharges: Record<string, GrantedRechargeSpinEntry> = {};
    if (
      parsed.grantedRecharges &&
      typeof parsed.grantedRecharges === 'object' &&
      !Array.isArray(parsed.grantedRecharges)
    ) {
      for (const [rechargeId, rawEntry] of Object.entries(
        parsed.grantedRecharges as Record<string, unknown>,
      )) {
        const cleanId = rechargeId.trim();
        if (!cleanId || !rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue;
        const e = rawEntry as Record<string, unknown>;
        grantedRecharges[cleanId] = {
          userId: String(e.userId || '').trim(),
          dateKey: String(e.dateKey || '').trim(),
          amountMmk: Math.max(0, Math.round(Number(e.amountMmk) || 0)),
          grantedAt: String(e.grantedAt || new Date().toISOString()),
        };
      }
    }
    return {
      _kind: 'sys_spin_wheel_v1',
      v: 1,
      chances,
      spins,
      grants,
      processedGrantRequestIds,
      dailyUsage,
      grantedRecharges,
    };
  } catch {
    return createEmptySystemSpinStore();
  }
}

async function loadSystemSpinStore(db: SupabaseClient = supabaseAdmin): Promise<{
  exists: boolean;
  lastLoginAt: string | null;
  store: SystemSpinStorePayload;
  error?: string;
}> {
  const { data, error } = await db
    .from('users_activity')
    .select('user_id, password_hash, last_login_at')
    .eq('user_id', SPIN_CHANCE_SYS_STORE_USER_ID)
    .maybeSingle();

  if (error) {
    return {
      exists: false,
      lastLoginAt: null,
      store: createEmptySystemSpinStore(),
      error: error.message,
    };
  }
  if (!data) {
    return {
      exists: false,
      lastLoginAt: null,
      store: createEmptySystemSpinStore(),
    };
  }
  const row = data as { password_hash?: unknown; last_login_at?: unknown };
  const rawHash = typeof row.password_hash === 'string' ? row.password_hash : '';
  const lastLoginAt = typeof row.last_login_at === 'string' ? row.last_login_at : null;
  return {
    exists: true,
    lastLoginAt,
    store: parseSystemSpinStore(rawHash),
  };
}

async function saveSystemSpinStoreCas(params: {
  db?: SupabaseClient;
  expectedExists: boolean;
  expectedLastLoginAt: string | null;
  nextStore: SystemSpinStorePayload;
}): Promise<{ ok: boolean; conflict?: boolean; error?: string }> {
  const db = params.db ?? supabaseAdmin;
  const prevMs = params.expectedLastLoginAt ? Date.parse(params.expectedLastLoginAt) : 0;
  const nextIso = new Date(
    Math.max(Date.now(), Number.isFinite(prevMs) ? prevMs + 1 : 0),
  ).toISOString();

  // Keep payload compact inside users_activity row (retain latest 14 Myanmar days)
  const trimmedSpins = params.nextStore.spins.slice(0, 450);
  const trimmedGrants = params.nextStore.grants.slice(0, 250);
  const reqEntries = Object.entries(params.nextStore.processedGrantRequestIds).slice(-500);
  const sortedDayKeys = Object.keys(params.nextStore.dailyUsage).sort().slice(-14);
  const trimmedDailyUsage: Record<string, Record<string, LuckySpinDailyUserEntry>> = {};
  for (const dk of sortedDayKeys) {
    trimmedDailyUsage[dk] = params.nextStore.dailyUsage[dk];
  }
  const rechargeEntries = Object.entries(params.nextStore.grantedRecharges)
    .sort((a, b) => (b[1].grantedAt || '').localeCompare(a[1].grantedAt || ''))
    .slice(0, 600);
  const trimmedStore: SystemSpinStorePayload = {
    _kind: 'sys_spin_wheel_v1',
    v: 1,
    chances: params.nextStore.chances,
    spins: trimmedSpins,
    grants: trimmedGrants,
    processedGrantRequestIds: Object.fromEntries(reqEntries),
    dailyUsage: trimmedDailyUsage,
    grantedRecharges: Object.fromEntries(rechargeEntries),
  };
  const nextRawHash = JSON.stringify(trimmedStore);

  if (!params.expectedExists) {
    const ins = await db
      .from('users_activity')
      .insert({
        user_id: SPIN_CHANCE_SYS_STORE_USER_ID,
        account_name: '__SYSTEM_SPIN_WHEEL__',
        phone_number: SPIN_CHANCE_SYS_STORE_USER_ID,
        email: null,
        password_hash: nextRawHash,
        wallet_balance: 0,
        last_login_at: nextIso,
        created_at: nextIso,
      })
      .select('user_id')
      .maybeSingle();

    if (ins.error) {
      const errCode = String((ins.error as { code?: string }).code || '');
      if (errCode === '23505') {
        return { ok: true, conflict: true };
      }
      return { ok: false, error: ins.error.message };
    }
    return { ok: true };
  }

  // Use the compact last_login_at timestamp for CAS instead of password_hash so the
  // full JSON store is never encoded into PostgREST/Warp request URL headers.
  let query = db
    .from('users_activity')
    .update({
      password_hash: nextRawHash,
      last_login_at: nextIso,
    })
    .eq('user_id', SPIN_CHANCE_SYS_STORE_USER_ID);
  if (params.expectedLastLoginAt !== null) {
    query = query.eq('last_login_at', params.expectedLastLoginAt);
  } else {
    query = query.is('last_login_at', null);
  }
  const upd = await query.select('user_id').maybeSingle();
  if (upd.error) {
    return { ok: false, error: upd.error.message };
  }
  if (!upd.data) {
    return { ok: true, conflict: true };
  }
  return { ok: true };
}

async function mutateSystemSpinStoreCas<T>(
  db: SupabaseClient,
  mutator: (
    store: SystemSpinStorePayload,
  ) =>
    | { commit: false; result: T }
    | { commit: true; nextStore: SystemSpinStorePayload; result: T },
): Promise<{ ok: true; result: T } | { ok: false; error: string }> {
  return withGiftCodeFallbackLock(SPIN_CHANCE_SYS_STORE_USER_ID, async () => {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const loaded = await loadSystemSpinStore(db);
      if (loaded.error) {
        return { ok: false, error: loaded.error };
      }
      const outcome = mutator(loaded.store);
      if (!outcome.commit) {
        return { ok: true, result: outcome.result };
      }
      const saved = await saveSystemSpinStoreCas({
        db,
        expectedExists: loaded.exists,
        expectedLastLoginAt: loaded.lastLoginAt,
        nextStore: outcome.nextStore,
      });
      if (!saved.ok) {
        return { ok: false, error: saved.error || 'Failed to persist spin state.' };
      }
      if (!saved.conflict) {
        return { ok: true, result: outcome.result };
      }
    }
    return { ok: false, error: 'Spin store contention. Please retry.' };
  });
}

function mapSpinHistoryDbRow(row: Record<string, unknown>): HubSpinHistoryRecord {
  const segId = String(row.segment_id || 'spin-seg-100');
  const rewardMmk = Math.min(10_000_000, Math.max(0, Math.round(Number(row.reward_mmk) || 0)));
  return {
    id: String(row.id || ''),
    userId: String(row.user_id || ''),
    userName: typeof row.user_name === 'string' ? row.user_name : null,
    userPhone: typeof row.user_phone === 'string' ? row.user_phone : null,
    userEmail: typeof row.user_email === 'string' ? row.user_email : null,
    entryType: normalizeSpinEntryType(row.entry_type),
    entryCost: Math.max(0, Math.floor(Number(row.entry_cost) || 0)),
    segmentId: segId,
    segmentLabel: String(
      row.segment_label || HUB_SPIN_SEGMENT_MAP[segId]?.label || `${rewardMmk.toLocaleString('en-US')} MMK`,
    ),
    prizeType:
      row.prize_type === 'wallet' || row.prize_type === 'ticket' || row.prize_type === 'spin_chance'
        ? (row.prize_type as HubSpinPrizeType)
        : 'none',
    rewardMmk,
    ticketsAwarded: Math.max(0, Math.floor(Number(row.tickets_awarded) || 0)),
    chancesAwarded: Math.max(0, Math.floor(Number(row.chances_awarded) || 0)),
    previousWallet: Math.max(0, Math.round(Number(row.previous_wallet) || 0)),
    newWallet: Math.max(0, Math.round(Number(row.new_wallet) || 0)),
    previousTickets: Math.max(0, Math.floor(Number(row.previous_tickets) || 0)),
    newTickets: Math.max(0, Math.floor(Number(row.new_tickets) || 0)),
    previousChances: Math.max(0, Math.floor(Number(row.previous_chances) || 0)),
    newChances: Math.max(0, Math.floor(Number(row.new_chances) || 0)),
    requestId: typeof row.request_id === 'string' ? row.request_id : null,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapSpinGrantDbRow(row: Record<string, unknown>): SpinChanceGrantRecord {
  return {
    id: String(row.id || ''),
    targetUserId: String(row.target_user_id || ''),
    targetName: typeof row.target_name === 'string' ? row.target_name : null,
    targetPhone: typeof row.target_phone === 'string' ? row.target_phone : null,
    targetEmail: typeof row.target_email === 'string' ? row.target_email : null,
    delta: Math.round(Number(row.delta) || 0),
    balanceBefore: Math.max(0, Math.floor(Number(row.balance_before) || 0)),
    balanceAfter: Math.max(0, Math.floor(Number(row.balance_after) || 0)),
    reason: typeof row.reason === 'string' ? row.reason : null,
    grantedBy: String(row.granted_by || 'admin'),
    requestId: typeof row.request_id === 'string' ? row.request_id : null,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

async function getSpinChanceBalanceForUser(
  userIds: string | string[],
  db: SupabaseClient = supabaseAdmin,
): Promise<{ spinChanceBalance: number; fallbackUsed: boolean; holderUserId: string }> {
  const idList = Array.from(
    new Set((Array.isArray(userIds) ? userIds : [userIds]).map((v) => v.trim()).filter(Boolean)),
  );
  if (idList.length === 0) {
    return { spinChanceBalance: 0, fallbackUsed: false, holderUserId: '' };
  }
  const primaryUserId = idList[0];

  const { data, error } = await db
    .from('user_spin_chances')
    .select('user_id, spin_chance_balance')
    .in('user_id', idList);

  if (error) {
    if (isMissingSpinRelationError(error)) {
      const sysRes = await loadSystemSpinStore(db);
      if (sysRes.error) {
        throw new Error(sysRes.error);
      }
      let total = 0;
      let holder = primaryUserId;
      for (const uid of idList) {
        const bal = Math.max(0, Math.floor(Number(sysRes.store.chances[uid]) || 0));
        if (bal > 0 && total === 0) holder = uid;
        total += bal;
      }
      return { spinChanceBalance: total, fallbackUsed: true, holderUserId: holder };
    }
    throw new Error(error.message || 'Could not read spin chance balance');
  }

  let total = 0;
  let holder = primaryUserId;
  for (const row of (data || []) as Array<{ user_id: string; spin_chance_balance: number }>) {
    const bal = Math.max(0, Math.floor(Number(row.spin_chance_balance) || 0));
    if (bal > 0 && total === 0) holder = row.user_id;
    total += bal;
  }
  return { spinChanceBalance: total, fallbackUsed: false, holderUserId: holder };
}

async function adjustSpinChanceNativeCas(params: {
  userId: string;
  delta: number;
  forbidNegative?: boolean;
  db: SupabaseClient;
}): Promise<
  | { ok: true; balanceBefore: number; balanceAfter: number; schemaMissing: false }
  | { ok: false; error: string; balanceBefore: number; schemaMissing?: boolean }
> {
  const { userId, delta, forbidNegative = false, db } = params;
  for (let attempt = 0; attempt < 5; attempt++) {
    const readRes = await db
      .from('user_spin_chances')
      .select('spin_chance_balance')
      .eq('user_id', userId)
      .maybeSingle();

    if (readRes.error) {
      if (isMissingSpinRelationError(readRes.error)) {
        return { ok: false, error: 'SCHEMA_MISSING', balanceBefore: 0, schemaMissing: true };
      }
      return { ok: false, error: readRes.error.message || 'Failed to read spin chances', balanceBefore: 0 };
    }

    if (!readRes.data) {
      if (delta < 0) {
        return {
          ok: false,
          error: 'Spin Chance လက်ကျန် 0 ဖြစ်နေပါသဖြင့် နှုတ်ယူ၍မရပါ။',
          balanceBefore: 0,
        };
      }
      const ins = await db
        .from('user_spin_chances')
        .insert({
          user_id: userId,
          spin_chance_balance: delta,
          updated_at: new Date().toISOString(),
        })
        .select('spin_chance_balance')
        .maybeSingle();

      if (!ins.error && ins.data) {
        return {
          ok: true,
          balanceBefore: 0,
          balanceAfter: Math.max(0, Math.floor(Number(ins.data.spin_chance_balance) || delta)),
          schemaMissing: false,
        };
      }
      continue;
    }

    const prev = Math.max(0, Math.floor(Number(readRes.data.spin_chance_balance) || 0));
    const next = prev + delta;
    if (next < 0) {
      if (forbidNegative) {
        return {
          ok: false,
          error: `Spin Chance ${Math.abs(delta)} နှုတ်ယူ၍မရပါ — လက်ရှိလက်ကျန် ${prev} သာ ရှိပါသည်။`,
          balanceBefore: prev,
        };
      }
      return {
        ok: false,
        error: 'Spin Chance လက်ကျန် မလုံလောက်ပါ။',
        balanceBefore: prev,
      };
    }

    const upd = await db
      .from('user_spin_chances')
      .update({
        spin_chance_balance: next,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .eq('spin_chance_balance', prev)
      .select('spin_chance_balance')
      .maybeSingle();

    if (upd.error) {
      return { ok: false, error: upd.error.message || 'Spin chance update failed', balanceBefore: prev };
    }
    if (upd.data) {
      return {
        ok: true,
        balanceBefore: prev,
        balanceAfter: Math.max(0, Math.floor(Number(upd.data.spin_chance_balance) || next)),
        schemaMissing: false,
      };
    }
  }
  return { ok: false, error: 'Concurrent spin chance conflict. Please retry.', balanceBefore: 0 };
}

async function loadUserSpinHistory(
  userIds: string | string[],
  db: SupabaseClient = supabaseAdmin,
  limit = 30,
): Promise<HubSpinHistoryRecord[]> {
  const idList = Array.from(
    new Set((Array.isArray(userIds) ? userIds : [userIds]).map((v) => v.trim()).filter(Boolean)),
  );
  if (idList.length === 0) return [];

  const { data, error } = await db
    .from('spin_wheel_history')
    .select('*')
    .in('user_id', idList)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (!error && Array.isArray(data)) {
    return data.map((r) => mapSpinHistoryDbRow(r as Record<string, unknown>));
  }
  if (error && isSpinSchemaOrConstraintFallbackError(error)) {
    const sysRes = await loadSystemSpinStore(db);
    if (sysRes.error) return [];
    const idSet = new Set(idList);
    return sysRes.store.spins.filter((s) => idSet.has(s.userId)).slice(0, limit);
  }
  return [];
}

/**
 * Records an approved wallet recharge idempotently for Lucky Spin daily grant tracking.
 * Calling/retrying approval for the same recharge ID never double-grants spins.
 */
export async function recordIdempotentRechargeSpinGrantServer(
  row: Pick<DbRechargeRow, 'id' | 'user_id' | 'user_phone' | 'user_email' | 'amount' | 'status' | 'reviewed_at' | 'created_at'>,
  db: SupabaseClient = supabaseAdmin,
): Promise<{ ok: boolean; duplicate: boolean; dateKey: string; amountMmk: number }> {
  const rechargeId = String(row.id || '').trim();
  const amountMmk = Math.max(0, Math.round(Number(row.amount) || 0));
  const dateKey =
    getRecordMyanmarDateKey(row.reviewed_at || row.created_at) || getMyanmarDateKey();
  if (!rechargeId || !isApprovedRechargeStatus(row.status) || amountMmk <= 0) {
    return { ok: false, duplicate: false, dateKey, amountMmk };
  }

  const cleanPhone = normalizePhone(row.user_phone || '');
  const resolvedUserId =
    String(row.user_id || '').trim() ||
    (cleanPhone ? deriveUserIdFromPhone(cleanPhone) : '') ||
    String(row.user_email || '').trim().toLowerCase();

  const mutRes = await mutateSystemSpinStoreCas<{ duplicate: boolean }>(db, (store) => {
    if (store.grantedRecharges[rechargeId]) {
      return { commit: false, result: { duplicate: true } };
    }
    return {
      commit: true,
      nextStore: {
        ...store,
        grantedRecharges: {
          ...store.grantedRecharges,
          [rechargeId]: {
            userId: resolvedUserId,
            dateKey,
            amountMmk,
            grantedAt: new Date().toISOString(),
          },
        },
      },
      result: { duplicate: false },
    };
  });

  if (!mutRes.ok) {
    return { ok: false, duplicate: false, dateKey, amountMmk };
  }
  return { ok: true, duplicate: mutRes.result.duplicate, dateKey, amountMmk };
}

function getEffectiveUsedSpinsForUserDay(
  entry: LuckySpinDailyUserEntry | undefined,
  globalResetAt: string | undefined,
): number {
  if (!entry) return 0;
  const used = Math.max(0, Math.floor(Number(entry.used) || 0));
  if (used <= 0) return 0;
  const lastAtMs = entry.lastAt ? Date.parse(entry.lastAt) || 0 : 0;
  const userResetMs = entry.resetAt ? Date.parse(entry.resetAt) || 0 : 0;
  const globalResetMs = globalResetAt ? Date.parse(globalResetAt) || 0 : 0;
  const effectiveResetMs = Math.max(userResetMs, globalResetMs);
  if (effectiveResetMs > 0 && (!lastAtMs || lastAtMs <= effectiveResetMs)) {
    return 0;
  }
  return used;
}

export async function getLuckySpinEligibilityForUserServer(params: {
  candidateUserIds: string[];
  primaryUserId: string;
  userPhone?: string | null;
  userEmail?: string | null;
  settings: SpinWheelSettings;
  db?: SupabaseClient;
  todayKeyOverride?: string;
}): Promise<{
  todayKey: string;
  eligibility: ReturnType<typeof computeSpinEligibility>;
  todayApprovedDepositMmk: number;
  spinsUsedToday: number;
  adminBonusSpinsToday: number;
  store: SystemSpinStorePayload;
}> {
  const db = params.db ?? supabaseAdmin;
  const todayKey = params.todayKeyOverride || getMyanmarDateKey();
  const idSet = new Set(
    [params.primaryUserId, ...params.candidateUserIds].map((v) => v.trim()).filter(Boolean),
  );
  const cleanPhone = normalizePhone(params.userPhone || '');
  const cleanEmail = (params.userEmail || '').trim().toLowerCase();

  const [sysLoaded, rechargesRes] = await Promise.all([
    loadSystemSpinStore(db),
    Promise.resolve(
      db
        .from('recharges')
        .select('id, user_id, user_phone, user_email, amount, status, reviewed_at, created_at')
        .order('created_at', { ascending: false })
        .limit(350),
    ).catch(() => ({ data: [], error: null })),
  ]);

  const store = sysLoaded.store;
  const seenRechargeIds = new Set<string>();
  let todayApprovedDepositMmk = 0;

  const matchesRechargeOwner = (r: {
    user_id?: string | null;
    user_phone?: string | null;
    user_email?: string | null;
  }) => {
    const rUid = String(r.user_id || '').trim();
    if (rUid && idSet.has(rUid)) return true;
    const rPhone = normalizePhone(String(r.user_phone || ''));
    if (cleanPhone && rPhone && rPhone === cleanPhone) return true;
    const rEmail = String(r.user_email || '').trim().toLowerCase();
    if (cleanEmail && rEmail && rEmail === cleanEmail) return true;
    return false;
  };

  if (Array.isArray(rechargesRes?.data)) {
    for (const raw of rechargesRes.data as Array<Record<string, unknown>>) {
      const rId = String(raw.id || '').trim();
      if (!rId || seenRechargeIds.has(rId)) continue;
      if (!isApprovedRechargeStatus(String(raw.status || ''))) continue;
      if (
        !matchesRechargeOwner({
          user_id: typeof raw.user_id === 'string' ? raw.user_id : null,
          user_phone: typeof raw.user_phone === 'string' ? raw.user_phone : null,
          user_email: typeof raw.user_email === 'string' ? raw.user_email : null,
        })
      ) {
        continue;
      }
      const ts = String(raw.reviewed_at || raw.created_at || '');
      const recDay = getRecordMyanmarDateKey(ts);
      if (recDay !== todayKey) continue;
      seenRechargeIds.add(rId);
      todayApprovedDepositMmk += Math.max(0, Math.round(Number(raw.amount) || 0));
    }
  }

  // Deduplicate any idempotent recharge grants recorded today that weren't in the DB scan
  for (const [rId, g] of Object.entries(store.grantedRecharges)) {
    if (seenRechargeIds.has(rId) || g.dateKey !== todayKey) continue;
    if (!g.userId || !idSet.has(g.userId)) continue;
    seenRechargeIds.add(rId);
    todayApprovedDepositMmk += Math.max(0, Math.round(Number(g.amountMmk) || 0));
  }

  const dayMap = store.dailyUsage[todayKey] || {};
  let spinsUsedToday = 0;
  let adminBonusSpinsToday = 0;
  for (const uid of idSet) {
    const entry = dayMap[uid];
    if (!entry) continue;
    spinsUsedToday += getEffectiveUsedSpinsForUserDay(entry, params.settings.limitsResetAt);
    adminBonusSpinsToday += Math.max(0, Math.floor(Number(entry.bonusGranted) || 0));
  }

  const eligibility = computeSpinEligibility({
    settings: params.settings,
    todayApprovedDepositMmk,
    spinsUsedToday,
    adminBonusSpinsToday,
  });

  return {
    todayKey,
    eligibility,
    todayApprovedDepositMmk,
    spinsUsedToday,
    adminBonusSpinsToday,
    store,
  };
}

export interface HubSpinPlayDependencies {
  db?: SupabaseClient;
  randomFloatFn?: () => number;
  adjustWallet?: typeof adjustUserWalletOnServer;
  nowDateFn?: () => Date;
  authOverride?: {
    ok: true;
    authUid: string;
    resolvedUserId: string;
    candidateUserIds: string[];
    resolvedPhone: string;
    resolvedEmail: string;
    resolvedName: string;
    walletBalance: number;
  };
}

/**
 * Restored Lucky Spin execution engine (server-authoritative):
 * - Spins earned from today's approved wallet recharges (10k=1, 30k=3, 50k=5, capped at maxSpinsPerDay=5)
 * - Resets strictly by Asia/Yangon calendar day (UTC+6:30)
 * - NO ticket deduction (0 MMK ticket cost for Lucky Spin)
 * - Weighted prize selection over configured segments (default: 100..50,000 MMK, no guaranteed-win)
 * - Atomic CAS daily counter increment + idempotent requestId replay + 23514 constraint fallback
 */
export async function executeLuckySpinPlayServer(
  authHeader: string,
  rawBody: unknown,
  deps?: HubSpinPlayDependencies,
): Promise<HandlerResult> {
  const db = deps?.db ?? supabaseAdmin;
  const adjustWallet = deps?.adjustWallet ?? adjustUserWalletOnServer;
  const nowDate = deps?.nowDateFn ? deps.nowDateFn() : new Date();
  const todayKey = getMyanmarDateKey(nowDate);
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const rawReqId = normalizeTextField(body.requestId, 96) || '';
  const requestId =
    rawReqId && /^[A-Za-z0-9_-]{8,96}$/.test(rawReqId)
      ? rawReqId
      : `lspin_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;

  let authUser: {
    authUid: string;
    resolvedUserId: string;
    candidateUserIds: string[];
    resolvedPhone: string;
    resolvedEmail: string;
    resolvedName: string;
    walletBalance: number;
  };

  if (deps?.authOverride) {
    authUser = deps.authOverride;
  } else {
    const auth = await resolveAuthenticatedArcadeUser(authHeader);
    if (!auth.ok) {
      return { statusCode: auth.statusCode, payload: { ok: false, error: auth.error } };
    }
    let ensuredUserId = auth.resolvedUserId;
    let ensuredWallet = auth.walletBalance;
    if (!auth.hasActivityRow) {
      const ensured = await ensureCustomerActivityRowForArcade({
        userId: auth.resolvedUserId,
        userPhone: auth.resolvedPhone,
        userEmail: auth.resolvedEmail,
        userName: auth.resolvedName,
      });
      if (ensured) {
        ensuredUserId = ensured.userId;
        ensuredWallet = ensured.walletBalance;
      }
    }
    authUser = {
      authUid: auth.authUid,
      resolvedUserId: ensuredUserId,
      candidateUserIds: Array.from(new Set([ensuredUserId, ...auth.candidateUserIds])),
      resolvedPhone: auth.resolvedPhone,
      resolvedEmail: auth.resolvedEmail,
      resolvedName: auth.resolvedName,
      walletBalance: ensuredWallet,
    };
  }

  const [spinSettingsRaw, gamesSettings] = await Promise.all([
    readShopSpinWheelSettingsFromDb(db),
    readShopGamesHubSettingsFromDb(db),
  ]);
  const spinSettings = resolveSpinWheelSettings({
    ...spinSettingsRaw,
    guaranteedSegmentId: null,
  });
  const isHubEnabled =
    gamesSettings.globalEnabled && gamesSettings.games.spinWheel?.enabled !== false;
  if (!spinSettings.enabled || !isHubEnabled) {
    return {
      statusCode: 403,
      payload: { ok: false, error: 'Lucky Spin Wheel ကို ယာယီပိတ်ထားပါသည်။' },
    };
  }

  const hubSegments = mapSpinWheelSegmentsToHubSegments(spinSettings);

  const lookupSpinByReq = async () => {
    if (!rawReqId) return { fallback: false, record: null as HubSpinHistoryRecord | null };
    const { data, error } = await db
      .from('spin_wheel_history')
      .select('*')
      .eq('request_id', requestId)
      .maybeSingle();
    if (!error && data) {
      return {
        fallback: false,
        record: mapSpinHistoryDbRow(data as Record<string, unknown>),
      };
    }
    if (!error || isSpinSchemaOrConstraintFallbackError(error)) {
      const sys = await loadSystemSpinStore(db);
      const found = sys.store.spins.find((s) => s.requestId === requestId) || null;
      return { fallback: Boolean(error), record: found };
    }
    throw new Error(error.message || 'Could not check spin idempotency');
  };

  try {
    const preDup = await lookupSpinByReq();
    if (preDup.record) {
      if (!authUser.candidateUserIds.includes(preDup.record.userId)) {
        return { statusCode: 409, payload: { ok: false, error: 'Duplicate spin requestId.' } };
      }
      const eligData = await getLuckySpinEligibilityForUserServer({
        candidateUserIds: authUser.candidateUserIds,
        primaryUserId: authUser.resolvedUserId,
        userPhone: authUser.resolvedPhone,
        userEmail: authUser.resolvedEmail,
        settings: spinSettings,
        db,
        todayKeyOverride: todayKey,
      });
      const segIndex = Math.max(
        0,
        hubSegments.findIndex((s) => s.id === preDup.record?.segmentId),
      );
      const matchedHubSeg = hubSegments[segIndex] || hubSegments[0];
      return {
        statusCode: 200,
        payload: {
          ok: true,
          duplicate: true,
          spin: preDup.record,
          segment: {
            ...matchedHubSeg,
            bonusAmountMmk: preDup.record.rewardMmk,
            enabled: true,
          },
          segmentIndex: segIndex,
          entryType: preDup.record.entryType,
          bonusAmountMmk: preDup.record.rewardMmk,
          walletBalance: preDup.record.newWallet,
          spinsUsedToday: eligData.spinsUsedToday,
          earnedSpinsToday: eligData.eligibility.earnedSpinsToday,
          adminBonusSpinsToday: eligData.adminBonusSpinsToday,
          remainingSpinsToday: eligData.eligibility.remainingSpinsToday,
          todayApprovedDepositMmk: eligData.todayApprovedDepositMmk,
          maxSpinsPerDay: eligData.eligibility.maxSpinsPerDay,
          eligibility: eligData.eligibility,
        },
      };
    }
  } catch (err) {
    console.error('[executeLuckySpinPlayServer] idempotency precheck error:', err);
    return { statusCode: 500, payload: { ok: false, error: 'Spin verification failed.' } };
  }

  const rate = checkSpinWheelRateLimit(authUser.resolvedUserId);
  if (!rate.allowed) {
    return {
      statusCode: 429,
      payload: { ok: false, error: rate.error || 'Too many spins. Please slow down.' },
    };
  }

  return withSpinUserLock(authUser.resolvedUserId, async () => {
    try {
      const dupCheck = await lookupSpinByReq();
      if (dupCheck.record) {
        if (!authUser.candidateUserIds.includes(dupCheck.record.userId)) {
          return { statusCode: 409, payload: { ok: false, error: 'Duplicate spin requestId.' } };
        }
        const eligData = await getLuckySpinEligibilityForUserServer({
          candidateUserIds: authUser.candidateUserIds,
          primaryUserId: authUser.resolvedUserId,
          userPhone: authUser.resolvedPhone,
          userEmail: authUser.resolvedEmail,
          settings: spinSettings,
          db,
          todayKeyOverride: todayKey,
        });
        const segIndex = Math.max(
          0,
          hubSegments.findIndex((s) => s.id === dupCheck.record?.segmentId),
        );
        const matchedHubSeg = hubSegments[segIndex] || hubSegments[0];
        return {
          statusCode: 200,
          payload: {
            ok: true,
            duplicate: true,
            spin: dupCheck.record,
            segment: {
              ...matchedHubSeg,
              bonusAmountMmk: dupCheck.record.rewardMmk,
              enabled: true,
            },
            segmentIndex: segIndex,
            entryType: dupCheck.record.entryType,
            bonusAmountMmk: dupCheck.record.rewardMmk,
            walletBalance: dupCheck.record.newWallet,
            spinsUsedToday: eligData.spinsUsedToday,
            earnedSpinsToday: eligData.eligibility.earnedSpinsToday,
            adminBonusSpinsToday: eligData.adminBonusSpinsToday,
            remainingSpinsToday: eligData.eligibility.remainingSpinsToday,
            todayApprovedDepositMmk: eligData.todayApprovedDepositMmk,
            maxSpinsPerDay: eligData.eligibility.maxSpinsPerDay,
            eligibility: eligData.eligibility,
          },
        };
      }

      let currentWallet = authUser.walletBalance;
      if (!deps?.authOverride) {
        const freshAuth = await resolveAuthenticatedArcadeUser(authHeader);
        if (!freshAuth.ok) {
          return { statusCode: freshAuth.statusCode, payload: { ok: false, error: freshAuth.error } };
        }
        currentWallet = freshAuth.walletBalance;
      }

      const eligData = await getLuckySpinEligibilityForUserServer({
        candidateUserIds: authUser.candidateUserIds,
        primaryUserId: authUser.resolvedUserId,
        userPhone: authUser.resolvedPhone,
        userEmail: authUser.resolvedEmail,
        settings: spinSettings,
        db,
        todayKeyOverride: todayKey,
      });

      if (!eligData.eligibility.canSpin) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            noSpinsRemaining: true,
            insufficientBalance: true,
            walletBalance: currentWallet,
            spinsUsedToday: eligData.spinsUsedToday,
            earnedSpinsToday: eligData.eligibility.earnedSpinsToday,
            adminBonusSpinsToday: eligData.adminBonusSpinsToday,
            remainingSpinsToday: eligData.eligibility.remainingSpinsToday,
            todayApprovedDepositMmk: eligData.todayApprovedDepositMmk,
            maxSpinsPerDay: eligData.eligibility.maxSpinsPerDay,
            eligibility: eligData.eligibility,
            error:
              eligData.eligibility.blockReason ||
              'ယနေ့အတွက် Spin လှည့်ခွင့် မကျန်တော့ပါ။ 10,000 MMK ငွေဖြည့်၍ Spin 1 ကြိမ် ရယူပါ။',
          },
        };
      }

      const nowIso = nowDate.toISOString();
      const totalAllowedToday = eligData.eligibility.earnedSpinsToday;
      const entryType: HubSpinEntryType =
        eligData.spinsUsedToday >= eligData.eligibility.rechargeEarnedSpinsToday &&
        eligData.adminBonusSpinsToday > 0
          ? 'admin_spin'
          : 'recharge_spin';

      // 1) Atomically reserve 1 daily spin slot BEFORE crediting wallet
      const reserveRes = await mutateSystemSpinStoreCas<
        { ok: true; usedAfter: number } | { ok: false; error: string }
      >(db, (store) => {
        const dayMap = { ...(store.dailyUsage[todayKey] || {}) };
        let combinedUsed = 0;
        let combinedBonus = 0;
        for (const uid of new Set([authUser.resolvedUserId, ...authUser.candidateUserIds])) {
          const ent = dayMap[uid];
          if (!ent) continue;
          combinedUsed += getEffectiveUsedSpinsForUserDay(ent, spinSettings.limitsResetAt);
          combinedBonus += Math.max(0, Math.floor(Number(ent.bonusGranted) || 0));
        }
        const liveEligibility = computeSpinEligibility({
          settings: spinSettings,
          todayApprovedDepositMmk: eligData.todayApprovedDepositMmk,
          spinsUsedToday: combinedUsed,
          adminBonusSpinsToday: combinedBonus,
        });
        if (!liveEligibility.canSpin) {
          return {
            commit: false,
            result: {
              ok: false,
              error:
                liveEligibility.blockReason ||
                'ယနေ့အတွက် Spin လှည့်ခွင့် ပြည့်သွားပါပြီ။',
            },
          };
        }

        const primaryEntry = dayMap[authUser.resolvedUserId] || {
          used: 0,
          bonusGranted: 0,
          resetAt: null,
          lastAt: null,
        };
        const currentPrimaryUsed = getEffectiveUsedSpinsForUserDay(
          primaryEntry,
          spinSettings.limitsResetAt,
        );
        const nextPrimaryEntry: LuckySpinDailyUserEntry = {
          ...primaryEntry,
          used: currentPrimaryUsed + 1,
          lastAt: nowIso,
        };
        dayMap[authUser.resolvedUserId] = nextPrimaryEntry;
        return {
          commit: true,
          nextStore: {
            ...store,
            dailyUsage: {
              ...store.dailyUsage,
              [todayKey]: dayMap,
            },
          },
          result: { ok: true, usedAfter: combinedUsed + 1 },
        };
      });

      if (!reserveRes.ok) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            noSpinsRemaining: true,
            insufficientBalance: true,
            walletBalance: currentWallet,
            eligibility: eligData.eligibility,
            error: reserveRes.error,
          },
        };
      }
      if (!reserveRes.result.ok) {
        return {
          statusCode: 400,
          payload: {
            ok: false,
            noSpinsRemaining: true,
            insufficientBalance: true,
            walletBalance: currentWallet,
            eligibility: eligData.eligibility,
            error: reserveRes.result.error,
          },
        };
      }

      const usedAfter = reserveRes.result.usedAfter;

      const rollbackSlot = async () => {
        try {
          await mutateSystemSpinStoreCas(db, (store) => {
            const dayMap = { ...(store.dailyUsage[todayKey] || {}) };
            const cur = dayMap[authUser.resolvedUserId];
            if (!cur) return { commit: false, result: true };
            dayMap[authUser.resolvedUserId] = {
              ...cur,
              used: Math.max(0, (Number(cur.used) || 0) - 1),
            };
            return {
              commit: true,
              nextStore: {
                ...store,
                dailyUsage: { ...store.dailyUsage, [todayKey]: dayMap },
              },
              result: true,
            };
          });
        } catch {
          // best-effort rollback
        }
      };

      // 2) Server crypto-secure weighted RNG over active Lucky Spin segments (NO guaranteed-win!)
      const rngSource = deps?.randomFloatFn
        ? deps.randomFloatFn
        : () => crypto.randomInt(0, 1_000_000) / 1_000_000;
      const winRes = selectSpinWheelWinner(
        { ...spinSettings, guaranteedSegmentId: null },
        rngSource,
      );
      const winningSeg = winRes.segment;
      const segmentIndex = winRes.index;
      const rewardMmk = Math.max(0, Math.min(10_000_000, Math.round(Number(winningSeg.bonusAmountMmk) || 0)));
      const hubSeg = hubSegments[segmentIndex] || {
        id: winningSeg.id,
        label: winningSeg.label,
        myanmarLabel: `${rewardMmk.toLocaleString('en-US')} ကျပ် Wallet Bonus`,
        shortLabel: winningSeg.label,
        prizeType: rewardMmk > 0 ? 'wallet' : 'none',
        rewardMmk,
        ticketsAwarded: 0,
        chancesAwarded: 0,
        weight: winningSeg.weight,
        color: winningSeg.color,
        accentColor: rewardMmk >= 10000 ? '#fef3c7' : '#f3e8ff',
      };

      // 3) Credit winnings to user wallet via existing server wallet flow
      let finalWallet = currentWallet;
      if (rewardMmk > 0) {
        const walletRes = await adjustWallet({
          userId: authUser.resolvedUserId,
          userPhone: authUser.resolvedPhone,
          userEmail: authUser.resolvedEmail,
          userName: authUser.resolvedName,
          deltaMmk: rewardMmk,
        });
        if (!walletRes.ok) {
          await rollbackSlot();
          return {
            statusCode: 500,
            payload: { ok: false, error: walletRes.error || 'Failed to credit spin reward.' },
          };
        }
        finalWallet = walletRes.newBalance ?? currentWallet + rewardMmk;
      }

      const spinId = `spn_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const spinRecord: HubSpinHistoryRecord = {
        id: spinId,
        userId: authUser.resolvedUserId,
        userName: authUser.resolvedName || null,
        userPhone: authUser.resolvedPhone || null,
        userEmail: authUser.resolvedEmail || null,
        entryType,
        entryCost: 0,
        segmentId: winningSeg.id,
        segmentLabel: winningSeg.label,
        prizeType: rewardMmk > 0 ? 'wallet' : 'none',
        rewardMmk,
        ticketsAwarded: 0,
        chancesAwarded: 0,
        previousWallet: currentWallet,
        newWallet: finalWallet,
        previousTickets: 0,
        newTickets: 0,
        previousChances: 0,
        newChances: 0,
        requestId,
        createdAt: nowIso,
      };

      // 4) Record spin history — gracefully fall back to __sys_spin_wheel_store__.spins on missing table OR 23514 constraint!
      let recordedInDb = false;
      try {
        const insSpin = await db.from('spin_wheel_history').insert({
          id: spinRecord.id,
          user_id: spinRecord.userId,
          user_name: spinRecord.userName,
          user_phone: spinRecord.userPhone,
          user_email: spinRecord.userEmail,
          entry_type: spinRecord.entryType,
          entry_cost: 0,
          segment_id: spinRecord.segmentId,
          segment_label: spinRecord.segmentLabel,
          prize_type: spinRecord.prizeType,
          reward_mmk: spinRecord.rewardMmk,
          tickets_awarded: 0,
          chances_awarded: 0,
          previous_wallet: spinRecord.previousWallet,
          new_wallet: spinRecord.newWallet,
          previous_tickets: 0,
          new_tickets: 0,
          previous_chances: 0,
          new_chances: 0,
          request_id: requestId,
          created_at: nowIso,
        });
        if (!insSpin.error) {
          recordedInDb = true;
        } else if (!isSpinSchemaOrConstraintFallbackError(insSpin.error)) {
          console.warn('[executeLuckySpinPlayServer] spin_wheel_history insert warning:', insSpin.error.message);
        }
      } catch {
        recordedInDb = false;
      }

      if (!recordedInDb) {
        await mutateSystemSpinStoreCas(db, (store) => ({
          commit: true,
          nextStore: {
            ...store,
            spins: [spinRecord, ...store.spins.filter((s) => s.requestId !== requestId)],
          },
          result: true,
        }));
      }

      // 5) Best-effort sync of shop_settings.support_contact.spinUsageByDay for cross-tab reads
      try {
        const { data: ssData } = await db
          .from('shop_settings')
          .select('support_contact')
          .eq('id', 'default')
          .maybeSingle();
        const sc =
          ssData?.support_contact &&
          typeof ssData.support_contact === 'object' &&
          !Array.isArray(ssData.support_contact)
            ? { ...(ssData.support_contact as Record<string, unknown>) }
            : {};
        const usageByDay =
          sc.spinUsageByDay && typeof sc.spinUsageByDay === 'object' && !Array.isArray(sc.spinUsageByDay)
            ? { ...(sc.spinUsageByDay as Record<string, Record<string, number>>) }
            : {};
        const curDay =
          usageByDay[todayKey] && typeof usageByDay[todayKey] === 'object'
            ? { ...usageByDay[todayKey] }
            : {};
        curDay[authUser.resolvedUserId] = usedAfter;
        usageByDay[todayKey] = curDay;
        await db
          .from('shop_settings')
          .update({ support_contact: { ...sc, spinUsageByDay: usageByDay } })
          .eq('id', 'default');
      } catch {
        // Non-fatal UI sync mirror
      }

      const nextEligibility = computeSpinEligibility({
        settings: spinSettings,
        todayApprovedDepositMmk: eligData.todayApprovedDepositMmk,
        spinsUsedToday: usedAfter,
        adminBonusSpinsToday: eligData.adminBonusSpinsToday,
      });

      return {
        statusCode: 200,
        payload: {
          ok: true,
          duplicate: false,
          spin: spinRecord,
          segment: {
            ...hubSeg,
            bonusAmountMmk: rewardMmk,
            enabled: true,
          },
          segmentIndex,
          entryType,
          bonusAmountMmk: rewardMmk,
          walletBalance: finalWallet,
          spinsUsedToday: usedAfter,
          earnedSpinsToday: totalAllowedToday,
          adminBonusSpinsToday: eligData.adminBonusSpinsToday,
          remainingSpinsToday: nextEligibility.remainingSpinsToday,
          todayApprovedDepositMmk: eligData.todayApprovedDepositMmk,
          maxSpinsPerDay: nextEligibility.maxSpinsPerDay,
          eligibility: nextEligibility,
        },
      };
    } catch (err) {
      console.error('[executeLuckySpinPlayServer] unexpected error:', err);
      return {
        statusCode: 500,
        payload: { ok: false, error: 'Lucky Spin request failed. Please try again.' },
      };
    }
  });
}

export async function handleHubSpinWheelPlay(
  authHeader: string,
  rawBody: unknown,
  deps?: HubSpinPlayDependencies,
): Promise<HandlerResult> {
  return executeLuckySpinPlayServer(authHeader, rawBody, deps);
}

export async function handleAdminSpinAction(params: {
  action:
    | 'spin_chances_overview'
    | 'spin_chance_adjust'
    | 'lucky_spin_user_reset'
    | 'lucky_spin_reset_all_today';
  body: Record<string, unknown>;
  deps?: { db?: SupabaseClient };
}): Promise<HandlerResult> {
  const db = params.deps?.db ?? supabaseAdmin;
  const { action, body } = params;
  const todayKey = getMyanmarDateKey();

  try {
    const spinSettings = await readShopSpinWheelSettingsFromDb(db);
    const hubSegments = mapSpinWheelSegmentsToHubSegments(spinSettings);

    if (action === 'lucky_spin_reset_all_today') {
      const nowIso = new Date().toISOString();
      await mutateSystemSpinStoreCas(db, (store) => {
        const nextDayMap: Record<string, LuckySpinDailyUserEntry> = {};
        const prevDay = store.dailyUsage[todayKey] || {};
        for (const [uid, ent] of Object.entries(prevDay)) {
          nextDayMap[uid] = { ...ent, used: 0, resetAt: nowIso };
        }
        return {
          commit: true,
          nextStore: {
            ...store,
            dailyUsage: { ...store.dailyUsage, [todayKey]: nextDayMap },
          },
          result: true,
        };
      });

      // Mirror limitsResetAt + clear spinUsageByDay inside shop_settings
      try {
        const { data: ssData } = await db
          .from('shop_settings')
          .select('spin_wheel, support_contact')
          .eq('id', 'default')
          .maybeSingle();
        const sc =
          ssData?.support_contact &&
          typeof ssData.support_contact === 'object' &&
          !Array.isArray(ssData.support_contact)
            ? { ...(ssData.support_contact as Record<string, unknown>) }
            : {};
        const updatedSettings = resolveSpinWheelSettings({
          ...spinSettings,
          limitsResetAt: nowIso,
          guaranteedSegmentId: null,
        });
        const nextSupport = {
          ...sc,
          spinUsageByDay: {},
          spinWheelFallback: updatedSettings,
        };
        const updRes = await db
          .from('shop_settings')
          .update({ spin_wheel: updatedSettings, support_contact: nextSupport })
          .eq('id', 'default');
        if (updRes.error) {
          await db
            .from('shop_settings')
            .update({ support_contact: nextSupport })
            .eq('id', 'default');
        }
      } catch {
        // Non-fatal mirror
      }

      return {
        statusCode: 200,
        payload: {
          ok: true,
          resetAt: nowIso,
          message: 'ယနေ့အသုံးပြုပြီးသား Spin လှည့်ခွင့်အားလုံးကို Reset ပြုလုပ်ပြီးပါပြီ။',
        },
      };
    }

    if (action === 'lucky_spin_user_reset') {
      const rawTargetId = normalizeTextField(body.targetUserId, 120) || '';
      if (
        !rawTargetId ||
        rawTargetId === GIFT_CODE_SYS_STORE_USER_ID ||
        rawTargetId === SPIN_CHANCE_SYS_STORE_USER_ID
      ) {
        return {
          statusCode: 400,
          payload: { ok: false, error: 'Valid target account User ID is required.' },
        };
      }
      const nowIso = new Date().toISOString();
      await mutateSystemSpinStoreCas(db, (store) => {
        const dayMap = { ...(store.dailyUsage[todayKey] || {}) };
        const prev = dayMap[rawTargetId] || { used: 0, bonusGranted: 0, resetAt: null, lastAt: null };
        dayMap[rawTargetId] = { ...prev, used: 0, resetAt: nowIso };
        return {
          commit: true,
          nextStore: {
            ...store,
            dailyUsage: { ...store.dailyUsage, [todayKey]: dayMap },
          },
          result: true,
        };
      });

      // Mirror in spinUsageByDay
      try {
        const { data: ssData } = await db
          .from('shop_settings')
          .select('support_contact')
          .eq('id', 'default')
          .maybeSingle();
        const sc =
          ssData?.support_contact &&
          typeof ssData.support_contact === 'object' &&
          !Array.isArray(ssData.support_contact)
            ? { ...(ssData.support_contact as Record<string, unknown>) }
            : {};
        const usageByDay =
          sc.spinUsageByDay && typeof sc.spinUsageByDay === 'object' && !Array.isArray(sc.spinUsageByDay)
            ? { ...(sc.spinUsageByDay as Record<string, Record<string, number>>) }
            : {};
        if (usageByDay[todayKey] && typeof usageByDay[todayKey] === 'object') {
          const curDay = { ...usageByDay[todayKey] };
          curDay[rawTargetId] = 0;
          usageByDay[todayKey] = curDay;
          await db
            .from('shop_settings')
            .update({ support_contact: { ...sc, spinUsageByDay: usageByDay } })
            .eq('id', 'default');
        }
      } catch {
        // non-fatal
      }

      return {
        statusCode: 200,
        payload: {
          ok: true,
          targetUserId: rawTargetId,
          resetAt: nowIso,
          message: 'ယနေ့ အသုံးပြုပြီးသား Spin အကြိမ်ရေကို Reset လုပ်ပြီးပါပြီ။',
        },
      };
    }

    if (action === 'spin_chances_overview') {
      const search = (normalizeTextField(body.search, 80) || '').toLowerCase();

      const [actRes, profilesRes, nativeGrantsRes, nativeSpinsRes, rechargesRes, sysLoaded] =
        await Promise.all([
          Promise.resolve(
            db
              .from('users_activity')
              .select('user_id, account_name, phone_number, email, wallet_balance, last_login_at')
              .neq('user_id', GIFT_CODE_SYS_STORE_USER_ID)
              .neq('user_id', SPIN_CHANCE_SYS_STORE_USER_ID)
              .order('last_login_at', { ascending: false })
              .limit(300),
          ).catch(() => ({ data: [], error: null })),
          Promise.resolve(
            db
              .from('profiles')
              .select('id, name, phone_number, email, created_at')
              .order('created_at', { ascending: false })
              .limit(300),
          ).catch(() => ({ data: [], error: null })),
          Promise.resolve(
            db
              .from('spin_chance_grants')
              .select('*')
              .order('created_at', { ascending: false })
              .limit(50),
          ).catch(() => ({ data: null, error: { code: '42P01', message: 'missing' } })),
          Promise.resolve(
            db
              .from('spin_wheel_history')
              .select('*')
              .order('created_at', { ascending: false })
              .limit(60),
          ).catch(() => ({ data: null, error: { code: '42P01', message: 'missing' } })),
          Promise.resolve(
            db
              .from('recharges')
              .select('id, user_id, user_phone, user_email, amount, status, reviewed_at, created_at')
              .order('created_at', { ascending: false })
              .limit(500),
          ).catch(() => ({ data: [], error: null })),
          loadSystemSpinStore(db),
        ]);

      const sysStore = sysLoaded.store;
      const dayUsageMap = sysStore.dailyUsage[todayKey] || {};

      // Index today's approved recharges by user id / phone / email (deduplicated by recharge.id)
      const depositByUid = new Map<string, number>();
      const depositByPhone = new Map<string, number>();
      const depositByEmail = new Map<string, number>();
      const seenRechargeIds = new Set<string>();
      const addDeposit = (uid: string, phone: string, email: string, amount: number) => {
        if (amount <= 0) return;
        if (uid) depositByUid.set(uid, (depositByUid.get(uid) || 0) + amount);
        else if (phone) depositByPhone.set(phone, (depositByPhone.get(phone) || 0) + amount);
        else if (email) depositByEmail.set(email, (depositByEmail.get(email) || 0) + amount);
      };

      if (Array.isArray(rechargesRes?.data)) {
        for (const r of rechargesRes.data as Array<Record<string, unknown>>) {
          const rId = String(r.id || '').trim();
          if (!rId || seenRechargeIds.has(rId)) continue;
          if (!isApprovedRechargeStatus(String(r.status || ''))) continue;
          const recDay = getRecordMyanmarDateKey(String(r.reviewed_at || r.created_at || ''));
          if (recDay !== todayKey) continue;
          seenRechargeIds.add(rId);
          addDeposit(
            String(r.user_id || '').trim(),
            normalizePhone(String(r.user_phone || '')),
            String(r.user_email || '').trim().toLowerCase(),
            Math.max(0, Math.round(Number(r.amount) || 0)),
          );
        }
      }
      for (const [rId, g] of Object.entries(sysStore.grantedRecharges)) {
        if (seenRechargeIds.has(rId) || g.dateKey !== todayKey) continue;
        seenRechargeIds.add(rId);
        addDeposit(g.userId, '', '', g.amountMmk);
      }

      const ticketMap = new Map<string, number>();
      const nativeTicketsRes = await Promise.resolve(
        db.from('user_game_tickets').select('user_id, ticket_balance'),
      ).catch(() => ({ data: null, error: { code: '42P01', message: 'missing' } }));
      if (!nativeTicketsRes?.error && Array.isArray(nativeTicketsRes?.data)) {
        for (const r of nativeTicketsRes.data as Array<{ user_id: string; ticket_balance: number }>) {
          ticketMap.set(r.user_id, Math.max(0, Math.floor(Number(r.ticket_balance) || 0)));
        }
      } else {
        try {
          const { state } = await readFallbackArcadeState(db);
          for (const [uid, bal] of Object.entries(state.tickets)) {
            ticketMap.set(uid, Math.max(0, Math.floor(Number(bal) || 0)));
          }
        } catch {
          // ignore
        }
      }

      const buildAccountSummary = (params: {
        uid: string;
        name: string;
        phone: string | null;
        email: string | null;
        walletBalance: number;
        lastLoginAt: string | null;
      }): SpinChanceAccountSummary => {
        const todayDeposit =
          (depositByUid.get(params.uid) || 0) +
          (params.phone ? depositByPhone.get(params.phone) || 0 : 0) +
          (params.email ? depositByEmail.get(params.email) || 0 : 0);
        const dayEntry = dayUsageMap[params.uid];
        const usedToday = getEffectiveUsedSpinsForUserDay(dayEntry, spinSettings.limitsResetAt);
        const bonusToday = Math.max(0, Math.floor(Number(dayEntry?.bonusGranted) || 0));
        const elig = computeSpinEligibility({
          settings: spinSettings,
          todayApprovedDepositMmk: todayDeposit,
          spinsUsedToday: usedToday,
          adminBonusSpinsToday: bonusToday,
        });
        return {
          userId: params.uid,
          name: params.name,
          phone: params.phone,
          email: params.email,
          walletBalance: params.walletBalance,
          spinChanceBalance: bonusToday,
          ticketBalance: ticketMap.get(params.uid) ?? 0,
          lastLoginAt: params.lastLoginAt,
          todayApprovedDepositMmk: todayDeposit,
          earnedSpinsToday: elig.earnedSpinsToday ?? 0,
          spinsUsedToday: usedToday,
          adminBonusSpinsToday: bonusToday,
          remainingSpinsToday: elig.remainingSpinsToday ?? 0,
          maxSpinsPerDay: elig.maxSpinsPerDay,
        };
      };

      const seenIds = new Set<string>();
      const seenPhones = new Set<string>();
      const seenEmails = new Set<string>();
      const accounts: SpinChanceAccountSummary[] = [];

      const rawActivities = Array.isArray(actRes?.data) ? actRes.data : [];
      for (const a of rawActivities as Array<Record<string, unknown>>) {
        const uid = String(a.user_id || '').trim();
        if (
          !uid ||
          uid === GIFT_CODE_SYS_STORE_USER_ID ||
          uid === SPIN_CHANCE_SYS_STORE_USER_ID
        ) {
          continue;
        }
        const phone = normalizePhone(String(a.phone_number || '')) || null;
        const email = String(a.email || '').trim().toLowerCase() || null;
        seenIds.add(uid);
        if (phone) seenPhones.add(phone);
        if (email) seenEmails.add(email);
        accounts.push(
          buildAccountSummary({
            uid,
            name: String(a.account_name || 'Customer').trim() || 'Customer',
            phone,
            email,
            walletBalance: Math.max(0, Math.round(Number(a.wallet_balance) || 0)),
            lastLoginAt: typeof a.last_login_at === 'string' ? a.last_login_at : null,
          }),
        );
      }

      const rawProfiles = Array.isArray(profilesRes?.data) ? profilesRes.data : [];
      for (const p of rawProfiles as Array<Record<string, unknown>>) {
        const pid = String(p.id || '').trim();
        const phone = normalizePhone(String(p.phone_number || '')) || null;
        const email = String(p.email || '').trim().toLowerCase() || null;
        const canonicalId = phone ? deriveUserIdFromPhone(phone) : pid;
        if (
          !canonicalId ||
          seenIds.has(pid) ||
          seenIds.has(canonicalId) ||
          (phone && seenPhones.has(phone)) ||
          (email && seenEmails.has(email))
        ) {
          continue;
        }
        seenIds.add(canonicalId);
        if (phone) seenPhones.add(phone);
        if (email) seenEmails.add(email);
        accounts.push(
          buildAccountSummary({
            uid: canonicalId,
            name: String(p.name || 'Customer').trim() || 'Customer',
            phone,
            email,
            walletBalance: 0,
            lastLoginAt: typeof p.created_at === 'string' ? p.created_at : null,
          }),
        );
      }

      const filteredAccounts = search
        ? accounts.filter((acc) => {
            const hay = `${acc.name} ${acc.phone || ''} ${acc.email || ''} ${acc.userId}`.toLowerCase();
            return hay.includes(search);
          })
        : accounts;

      const grants: SpinChanceGrantRecord[] =
        !nativeGrantsRes?.error && Array.isArray(nativeGrantsRes?.data)
          ? (nativeGrantsRes.data as Array<Record<string, unknown>>).map(mapSpinGrantDbRow)
          : sysStore.grants.slice(0, 50);

      // Merge DB spins and fallback spins (so spins falling back on 23514 always appear in Admin!)
      const spinMap = new Map<string, HubSpinHistoryRecord>();
      if (!nativeSpinsRes?.error && Array.isArray(nativeSpinsRes?.data)) {
        for (const row of nativeSpinsRes.data as Array<Record<string, unknown>>) {
          const mapped = mapSpinHistoryDbRow(row);
          if (mapped.id) spinMap.set(mapped.id, mapped);
        }
      }
      for (const s of sysStore.spins) {
        if (s.id && !spinMap.has(s.id)) spinMap.set(s.id, s);
      }
      const spins = Array.from(spinMap.values())
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, 60);

      return {
        statusCode: 200,
        payload: {
          ok: true,
          todayKey,
          accounts: filteredAccounts.slice(0, 100),
          totalAccounts: accounts.length,
          grants,
          spins,
          segments: hubSegments,
          spinWheelSettings: spinSettings,
          evSummary: {
            ticketPriceMmk: 0,
            maxPrizeMmk: LUCKY_SPIN_MAX_PRIZE_MMK,
            directCashEvMmk: 0,
            effectiveCashRtpMmk: 0,
            hitRatePercent: 100,
          },
        },
      };
    }

    // spin_chance_adjust — Grant/Revoke today's Lucky Spin bonus spins (+delta / -delta)
    const rawTargetId = normalizeTextField(body.targetUserId, 120) || '';
    const rawDelta = Number(body.delta);
    const reason = normalizeTextField(body.reason, 160) || null;
    const requestId = normalizeTextField(body.requestId, 96) || '';

    if (
      !rawTargetId ||
      rawTargetId === GIFT_CODE_SYS_STORE_USER_ID ||
      rawTargetId === SPIN_CHANCE_SYS_STORE_USER_ID
    ) {
      return {
        statusCode: 400,
        payload: { ok: false, error: 'Valid target account User ID is required.' },
      };
    }
    if (!Number.isInteger(rawDelta) || rawDelta === 0 || rawDelta < -100 || rawDelta > 100) {
      return {
        statusCode: 400,
        payload: {
          ok: false,
          error: 'Spin delta must be a non-zero whole number between -100 and 100.',
        },
      };
    }
    if (!requestId || !/^[A-Za-z0-9_-]{8,96}$/.test(requestId)) {
      return {
        statusCode: 400,
        payload: { ok: false, error: 'Valid idempotency requestId is required.' },
      };
    }

    const [actRes, profRes] = await Promise.all([
      db
        .from('users_activity')
        .select('user_id, account_name, phone_number, email')
        .eq('user_id', rawTargetId)
        .maybeSingle(),
      db
        .from('profiles')
        .select('id, name, phone_number, email')
        .eq('id', rawTargetId)
        .maybeSingle(),
    ]);

    let resolvedTargetId = rawTargetId;
    let targetName: string | null = null;
    let targetPhone: string | null = null;
    let targetEmail: string | null = null;

    if (actRes.data) {
      const r = actRes.data as Record<string, unknown>;
      resolvedTargetId = String(r.user_id || rawTargetId);
      targetName = typeof r.account_name === 'string' ? r.account_name : null;
      targetPhone = typeof r.phone_number === 'string' ? r.phone_number : null;
      targetEmail = typeof r.email === 'string' ? r.email : null;
    } else if (profRes.data) {
      const r = profRes.data as Record<string, unknown>;
      const ph = normalizePhone(String(r.phone_number || ''));
      resolvedTargetId = ph ? deriveUserIdFromPhone(ph) : String(r.id || rawTargetId);
      targetName = typeof r.name === 'string' ? r.name : null;
      targetPhone = ph || (typeof r.phone_number === 'string' ? r.phone_number : null);
      targetEmail = typeof r.email === 'string' ? r.email : null;
    } else {
      return {
        statusCode: 404,
        payload: { ok: false, error: 'Target customer account not found in database.' },
      };
    }

    const nowIso = new Date().toISOString();
    const grantId = `scg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    const mutRes = await mutateSystemSpinStoreCas<
      | { ok: true; duplicate: boolean; grant: SpinChanceGrantRecord }
      | { ok: false; statusCode: number; error: string }
    >(db, (store) => {
      const dupGrantId = store.processedGrantRequestIds[requestId];
      const dupGrant =
        store.grants.find((g) => g.requestId === requestId || g.id === dupGrantId) || null;
      if (dupGrant) {
        return { commit: false, result: { ok: true, duplicate: true, grant: dupGrant } };
      }

      const dayMap = { ...(store.dailyUsage[todayKey] || {}) };
      const curEntry = dayMap[resolvedTargetId] || {
        used: 0,
        bonusGranted: 0,
        resetAt: null,
        lastAt: null,
      };
      const prevBonus = Math.max(0, Math.floor(Number(curEntry.bonusGranted) || 0));
      const nextBonus = prevBonus + rawDelta;
      if (nextBonus < 0) {
        return {
          commit: false,
          result: {
            ok: false,
            statusCode: 400,
            error: `Bonus Spin ${Math.abs(rawDelta)} နှုတ်ယူ၍မရပါ — ယနေ့ Admin Bonus လက်ကျန် ${prevBonus} သာ ရှိပါသည်။`,
          },
        };
      }

      dayMap[resolvedTargetId] = {
        ...curEntry,
        bonusGranted: nextBonus,
      };

      const grantRecord: SpinChanceGrantRecord = {
        id: grantId,
        targetUserId: resolvedTargetId,
        targetName,
        targetPhone,
        targetEmail,
        delta: rawDelta,
        balanceBefore: prevBonus,
        balanceAfter: nextBonus,
        reason,
        grantedBy: 'admin',
        requestId,
        createdAt: nowIso,
      };

      return {
        commit: true,
        nextStore: {
          ...store,
          dailyUsage: { ...store.dailyUsage, [todayKey]: dayMap },
          chances: { ...store.chances, [resolvedTargetId]: nextBonus },
          grants: [grantRecord, ...store.grants],
          processedGrantRequestIds: {
            ...store.processedGrantRequestIds,
            [requestId]: grantId,
          },
        },
        result: { ok: true, duplicate: false, grant: grantRecord },
      };
    });

    if (!mutRes.ok) {
      return { statusCode: 500, payload: { ok: false, error: mutRes.error } };
    }
    if (!mutRes.result.ok) {
      return { statusCode: mutRes.result.statusCode, payload: { ok: false, error: mutRes.result.error } };
    }
    return {
      statusCode: 200,
      payload: {
        ok: true,
        duplicate: mutRes.result.duplicate,
        targetUserId: mutRes.result.grant.targetUserId,
        balanceBefore: mutRes.result.grant.balanceBefore,
        balanceAfter: mutRes.result.grant.balanceAfter,
        delta: mutRes.result.grant.delta,
        grant: mutRes.result.grant,
      },
    };
  } catch (err) {
    console.error('[handleAdminSpinAction] unexpected error:', err);
    return {
      statusCode: 500,
      payload: { ok: false, error: 'Lucky Spin admin action failed.' },
    };
  }
}

export async function handleGamesStatus(authHeader: string): Promise<HandlerResult> {
  try {
    const auth = await resolveAuthenticatedArcadeUser(authHeader);
    if (!auth.ok) {
      return { statusCode: auth.statusCode, payload: { ok: false, error: auth.error } };
    }

    const [ticketInfo, gamesSettings, spinSettings, recentSpinsRaw] = await Promise.all([
      getTicketBalanceForUser(auth.resolvedUserId),
      readShopGamesHubSettingsFromDb(),
      readShopSpinWheelSettingsFromDb(),
      loadUserSpinHistory(auth.candidateUserIds, supabaseAdmin, 30),
    ]);

    const luckyData = await getLuckySpinEligibilityForUserServer({
      candidateUserIds: auth.candidateUserIds,
      primaryUserId: auth.resolvedUserId,
      userPhone: auth.resolvedPhone,
      userEmail: auth.resolvedEmail,
      settings: spinSettings,
      db: supabaseAdmin,
    });

    // Also include fallback spins (if 23514 prevented DB insert on older live schema)
    const spinMap = new Map<string, HubSpinHistoryRecord>();
    for (const s of recentSpinsRaw) {
      if (s.id) spinMap.set(s.id, s);
    }
    const idSet = new Set(auth.candidateUserIds);
    for (const s of luckyData.store.spins) {
      if (idSet.has(s.userId) && s.id && !spinMap.has(s.id)) {
        spinMap.set(s.id, s);
      }
    }
    const recentSpins = Array.from(spinMap.values())
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 30);

    let recentSessions: GameSessionSummary[] = [];

    if (ticketInfo.schemaNeedsMigration) {
      const { state } = await readFallbackArcadeState();
      recentSessions = Object.values(state.sessions)
        .filter((s) => s.userId === auth.resolvedUserId)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
        .slice(0, 20)
        .map((s) => ({
          id: s.id,
          gameId: s.gameId,
          status: s.status,
          score: s.score,
          rewardTier: s.rewardTier,
          rewardMmk: Math.min(MAX_GAME_REWARD_MMK, Math.max(0, s.rewardMmk || 0)),
          startedAt: s.startedAt,
          completedAt: s.completedAt,
        }));
    } else {
      const { data: sessionRows } = await supabaseAdmin
        .from('game_play_sessions')
        .select('id, game_id, status, score, reward_tier, reward_mmk, started_at, completed_at')
        .eq('user_id', auth.resolvedUserId)
        .order('created_at', { ascending: false })
        .limit(20);
      recentSessions = (sessionRows || []).map((r) => mapSessionRow(r));
    }

    const spinSegments = mapSpinWheelSegmentsToHubSegments(spinSettings);

    return {
      statusCode: 200,
      payload: {
        ok: true,
        walletBalance: auth.walletBalance,
        ticketBalance: ticketInfo.ticketBalance,
        spinChanceBalance: luckyData.eligibility.remainingSpinsToday ?? 0,
        ticketPacks: GAME_TICKET_PACKS,
        games: gamesSettings.games,
        globalEnabled: gamesSettings.globalEnabled,
        recentSessions,
        recentSpins,
        spinSegments,
        spinWheelSettings: spinSettings,
        luckySpin: {
          todayKey: luckyData.todayKey,
          todayApprovedDepositMmk: luckyData.todayApprovedDepositMmk,
          spinsUsedToday: luckyData.spinsUsedToday,
          adminBonusSpinsToday: luckyData.adminBonusSpinsToday,
          rechargeEarnedSpinsToday: luckyData.eligibility.rechargeEarnedSpinsToday,
          earnedSpinsToday: luckyData.eligibility.earnedSpinsToday,
          remainingSpinsToday: luckyData.eligibility.remainingSpinsToday,
          maxSpinsPerDay: luckyData.eligibility.maxSpinsPerDay,
          canSpin: luckyData.eligibility.canSpin,
          blockReason: luckyData.eligibility.blockReason,
        },
        schemaNeedsMigration: ticketInfo.schemaNeedsMigration,
        unlimitedPlays: true,
        maxRewardMmk: MAX_GAME_REWARD_MMK,
      },
    };
  } catch (err) {
    console.error('[handleGamesStatus] unexpected error:', err);
    return {
      statusCode: 500,
      payload: {
        ok: false,
        error: 'Failed to load games status',
      },
    };
  }
}

export async function handlePurchaseGameTickets(
  authHeader: string,
  rawBody: unknown,
): Promise<HandlerResult> {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const packIdRaw = normalizeTextField(body.packId, 24) || '';
  const requestId = normalizeTextField(body.requestId, 96) || '';

  if (!isValidTicketPackId(packIdRaw)) {
    return {
      statusCode: 400,
      payload: { ok: false, error: 'Invalid ticket pack selected.' },
    };
  }
  if (!requestId || !/^[a-zA-Z0-9_-]{8,96}$/.test(requestId)) {
    return {
      statusCode: 400,
      payload: { ok: false, error: 'Invalid purchase requestId.' },
    };
  }

  // Server-authoritative pack lookup — NEVER trust client price or ticket count
  const pack = GAME_TICKET_PACK_MAP[packIdRaw];

  if (inFlightGamePurchaseIds.has(requestId)) {
    return {
      statusCode: 409,
      payload: { ok: false, error: 'Purchase is already being processed. Please wait.' },
    };
  }

  inFlightGamePurchaseIds.add(requestId);
  try {
    const auth = await resolveAuthenticatedArcadeUser(authHeader);
    if (!auth.ok) {
      return { statusCode: auth.statusCode, payload: { ok: false, error: auth.error } };
    }

    // Check dedicated table idempotency first
    const existingRes = await supabaseAdmin
      .from('game_ticket_purchases')
      .select('id, user_id, pack_id, tickets_added, cost_mmk, new_wallet, new_tickets')
      .eq('id', requestId)
      .maybeSingle();

    const useFallback = Boolean(existingRes.error && isMissingArcadeRelationError(existingRes.error));

    if (!useFallback && existingRes.error) {
      console.error('[handlePurchaseGameTickets] verify error:', existingRes.error.message);
      return {
        statusCode: 500,
        payload: { ok: false, error: 'Could not verify purchase.' },
      };
    }

    if (!useFallback && existingRes.data) {
      if (existingRes.data.user_id !== auth.resolvedUserId) {
        return {
          statusCode: 409,
          payload: { ok: false, error: 'Duplicate purchase ID.' },
        };
      }
      const latestTickets = await getTicketBalanceForUser(auth.resolvedUserId);
      return {
        statusCode: 200,
        payload: {
          ok: true,
          duplicate: true,
          requestId,
          packId: existingRes.data.pack_id,
          ticketsAdded: Number(existingRes.data.tickets_added),
          costMmk: Number(existingRes.data.cost_mmk),
          walletBalance: auth.walletBalance,
          ticketBalance: latestTickets.ticketBalance,
        },
      };
    }

    if (useFallback) {
      return await withArcadeFallbackLock(async () => {
        const freshAuth = await resolveAuthenticatedArcadeUser(authHeader);
        if (!freshAuth.ok) {
          return { statusCode: freshAuth.statusCode, payload: { ok: false, error: freshAuth.error } };
        }
        const { supportContact, state } = await readFallbackArcadeState();
        const dup = state.purchases[requestId];
        if (dup) {
          if (dup.userId !== freshAuth.resolvedUserId) {
            return { statusCode: 409, payload: { ok: false, error: 'Duplicate purchase ID.' } };
          }
          return {
            statusCode: 200,
            payload: {
              ok: true,
              duplicate: true,
              requestId,
              packId: dup.packId,
              ticketsAdded: dup.ticketsAdded,
              costMmk: dup.costMmk,
              walletBalance: freshAuth.walletBalance,
              ticketBalance: Math.max(0, Math.floor(Number(state.tickets[freshAuth.resolvedUserId]) || 0)),
              schemaNeedsMigration: true,
            },
          };
        }

        if (freshAuth.walletBalance < pack.priceMmk) {
          return {
            statusCode: 400,
            payload: {
              ok: false,
              walletBalance: freshAuth.walletBalance,
              ticketBalance: Math.max(0, Math.floor(Number(state.tickets[freshAuth.resolvedUserId]) || 0)),
              error: `MMK Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။ (${pack.priceMmk.toLocaleString()} MMK လိုအပ်သည်)`,
            },
          };
        }

        const walletRes = await adjustUserWalletOnServer({
          userId: freshAuth.resolvedUserId,
          userPhone: freshAuth.resolvedPhone,
          userEmail: freshAuth.resolvedEmail,
          deltaMmk: -pack.priceMmk,
        });
        if (!walletRes.ok) {
          return {
            statusCode: 400,
            payload: {
              ok: false,
              walletBalance: freshAuth.walletBalance,
              error: walletRes.error || 'Wallet deduction failed.',
            },
          };
        }

        const newWallet = walletRes.newBalance ?? Math.max(0, freshAuth.walletBalance - pack.priceMmk);
        const prevTickets = Math.max(0, Math.floor(Number(state.tickets[freshAuth.resolvedUserId]) || 0));
        const newTickets = prevTickets + pack.tickets;

        state.tickets[freshAuth.resolvedUserId] = newTickets;
        state.purchases[requestId] = {
          id: requestId,
          userId: freshAuth.resolvedUserId,
          packId: pack.id,
          ticketsAdded: pack.tickets,
          costMmk: pack.priceMmk,
          previousWallet: freshAuth.walletBalance,
          newWallet,
          previousTickets: prevTickets,
          newTickets,
          createdAt: new Date().toISOString(),
        };

        try {
          await writeFallbackArcadeState(supportContact, state);
        } catch (writeErr) {
          // Roll back wallet deduction immediately if ticket persistence failed
          await adjustUserWalletOnServer({
            userId: freshAuth.resolvedUserId,
            userPhone: freshAuth.resolvedPhone,
            userEmail: freshAuth.resolvedEmail,
            deltaMmk: pack.priceMmk,
          });
          throw writeErr;
        }

        return {
          statusCode: 200,
          payload: {
            ok: true,
            requestId,
            packId: pack.id,
            ticketsAdded: pack.tickets,
            costMmk: pack.priceMmk,
            walletBalance: newWallet,
            ticketBalance: newTickets,
            schemaNeedsMigration: true,
          },
        };
      });
    }

    // Primary dedicated tables path
    if (auth.walletBalance < pack.priceMmk) {
      const latestTickets = await getTicketBalanceForUser(auth.resolvedUserId);
      return {
        statusCode: 400,
        payload: {
          ok: false,
          walletBalance: auth.walletBalance,
          ticketBalance: latestTickets.ticketBalance,
          error: `MMK Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။ (${pack.priceMmk.toLocaleString()} MMK လိုအပ်သည်)`,
        },
      };
    }

    const walletRes = await adjustUserWalletOnServer({
      userId: auth.resolvedUserId,
      userPhone: auth.resolvedPhone,
      userEmail: auth.resolvedEmail,
      deltaMmk: -pack.priceMmk,
    });
    if (!walletRes.ok) {
      return {
        statusCode: 400,
        payload: {
          ok: false,
          walletBalance: auth.walletBalance,
          error: walletRes.error || 'Wallet deduction failed.',
        },
      };
    }

    const newWallet = walletRes.newBalance ?? Math.max(0, auth.walletBalance - pack.priceMmk);
    const ticketRes = await adjustUserTicketBalanceAtomic(auth.resolvedUserId, pack.tickets);
    if (!ticketRes.ok) {
      // Roll back wallet deduction immediately
      await adjustUserWalletOnServer({
        userId: auth.resolvedUserId,
        userPhone: auth.resolvedPhone,
        userEmail: auth.resolvedEmail,
        deltaMmk: pack.priceMmk,
      });
      return {
        statusCode: 500,
        payload: {
          ok: false,
          walletBalance: auth.walletBalance,
          error: ticketRes.error || 'Failed to add game tickets.',
        },
      };
    }

    const nowIso = new Date().toISOString();
    await supabaseAdmin.from('game_ticket_purchases').insert({
      id: requestId,
      user_id: auth.resolvedUserId,
      pack_id: pack.id,
      tickets_added: pack.tickets,
      cost_mmk: pack.priceMmk,
      previous_wallet: auth.walletBalance,
      new_wallet: newWallet,
      previous_tickets: ticketRes.previousTickets,
      new_tickets: ticketRes.newTickets,
      created_at: nowIso,
    });

    return {
      statusCode: 200,
      payload: {
        ok: true,
        requestId,
        packId: pack.id,
        ticketsAdded: pack.tickets,
        costMmk: pack.priceMmk,
        walletBalance: newWallet,
        ticketBalance: ticketRes.newTickets,
        schemaNeedsMigration: false,
      },
    };
  } catch (err) {
    console.error('[handlePurchaseGameTickets] unexpected error:', err);
    return {
      statusCode: 500,
      payload: {
        ok: false,
        error: 'Ticket purchase failed.',
      },
    };
  } finally {
    inFlightGamePurchaseIds.delete(requestId);
  }
}

export async function handleStartGameSession(
  authHeader: string,
  rawBody: unknown,
): Promise<HandlerResult> {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const gameIdRaw = normalizeTextField(body.gameId, 40) || '';
  const requestId = normalizeTextField(body.requestId, 96) || '';

  if (!isValidArcadeScoreGameId(gameIdRaw) || !ALLOWED_SCORE_MINI_GAME_IDS.has(gameIdRaw)) {
    return {
      statusCode: 400,
      payload: { ok: false, error: 'Unsupported score game ID.' },
    };
  }
  if (!requestId || !/^[a-zA-Z0-9_-]{8,96}$/.test(requestId)) {
    return {
      statusCode: 400,
      payload: { ok: false, error: 'Invalid session requestId.' },
    };
  }

  if (inFlightGameSessionIds.has(requestId)) {
    return {
      statusCode: 409,
      payload: { ok: false, error: 'Starting session. Please wait.' },
    };
  }

  inFlightGameSessionIds.add(requestId);
  try {
    const auth = await resolveAuthenticatedArcadeUser(authHeader);
    if (!auth.ok) {
      return { statusCode: auth.statusCode, payload: { ok: false, error: auth.error } };
    }

    const gamesSettings = await readShopGamesHubSettingsFromDb();
    if (!gamesSettings.globalEnabled || !gamesSettings.games[gameIdRaw]?.enabled) {
      return {
        statusCode: 403,
        payload: { ok: false, error: 'This game is currently unavailable.' },
      };
    }

    const existingRes = await supabaseAdmin
      .from('game_play_sessions')
      .select('id, user_id, game_id, status, started_at')
      .eq('id', requestId)
      .maybeSingle();

    const useFallback = Boolean(existingRes.error && isMissingArcadeRelationError(existingRes.error));
    if (!useFallback && existingRes.error) {
      console.error('[handleStartGameSession] verify error:', existingRes.error.message);
      return {
        statusCode: 500,
        payload: { ok: false, error: 'Could not verify session.' },
      };
    }

    if (!useFallback && existingRes.data) {
      if (existingRes.data.user_id !== auth.resolvedUserId) {
        return { statusCode: 409, payload: { ok: false, error: 'Duplicate session ID.' } };
      }
      const ticketInfo = await getTicketBalanceForUser(auth.resolvedUserId);
      return {
        statusCode: 200,
        payload: {
          ok: true,
          duplicate: true,
          sessionId: existingRes.data.id,
          gameId: existingRes.data.game_id,
          startedAt: existingRes.data.started_at,
          walletBalance: auth.walletBalance,
          ticketBalance: ticketInfo.ticketBalance,
        },
      };
    }

    const nowIso = new Date().toISOString();

    if (useFallback) {
      return await withArcadeFallbackLock(async () => {
        const { supportContact, state } = await readFallbackArcadeState();
        const dup = state.sessions[requestId];
        if (dup) {
          if (dup.userId !== auth.resolvedUserId) {
            return { statusCode: 409, payload: { ok: false, error: 'Duplicate session ID.' } };
          }
          return {
            statusCode: 200,
            payload: {
              ok: true,
              duplicate: true,
              sessionId: dup.id,
              gameId: dup.gameId,
              startedAt: dup.startedAt,
              walletBalance: auth.walletBalance,
              ticketBalance: Math.max(0, Math.floor(Number(state.tickets[auth.resolvedUserId]) || 0)),
              schemaNeedsMigration: true,
            },
          };
        }

        const prevTickets = Math.max(0, Math.floor(Number(state.tickets[auth.resolvedUserId]) || 0));
        if (prevTickets < TICKET_COST_PER_PLAY) {
          return {
            statusCode: 400,
            payload: {
              ok: false,
              walletBalance: auth.walletBalance,
              ticketBalance: prevTickets,
              error: 'Ticket မရှိသေးပါ။ ကစားရန် Ticket (350 MMK) အရင်ဝယ်ယူပေးပါ။',
            },
          };
        }

        const newTickets = prevTickets - TICKET_COST_PER_PLAY;
        state.tickets[auth.resolvedUserId] = newTickets;
        state.sessions[requestId] = {
          id: requestId,
          userId: auth.resolvedUserId,
          gameId: gameIdRaw,
          ticketCost: TICKET_COST_PER_PLAY,
          status: 'active',
          score: null,
          rewardTier: null,
          rewardMmk: 0,
          startedAt: nowIso,
          completedAt: null,
          createdAt: nowIso,
        };
        await writeFallbackArcadeState(supportContact, state);

        return {
          statusCode: 200,
          payload: {
            ok: true,
            sessionId: requestId,
            gameId: gameIdRaw,
            startedAt: nowIso,
            walletBalance: auth.walletBalance,
            ticketBalance: newTickets,
            schemaNeedsMigration: true,
          },
        };
      });
    }

    // Primary dedicated tables path
    const decRes = await adjustUserTicketBalanceAtomic(auth.resolvedUserId, -TICKET_COST_PER_PLAY);
    if (!decRes.ok) {
      return {
        statusCode: 400,
        payload: {
          ok: false,
          walletBalance: auth.walletBalance,
          ticketBalance: decRes.ticketBalance,
          error: decRes.error || 'Ticket မလုံလောက်ပါ။ Ticket အရင်ဝယ်ယူပေးပါ။',
        },
      };
    }

    const insertSessionRes = await supabaseAdmin.from('game_play_sessions').insert({
      id: requestId,
      user_id: auth.resolvedUserId,
      game_id: gameIdRaw,
      ticket_cost: TICKET_COST_PER_PLAY,
      status: 'active',
      reward_mmk: 0,
      started_at: nowIso,
      created_at: nowIso,
    });

    if (insertSessionRes.error) {
      console.error('[handleStartGameSession] insert error:', insertSessionRes.error.message);
      // Refund the ticket immediately if session insert failed
      await adjustUserTicketBalanceAtomic(auth.resolvedUserId, TICKET_COST_PER_PLAY);
      return {
        statusCode: 500,
        payload: {
          ok: false,
          walletBalance: auth.walletBalance,
          ticketBalance: decRes.previousTickets,
          error: 'Could not start game session.',
        },
      };
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        sessionId: requestId,
        gameId: gameIdRaw,
        startedAt: nowIso,
        walletBalance: auth.walletBalance,
        ticketBalance: decRes.newTickets,
        schemaNeedsMigration: false,
      },
    };
  } catch (err) {
    console.error('[handleStartGameSession] unexpected error:', err);
    return {
      statusCode: 500,
      payload: {
        ok: false,
        error: 'Failed to start game session.',
      },
    };
  } finally {
    inFlightGameSessionIds.delete(requestId);
  }
}

export async function handleCompleteGameSession(
  authHeader: string,
  rawBody: unknown,
): Promise<HandlerResult> {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;
  const sessionId = normalizeTextField(body.sessionId, 96) || '';
  const rawScore = Number(body.score);

  if (!sessionId || !/^[a-zA-Z0-9_-]{8,96}$/.test(sessionId)) {
    return { statusCode: 400, payload: { ok: false, error: 'Invalid sessionId.' } };
  }
  if (!Number.isFinite(rawScore) || rawScore < 0) {
    return { statusCode: 400, payload: { ok: false, error: 'Invalid score value.' } };
  }

  if (inFlightGameCompleteIds.has(sessionId)) {
    return {
      statusCode: 409,
      payload: { ok: false, error: 'Claiming reward. Please wait.' },
    };
  }

  inFlightGameCompleteIds.add(sessionId);
  try {
    const auth = await resolveAuthenticatedArcadeUser(authHeader);
    if (!auth.ok) {
      return { statusCode: auth.statusCode, payload: { ok: false, error: auth.error } };
    }

    const sessionRes = await supabaseAdmin
      .from('game_play_sessions')
      .select('id, user_id, game_id, status, score, reward_tier, reward_mmk, started_at, completed_at')
      .eq('id', sessionId)
      .maybeSingle();

    const useFallback = Boolean(sessionRes.error && isMissingArcadeRelationError(sessionRes.error));
    if (!useFallback && sessionRes.error) {
      console.error('[handleCompleteGameSession] load error:', sessionRes.error.message);
      return {
        statusCode: 500,
        payload: { ok: false, error: 'Could not load session.' },
      };
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    if (useFallback) {
      return await withArcadeFallbackLock(async () => {
        const freshAuth = await resolveAuthenticatedArcadeUser(authHeader);
        if (!freshAuth.ok) {
          return { statusCode: freshAuth.statusCode, payload: { ok: false, error: freshAuth.error } };
        }
        const { supportContact, state } = await readFallbackArcadeState();
        const sess = state.sessions[sessionId];
        if (!sess) {
          return { statusCode: 404, payload: { ok: false, error: 'Play session not found.' } };
        }
        if (sess.userId !== freshAuth.resolvedUserId) {
          return { statusCode: 403, payload: { ok: false, error: 'Session belongs to another account.' } };
        }
        const ticketBalance = Math.max(0, Math.floor(Number(state.tickets[freshAuth.resolvedUserId]) || 0));

        if (sess.status === 'completed') {
          return {
            statusCode: 200,
            payload: {
              ok: true,
              duplicate: true,
              sessionId: sess.id,
              gameId: sess.gameId,
              score: sess.score ?? 0,
              tier: sess.rewardTier ?? 'none',
              rewardMmk: Math.min(MAX_GAME_REWARD_MMK, Math.max(0, sess.rewardMmk || 0)),
              walletBalance: freshAuth.walletBalance,
              ticketBalance,
              schemaNeedsMigration: true,
            },
          };
        }

        const config = getMiniGameConfig(sess.gameId);
        const startedMs = Date.parse(sess.startedAt) || nowMs;
        if (nowMs - startedMs < config.minDurationMs) {
          return {
            statusCode: 400,
            payload: { ok: false, error: 'Game ended too quickly to claim a reward.' },
          };
        }

        // Strict server-side score clamping & universal reward calculation (hard max 1,000 MMK)
        const evaluated = evaluateGameReward(sess.gameId, rawScore);
        const rewardMmk = Math.min(MAX_GAME_REWARD_MMK, Math.max(0, evaluated.rewardMmk));

        // Mark completed FIRST before crediting wallet (one-time claim guarantee)
        sess.status = 'completed';
        sess.score = evaluated.clampedScore;
        sess.rewardTier = evaluated.tier;
        sess.rewardMmk = rewardMmk;
        sess.completedAt = nowIso;
        await writeFallbackArcadeState(supportContact, state);

        let newWallet = freshAuth.walletBalance;
        if (rewardMmk > 0) {
          const creditRes = await adjustUserWalletOnServer({
            userId: freshAuth.resolvedUserId,
            userPhone: freshAuth.resolvedPhone,
            userEmail: freshAuth.resolvedEmail,
            deltaMmk: rewardMmk,
          });
          if (!creditRes.ok) {
            // Roll back session status so legitimate user can retry claim
            sess.status = 'active';
            sess.completedAt = null;
            await writeFallbackArcadeState(supportContact, state);
            return {
              statusCode: 500,
              payload: { ok: false, error: creditRes.error || 'Could not credit reward.' },
            };
          }
          newWallet = creditRes.newBalance ?? freshAuth.walletBalance + rewardMmk;
        }

        return {
          statusCode: 200,
          payload: {
            ok: true,
            sessionId: sess.id,
            gameId: sess.gameId,
            score: evaluated.clampedScore,
            tier: evaluated.tier,
            rewardMmk,
            walletBalance: newWallet,
            ticketBalance,
            schemaNeedsMigration: true,
          },
        };
      });
    }

    // Primary dedicated tables path
    const sessRow = sessionRes.data;
    if (!sessRow) {
      return { statusCode: 404, payload: { ok: false, error: 'Play session not found.' } };
    }
    if (sessRow.user_id !== auth.resolvedUserId) {
      return { statusCode: 403, payload: { ok: false, error: 'Session belongs to another account.' } };
    }
    const ticketInfo = await getTicketBalanceForUser(auth.resolvedUserId);

    if (sessRow.status === 'completed') {
      return {
        statusCode: 200,
        payload: {
          ok: true,
          duplicate: true,
          sessionId: sessRow.id,
          gameId: sessRow.game_id,
          score: Number(sessRow.score) || 0,
          tier: (sessRow.reward_tier as GameRewardTier) || 'none',
          rewardMmk: Math.min(MAX_GAME_REWARD_MMK, Math.max(0, Number(sessRow.reward_mmk) || 0)),
          walletBalance: auth.walletBalance,
          ticketBalance: ticketInfo.ticketBalance,
          schemaNeedsMigration: false,
        },
      };
    }

    const gameId = sessRow.game_id as MiniGameId;
    if (!isValidMiniGameId(gameId)) {
      return { statusCode: 400, payload: { ok: false, error: 'Invalid session game ID.' } };
    }

    const config = DEFAULT_MINI_GAME_CONFIGS[gameId];
    const startedMs = Date.parse(sessRow.started_at) || nowMs;
    if (nowMs - startedMs < config.minDurationMs) {
      return {
        statusCode: 400,
        payload: { ok: false, error: 'Game ended too quickly to claim a reward.' },
      };
    }

    const evaluated = evaluateGameReward(gameId, rawScore);
    const rewardMmk = Math.min(MAX_GAME_REWARD_MMK, Math.max(0, evaluated.rewardMmk));

    // Atomic CAS mark completed FIRST so concurrent replays can never double-credit
    const completeRes = await supabaseAdmin
      .from('game_play_sessions')
      .update({
        status: 'completed',
        score: evaluated.clampedScore,
        reward_tier: evaluated.tier,
        reward_mmk: rewardMmk,
        completed_at: nowIso,
      })
      .eq('id', sessionId)
      .eq('user_id', auth.resolvedUserId)
      .eq('status', 'active')
      .select('id, score, reward_tier, reward_mmk')
      .maybeSingle();

    if (completeRes.error) {
      console.error('[handleCompleteGameSession] finalize error:', completeRes.error.message);
      return {
        statusCode: 500,
        payload: { ok: false, error: 'Could not finalize session.' },
      };
    }
    if (!completeRes.data) {
      // Another concurrent request already finalized this session
      const reloadRes = await supabaseAdmin
        .from('game_play_sessions')
        .select('id, game_id, score, reward_tier, reward_mmk')
        .eq('id', sessionId)
        .maybeSingle();
      const latestAuth = await resolveAuthenticatedArcadeUser(authHeader);
      return {
        statusCode: 200,
        payload: {
          ok: true,
          duplicate: true,
          sessionId,
          gameId,
          score: Number(reloadRes.data?.score) || evaluated.clampedScore,
          tier: (reloadRes.data?.reward_tier as GameRewardTier) || evaluated.tier,
          rewardMmk: Math.min(MAX_GAME_REWARD_MMK, Math.max(0, Number(reloadRes.data?.reward_mmk) || 0)),
          walletBalance: latestAuth.ok ? latestAuth.walletBalance : auth.walletBalance,
          ticketBalance: ticketInfo.ticketBalance,
          schemaNeedsMigration: false,
        },
      };
    }

    let newWallet = auth.walletBalance;
    if (rewardMmk > 0) {
      const creditRes = await adjustUserWalletOnServer({
        userId: auth.resolvedUserId,
        userPhone: auth.resolvedPhone,
        userEmail: auth.resolvedEmail,
        deltaMmk: rewardMmk,
      });
      if (!creditRes.ok) {
        // Roll back status to active so user can safely retry
        await supabaseAdmin
          .from('game_play_sessions')
          .update({ status: 'active', completed_at: null })
          .eq('id', sessionId)
          .eq('user_id', auth.resolvedUserId);
        return {
          statusCode: 500,
          payload: { ok: false, error: creditRes.error || 'Could not credit reward.' },
        };
      }
      newWallet = creditRes.newBalance ?? auth.walletBalance + rewardMmk;
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        sessionId,
        gameId,
        score: evaluated.clampedScore,
        tier: evaluated.tier,
        rewardMmk,
        walletBalance: newWallet,
        ticketBalance: ticketInfo.ticketBalance,
        schemaNeedsMigration: false,
      },
    };
  } catch (err) {
    console.error('[handleCompleteGameSession] unexpected error:', err);
    return {
      statusCode: 500,
      payload: {
        ok: false,
        error: 'Reward claim failed.',
      },
    };
  } finally {
    inFlightGameCompleteIds.delete(sessionId);
  }
}

export async function handleGameRoundSettle(
  _authHeader: string,
  _rawBody: unknown,
): Promise<HandlerResult> {
  return {
    statusCode: 410,
    payload: {
      ok: false,
      error:
        'Old betting games have been retired. Use /api/customer/history?action=games-tickets-purchase and games-session-* endpoints.',
    },
  };
}

const GIFT_CODE_META_PREFIX = 'gcsplit_';
const GIFT_CODE_INTERNAL_CODE_PREFIX = 'SYS-';

const GIFT_CODE_SELECT_BASE =
  'id, code, amount_mmk, max_uses, used_count, per_user_limit, expires_at, note, is_active, created_at, updated_at';
const GIFT_CODE_SELECT_WITH_SPLIT = `${GIFT_CODE_SELECT_BASE}, code_type, total_pool_mmk, paid_out_mmk`;

interface GiftCodeDbRow {
  id: string;
  code: string;
  code_type?: string | null;
  amount_mmk: number;
  total_pool_mmk?: number | null;
  paid_out_mmk?: number | null;
  max_uses: number;
  used_count: number;
  per_user_limit: number;
  expires_at: string | null;
  note: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface GiftCodeRedemptionDbRow {
  id: string;
  gift_code_id: string;
  code: string;
  user_id: string;
  user_name: string | null;
  user_phone: string | null;
  user_email: string | null;
  amount_mmk: number;
  previous_wallet: number;
  new_wallet: number;
  slice_index?: number | null;
  created_at: string;
}

interface RandomSplitMetaClaim {
  userId: string;
  redemptionId: string;
  amountMmk: number;
  claimedAt: string;
}

interface RandomSplitMetaPayload {
  _kind: 'random_split_meta';
  v: 1;
  parentId: string;
  totalPoolMmk: number;
  paidOutMmk: number;
  slices: number[];
  claims: Record<string, RandomSplitMetaClaim>;
}

interface SystemGiftCodeEntry {
  id: string;
  code: string;
  codeType: GiftCodeType;
  amountMmk: number;
  totalPoolMmk: number;
  paidOutMmk: number;
  maxUses: number;
  usedCount: number;
  perUserLimit: number;
  expiresAt: string | null;
  note: string | null;
  isActive: boolean;
  slices?: number[];
  createdAt: string;
  updatedAt: string;
}

interface SystemGiftCodeRedemptionEntry {
  id: string;
  giftCodeId: string;
  code: string;
  userId: string;
  candidateUserIds?: string[];
  userName: string | null;
  userPhone: string | null;
  userEmail: string | null;
  amountMmk: number;
  previousWallet: number;
  newWallet: number;
  sliceIndex: number | null;
  requestId: string | null;
  createdAt: string;
}

interface SystemGiftCodeStorePayload {
  _kind: 'sys_gift_codes_v1';
  v: 1;
  codes: SystemGiftCodeEntry[];
  redemptions: SystemGiftCodeRedemptionEntry[];
}

function createEmptySystemGiftCodeStore(): SystemGiftCodeStorePayload {
  return {
    _kind: 'sys_gift_codes_v1',
    v: 1,
    codes: [],
    redemptions: [],
  };
}

function parseSystemGiftCodeStore(raw: unknown): SystemGiftCodeStorePayload {
  if (typeof raw !== 'string' || !raw.trim().startsWith('{')) {
    return createEmptySystemGiftCodeStore();
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || parsed._kind !== 'sys_gift_codes_v1') {
      return createEmptySystemGiftCodeStore();
    }
    const rawCodes = Array.isArray(parsed.codes) ? parsed.codes : [];
    const rawRedemptions = Array.isArray(parsed.redemptions) ? parsed.redemptions : [];
    const codes: SystemGiftCodeEntry[] = [];
    for (const c of rawCodes) {
      if (!c || typeof c !== 'object') continue;
      const obj = c as Record<string, unknown>;
      const code = normalizeGiftCode(typeof obj.code === 'string' ? obj.code : '');
      const id = String(obj.id || '').trim();
      if (!id || !code) continue;
      const codeType: GiftCodeType =
        obj.codeType === 'random_split' || Array.isArray(obj.slices) ? 'random_split' : 'fixed';
      const maxUses = Math.max(1, Math.floor(Number(obj.maxUses) || 1));
      const usedCount = Math.max(0, Math.floor(Number(obj.usedCount) || 0));
      const totalPoolMmk = Math.max(0, Math.round(Number(obj.totalPoolMmk ?? obj.amountMmk) || 0));
      const amountMmk =
        codeType === 'random_split'
          ? totalPoolMmk
          : Math.max(0, Math.round(Number(obj.amountMmk) || 0));
      const paidOutMmk = Math.max(0, Math.round(Number(obj.paidOutMmk) || 0));
      codes.push({
        id,
        code,
        codeType,
        amountMmk,
        totalPoolMmk: codeType === 'random_split' ? totalPoolMmk : amountMmk * maxUses,
        paidOutMmk,
        maxUses,
        usedCount,
        perUserLimit:
          codeType === 'random_split'
            ? 1
            : Math.max(1, Math.floor(Number(obj.perUserLimit) || 1)),
        expiresAt: typeof obj.expiresAt === 'string' && obj.expiresAt ? obj.expiresAt : null,
        note: typeof obj.note === 'string' && obj.note ? obj.note : null,
        isActive: obj.isActive !== false,
        slices: Array.isArray(obj.slices)
          ? obj.slices.map((s) => Math.max(0, Math.round(Number(s) || 0)))
          : undefined,
        createdAt: String(obj.createdAt || new Date().toISOString()),
        updatedAt: String(obj.updatedAt || obj.createdAt || new Date().toISOString()),
      });
    }
    const redemptions: SystemGiftCodeRedemptionEntry[] = [];
    for (const r of rawRedemptions) {
      if (!r || typeof r !== 'object') continue;
      const obj = r as Record<string, unknown>;
      const id = String(obj.id || '').trim();
      const giftCodeId = String(obj.giftCodeId || '').trim();
      if (!id || !giftCodeId) continue;
      redemptions.push({
        id,
        giftCodeId,
        code: normalizeGiftCode(typeof obj.code === 'string' ? obj.code : ''),
        userId: String(obj.userId || '').trim(),
        candidateUserIds: Array.isArray(obj.candidateUserIds)
          ? obj.candidateUserIds.map((v) => String(v || '').trim()).filter(Boolean)
          : undefined,
        userName: typeof obj.userName === 'string' ? obj.userName : null,
        userPhone: typeof obj.userPhone === 'string' ? obj.userPhone : null,
        userEmail: typeof obj.userEmail === 'string' ? obj.userEmail : null,
        amountMmk: Math.max(0, Math.round(Number(obj.amountMmk) || 0)),
        previousWallet: Math.max(0, Math.round(Number(obj.previousWallet) || 0)),
        newWallet: Math.max(0, Math.round(Number(obj.newWallet) || 0)),
        sliceIndex:
          typeof obj.sliceIndex === 'number' && Number.isFinite(obj.sliceIndex)
            ? Math.floor(obj.sliceIndex)
            : null,
        requestId: typeof obj.requestId === 'string' && obj.requestId ? obj.requestId : null,
        createdAt: String(obj.createdAt || new Date().toISOString()),
      });
    }
    return { _kind: 'sys_gift_codes_v1', v: 1, codes, redemptions };
  } catch {
    return createEmptySystemGiftCodeStore();
  }
}

function mapSystemGiftCodeEntry(entry: SystemGiftCodeEntry): GiftCodeRecord {
  const codeType: GiftCodeType = entry.codeType === 'random_split' ? 'random_split' : 'fixed';
  const maxUses = Math.max(0, Math.floor(Number(entry.maxUses) || 0));
  const usedCount = Math.max(0, Math.floor(Number(entry.usedCount) || 0));
  const totalPoolMmk =
    codeType === 'random_split'
      ? Math.max(0, Math.round(Number(entry.totalPoolMmk) || 0))
      : Math.max(0, Math.round(Number(entry.amountMmk) || 0)) * maxUses;
  const amountMmk =
    codeType === 'random_split'
      ? totalPoolMmk
      : Math.max(0, Math.round(Number(entry.amountMmk) || 0));
  const paidOutMmk =
    codeType === 'random_split'
      ? Math.max(0, Math.round(Number(entry.paidOutMmk) || 0))
      : amountMmk * usedCount;
  const remainingPoolMmk = Math.max(0, totalPoolMmk - paidOutMmk);

  const base = {
    id: entry.id,
    code: normalizeGiftCode(entry.code),
    codeType,
    amountMmk,
    totalPoolMmk,
    paidOutMmk,
    remainingPoolMmk,
    maxUses,
    usedCount,
    perUserLimit:
      codeType === 'random_split'
        ? 1
        : Math.max(1, Math.floor(Number(entry.perUserLimit) || 1)),
    expiresAt: entry.expiresAt || null,
    note: entry.note || null,
    isActive: entry.isActive !== false,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
  return {
    ...base,
    remainingUses: getGiftCodeRemainingUses(base),
    status: getGiftCodeStatus(base),
  };
}

function mapSystemRedemptionEntry(entry: SystemGiftCodeRedemptionEntry): GiftCodeRedemptionRecord {
  return {
    id: entry.id,
    giftCodeId: entry.giftCodeId,
    code: normalizeGiftCode(entry.code),
    userId: entry.userId,
    userName: entry.userName,
    userPhone: entry.userPhone,
    userEmail: entry.userEmail,
    amountMmk: Math.max(0, Math.round(Number(entry.amountMmk) || 0)),
    previousWallet: Math.max(0, Math.round(Number(entry.previousWallet) || 0)),
    newWallet: Math.max(0, Math.round(Number(entry.newWallet) || 0)),
    sliceIndex:
      typeof entry.sliceIndex === 'number' && Number.isFinite(entry.sliceIndex)
        ? Math.floor(entry.sliceIndex)
        : null,
    createdAt: entry.createdAt,
  };
}

async function loadSystemGiftCodeStore(db: SupabaseClient = supabaseAdmin): Promise<{
  exists: boolean;
  lastLoginAt: string | null;
  store: SystemGiftCodeStorePayload;
  error?: string;
}> {
  const { data, error } = await db
    .from('users_activity')
    .select('user_id, password_hash, last_login_at')
    .eq('user_id', GIFT_CODE_SYS_STORE_USER_ID)
    .maybeSingle();

  if (error) {
    return {
      exists: false,
      lastLoginAt: null,
      store: createEmptySystemGiftCodeStore(),
      error: error.message,
    };
  }
  if (!data) {
    return {
      exists: false,
      lastLoginAt: null,
      store: createEmptySystemGiftCodeStore(),
    };
  }
  const row = data as { password_hash?: unknown; last_login_at?: unknown };
  const rawHash = typeof row.password_hash === 'string' ? row.password_hash : '';
  const lastLoginAt = typeof row.last_login_at === 'string' ? row.last_login_at : null;
  return {
    exists: true,
    lastLoginAt,
    store: parseSystemGiftCodeStore(rawHash),
  };
}

async function saveSystemGiftCodeStoreCas(params: {
  db?: SupabaseClient;
  expectedExists: boolean;
  expectedLastLoginAt: string | null;
  nextStore: SystemGiftCodeStorePayload;
}): Promise<{ ok: boolean; conflict?: boolean; error?: string }> {
  const db = params.db ?? supabaseAdmin;
  const prevMs = params.expectedLastLoginAt ? Date.parse(params.expectedLastLoginAt) : 0;
  const nextIso = new Date(
    Math.max(Date.now(), Number.isFinite(prevMs) ? prevMs + 1 : 0),
  ).toISOString();
  const nextRawHash = JSON.stringify(params.nextStore);

  if (!params.expectedExists) {
    const ins = await db
      .from('users_activity')
      .insert({
        user_id: GIFT_CODE_SYS_STORE_USER_ID,
        account_name: '__SYSTEM_GIFT_CODES__',
        phone_number: GIFT_CODE_SYS_STORE_USER_ID,
        email: null,
        password_hash: nextRawHash,
        wallet_balance: 0,
        last_login_at: nextIso,
        created_at: nextIso,
      })
      .select('user_id')
      .maybeSingle();

    if (ins.error) {
      const errCode = String((ins.error as { code?: string }).code || '');
      if (errCode === '23505') {
        return { ok: true, conflict: true };
      }
      return { ok: false, error: ins.error.message };
    }
    return { ok: true };
  }

  // Use the compact last_login_at timestamp for CAS instead of password_hash so the
  // full JSON store is never encoded into PostgREST/Warp request URL headers.
  let query = db
    .from('users_activity')
    .update({
      password_hash: nextRawHash,
      last_login_at: nextIso,
    })
    .eq('user_id', GIFT_CODE_SYS_STORE_USER_ID);
  if (params.expectedLastLoginAt !== null) {
    query = query.eq('last_login_at', params.expectedLastLoginAt);
  } else {
    query = query.is('last_login_at', null);
  }
  const upd = await query.select('user_id').maybeSingle();
  if (upd.error) {
    return { ok: false, error: upd.error.message };
  }
  if (!upd.data) {
    return { ok: true, conflict: true };
  }
  return { ok: true };
}

async function mutateSystemGiftCodeStoreCas<T>(
  db: SupabaseClient,
  mutator: (
    store: SystemGiftCodeStorePayload,
  ) => { commit: false; result: T } | { commit: true; nextStore: SystemGiftCodeStorePayload; result: T },
): Promise<{ ok: true; result: T } | { ok: false; error: string }> {
  return withGiftCodeFallbackLock(GIFT_CODE_SYS_STORE_USER_ID, async () => {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const loaded = await loadSystemGiftCodeStore(db);
      if (loaded.error) {
        return { ok: false, error: loaded.error };
      }
      const outcome = mutator(loaded.store);
      if (!outcome.commit) {
        return { ok: true, result: outcome.result };
      }
      const saved = await saveSystemGiftCodeStoreCas({
        db,
        expectedExists: loaded.exists,
        expectedLastLoginAt: loaded.lastLoginAt,
        nextStore: outcome.nextStore,
      });
      if (!saved.ok) {
        return { ok: false, error: saved.error || 'Failed to update gift code store.' };
      }
      if (!saved.conflict) {
        return { ok: true, result: outcome.result };
      }
    }
    return { ok: false, error: 'Concurrent gift code store contention. Please retry.' };
  });
}

function isInternalSplitMetaRow(row: { id?: string | null; code?: string | null }): boolean {
  const idStr = String(row.id || '');
  const codeStr = normalizeGiftCode(row.code);
  return idStr.startsWith(GIFT_CODE_META_PREFIX) || codeStr.startsWith(GIFT_CODE_INTERNAL_CODE_PREFIX);
}

function parseRandomSplitMeta(rawNote: string | null | undefined): RandomSplitMetaPayload | null {
  if (typeof rawNote !== 'string' || !rawNote.trim().startsWith('{')) return null;
  try {
    const parsed = JSON.parse(rawNote) as Record<string, unknown>;
    if (!parsed || parsed._kind !== 'random_split_meta' || !Array.isArray(parsed.slices)) {
      return null;
    }
    const slices = parsed.slices.map((s) => Math.max(0, Math.round(Number(s) || 0)));
    const totalPoolMmk = Math.max(0, Math.round(Number(parsed.totalPoolMmk) || 0));
    const claims: Record<string, RandomSplitMetaClaim> = {};
    let computedPaid = 0;
    if (parsed.claims && typeof parsed.claims === 'object' && !Array.isArray(parsed.claims)) {
      for (const [k, v] of Object.entries(parsed.claims as Record<string, unknown>)) {
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          const obj = v as Record<string, unknown>;
          const amt = Math.max(0, Math.round(Number(obj.amountMmk) || 0));
          claims[k] = {
            userId: String(obj.userId || ''),
            redemptionId: String(obj.redemptionId || ''),
            amountMmk: amt,
            claimedAt: String(obj.claimedAt || ''),
          };
          computedPaid += amt;
        }
      }
    }
    const paidOutMmk = Math.max(computedPaid, Math.round(Number(parsed.paidOutMmk) || 0));
    return {
      _kind: 'random_split_meta',
      v: 1,
      parentId: String(parsed.parentId || ''),
      totalPoolMmk,
      paidOutMmk,
      slices,
      claims,
    };
  } catch {
    return null;
  }
}

function makeInternalMetaCode(parentId: string): string {
  const hash = crypto.createHash('sha256').update(parentId).digest('hex').slice(0, 20).toUpperCase();
  return `${GIFT_CODE_INTERNAL_CODE_PREFIX}${hash}`;
}

async function insertRandomSplitMetaRow(params: {
  parentId: string;
  totalPoolMmk: number;
  meta: RandomSplitMetaPayload;
  nowIso: string;
  db?: SupabaseClient;
}): Promise<{ ok: boolean }> {
  const db = params.db ?? supabaseAdmin;
  const metaId = `${GIFT_CODE_META_PREFIX}${params.parentId}`;
  const { error } = await db.from('gift_codes').insert({
    id: metaId,
    code: makeInternalMetaCode(params.parentId),
    amount_mmk: params.totalPoolMmk,
    max_uses: 1,
    used_count: 0,
    per_user_limit: 1,
    expires_at: '1970-01-01T00:00:00.000Z',
    note: JSON.stringify(params.meta),
    is_active: false,
    created_at: params.nowIso,
    updated_at: params.nowIso,
  });
  return { ok: !error };
}

function extractPostgrestErrorInfo(err: unknown): {
  code: string;
  lowerMsg: string;
} {
  if (!err) return { code: '', lowerMsg: '' };
  if (typeof err === 'string') {
    return { code: '', lowerMsg: err.toLowerCase() };
  }
  if (typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    const code = String(obj.code || '').trim().toUpperCase();
    const parts = [obj.message, obj.details, obj.hint]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join(' ');
    return { code, lowerMsg: parts.toLowerCase() };
  }
  return { code: '', lowerMsg: '' };
}

function isGiftCodesSplitSchemaMissing(err: unknown): boolean {
  const { code, lowerMsg } = extractPostgrestErrorInfo(err);
  if (!lowerMsg && !code) return false;
  const mentionsSplitIdentifier =
    lowerMsg.includes('code_type') ||
    lowerMsg.includes('total_pool_mmk') ||
    lowerMsg.includes('paid_out_mmk') ||
    lowerMsg.includes('gift_code_slices') ||
    lowerMsg.includes('slice_index');
  if (!mentionsSplitIdentifier) return false;
  return (
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    code === '42703' ||
    code === '42P01' ||
    lowerMsg.includes('does not exist') ||
    lowerMsg.includes('could not find') ||
    lowerMsg.includes('schema cache') ||
    lowerMsg.includes('column') ||
    lowerMsg.includes('relation')
  );
}

function isGiftCodesTablesMissing(err: unknown): boolean {
  if (isGiftCodesSplitSchemaMissing(err)) return false;
  const { code, lowerMsg } = extractPostgrestErrorInfo(err);
  if (!lowerMsg && !code) return false;
  // PostgREST PGRST204 & Postgres 42703 are missing-column errors on an existing table, NOT missing tables.
  if (code === 'PGRST204' || code === '42703') return false;
  if (
    lowerMsg.includes('column ') ||
    (lowerMsg.includes("'") && lowerMsg.includes(' column of '))
  ) {
    return false;
  }
  if (code === '42P01' || code === 'PGRST205') {
    if (
      lowerMsg.includes('gift_code_slices') &&
      !lowerMsg.includes('gift_code_redemptions') &&
      !lowerMsg.includes("'gift_codes'") &&
      !lowerMsg.includes('"gift_codes"')
    ) {
      return false;
    }
    return (
      !lowerMsg ||
      lowerMsg.includes('gift_codes') ||
      lowerMsg.includes('gift_code_redemptions')
    );
  }
  return (
    (lowerMsg.includes('gift_codes') || lowerMsg.includes('gift_code_redemptions')) &&
    (lowerMsg.includes('does not exist') ||
      lowerMsg.includes('could not find') ||
      lowerMsg.includes('schema cache'))
  );
}

async function selectGiftCodesRows(params: {
  limit: number;
  orderDesc: boolean;
  db?: SupabaseClient;
}): Promise<{
  rows: GiftCodeDbRow[];
  metaByParentId: Map<string, RandomSplitMetaPayload>;
  hasSplitColumns: boolean;
  tablesMissing?: boolean;
  error?: string;
}> {
  const db = params.db ?? supabaseAdmin;
  let hasSplitColumns = true;
  let res = await db
    .from('gift_codes')
    .select(GIFT_CODE_SELECT_WITH_SPLIT)
    .order('created_at', { ascending: !params.orderDesc })
    .limit(params.limit);

  if (res.error && isGiftCodesSplitSchemaMissing(res.error)) {
    hasSplitColumns = false;
    res = (await db
      .from('gift_codes')
      .select(GIFT_CODE_SELECT_BASE)
      .order('created_at', { ascending: !params.orderDesc })
      .limit(params.limit)) as unknown as typeof res;
  }

  if (res.error) {
    if (isGiftCodesTablesMissing(res.error)) {
      return {
        rows: [],
        metaByParentId: new Map(),
        hasSplitColumns: false,
        tablesMissing: true,
      };
    }
    return {
      rows: [],
      metaByParentId: new Map(),
      hasSplitColumns,
      error: res.error.message,
    };
  }

  const allRows = (res.data || []) as GiftCodeDbRow[];
  const metaByParentId = new Map<string, RandomSplitMetaPayload>();
  for (const row of allRows) {
    if (row.id.startsWith(GIFT_CODE_META_PREFIX)) {
      const parsed = parseRandomSplitMeta(row.note);
      if (parsed) {
        const parentId = parsed.parentId || row.id.slice(GIFT_CODE_META_PREFIX.length);
        metaByParentId.set(parentId, parsed);
      }
    }
  }

  // Ensure any gcsplit_* rows beyond the top limit are also loaded if needed
  const missingMetaParents = allRows
    .filter((r) => !isInternalSplitMetaRow(r) && !metaByParentId.has(r.id) && r.code_type !== 'fixed')
    .map((r) => `${GIFT_CODE_META_PREFIX}${r.id}`);
  if (missingMetaParents.length > 0 && missingMetaParents.length <= 200) {
    const extraMetaRes = await db
      .from('gift_codes')
      .select('id, note')
      .in('id', missingMetaParents);
    if (!extraMetaRes.error && Array.isArray(extraMetaRes.data)) {
      for (const mRow of extraMetaRes.data) {
        const parsed = parseRandomSplitMeta((mRow as { note?: string | null }).note);
        if (parsed) {
          const parentId =
            parsed.parentId || String((mRow as { id: string }).id).slice(GIFT_CODE_META_PREFIX.length);
          metaByParentId.set(parentId, parsed);
        }
      }
    }
  }

  return { rows: allRows, metaByParentId, hasSplitColumns };
}

async function selectGiftCodeByIdWithMeta(
  id: string,
  db: SupabaseClient = supabaseAdmin,
): Promise<{
  row: GiftCodeDbRow | null;
  meta: RandomSplitMetaPayload | null;
  hasSplitColumns: boolean;
  tablesMissing?: boolean;
  error?: string;
}> {
  let hasSplitColumns = true;
  let res = await db
    .from('gift_codes')
    .select(GIFT_CODE_SELECT_WITH_SPLIT)
    .eq('id', id)
    .maybeSingle();

  if (res.error && isGiftCodesSplitSchemaMissing(res.error)) {
    hasSplitColumns = false;
    res = (await db
      .from('gift_codes')
      .select(GIFT_CODE_SELECT_BASE)
      .eq('id', id)
      .maybeSingle()) as unknown as typeof res;
  }

  if (res.error) {
    if (isGiftCodesTablesMissing(res.error)) {
      return { row: null, meta: null, hasSplitColumns: false, tablesMissing: true };
    }
    return { row: null, meta: null, hasSplitColumns, error: res.error.message };
  }

  const row = (res.data as GiftCodeDbRow | null) || null;
  if (!row) {
    return { row: null, meta: null, hasSplitColumns };
  }

  let meta: RandomSplitMetaPayload | null = null;
  const metaRes = await db
    .from('gift_codes')
    .select('note')
    .eq('id', `${GIFT_CODE_META_PREFIX}${row.id}`)
    .maybeSingle();
  if (!metaRes.error && metaRes.data) {
    meta = parseRandomSplitMeta((metaRes.data as { note?: string | null }).note);
  }

  return { row, meta, hasSplitColumns };
}

function mapGiftCodeRow(
  row: GiftCodeDbRow,
  meta?: RandomSplitMetaPayload | null,
): GiftCodeRecord {
  const codeType: GiftCodeType =
    row.code_type === 'random_split' || Boolean(meta) ? 'random_split' : 'fixed';
  const maxUses = Math.max(0, Math.floor(Number(row.max_uses) || 0));
  const usedCount = Math.max(0, Math.floor(Number(row.used_count) || 0));

  let amountMmk = Math.max(0, Math.round(Number(row.amount_mmk) || 0));
  let totalPoolMmk = amountMmk * maxUses;
  let paidOutMmk = Math.max(
    0,
    Math.round(Number(row.paid_out_mmk ?? amountMmk * usedCount) || 0),
  );

  if (codeType === 'random_split') {
    totalPoolMmk = meta
      ? meta.totalPoolMmk
      : Math.max(0, Math.round(Number(row.total_pool_mmk ?? row.amount_mmk) || 0));
    amountMmk = totalPoolMmk;
    paidOutMmk = meta
      ? meta.paidOutMmk
      : Math.max(0, Math.round(Number(row.paid_out_mmk) || 0));
  }

  const remainingPoolMmk = Math.max(0, totalPoolMmk - paidOutMmk);

  const base = {
    id: row.id,
    code: normalizeGiftCode(row.code),
    codeType,
    amountMmk,
    totalPoolMmk,
    paidOutMmk,
    remainingPoolMmk,
    maxUses,
    usedCount,
    perUserLimit:
      codeType === 'random_split'
        ? 1
        : Math.max(1, Math.floor(Number(row.per_user_limit) || 1)),
    expiresAt: row.expires_at || null,
    note: row.note || null,
    isActive: row.is_active !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  return {
    ...base,
    remainingUses: getGiftCodeRemainingUses(base),
    status: getGiftCodeStatus(base),
  };
}

function mapGiftCodeRedemptionRow(row: GiftCodeRedemptionDbRow): GiftCodeRedemptionRecord {
  return {
    id: row.id,
    giftCodeId: row.gift_code_id,
    code: normalizeGiftCode(row.code),
    userId: row.user_id,
    userName: row.user_name,
    userPhone: row.user_phone,
    userEmail: row.user_email,
    amountMmk: Math.max(0, Math.round(Number(row.amount_mmk) || 0)),
    previousWallet: Math.max(0, Math.round(Number(row.previous_wallet) || 0)),
    newWallet: Math.max(0, Math.round(Number(row.new_wallet) || 0)),
    sliceIndex:
      typeof row.slice_index === 'number' && Number.isFinite(row.slice_index)
        ? Math.floor(row.slice_index)
        : null,
    createdAt: row.created_at,
  };
}

export async function handleAdminGiftCodeAction(params: {
  action: string;
  body: Record<string, unknown>;
  targetId: string;
  db?: SupabaseClient;
}): Promise<HandlerResult> {
  const { action, body, targetId } = params;
  const db = params.db ?? supabaseAdmin;

  if (action === 'gift_codes_list') {
    const res = await selectGiftCodesRows({ limit: 500, orderDesc: true, db });
    if (res.tablesMissing) {
      const sysRes = await loadSystemGiftCodeStore(db);
      if (sysRes.error) {
        return { statusCode: 500, payload: { ok: false, error: sysRes.error } };
      }
      const mapped = [...sysRes.store.codes]
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .map(mapSystemGiftCodeEntry);
      return {
        statusCode: 200,
        payload: { ok: true, giftCodes: mapped, fallbackStorage: true },
      };
    }
    if (res.error) {
      return { statusCode: 500, payload: { ok: false, error: res.error } };
    }
    const visible = res.rows
      .filter((r) => !isInternalSplitMetaRow(r))
      .map((r) => mapGiftCodeRow(r, res.metaByParentId.get(r.id)));
    return {
      statusCode: 200,
      payload: {
        ok: true,
        giftCodes: visible,
        ...(res.hasSplitColumns ? {} : { fallbackStorage: true }),
      },
    };
  }

  if (action === 'gift_code_create') {
    const gcInput =
      body.giftCode && typeof body.giftCode === 'object' && !Array.isArray(body.giftCode)
        ? (body.giftCode as Record<string, unknown>)
        : body;

    const requestedType = normalizeGiftCodeType(gcInput.codeType ?? gcInput.code_type);
    const validated = validateGiftCodeInput({
      code: gcInput.code,
      codeType: requestedType,
      amountMmk: gcInput.amountMmk ?? gcInput.amount_mmk,
      totalPoolMmk: gcInput.totalPoolMmk ?? gcInput.total_pool_mmk,
      maxUses: gcInput.maxUses ?? gcInput.max_uses,
      perUserLimit: gcInput.perUserLimit ?? gcInput.per_user_limit,
      expiresAt: gcInput.expiresAt ?? gcInput.expires_at,
      note: gcInput.note,
      isActive: gcInput.isActive ?? gcInput.is_active,
      requireCode: true,
    });

    if (!validated.ok || !validated.value.code) {
      return {
        statusCode: 400,
        payload: { ok: false, error: validated.ok ? 'Gift code is required.' : validated.error },
      };
    }
    if (validated.value.code.startsWith(GIFT_CODE_INTERNAL_CODE_PREFIX)) {
      return {
        statusCode: 400,
        payload: { ok: false, error: 'Code cannot start with reserved prefix SYS-.' },
      };
    }

    const v = validated.value;
    const nowIso = new Date().toISOString();
    const newId = `gc-${crypto.randomUUID().replace(/-/g, '')}`;
    const generatedSlices =
      v.codeType === 'random_split'
        ? generateRandomSplitSlices(v.totalPoolMmk, v.maxUses)
        : undefined;

    const createInSystemStore = async (): Promise<HandlerResult> => {
      const mut = await mutateSystemGiftCodeStoreCas<HandlerResult>(db, (store) => {
        if (store.codes.some((c) => normalizeGiftCode(c.code) === v.code)) {
          return {
            commit: false,
            result: {
              statusCode: 409,
              payload: { ok: false, error: `Gift code "${v.code}" already exists.` },
            },
          };
        }
        const entry: SystemGiftCodeEntry = {
          id: newId,
          code: v.code!,
          codeType: v.codeType,
          amountMmk: v.codeType === 'random_split' ? v.totalPoolMmk : v.amountMmk,
          totalPoolMmk: v.codeType === 'random_split' ? v.totalPoolMmk : v.amountMmk * v.maxUses,
          paidOutMmk: 0,
          maxUses: v.maxUses,
          usedCount: 0,
          perUserLimit: v.codeType === 'random_split' ? 1 : v.perUserLimit,
          expiresAt: v.expiresAt,
          note: v.note,
          isActive: v.isActive,
          slices: generatedSlices,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const nextStore: SystemGiftCodeStorePayload = {
          ...store,
          codes: [entry, ...store.codes],
        };
        return {
          commit: true,
          nextStore,
          result: {
            statusCode: 200,
            payload: {
              ok: true,
              giftCode: mapSystemGiftCodeEntry(entry),
              fallbackStorage: true,
            },
          },
        };
      });
      if (!mut.ok) {
        return { statusCode: 500, payload: { ok: false, error: mut.error } };
      }
      return mut.result;
    };

    const existingCheck = await db
      .from('gift_codes')
      .select('id')
      .eq('code', v.code)
      .maybeSingle();
    if (existingCheck.error) {
      if (isGiftCodesTablesMissing(existingCheck.error)) {
        return await createInSystemStore();
      }
      if (!isGiftCodesSplitSchemaMissing(existingCheck.error)) {
        return { statusCode: 500, payload: { ok: false, error: existingCheck.error.message } };
      }
    }
    if (existingCheck.data) {
      return {
        statusCode: 409,
        payload: { ok: false, error: `Gift code "${v.code}" already exists.` },
      };
    }

    const baseInsertPayload = {
      id: newId,
      code: v.code,
      amount_mmk: v.codeType === 'random_split' ? v.totalPoolMmk : v.amountMmk,
      max_uses: v.maxUses,
      used_count: 0,
      per_user_limit: v.codeType === 'random_split' ? 1 : v.perUserLimit,
      expires_at: v.expiresAt,
      note: v.note,
      is_active: v.isActive,
      created_at: nowIso,
      updated_at: nowIso,
    };

    let hasSplitSchema = true;
    let insRes = await db
      .from('gift_codes')
      .insert({
        ...baseInsertPayload,
        code_type: v.codeType,
        total_pool_mmk: v.codeType === 'random_split' ? v.totalPoolMmk : null,
        paid_out_mmk: 0,
      })
      .select(GIFT_CODE_SELECT_WITH_SPLIT)
      .single();

    if (insRes.error && isGiftCodesSplitSchemaMissing(insRes.error)) {
      hasSplitSchema = false;
      insRes = (await db
        .from('gift_codes')
        .insert(baseInsertPayload)
        .select(GIFT_CODE_SELECT_BASE)
        .single()) as unknown as typeof insRes;
    }

    if (insRes.error) {
      if (isGiftCodesTablesMissing(insRes.error)) {
        return await createInSystemStore();
      }
      const errCode = String((insRes.error as { code?: string }).code || '');
      if (errCode === '23505') {
        return {
          statusCode: 409,
          payload: { ok: false, error: `Gift code "${v.code}" already exists.` },
        };
      }
      return { statusCode: 500, payload: { ok: false, error: insRes.error.message } };
    }

    const insertedRow = insRes.data as GiftCodeDbRow;
    let createdMeta: RandomSplitMetaPayload | null = null;

    if (v.codeType === 'random_split' && generatedSlices) {
      if (hasSplitSchema) {
        const sliceRows = generatedSlices.map((amt, idx) => ({
          id: `gcs-${crypto.randomUUID().replace(/-/g, '')}`,
          gift_code_id: newId,
          slice_index: idx,
          amount_mmk: amt,
          created_at: nowIso,
        }));
        const sliceIns = await db.from('gift_code_slices').insert(sliceRows);
        if (sliceIns.error) {
          if (
            isGiftCodesSplitSchemaMissing(sliceIns.error) ||
            isGiftCodesTablesMissing(sliceIns.error)
          ) {
            hasSplitSchema = false;
          } else {
            await db.from('gift_codes').delete().eq('id', newId);
            return { statusCode: 500, payload: { ok: false, error: sliceIns.error.message } };
          }
        }
      }

      if (!hasSplitSchema) {
        const metaPayload: RandomSplitMetaPayload = {
          _kind: 'random_split_meta',
          v: 1,
          parentId: newId,
          totalPoolMmk: v.totalPoolMmk,
          paidOutMmk: 0,
          slices: generatedSlices,
          claims: {},
        };
        const metaIns = await insertRandomSplitMetaRow({
          parentId: newId,
          totalPoolMmk: v.totalPoolMmk,
          meta: metaPayload,
          nowIso,
          db,
        });
        if (!metaIns.ok) {
          await db.from('gift_codes').delete().eq('id', newId);
          return {
            statusCode: 500,
            payload: { ok: false, error: 'Failed to store random split slices.' },
          };
        }
        createdMeta = metaPayload;
      }
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        giftCode: mapGiftCodeRow(insertedRow, createdMeta),
        ...(hasSplitSchema ? {} : { fallbackStorage: true }),
      },
    };
  }

  if (action === 'gift_code_update') {
    if (!targetId || targetId.startsWith(GIFT_CODE_META_PREFIX)) {
      return { statusCode: 400, payload: { ok: false, error: 'Missing gift code ID.' } };
    }
    const gcInput =
      body.giftCode && typeof body.giftCode === 'object' && !Array.isArray(body.giftCode)
        ? (body.giftCode as Record<string, unknown>)
        : body;

    const loaded = await selectGiftCodeByIdWithMeta(targetId, db);
    if (loaded.tablesMissing) {
      const mut = await mutateSystemGiftCodeStoreCas<HandlerResult>(db, (store) => {
        const idx = store.codes.findIndex((c) => c.id === targetId);
        if (idx < 0) {
          return {
            commit: false,
            result: { statusCode: 404, payload: { ok: false, error: 'Gift code not found.' } },
          };
        }
        const existing = store.codes[idx];
        const codeType: GiftCodeType =
          existing.codeType === 'random_split' ? 'random_split' : 'fixed';
        const usedCount = Math.max(0, existing.usedCount);

        const validated = validateGiftCodeInput({
          code: existing.code,
          codeType,
          amountMmk:
            gcInput.amountMmk !== undefined || gcInput.amount_mmk !== undefined
              ? (gcInput.amountMmk ?? gcInput.amount_mmk)
              : existing.amountMmk,
          totalPoolMmk:
            gcInput.totalPoolMmk !== undefined || gcInput.total_pool_mmk !== undefined
              ? (gcInput.totalPoolMmk ?? gcInput.total_pool_mmk)
              : existing.totalPoolMmk,
          maxUses:
            gcInput.maxUses !== undefined || gcInput.max_uses !== undefined
              ? (gcInput.maxUses ?? gcInput.max_uses)
              : existing.maxUses,
          perUserLimit:
            codeType === 'random_split'
              ? 1
              : gcInput.perUserLimit !== undefined || gcInput.per_user_limit !== undefined
                ? (gcInput.perUserLimit ?? gcInput.per_user_limit)
                : existing.perUserLimit,
          expiresAt:
            gcInput.expiresAt !== undefined || gcInput.expires_at !== undefined
              ? (gcInput.expiresAt ?? gcInput.expires_at)
              : existing.expiresAt,
          note: gcInput.note !== undefined ? gcInput.note : existing.note,
          isActive:
            gcInput.isActive !== undefined || gcInput.is_active !== undefined
              ? (gcInput.isActive ?? gcInput.is_active)
              : existing.isActive,
          requireCode: false,
          currentUsedCount: usedCount,
        });
        if (!validated.ok) {
          return {
            commit: false,
            result: { statusCode: 400, payload: { ok: false, error: validated.error } },
          };
        }
        const v = validated.value;
        const locked =
          codeType === 'random_split' &&
          usedCount > 0 &&
          (v.totalPoolMmk !== existing.totalPoolMmk || v.maxUses !== existing.maxUses);
        if (locked) {
          return {
            commit: false,
            result: {
              statusCode: 400,
              payload: {
                ok: false,
                error: 'Cannot change pool amount or user count after slices have been claimed.',
              },
            },
          };
        }
        let nextSlices = existing.slices;
        if (
          codeType === 'random_split' &&
          usedCount === 0 &&
          (v.totalPoolMmk !== existing.totalPoolMmk || v.maxUses !== existing.maxUses)
        ) {
          nextSlices = generateRandomSplitSlices(v.totalPoolMmk, v.maxUses);
        }
        const nowIso = new Date().toISOString();
        const updated: SystemGiftCodeEntry = {
          ...existing,
          amountMmk: codeType === 'random_split' ? v.totalPoolMmk : v.amountMmk,
          totalPoolMmk: codeType === 'random_split' ? v.totalPoolMmk : v.amountMmk * v.maxUses,
          maxUses: v.maxUses,
          perUserLimit: codeType === 'random_split' ? 1 : v.perUserLimit,
          expiresAt: v.expiresAt,
          note: v.note,
          isActive: v.isActive,
          slices: nextSlices,
          updatedAt: nowIso,
        };
        const nextCodes = [...store.codes];
        nextCodes[idx] = updated;
        return {
          commit: true,
          nextStore: { ...store, codes: nextCodes },
          result: {
            statusCode: 200,
            payload: {
              ok: true,
              giftCode: mapSystemGiftCodeEntry(updated),
              fallbackStorage: true,
            },
          },
        };
      });
      if (!mut.ok) {
        return { statusCode: 500, payload: { ok: false, error: mut.error } };
      }
      return mut.result;
    }

    if (loaded.error) {
      return { statusCode: 500, payload: { ok: false, error: loaded.error } };
    }
    if (!loaded.row || isInternalSplitMetaRow(loaded.row)) {
      return { statusCode: 404, payload: { ok: false, error: 'Gift code not found.' } };
    }

    const existing = loaded.row;
    const existingMeta = loaded.meta;
    const existingType: GiftCodeType =
      existing.code_type === 'random_split' || Boolean(existingMeta) ? 'random_split' : 'fixed';
    const currentUsedCount = Math.max(0, Math.floor(Number(existing.used_count) || 0));

    const validated = validateGiftCodeInput({
      code: existing.code,
      codeType: existingType,
      amountMmk:
        gcInput.amountMmk !== undefined || gcInput.amount_mmk !== undefined
          ? (gcInput.amountMmk ?? gcInput.amount_mmk)
          : existing.amount_mmk,
      totalPoolMmk:
        gcInput.totalPoolMmk !== undefined || gcInput.total_pool_mmk !== undefined
          ? (gcInput.totalPoolMmk ?? gcInput.total_pool_mmk)
          : (existingMeta?.totalPoolMmk ?? existing.total_pool_mmk ?? existing.amount_mmk),
      maxUses:
        gcInput.maxUses !== undefined || gcInput.max_uses !== undefined
          ? (gcInput.maxUses ?? gcInput.max_uses)
          : existing.max_uses,
      perUserLimit:
        existingType === 'random_split'
          ? 1
          : gcInput.perUserLimit !== undefined || gcInput.per_user_limit !== undefined
            ? (gcInput.perUserLimit ?? gcInput.per_user_limit)
            : existing.per_user_limit,
      expiresAt:
        gcInput.expiresAt !== undefined || gcInput.expires_at !== undefined
          ? (gcInput.expiresAt ?? gcInput.expires_at)
          : existing.expires_at,
      note: gcInput.note !== undefined ? gcInput.note : existing.note,
      isActive:
        gcInput.isActive !== undefined || gcInput.is_active !== undefined
          ? (gcInput.isActive ?? gcInput.is_active)
          : existing.is_active,
      requireCode: false,
      currentUsedCount,
    });
    if (!validated.ok) {
      return { statusCode: 400, payload: { ok: false, error: validated.error } };
    }
    const v = validated.value;
    const prevPoolMmk = existingMeta
      ? existingMeta.totalPoolMmk
      : Math.max(0, Math.round(Number(existing.total_pool_mmk ?? existing.amount_mmk) || 0));
    const prevMaxUses = Math.max(0, Math.floor(Number(existing.max_uses) || 0));
    const poolChanged = v.totalPoolMmk !== prevPoolMmk || v.maxUses !== prevMaxUses;

    if (existingType === 'random_split' && currentUsedCount > 0 && poolChanged) {
      return {
        statusCode: 400,
        payload: {
          ok: false,
          error: 'Cannot change pool amount or user count after slices have been claimed.',
        },
      };
    }

    const nowIso = new Date().toISOString();
    const baseUpdatePayload = {
      amount_mmk: existingType === 'random_split' ? v.totalPoolMmk : v.amountMmk,
      max_uses: v.maxUses,
      per_user_limit: existingType === 'random_split' ? 1 : v.perUserLimit,
      expires_at: v.expiresAt,
      note: v.note,
      is_active: v.isActive,
      updated_at: nowIso,
    };

    let updRes = loaded.hasSplitColumns
      ? await db
          .from('gift_codes')
          .update({
            ...baseUpdatePayload,
            ...(existingType === 'random_split' ? { total_pool_mmk: v.totalPoolMmk } : {}),
          })
          .eq('id', targetId)
          .select(GIFT_CODE_SELECT_WITH_SPLIT)
          .single()
      : ((await db
          .from('gift_codes')
          .update(baseUpdatePayload)
          .eq('id', targetId)
          .select(GIFT_CODE_SELECT_BASE)
          .single()) as unknown as {
          data: GiftCodeDbRow | null;
          error: { message: string } | null;
        });

    if (updRes.error && isGiftCodesSplitSchemaMissing(updRes.error)) {
      updRes = (await db
        .from('gift_codes')
        .update(baseUpdatePayload)
        .eq('id', targetId)
        .select(GIFT_CODE_SELECT_BASE)
        .single()) as unknown as typeof updRes;
    }

    if (updRes.error || !updRes.data) {
      return {
        statusCode: 500,
        payload: { ok: false, error: updRes.error?.message || 'Update failed.' },
      };
    }

    let nextMeta = existingMeta;
    if (existingType === 'random_split' && currentUsedCount === 0 && poolChanged) {
      const nextSlices = generateRandomSplitSlices(v.totalPoolMmk, v.maxUses);
      if (existingMeta) {
        const updatedMetaPayload: RandomSplitMetaPayload = {
          _kind: 'random_split_meta',
          v: 1,
          parentId: targetId,
          totalPoolMmk: v.totalPoolMmk,
          paidOutMmk: 0,
          slices: nextSlices,
          claims: {},
        };
        await db
          .from('gift_codes')
          .update({
            amount_mmk: v.totalPoolMmk,
            note: JSON.stringify(updatedMetaPayload),
            updated_at: nowIso,
          })
          .eq('id', `${GIFT_CODE_META_PREFIX}${targetId}`);
        nextMeta = updatedMetaPayload;
      } else if (loaded.hasSplitColumns) {
        await db.from('gift_code_slices').delete().eq('gift_code_id', targetId);
        const sliceRows = nextSlices.map((amt, idx) => ({
          id: `gcs-${crypto.randomUUID().replace(/-/g, '')}`,
          gift_code_id: targetId,
          slice_index: idx,
          amount_mmk: amt,
          created_at: nowIso,
        }));
        await db.from('gift_code_slices').insert(sliceRows);
      }
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        giftCode: mapGiftCodeRow(updRes.data as GiftCodeDbRow, nextMeta),
        ...(loaded.hasSplitColumns ? {} : { fallbackStorage: true }),
      },
    };
  }

  if (action === 'gift_code_toggle') {
    if (!targetId || targetId.startsWith(GIFT_CODE_META_PREFIX)) {
      return { statusCode: 400, payload: { ok: false, error: 'Missing gift code ID.' } };
    }
    const nextActive = Boolean(body.isActive ?? body.is_active);
    const loaded = await selectGiftCodeByIdWithMeta(targetId, db);

    if (loaded.tablesMissing) {
      const mut = await mutateSystemGiftCodeStoreCas<HandlerResult>(db, (store) => {
        const idx = store.codes.findIndex((c) => c.id === targetId);
        if (idx < 0) {
          return {
            commit: false,
            result: { statusCode: 404, payload: { ok: false, error: 'Gift code not found.' } },
          };
        }
        const nextCodes = [...store.codes];
        nextCodes[idx] = {
          ...nextCodes[idx],
          isActive: nextActive,
          updatedAt: new Date().toISOString(),
        };
        return {
          commit: true,
          nextStore: { ...store, codes: nextCodes },
          result: {
            statusCode: 200,
            payload: {
              ok: true,
              giftCode: mapSystemGiftCodeEntry(nextCodes[idx]),
              fallbackStorage: true,
            },
          },
        };
      });
      if (!mut.ok) {
        return { statusCode: 500, payload: { ok: false, error: mut.error } };
      }
      return mut.result;
    }

    if (loaded.error) {
      return { statusCode: 500, payload: { ok: false, error: loaded.error } };
    }
    if (!loaded.row || isInternalSplitMetaRow(loaded.row)) {
      return { statusCode: 404, payload: { ok: false, error: 'Gift code not found.' } };
    }

    const selectCols = loaded.hasSplitColumns ? GIFT_CODE_SELECT_WITH_SPLIT : GIFT_CODE_SELECT_BASE;
    const updRes = await db
      .from('gift_codes')
      .update({
        is_active: nextActive,
        updated_at: new Date().toISOString(),
      })
      .eq('id', targetId)
      .select(selectCols)
      .single();

    if (updRes.error || !updRes.data) {
      return {
        statusCode: 500,
        payload: { ok: false, error: updRes.error?.message || 'Toggle failed.' },
      };
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        giftCode: mapGiftCodeRow(updRes.data as unknown as GiftCodeDbRow, loaded.meta),
        ...(loaded.hasSplitColumns ? {} : { fallbackStorage: true }),
      },
    };
  }

  if (action === 'gift_code_delete') {
    if (!targetId || targetId.startsWith(GIFT_CODE_META_PREFIX)) {
      return { statusCode: 400, payload: { ok: false, error: 'Missing gift code ID.' } };
    }
    const existingRes = await db
      .from('gift_codes')
      .select('id, used_count')
      .eq('id', targetId)
      .maybeSingle();

    if (existingRes.error) {
      if (isGiftCodesTablesMissing(existingRes.error)) {
        const mut = await mutateSystemGiftCodeStoreCas<HandlerResult>(db, (store) => {
          const existing = store.codes.find((c) => c.id === targetId);
          if (!existing) {
            return {
              commit: false,
              result: { statusCode: 404, payload: { ok: false, error: 'Gift code not found.' } },
            };
          }
          if (existing.usedCount > 0) {
            return {
              commit: false,
              result: {
                statusCode: 400,
                payload: {
                  ok: false,
                  error:
                    'Used gift codes cannot be deleted to preserve audit logs. Disable the code instead.',
                },
              },
            };
          }
          return {
            commit: true,
            nextStore: {
              ...store,
              codes: store.codes.filter((c) => c.id !== targetId),
            },
            result: {
              statusCode: 200,
              payload: { ok: true, deletedId: targetId, fallbackStorage: true },
            },
          };
        });
        if (!mut.ok) {
          return { statusCode: 500, payload: { ok: false, error: mut.error } };
        }
        return mut.result;
      }
      return { statusCode: 500, payload: { ok: false, error: existingRes.error.message } };
    }
    if (!existingRes.data) {
      return { statusCode: 404, payload: { ok: false, error: 'Gift code not found.' } };
    }
    if ((Number(existingRes.data.used_count) || 0) > 0) {
      return {
        statusCode: 400,
        payload: {
          ok: false,
          error: 'Used gift codes cannot be deleted to preserve audit logs. Disable the code instead.',
        },
      };
    }

    const delRes = await db.from('gift_codes').delete().eq('id', targetId);
    if (delRes.error) {
      return { statusCode: 500, payload: { ok: false, error: delRes.error.message } };
    }
    // Remove companion metadata row if present
    await db
      .from('gift_codes')
      .delete()
      .eq('id', `${GIFT_CODE_META_PREFIX}${targetId}`)
      .then(
        () => undefined,
        () => undefined,
      );

    return { statusCode: 200, payload: { ok: true, deletedId: targetId } };
  }

  // action === 'gift_code_redemptions'
  if (!targetId) {
    return { statusCode: 400, payload: { ok: false, error: 'Missing gift code ID.' } };
  }
  const selectWithSlice =
    'id, gift_code_id, code, user_id, user_name, user_phone, user_email, amount_mmk, previous_wallet, new_wallet, slice_index, created_at';
  const selectBase =
    'id, gift_code_id, code, user_id, user_name, user_phone, user_email, amount_mmk, previous_wallet, new_wallet, created_at';

  let redRes = await db
    .from('gift_code_redemptions')
    .select(selectWithSlice)
    .eq('gift_code_id', targetId)
    .order('created_at', { ascending: false })
    .limit(200);

  if (redRes.error && isGiftCodesSplitSchemaMissing(redRes.error)) {
    redRes = (await db
      .from('gift_code_redemptions')
      .select(selectBase)
      .eq('gift_code_id', targetId)
      .order('created_at', { ascending: false })
      .limit(200)) as unknown as typeof redRes;
  }

  if (redRes.error) {
    if (isGiftCodesTablesMissing(redRes.error)) {
      const sysRes = await loadSystemGiftCodeStore(db);
      if (sysRes.error) {
        return { statusCode: 500, payload: { ok: false, error: sysRes.error } };
      }
      const list = sysRes.store.redemptions
        .filter((r) => r.giftCodeId === targetId)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, 200)
        .map(mapSystemRedemptionEntry);
      return {
        statusCode: 200,
        payload: { ok: true, redemptions: list, fallbackStorage: true },
      };
    }
    return { statusCode: 500, payload: { ok: false, error: redRes.error.message } };
  }

  const rows = ((redRes.data || []) as GiftCodeRedemptionDbRow[]).map(mapGiftCodeRedemptionRow);
  return { statusCode: 200, payload: { ok: true, redemptions: rows } };
}

// Per-user in-memory rate limit for repeated invalid gift code attempts
const giftCodeRateLimitMap = new Map<string, { count: number; resetAt: number }>();
const GIFT_CODE_RATE_LIMIT_MAX_FAILS = 10;
const GIFT_CODE_RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;

function checkGiftCodeRateLimit(userId: string): boolean {
  const now = Date.now();
  const entry = giftCodeRateLimitMap.get(userId);
  if (!entry || entry.resetAt <= now) return false;
  return entry.count >= GIFT_CODE_RATE_LIMIT_MAX_FAILS;
}

function recordGiftCodeFailedAttempt(userId: string): void {
  const now = Date.now();
  const entry = giftCodeRateLimitMap.get(userId);
  if (!entry || entry.resetAt <= now) {
    giftCodeRateLimitMap.set(userId, {
      count: 1,
      resetAt: now + GIFT_CODE_RATE_LIMIT_WINDOW_MS,
    });
    return;
  }
  entry.count += 1;
}

function clearGiftCodeFailedAttempts(userId: string): void {
  giftCodeRateLimitMap.delete(userId);
}

const giftCodeFallbackLocks = new Map<string, Promise<unknown>>();

function withGiftCodeFallbackLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = giftCodeFallbackLocks.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  const cleanup = next.then(
    () => undefined,
    () => undefined,
  );
  giftCodeFallbackLocks.set(key, cleanup);
  void cleanup.then(() => {
    if (giftCodeFallbackLocks.get(key) === cleanup) {
      giftCodeFallbackLocks.delete(key);
    }
  });
  return next;
}

async function ensureCustomerActivityRowForArcade(params: {
  userId: string;
  userPhone: string;
  userEmail: string;
  userName: string;
}): Promise<{ userId: string; walletBalance: number } | null> {
  const existing = await findCustomerActivityRow({
    userId: params.userId,
    userPhone: params.userPhone,
    userEmail: params.userEmail,
  });
  if (existing.row) {
    return {
      userId: existing.row.user_id,
      walletBalance: Math.max(0, Math.round(Number(existing.row.wallet_balance) || 0)),
    };
  }

  const nowIso = new Date().toISOString();
  const { data: inserted, error: insErr } = await supabaseAdmin
    .from('users_activity')
    .insert({
      user_id: params.userId,
      account_name: params.userName || 'Customer',
      phone_number: params.userPhone || params.userId,
      email: params.userEmail || null,
      password_hash: 'supabase_auth_managed',
      wallet_balance: 0,
      last_login_at: nowIso,
      created_at: nowIso,
    })
    .select('user_id, wallet_balance')
    .maybeSingle();

  if (!insErr && inserted) {
    return {
      userId: String(inserted.user_id || params.userId),
      walletBalance: Math.max(0, Math.round(Number(inserted.wallet_balance) || 0)),
    };
  }

  const retried = await findCustomerActivityRow({
    userId: params.userId,
    userPhone: params.userPhone,
    userEmail: params.userEmail,
  });
  if (retried.row) {
    return {
      userId: retried.row.user_id,
      walletBalance: Math.max(0, Math.round(Number(retried.row.wallet_balance) || 0)),
    };
  }
  return null;
}

async function releaseReservedGiftCodeSlot(
  codeId: string,
  paidOutDelta = 0,
  db: SupabaseClient = supabaseAdmin,
): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    let curRes = await db
      .from('gift_codes')
      .select('used_count, paid_out_mmk')
      .eq('id', codeId)
      .maybeSingle();
    if (curRes.error && isGiftCodesSplitSchemaMissing(curRes.error)) {
      curRes = (await db
        .from('gift_codes')
        .select('used_count')
        .eq('id', codeId)
        .maybeSingle()) as unknown as typeof curRes;
    }
    const curCount = Math.max(0, Math.floor(Number(curRes.data?.used_count) || 0));
    if (curCount <= 0) return;
    const patch: Record<string, unknown> = {
      used_count: curCount - 1,
      updated_at: new Date().toISOString(),
    };
    if (paidOutDelta > 0 && curRes.data && 'paid_out_mmk' in curRes.data) {
      const curPaid = Math.max(
        0,
        Math.round(Number((curRes.data as { paid_out_mmk?: number | null }).paid_out_mmk) || 0),
      );
      patch.paid_out_mmk = Math.max(0, curPaid - paidOutDelta);
    }
    const { data: updated, error } = await db
      .from('gift_codes')
      .update(patch)
      .eq('id', codeId)
      .eq('used_count', curCount)
      .select('id')
      .maybeSingle();
    if (error || updated) return;
  }
}

async function releaseRandomSplitMetaClaim(
  parentId: string,
  sliceIndex: number,
  redemptionId: string,
  db: SupabaseClient = supabaseAdmin,
): Promise<void> {
  const metaId = `${GIFT_CODE_META_PREFIX}${parentId}`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const res = await db.from('gift_codes').select('note').eq('id', metaId).maybeSingle();
    if (res.error || !res.data || typeof res.data.note !== 'string') return;
    const rawNote = res.data.note;
    const parsed = parseRandomSplitMeta(rawNote);
    if (!parsed) return;
    const key = String(sliceIndex);
    const existingClaim = parsed.claims[key];
    if (!existingClaim || existingClaim.redemptionId !== redemptionId) return;
    const nextClaims = { ...parsed.claims };
    delete nextClaims[key];
    let recomputedPaid = 0;
    for (const c of Object.values(nextClaims)) {
      recomputedPaid += c.amountMmk;
    }
    const nextMeta: RandomSplitMetaPayload = {
      ...parsed,
      paidOutMmk: recomputedPaid,
      claims: nextClaims,
    };
    const upd = await db
      .from('gift_codes')
      .update({
        note: JSON.stringify(nextMeta),
        updated_at: new Date().toISOString(),
      })
      .eq('id', metaId)
      .eq('note', rawNote)
      .select('id')
      .maybeSingle();
    if (upd.data || !upd.error) return;
  }
}

async function recordGiftCodeCreditInRecharges(params: {
  redemptionId: string;
  code: string;
  userId: string;
  userName: string | null;
  userPhone: string | null;
  userEmail: string | null;
  amountMmk: number;
  db?: SupabaseClient;
}): Promise<void> {
  const db = params.db ?? supabaseAdmin;
  const nowIso = new Date().toISOString();
  const rechargeId = `rec-gc-${params.redemptionId}`;
  const rechargeCode = `GFT-${params.redemptionId.replace(/^gcr-/, '').slice(0, 16).toUpperCase()}`;
  const basePayload = {
    id: rechargeId,
    recharge_code: rechargeCode,
    user_id: params.userId,
    user_name: params.userName,
    user_phone: params.userPhone,
    user_email: params.userEmail,
    payment_method: 'Gift Code',
    account_number: params.code,
    amount: params.amountMmk,
    receipt_url: null,
    receipt_name: 'Gift Code',
    admin_note: `Gift Code Redeemed: ${params.code}`,
    reviewed_by: 'gift_code [WALLET_OK]',
    reviewed_at: nowIso,
  };

  const firstTry = await db.from('recharges').insert({
    ...basePayload,
    status: 'အတည်ပြုပြီး',
  });
  if (!firstTry.error) return;

  const firstCode = String((firstTry.error as { code?: string }).code || '');
  const firstMsg = (firstTry.error.message || '').toLowerCase();
  if (firstCode === '23505') return;

  if (firstCode === '23514' || firstMsg.includes('check')) {
    const secondTry = await db.from('recharges').insert({
      ...basePayload,
      status: 'approved',
    });
    if (!secondTry.error) return;
  }

  const { reviewed_by: _rb, reviewed_at: _ra, ...minimalPayload } = basePayload;
  await db
    .from('recharges')
    .insert({ ...minimalPayload, status: 'အတည်ပြုပြီး' })
    .then(
      () => undefined,
      () => undefined,
    );
}

interface GiftCodeRedeemDeps {
  db?: SupabaseClient;
  adjustWallet?: typeof adjustUserWalletOnServer;
  loadBalance?: typeof loadCustomerWalletBalanceAuthoritative;
  recordRecharge?: typeof recordGiftCodeCreditInRecharges;
}

type GiftCodeRedeemResult =
  | {
      ok: true;
      duplicate: boolean;
      redemptionId: string;
      code: string;
      amountMmk: number;
      walletBalance: number;
    }
  | {
      ok: false;
      errorCode?: string;
      schemaNeedsMigration?: boolean;
      internalError?: boolean;
    };

async function redeemGiftCodeFromSystemStore(
  params: {
    code: string;
    userId: string;
    candidateUserIds: string[];
    userName: string | null;
    userPhone: string;
    userEmail: string;
    requestId: string | null;
    initialWalletBalance: number;
  },
  deps?: GiftCodeRedeemDeps,
): Promise<GiftCodeRedeemResult> {
  const db = deps?.db ?? supabaseAdmin;
  const adjustWallet = deps?.adjustWallet ?? adjustUserWalletOnServer;
  const loadBalance = deps?.loadBalance ?? loadCustomerWalletBalanceAuthoritative;
  const recordRecharge = deps?.recordRecharge ?? recordGiftCodeCreditInRecharges;

  const candidateIds = Array.from(
    new Set([params.userId, ...params.candidateUserIds].filter(Boolean)),
  );
  const candidateSet = new Set(candidateIds);
  const redemptionId = `gcr-${crypto.randomUUID().replace(/-/g, '')}`;
  const nowIso = new Date().toISOString();
  const provisionalPrevWallet = Math.max(0, Math.round(params.initialWalletBalance));

  type ReservationOutcome =
    | { kind: 'duplicate'; entry: SystemGiftCodeRedemptionEntry }
    | { kind: 'error'; errorCode: string }
    | { kind: 'reserved'; codeId: string; code: string; payoutAmountMmk: number; sliceIndex: number | null };

  const reserveMut = await mutateSystemGiftCodeStoreCas<ReservationOutcome>(db, (store) => {
    if (params.requestId) {
      const existingReq = store.redemptions.find((r) => r.requestId === params.requestId);
      if (existingReq) {
        const ownsReq =
          candidateSet.has(existingReq.userId) ||
          (Array.isArray(existingReq.candidateUserIds) &&
            existingReq.candidateUserIds.some((cid) => candidateSet.has(cid)));
        if (!ownsReq) {
          return { commit: false, result: { kind: 'error', errorCode: 'INVALID_REQUEST' } };
        }
        return { commit: false, result: { kind: 'duplicate', entry: existingReq } };
      }
    }

    const codeIdx = store.codes.findIndex(
      (c) => normalizeGiftCode(c.code) === params.code && !c.id.startsWith(GIFT_CODE_META_PREFIX),
    );
    if (codeIdx < 0) {
      return { commit: false, result: { kind: 'error', errorCode: 'INVALID_CODE' } };
    }
    const targetCode = store.codes[codeIdx];
    if (!targetCode.isActive) {
      return { commit: false, result: { kind: 'error', errorCode: 'DISABLED' } };
    }
    if (targetCode.expiresAt) {
      const expMs = Date.parse(targetCode.expiresAt);
      if (!Number.isNaN(expMs) && expMs <= Date.now()) {
        return { commit: false, result: { kind: 'error', errorCode: 'EXPIRED' } };
      }
    }
    if (targetCode.usedCount >= targetCode.maxUses) {
      return { commit: false, result: { kind: 'error', errorCode: 'EXHAUSTED' } };
    }

    const codeRedemptions = store.redemptions.filter((r) => r.giftCodeId === targetCode.id);
    const userRedeemCount = codeRedemptions.filter(
      (r) =>
        candidateSet.has(r.userId) ||
        (Array.isArray(r.candidateUserIds) && r.candidateUserIds.some((cid) => candidateSet.has(cid))),
    ).length;
    const perUserLimit =
      targetCode.codeType === 'random_split'
        ? 1
        : Math.max(1, Math.floor(Number(targetCode.perUserLimit) || 1));

    if (userRedeemCount >= perUserLimit) {
      return { commit: false, result: { kind: 'error', errorCode: 'ALREADY_REDEEMED' } };
    }

    let payoutAmountMmk = 0;
    let sliceIndex: number | null = null;
    if (targetCode.codeType === 'random_split') {
      const slices = Array.isArray(targetCode.slices) ? targetCode.slices : [];
      const claimedIndices = new Set(
        codeRedemptions
          .map((r) => r.sliceIndex)
          .filter((n): n is number => typeof n === 'number' && Number.isFinite(n)),
      );
      const nextIdx = slices.findIndex((_val, idx) => !claimedIndices.has(idx));
      if (nextIdx < 0) {
        return { commit: false, result: { kind: 'error', errorCode: 'EXHAUSTED' } };
      }
      const sliceAmt = Math.max(0, Math.round(Number(slices[nextIdx]) || 0));
      if (sliceAmt <= 0 || targetCode.paidOutMmk + sliceAmt > targetCode.totalPoolMmk) {
        return { commit: false, result: { kind: 'error', errorCode: 'EXHAUSTED' } };
      }
      payoutAmountMmk = sliceAmt;
      sliceIndex = nextIdx;
    } else {
      const fixedAmt = Math.max(0, Math.round(Number(targetCode.amountMmk) || 0));
      if (fixedAmt <= 0) {
        return { commit: false, result: { kind: 'error', errorCode: 'INVALID_CODE' } };
      }
      payoutAmountMmk = fixedAmt;
    }

    const updatedCode: SystemGiftCodeEntry = {
      ...targetCode,
      usedCount: targetCode.usedCount + 1,
      paidOutMmk: targetCode.paidOutMmk + payoutAmountMmk,
      updatedAt: nowIso,
    };
    const nextCodes = [...store.codes];
    nextCodes[codeIdx] = updatedCode;

    const newRedemption: SystemGiftCodeRedemptionEntry = {
      id: redemptionId,
      giftCodeId: targetCode.id,
      code: targetCode.code,
      userId: params.userId,
      candidateUserIds: candidateIds,
      userName: params.userName || null,
      userPhone: params.userPhone || null,
      userEmail: params.userEmail || null,
      amountMmk: payoutAmountMmk,
      previousWallet: provisionalPrevWallet,
      newWallet: provisionalPrevWallet + payoutAmountMmk,
      sliceIndex,
      requestId: params.requestId,
      createdAt: nowIso,
    };

    return {
      commit: true,
      nextStore: {
        ...store,
        codes: nextCodes,
        redemptions: [newRedemption, ...store.redemptions],
      },
      result: {
        kind: 'reserved',
        codeId: targetCode.id,
        code: targetCode.code,
        payoutAmountMmk,
        sliceIndex,
      },
    };
  });

  if (!reserveMut.ok) {
    console.error('[gift-code:tier2] reserve error:', reserveMut.error);
    return { ok: false, internalError: true };
  }

  const resOutcome = reserveMut.result;
  if (resOutcome.kind === 'error') {
    return { ok: false, errorCode: resOutcome.errorCode };
  }
  if (resOutcome.kind === 'duplicate') {
    const liveBal = await loadBalance({
      userId: params.userId,
      userPhone: params.userPhone,
      userEmail: params.userEmail,
    });
    return {
      ok: true,
      duplicate: true,
      redemptionId: resOutcome.entry.id,
      code: resOutcome.entry.code,
      amountMmk: resOutcome.entry.amountMmk,
      walletBalance:
        typeof liveBal === 'number' ? liveBal : resOutcome.entry.newWallet,
    };
  }

  // Credit wallet atomically outside CAS loop
  const creditRes = await adjustWallet({
    userId: params.userId,
    userPhone: params.userPhone || null,
    userEmail: params.userEmail || null,
    userName: params.userName || null,
    deltaMmk: resOutcome.payoutAmountMmk,
  });

  if (!creditRes.ok) {
    console.error('[gift-code:tier2] wallet credit failed:', creditRes.error);
    await mutateSystemGiftCodeStoreCas(db, (store) => {
      const hasRed = store.redemptions.some((r) => r.id === redemptionId);
      if (!hasRed) return { commit: false, result: null };
      const nextCodes = store.codes.map((c) =>
        c.id === resOutcome.codeId
          ? {
              ...c,
              usedCount: Math.max(0, c.usedCount - 1),
              paidOutMmk: Math.max(0, c.paidOutMmk - resOutcome.payoutAmountMmk),
              updatedAt: new Date().toISOString(),
            }
          : c,
      );
      return {
        commit: true,
        nextStore: {
          ...store,
          codes: nextCodes,
          redemptions: store.redemptions.filter((r) => r.id !== redemptionId),
        },
        result: null,
      };
    });
    return { ok: false, internalError: true };
  }

  const actualPrevWallet = creditRes.previousBalance ?? provisionalPrevWallet;
  const actualNewWallet =
    creditRes.newBalance ?? provisionalPrevWallet + resOutcome.payoutAmountMmk;

  if (
    actualPrevWallet !== provisionalPrevWallet ||
    actualNewWallet !== provisionalPrevWallet + resOutcome.payoutAmountMmk
  ) {
    await mutateSystemGiftCodeStoreCas(db, (store) => ({
      commit: true,
      nextStore: {
        ...store,
        redemptions: store.redemptions.map((r) =>
          r.id === redemptionId
            ? { ...r, previousWallet: actualPrevWallet, newWallet: actualNewWallet }
            : r,
        ),
      },
      result: null,
    })).catch(() => undefined);
  }

  await recordRecharge({
    redemptionId,
    code: resOutcome.code,
    userId: params.userId,
    userName: params.userName,
    userPhone: params.userPhone || null,
    userEmail: params.userEmail || null,
    amountMmk: resOutcome.payoutAmountMmk,
    db,
  }).catch(() => {});

  return {
    ok: true,
    duplicate: false,
    redemptionId,
    code: resOutcome.code,
    amountMmk: resOutcome.payoutAmountMmk,
    walletBalance: actualNewWallet,
  };
}

export async function redeemGiftCodeFallbackOnServer(
  params: {
    code: string;
    userId: string;
    candidateUserIds: string[];
    userName: string | null;
    userPhone: string;
    userEmail: string;
    requestId: string | null;
    initialWalletBalance: number;
  },
  deps?: GiftCodeRedeemDeps,
): Promise<GiftCodeRedeemResult> {
  if (params.code.startsWith(GIFT_CODE_INTERNAL_CODE_PREFIX)) {
    return { ok: false, errorCode: 'INVALID_CODE' };
  }

  const db = deps?.db ?? supabaseAdmin;
  const adjustWallet = deps?.adjustWallet ?? adjustUserWalletOnServer;
  const loadBalance = deps?.loadBalance ?? loadCustomerWalletBalanceAuthoritative;
  const recordRecharge = deps?.recordRecharge ?? recordGiftCodeCreditInRecharges;

  return withGiftCodeFallbackLock(`gc:${params.code}`, async () => {
    const candidateIds = Array.from(
      new Set([params.userId, ...params.candidateUserIds].filter(Boolean)),
    );

    // 1. Idempotency check by request_id
    if (params.requestId) {
      const existingReqRes = await db
        .from('gift_code_redemptions')
        .select('id, user_id, code, amount_mmk, new_wallet')
        .eq('request_id', params.requestId)
        .maybeSingle();

      if (existingReqRes.error) {
        if (isGiftCodesTablesMissing(existingReqRes.error)) {
          return await redeemGiftCodeFromSystemStore(params, deps);
        }
        console.error(
          '[gift-code:fallback] request_id check error:',
          existingReqRes.error.message,
        );
        return { ok: false, internalError: true };
      }

      if (existingReqRes.data) {
        if (!candidateIds.includes(existingReqRes.data.user_id)) {
          return { ok: false, errorCode: 'INVALID_REQUEST' };
        }
        const liveBal = await loadBalance({
          userId: params.userId,
          userPhone: params.userPhone,
          userEmail: params.userEmail,
        });
        return {
          ok: true,
          duplicate: true,
          redemptionId: existingReqRes.data.id,
          code: existingReqRes.data.code,
          amountMmk: Math.max(0, Math.round(Number(existingReqRes.data.amount_mmk) || 0)),
          walletBalance:
            typeof liveBal === 'number'
              ? liveBal
              : Math.max(0, Math.round(Number(existingReqRes.data.new_wallet) || 0)),
        };
      }
    }

    const redemptionId = `gcr-${crypto.randomUUID().replace(/-/g, '')}`;

    // 2. Validate & CAS-reserve one slot (+ slice for random_split)
    let reservedRow: GiftCodeDbRow | null = null;
    let payoutAmountMmk = 0;
    let claimedSliceIndex: number | null = null;
    let claimedMetaMode = false;
    let claimedNativeSliceId: string | null = null;
    let hasSplitCols = true;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      let codeRes = await db
        .from('gift_codes')
        .select(hasSplitCols ? GIFT_CODE_SELECT_WITH_SPLIT : GIFT_CODE_SELECT_BASE)
        .eq('code', params.code)
        .maybeSingle();

      if (codeRes.error && hasSplitCols && isGiftCodesSplitSchemaMissing(codeRes.error)) {
        hasSplitCols = false;
        codeRes = (await db
          .from('gift_codes')
          .select(GIFT_CODE_SELECT_BASE)
          .eq('code', params.code)
          .maybeSingle()) as unknown as typeof codeRes;
      }

      if (codeRes.error) {
        if (isGiftCodesTablesMissing(codeRes.error)) {
          return await redeemGiftCodeFromSystemStore(params, deps);
        }
        console.error('[gift-code:fallback] code lookup error:', codeRes.error.message);
        return { ok: false, internalError: true };
      }

      const codeRow = codeRes.data as GiftCodeDbRow | null;
      if (!codeRow || isInternalSplitMetaRow(codeRow)) {
        return { ok: false, errorCode: 'INVALID_CODE' };
      }
      if (!codeRow.is_active) {
        return { ok: false, errorCode: 'DISABLED' };
      }
      if (codeRow.expires_at) {
        const expMs = Date.parse(codeRow.expires_at);
        if (!Number.isNaN(expMs) && expMs <= Date.now()) {
          return { ok: false, errorCode: 'EXPIRED' };
        }
      }
      const curUsed = Math.max(0, Math.floor(Number(codeRow.used_count) || 0));
      const maxUses = Math.max(0, Math.floor(Number(codeRow.max_uses) || 0));
      if (curUsed >= maxUses) {
        return { ok: false, errorCode: 'EXHAUSTED' };
      }

      // Check for companion random_split metadata row (pre-migration storage)
      const metaLookup = await db
        .from('gift_codes')
        .select('note')
        .eq('id', `${GIFT_CODE_META_PREFIX}${codeRow.id}`)
        .maybeSingle();

      const metaRawNote =
        !metaLookup.error && metaLookup.data && typeof metaLookup.data.note === 'string'
          ? metaLookup.data.note
          : null;
      const metaObj = parseRandomSplitMeta(metaRawNote);
      const isRandomSplit = codeRow.code_type === 'random_split' || Boolean(metaObj);

      const perUserLimit = isRandomSplit
        ? 1
        : Math.max(1, Math.floor(Number(codeRow.per_user_limit) || 1));

      const countRes = await db
        .from('gift_code_redemptions')
        .select('id', { count: 'exact', head: true })
        .eq('gift_code_id', codeRow.id)
        .in('user_id', candidateIds);

      if (countRes.error) {
        if (isGiftCodesTablesMissing(countRes.error)) {
          return await redeemGiftCodeFromSystemStore(params, deps);
        }
        console.error('[gift-code:fallback] user count error:', countRes.error.message);
        return { ok: false, internalError: true };
      }
      if ((countRes.count ?? 0) >= perUserLimit) {
        return { ok: false, errorCode: 'ALREADY_REDEEMED' };
      }

      if (isRandomSplit && metaObj && metaRawNote) {
        if (Object.values(metaObj.claims).some((c) => candidateIds.includes(c.userId))) {
          return { ok: false, errorCode: 'ALREADY_REDEEMED' };
        }
        let nextIdx = -1;
        for (let i = 0; i < metaObj.slices.length; i += 1) {
          if (!metaObj.claims[String(i)]) {
            nextIdx = i;
            break;
          }
        }
        if (nextIdx < 0) {
          return { ok: false, errorCode: 'EXHAUSTED' };
        }
        const candidateSliceAmt = Math.max(0, Math.round(Number(metaObj.slices[nextIdx]) || 0));
        if (
          candidateSliceAmt <= 0 ||
          metaObj.paidOutMmk + candidateSliceAmt > metaObj.totalPoolMmk
        ) {
          return { ok: false, errorCode: 'EXHAUSTED' };
        }

        const reservePatch: Record<string, unknown> = {
          used_count: curUsed + 1,
          updated_at: new Date().toISOString(),
        };
        if (hasSplitCols) {
          reservePatch.paid_out_mmk =
            Math.max(0, Math.round(Number(codeRow.paid_out_mmk) || 0)) + candidateSliceAmt;
        }

        const reserveRes = await db
          .from('gift_codes')
          .update(reservePatch)
          .eq('id', codeRow.id)
          .eq('used_count', curUsed)
          .eq('is_active', true)
          .lt('used_count', maxUses)
          .select(hasSplitCols ? GIFT_CODE_SELECT_WITH_SPLIT : GIFT_CODE_SELECT_BASE)
          .maybeSingle();

        if (reserveRes.error) {
          const msg = (reserveRes.error.message || '').toLowerCase();
          if (msg.includes('used_count') || msg.includes('check')) {
            return { ok: false, errorCode: 'EXHAUSTED' };
          }
          console.error('[gift-code:fallback] reserve CAS error:', reserveRes.error.message);
          return { ok: false, internalError: true };
        }
        if (!reserveRes.data) {
          continue;
        }

        const updatedMeta: RandomSplitMetaPayload = {
          ...metaObj,
          paidOutMmk: metaObj.paidOutMmk + candidateSliceAmt,
          claims: {
            ...metaObj.claims,
            [String(nextIdx)]: {
              userId: params.userId,
              redemptionId,
              amountMmk: candidateSliceAmt,
              claimedAt: new Date().toISOString(),
            },
          },
        };
        const metaCas = await db
          .from('gift_codes')
          .update({
            note: JSON.stringify(updatedMeta),
            updated_at: new Date().toISOString(),
          })
          .eq('id', `${GIFT_CODE_META_PREFIX}${codeRow.id}`)
          .eq('note', metaRawNote)
          .select('id')
          .maybeSingle();

        if (metaCas.error || !metaCas.data) {
          await releaseReservedGiftCodeSlot(codeRow.id, hasSplitCols ? candidateSliceAmt : 0, db);
          continue;
        }

        reservedRow = reserveRes.data as unknown as GiftCodeDbRow;
        payoutAmountMmk = candidateSliceAmt;
        claimedSliceIndex = nextIdx;
        claimedMetaMode = true;
        break;
      }

      if (isRandomSplit) {
        const sliceRes = await db
          .from('gift_code_slices')
          .select('id, slice_index, amount_mmk')
          .eq('gift_code_id', codeRow.id)
          .is('claimed_by_user_id', null)
          .order('slice_index', { ascending: true })
          .limit(1)
          .maybeSingle();

        if (sliceRes.error) {
          console.error('[gift-code:fallback] slice lookup error:', sliceRes.error.message);
          return { ok: false, internalError: true };
        }
        if (!sliceRes.data) {
          return { ok: false, errorCode: 'EXHAUSTED' };
        }
        const candidateSliceAmt = Math.max(0, Math.round(Number(sliceRes.data.amount_mmk) || 0));
        const poolLimit = Math.max(
          0,
          Math.round(Number(codeRow.total_pool_mmk ?? codeRow.amount_mmk) || 0),
        );
        const curPaid = Math.max(0, Math.round(Number(codeRow.paid_out_mmk) || 0));
        if (candidateSliceAmt <= 0 || curPaid + candidateSliceAmt > poolLimit) {
          return { ok: false, errorCode: 'EXHAUSTED' };
        }

        const reserveRes = await db
          .from('gift_codes')
          .update({
            used_count: curUsed + 1,
            paid_out_mmk: curPaid + candidateSliceAmt,
            updated_at: new Date().toISOString(),
          })
          .eq('id', codeRow.id)
          .eq('used_count', curUsed)
          .eq('is_active', true)
          .lt('used_count', maxUses)
          .select(GIFT_CODE_SELECT_WITH_SPLIT)
          .maybeSingle();

        if (reserveRes.error) {
          const msg = (reserveRes.error.message || '').toLowerCase();
          if (msg.includes('used_count') || msg.includes('check')) {
            return { ok: false, errorCode: 'EXHAUSTED' };
          }
          console.error('[gift-code:fallback] native reserve CAS error:', reserveRes.error.message);
          return { ok: false, internalError: true };
        }
        if (!reserveRes.data) continue;

        const sliceClaimRes = await db
          .from('gift_code_slices')
          .update({
            claimed_by_user_id: params.userId,
            redemption_id: redemptionId,
            claimed_at: new Date().toISOString(),
          })
          .eq('id', sliceRes.data.id)
          .is('claimed_by_user_id', null)
          .select('id')
          .maybeSingle();

        if (sliceClaimRes.error || !sliceClaimRes.data) {
          await releaseReservedGiftCodeSlot(codeRow.id, candidateSliceAmt, db);
          continue;
        }

        reservedRow = reserveRes.data as unknown as GiftCodeDbRow;
        payoutAmountMmk = candidateSliceAmt;
        claimedSliceIndex = Number(sliceRes.data.slice_index);
        claimedNativeSliceId = String(sliceRes.data.id);
        break;
      }

      // Fixed-amount CAS reserve
      const fixedAmount = Math.max(0, Math.round(Number(codeRow.amount_mmk) || 0));
      if (fixedAmount <= 0) {
        return { ok: false, errorCode: 'INVALID_CODE' };
      }

      const fixedPatch: Record<string, unknown> = {
        used_count: curUsed + 1,
        updated_at: new Date().toISOString(),
      };
      if (hasSplitCols) {
        fixedPatch.paid_out_mmk =
          Math.max(0, Math.round(Number(codeRow.paid_out_mmk) || 0)) + fixedAmount;
      }

      const reserveRes = await db
        .from('gift_codes')
        .update(fixedPatch)
        .eq('id', codeRow.id)
        .eq('used_count', curUsed)
        .eq('is_active', true)
        .lt('used_count', maxUses)
        .select(hasSplitCols ? GIFT_CODE_SELECT_WITH_SPLIT : GIFT_CODE_SELECT_BASE)
        .maybeSingle();

      if (reserveRes.error) {
        const msg = (reserveRes.error.message || '').toLowerCase();
        if (msg.includes('used_count') || msg.includes('check')) {
          return { ok: false, errorCode: 'EXHAUSTED' };
        }
        console.error('[gift-code:fallback] reserve CAS error:', reserveRes.error.message);
        return { ok: false, internalError: true };
      }

      if (reserveRes.data) {
        reservedRow = reserveRes.data as unknown as GiftCodeDbRow;
        payoutAmountMmk = fixedAmount;
        break;
      }
    }

    if (!reservedRow) {
      return { ok: false, errorCode: 'CONFLICT' };
    }

    const rollbackClaimAndSlot = async () => {
      if (claimedMetaMode && claimedSliceIndex !== null) {
        await releaseRandomSplitMetaClaim(reservedRow!.id, claimedSliceIndex, redemptionId, db);
      }
      if (claimedNativeSliceId) {
        await db
          .from('gift_code_slices')
          .update({
            claimed_by_user_id: null,
            redemption_id: null,
            claimed_at: null,
          })
          .eq('id', claimedNativeSliceId)
          .eq('redemption_id', redemptionId)
          .then(
            () => undefined,
            () => undefined,
          );
      }
      await releaseReservedGiftCodeSlot(reservedRow!.id, hasSplitCols ? payoutAmountMmk : 0, db);
    };

    if (payoutAmountMmk <= 0) {
      await rollbackClaimAndSlot();
      return { ok: false, errorCode: 'INVALID_CODE' };
    }

    const provisionalPrevWallet = Math.max(0, Math.round(params.initialWalletBalance));
    const provisionalNewWallet = provisionalPrevWallet + payoutAmountMmk;

    // 3. Record redemption BEFORE wallet credit (one-time claim & idempotency guard)
    const baseRedemptionPayload = {
      id: redemptionId,
      gift_code_id: reservedRow.id,
      code: reservedRow.code,
      user_id: params.userId,
      user_name: params.userName || null,
      user_phone: params.userPhone || null,
      user_email: params.userEmail || null,
      amount_mmk: payoutAmountMmk,
      previous_wallet: provisionalPrevWallet,
      new_wallet: provisionalNewWallet,
      request_id: params.requestId,
    };

    let insertRes = await db.from('gift_code_redemptions').insert({
      ...baseRedemptionPayload,
      ...(claimedSliceIndex !== null ? { slice_index: claimedSliceIndex } : {}),
    });

    if (
      insertRes.error &&
      claimedSliceIndex !== null &&
      isGiftCodesSplitSchemaMissing(insertRes.error)
    ) {
      insertRes = await db.from('gift_code_redemptions').insert(baseRedemptionPayload);
    }

    if (insertRes.error) {
      await rollbackClaimAndSlot();
      const errCode = String((insertRes.error as { code?: string }).code || '');
      if (errCode === '23505' && params.requestId) {
        const dupRes = await db
          .from('gift_code_redemptions')
          .select('id, user_id, code, amount_mmk, new_wallet')
          .eq('request_id', params.requestId)
          .maybeSingle();
        if (dupRes.data && candidateIds.includes(dupRes.data.user_id)) {
          return {
            ok: true,
            duplicate: true,
            redemptionId: dupRes.data.id,
            code: dupRes.data.code,
            amountMmk: Math.max(0, Math.round(Number(dupRes.data.amount_mmk) || 0)),
            walletBalance: Math.max(0, Math.round(Number(dupRes.data.new_wallet) || 0)),
          };
        }
        return { ok: false, errorCode: 'CONFLICT' };
      }
      console.error('[gift-code:fallback] redemption insert error:', insertRes.error.message);
      return { ok: false, internalError: true };
    }

    // 4. Multi-instance double-redeem guard after insert
    const postCountRes = await db
      .from('gift_code_redemptions')
      .select('id', { count: 'exact', head: true })
      .eq('gift_code_id', reservedRow.id)
      .in('user_id', candidateIds);

    const perUserLimit =
      claimedMetaMode || reservedRow.code_type === 'random_split'
        ? 1
        : Math.max(1, Math.floor(Number(reservedRow.per_user_limit) || 1));

    if (!postCountRes.error && (postCountRes.count ?? 0) > perUserLimit) {
      await db.from('gift_code_redemptions').delete().eq('id', redemptionId);
      await rollbackClaimAndSlot();
      return { ok: false, errorCode: 'ALREADY_REDEEMED' };
    }

    // 5. Credit wallet atomically
    const creditRes = await adjustWallet({
      userId: params.userId,
      userPhone: params.userPhone || null,
      userEmail: params.userEmail || null,
      userName: params.userName || null,
      deltaMmk: payoutAmountMmk,
    });

    if (!creditRes.ok) {
      console.error('[gift-code:fallback] wallet credit failed:', creditRes.error);
      await db.from('gift_code_redemptions').delete().eq('id', redemptionId);
      await rollbackClaimAndSlot();
      return { ok: false, internalError: true };
    }

    const actualPrevWallet = creditRes.previousBalance ?? provisionalPrevWallet;
    const actualNewWallet = creditRes.newBalance ?? provisionalNewWallet;
    if (
      actualPrevWallet !== provisionalPrevWallet ||
      actualNewWallet !== provisionalNewWallet
    ) {
      await db
        .from('gift_code_redemptions')
        .update({
          previous_wallet: actualPrevWallet,
          new_wallet: actualNewWallet,
        })
        .eq('id', redemptionId)
        .then(
          () => undefined,
          () => undefined,
        );
    }

    // 6. Best-effort log into public.recharges wallet credit history
    await recordRecharge({
      redemptionId,
      code: reservedRow.code,
      userId: params.userId,
      userName: params.userName,
      userPhone: params.userPhone || null,
      userEmail: params.userEmail || null,
      amountMmk: payoutAmountMmk,
      db,
    }).catch(() => {});

    return {
      ok: true,
      duplicate: false,
      redemptionId,
      code: reservedRow.code,
      amountMmk: payoutAmountMmk,
      walletBalance: actualNewWallet,
    };
  });
}

async function handleRedeemGiftCode(
  authHeader: string,
  rawBody: unknown,
  deps?: GiftCodeRedeemDeps & {
    resolveAuth?: (header: string) => Promise<Awaited<ReturnType<typeof resolveAuthenticatedArcadeUser>>>;
  },
): Promise<HandlerResult> {
  if (!HAS_SERVICE_ROLE_KEY && !deps?.db) {
    return {
      statusCode: 503,
      payload: {
        ok: false,
        error: 'Gift code redemption is temporarily unavailable. Server configuration missing.',
      },
    };
  }

  const db = deps?.db ?? supabaseAdmin;
  const auth = await (deps?.resolveAuth ?? resolveAuthenticatedArcadeUser)(authHeader);
  if (!auth.ok) {
    const mapped = mapGiftCodeErrorCode('UNAUTHORIZED', auth.error);
    return {
      statusCode: auth.statusCode,
      payload: { ok: false, error: mapped.message },
    };
  }

  if (checkGiftCodeRateLimit(auth.resolvedUserId)) {
    const mapped = mapGiftCodeErrorCode('RATE_LIMITED');
    return {
      statusCode: mapped.statusCode,
      payload: { ok: false, error: mapped.message, errorCode: 'RATE_LIMITED' },
    };
  }

  const body =
    rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)
      ? (rawBody as Record<string, unknown>)
      : {};
  const codeCheck = validateGiftCodeFormat(body.code);
  if (!codeCheck.ok) {
    recordGiftCodeFailedAttempt(auth.resolvedUserId);
    return {
      statusCode: 400,
      payload: { ok: false, error: codeCheck.error || 'Gift code မှားယွင်းနေပါသည်။' },
    };
  }

  if (codeCheck.code.startsWith(GIFT_CODE_INTERNAL_CODE_PREFIX)) {
    recordGiftCodeFailedAttempt(auth.resolvedUserId);
    const mapped = mapGiftCodeErrorCode('INVALID_CODE');
    return {
      statusCode: mapped.statusCode,
      payload: { ok: false, errorCode: 'INVALID_CODE', error: mapped.message },
    };
  }

  const rawRequestId = normalizeTextField(body.requestId, 96);
  const requestId =
    rawRequestId && /^[A-Za-z0-9_-]{8,96}$/.test(rawRequestId) ? rawRequestId : null;

  let targetUserId = auth.resolvedUserId;
  let currentWallet = auth.walletBalance;
  if (!auth.hasActivityRow && !deps?.db) {
    const ensuredRow = await ensureCustomerActivityRowForArcade({
      userId: auth.resolvedUserId,
      userPhone: auth.resolvedPhone,
      userEmail: auth.resolvedEmail,
      userName: auth.resolvedName,
    });
    if (ensuredRow) {
      targetUserId = ensuredRow.userId;
      currentWallet = ensuredRow.walletBalance;
    }
  }
  const userName = auth.resolvedName || auth.resolvedPhone || auth.resolvedEmail || null;

  // Pre-flight check: NEVER call legacy fixed-only SQL RPC on pre-migration random_split OR missing tables
  let useServerFallbackDirectly = false;
  let useSystemStoreDirectly = false;
  let preflightHasSplitCol = true;
  let preflightCodeRes = await db
    .from('gift_codes')
    .select('id, code_type')
    .eq('code', codeCheck.code)
    .maybeSingle();
  if (preflightCodeRes.error && isGiftCodesSplitSchemaMissing(preflightCodeRes.error)) {
    preflightHasSplitCol = false;
    preflightCodeRes = (await db
      .from('gift_codes')
      .select('id')
      .eq('code', codeCheck.code)
      .maybeSingle()) as unknown as typeof preflightCodeRes;
  }

  if (preflightCodeRes.error) {
    if (isGiftCodesTablesMissing(preflightCodeRes.error)) {
      useServerFallbackDirectly = true;
      useSystemStoreDirectly = true;
    } else {
      useServerFallbackDirectly = true;
    }
  } else if (preflightCodeRes.data) {
    const pRow = preflightCodeRes.data as { id: string; code_type?: string | null };
    if (pRow.id.startsWith(GIFT_CODE_META_PREFIX)) {
      recordGiftCodeFailedAttempt(auth.resolvedUserId);
      const mapped = mapGiftCodeErrorCode('INVALID_CODE');
      return {
        statusCode: mapped.statusCode,
        payload: { ok: false, errorCode: 'INVALID_CODE', error: mapped.message },
      };
    }
    const metaCheck = await db
      .from('gift_codes')
      .select('id')
      .eq('id', `${GIFT_CODE_META_PREFIX}${pRow.id}`)
      .maybeSingle();
    const hasCompanionMeta = !metaCheck.error && Boolean(metaCheck.data);
    if (hasCompanionMeta || (pRow.code_type === 'random_split' && !preflightHasSplitCol)) {
      useServerFallbackDirectly = true;
    }
  }

  let finalOutcome:
    | {
        ok: true;
        duplicate: boolean;
        redemptionId?: string;
        code: string;
        amountMmk: number;
        walletBalance: number;
      }
    | {
        ok: false;
        errorCode?: string;
        schemaNeedsMigration?: boolean;
        internalError?: boolean;
      };

  const redeemParams = {
    code: codeCheck.code,
    userId: targetUserId,
    candidateUserIds: auth.candidateUserIds,
    userName,
    userPhone: auth.resolvedPhone,
    userEmail: auth.resolvedEmail,
    requestId,
    initialWalletBalance: currentWallet,
  };

  if (useSystemStoreDirectly) {
    finalOutcome = await redeemGiftCodeFromSystemStore(redeemParams, deps);
  } else if (useServerFallbackDirectly) {
    finalOutcome = await redeemGiftCodeFallbackOnServer(redeemParams, deps);
  } else {
    const { data: rpcRes, error: rpcErr } = await db.rpc('redeem_gift_code_atomic', {
      p_code: codeCheck.code,
      p_user_id: targetUserId,
      p_user_name: userName,
      p_user_phone: auth.resolvedPhone || null,
      p_user_email: auth.resolvedEmail || null,
      p_request_id: requestId,
    });

    if (rpcErr) {
      console.warn(
        '[gift-code] redeem_gift_code_atomic RPC error; using server fallback:',
        rpcErr.code,
        rpcErr.message,
      );
      finalOutcome = await redeemGiftCodeFallbackOnServer(redeemParams, deps);
    } else {
      const result = (rpcRes && typeof rpcRes === 'object' ? rpcRes : {}) as Record<
        string,
        unknown
      >;
      if (!result.ok) {
        finalOutcome = {
          ok: false,
          errorCode: typeof result.error_code === 'string' ? result.error_code : '',
        };
      } else {
        finalOutcome = {
          ok: true,
          duplicate: Boolean(result.duplicate),
          redemptionId:
            typeof result.redemption_id === 'string' ? result.redemption_id : undefined,
          code: typeof result.code === 'string' ? result.code : codeCheck.code,
          amountMmk: Math.max(0, Math.round(Number(result.amount_mmk) || 0)),
          walletBalance: Math.max(0, Math.round(Number(result.wallet_balance) || 0)),
        };
      }
    }
  }

  if (!finalOutcome.ok) {
    if (finalOutcome.internalError) {
      return {
        statusCode: 500,
        payload: {
          ok: false,
          error: 'Gift code ထုတ်ယူရာတွင် အမှားအယွင်း ဖြစ်ပေါ်နေပါသည်။',
        },
      };
    }
    const errorCode = finalOutcome.errorCode || '';
    if (errorCode === 'INVALID_CODE' || errorCode === 'DISABLED' || errorCode === 'EXPIRED') {
      recordGiftCodeFailedAttempt(auth.resolvedUserId);
    }
    const mapped = mapGiftCodeErrorCode(errorCode);
    return {
      statusCode: mapped.statusCode,
      payload: {
        ok: false,
        errorCode: errorCode || undefined,
        error: mapped.message,
      },
    };
  }

  clearGiftCodeFailedAttempts(auth.resolvedUserId);

  let walletHistory: WalletHistoryRecord[] | undefined;
  try {
    walletHistory = await loadCustomerReferralWalletHistory(
      [targetUserId, ...auth.candidateUserIds],
      db,
    );
  } catch {
    // non-fatal
  }

  return {
    statusCode: 200,
    payload: {
      ok: true,
      duplicate: finalOutcome.duplicate,
      code: finalOutcome.code,
      redemptionId: finalOutcome.redemptionId,
      amountMmk: finalOutcome.amountMmk,
      walletBalance: finalOutcome.walletBalance,
      ...(walletHistory ? { walletHistory } : {}),
    },
  };
}

export { handleRedeemGiftCode as handleGiftCodeRedeemWithClient };

export async function handleCustomerHistoryOrGamesDispatch(params: {
  method: string;
  authHeader: string;
  action?: string | null;
  body?: unknown;
}): Promise<HandlerResult> {
  const method = (params.method || 'GET').toUpperCase();
  const bodyObj =
    params.body && typeof params.body === 'object' && !Array.isArray(params.body)
      ? (params.body as Record<string, unknown>)
      : {};
  const rawAction =
    typeof params.action === 'string' && params.action.trim()
      ? params.action.trim().toLowerCase()
      : typeof bodyObj.action === 'string' && bodyObj.action.trim()
        ? bodyObj.action.trim().toLowerCase()
        : '';

  if (!rawAction || rawAction === 'history') {
    if (method !== 'GET' && method !== 'POST') {
      return { statusCode: 405, payload: { ok: false, error: 'Method Not Allowed' } };
    }
    return handleCustomerHistory(params.authHeader);
  }

  switch (rawAction) {
    case 'games-status':
      if (method !== 'GET') {
        return { statusCode: 405, payload: { ok: false, error: 'Method Not Allowed' } };
      }
      return handleGamesStatus(params.authHeader);

    case 'games-tickets-purchase':
      if (method !== 'POST') {
        return { statusCode: 405, payload: { ok: false, error: 'Method Not Allowed' } };
      }
      return handlePurchaseGameTickets(params.authHeader, params.body);

    case 'games-session-start':
      if (method !== 'POST') {
        return { statusCode: 405, payload: { ok: false, error: 'Method Not Allowed' } };
      }
      return handleStartGameSession(params.authHeader, params.body);

    case 'games-session-complete':
      if (method !== 'POST') {
        return { statusCode: 405, payload: { ok: false, error: 'Method Not Allowed' } };
      }
      return handleCompleteGameSession(params.authHeader, params.body);

    case 'games-settle':
      if (method !== 'POST') {
        return { statusCode: 405, payload: { ok: false, error: 'Method Not Allowed' } };
      }
      return handleGameRoundSettle(params.authHeader, params.body);

    case 'spin-wheel-play':
      if (method !== 'POST') {
        return { statusCode: 405, payload: { ok: false, error: 'Method Not Allowed' } };
      }
      return handleSpinWheelPlay(params.authHeader, params.body);

    case 'gift-code-redeem':
      if (method !== 'POST') {
        return { statusCode: 405, payload: { ok: false, error: 'Method Not Allowed' } };
      }
      return handleRedeemGiftCode(params.authHeader, params.body);

    default:
      return {
        statusCode: 400,
        payload: { ok: false, error: `Unsupported action: ${rawAction.slice(0, 64)}` },
      };
  }
}
