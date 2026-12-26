import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Eye,
  Inbox,
  RefreshCw,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { ANNOUNCEMENTS, formatMmk } from '../data/catalog';
import type {
  InboxMessage,
  MessageSubTab,
  OrderFilter,
  OrderRecord,
  OrdersSubView,
  UserWarningRecord,
} from '../types/store';
import { formatOrderAccountValue } from '../utils/gameInput';
import {
  getWarningLevelLabel,
  getWarningShortBadge,
} from '../utils/warning';

interface OrdersViewProps {
  subView: OrdersSubView;
  orders: OrderRecord[];
  messages: InboxMessage[];
  warnings?: UserWarningRecord[];
  unreadCount: number;
  isRefreshing?: boolean;
  telegramNotice?: { tone: 'error' | 'warn'; message: string } | null;
  onDismissTelegramNotice?: () => void;
  onRefresh?: () => Promise<boolean> | void;
  onChangeSubView: (view: OrdersSubView) => void;
  onMarkMessageRead: (id: string) => void;
  onMarkAllRead: () => void;
  onGoShop: () => void;
  onNotify?: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

const ORDER_FILTERS: OrderFilter[] = [
  'အားလုံး',
  'စစ်ဆေးဆဲ',
  'လုပ်ဆောင်နေပါသည်',
  'အတည်ပြုပြီး',
  'ပယ်ဖျက်ပြီး',
];

export function OrdersView({
  subView,
  orders,
  messages,
  warnings = [],
  unreadCount,
  isRefreshing = false,
  telegramNotice,
  onDismissTelegramNotice,
  onRefresh,
  onChangeSubView,
  onMarkMessageRead,
  onMarkAllRead,
  onGoShop,
  onNotify,
}: OrdersViewProps) {
  const [statusFilter, setStatusFilter] = useState<OrderFilter>('အားလုံး');
  const [searchQuery, setSearchQuery] = useState('');
  const [messageTab, setMessageTab] = useState<MessageSubTab>('inbox');
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [copiedField, setCopiedField] = useState<'order' | 'player' | null>(null);

  const safeOrders = Array.isArray(orders) ? orders : [];
  const safeMessages = Array.isArray(messages) ? messages : [];
  const activeWarnings = Array.isArray(warnings)
    ? warnings.filter((w) => w && w.isActive)
    : [];

  const openOrderDetail = (order: OrderRecord) => {
    setCopiedField(null);
    setSelectedOrder(order);
  };

  const handleCopyText = async (
    value: string,
    field: 'order' | 'player',
    label: string,
  ) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      onNotify?.(`${label} (${value}) ကို Copy ကူးပြီးပါပြီ။`, 'success');
      window.setTimeout(() => {
        setCopiedField((current) => (current === field ? null : current));
      }, 1800);
    } catch {
      onNotify?.(`Copy မကူးနိုင်ပါ — ကိုယ်တိုင်ရွေးချယ်ကူးယူပါ (${value})`, 'warn');
    }
  };

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return safeOrders.filter((order) => {
      if (!order) return false;
      if (statusFilter !== 'အားလုံး') {
        if (statusFilter === 'အတည်ပြုပြီး') {
          if (order.status !== 'အတည်ပြုပြီး' && order.status !== 'ပြီးစီးပါပြီ') {
            return false;
          }
        } else if (order.status !== statusFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        (order.orderNo || '').toLowerCase().includes(q) ||
        (order.gameUserId || '').toLowerCase().includes(q) ||
        (order.playerName || '').toLowerCase().includes(q) ||
        (order.gameTitle || '').toLowerCase().includes(q) ||
        (order.packageName || '').toLowerCase().includes(q)
      );
    });
  }, [safeOrders, statusFilter, searchQuery]);

  return (
    <div className="space-y-4">
      {/* Top Sub-View Switcher (Orders | Messages) */}
      <div className="grid grid-cols-2 gap-1 p-1 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl shadow-[var(--theme-card-shadow)]">
        <button
          type="button"
          onClick={() => onChangeSubView('orders')}
          className={`min-h-[42px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            subView === 'orders'
              ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-xs'
              : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
          }`}
        >
          <ClipboardList className="w-4 h-4" />
          <span>Orders ({safeOrders.length})</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeSubView('messages')}
          className={`min-h-[42px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            subView === 'messages'
              ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-xs'
              : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
          }`}
        >
          <Inbox className="w-4 h-4" />
          <span>Messages</span>
          {unreadCount > 0 && (
            <span
              className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded-full leading-none ${
                subView === 'messages'
                  ? 'bg-[var(--theme-header-pill-bg)] text-[var(--theme-header-pill-ink)]'
                  : 'bg-[var(--bg-pill)] text-[var(--bg-pill-ink)]'
              }`}
            >
              {unreadCount}
            </span>
          )}
        </button>
      </div>

      {subView === 'orders' ? (
        <section aria-label="Order history" className="space-y-3">
          {telegramNotice && (
            <div
              role="alert"
              className={`flex items-start justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs font-medium break-words ${
                telegramNotice.tone === 'error'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-[#fffbeb] border-[#f59e0b] text-[#92400e]'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed min-w-0 flex-1 break-words">
                  {telegramNotice.message}
                </span>
              </div>
              {onDismissTelegramNotice && (
                <button
                  type="button"
                  onClick={onDismissTelegramNotice}
                  aria-label="Dismiss Telegram order notice"
                  className="w-6 h-6 rounded-lg flex items-center justify-center opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Status Filter Chips & Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 p-1 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl overflow-x-auto">
              {ORDER_FILTERS.map((filter) => {
                const active = statusFilter === filter;
                return (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setStatusFilter(filter)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)]'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                    }`}
                  >
                    {filter === 'အတည်ပြုပြီး' ? 'ပြီးစီးပါပြီ' : filter}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 sm:w-auto">
              <div className="relative flex-1 flex items-center bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl px-3 py-2 sm:w-56 focus-within:border-[var(--border-strong)]">
                <Search className="w-3.5 h-3.5 text-[var(--ink-soft)] mr-2 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Order No (#0001) or Game ID..."
                  aria-label="Search orders by Order No or Game ID"
                  className="w-full bg-transparent border-none outline-none text-xs text-[var(--ink-main)] placeholder:text-[var(--ink-soft)]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear order search"
                    className="text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {onRefresh && (
                <button
                  type="button"
                  onClick={() => {
                    void onRefresh();
                  }}
                  disabled={isRefreshing}
                  aria-label="Refresh orders status"
                  title="Order status ပြန်စစ်မည်"
                  className="min-h-[34px] px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] hover:bg-[var(--bg-subtle)] text-xs font-bold text-[var(--ink-muted)] hover:text-[var(--ink-main)] inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[var(--theme-accent-text)] ${isRefreshing ? 'animate-spin' : ''}`}
                  />
                  <span>{isRefreshing ? 'စစ်နေ...' : 'Refresh'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Orders List / Table */}
          {filteredOrders.length === 0 ? (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-8 text-center">
              <ClipboardList className="w-8 h-8 text-[var(--theme-accent-text)] mx-auto mb-2 opacity-80" />
              <p className="text-xs font-bold text-[var(--ink-main)]">
                {safeOrders.length === 0
                  ? 'Order မှတ်တမ်း မရှိသေးပါ'
                  : 'ရှာဖွေမှုနှင့် ကိုက်ညီသော Order မတွေ့ပါ'}
              </p>
              <p className="text-[11px] text-[var(--ink-muted)] mt-1">
                ဂိမ်းတစ်ခုခုကို ရွေးချယ်ပြီး Top-Up ဝယ်ယူမှု ပြုလုပ်နိုင်ပါသည်။
              </p>
              {safeOrders.length === 0 ? (
                <button
                  type="button"
                  onClick={onGoShop}
                  className="mt-3 px-4 py-2 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold cursor-pointer"
                >
                  ဂိမ်းများကြည့်မည်
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('အားလုံး');
                    setSearchQuery('');
                  }}
                  className="mt-3 px-4 py-2 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold cursor-pointer"
                >
                  အားလုံးပြန်ကြည့်မည်
                </button>
              )}
            </div>
          ) : (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl overflow-hidden shadow-[var(--theme-card-shadow)]">
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border-soft)] bg-[var(--bg-subtle)] text-[11px] font-bold text-[var(--ink-muted)]">
                      <th className="py-2.5 px-4">Order No</th>
                      <th className="py-2.5 px-4">Game &amp; Package</th>
                      <th className="py-2.5 px-4">Game ID</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-soft)] text-xs">
                    {filteredOrders.map((order) => {
                      const isConfirmed =
                        order.status === 'အတည်ပြုပြီး' || order.status === 'ပြီးစီးပါပြီ';
                      const isRejected = order.status === 'ပယ်ဖျက်ပြီး';
                      const isProcessing = order.status === 'လုပ်ဆောင်နေပါသည်';
                      return (
                        <tr
                          key={order.id}
                          onClick={() => openOrderDetail(order)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openOrderDetail(order);
                            }
                          }}
                          className="hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer group"
                        >
                          <td className="py-3 px-4 font-mono-num font-bold text-[var(--ink-main)]">
                            <div className="inline-flex items-center gap-1.5">
                              <span>{order.orderNo}</span>
                              <Eye className="w-3.5 h-3.5 text-[var(--theme-accent-text)] opacity-70 group-hover:opacity-100 transition-opacity" />
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-[var(--ink-main)]">
                              {order.gameTitle}
                            </div>
                            <div className="text-[11px] text-[var(--ink-muted)]">
                              {order.packageName} × {order.quantity} · {order.serverRegion}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono-num text-[var(--ink-main)]">
                            <div>
                              {formatOrderAccountValue(order.gameUserId, order.gameServerId)}
                            </div>
                            {order.playerName && (
                              <div className="text-[10px] font-bold text-[#15803d] mt-0.5">
                                {order.playerName}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num">
                            <div className="font-extrabold text-[var(--theme-accent-text)]">
                              {formatMmk(order.totalPriceMmk)}
                            </div>
                            {order.discountAmountMmk && order.discountAmountMmk > 0 ? (
                              <div className="mt-0.5 space-y-0.5">
                                <div className="text-[10px] text-[var(--ink-soft)] line-through">
                                  {formatMmk(
                                    order.originalPriceMmk ??
                                      order.totalPriceMmk + order.discountAmountMmk,
                                  )}
                                </div>
                                <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-[#15803d]">
                                  <span>
                                    {order.vipLevelName || 'VIP'} (-{order.discountPercent || 0}%)
                                  </span>
                                  <span>·</span>
                                  <span>-{formatMmk(order.discountAmountMmk)}</span>
                                </div>
                              </div>
                            ) : null}
                          </td>
                          <td className="py-3 px-4">
                            <div
                              className={`inline-flex items-center gap-1 font-bold text-xs ${
                                isConfirmed
                                  ? 'text-[#15803d]'
                                  : isRejected
                                    ? 'text-red-600'
                                    : isProcessing
                                      ? 'text-sky-700'
                                      : 'text-[#b45309]'
                              }`}
                            >
                              {isConfirmed ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : isRejected ? (
                                <XCircle className="w-3.5 h-3.5" />
                              ) : isProcessing ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Clock className="w-3.5 h-3.5" />
                              )}
                              <span>{isConfirmed ? 'ပြီးစီးပါပြီ' : order.status}</span>
                            </div>
                            {isProcessing && (
                              <div className="text-[10px] text-sky-700 mt-0.5">
                                Admin မှ ဂိမ်းအကောင့်ထဲသို့ ထည့်သွင်းလုပ်ဆောင်နေပါသည်
                              </div>
                            )}
                            {!isConfirmed && !isRejected && !isProcessing && (
                              <div className="text-[10px] text-[var(--ink-muted)] mt-0.5">
                                Admin အတည်ပြုရန် စောင့်ဆိုင်းနေပါသည်
                              </div>
                            )}
                            {isRejected && order.adminNote && (
                              <div className="text-[10px] text-red-700 mt-0.5 max-w-[220px] truncate">
                                အကြောင်းပြချက်: {order.adminNote}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono-num text-[11px] text-[var(--ink-muted)]">
                            {order.createdAt}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Compact Order Rows */}
              <div className="md:hidden divide-y divide-[var(--border-soft)]">
                {filteredOrders.map((order) => {
                  const isConfirmed =
                    order.status === 'အတည်ပြုပြီး' || order.status === 'ပြီးစီးပါပြီ';
                  const isRejected = order.status === 'ပယ်ဖျက်ပြီး';
                  const isProcessing = order.status === 'လုပ်ဆောင်နေပါသည်';
                  return (
                    <div
                      key={order.id}
                      onClick={() => openOrderDetail(order)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openOrderDetail(order);
                        }
                      }}
                      className="p-3.5 space-y-1.5 hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-num text-xs font-extrabold text-[var(--ink-main)]">
                          {order.orderNo} · {order.gameTitle}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                            isConfirmed
                              ? 'text-[#15803d]'
                              : isRejected
                                ? 'text-red-600'
                                : isProcessing
                                  ? 'text-sky-700'
                                  : 'text-[#b45309]'
                          }`}
                        >
                          {isConfirmed ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : isRejected ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : isProcessing ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          <span>{isConfirmed ? 'ပြီးစီးပါပြီ' : order.status}</span>
                        </span>
                      </div>

                      <div className="text-xs font-semibold text-[var(--ink-main)]">
                        {order.packageName} × {order.quantity} ({order.serverRegion})
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                        <span className="font-mono-num truncate">
                          {order.inputMode === 'server_only'
                            ? `${order.serverIdLabel || 'Server'}: `
                            : order.idLabel
                              ? `${order.idLabel}: `
                              : 'ID: '}
                          {formatOrderAccountValue(order.gameUserId, order.gameServerId)}
                          {order.playerName ? ` · ${order.playerName}` : ''}
                        </span>
                        <div className="text-right shrink-0">
                          <span className="font-mono-num font-extrabold text-[var(--theme-accent-text)]">
                            {formatMmk(order.totalPriceMmk)}
                          </span>
                          {order.discountAmountMmk && order.discountAmountMmk > 0 ? (
                            <span className="ml-1.5 font-mono-num text-[10px] text-[var(--ink-soft)] line-through">
                              {formatMmk(
                                order.originalPriceMmk ??
                                  order.totalPriceMmk + order.discountAmountMmk,
                              )}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {order.discountAmountMmk && order.discountAmountMmk > 0 ? (
                        <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 font-mono-num text-[10px] font-bold text-[#15803d]">
                          <span>
                            👑 {order.vipLevelName || 'VIP'} (-{order.discountPercent || 0}% OFF)
                          </span>
                          <span>·</span>
                          <span>-{formatMmk(order.discountAmountMmk)}</span>
                        </div>
                      ) : null}

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="font-mono-num text-[10px] text-[var(--ink-soft)]">
                          {order.createdAt}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--theme-accent-text)]">
                          <Eye className="w-3 h-3" />
                          <span>အသေးစိတ်ကြည့်ရန် (Tap)</span>
                        </span>
                      </div>

                      {isProcessing && (
                        <div className="text-[10px] font-medium text-sky-700">
                          Admin မှ ဂိမ်းအကောင့်ထဲသို့ ထည့်သွင်းလုပ်ဆောင်နေပါသည်
                        </div>
                      )}
                      {!isConfirmed && !isRejected && !isProcessing && (
                        <div className="text-[10px] font-medium text-[#b45309]">
                          Admin အတည်ပြုရန် စောင့်ဆိုင်းနေပါသည်
                        </div>
                      )}
                      {isRejected && order.adminNote && (
                        <div className="text-[10px] font-medium text-red-700 truncate">
                          အကြောင်းပြချက်: {order.adminNote}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      ) : (
        /* Messages (Inbox | Announcements) */
        <section aria-label="Messages" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl">
              <button
                type="button"
                onClick={() => setMessageTab('inbox')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  messageTab === 'inbox'
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                <span>Inbox</span>
                {unreadCount > 0 && (
                  <span className="font-mono-num text-[10px]">({unreadCount})</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setMessageTab('announcements')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  messageTab === 'announcements'
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                Announcements
              </button>
            </div>

            {messageTab === 'inbox' && unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[var(--theme-accent-text)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {messageTab === 'inbox' ? (
            <div className="space-y-2.5">
              {activeWarnings.map((warn) => {
                const isFinal = warn.warningLevel === 2;
                return (
                  <div
                    key={warn.id}
                    role="alert"
                    className={`rounded-2xl border p-3.5 shadow-xs flex items-start gap-2.5 ${
                      isFinal
                        ? 'bg-red-50 border-red-300 text-red-900'
                        : 'bg-amber-50 border-amber-300 text-amber-950'
                    }`}
                  >
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        isFinal ? 'text-red-600' : 'text-amber-600'
                      }`}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-extrabold ${
                            isFinal
                              ? 'bg-red-600 text-white'
                              : 'bg-amber-500 text-white'
                          }`}
                        >
                          {getWarningShortBadge(warn.warningLevel)}
                        </span>
                        {warn.createdAt && (
                          <span className="font-mono-num text-[10px] opacity-75">
                            {warn.createdAt}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-extrabold">
                        {getWarningLevelLabel(warn.warningLevel)}
                      </div>
                      <p className="text-[11px] leading-relaxed">
                        <span className="font-bold">အကြောင်းပြချက်: </span>
                        <span>{warn.reason}</span>
                      </p>
                      {warn.customMessage && (
                        <p className="text-[11px] leading-relaxed opacity-90">
                          <span className="font-bold">Admin မှတ်ချက်: </span>
                          <span>{warn.customMessage}</span>
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}

              {safeMessages.map((msg) => {
                const isWarningMsg = msg.kind === 'warning';
                const isFinalWarn = isWarningMsg && msg.warningLevel === 2;
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => onMarkMessageRead(msg.id)}
                    className={`w-full text-left p-3.5 rounded-2xl border transition-colors cursor-pointer ${
                      isWarningMsg
                        ? isFinalWarn
                          ? 'bg-red-50/70 border-red-300'
                          : 'bg-amber-50/70 border-amber-300'
                        : msg.read
                          ? 'bg-[var(--bg-surface)] border-[var(--border-soft)]'
                          : 'bg-[var(--bg-surface)] border-[var(--theme-accent-text)] ring-1 ring-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        {isWarningMsg && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold shrink-0 ${
                              isFinalWarn
                                ? 'bg-red-600 text-white'
                                : 'bg-amber-500 text-white'
                            }`}
                          >
                            {getWarningShortBadge(msg.warningLevel ?? 1)}
                          </span>
                        )}
                        <h3 className="text-xs font-bold text-[var(--ink-main)] leading-snug">
                          {msg.title}
                        </h3>
                      </div>
                      {!msg.read && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                            isWarningMsg
                              ? isFinalWarn
                                ? 'bg-red-600 text-white'
                                : 'bg-amber-500 text-white'
                              : 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)]'
                          }`}
                        >
                          New
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-muted)] leading-relaxed">
                      {msg.body}
                    </p>
                    <div className="mt-2 font-mono-num text-[10px] text-[var(--ink-soft)]">
                      {msg.createdAt}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2.5">
              {ANNOUNCEMENTS.map((ann) => (
                <div
                  key={ann.id}
                  className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 space-y-1.5 shadow-[var(--theme-card-shadow)]"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                    <span className="inline-flex items-center gap-1 font-bold text-[var(--theme-accent-text)]">
                      <Bell className="w-3.5 h-3.5" />
                      {ann.category}
                    </span>
                    <span>{ann.dateLabel}</span>
                  </div>
                  <h3 className="text-xs font-bold text-[var(--ink-main)]">{ann.title}</h3>
                  <p className="text-xs text-[var(--ink-muted)] leading-relaxed">{ann.body}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Large Order Detail Modal */}
      {selectedOrder && (() => {
        const detail = safeOrders.find((o) => o.id === selectedOrder.id) || selectedOrder;
        const isConfirmed =
          detail.status === 'အတည်ပြုပြီး' || detail.status === 'ပြီးစီးပါပြီ';
        const isRejected = detail.status === 'ပယ်ဖျက်ပြီး';
        const isProcessing = detail.status === 'လုပ်ဆောင်နေပါသည်';
        const playerIdDisplay = formatOrderAccountValue(
          detail.gameUserId,
          detail.gameServerId,
        );
        const defaultRejectedText =
          'Order ပယ်ဖျက်ပြီး Wallet ထဲသို့ ငွေပြန်အမ်းပြီးပါပြီ။';
        const hasCustomRejectReason =
          Boolean(detail.adminNote) && detail.adminNote !== defaultRejectedText;

        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4"
            onClick={() => setSelectedOrder(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-detail-title"
          >
            <div
              className="w-full max-w-[430px] sm:max-w-lg bg-[var(--bg-page)] rounded-t-3xl sm:rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sm:hidden w-10 h-1.5 bg-[var(--border-strong)] rounded-full mx-auto mt-2.5 shrink-0" />

              {/* Modal Header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-soft)] bg-[var(--bg-surface)] shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2
                      id="order-detail-title"
                      className="text-sm font-bold text-[var(--ink-main)] font-mono-num truncate"
                    >
                      Order {detail.orderNo}
                    </h2>
                    <span className="px-2 py-0.5 rounded-md bg-[var(--bg-pill)] text-[var(--bg-pill-ink)] text-[10px] font-extrabold shrink-0">
                      {detail.serverRegion}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--ink-muted)] truncate">
                    {detail.gameTitle} · {detail.packageName} × {detail.quantity}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  aria-label="Close order detail modal"
                  className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-4 overflow-y-auto space-y-3.5">
                {/* Total Price & Status Card */}
                <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold text-[var(--ink-muted)]">
                        {detail.discountAmountMmk && detail.discountAmountMmk > 0
                          ? 'Final Paid Price (VIP Discount နှုတ်ပြီး ကျသင့်ငွေ)'
                          : 'Total Price (စုစုပေါင်း ကျသင့်ငွေ)'}
                      </div>
                      <div className="font-mono-num text-xl font-extrabold text-[var(--theme-accent-text)] mt-0.5">
                        {formatMmk(detail.totalPriceMmk)}
                      </div>
                      <div className="font-mono-num text-[11px] text-[var(--ink-muted)] mt-0.5">
                        {formatMmk(detail.unitPriceMmk)} × {detail.quantity}
                      </div>
                      {detail.discountAmountMmk && detail.discountAmountMmk > 0 ? (
                        <div className="mt-2 rounded-xl bg-emerald-50/70 border border-emerald-200 px-3 py-2 space-y-1 text-[11px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[var(--ink-muted)]">မူလဈေး (Original Price)</span>
                            <span className="font-mono-num text-[var(--ink-soft)] line-through">
                              {formatMmk(
                                detail.originalPriceMmk ??
                                  detail.totalPriceMmk + detail.discountAmountMmk,
                              )}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 font-bold text-[#15803d]">
                            <span>
                              👑 {detail.vipLevelName || 'VIP'} (-{detail.discountPercent || 0}% OFF)
                            </span>
                            <span className="font-mono-num">
                              -{formatMmk(detail.discountAmountMmk)}
                            </span>
                          </div>
                          <div className="pt-1 border-t border-emerald-200/80 flex items-center justify-between gap-2 font-extrabold text-[var(--ink-main)]">
                            <span>Final Paid Price</span>
                            <span className="font-mono-num text-[var(--theme-accent-text)]">
                              {formatMmk(detail.totalPriceMmk)}
                            </span>
                          </div>
                        </div>
                      ) : null}
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                          isConfirmed
                            ? 'bg-emerald-50 text-[#15803d] border border-emerald-200'
                            : isRejected
                              ? 'bg-red-50 text-red-600 border border-red-200'
                              : isProcessing
                                ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                : 'bg-[#fef3c7] text-[#b45309] border border-[#e8cfa0]'
                        }`}
                      >
                        {isConfirmed ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : isRejected ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : isProcessing ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        <span>{isConfirmed ? 'ပြီးစီးပါပြီ' : detail.status}</span>
                      </span>
                    </div>
                  </div>

                  {/* Status Approval Note */}
                  <div
                    className={`text-xs rounded-xl px-3.5 py-2.5 border leading-relaxed ${
                      isConfirmed
                        ? 'bg-emerald-50/70 border-emerald-200 text-[#15803d]'
                        : isRejected
                          ? 'bg-red-50/70 border-red-200 text-red-700'
                          : isProcessing
                            ? 'bg-sky-50/80 border-sky-200 text-sky-800'
                            : 'bg-[#fffaf0] border-[#e8cfa0] text-[#b45309]'
                    }`}
                  >
                    <div className="font-bold">
                      {isConfirmed
                        ? 'ပြီးစီးပါပြီ — ဂိမ်း ID ထဲသို့ ပေးပို့ပြီးစီးပါပြီ။'
                        : isRejected
                          ? hasCustomRejectReason
                            ? `ပယ်ဖျက်ပြီး — အကြောင်းပြချက်: ${detail.adminNote} (Wallet ထဲသို့ ငွေပြန်အမ်းပြီးပါပြီ)`
                            : `ပယ်ဖျက်ပြီး — ${defaultRejectedText}`
                          : isProcessing
                            ? '⚙️ လုပ်ဆောင်နေပါသည် — Admin မှ ဂိမ်းအကောင့်ထဲသို့ Top-Up ထည့်သွင်း လုပ်ဆောင်နေပါသည်'
                            : 'Admin အတည်ပြုရန် စောင့်ဆိုင်းနေပါသည်'}
                    </div>
                    {isProcessing && (
                      <div className="text-[11px] text-sky-700 mt-0.5">
                        လက်ရှိတွင် Top-Up ဆောင်ရွက်နေပါသည်။ ပြီးစီးသည်နှင့် ပြီးစီးပါပြီ Status သို့ အလိုအလျောက် ပြောင်းလဲပေးပါမည်။
                      </div>
                    )}
                    {!isConfirmed && !isRejected && !isProcessing && (
                      <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                        Shop Owner စစ်ဆေးအတည်ပြုပြီးသည်နှင့် ဂိမ်းအကောင့်ထဲသို့ ထည့်သွင်းပေးပါမည်။
                      </div>
                    )}
                    {isRejected && (
                      <div className="text-[11px] text-red-600 mt-0.5">
                        {formatMmk(detail.totalPriceMmk)} ကို သင့် Wallet ထဲသို့ ပြန်လည်ထည့်သွင်းပေးပြီးပါပြီ။
                      </div>
                    )}
                    {(detail.reviewedBy || detail.reviewedAtIso) && (
                      <div className="text-[10px] opacity-80 mt-1.5 pt-1 border-t border-current/15 font-mono-num">
                        Audit:{' '}
                        {detail.reviewedBy === 'admin_panel'
                          ? 'Admin Panel'
                          : detail.reviewedBy
                            ? `Telegram (${detail.reviewedBy.replace(/^\[PROCESSING\]\s*/i, '').replace(/\s*\[WALLET_OK\]\s*/gi, ' ').trim()})`
                            : 'System Sync'}
                        {detail.reviewedAtIso
                          ? ` · ${new Date(detail.reviewedAtIso).toLocaleString()}`
                          : ''}
                      </div>
                    )}
                  </div>
                </div>

                {/* Full Order Information Card */}
                <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-soft)]">
                    <div>
                      <div className="text-[10px] font-bold text-[var(--ink-soft)]">
                        Order ID
                      </div>
                      <div className="font-mono-num text-sm font-extrabold text-[var(--ink-main)]">
                        {detail.orderNo}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText(detail.orderNo, 'order', 'Order ID')
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[11px] font-bold text-[var(--ink-main)] hover:bg-[var(--bg-pill)] hover:text-[var(--bg-pill-ink)] cursor-pointer"
                    >
                      {copiedField === 'order' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#15803d]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-[var(--theme-accent-text)]" />
                          <span>Copy Order ID</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="text-[10px] font-bold text-[var(--ink-soft)]">
                        Game Name (ဂိမ်းအမည်)
                      </div>
                      <div className="font-bold text-[var(--ink-main)] mt-0.5">
                        {detail.gameTitle}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-bold text-[var(--ink-soft)]">
                        Pack / Item (ဝယ်ယူသည့် ပစ္စည်း)
                      </div>
                      <div className="font-bold text-[var(--ink-main)] mt-0.5">
                        {detail.packageName} × {detail.quantity}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-bold text-[var(--ink-soft)]">
                        Selected Server (ဆာဗာ)
                      </div>
                      <div className="font-bold text-[var(--ink-main)] mt-0.5">
                        {detail.serverRegion}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-bold text-[var(--ink-soft)]">
                        Order Date &amp; Time (အချိန်)
                      </div>
                      <div className="font-mono-num font-bold text-[var(--ink-main)] mt-0.5">
                        {detail.createdAt}
                      </div>
                    </div>
                  </div>

                  {/* Player Game ID & Server ID Box */}
                  <div className="pt-2.5 border-t border-[var(--border-soft)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold text-[var(--ink-soft)]">
                        {detail.inputMode === 'server_only'
                          ? detail.serverIdLabel || 'Server ID'
                          : detail.gameServerId && detail.gameServerId !== detail.gameUserId
                            ? `${detail.idLabel || 'Player Game ID'} & ${detail.serverIdLabel || 'Server ID'}`
                            : detail.idLabel || 'Player Game ID'}
                      </div>
                      <div className="font-mono-num text-sm font-extrabold text-[var(--ink-main)] mt-0.5 break-all">
                        {playerIdDisplay}
                      </div>
                      {detail.playerName && (
                        <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-[#15803d]">
                          <span>Player Name: {detail.playerName}</span>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText(
                          playerIdDisplay,
                          'player',
                          'Player ID',
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[11px] font-bold text-[var(--ink-main)] hover:bg-[var(--bg-pill)] hover:text-[var(--bg-pill-ink)] cursor-pointer shrink-0"
                    >
                      {copiedField === 'player' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#15803d]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-[var(--theme-accent-text)]" />
                          <span>Copy Player ID</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Modal Footer Actions */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(detail.orderNo, 'order', 'Order ID')
                    }
                    className="flex-1 h-11 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--ink-main)] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    {copiedField === 'order' ? (
                      <>
                        <Check className="w-4 h-4 text-[#15803d]" />
                        <span>Copied {detail.orderNo}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-[var(--theme-accent-text)]" />
                        <span>Copy {detail.orderNo}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedOrder(null)}
                    className="flex-1 h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold hover:brightness-95 cursor-pointer"
                  >
                    ပိတ်မည် (Close)
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
