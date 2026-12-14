import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SpinWheelSettings } from '../../src/types/store.js';
import {
  DEFAULT_SPIN_WHEEL_SETTINGS,
  computeSpinEligibility,
  getMyanmarDateKey,
  getRecordMyanmarDateKey,
  resolveSpinWheelSettings,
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

export const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
export const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID?.trim() || '';
export const TELEGRAM_WEBHOOK_SECRET =
  process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || '';
export const TELEGRAM_USE_WEBHOOK = process.env.TELEGRAM_USE_WEBHOOK === 'true';

const DEFAULT_SUPABASE_URL = 'https://oegxdymcqrhetlyxjptu.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_JzjmjxOfGJazmq_HwCkgEA_Mh1ghVpS';
const DEFAULT_ADMIN_PIN = '1234';

export const SUPABASE_URL =
  process.env.SUPABASE_URL?.trim() ||
  process.env.VITE_SUPABASE_URL?.trim() ||
  DEFAULT_SUPABASE_URL;

export const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
export const HAS_SERVICE_ROLE_KEY = Boolean(SUPABASE_SERVICE_ROLE_KEY);

const SUPABASE_KEY =
  SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY?.trim() ||
  process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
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
}

interface TelegramApiResponse<T = unknown> {
  ok: boolean;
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
const spinPlayLocks = new Set<string>();
const spinUsageTodayCache = new Map<
  string,
  { dateKey: string; count: number; lastAt: string }
>();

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

  const headerLine = isApproved
    ? `✅ <b>RECHARGE COMPLETED (ပြီးစီးပါပြီ) — ${escapeHtml(row.recharge_code)}</b>`
    : isRejected
      ? `❌ <b>RECHARGE REJECTED — ${escapeHtml(row.recharge_code)}</b>`
      : `💰 <b>NEW RECHARGE REQUEST — ${escapeHtml(row.recharge_code)}</b>`;

