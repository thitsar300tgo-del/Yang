import type { GiftCodeRecord, GiftCodeStatus } from '../types/store';

export const GIFT_CODE_MIN_LENGTH = 4;
export const GIFT_CODE_MAX_LENGTH = 32;
export const GIFT_CODE_MAX_AMOUNT_MMK = 10_000_000;
export const GIFT_CODE_MAX_USES_CAP = 1_000_000;
export const GIFT_CODE_MAX_NOTE_LENGTH = 200;

const GIFT_CODE_PATTERN = /^[A-Z0-9-]{4,32}$/;
const GENERATOR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Consistently normalize a gift code input for lookup, validation, and storage.
 * Strips all whitespace, uppercases, preserves hyphens/alphanumerics.
 */
export function normalizeGiftCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, '').toUpperCase();
}

export function validateGiftCodeFormat(raw: unknown): {
  ok: boolean;
  code: string;
  error?: string;
} {
  const code = normalizeGiftCode(raw);
  if (!code) {
    return { ok: false, code: '', error: 'Gift code ထည့်သွင်းပေးပါ။' };
  }
  if (code.length < GIFT_CODE_MIN_LENGTH || code.length > GIFT_CODE_MAX_LENGTH) {
    return {
      ok: false,
      code,
      error: `Gift code သည် ${GIFT_CODE_MIN_LENGTH}–${GIFT_CODE_MAX_LENGTH} လုံး ရှိရပါမည်။`,
    };
  }
  if (!GIFT_CODE_PATTERN.test(code)) {
    return {
      ok: false,
      code,
      error: 'Gift code တွင် အင်္ဂလိပ်စာလုံး (A–Z), ဂဏန်း (0–9) နှင့် hyphen (-) သာ သုံးနိုင်ပါသည်။',
    };
  }
  return { ok: true, code };
}

/**
 * Generates a readable, unambiguous gift code (e.g. YY-K7M4-P9Q2).
 */
