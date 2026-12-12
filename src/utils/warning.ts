import type {
  UserAccount,
  UserWarningLevel,
  UserWarningRecord,
} from '../types/store.js';
import { normalizePhone } from './phone.js';

export const QUICK_WARNING_REASONS = [
  'ပြေစာမှားယွင်းတင်ခြင်း / မသမာမှု သံသယရှိခြင်း',
  'Order အကြိမ်ကြိမ် မှားတင်ခြင်း',
  'သတ်မှတ်စည်းကမ်း ချိုးဖောက်မှု တွေ့ရှိခြင်း',
  'ငွေလွှဲအချက်အလက် မမှန်မကန် တင်သွင်းခြင်း',
] as const;

export const DEFAULT_WARNING_REASON = QUICK_WARNING_REASONS[0];

export function normalizeWarningLevel(raw: unknown): UserWarningLevel {
  return Number(raw) === 2 ? 2 : 1;
}

export function getWarningLevelLabel(level: UserWarningLevel): string {
  return level === 2
    ? 'ဒုတိယအကြိမ် သတိပေးချက် (2nd Warning - Final Warning)'
    : 'ပထမအကြိမ် သတိပေးချက် (1st Warning)';
}

export function getWarningShortBadge(level: UserWarningLevel): string {
  return level === 2 ? '2nd Warning (Final)' : '1st Warning';
}

export function formatCustomerWarningText(warning: UserWarningRecord): string {
  const level = normalizeWarningLevel(warning.warningLevel);
  const label = getWarningLevelLabel(level);
  const reason = warning.reason?.trim() || DEFAULT_WARNING_REASON;
  const custom = warning.customMessage?.trim();
  const tail =
    level === 2
      ? 'နောက်ထပ် စည်းကမ်းချိုးဖောက်မှု ထပ်မံတွေ့ရှိပါက အကောင့်ကို အပြီးတိုင် ပိတ်သိမ်း (Ban) သွားပါမည်။'
      : 'ကျေးဇူးပြု၍ စည်းကမ်းချက်များနှင့်အညီ မှန်ကန်စွာ အသုံးပြုပေးပါ။';

  return `${label} — အကြောင်းပြချက်: ${reason}${custom ? ` · Admin မှတ်ချက်: ${custom}` : ''}။ ${tail}`;
}

export function matchesWarningRecord(
  warning: UserWarningRecord,
  user?: Pick<UserAccount, 'userId' | 'phone' | 'email'> | null,
): boolean {
  if (!warning || !warning.isActive || !user) return false;
  const targetUid = user.userId?.trim() || '';
  const targetPhone = normalizePhone(user.phone || '');
  const targetEmail = user.email?.trim().toLowerCase() || '';

  if (warning.userId && targetUid && warning.userId.trim() === targetUid) {
    return true;
  }
  if (
    warning.phone &&
    targetPhone &&
    normalizePhone(warning.phone) === targetPhone
  ) {
    return true;
  }
  if (
    warning.email &&
    targetEmail &&
    warning.email.trim().toLowerCase() === targetEmail
  ) {
    return true;
  }
  return false;
}

export function filterActiveWarningsForUser(
  warnings: UserWarningRecord[],
  user?: Pick<UserAccount, 'userId' | 'phone' | 'email'> | null,
): UserWarningRecord[] {
  if (!Array.isArray(warnings) || !user) return [];
  return warnings
    .filter((item) => matchesWarningRecord(item, user))
    .sort((a, b) => {
      if (b.warningLevel !== a.warningLevel) {
        return b.warningLevel - a.warningLevel;
      }
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
}
