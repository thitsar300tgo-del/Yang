import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SpinWheelSettings } from '../../src/types/store';
import {
  DEFAULT_SPIN_WHEEL_SETTINGS,
  computeSpinEligibility,
  getMyanmarDateKey,
  getRecordMyanmarDateKey,
  resolveSpinWheelSettings,
  selectSpinWheelWinner,
} from '../../src/utils/spinWheel.js';
import { normalizePhone } from '../../src/utils/phone';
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
    const parsed = new URL(rawUrl);
    const supabaseHost = new URL(SUPABASE_URL).hostname;
    return parsed.protocol === 'https:' && parsed.hostname === supabaseHost;
  } catch {
    return false;
  }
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
    statusUpper === 'အတည်ပြုပြီး' || statusUpper.toLowerCase() === 'approved';
  const isRejected =
    statusUpper === 'ပယ်ဖျက်ပြီး' ||
    statusUpper.toLowerCase() === 'rejected' ||
    statusUpper.toLowerCase() === 'cancelled';

  const headerLine = isApproved
    ? `✅ <b>RECHARGE APPROVED — ${escapeHtml(row.recharge_code)}</b>`
    : isRejected
      ? `❌ <b>RECHARGE REJECTED — ${escapeHtml(row.recharge_code)}</b>`
      : `💰 <b>NEW RECHARGE REQUEST — ${escapeHtml(row.recharge_code)}</b>`;

  const statusLabel = isApproved
    ? '✅ အတည်ပြုပြီး (Wallet ထဲ ထည့်သွင်းပြီး)'
    : isRejected
      ? '❌ ပယ်ဖျက်ပြီး (ငြင်းပယ်ထားသည်)'
      : '⏳ စစ်ဆေးဆဲ (Admin အတည်ပြုရန် စောင့်ဆိုင်းနေသည်)';

  const lines = [
    headerLine,
    '',
    `🆔 <b>Code:</b> <code>${escapeHtml(row.recharge_code)}</code>`,
    `👤 <b>Name:</b> ${escapeHtml(row.user_name || 'Guest')}`,
    `📞 <b>Phone:</b> <code>${escapeHtml(row.user_phone || '-')}</code>`,
    `💳 <b>Payment:</b> ${escapeHtml(row.payment_method)} (<code>${escapeHtml(row.account_number)}</code>)`,
    `💵 <b>Amount:</b> <b>+${escapeHtml(formatMmkAmount(row.amount))}</b>`,
    `📌 <b>Status:</b> ${statusLabel}`,
  ];

  if (isSafeReceiptUrl(row.receipt_url)) {
    lines.push(`🖼 <b>Receipt:</b> <a href="${escapeHtml(row.receipt_url)}">View Receipt Image</a>`);
  }

  if (row.admin_note) {
    lines.push(`📝 <b>Admin Note:</b> ${escapeHtml(row.admin_note)}`);
  }

  if (row.reviewed_by && (isApproved || isRejected)) {
    lines.push(
      `👮 <b>Reviewed by:</b> ${escapeHtml(row.reviewed_by)} · ${escapeHtml(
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

  const joined = lines.join('\n');
  return joined.length > 1000 ? `${joined.slice(0, 995)}...` : joined;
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
  if (raw === 'အတည်ပြုပြီး' || lower === 'approved' || lower === 'completed') {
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

function buildOrderMessageHtml(row: DbOrderRow): string {
  const effectiveStatus = getEffectiveOrderStatus(row);
  const isApproved = effectiveStatus === 'အတည်ပြုပြီး';
  const isProcessing = effectiveStatus === 'လုပ်ဆောင်နေပါသည်';
  const isRejected = effectiveStatus === 'ပယ်ဖျက်ပြီး';

  const headerLine = isApproved
    ? `✅ <b>ORDER COMPLETED — ${escapeHtml(row.order_code)}</b>`
    : isRejected
      ? `❌ <b>ORDER REJECTED — ${escapeHtml(row.order_code)}</b>`
      : isProcessing
        ? `⚙️ <b>ORDER PROCESSING — ${escapeHtml(row.order_code)}</b>`
        : `🛒 <b>NEW GAME ORDER — ${escapeHtml(row.order_code)}</b>`;

  const statusLabel = isApproved
    ? '✅ အတည်ပြုပြီး (Top-Up ပေးပို့ပြီး)'
    : isRejected
      ? '❌ ပယ်ဖျက်ပြီး (Wallet ထဲ ငွေပြန်အမ်းပြီး)'
      : isProcessing
        ? '⚙️ လုပ်ဆောင်နေပါသည် (Processing)'
        : '⏳ စစ်ဆေးဆဲ (Admin အတည်ပြုရန် စောင့်ဆိုင်းနေသည်)';

  const playerIdDisplay = row.server_id_value
    ? `${row.game_id_value} (${row.server_id_value})`
    : row.game_id_value;

  const customerParts = [
    row.user_name || 'Guest',
    row.user_phone ? `(${row.user_phone})` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const lines = [
    headerLine,
    '',
    `🆔 <b>Order No:</b> <code>${escapeHtml(row.order_code)}</code>`,
    `🎮 <b>Game &amp; Package:</b> ${escapeHtml(row.game_title)} - ${escapeHtml(row.pack_name)} × ${escapeHtml(row.quantity)} (${escapeHtml(row.server_region)})`,
    `🪪 <b>Player ID / Server ID:</b> <code>${escapeHtml(playerIdDisplay)}</code>`,
  ];

  if (row.discount_amount && row.discount_amount > 0 && row.original_amount) {
    lines.push(
      `🏷 <b>VIP Discount (${escapeHtml(row.vip_level || 'VIP')} · -${escapeHtml(row.discount_percent || 0)}%):</b> -${escapeHtml(formatMmkAmount(row.discount_amount))} <i>(Original: ${escapeHtml(formatMmkAmount(row.original_amount))})</i>`,
    );
  }

  lines.push(
    `💵 <b>Amount:</b> <b>${escapeHtml(formatMmkAmount(row.total_amount))}</b>`,
    `👤 <b>Customer:</b> ${escapeHtml(customerParts)}`,
    `📌 <b>Status:</b> ${statusLabel}`,
  );

  if (row.admin_note) {
    lines.push(`📝 <b>Admin Note:</b> ${escapeHtml(row.admin_note)}`);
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

function getOrderInlineKeyboard(row: DbOrderRow) {
  const effectiveStatus = getEffectiveOrderStatus(row);
  const isFinal =
    effectiveStatus === 'အတည်ပြုပြီး' || effectiveStatus === 'ပယ်ဖျက်ပြီး';

  if (isFinal) {
    return { inline_keyboard: [] };
  }

  const isProcessing = effectiveStatus === 'လုပ်ဆောင်နေပါသည်';

  if (isProcessing) {
    return {
      inline_keyboard: [
        [
          { text: '✅ အတည်ပြုမည်', callback_data: `ord_approve:${row.id}` },
          { text: '❌ ပယ်ဖျက်မည်', callback_data: `ord_reject:${row.id}` },
        ],
      ],
    };
  }

  return {
    inline_keyboard: [
      [
        { text: '⚙️ လုပ်ဆောင်နေပါသည်', callback_data: `ord_process:${row.id}` },
      ],
      [
        { text: '✅ အတည်ပြုမည်', callback_data: `ord_approve:${row.id}` },
        { text: '❌ ပယ်ဖျက်မည်', callback_data: `ord_reject:${row.id}` },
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
    const data = (await res.json()) as TelegramApiResponse<T>;
    return data;
  } catch (err) {
    return {
      ok: false,
      description: err instanceof Error ? err.message : 'Telegram request failed',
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
  const emptyMarkup = { inline_keyboard: [] };

  if (preferCaption) {
    const capRes = await telegramApi('editMessageCaption', {
      chat_id: chatId,
      message_id: messageId,
      caption: html,
      parse_mode: 'HTML',
      reply_markup: emptyMarkup,
    });
    if (capRes.ok) return;
  }

  const textRes = await telegramApi('editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text: html,
    parse_mode: 'HTML',
    disable_web_page_preview: false,
    reply_markup: emptyMarkup,
  });

  if (!textRes.ok && !preferCaption) {
    await telegramApi('editMessageCaption', {
      chat_id: chatId,
      message_id: messageId,
      caption: html,
      parse_mode: 'HTML',
      reply_markup: emptyMarkup,
    });
  }
}

async function editOrderTelegramMessage(
  chatId: string | number,
  messageId: number,
  row: DbOrderRow,
): Promise<void> {
  const html = buildOrderMessageHtml(row);
  await telegramApi('editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text: html,
    parse_mode: 'HTML',
    reply_markup: getOrderInlineKeyboard(row),
  });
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

async function getRechargeByIdentifier(identifier: string): Promise<DbRechargeRow | null> {
  const clean = identifier.trim();
  if (!/^[a-zA-Z0-9#_-]{2,80}$/.test(clean)) {
    return null;
  }

  const byId = await supabaseAdmin
    .from('recharges')
    .select('*')
    .eq('id', clean)
    .maybeSingle();

  if (byId.data) {
    return byId.data as DbRechargeRow;
  }

  const byCode = await supabaseAdmin
    .from('recharges')
    .select('*')
    .eq('recharge_code', clean)
    .maybeSingle();

  return (byCode.data as DbRechargeRow | null) || null;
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
  if (params.rechargeCode) {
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

async function creditUserWalletOnServer(row: DbRechargeRow): Promise<void> {
  const userId = row.user_id?.trim() || null;
  const amount = Number(row.amount) || 0;
  if (!userId || !Number.isFinite(amount) || amount <= 0) return;

  try {
    const { data: userRow } = await supabaseAdmin
      .from('users_activity')
      .select('wallet_balance')
      .eq('user_id', userId)
      .maybeSingle();

    if (userRow) {
      const nextBal =
        (Number((userRow as { wallet_balance: number }).wallet_balance) || 0) +
        amount;
      await supabaseAdmin
        .from('users_activity')
        .update({ wallet_balance: nextBal })
        .eq('user_id', userId);
      return;
    }

    if (HAS_SERVICE_ROLE_KEY && row.user_phone) {
      await supabaseAdmin.from('users_activity').insert({
        user_id: userId,
        account_name: row.user_name || 'Customer',
        phone_number: row.user_phone,
        email: row.user_email || null,
        password_hash: 'supabase_auth_managed',
        wallet_balance: amount,
        last_login_at: new Date().toISOString(),
      });
    }
  } catch {
    // Non-fatal if users_activity is absent/restricted
  }
}

async function approveRechargeInDb(
  identifier: string,
  reviewer: string,
  chatId: string | null,
  messageId: number | null,
): Promise<{ row: DbRechargeRow | null; existing: DbRechargeRow | null; error?: string }> {
  let existing = await getRechargeByIdentifier(identifier);
  if (!existing && recentRechargePayloads.has(identifier)) {
    const cached = recentRechargePayloads.get(identifier)!;
    const ensured = await ensureRechargeRowInDb({
      id: cached.id,
      rechargeCode: cached.recharge_code,
      payloadRow: cached,
    });
    existing = ensured.row;
  }

  const targetId = existing?.id || identifier;

  if (HAS_SERVICE_ROLE_KEY) {
    const updatePatch: Record<string, unknown> = {
      status: 'အတည်ပြုပြီး',
      reviewed_by: reviewer,
      reviewed_at: new Date().toISOString(),
    };
    if (chatId) updatePatch.telegram_chat_id = chatId;
    if (messageId) updatePatch.telegram_message_id = messageId;

    const { data: updated, error } = await supabaseAdmin
      .from('recharges')
      .update(updatePatch)
      .eq('id', targetId)
      .in('status', ['စစ်ဆေးဆဲ', 'pending'])
      .select()
      .maybeSingle();

    if (updated) {
      const row = updated as DbRechargeRow;
      await creditUserWalletOnServer(row);
      recentRechargePayloads.set(row.id, row);
      return { row, existing };
    }

    if (error) {
      return { row: null, existing, error: error.message };
    }
    return { row: null, existing };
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
    reviewed_at: new Date().toISOString(),
  };
  if (chatId) updatePatch.telegram_chat_id = chatId;
  if (messageId) updatePatch.telegram_message_id = messageId;

  const { data: updated, error } = await supabaseAdmin
    .from('recharges')
    .update(updatePatch)
    .eq('id', targetId)
    .in('status', ['စစ်ဆေးဆဲ', 'pending'])
    .select()
    .maybeSingle();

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
  let existing = await getRechargeByIdentifier(identifier);
  if (!existing && recentRechargePayloads.has(identifier)) {
    const cached = recentRechargePayloads.get(identifier)!;
    const ensured = await ensureRechargeRowInDb({
      id: cached.id,
      rechargeCode: cached.recharge_code,
      payloadRow: cached,
    });
    existing = ensured.row;
  }

  const targetId = existing?.id || identifier;

  if (HAS_SERVICE_ROLE_KEY) {
    const updatePatch: Record<string, unknown> = {
      status: 'ပယ်ဖျက်ပြီး',
      admin_note: adminNote,
      reviewed_by: reviewer,
      reviewed_at: new Date().toISOString(),
    };
    if (chatId) updatePatch.telegram_chat_id = chatId;
    if (messageId) updatePatch.telegram_message_id = messageId;

    const { data: updated, error } = await supabaseAdmin
      .from('recharges')
      .update(updatePatch)
      .eq('id', targetId)
      .in('status', ['စစ်ဆေးဆဲ', 'pending'])
      .select()
      .maybeSingle();

    if (updated) {
      const row = updated as DbRechargeRow;
      recentRechargePayloads.set(row.id, row);
      return { row, existing };
    }

    if (error) {
      return { row: null, existing, error: error.message };
    }
    return { row: null, existing };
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
    reviewed_at: new Date().toISOString(),
  };
  if (chatId) updatePatch.telegram_chat_id = chatId;
  if (messageId) updatePatch.telegram_message_id = messageId;

  const { data: updated, error } = await supabaseAdmin
    .from('recharges')
    .update(updatePatch)
    .eq('id', targetId)
    .in('status', ['စစ်ဆေးဆဲ', 'pending'])
    .select()
    .maybeSingle();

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

async function getOrderByIdentifier(identifier: string): Promise<DbOrderRow | null> {
  const clean = identifier.trim();
  if (!/^[a-zA-Z0-9#_-]{2,80}$/.test(clean)) {
    return null;
  }

  const byId = await supabaseAdmin
    .from('orders')
    .select('*')
    .eq('id', clean)
    .maybeSingle();

  if (byId.data) {
    return byId.data as DbOrderRow;
  }

  const byCode = await supabaseAdmin
    .from('orders')
    .select('*')
    .eq('order_code', clean)
    .maybeSingle();

  return (byCode.data as DbOrderRow | null) || null;
}

async function ensureOrderRowInDb(params: {
  id: string;
  orderCode: string | null;
  payloadRow: DbOrderRow | null;
}): Promise<{ row: DbOrderRow | null; dbWarning?: string }> {
  const byId = await getOrderByIdentifier(params.id);
  if (byId) {
    return { row: byId };
  }

  if (params.orderCode) {
    const byCode = await getOrderByIdentifier(params.orderCode);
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
  if (params.orderCode) {
    upsertData.order_code = params.orderCode;
  }

  let { data: upserted, error: upsertErr } = await supabaseAdmin
    .from('orders')
    .upsert(
      {
        ...upsertData,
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
      upsertErr.message?.includes('vip_level'))
  ) {
    const retry = await supabaseAdmin
      .from('orders')
      .upsert(upsertData, { onConflict: 'id' })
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

  await supabaseAdmin
    .rpc('telegram_set_order_message', {
      p_order_id: orderId,
      p_chat_id: chatId,
      p_message_id: messageId,
    })
    .then(async (res) => {
      if (res.error) {
        await supabaseAdmin
          .from('orders')
          .update({
            telegram_chat_id: chatId,
            telegram_message_id: messageId,
          })
          .eq('id', orderId);
      }
    });
}

async function refundOrderWalletOnServer(row: DbOrderRow): Promise<void> {
  const userId = row.user_id?.trim() || null;
  const amount = Number(row.total_amount) || 0;
  if (!userId || !Number.isFinite(amount) || amount <= 0) return;

  try {
    const { data: userRow } = await supabaseAdmin
      .from('users_activity')
      .select('wallet_balance')
      .eq('user_id', userId)
      .maybeSingle();

    if (userRow) {
      const nextBal =
        (Number((userRow as { wallet_balance: number }).wallet_balance) || 0) +
        amount;
      await supabaseAdmin
        .from('users_activity')
        .update({ wallet_balance: nextBal })
        .eq('user_id', userId);
    }
  } catch {
    // Non-fatal if users_activity is restricted
  }
}

function isStatusCheckConstraintError(
  err: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!err) return false;
  if (err.code === '23514') return true;
  const msg = (err.message || '').toLowerCase();
  return msg.includes('orders_status_check') || msg.includes('check constraint');
}

async function processOrderInDb(
  identifier: string,
  reviewer: string,
  chatId: string | null,
  messageId: number | null,
): Promise<{ row: DbOrderRow | null; existing: DbOrderRow | null; error?: string }> {
  let existing = await getOrderByIdentifier(identifier);
  if (!existing && recentOrderPayloads.has(identifier)) {
    const cached = recentOrderPayloads.get(identifier)!;
    const ensured = await ensureOrderRowInDb({
      id: cached.id,
      orderCode: cached.order_code,
      payloadRow: cached,
    });
    existing = ensured.row;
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

  const updatePatch: Record<string, unknown> = {
    status: 'လုပ်ဆောင်နေပါသည်',
    reviewed_by: reviewer,
    reviewed_at: nowIso,
  };
  if (chatId) updatePatch.telegram_chat_id = chatId;
  if (messageId) updatePatch.telegram_message_id = messageId;

  const primaryRes = await supabaseAdmin
    .from('orders')
    .update(updatePatch)
    .eq('id', targetId)
    .in('status', ['စစ်ဆေးဆဲ', 'pending'])
    .select()
    .maybeSingle();

  if (primaryRes.data) {
    const row = primaryRes.data as DbOrderRow;
    recentOrderPayloads.set(row.id, row);
    return { row, existing };
  }

  if (isStatusCheckConstraintError(primaryRes.error)) {
    const englishRes = await supabaseAdmin
      .from('orders')
      .update({
        ...updatePatch,
        status: 'processing',
      })
      .eq('id', targetId)
      .in('status', ['စစ်ဆေးဆဲ', 'pending'])
      .select()
      .maybeSingle();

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

      const markerRes = await supabaseAdmin
        .from('orders')
        .update(markerPatch)
        .eq('id', targetId)
        .in('status', ['စစ်ဆေးဆဲ', 'pending'])
        .select()
        .maybeSingle();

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

  return {
    row: null,
    existing,
    error: primaryRes.error?.message,
  };
}

async function approveOrderInDb(
  identifier: string,
  reviewer: string,
  chatId: string | null,
  messageId: number | null,
): Promise<{ row: DbOrderRow | null; existing: DbOrderRow | null; error?: string }> {
  let existing = await getOrderByIdentifier(identifier);
  if (!existing && recentOrderPayloads.has(identifier)) {
    const cached = recentOrderPayloads.get(identifier)!;
    const ensured = await ensureOrderRowInDb({
      id: cached.id,
      orderCode: cached.order_code,
      payloadRow: cached,
    });
    existing = ensured.row;
  }

  const targetId = existing?.id || identifier;

  if (HAS_SERVICE_ROLE_KEY) {
    const updatePatch: Record<string, unknown> = {
      status: 'အတည်ပြုပြီး',
      reviewed_by: reviewer,
      reviewed_at: new Date().toISOString(),
    };
    if (chatId) updatePatch.telegram_chat_id = chatId;
    if (messageId) updatePatch.telegram_message_id = messageId;

    const { data: updated, error } = await supabaseAdmin
      .from('orders')
      .update(updatePatch)
      .eq('id', targetId)
      .in('status', ['စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'pending', 'processing'])
      .select()
      .maybeSingle();

    if (updated) {
      const row = updated as DbOrderRow;
      recentOrderPayloads.set(row.id, row);
      return { row, existing };
    }
    if (error) {
      return { row: null, existing, error: error.message };
    }
    return { row: null, existing };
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
    reviewed_at: new Date().toISOString(),
  };
  if (chatId) updatePatch.telegram_chat_id = chatId;
  if (messageId) updatePatch.telegram_message_id = messageId;

  const { data: updated, error } = await supabaseAdmin
    .from('orders')
    .update(updatePatch)
    .eq('id', targetId)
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
  let existing = await getOrderByIdentifier(identifier);
  if (!existing && recentOrderPayloads.has(identifier)) {
    const cached = recentOrderPayloads.get(identifier)!;
    const ensured = await ensureOrderRowInDb({
      id: cached.id,
      orderCode: cached.order_code,
      payloadRow: cached,
    });
    existing = ensured.row;
  }

  const targetId = existing?.id || identifier;

  if (HAS_SERVICE_ROLE_KEY) {
    const updatePatch: Record<string, unknown> = {
      status: 'ပယ်ဖျက်ပြီး',
      admin_note: adminNote,
      reviewed_by: reviewer,
      reviewed_at: new Date().toISOString(),
    };
    if (chatId) updatePatch.telegram_chat_id = chatId;
    if (messageId) updatePatch.telegram_message_id = messageId;

    const { data: updated, error } = await supabaseAdmin
      .from('orders')
      .update(updatePatch)
      .eq('id', targetId)
      .in('status', ['စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'pending', 'processing'])
      .select()
      .maybeSingle();

    if (updated) {
      const row = updated as DbOrderRow;
      await refundOrderWalletOnServer(row);
      recentOrderPayloads.set(row.id, row);
      return { row, existing };
    }
    if (error) {
      return { row: null, existing, error: error.message };
    }
    return { row: null, existing };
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
    reviewed_at: new Date().toISOString(),
  };
  if (chatId) updatePatch.telegram_chat_id = chatId;
  if (messageId) updatePatch.telegram_message_id = messageId;

  const { data: updated, error } = await supabaseAdmin
    .from('orders')
    .update(updatePatch)
    .eq('id', targetId)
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

  let targetRow: DbOrderRow | null = null;
  if (params.orderIdentifier) {
    targetRow = await getOrderByIdentifier(params.orderIdentifier);
  }
  if (!targetRow && params.replyToMessageId) {
    const { data } = await supabaseAdmin
      .from('orders')
      .select('*')
      .eq('telegram_message_id', params.replyToMessageId)
      .maybeSingle();
    targetRow = (data as DbOrderRow | null) || null;
  }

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

export async function handleTelegramUpdate(update: TelegramUpdate): Promise<void> {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) return;

  if (update.callback_query) {
    const cb = update.callback_query;
    const msg = cb.message;
    const chatId = msg ? String(msg.chat.id) : '';

    if (!msg || chatId !== String(TELEGRAM_CHAT_ID)) {
      await telegramApi('answerCallbackQuery', {
        callback_query_id: cb.id,
        text: 'Unauthorized Telegram chat.',
        show_alert: true,
      });
      return;
    }

    const dataStr = cb.data || '';
    const colonIdx = dataStr.indexOf(':');
    const action = colonIdx > 0 ? dataStr.slice(0, colonIdx) : '';
    const entityId = colonIdx > 0 ? dataStr.slice(colonIdx + 1) : '';
    const allowedActions = new Set([
      'rec_approve',
      'rec_reject',
      'ord_process',
      'ord_approve',
      'ord_reject',
    ]);
    if (!entityId || !allowedActions.has(action)) {
      await telegramApi('answerCallbackQuery', { callback_query_id: cb.id });
      return;
    }

    const reviewer = formatReviewerName(cb.from);
    const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;

    if (action === 'rec_approve') {
      const result = await approveRechargeInDb(
        entityId,
        reviewer,
        chatId,
        msg.message_id,
      );

      if (result.row) {
        await telegramApi('answerCallbackQuery', {
          callback_query_id: cb.id,
          text: `✅ ${result.row.recharge_code} အတည်ပြုပြီး Wallet ထဲ ${formatMmkAmount(result.row.amount)} ထည့်သွင်းပြီးပါပြီ။`,
        });
        await editRechargeTelegramMessage(chatId, msg.message_id, result.row, hasPhoto);
      } else {
        const alertMsg = result.error
          ? `Database Update Error: ${result.error}`
          : result.existing
            ? `${result.existing.recharge_code} သည် ${result.existing.status} ဖြစ်နေပြီးသား ဖြစ်ပါသည်။`
            : HAS_SERVICE_ROLE_KEY
              ? 'Recharge record မတွေ့ရှိပါ။'
              : 'SUPABASE_SERVICE_ROLE_KEY မထည့်ရသေးပါသဖြင့် Status update မလုပ်နိုင်ပါ။';

        await telegramApi('answerCallbackQuery', {
          callback_query_id: cb.id,
          text: alertMsg.slice(0, 195),
          show_alert: Boolean(result.error || !HAS_SERVICE_ROLE_KEY),
        });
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
        await telegramApi('answerCallbackQuery', {
          callback_query_id: cb.id,
          text: `❌ ${result.row.recharge_code} ငြင်းပယ်ပြီးပါပြီ။ မှတ်ချက်ရေးလိုပါက Reply ပြန်ပို့ပါ။`,
        });
        await editRechargeTelegramMessage(chatId, msg.message_id, result.row, hasPhoto);

        const promptRes = await telegramApi<TelegramMessage>('sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: `❌ <b>${escapeHtml(result.row.recharge_code)}</b> ကို ငြင်းပယ်ပြီးပါပြီ။\n💬 Customer ထံပြမည့် Admin မှတ်ချက် (အကြောင်းပြချက်) ရေးလိုပါက <b>ဤစာ</b> (သို့မဟုတ် ပြေစာပုံ) ကို Reply ပြန်၍ ရေးပို့ပါ။\n<code>[REF:${escapeHtml(result.row.id)}]</code>`,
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
            ? `${result.existing.recharge_code} သည် ${result.existing.status} ဖြစ်နေပြီးသား ဖြစ်ပါသည်။`
            : HAS_SERVICE_ROLE_KEY
              ? 'Recharge record မတွေ့ရှိပါ။'
              : 'SUPABASE_SERVICE_ROLE_KEY မထည့်ရသေးပါသဖြင့် Status update မလုပ်နိုင်ပါ။';

        await telegramApi('answerCallbackQuery', {
          callback_query_id: cb.id,
          text: alertMsg.slice(0, 195),
          show_alert: Boolean(result.error || !HAS_SERVICE_ROLE_KEY),
        });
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
        await telegramApi('answerCallbackQuery', {
          callback_query_id: cb.id,
          text: `⚙️ Order ${result.row.order_code} ကို လုပ်ဆောင်နေပါသည် အဖြစ် ပြောင်းလဲလိုက်ပါပြီ။`,
        });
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

        await telegramApi('answerCallbackQuery', {
          callback_query_id: cb.id,
          text: alertMsg.slice(0, 195),
          show_alert: Boolean(result.error || !HAS_SERVICE_ROLE_KEY),
        });
        if (result.existing) {
          await editOrderTelegramMessage(chatId, msg.message_id, result.existing);
        }
      }
      return;
    }

    if (action === 'ord_approve') {
      const result = await approveOrderInDb(
        entityId,
        reviewer,
        chatId,
        msg.message_id,
      );

      if (result.row) {
        await telegramApi('answerCallbackQuery', {
          callback_query_id: cb.id,
          text: `✅ Order ${result.row.order_code} အတည်ပြုပြီးပါပြီ။`,
        });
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

        await telegramApi('answerCallbackQuery', {
          callback_query_id: cb.id,
          text: alertMsg.slice(0, 195),
          show_alert: Boolean(result.error || !HAS_SERVICE_ROLE_KEY),
        });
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
        await telegramApi('answerCallbackQuery', {
          callback_query_id: cb.id,
          text: `❌ Order ${result.row.order_code} ပယ်ဖျက်ပြီး Wallet ငွေပြန်အမ်းပြီးပါပြီ။`,
        });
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

        await telegramApi('answerCallbackQuery', {
          callback_query_id: cb.id,
          text: alertMsg.slice(0, 195),
          show_alert: Boolean(result.error || !HAS_SERVICE_ROLE_KEY),
        });
        if (result.existing) {
          await editOrderTelegramMessage(chatId, msg.message_id, result.existing);
        }
      }
      return;
    }
  }

  if (update.message) {
    const msg = update.message;
    const chatId = String(msg.chat.id);
    if (chatId !== String(TELEGRAM_CHAT_ID) || msg.from?.is_bot) return;

    const noteText = msg.text?.trim();
    const replyTo = msg.reply_to_message;
    if (!noteText || !replyTo) return;

    const replyBody = replyTo.text || replyTo.caption || '';
    const ordRefMatch = replyBody.match(/\[ORD:([a-zA-Z0-9_-]+)\]/);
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
      const refMatch = replyBody.match(/\[REF:([a-zA-Z0-9_-]+)\]/);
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
  const rechargeId = parsed.id;

  if (!/^[a-zA-Z0-9_-]{3,80}$/.test(rechargeId)) {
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
    const inlineKeyboard = {
      inline_keyboard: [
        [
          { text: '✅ လက်ခံမည်', callback_data: `rec_approve:${row.id}` },
          { text: '❌ ငြင်းပယ်မည်', callback_data: `rec_reject:${row.id}` },
        ],
      ],
    };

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
  const orderId = parsed.id;

  if (!/^[a-zA-Z0-9_-]{3,80}$/.test(orderId)) {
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
      () => {},
    );

    return {
      statusCode: 200,
      payload: {
        ok: true,
        messageId,
      },
    };
  } catch (err) {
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
      return {
        statusCode: 401,
        payload: { ok: false, error: 'Invalid webhook secret' },
      };
    }
  }

  try {
    await handleTelegramUpdate(rawBody as TelegramUpdate);
  } catch {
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
      const { data: approvedRecharges } = await supabaseAdmin
        .from('recharges')
        .select('user_id, user_phone, user_email, amount, status, created_at, reviewed_at')
        .in('status', ['အတည်ပြုပြီး', 'approved', 'completed'])
        .order('created_at', { ascending: false })
        .limit(300);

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

    await supabaseAdmin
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

  try {
    const [ordersRes, rechargesRes, vipClaimsRes, bannedUsersRes, userWarningsRes] = await Promise.all([
      supabaseAdmin
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300),
      supabaseAdmin
        .from('recharges')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300),
      supabaseAdmin
        .from('vip_claims')
        .select('*')
        .order('claimed_at', { ascending: false })
        .limit(300),
      Promise.resolve(
        supabaseAdmin
          .from('banned_users')
          .select('*')
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(300),
      ).catch(() => ({ data: [], error: null })),
      Promise.resolve(
        supabaseAdmin
          .from('user_warnings')
          .select('*')
          .eq('is_active', true)
          .order('created_at', { ascending: false })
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
      await supabaseAdmin.from('vip_claims').delete().eq('id', targetId);
      return { statusCode: 200, payload: { ok: true } };
    }

    if (action === 'reset_all_vip_claims') {
      await supabaseAdmin.from('vip_claims').delete().neq('id', '');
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