  const statusLabel = isApproved
    ? '✅ ပြီးစီးပါပြီ (Wallet ထဲ ထည့်သွင်းပြီး)'
    : isRejected
      ? '❌ ပယ်ဖျက်ပြီး (ငြင်းပယ်ထားသည်)'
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
        `👮 <b>Reviewed by:</b> ${escapeHtml(truncatePlainText(row.reviewed_by, 48))} · ${escapeHtml(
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
  return raw.startsWith(PROCESSING_REVIEWER_PREFIX)
    ? raw.slice(PROCESSING_REVIEWER_PREFIX.length).trim()
    : raw;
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

  const headerLine = isApproved
    ? `✅ <b>ORDER COMPLETED (ပြီးစီးပါပြီ) — ${escapeHtml(row.order_code)}</b>`
    : isRejected
      ? `❌ <b>ORDER REJECTED — ${escapeHtml(row.order_code)}</b>`
      : isProcessing
        ? `⚙️ <b>ORDER PROCESSING — ${escapeHtml(row.order_code)}</b>`
        : `🛒 <b>NEW GAME ORDER — ${escapeHtml(row.order_code)}</b>`;

  const statusLabel = isApproved
    ? '✅ ပြီးစီးပါပြီ (Top-Up ပေးပို့ပြီး)'
    : isRejected
      ? '❌ ပယ်ဖျက်ပြီး (Wallet ထဲ ငွေပြန်အမ်းပြီး)'
      : isProcessing
        ? '⚙️ လုပ်ဆောင်နေပါသည် (Processing)'
        : '⏳ စစ်ဆေးဆဲ (Admin အတည်ပြုရန် စောင့်ဆိုင်းနေသည်)';

  const playerIdDisplay =
    row.game_id_value === 'No ID Required'
      ? 'No ID Required'
      : row.server_id_value
        ? `${row.game_id_value} (${row.server_id_value})`
        : row.game_id_value;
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
    `🪪 <b>Player ID / Server ID:</b> <code>${escapeHtml(truncatePlainText(playerIdDisplay, 100))}</code>`,
  ];

  if (playerNameDisplay) {
    lines.push(
      `🕹 <b>Player Name:</b> <code>${escapeHtml(truncatePlainText(playerNameDisplay, 100))}</code>`,
    );
  }

  if (row.discount_amount && row.discount_amount > 0 && row.original_amount) {
    lines.push(
      `🏷 <b>VIP Discount (${escapeHtml(truncatePlainText(row.vip_level || 'VIP', 40))} · -${escapeHtml(row.discount_percent || 0)}%):</b> -${escapeHtml(formatMmkAmount(row.discount_amount))} <i>(Original: ${escapeHtml(formatMmkAmount(row.original_amount))})</i>`,
    );
  }

  lines.push(
    `💵 <b>Amount:</b> <b>${escapeHtml(formatMmkAmount(row.total_amount))}</b>`,
    `👤 <b>Customer:</b> ${escapeHtml(customerParts)}`,
    `📌 <b>Status:</b> ${statusLabel}`,
  );

  if (row.admin_note) {
    lines.push(`📝 <b>Admin Note:</b> ${escapeHtml(truncatePlainText(row.admin_note, 320))}`);
  }

  const displayReviewer = formatStoredReviewer(row.reviewed_by);
  if (displayReviewer && (isApproved || isRejected)) {
    lines.push(
      `👮 <b>Reviewed by:</b> ${escapeHtml(displayReviewer)} · ${escapeHtml(
        formatReadableTimestamp(row.reviewed_at),
      )}`,
    );
  } else if (displayReviewer && isProcessing) {
    lines.push(
      `👮 <b>Processing by:</b> ${escapeHtml(displayReviewer)} · ${escapeHtml(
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

function buildTelegramCallbackData(
  prefix: string,
  primaryId: string,
  fallbackCode?: string | null,
): string {
  const candidate = `${prefix}${primaryId}`;
  if (Buffer.byteLength(candidate, 'utf8') <= 64) {
    return candidate;
  }
  const cleanFallback = fallbackCode ? fallbackCode.trim() : '';
  if (cleanFallback) {
    const fallbackCandidate = `${prefix}${cleanFallback}`;
    if (Buffer.byteLength(fallbackCandidate, 'utf8') <= 64) {
      return fallbackCandidate;
    }
  }
  return `${prefix}#MSG`;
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

  const deductRow = [
    {
      text: '💸 ငွေနှုတ်မည်',
      callback_data: buildTelegramCallbackData('wdm_r:', row.id, row.recharge_code),
    },
  ];

  if (isApproved || isRejected) {
    return {
      inline_keyboard: [deductRow],
    };
  }

  return {
    inline_keyboard: [
      [
        {
          text: '✅ လက်ခံမည်',
          callback_data: buildTelegramCallbackData('rec_approve:', row.id, row.recharge_code),
        },
        {
          text: '❌ ငြင်းပယ်မည်',
          callback_data: buildTelegramCallbackData('rec_reject:', row.id, row.recharge_code),
        },
      ],
      deductRow,
    ],
  };
}

function getOrderInlineKeyboard(row: DbOrderRow) {
  const effectiveStatus = getEffectiveOrderStatus(row);
  const isFinal =
    effectiveStatus === 'အတည်ပြုပြီး' || effectiveStatus === 'ပယ်ဖျက်ပြီး';

  const deductRow = [
    {
      text: '💸 ငွေနှုတ်မည်',
      callback_data: buildTelegramCallbackData('wdm_o:', row.id, row.order_code),
    },
  ];

  if (isFinal) {
    return { inline_keyboard: [deductRow] };
  }

  const isProcessing = effectiveStatus === 'လုပ်ဆောင်နေပါသည်';

  if (isProcessing) {
    return {
      inline_keyboard: [
        [
          {
            text: '✅ ပြီးစီးပါပြီ',
            callback_data: buildTelegramCallbackData('ord_complete:', row.id, row.order_code),
          },
          {
            text: '❌ ပယ်ဖျက်မည်',
            callback_data: buildTelegramCallbackData('ord_reject:', row.id, row.order_code),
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
          callback_data: buildTelegramCallbackData('ord_process:', row.id, row.order_code),
        },
        {
          text: '✅ အတည်ပြုမည်',
          callback_data: buildTelegramCallbackData('ord_approve:', row.id, row.order_code),
        },
      ],
      [
        {
          text: '✅ ပြီးစီးပါပြီ',
          callback_data: buildTelegramCallbackData('ord_complete:', row.id, row.order_code),
        },
        {
          text: '❌ ပယ်ဖျက်မည်',
          callback_data: buildTelegramCallbackData('ord_reject:', row.id, row.order_code),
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
): Promise<TelegramApiResponse<T>> {
  if (!TELEGRAM_BOT_TOKEN) {
    return { ok: false, description: 'TELEGRAM_BOT_TOKEN is not configured' };
  }

  const controller = new AbortController();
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
      description: `Invalid JSON response (HTTP ${res.status})`,
    }))) as TelegramApiResponse<T>;
    if (!data.ok) {
      const desc = data.description || `HTTP ${res.status}`;
      if (!desc.toLowerCase().includes('message is not modified')) {
        console.warn(`[telegramApi:${method}] failed:`, desc);
      }
    }
    return data;
  } catch (err) {
    const desc = err instanceof Error ? err.message : 'Telegram request failed';
    console.error(`[telegramApi:${method}] exception:`, desc);
    return {
      ok: false,
      description: desc,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function editRechargeTelegramMessage(
  chatId: string | number,
  messageId: number,
  row: DbRechargeRow,
  preferCaption: boolean,
): Promise<void> {
  const html = buildRechargeMessageHtml(row);
  const markup = getRechargeInlineKeyboard(row);

  if (preferCaption) {
    const capRes = await telegramApi('editMessageCaption', {
      chat_id: chatId,
      message_id: messageId,
      caption: html,
      parse_mode: 'HTML',
      reply_markup: markup,
    });
    if (
      capRes.ok ||
      (capRes.description || '').toLowerCase().includes('message is not modified')
    ) {
      return;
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

  if (
    textRes.ok ||
    (textRes.description || '').toLowerCase().includes('message is not modified')
  ) {
    return;
  }

  if (!preferCaption) {
    await telegramApi('editMessageCaption', {
      chat_id: chatId,
      message_id: messageId,
      caption: html,
      parse_mode: 'HTML',
      reply_markup: markup,
    });
  }
}

async function editOrderTelegramMessage(
  chatId: string | number,
  messageId: number,
  row: DbOrderRow,
): Promise<void> {
  const html = buildOrderMessageHtml(row);
  const markup = getOrderInlineKeyboard(row);
  const textRes = await telegramApi('editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text: html,
    parse_mode: 'HTML',
    reply_markup: markup,
  });

  if (
    !textRes.ok &&
    (textRes.description || '').toLowerCase().includes('there is no text')
  ) {
    await telegramApi('editMessageCaption', {
      chat_id: chatId,
      message_id: messageId,
      caption: html,
      parse_mode: 'HTML',
      reply_markup: markup,
    });
  }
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

async function lookupRechargeRecord(
  identifier: string,
  messageId?: number | null,
): Promise<{ row: DbRechargeRow | null; error?: string }> {
  const clean = typeof identifier === 'string' ? identifier.trim() : '';
  let lastError: string | undefined;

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

    const byCode = await supabaseAdmin
      .from('recharges')
      .select('*')
      .eq('recharge_code', clean)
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
}

async function getRechargeByIdentifier(
  identifier: string,
  messageId?: number | null,
): Promise<DbRechargeRow | null> {
  const res = await lookupRechargeRecord(identifier, messageId);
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
    return {
      row: null,
      error: err instanceof Error ? err.message : 'Customer lookup failed',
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

    const applyUpdate = async (row: ActivityWalletRow) => {
      const currentBal = Math.max(0, Math.round(Number(row.wallet_balance) || 0));
      if (delta < 0 && currentBal <= 0) {
        return {
          ok: false,
          previousBalance: 0,
          newBalance: 0,
          actualDelta: 0,
          matchedRow: row,
          error: 'Customer Wallet လက်ကျန်ငွေ 0 MMK ဖြစ်နေပါသဖြင့် ထပ်မံနှုတ်ယူ၍မရပါ။',
        };
      }
      const nextBal = Math.max(0, currentBal + delta);
      const actualDelta = nextBal - currentBal;

      const { data: updated, error: updErr } = await supabaseAdmin
        .from('users_activity')
        .update({ wallet_balance: nextBal })
        .eq('user_id', row.user_id)
        .eq('wallet_balance', row.wallet_balance)
        .select('user_id, account_name, phone_number, email, wallet_balance, last_login_at')
        .maybeSingle();

      if (updErr) {
        return { ok: false, error: updErr.message };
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

      // Single retry on concurrent balance update
      const { data: fresh, error: freshErr } = await supabaseAdmin
        .from('users_activity')
        .select('user_id, account_name, phone_number, email, wallet_balance, last_login_at')
        .eq('user_id', row.user_id)
        .maybeSingle();
      if (freshErr || !fresh) {
        return {
          ok: false,
          error: freshErr?.message || 'Concurrent wallet update failed',
        };
      }
      const freshRow = fresh as ActivityWalletRow;
      const freshBal = Math.max(0, Math.round(Number(freshRow.wallet_balance) || 0));
      if (delta < 0 && freshBal <= 0) {
        return {
          ok: false,
          previousBalance: 0,
          newBalance: 0,
          actualDelta: 0,
          matchedRow: freshRow,
          error: 'Customer Wallet လက်ကျန်ငွေ 0 MMK ဖြစ်နေပါသဖြင့် ထပ်မံနှုတ်ယူ၍မရပါ။',
        };
      }
      const retryNextBal = Math.max(0, freshBal + delta);
      const { data: retryUpd, error: retryErr } = await supabaseAdmin
        .from('users_activity')
        .update({ wallet_balance: retryNextBal })
        .eq('user_id', freshRow.user_id)
        .select('user_id, account_name, phone_number, email, wallet_balance, last_login_at')
        .single();
      if (retryErr) {
        return { ok: false, error: retryErr.message };
      }
      return {
        ok: true,
        previousBalance: freshBal,
        newBalance: retryNextBal,
        actualDelta: retryNextBal - freshBal,
        matchedRow: retryUpd as ActivityWalletRow,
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
      return {
        ok: false,
        error: insErr?.message || 'Customer wallet insert failed',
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
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Wallet balance update failed',
    };
  }
}

async function creditUserWalletOnServer(
  row: DbRechargeRow,
): Promise<{ ok: boolean; error?: string }> {
  const amount = Number(row.amount) || 0;
  if (!Number.isFinite(amount) || amount <= 0) return { ok: true };
  return adjustUserWalletOnServer({
    userId: row.user_id,
    userPhone: row.user_phone,
    userEmail: row.user_email,
    userName: row.user_name,
    deltaMmk: amount,
  });
}

async function approveRechargeInDb(
  identifier: string,
  reviewer: string,
  chatId: string | null,
  messageId: number | null,
): Promise<{ row: DbRechargeRow | null; existing: DbRechargeRow | null; error?: string }> {
  const lookup = await lookupRechargeRecord(identifier, messageId);
  const existing = lookup.row;
  if (!existing) {
    if (lookup.error) {
      return { row: null, existing: null, error: lookup.error };
    }
    if (HAS_SERVICE_ROLE_KEY) {
      return { row: null, existing: null };
    }
  }

  if (existing && (isRechargeApprovedStatus(existing.status) || isRechargeRejectedStatus(existing.status))) {
    return { row: null, existing };
  }

  const targetId = existing?.id || identifier;
  const nowIso = new Date().toISOString();

  if (HAS_SERVICE_ROLE_KEY && existing) {
    const updatePatch: Record<string, unknown> = {
      status: 'အတည်ပြုပြီး',
      reviewed_by: reviewer,
      reviewed_at: nowIso,
    };
    if (chatId) updatePatch.telegram_chat_id = chatId;
    if (messageId) updatePatch.telegram_message_id = messageId;

    let { data: updated, error } = await supabaseAdmin
      .from('recharges')
      .update(updatePatch)
      .eq('id', targetId)
      .eq('status', existing.status)
      .select()
      .maybeSingle();

    if (error && isStatusCheckConstraintError(error)) {
      const retry = await supabaseAdmin
        .from('recharges')
        .update({ ...updatePatch, status: 'approved' })
        .eq('id', targetId)
        .eq('status', existing.status)
        .select()
        .maybeSingle();
      updated = retry.data;
      error = retry.error;
    }

    if (updated) {
      const row = updated as DbRechargeRow;
      const walletRes = await creditUserWalletOnServer(row);
      if (!walletRes.ok) {
        console.error('[approveRechargeInDb] wallet credit failed, rolling back:', row.id, walletRes.error);
        await supabaseAdmin
          .from('recharges')
          .update({
            status: existing.status || 'စစ်ဆေးဆဲ',
            reviewed_by: existing.reviewed_by ?? null,
            reviewed_at: existing.reviewed_at ?? null,
          })
          .eq('id', row.id);
        return {
          row: null,
          existing,
          error: walletRes.error || 'Wallet credit failed',
        };
      }
      recentRechargePayloads.set(row.id, row);
      return { row, existing };
    }

    if (error) {
      console.error('[approveRechargeInDb] db update error:', targetId, error.message);
      return { row: null, existing, error: error.message };
    }

    // Re-fetch in case of concurrent click that just finished
    const refreshed = await lookupRechargeRecord(targetId, messageId);
    return { row: null, existing: refreshed.row || existing };
  }

  const rpcRes = await supabaseAdmin.rpc('telegram_approve_recharge', {
    p_recharge_identifier: targetId,
    p_reviewer: reviewer,
    p_chat_id: chatId,
    p_message_id: messageId,
  });

  if (!rpcRes.error && rpcRes.data) {
    const row = rpcRes.data as DbRechargeRow;
    recentRechargePayloads.set(row.id, row);
    return { row, existing };
  }

  const updatePatch: Record<string, unknown> = {
    status: 'အတည်ပြုပြီး',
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
    ? await fallbackQuery.eq('status', existing.status).select().maybeSingle()
    : await fallbackQuery.in('status', ['စစ်ဆေးဆဲ', 'pending', 'Pending']).select().maybeSingle();

  if (updated) {
    const row = updated as DbRechargeRow;
    await creditUserWalletOnServer(row);
    recentRechargePayloads.set(row.id, row);
    return { row, existing };
  }

  return {
    row: null,
    existing,
    error: rpcRes.error?.message || error?.message,
  };
}

async function rejectRechargeInDb(
  identifier: string,
  adminNote: string,
  reviewer: string,
  chatId: string | null,
  messageId: number | null,
): Promise<{ row: DbRechargeRow | null; existing: DbRechargeRow | null; error?: string }> {
  const lookup = await lookupRechargeRecord(identifier, messageId);
  const existing = lookup.row;
  if (!existing) {
    if (lookup.error) {
      return { row: null, existing: null, error: lookup.error };
    }
    if (HAS_SERVICE_ROLE_KEY) {
      return { row: null, existing: null };
    }
  }

  if (existing && (isRechargeApprovedStatus(existing.status) || isRechargeRejectedStatus(existing.status))) {
    return { row: null, existing };
  }

  const targetId = existing?.id || identifier;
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

    let { data: updated, error } = await supabaseAdmin
      .from('recharges')
      .update(updatePatch)
      .eq('id', targetId)
      .eq('status', existing.status)
      .select()
      .maybeSingle();

    if (error && isStatusCheckConstraintError(error)) {
      const retry = await supabaseAdmin
        .from('recharges')
        .update({ ...updatePatch, status: 'rejected' })
        .eq('id', targetId)
        .eq('status', existing.status)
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

    const refreshed = await lookupRechargeRecord(targetId, messageId);
    return { row: null, existing: refreshed.row || existing };
  }

  const rpcRes = await supabaseAdmin.rpc('telegram_reject_recharge', {
    p_recharge_identifier: targetId,
    p_admin_note: adminNote,
    p_reviewer: reviewer,
    p_chat_id: chatId,
    p_message_id: messageId,
  });

  if (!rpcRes.error && rpcRes.data) {
    const row = rpcRes.data as DbRechargeRow;
    recentRechargePayloads.set(row.id, row);
    return { row, existing };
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
    ? await fallbackQuery.eq('status', existing.status).select().maybeSingle()
    : await fallbackQuery.in('status', ['စစ်ဆေးဆဲ', 'pending', 'Pending']).select().maybeSingle();

  if (updated) {
    const row = updated as DbRechargeRow;
    recentRechargePayloads.set(row.id, row);
    return { row, existing };
  }

  return {
    row: null,
    existing,
    error: rpcRes.error?.message || error?.message,
  };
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

    if (!rpcRes.error && rpcRes.data) {
      return rpcRes.data as DbRechargeRow;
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
          ? Math.min(90, Math.round(discountPctRaw * 10) / 10)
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
    },
  };
}

async function lookupOrderRecord(
  identifier: string,
  messageId?: number | null,
): Promise<{ row: DbOrderRow | null; error?: string }> {
  const clean = typeof identifier === 'string' ? identifier.trim() : '';
  let lastError: string | undefined;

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

    const byCode = await supabaseAdmin
      .from('orders')
      .select('*')
      .eq('order_code', clean)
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
}

async function getOrderByIdentifier(
  identifier: string,
  messageId?: number | null,
): Promise<DbOrderRow | null> {
  const res = await lookupOrderRecord(identifier, messageId);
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

  const byId = await getOrderByIdentifier(params.id);
  if (byId) {
    if (payloadPlayerName && !resolveOrderPlayerName(byId)) {
      await saveOrderPlayerName(byId.id, payloadPlayerName);
    }
    return {
      row: {
        ...byId,
        player_name: resolveOrderPlayerName(byId) ?? payloadPlayerName,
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
): Promise<{ row: DbOrderRow | null; existing: DbOrderRow | null; error?: string }> {
  const lookup = await lookupOrderRecord(identifier, messageId);
  const existing = lookup.row;
  if (!existing && lookup.error) {
    return { row: null, existing: null, error: lookup.error };
  }

  if (existing && getEffectiveOrderStatus(existing) !== 'စစ်ဆေးဆဲ') {
    return { row: null, existing };
  }

  const targetId = existing?.id || identifier;
  const nowIso = new Date().toISOString();

  if (!HAS_SERVICE_ROLE_KEY) {
    const rpcRes = await supabaseAdmin.rpc('telegram_process_order', {
      p_order_identifier: targetId,
      p_reviewer: reviewer,
      p_chat_id: chatId,
      p_message_id: messageId,
    });

    if (!rpcRes.error && rpcRes.data) {
      const row = rpcRes.data as DbOrderRow;
      recentOrderPayloads.set(row.id, row);
      return { row, existing };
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
    ? await baseQuery.eq('status', existing.status).select().maybeSingle()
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
      ? await engQuery.eq('status', existing.status).select().maybeSingle()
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
        ? await markerQuery.eq('status', existing.status).select().maybeSingle()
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

  const refreshed = await lookupOrderRecord(targetId, messageId);
  return { row: null, existing: refreshed.row || existing };
}

async function approveOrderInDb(
  identifier: string,
  reviewer: string,
  chatId: string | null,
  messageId: number | null,
): Promise<{ row: DbOrderRow | null; existing: DbOrderRow | null; error?: string }> {
  const lookup = await lookupOrderRecord(identifier, messageId);
  const existing = lookup.row;
  if (!existing && lookup.error) {
    return { row: null, existing: null, error: lookup.error };
  }

  if (existing) {
    const eff = getEffectiveOrderStatus(existing);
    if (eff === 'အတည်ပြုပြီး' || eff === 'ပယ်ဖျက်ပြီး') {
      return { row: null, existing };
    }
  } else if (HAS_SERVICE_ROLE_KEY) {
    return { row: null, existing: null };
  }

  const targetId = existing?.id || identifier;
  const nowIso = new Date().toISOString();

  if (HAS_SERVICE_ROLE_KEY && existing) {
    const updatePatch: Record<string, unknown> = {
      status: 'အတည်ပြုပြီး',
      reviewed_by: reviewer,
      reviewed_at: nowIso,
    };
    if (chatId) updatePatch.telegram_chat_id = chatId;
    if (messageId) updatePatch.telegram_message_id = messageId;

    let { data: updated, error } = await supabaseAdmin
      .from('orders')
      .update(updatePatch)
      .eq('id', targetId)
      .eq('status', existing.status)
      .select()
      .maybeSingle();

    if (error && isStatusCheckConstraintError(error)) {
      const retry = await supabaseAdmin
        .from('orders')
        .update({ ...updatePatch, status: 'approved' })
        .eq('id', targetId)
        .eq('status', existing.status)
        .select()
        .maybeSingle();
      updated = retry.data;
      error = retry.error;
    }

    if (updated) {
      const row = updated as DbOrderRow;
      recentOrderPayloads.set(row.id, row);
      return { row, existing };
    }
    if (error) {
      console.error('[approveOrderInDb] db update error:', targetId, error.message);
      return { row: null, existing, error: error.message };
    }
    const refreshed = await lookupOrderRecord(targetId, messageId);
    return { row: null, existing: refreshed.row || existing };
  }

  const rpcRes = await supabaseAdmin.rpc('telegram_approve_order', {
    p_order_identifier: targetId,
    p_reviewer: reviewer,
    p_admin_note: null,
  });

  if (!rpcRes.error && rpcRes.data) {
    const row = rpcRes.data as DbOrderRow;
    recentOrderPayloads.set(row.id, row);
    return { row, existing };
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
    ? await fallbackQuery.eq('status', existing.status).select().maybeSingle()
    : await fallbackQuery
        .in('status', ['စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'pending', 'processing'])
        .select()
        .maybeSingle();

  if (updated) {
    const row = updated as DbOrderRow;
    recentOrderPayloads.set(row.id, row);
    return { row, existing };
  }

  return {
    row: null,
    existing,
    error: rpcRes.error?.message || error?.message,
  };
}

async function rejectOrderInDb(
  identifier: string,
  adminNote: string,
  reviewer: string,
  chatId: string | null,
  messageId: number | null,
): Promise<{ row: DbOrderRow | null; existing: DbOrderRow | null; error?: string }> {
  const lookup = await lookupOrderRecord(identifier, messageId);
  const existing = lookup.row;
  if (!existing && lookup.error) {
    return { row: null, existing: null, error: lookup.error };
  }

  if (existing) {
    const eff = getEffectiveOrderStatus(existing);
    if (eff === 'အတည်ပြုပြီး' || eff === 'ပယ်ဖျက်ပြီး') {
      return { row: null, existing };
    }
  } else if (HAS_SERVICE_ROLE_KEY) {
    return { row: null, existing: null };
  }

  const targetId = existing?.id || identifier;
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

    let { data: updated, error } = await supabaseAdmin
      .from('orders')
      .update(updatePatch)
      .eq('id', targetId)
      .eq('status', existing.status)
      .select()
      .maybeSingle();

    if (error && isStatusCheckConstraintError(error)) {
      const retry = await supabaseAdmin
        .from('orders')
        .update({ ...updatePatch, status: 'rejected' })
        .eq('id', targetId)
        .eq('status', existing.status)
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
    const refreshed = await lookupOrderRecord(targetId, messageId);
    return { row: null, existing: refreshed.row || existing };
  }

  const rpcRes = await supabaseAdmin.rpc('telegram_reject_order', {
    p_order_identifier: targetId,
    p_admin_note: adminNote,
    p_reviewer: reviewer,
  });

  if (!rpcRes.error && rpcRes.data) {
    const row = rpcRes.data as DbOrderRow;
    recentOrderPayloads.set(row.id, row);
    return { row, existing };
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
    ? await fallbackQuery.eq('status', existing.status).select().maybeSingle()
    : await fallbackQuery
        .in('status', ['စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'pending', 'processing'])
        .select()
        .maybeSingle();

  if (updated) {
    const row = updated as DbOrderRow;
    await refundOrderWalletOnServer(row);
    recentOrderPayloads.set(row.id, row);
    return { row, existing };
  }

  return {
    row: null,
    existing,
    error: rpcRes.error?.message || error?.message,
  };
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
    if (!rpcRes.error && rpcRes.data) {
      const row = rpcRes.data as DbOrderRow;
      recentOrderPayloads.set(row.id, row);
      return row;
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
    const lookup = await lookupOrderRecord(identifier, messageId);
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
  const lookup = await lookupRechargeRecord(identifier, messageId);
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
  return {
    get isAnswered() {
      return answered;
    },
    async answer(text?: string, showAlert = false): Promise<void> {
      if (answered || !callbackQueryId || !TELEGRAM_BOT_TOKEN) return;
      answered = true;
      const payload: Record<string, unknown> = {
        callback_query_id: callbackQueryId,
      };
      if (text) {
        payload.text = text.slice(0, 195);
        if (showAlert) {
          payload.show_alert = true;
        }
      }
      await telegramApi('answerCallbackQuery', payload, 8000).catch((err) => {
        console.error('[answerCallbackQuery] failed:', err);
      });
    },
  };
}

export async function handleTelegramUpdate(update: TelegramUpdate): Promise<void> {
  const configuredChatId = TELEGRAM_CHAT_ID.trim();

  if (update.callback_query) {
    const cb = update.callback_query;
    const msg = cb.message;
    const chatId = msg ? String(msg.chat.id).trim() : '';
    const cbResponder = createCallbackAnswerer(cb.id);

    try {
      if (!TELEGRAM_BOT_TOKEN || !configuredChatId) {
        console.error('[telegram/callback] Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID');
        await cbResponder.answer('Telegram bot configuration is incomplete.', true);
        return;
      }

      if (!msg || chatId !== configuredChatId) {
        console.warn('[telegram/callback] Unauthorized or missing message chat:', {
          receivedChatId: chatId,
          hasMessage: Boolean(msg),
        });
        await cbResponder.answer('Unauthorized Telegram chat.', true);
        return;
      }

      const dataStr = typeof cb.data === 'string' ? cb.data : '';
      const firstColon = dataStr.indexOf(':');
      const action = firstColon > 0 ? dataStr.slice(0, firstColon).trim() : '';
      const rest = firstColon > 0 ? dataStr.slice(firstColon + 1).trim() : '';
      const reviewer = formatReviewerName(cb.from);
      const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;

      // Wallet deduct submenu / preset / custom / back callbacks
      if (action === 'wdm_o' || action === 'wdm_r') {
        const entityType = action === 'wdm_o' ? 'o' : 'r';
        const entityId = rest;
        if (!entityId) {
          await cbResponder.answer('Missing record identifier.', true);
          return;
        }
        await cbResponder.answer('💸 Customer Wallet မှ နှုတ်မည့် MMK ပမာဏကို ရွေးချယ်ပါ။');
        await telegramApi('editMessageReplyMarkup', {
          chat_id: chatId,
          message_id: msg.message_id,
          reply_markup: getWalletDeductKeyboard(entityType, entityId),
        });
        return;
      }

      if (action === 'wdb_o' || action === 'wdb_r') {
        const entityType = action === 'wdb_o' ? 'o' : 'r';
        const entityId = rest;
        await cbResponder.answer();
        const target = await resolveEntityForWalletDeduction(
          entityType,
          entityId,
          msg.message_id,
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
        return;
      }

      if (action === 'wda_o' || action === 'wda_r') {
        const entityType = action === 'wda_o' ? 'o' : 'r';
        const secondColon = rest.indexOf(':');
        const rawAmt = secondColon > 0 ? Number(rest.slice(0, secondColon)) : 0;
        const entityId = secondColon > 0 ? rest.slice(secondColon + 1).trim() : '';
        if (!entityId || !Number.isFinite(rawAmt) || rawAmt <= 0) {
          await cbResponder.answer('Invalid deduction amount.', true);
          return;
        }
        const target = await resolveEntityForWalletDeduction(
          entityType,
          entityId,
          msg.message_id,
        );
        if (!target || target.error) {
          await cbResponder.answer(
            target?.error ? `Database Error: ${target.error}` : 'Record not found in database.',
            true,
          );
          return;
        }
        const deductRes = await adjustUserWalletOnServer({
          userId: target.userId,
          userPhone: target.userPhone,
          userEmail: target.userEmail,
          userName: target.userName,
          deltaMmk: -Math.round(rawAmt),
        });
        if (!deductRes.ok) {
          await cbResponder.answer(deductRes.error || 'Wallet deduction failed', true);
          return;
        }
        const deductedAmt = Math.abs(deductRes.actualDelta || 0);
        const newBal = deductRes.newBalance ?? 0;
        await cbResponder.answer(
          `✅ ${formatMmkAmount(deductedAmt)} နှုတ်ယူပြီး! လက်ကျန်: ${formatMmkAmount(newBal)}`,
          true,
        );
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
        return;
      }

      if (action === 'wdc_o' || action === 'wdc_r') {
        const entityType = action === 'wdc_o' ? 'o' : 'r';
        const entityId = rest;
        const target = await resolveEntityForWalletDeduction(
          entityType,
          entityId,
          msg.message_id,
        );
        if (!target || target.error) {
          await cbResponder.answer(
            target?.error ? `Database Error: ${target.error}` : 'Record not found in database.',
            true,
          );
          return;
        }
        await cbResponder.answer('နှုတ်ယူလိုသော MMK ပမာဏကို Reply ပြန်ပို့ပေးပါ။');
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
        return;
      }

      const entityId = rest;
      const allowedActions = new Set([
        'rec_approve',
        'rec_reject',
        'ord_process',
        'ord_approve',
        'ord_complete',
        'ord_reject',
      ]);
      if (!entityId || !allowedActions.has(action)) {
        await cbResponder.answer();
        return;
      }

      if (action === 'rec_approve') {
        const result = await approveRechargeInDb(
          entityId,
          reviewer,
          chatId,
          msg.message_id,
        );

        if (result.row) {
          await cbResponder.answer(
            `✅ ${result.row.recharge_code} ပြီးစီးပါပြီ! Wallet ထဲ ${formatMmkAmount(result.row.amount)} ထည့်သွင်းပြီးပါပြီ။`,
          );
          await editRechargeTelegramMessage(chatId, msg.message_id, result.row, hasPhoto);
        } else {
          const alertMsg = result.error
            ? `Database Update Error: ${result.error}`
            : result.existing
              ? `${result.existing.recharge_code} သည် ${isRechargeApprovedStatus(result.existing.status) ? 'ပြီးစီးပါပြီ' : result.existing.status} ဖြစ်နေပြီးသား ဖြစ်ပါသည်။`
              : HAS_SERVICE_ROLE_KEY
                ? 'Recharge record မတွေ့ရှိပါ။'
                : 'SUPABASE_SERVICE_ROLE_KEY မထည့်ရသေးပါသဖြင့် Status update မလုပ်နိုင်ပါ။';

          await cbResponder.answer(alertMsg, Boolean(result.error || !HAS_SERVICE_ROLE_KEY));
          if (result.existing) {
            await editRechargeTelegramMessage(chatId, msg.message_id, result.existing, hasPhoto);
          }
        }
        return;
      }

      if (action === 'rec_reject') {
        const result = await rejectRechargeInDb(
          entityId,
          DEFAULT_REJECT_NOTE,
          reviewer,
          chatId,
          msg.message_id,
        );

        if (result.row) {
          await cbResponder.answer(
            `❌ ${result.row.recharge_code} ငြင်းပယ်ပြီးပါပြီ။ မှတ်ချက်ရေးလိုပါက Reply ပြန်ပို့ပါ။`,
          );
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
        } else {
          const alertMsg = result.error
            ? `Database Update Error: ${result.error}`
            : result.existing
              ? `${result.existing.recharge_code} သည် ${isRechargeApprovedStatus(result.existing.status) ? 'ပြီးစီးပါပြီ' : result.existing.status} ဖြစ်နေပြီးသား ဖြစ်ပါသည်။`
              : HAS_SERVICE_ROLE_KEY
                ? 'Recharge record မတွေ့ရှိပါ။'
                : 'SUPABASE_SERVICE_ROLE_KEY မထည့်ရသေးပါသဖြင့် Status update မလုပ်နိုင်ပါ။';

          await cbResponder.answer(alertMsg, Boolean(result.error || !HAS_SERVICE_ROLE_KEY));
          if (result.existing) {
            await editRechargeTelegramMessage(chatId, msg.message_id, result.existing, hasPhoto);
          }
        }
        return;
      }

      if (action === 'ord_process') {
        const result = await processOrderInDb(
          entityId,
          reviewer,
          chatId,
          msg.message_id,
        );

        if (result.row) {
          await cbResponder.answer(
            `⚙️ Order ${result.row.order_code} ကို လုပ်ဆောင်နေပါသည် အဖြစ် ပြောင်းလဲလိုက်ပါပြီ။`,
          );
          await editOrderTelegramMessage(chatId, msg.message_id, result.row);
        } else {
          const existingStatusLabel = result.existing
            ? getEffectiveOrderStatus(result.existing)
            : '';
          const alertMsg = result.error
            ? `Database Update Error: ${result.error}`
            : result.existing
              ? `Order ${result.existing.order_code} သည် ${existingStatusLabel} ဖြစ်နေပြီးသား ဖြစ်ပါသည်။`
              : HAS_SERVICE_ROLE_KEY
                ? 'Order record မတွေ့ရှိပါ။'
                : 'SUPABASE_SERVICE_ROLE_KEY မထည့်ရသေးပါသဖြင့် Order update မလုပ်နိုင်ပါ။';

          await cbResponder.answer(alertMsg, Boolean(result.error || !HAS_SERVICE_ROLE_KEY));
          if (result.existing) {
            await editOrderTelegramMessage(chatId, msg.message_id, result.existing);
          }
        }
        return;
      }

      if (action === 'ord_approve' || action === 'ord_complete') {
        const result = await approveOrderInDb(
          entityId,
          reviewer,
          chatId,
          msg.message_id,
        );

        if (result.row) {
          await cbResponder.answer(`✅ Order ${result.row.order_code} ပြီးစီးပါပြီ။`);
          await editOrderTelegramMessage(chatId, msg.message_id, result.row);
        } else {
          const existingStatusLabel = result.existing
            ? getEffectiveOrderStatus(result.existing) === 'အတည်ပြုပြီး'
              ? 'ပြီးစီးပါပြီ'
              : getEffectiveOrderStatus(result.existing)
            : '';
          const alertMsg = result.error
            ? `Database Update Error: ${result.error}`
            : result.existing
              ? `Order ${result.existing.order_code} သည် ${existingStatusLabel} ဖြစ်နေပြီးသား ဖြစ်ပါသည်။`
              : HAS_SERVICE_ROLE_KEY
                ? 'Order record မတွေ့ရှိပါ။'
                : 'SUPABASE_SERVICE_ROLE_KEY မထည့်ရသေးပါသဖြင့် Order update မလုပ်နိုင်ပါ။';

          await cbResponder.answer(alertMsg, Boolean(result.error || !HAS_SERVICE_ROLE_KEY));
          if (result.existing) {
            await editOrderTelegramMessage(chatId, msg.message_id, result.existing);
          }
        }
        return;
      }

      if (action === 'ord_reject') {
        const result = await rejectOrderInDb(
          entityId,
          DEFAULT_ORDER_REJECT_NOTE,
          reviewer,
          chatId,
          msg.message_id,
        );

        if (result.row) {
          await cbResponder.answer(
            `❌ Order ${result.row.order_code} ပယ်ဖျက်ပြီး Wallet ငွေပြန်အမ်းပြီးပါပြီ။`,
          );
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
        } else {
          const existingStatusLabel = result.existing
            ? getEffectiveOrderStatus(result.existing)
            : '';
          const alertMsg = result.error
            ? `Database Update Error: ${result.error}`
            : result.existing
              ? `Order ${result.existing.order_code} သည် ${existingStatusLabel} ဖြစ်နေပြီးသား ဖြစ်ပါသည်။`
              : HAS_SERVICE_ROLE_KEY
                ? 'Order record မတွေ့ရှိပါ။'
                : 'SUPABASE_SERVICE_ROLE_KEY မထည့်ရသေးပါသဖြင့် Order update မလုပ်နိုင်ပါ။';

          await cbResponder.answer(alertMsg, Boolean(result.error || !HAS_SERVICE_ROLE_KEY));
          if (result.existing) {
            await editOrderTelegramMessage(chatId, msg.message_id, result.existing);
          }
        }
        return;
      }
    } catch (err) {
      const msgText = err instanceof Error ? err.message : 'Telegram action error';
      console.error('[telegram/callback] Unhandled error:', msgText, err);
      await cbResponder.answer(msgText, true);
      return;
    } finally {
      if (!cbResponder.isAnswered) {
        await cbResponder.answer();
      }
    }
  }

  if (!TELEGRAM_BOT_TOKEN || !configuredChatId) return;

  if (update.message) {
    const msg = update.message;
    const chatId = String(msg.chat.id).trim();
    if (chatId !== configuredChatId || msg.from?.is_bot) return;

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

    const replyTo = msg.reply_to_message;
    if (!replyTo) return;

    const replyBody = replyTo.text || replyTo.caption || '';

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
        text: `💸 <b>Wallet ငွေနှုတ်ယူပြီးပါပြီ (Silent)</b>\n🆔 <b>Ref:</b> <code>${escapeHtml(target.code)}</code>\n👤 <b>Customer:</b> ${escapeHtml(custLabel)}${deductRes.matchedRow?.phone_number ? ` (<code>${escapeHtml(deductRes.matchedRow.phone_number)}</code>)` : ''}\n➖ <b>Deducted:</b> <b>-${escapeHtml(formatMmkAmount(deductedAmt))}</b>\n💰 <b>Balance:</b> ${escapeHtml(formatMmkAmount(deductRes.previousBalance || 0))} → <b>${escapeHtml(formatMmkAmount(newBal))}</b>\n👮 <b>By:</b> ${escapeHtml(formatReviewerName(msg.from))}`,
        parse_mode: 'HTML',
      });
      return;
    }

    const ordRefMatch = replyBody.match(/\[ORD:([^\]\s]+)\]/);
    const mappedOrderId =
      promptMessageToOrderId.get(replyTo.message_id) || ordRefMatch?.[1];

    if (mappedOrderId) {
      const updatedOrder = await updateOrderNoteInDb({
        orderIdentifier: mappedOrderId,
        replyToMessageId: replyTo.message_id,
        adminNote: noteText,
        reviewer: formatReviewerName(msg.from),
      });

      if (!updatedOrder) return;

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

    let rechargeIdentifier = promptMessageToRechargeId.get(replyTo.message_id);

    if (!rechargeIdentifier) {
      const refMatch = replyBody.match(/\[REF:([^\]\s]+)\]/);
      if (refMatch?.[1]) {
        rechargeIdentifier = refMatch[1];
      } else {
        const codeMatch = replyBody.match(/\b(RC-\d{4,})\b/i);
        if (codeMatch?.[1]) {
          rechargeIdentifier = codeMatch[1].toUpperCase();
        }
      }
    }

    const updated = await updateRechargeNoteInDb({
      rechargeIdentifier,
      replyToMessageId: replyTo.message_id,
      adminNote: noteText,
      reviewer: formatReviewerName(msg.from),
    });

    if (!updated) return;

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
  const parsed = parseIncomingRechargePayload(rawBody);
  const rechargeId = parsed.id.trim();

  if (!rechargeId || rechargeId.length > 128 || /[\r\n\0]/.test(rechargeId)) {
    return {
      statusCode: 400,
      payload: { ok: false, error: 'Invalid rechargeId' },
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

  try {
    const activeBan = await findActiveBanOnServer({
      userId: parsed.payloadRow?.user_id,
      phone: parsed.payloadRow?.user_phone,
      email: parsed.payloadRow?.user_email,
    });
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

    const ensured = await ensureRechargeRowInDb({
      id: rechargeId,
      rechargeCode: parsed.rechargeCode,
      payloadRow: parsed.payloadRow,
    });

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
    return {
      statusCode: 500,
      payload: {
        ok: false,
        error: err instanceof Error ? err.message : 'Telegram notify error',
      },
    };
  }
}

export async function handleNotifyOrder(rawBody: unknown): Promise<HandlerResult> {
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

  try {
    const activeBan = await findActiveBanOnServer({
      userId: parsed.payloadRow?.user_id,
      phone: parsed.payloadRow?.user_phone,
      email: parsed.payloadRow?.user_email,
    });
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

    const ensured = await ensureOrderRowInDb({
      id: orderId,
      orderCode: parsed.orderCode,
      payloadRow: parsed.payloadRow,
    });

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
        error: err instanceof Error ? err.message : 'Telegram order notify error',
      },
    };
  }
}

export async function handleTelegramWebhook(
  secretHeader: string,
  rawBody: unknown,
): Promise<HandlerResult> {
  if (TELEGRAM_WEBHOOK_SECRET) {
    if (secretHeader !== TELEGRAM_WEBHOOK_SECRET) {
      console.warn('[telegram/webhook] Rejected invalid webhook secret');
      return {
        statusCode: 401,
        payload: { ok: false, error: 'Invalid webhook secret' },
      };
    }
  }

  try {
    await handleTelegramUpdate(rawBody as TelegramUpdate);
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
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<
    string,
    unknown
  >;
  const userId = normalizeTextField(body.userId, 80);
  if (!userId || !/^[a-zA-Z0-9_-]{3,80}$/.test(userId)) {
    return {
      statusCode: 400,
      payload: {
        ok: false,
        error: 'Spin Wheel လှည့်ရန် အကောင့်အရင် ဝင်ရောက်ပေးပါ။',
      },
    };
  }

  let verifiedEmail = '';
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  if (bearerMatch) {
    const token = bearerMatch[1].trim();
    const { data: authData, error: authErr } = await supabaseAdmin.auth.getUser(token);
    if (authErr || !authData?.user) {
      return {
        statusCode: 401,
        payload: {
          ok: false,
          error: 'Session သက်တမ်းကုန်ဆုံးနေပါသည်။ အကောင့်ပြန်ဝင်ပေးပါ။',
        },
      };
    }
    verifiedEmail = (authData.user.email || '').trim().toLowerCase();
  }

  if (spinPlayLocks.has(userId)) {
    return {
      statusCode: 429,
      payload: {
        ok: false,
        error: 'Spin လှည့်နေဆဲ ဖြစ်ပါသည်။ ခဏစောင့်ပါ။',
      },
    };
  }

  spinPlayLocks.add(userId);
  try {
    const { data: settingsRow } = await supabaseAdmin
      .from('shop_settings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle();

    const rawSettings = (settingsRow || {}) as Record<string, unknown>;
    const rawSupportObj =
      rawSettings.support_contact &&
      typeof rawSettings.support_contact === 'object' &&
      !Array.isArray(rawSettings.support_contact)
        ? (rawSettings.support_contact as Record<string, unknown>)
        : {};

    let spinSettings: SpinWheelSettings = DEFAULT_SPIN_WHEEL_SETTINGS;
    if (
      rawSettings.spin_wheel &&
      typeof rawSettings.spin_wheel === 'object' &&
      !Array.isArray(rawSettings.spin_wheel)
    ) {
      spinSettings = resolveSpinWheelSettings(rawSettings.spin_wheel);
    } else if (
      rawSupportObj.spinWheelFallback &&
      typeof rawSupportObj.spinWheelFallback === 'object'
    ) {
      spinSettings = resolveSpinWheelSettings(rawSupportObj.spinWheelFallback);
    }

    if (!spinSettings.enabled) {
      return {
        statusCode: 403,
        payload: {
          ok: false,
          error: 'Spin Wheel ကို ယာယီပိတ်ထားပါသည်။',
        },
      };
    }

    const todayKey = getMyanmarDateKey();
    const rawUsageByDay =
      rawSupportObj.spinUsageByDay &&
      typeof rawSupportObj.spinUsageByDay === 'object' &&
      !Array.isArray(rawSupportObj.spinUsageByDay)
        ? (rawSupportObj.spinUsageByDay as Record<string, unknown>)
        : null;

    const existingCounts =
      rawUsageByDay &&
      rawUsageByDay.date === todayKey &&
      rawUsageByDay.counts &&
      typeof rawUsageByDay.counts === 'object' &&
      !Array.isArray(rawUsageByDay.counts)
        ? { ...(rawUsageByDay.counts as Record<string, unknown>) }
        : {};

    const dbUserEntry = existingCounts[userId] as
      | { count?: unknown; lastAt?: unknown }
      | undefined;
    const cacheEntry = spinUsageTodayCache.get(userId);

    let usedToday = 0;
    let latestSpinAt = '';
    if (dbUserEntry && typeof dbUserEntry === 'object') {
      const c = Math.max(0, Math.floor(Number(dbUserEntry.count) || 0));
      const la = typeof dbUserEntry.lastAt === 'string' ? dbUserEntry.lastAt : '';
      usedToday = Math.max(usedToday, c);
      if (la > latestSpinAt) latestSpinAt = la;
    }
    if (cacheEntry && cacheEntry.dateKey === todayKey) {
      usedToday = Math.max(usedToday, cacheEntry.count);
      if (cacheEntry.lastAt > latestSpinAt) latestSpinAt = cacheEntry.lastAt;
    }

    if (
      spinSettings.limitsResetAt &&
      (!latestSpinAt || latestSpinAt <= spinSettings.limitsResetAt)
    ) {
      usedToday = 0;
    }

    const { data: userRow } = await supabaseAdmin
      .from('users_activity')
      .select('user_id, wallet_balance, phone_number, email')
      .eq('user_id', userId)
      .maybeSingle();

    const authoritativePhone = userRow
      ? normalizePhone(String((userRow as { phone_number?: string }).phone_number || ''))
      : '';
    const authoritativeEmail =
      (userRow && typeof (userRow as { email?: string | null }).email === 'string'
        ? (userRow as { email: string }).email.trim().toLowerCase()
        : '') || verifiedEmail;

    const activeBan = await findActiveBanOnServer({
      userId,
      phone: authoritativePhone || normalizeTextField(body.userPhone, 40),
      email: authoritativeEmail || normalizeTextField(body.userEmail, 160),
    });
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

    let todayApprovedDepositMmk = 0;
    if (spinSettings.depositRulesEnabled !== false) {
      const ownerClauses: string[] = [];
      if (/^[a-zA-Z0-9_-]{2,120}$/.test(userId)) {
        ownerClauses.push(`user_id.eq.${userId}`);
      }
      if (authoritativePhone && /^[0-9+]{5,20}$/.test(authoritativePhone)) {
        ownerClauses.push(`user_phone.eq.${authoritativePhone}`);
      }
      if (
        authoritativeEmail &&
        /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(authoritativeEmail)
      ) {
        ownerClauses.push(`user_email.ilike.${authoritativeEmail}`);
      }

      const rechargeQuery = supabaseAdmin
        .from('recharges')
        .select('user_id, user_phone, user_email, amount, status, created_at, reviewed_at')
        .in('status', ['အတည်ပြုပြီး', 'approved', 'completed']);

      const { data: approvedRecharges } =
        ownerClauses.length > 0
          ? await rechargeQuery
              .or(ownerClauses.join(','))
              .order('created_at', { ascending: false })
              .limit(200)
          : await rechargeQuery
              .order('created_at', { ascending: false })
              .limit(500);

      if (Array.isArray(approvedRecharges)) {
        for (const rec of approvedRecharges as Array<{
          user_id: string | null;
          user_phone: string | null;
          user_email: string | null;
          amount: number;
          created_at: string;
          reviewed_at?: string | null;
        }>) {
          const recUserId = rec.user_id?.trim() || '';
          const recPhone = rec.user_phone ? normalizePhone(rec.user_phone) : '';
          const recEmail = rec.user_email ? rec.user_email.trim().toLowerCase() : '';

          const matchesUser =
            (recUserId && recUserId === userId) ||
            (authoritativePhone && recPhone === authoritativePhone) ||
            (authoritativeEmail && recEmail === authoritativeEmail);

          if (!matchesUser) continue;

          const timestamp = rec.reviewed_at || rec.created_at;
          if (getRecordMyanmarDateKey(timestamp) !== todayKey) continue;
          todayApprovedDepositMmk += Math.max(0, Number(rec.amount) || 0);
        }
      }
    }

    const eligibility = computeSpinEligibility({
      settings: spinSettings,
      todayApprovedDepositMmk,
      spinsUsedToday: usedToday,
    });

    if (!eligibility.canSpin) {
      return {
        statusCode: 403,
        payload: {
          ok: false,
          spinsUsedToday: usedToday,
          dailyLimitPerUser: spinSettings.dailyLimitPerUser,
          todayApprovedDepositMmk: eligibility.todayApprovedDepositMmk,
          earnedSpinsToday: eligibility.earnedSpinsToday,
          remainingSpinsToday: eligibility.remainingSpinsToday,
          error:
            eligibility.blockReason ||
            'ယနေ့အတွက် လှည့်ခွင့်မရှိတော့ပါ / သတ်မှတ်ငွေပမာဏ ထပ်မံဖြည့်သွင်းပါ။',
        },
      };
    }

    const { segment } = selectSpinWheelWinner(spinSettings);
    const bonusAmountMmk = Math.max(0, Math.round(Number(segment.bonusAmountMmk) || 0));
    const nowIso = new Date().toISOString();

    let nextWalletBalance: number | null = null;
    if (userRow) {
      const currentBal = Number((userRow as { wallet_balance: number }).wallet_balance) || 0;
      nextWalletBalance = currentBal + bonusAmountMmk;
      if (bonusAmountMmk > 0) {
        const { error: updErr } = await supabaseAdmin
          .from('users_activity')
          .update({ wallet_balance: nextWalletBalance })
          .eq('user_id', userId);
        if (updErr) {
          return {
            statusCode: 500,
            payload: {
              ok: false,
              error: `Wallet update error: ${updErr.message}`,
            },
          };
        }
      }
    }

    const nextCount = usedToday + 1;
    spinUsageTodayCache.set(userId, {
      dateKey: todayKey,
      count: nextCount,
      lastAt: nowIso,
    });

    const updatedCounts = {
      ...existingCounts,
      [userId]: { count: nextCount, lastAt: nowIso },
    };

    const { error: settingsUpdateErr } = await supabaseAdmin
      .from('shop_settings')
      .update({
        support_contact: {
          ...rawSupportObj,
          spinUsageByDay: {
            date: todayKey,
            counts: updatedCounts,
          },
        },
      })
      .eq('id', 'default');

    if (settingsUpdateErr) {
      return {
        statusCode: 500,
        payload: {
          ok: false,
          error: `Spin count save error: ${settingsUpdateErr.message}`,
        },
      };
    }

    const nextRemaining =
      eligibility.remainingSpinsToday !== null
        ? Math.max(0, eligibility.remainingSpinsToday - 1)
        : null;

    return {
      statusCode: 200,
      payload: {
        ok: true,
        segment,
        bonusAmountMmk,
        walletBalance: nextWalletBalance,
        spinsUsedToday: nextCount,
        dailyLimitPerUser: spinSettings.dailyLimitPerUser,
        todayApprovedDepositMmk: eligibility.todayApprovedDepositMmk,
        earnedSpinsToday: eligibility.earnedSpinsToday,
        remainingSpinsToday: nextRemaining,
      },
    };
  } catch (err) {
    return {
      statusCode: 500,
      payload: {
        ok: false,
        error: err instanceof Error ? err.message : 'Spin Wheel error',
      },
    };
  } finally {
    spinPlayLocks.delete(userId);
  }
}

export async function handleAdminSnapshot(rawBody: unknown): Promise<HandlerResult> {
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

  try {
    const [
      ordersRes,
      rechargesRes,
      vipClaimsRes,
      bannedUsersRes,
      userWarningsRes,
      customerWalletsRes,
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
      supabaseAdmin
        .from('vip_claims')
        .select('*')
        .order('claimed_at', { ascending: false })
        .limit(500),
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
          .order('last_login_at', { ascending: false })
          .limit(300),
      ).catch(() => ({ data: [], error: null })),
    ]);

    if (ordersRes.error || rechargesRes.error) {
      return {
        statusCode: 500,
        payload: {
          ok: false,
          serviceRoleConfigured: HAS_SERVICE_ROLE_KEY,
          error: ordersRes.error?.message || rechargesRes.error?.message || 'Admin query failed',
        },
      };
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        serviceRoleConfigured: HAS_SERVICE_ROLE_KEY,
        orders: ordersRes.data || [],
        recharges: rechargesRes.data || [],
        vipClaims: !vipClaimsRes.error ? vipClaimsRes.data || [] : [],
        bannedUsers: !bannedUsersRes.error ? bannedUsersRes.data || [] : [],
        userWarnings: !userWarningsRes.error ? userWarningsRes.data || [] : [],
        customerWallets: !customerWalletsRes.error ? customerWalletsRes.data || [] : [],
      },
    };
  } catch (err) {
    return {
      statusCode: 500,
      payload: {
        ok: false,
        serviceRoleConfigured: HAS_SERVICE_ROLE_KEY,
        error: err instanceof Error ? err.message : 'Admin snapshot failed',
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
    if (action === 'approve_recharge') {
      const res = await approveRechargeInDb(targetId, 'admin_panel', null, null);
      if (!res.row) {
        return {
          statusCode: 400,
          payload: { ok: false, error: res.error || 'Recharge cannot be approved' },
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
      if (delErr) {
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
      if (delErr) {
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
    return {
      statusCode: 500,
      payload: {
        ok: false,
        error: err instanceof Error ? err.message : 'Admin action failed',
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

  try {
    const authUser = authData.user;
    const authUid = normalizeTextField(authUser.id, 120) || '';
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
      return {
        statusCode: 500,
        payload: {
          ok: false,
          serviceRoleConfigured: HAS_SERVICE_ROLE_KEY,
          error:
            ordersRes.error?.message ||
            rechargesRes.error?.message ||
            'Failed to load customer history',
        },
      };
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        serviceRoleConfigured: HAS_SERVICE_ROLE_KEY,
        orders: ordersRes.data || [],
        recharges: rechargesRes.data || [],
        vipClaims: !vipClaimsRes.error ? vipClaimsRes.data || [] : [],
        banStatus: !bansRes.error && bansRes.data ? bansRes.data : null,
        warnings: !warningsRes.error ? warningsRes.data || [] : [],
        userWalletBalance:
          typeof activityData?.wallet_balance === 'number'
            ? activityData.wallet_balance
            : undefined,
        resolvedUserIds: userIdList,
      },
    };
  } catch (err) {
    return {
      statusCode: 500,
      payload: {
        ok: false,
        serviceRoleConfigured: HAS_SERVICE_ROLE_KEY,
        error: err instanceof Error ? err.message : 'Customer history fetch failed',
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

let isPollingActive = false;

export async function startTelegramPolling(): Promise<void> {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID || TELEGRAM_USE_WEBHOOK) {
    return;
  }

  const webhookInfo = await telegramApi<{ url?: string }>('getWebhookInfo', {});
  if (webhookInfo.ok && webhookInfo.result?.url) {
    return;
  }

  isPollingActive = true;
  let offset = 0;

  const pollLoop = async () => {
    while (isPollingActive) {
      try {
        const res = await telegramApi<TelegramUpdate[]>(
          'getUpdates',
          {
            offset,
            timeout: 25,
            allowed_updates: ['callback_query', 'message'],
          },
          35000,
        );

        if (res.ok && Array.isArray(res.result)) {
          for (const upd of res.result) {
            offset = Math.max(offset, upd.update_id + 1);
            await handleTelegramUpdate(upd).catch(() => {});
          }
        } else {
          await new Promise((r) => setTimeout(r, 3000));
        }
      } catch {
        await new Promise((r) => setTimeout(r, 4000));
      }
    }
  };

  void pollLoop();
}

export function stopTelegramPolling(): void {
  isPollingActive = false;
}
