import type {
  InboxMessage,
  OrderRecord,
  OrderStatus,
  RechargeRecord,
  UserAccount,
  UserWarningLevel,
  UserWarningRecord,
} from '../types/store.js';
import { belongsToUser } from './vip.js';
import { getWarningShortBadge } from './warning.js';

const DEFAULT_ORDER_REJECT_NOTE =
  'Order ပယ်ဖျက်ပြီး Wallet ထဲသို့ ငွေပြန်အမ်းပြီးပါပြီ။';
const DEFAULT_RECHARGE_REJECT_NOTE =
  'ငွေဖြည့်သွင်းမှု အချက်အလက် မကိုက်ညီပါသဖြင့် ပယ်ဖျက်ထားပါသည်။';

function formatLocalTimestamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function titleMentionsCode(title: string | undefined, code: string | undefined): boolean {
  if (!title || !code) return false;
  const cleanCode = code.trim();
  if (!cleanCode || cleanCode === '#...' || cleanCode === 'RC-...') return false;
  const escaped = cleanCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|[^a-zA-Z0-9#-])${escaped}(?=$|[^a-zA-Z0-9])`);
  return re.test(title);
}

function inferStatusFromTitle(title: string | undefined): OrderStatus | undefined {
  if (!title) return undefined;
  if (title.includes('ပြီးစီးပါပြီ') || title.includes('အတည်ပြုပြီး')) {
    return 'အတည်ပြုပြီး';
  }
  if (title.includes('လုပ်ဆောင်နေပါသည်')) return 'လုပ်ဆောင်နေပါသည်';
  if (title.includes('ပယ်ဖျက်') || title.includes('ငြင်းပယ်')) return 'ပယ်ဖျက်ပြီး';
  if (title.includes('လက်ခံရရှိ') || title.includes('စောင့်ဆိုင်း')) return 'စစ်ဆေးဆဲ';
  return undefined;
}

export function buildOrderInboxContent(order: OrderRecord): {
  title: string;
  body: string;
  status: OrderStatus;
  note: string;
} {
  const playerDisplay = order.gameServerId
    ? `${order.gameUserId} (${order.gameServerId})`
    : order.gameUserId;
  const vipSuffix =
    order.discountAmountMmk && order.discountAmountMmk > 0
      ? ` · ${order.vipLevelName || 'VIP'} (-${order.discountPercent || 0}% VIP Discount)`
      : '';
  const cleanNote = (order.adminNote || '').trim();

  if (order.status === 'အတည်ပြုပြီး' || order.status === 'ပြီးစီးပါပြီ') {
    return {
      title: `Order ${order.orderNo} ပြီးစီးပါပြီ`,
      body: `${order.gameTitle} (${order.packageName} × ${order.quantity}) ကို ID: ${playerDisplay} သို့ ပေးပို့ပြီးစီးပါပြီ။${cleanNote ? ` · မှတ်ချက်: ${cleanNote}` : ''}`,
      status: 'အတည်ပြုပြီး',
      note: cleanNote,
    };
  }

  if (order.status === 'လုပ်ဆောင်နေပါသည်') {
    return {
      title: `Order ${order.orderNo} လုပ်ဆောင်နေပါသည်`,
      body: `Admin မှ လုပ်ဆောင်ပေးနေပါသည်။ (${order.gameTitle} · ${order.packageName} × ${order.quantity} · ID: ${playerDisplay})${cleanNote ? ` · မှတ်ချက်: ${cleanNote}` : ''}`,
      status: 'လုပ်ဆောင်နေပါသည်',
      note: cleanNote,
    };
  }

  if (order.status === 'ပယ်ဖျက်ပြီး') {
    const hasCustomNote = Boolean(cleanNote && cleanNote !== DEFAULT_ORDER_REJECT_NOTE);
    const refundText = `${(Number(order.totalPriceMmk) || 0).toLocaleString('en-US')} MMK ကို Wallet ထဲသို့ ပြန်လည်ထည့်သွင်းပေးပြီးပါပြီ။`;
    return {
      title: `Order ${order.orderNo} ပယ်ဖျက်လိုက်ပါပြီ`,
      body: hasCustomNote
        ? `${order.gameTitle} (${order.packageName}) — အကြောင်းပြချက်: ${cleanNote} · ${refundText}`
        : `${order.gameTitle} (${order.packageName}) — ${DEFAULT_ORDER_REJECT_NOTE} (${refundText})`,
      status: 'ပယ်ဖျက်ပြီး',
      note: cleanNote,
    };
  }

  return {
    title: `Order ${order.orderNo} လက်ခံရရှိပါပြီ`,
    body: `${order.gameTitle} (${order.packageName} x${order.quantity}) · ID: ${playerDisplay}${vipSuffix} ကို Admin အတည်ပြုရန် စောင့်ဆိုင်းနေပါသည်။`,
    status: 'စစ်ဆေးဆဲ',
    note: cleanNote,
  };
}

export function buildRechargeInboxContent(recharge: RechargeRecord): {
  title: string;
  body: string;
  status: OrderStatus;
  note: string;
} {
  const amountStr = (Number(recharge.amountMmk) || 0).toLocaleString('en-US');
  const cleanNote = (recharge.adminNote || '').trim();

  if (recharge.status === 'အတည်ပြုပြီး' || recharge.status === 'ပြီးစီးပါပြီ') {
    return {
      title: `Recharge ${recharge.rechargeNo} ပြီးစီးပါပြီ`,
      body: `သင့် ငွေဖြည့်သွင်းမှု အောင်မြင်စွာ ပြီးစီးပါပြီ။ (${recharge.provider} မှ +${amountStr} MMK ကို Wallet ထဲသို့ ထည့်သွင်းပြီးပါပြီ။)${cleanNote ? ` · မှတ်ချက်: ${cleanNote}` : ''}`,
      status: 'အတည်ပြုပြီး',
      note: cleanNote,
    };
  }

  if (recharge.status === 'ပယ်ဖျက်ပြီး') {
    const hasCustomNote = Boolean(cleanNote && cleanNote !== DEFAULT_RECHARGE_REJECT_NOTE);
    return {
      title: `Recharge ${recharge.rechargeNo} ပယ်ဖျက်လိုက်ပါပြီ`,
      body: hasCustomNote
        ? `${recharge.provider} မှ ${amountStr} MMK ငွေဖြည့်သွင်းမှု — အကြောင်းပြချက်: ${cleanNote}`
        : `${recharge.provider} မှ ${amountStr} MMK ငွေဖြည့်သွင်းမှု — ${DEFAULT_RECHARGE_REJECT_NOTE}`,
      status: 'ပယ်ဖျက်ပြီး',
      note: cleanNote,
    };
  }

  return {
    title: `Recharge ${recharge.rechargeNo} လက်ခံရရှိပါပြီ`,
    body: `${recharge.provider} မှ ${amountStr} MMK ငွေဖြည့်သွင်းမှုကို Admin စစ်ဆေးနေပါသည်။`,
    status: 'စစ်ဆေးဆဲ',
    note: cleanNote,
  };
}

export function buildWarningInboxContent(warning: UserWarningRecord): {
  title: string;
  body: string;
  warningLevel: UserWarningLevel;
  note: string;
} {
  const badge = getWarningShortBadge(warning.warningLevel);
  const title =
    warning.warningLevel === 2
      ? `⚠️ ${badge}: ဒုတိယအကြိမ် (နောက်ဆုံးအကြိမ်) သတိပေးချက်`
      : `⚠️ ${badge}: ပထမအကြိမ် သတိပေးချက်`;
  const cleanNote = (warning.customMessage || '').trim();
  const suffix =
    warning.warningLevel === 2
      ? ' · ထပ်မံချိုးဖောက်ပါက အကောင့် Ban ခံရမည် ဖြစ်ပါသည်။'
      : '';
  const body = `အကြောင်းပြချက်: ${warning.reason}${cleanNote ? ` · မှတ်ချက်: ${cleanNote}` : ''}${suffix}`;
  return {
    title,
    body,
    warningLevel: warning.warningLevel,
    note: cleanNote || warning.reason,
  };
}

function matchesOrderMessage(msg: InboxMessage, order: OrderRecord): boolean {
  if (msg.entityType === 'order' && msg.entityId && msg.entityId === order.id) {
    return true;
  }
  if (msg.kind !== 'order') return false;
  if (msg.entityCode && order.orderNo && msg.entityCode === order.orderNo) {
    return true;
  }
  return titleMentionsCode(msg.title, order.orderNo);
}

function matchesRechargeMessage(msg: InboxMessage, recharge: RechargeRecord): boolean {
  if (msg.entityType === 'recharge' && msg.entityId && msg.entityId === recharge.id) {
    return true;
  }
  if (msg.kind !== 'recharge') return false;
  if (msg.entityCode && recharge.rechargeNo && msg.entityCode === recharge.rechargeNo) {
    return true;
  }
  return titleMentionsCode(msg.title, recharge.rechargeNo);
}

function matchesWarningMessage(msg: InboxMessage, warning: UserWarningRecord): boolean {
  if (msg.entityType === 'warning' && msg.entityId && msg.entityId === warning.id) {
    return true;
  }
  return msg.kind === 'warning' && msg.id === `msg-warn-${warning.id}`;
}

export function upsertOrderInboxMessage(
  messages: InboxMessage[],
  order: OrderRecord,
  options?: { markUnreadOnChange?: boolean },
): InboxMessage[] {
  const safeList = Array.isArray(messages) ? messages : [];
  const nextContent = buildOrderInboxContent(order);
  const matchedIndices: number[] = [];

  for (let i = 0; i < safeList.length; i += 1) {
    if (matchesOrderMessage(safeList[i], order)) {
      matchedIndices.push(i);
    }
  }

  if (matchedIndices.length === 0) {
    const createdMsg: InboxMessage = {
      id: `msg-ord-${order.id}`,
      title: nextContent.title,
      body: nextContent.body,
      createdAt: order.createdAt || formatLocalTimestamp(),
      read: false,
      kind: 'order',
      entityType: 'order',
      entityId: order.id,
      entityCode: order.orderNo,
      entityStatus: nextContent.status,
      entityNote: nextContent.note,
      userId: order.userId,
    };
    return [createdMsg, ...safeList];
  }

  const primaryIdx = matchedIndices[0];
  const primary = safeList[primaryIdx];
  const prevStatus = primary.entityStatus || inferStatusFromTitle(primary.title);
  const prevNote = (primary.entityNote || '').trim();
  const statusOrNoteChanged =
    prevStatus !== nextContent.status || prevNote !== nextContent.note;

  const updatedPrimary: InboxMessage = {
    ...primary,
    title: nextContent.title,
    body: nextContent.body,
    read:
      options?.markUnreadOnChange !== false && statusOrNoteChanged
        ? false
        : primary.read,
    entityType: 'order',
    entityId: order.id,
    entityCode: order.orderNo,
    entityStatus: nextContent.status,
    entityNote: nextContent.note,
    userId: order.userId || primary.userId,
  };

  const duplicateSet = new Set(matchedIndices.slice(1));
  return safeList
    .map((msg, idx) => (idx === primaryIdx ? updatedPrimary : msg))
    .filter((_, idx) => !duplicateSet.has(idx));
}

export function upsertRechargeInboxMessage(
  messages: InboxMessage[],
  recharge: RechargeRecord,
  options?: { markUnreadOnChange?: boolean },
): InboxMessage[] {
  const safeList = Array.isArray(messages) ? messages : [];
  const nextContent = buildRechargeInboxContent(recharge);
  const matchedIndices: number[] = [];

  for (let i = 0; i < safeList.length; i += 1) {
    if (matchesRechargeMessage(safeList[i], recharge)) {
      matchedIndices.push(i);
    }
  }

  if (matchedIndices.length === 0) {
    const createdMsg: InboxMessage = {
      id: `msg-rec-${recharge.id}`,
      title: nextContent.title,
      body: nextContent.body,
      createdAt: recharge.createdAt || formatLocalTimestamp(),
      read: false,
      kind: 'recharge',
      entityType: 'recharge',
      entityId: recharge.id,
      entityCode: recharge.rechargeNo,
      entityStatus: nextContent.status,
      entityNote: nextContent.note,
      userId: recharge.userId,
    };
    return [createdMsg, ...safeList];
  }

  const primaryIdx = matchedIndices[0];
  const primary = safeList[primaryIdx];
  const prevStatus = primary.entityStatus || inferStatusFromTitle(primary.title);
  const prevNote = (primary.entityNote || '').trim();
  const statusOrNoteChanged =
    prevStatus !== nextContent.status || prevNote !== nextContent.note;

  const updatedPrimary: InboxMessage = {
    ...primary,
    title: nextContent.title,
    body: nextContent.body,
    read:
      options?.markUnreadOnChange !== false && statusOrNoteChanged
        ? false
        : primary.read,
    entityType: 'recharge',
    entityId: recharge.id,
    entityCode: recharge.rechargeNo,
    entityStatus: nextContent.status,
    entityNote: nextContent.note,
    userId: recharge.userId || primary.userId,
  };

  const duplicateSet = new Set(matchedIndices.slice(1));
  return safeList
    .map((msg, idx) => (idx === primaryIdx ? updatedPrimary : msg))
    .filter((_, idx) => !duplicateSet.has(idx));
}

export function upsertWarningInboxMessage(
  messages: InboxMessage[],
  warning: UserWarningRecord,
  options?: { markUnreadOnChange?: boolean },
): InboxMessage[] {
  const safeList = Array.isArray(messages) ? messages : [];
  const nextContent = buildWarningInboxContent(warning);
  const matchedIndices: number[] = [];

  for (let i = 0; i < safeList.length; i += 1) {
    if (matchesWarningMessage(safeList[i], warning)) {
      matchedIndices.push(i);
    }
  }

  if (matchedIndices.length === 0) {
    const createdMsg: InboxMessage = {
      id: `msg-warn-${warning.id}`,
      title: nextContent.title,
      body: nextContent.body,
      createdAt: warning.createdAt || formatLocalTimestamp(),
      read: false,
      kind: 'warning',
      entityType: 'warning',
      entityId: warning.id,
      entityNote: nextContent.note,
      warningLevel: nextContent.warningLevel,
      userId: warning.userId,
    };
    return [createdMsg, ...safeList];
  }

  const primaryIdx = matchedIndices[0];
  const primary = safeList[primaryIdx];
  const changed =
    primary.title !== nextContent.title ||
    primary.body !== nextContent.body ||
    primary.warningLevel !== nextContent.warningLevel;

  const updatedPrimary: InboxMessage = {
    ...primary,
    title: nextContent.title,
    body: nextContent.body,
    read:
      options?.markUnreadOnChange !== false && changed ? false : primary.read,
    kind: 'warning',
    entityType: 'warning',
    entityId: warning.id,
    entityNote: nextContent.note,
    warningLevel: nextContent.warningLevel,
    userId: warning.userId || primary.userId,
  };

  const duplicateSet = new Set(matchedIndices.slice(1));
  return safeList
    .map((msg, idx) => (idx === primaryIdx ? updatedPrimary : msg))
    .filter((_, idx) => !duplicateSet.has(idx));
}

export function syncInboxMessagesWithRecords(params: {
  existingMessages: InboxMessage[];
  orders: OrderRecord[];
  recharges: RechargeRecord[];
  warnings?: UserWarningRecord[];
  user: UserAccount | null;
}): InboxMessage[] {
  const { existingMessages, orders, recharges, warnings = [], user } = params;
  const safeExisting = Array.isArray(existingMessages) ? existingMessages : [];
  const ownOrders = user ? orders.filter((o) => o && belongsToUser(o, user)) : [];
  const ownRecharges = user ? recharges.filter((r) => r && belongsToUser(r, user)) : [];
  const activeWarnings = user
    ? warnings.filter((w) => w && w.isActive)
    : [];

  // Keep global welcome messages + system/entity messages strictly scoped to the active user
  let next = safeExisting.filter((msg) => {
    if (!msg) return false;
    if (msg.kind === 'system') {
      return (
        msg.id.startsWith('msg-welcome') ||
        (user ? msg.userId === user.userId : false)
      );
    }
    if (!user) return false;
    if (msg.kind === 'order') {
      return ownOrders.some((o) => matchesOrderMessage(msg, o));
    }
    if (msg.kind === 'recharge') {
      return ownRecharges.some((r) => matchesRechargeMessage(msg, r));
    }
    if (msg.kind === 'warning') {
      return activeWarnings.some((w) => matchesWarningMessage(msg, w));
    }
    return msg.userId === user.userId;
  });

  // Process oldest-to-newest so newly created entities prepend cleanly at the top
  const ordersChrono = [...ownOrders].reverse();
  for (const order of ordersChrono) {
    next = upsertOrderInboxMessage(next, order, { markUnreadOnChange: true });
  }

  const rechargesChrono = [...ownRecharges].reverse();
  for (const recharge of rechargesChrono) {
    next = upsertRechargeInboxMessage(next, recharge, { markUnreadOnChange: true });
  }

  const warningsChrono = [...activeWarnings].sort((a, b) =>
    (a.createdAtIso || a.createdAt || '').localeCompare(b.createdAtIso || b.createdAt || ''),
  );
  for (const warning of warningsChrono) {
    next = upsertWarningInboxMessage(next, warning, { markUnreadOnChange: true });
  }

  return next;
}
