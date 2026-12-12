import type { BannedUserRecord, UserAccount } from '../types/store.js';
import { normalizePhone } from './phone.js';

export const DEFAULT_BAN_REASON = 'Suspicious activity detected';

export function formatAccountBannedMessage(reason?: string | null): string {
  const cleanReason =
    typeof reason === 'string' && reason.trim()
      ? reason.trim()
      : DEFAULT_BAN_REASON;
  return `သင့်အကောင့်ကို သံသယဖြစ်ဖွယ် လုပ်ဆောင်မှုကြောင့် ပိတ်သိမ်းထားပါသည် (Account Banned due to suspicious activity)။ အကြောင်းပြချက်: ${cleanReason}`;
}

export function extractBannedReasonFromError(
  rawMessage?: string | null,
): string | null {
  if (!rawMessage || typeof rawMessage !== 'string') return null;
  const idx = rawMessage.indexOf('ACCOUNT_BANNED:');
  if (idx !== -1) {
    const reason = rawMessage.slice(idx + 'ACCOUNT_BANNED:'.length).trim();
    return reason || DEFAULT_BAN_REASON;
  }
  if (rawMessage.toLowerCase().includes('account_banned')) {
    return DEFAULT_BAN_REASON;
  }
  return null;
}

export function matchesBannedRecord(
  ban: BannedUserRecord,
  user?: Pick<UserAccount, 'userId' | 'phone' | 'email'> | null,
): boolean {
  if (!ban || !ban.isActive || !user) return false;
  const targetUid = user.userId?.trim() || '';
  const targetPhone = normalizePhone(user.phone || '');
  const targetEmail = user.email?.trim().toLowerCase() || '';

  if (ban.userId && targetUid && ban.userId.trim() === targetUid) {
    return true;
  }
  if (ban.phone && targetPhone && normalizePhone(ban.phone) === targetPhone) {
    return true;
  }
  if (
    ban.email &&
    targetEmail &&
    ban.email.trim().toLowerCase() === targetEmail
  ) {
    return true;
  }
  return false;
}

export function findActiveBanInList(
  bans: BannedUserRecord[],
  user?: Pick<UserAccount, 'userId' | 'phone' | 'email'> | null,
): BannedUserRecord | null {
  if (!Array.isArray(bans) || !user) return null;
  return bans.find((b) => matchesBannedRecord(b, user)) || null;
}