export function generateReadableGiftCode(prefix = 'YY'): string {
  const cleanPrefix = normalizeGiftCode(prefix).replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'YY';
  const randBytes = new Uint8Array(8);
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(randBytes);
  } else {
    for (let i = 0; i < randBytes.length; i += 1) {
      randBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let chars = '';
  for (let i = 0; i < randBytes.length; i += 1) {
    chars += GENERATOR_ALPHABET[randBytes[i] % GENERATOR_ALPHABET.length];
  }
  return `${cleanPrefix}-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export interface GiftCodeValidationInput {
  code?: unknown;
  amountMmk: unknown;
  maxUses: unknown;
  perUserLimit?: unknown;
  expiresAt?: unknown;
  note?: unknown;
  isActive?: unknown;
  requireCode?: boolean;
  currentUsedCount?: number;
}

export interface ValidatedGiftCodePayload {
  code?: string;
  amountMmk: number;
  maxUses: number;
  perUserLimit: number;
  expiresAt: string | null;
  note: string | null;
  isActive: boolean;
}

export function validateGiftCodeInput(
  input: GiftCodeValidationInput,
): { ok: true; value: ValidatedGiftCodePayload } | { ok: false; error: string } {
  const requireCode = input.requireCode !== false;
  let normalizedCode: string | undefined;

  if (requireCode || (typeof input.code === 'string' && input.code.trim().length > 0)) {
    const codeCheck = validateGiftCodeFormat(input.code);
    if (!codeCheck.ok) {
      return { ok: false, error: codeCheck.error || 'Invalid gift code format.' };
    }
    normalizedCode = codeCheck.code;
  }

  const amountNum = Number(input.amountMmk);
  if (!Number.isFinite(amountNum) || !Number.isInteger(amountNum) || amountNum <= 0) {
    return { ok: false, error: 'Amount (MMK) must be a positive whole number.' };
  }
  if (amountNum > GIFT_CODE_MAX_AMOUNT_MMK) {
    return {
      ok: false,
      error: `Amount (MMK) cannot exceed ${GIFT_CODE_MAX_AMOUNT_MMK.toLocaleString()} MMK.`,
    };
  }

  const maxUsesNum = Number(input.maxUses);
  if (!Number.isFinite(maxUsesNum) || !Number.isInteger(maxUsesNum) || maxUsesNum <= 0) {
    return { ok: false, error: 'Max total uses must be a positive whole number.' };
  }
  if (maxUsesNum > GIFT_CODE_MAX_USES_CAP) {
    return {
      ok: false,
      error: `Max total uses cannot exceed ${GIFT_CODE_MAX_USES_CAP.toLocaleString()}.`,
    };
  }

  const currentUsed = Math.max(0, Math.floor(Number(input.currentUsedCount) || 0));
  if (maxUsesNum < currentUsed) {
    return {
      ok: false,
      error: `Max uses (${maxUsesNum}) cannot be lower than already used count (${currentUsed}).`,
    };
  }

  const perUserRaw =
    input.perUserLimit === undefined || input.perUserLimit === null || input.perUserLimit === ''
      ? 1
      : Number(input.perUserLimit);
  if (!Number.isFinite(perUserRaw) || !Number.isInteger(perUserRaw) || perUserRaw < 1) {
    return { ok: false, error: 'Per-user limit must be a whole number of at least 1.' };
  }
  if (perUserRaw > maxUsesNum) {
    return {
      ok: false,
      error: 'Per-user limit cannot exceed max total uses.',
    };
  }

  let expiresAtIso: string | null = null;
  if (input.expiresAt !== undefined && input.expiresAt !== null && input.expiresAt !== '') {
    if (typeof input.expiresAt !== 'string') {
      return { ok: false, error: 'Expiry date/time is invalid.' };
    }
    const trimmedExpiry = input.expiresAt.trim();
    if (trimmedExpiry) {
      const parsed = new Date(trimmedExpiry);
      if (Number.isNaN(parsed.getTime())) {
        return { ok: false, error: 'Expiry date/time is invalid.' };
      }
      expiresAtIso = parsed.toISOString();
    }
  }

  let noteClean: string | null = null;
  if (typeof input.note === 'string') {
    const trimmedNote = input.note.trim();
    if (trimmedNote.length > GIFT_CODE_MAX_NOTE_LENGTH) {
      return {
        ok: false,
        error: `Internal note must be ${GIFT_CODE_MAX_NOTE_LENGTH} characters or fewer.`,
      };
    }
    noteClean = trimmedNote || null;
  }

  return {
    ok: true,
    value: {
      code: normalizedCode,
      amountMmk: amountNum,
      maxUses: maxUsesNum,
      perUserLimit: perUserRaw,
      expiresAt: expiresAtIso,
      note: noteClean,
      isActive: input.isActive !== false,
    },
  };
}

export function getGiftCodeStatus(
  code: Pick<GiftCodeRecord, 'isActive' | 'expiresAt' | 'usedCount' | 'maxUses'>,
  nowMs: number = Date.now(),
): GiftCodeStatus {
  if (!code.isActive) return 'Disabled';
  if (code.expiresAt) {
    const expMs = Date.parse(code.expiresAt);
    if (!Number.isNaN(expMs) && expMs <= nowMs) return 'Expired';
  }
  if (code.usedCount >= code.maxUses) return 'Exhausted';
  return 'Active';
}

export function getGiftCodeRemainingUses(
  code: Pick<GiftCodeRecord, 'usedCount' | 'maxUses'>,
): number {
  return Math.max(0, Math.floor(Number(code.maxUses) || 0) - Math.floor(Number(code.usedCount) || 0));
}

export function mapGiftCodeErrorCode(errorCode: string | null | undefined, fallback?: string): {
  statusCode: number;
  message: string;
} {
  switch ((errorCode || '').toUpperCase()) {
    case 'INVALID_CODE':
      return {
        statusCode: 400,
        message: 'Gift code မှားယွင်းနေပါသည်။ ကျေးဇူးပြု၍ စစ်ဆေးပြီး ပြန်လည်ထည့်သွင်းပါ။',
      };
    case 'DISABLED':
      return {
        statusCode: 400,
        message: 'ဤ Gift code ကို ပိတ်ထားပါသည်။',
      };
    case 'EXPIRED':
      return {
        statusCode: 400,
        message: 'ဤ Gift code သည် သက်တမ်းကုန်ဆုံးသွားပါပြီ။',
      };
    case 'EXHAUSTED':
      return {
        statusCode: 409,
        message: 'ဤ Gift code သည် အသုံးပြုနိုင်သည့် အရေအတွက် ပြည့်သွားပါပြီ။',
      };
    case 'ALREADY_REDEEMED':
      return {
        statusCode: 409,
        message: 'သင့်အကောင့်သည် ဤ Gift code ကို ထုတ်ယူပြီးသား ဖြစ်ပါသည်။',
      };
    case 'RATE_LIMITED':
      return {
        statusCode: 429,
        message: 'ကြိုးစားမှု အကြိမ်ရေ များနေပါသည်။ မိနစ်အနည်းငယ်အကြာမှ ပြန်လည်ကြိုးစားပါ။',
      };
    case 'UNAUTHORIZED':
      return {
        statusCode: 401,
        message: 'Gift code ထုတ်ယူရန် အကောင့်အရင် ဝင်ရောက်ပေးပါ။',
      };
    case 'ACCOUNT_NOT_FOUND':
      return {
        statusCode: 404,
        message: 'Wallet အကောင့်အချက်အလက်ကို ရှာမတွေ့ပါ။ ကျေးဇူးပြု၍ ပြန်လည်ဝင်ရောက်ပါ။',
      };
    case 'CONFLICT':
    case 'INVALID_REQUEST':
      return {
        statusCode: 409,
        message: 'တောင်းဆိုမှု ထပ်နေပါသည်။ ခဏစောင့်ပြီး ပြန်လည်စစ်ဆေးပါ။',
      };
    default:
      return {
        statusCode: 400,
        message: fallback || 'Gift code ထုတ်ယူ၍မရပါ။ နောက်မှ ပြန်လည်ကြိုးစားပါ။',
      };
  }
}

export function formatGiftCodeDate(iso: string | null | undefined): string {
  if (!iso) return 'No expiry';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Yangon',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}
