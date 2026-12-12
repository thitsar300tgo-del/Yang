import { useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Bookmark,
  Check,
  ChevronRight,
  ClipboardList,
  Copy,
  Crown,
  Gift,
  History,
  LogIn,
  LogOut,
  Mail,
  MessageCircle,
  MessageSquareText,
  Phone,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { formatMmk } from '../data/catalog';
import type {
  BannedUserRecord,
  GameItem,
  NavTab,
  OrdersSubView,
  SavedGameId,
  ShopSettings,
  UserAccount,
  UserWarningRecord,
} from '../types/store';
import { formatAccountBannedMessage } from '../utils/ban';
import {
  getWarningLevelLabel,
  getWarningShortBadge,
} from '../utils/warning';
import {
  buildTelHref,
  buildViberHref,
  resolveSupportContact,
  sanitizeExternalUrl,
} from '../utils/supportContact';
import { getVipColorPreset, type CustomerVipSummary } from '../utils/vip';
import { PWAInstallButton } from './PWAInstallButton';

interface AccountViewProps {
  user: UserAccount | null;
  banStatus?: BannedUserRecord | null;
  warnings?: UserWarningRecord[];
  walletBalance: number;
  vipSummary: CustomerVipSummary;
  ordersCount: number;
  rechargesCount: number;
  unreadCount: number;
  savedIds: Record<string, SavedGameId>;
  games: GameItem[];
  shopSettings: ShopSettings;
  onClaimVipBonus: (
    tierId: string,
  ) => Promise<{ ok: boolean; bonusAmountMmk: number; error?: string }>;
  onOpenAuth: () => void;
  onLogout: () => void;
  onNavigateTab: (tab: NavTab) => void;
  onNavigateOrders: (subView: OrdersSubView) => void;
  onRemoveSavedId: (gameId: string) => void;
  onNotify: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

export function AccountView({
  user,
  banStatus = null,
  warnings = [],
  walletBalance,
  vipSummary,
  ordersCount,
  rechargesCount,
  unreadCount,
  savedIds,
  games,
  shopSettings,
  onClaimVipBonus,
  onOpenAuth,
  onLogout,
  onNavigateTab,
  onNavigateOrders,
  onRemoveSavedId,
  onNotify,
}: AccountViewProps) {
  const [claimingTierId, setClaimingTierId] = useState<string | null>(null);
  const savedEntries = Object.values(savedIds || {});
  const safeGames = Array.isArray(games) ? games : [];
  const activeTiers = Array.isArray(vipSummary?.activeTiers) ? vipSummary.activeTiers : [];
  const claimableTiers = Array.isArray(vipSummary?.claimableTiers) ? vipSummary.claimableTiers : [];
  const claimedTierIds = Array.isArray(vipSummary?.claimedTierIds) ? vipSummary.claimedTierIds : [];
  const support = resolveSupportContact(shopSettings);
  const enabledExtraChannels = (support.extraChannels || []).filter(
    (ch) => ch && ch.enabled !== false,
  );

  const handleCopyValue = async (value: string, label = 'ဖုန်းနံပါတ်') => {
    try {
      await navigator.clipboard.writeText(value);
      onNotify(`${label} ${value} ကို Copy ကူးပြီးပါပြီ။`, 'success');
    } catch {
      onNotify(`${label}: ${value}`, 'info');
    }
  };

  const shortcuts = [
    {
      label: 'Order History (အော်ဒါမှတ်တမ်း)',
      meta: `${ordersCount} orders`,
      icon: ClipboardList,
      onClick: () => onNavigateOrders('orders'),
    },
    {
      label: 'Recharge Wallet & History',
      meta: `${rechargesCount} records`,
      icon: History,
      onClick: () => onNavigateTab('recharge'),
    },
    {
      label: 'Messages & Announcements',
      meta: unreadCount > 0 ? `${unreadCount} unread` : 'Inbox',
      icon: MessageSquareText,
      onClick: () => onNavigateOrders('messages'),
    },
  ];

  return (
    <div className="space-y-4">
      {user && banStatus?.isActive && (
        <div
          role="alert"
          className="rounded-2xl bg-red-50 border border-red-300 p-4 shadow-xs flex items-start gap-3 text-red-900"
        >
          <Ban className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-1">
            <div className="text-xs font-extrabold text-red-700">
              Account Banned / Suspended (အကောင့်ပိတ်သိမ်းထားပါသည်)
            </div>
            <p className="text-[11px] leading-relaxed text-red-800">
              {formatAccountBannedMessage(banStatus.reason)}
            </p>
          </div>
        </div>
      )}

      {user && warnings.filter((w) => w && w.isActive).map((warn) => {
        const isFinal = warn.warningLevel === 2;
        return (
          <div
            key={warn.id}
            role="alert"
            className={`rounded-2xl border p-4 shadow-xs flex items-start gap-3 ${
              isFinal
                ? 'bg-red-50/90 border-red-300 text-red-900'
                : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            <AlertTriangle
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                isFinal ? 'text-red-600' : 'text-amber-600'
              }`}
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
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
              <div
                className={`text-xs font-extrabold ${
                  isFinal ? 'text-red-800' : 'text-amber-900'
                }`}
              >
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
              {isFinal && (
                <p className="text-[10px] font-bold text-red-700 pt-0.5">
                  နောက်တစ်ကြိမ် ထပ်မံချိုးဖောက်ပါက အကောင့်အပြီးပိတ်သိမ်း (Ban) ခံရမည် ဖြစ်ပါသည်။
                </p>
              )}
            </div>
          </div>
        );
      })}

      {/* User Profile / Auth Card */}
      {user ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-4 shadow-[var(--theme-card-shadow)] space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] font-extrabold text-base flex items-center justify-center shrink-0">
                {(user.name || 'U').slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="text-sm font-bold text-[var(--ink-main)] truncate">
                    {user.name}
                  </h1>
                  <ShieldCheck className="w-4 h-4 text-[#15803d] shrink-0" />
                </div>
                <div className="text-xs text-[var(--ink-muted)] truncate flex items-center gap-1 mt-0.5">
                  <Mail className="w-3 h-3 shrink-0" />
                  <span className="truncate">{user.email}</span>
                </div>
                <div className="font-mono-num text-[11px] text-[var(--ink-soft)] mt-0.5">
                  {user.phone} · Verified Account
                </div>
              </div>
            </div>
          </div>

          {/* Wallet Balance Bar */}
          <div className="p-3 rounded-xl bg-[var(--theme-banner-bg)] text-[var(--theme-banner-ink)] border border-[var(--theme-banner-border)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Wallet className="w-5 h-5 shrink-0" />
              <div>
                <div className="text-[10px] text-[var(--theme-banner-ink-muted)]">Wallet Balance</div>
                <div className="font-mono-num text-base font-extrabold">
                  {formatMmk(walletBalance)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('recharge')}
              className="px-3.5 py-2 rounded-xl bg-[var(--theme-header-pill-bg)] text-[var(--theme-header-pill-ink)] text-xs font-bold hover:brightness-95 cursor-pointer whitespace-nowrap"
            >
              + Recharge
            </button>
          </div>

          {/* Customer VIP Membership & Discount Progress Card */}
          {(() => {
            const currentPreset = vipSummary.currentTier
              ? getVipColorPreset(vipSummary.currentTier.badgeColor)
              : null;
            const nextPreset = vipSummary.nextTier
              ? getVipColorPreset(vipSummary.nextTier.badgeColor)
              : null;

            return (
              <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-sm font-extrabold ${
                        currentPreset
                          ? `bg-gradient-to-br ${currentPreset.cardGradient} text-white shadow-xs`
                          : 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)]'
                      }`}
                    >
                      {vipSummary.currentTier?.badgeIcon || <Crown className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-extrabold text-[var(--ink-main)]">
                          {vipSummary.currentTier
                            ? vipSummary.currentTier.name
                            : 'Standard Member'}
                        </span>
                        {vipSummary.currentTier ? (
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${currentPreset?.badgeClass}`}
                          >
                            {vipSummary.currentTier.discountPercent}% OFF Order တိုင်း
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[10px] font-bold text-[var(--ink-muted)]">
                            0% Discount
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                        ပြီးစီးသည့် Order စုစုပေါင်း (Total Spent):{' '}
                        <span className="font-mono-num font-bold text-[var(--ink-main)]">
                          {formatMmk(vipSummary.totalSpentMmk)}
                        </span>
                        <span className="text-[var(--ink-soft)]">
                          {' '}
                          ({vipSummary.completedOrdersCount} completed orders)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {activeTiers.length === 0 ? (
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    လက်ရှိတွင် VIP Level များ ခေတ္တပိတ်ထားပါသည်။
                  </p>
                ) : vipSummary?.nextTier ? (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-[var(--ink-main)]">
                        Next: {vipSummary.nextTier.badgeIcon || '⭐'} {vipSummary.nextTier.name} ({vipSummary.nextTier.discountPercent}% OFF)
                      </span>
                      <span className="font-mono-num font-bold text-[var(--theme-accent-text)]">
                        {formatMmk(vipSummary.qualifyingAmountMmk)} / {formatMmk(vipSummary.nextTier.requiredAmountMmk)}
                      </span>
                    </div>

                    <div className="w-full h-2 rounded-full bg-[var(--border-soft)] overflow-hidden">
                      <div
                        style={{ width: `${vipSummary.progressPercent}%` }}
                        className={`h-full rounded-full transition-all duration-300 ${
                          nextPreset?.barClass || 'bg-[var(--theme-accent-bg)]'
                        }`}
                      />
                    </div>

                    <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                      နောက် VIP Level ({vipSummary.nextTier.name}) ရောက်ရန် Completed Order စုစုပေါင်း{' '}
                      <span className="font-mono-num font-extrabold text-[var(--ink-main)]">
                        {formatMmk(vipSummary.remainingToNextMmk)}
                      </span>{' '}
                      ထပ်မံဝယ်ယူရန် လိုပါသေးသည်။
                    </p>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803d]">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      အမြင့်ဆုံး VIP Level ({vipSummary?.currentTier?.name} · {vipSummary?.currentTier?.discountPercent}% Discount) သို့ ရောက်ရှိနေပါပြီ!
                    </span>
                  </div>
                )}

                {/* VIP Claim Bonus Rewards */}
                {activeTiers.some((t) => (Number(t.bonusAmountMmk) || 0) > 0) && (
                  <div className="pt-2 border-t border-[#f3e4c3] space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#292012]">
                      <span className="inline-flex items-center gap-1">
                        <Gift className="w-3.5 h-3.5 text-[#d97706]" />
                        <span>VIP Bonus Rewards (ဘောနပ်စ် ရယူရန်)</span>
                      </span>
                      {claimableTiers.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-[#15803d] text-[10px] font-extrabold">
                          {claimableTiers.length} Ready
                        </span>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {activeTiers
                        .filter((tier) => (Number(tier.bonusAmountMmk) || 0) > 0)
                        .map((tier) => {
                          const bonusMmk = Math.round(Number(tier.bonusAmountMmk) || 0);
                          const isUnlocked = (vipSummary?.totalSpentMmk || 0) >= (Number(tier.requiredAmountMmk) || 0);
                          const isClaimed = claimedTierIds.includes(tier.id);
                          const isClaiming = claimingTierId === tier.id;
                          const tierPreset = getVipColorPreset(tier.badgeColor);

                          return (
                            <div
                              key={tier.id}
                              className="flex items-center justify-between gap-2 rounded-xl bg-white border border-[#f3e4c3] px-2.5 py-2"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-extrabold ${tierPreset.badgeClass}`}
                                  >
                                    <span>{tier.badgeIcon || '⭐'}</span>
                                    <span>{tier.name}</span>
                                  </span>
                                  <span className="font-mono-num text-[11px] font-extrabold text-[#d97706]">
                                    +{formatMmk(bonusMmk)} Bonus
                                  </span>
                                </div>
                                <div className="text-[10px] text-[#786446] mt-0.5 font-mono-num">
                                  Completed Spend ≥ {formatMmk(tier.requiredAmountMmk)}
                                </div>
                              </div>

                              {isClaimed ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[#15803d] text-[10px] font-extrabold shrink-0">
                                  <Check className="w-3 h-3" />
                                  <span>ရယူပြီးပါပြီ</span>
                                </span>
                              ) : isUnlocked ? (
                                <button
                                  type="button"
                                  disabled={isClaiming}
                                  onClick={async () => {
                                    setClaimingTierId(tier.id);
                                    try {
                                      const res = await onClaimVipBonus(tier.id);
                                      if (res.ok) {
                                        onNotify(
                                          `🎁 ${tier.name} Bonus ${formatMmk(res.bonusAmountMmk)} ကို Wallet ထဲသို့ ထည့်သွင်းပြီးပါပြီ။`,
                                          'success',
                                        );
                                      } else {
                                        onNotify(
                                          res.error || 'Bonus Claim လုပ်၍ မရပါ။',
                                          'error',
                                        );
                                      }
                                    } finally {
                                      setClaimingTierId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#15803d] to-[#16a34a] text-white text-[11px] font-extrabold shadow-xs hover:brightness-105 active:scale-[0.98] disabled:opacity-60 cursor-pointer shrink-0"
                                >
                                  <Gift className="w-3.5 h-3.5" />
                                  <span>
                                    {isClaiming
                                      ? 'Claiming...'
                                      : `Claim ${formatMmk(bonusMmk)}`}
                                  </span>
                                </button>
                              ) : (
                                <span className="px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#f3e4c3] text-[#9c8665] text-[10px] font-bold shrink-0">
                                  Locked
                                </span>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}

                {activeTiers.length > 0 && (
                  <div className="pt-1.5 border-t border-[#f3e4c3] flex flex-wrap gap-1.5">
                    {activeTiers.map((tier) => {
                      const preset = getVipColorPreset(tier.badgeColor);
                      const isCurrent = vipSummary?.currentTier?.id === tier.id;
                      const reqMmk = Number(tier.requiredAmountMmk) || 0;
                      const unlocked =
                        (vipSummary?.qualifyingAmountMmk || 0) >= reqMmk;
                      return (
                        <span
                          key={tier.id}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-bold ${
                            isCurrent
                              ? `${preset.badgeClass} ring-1 ring-[#d97706]/40`
                              : unlocked
                                ? 'bg-white border-emerald-200 text-[#15803d]'
                                : 'bg-white/70 border-[#f3e4c3] text-[#786446]'
                          }`}
                        >
                          <span>{tier.badgeIcon || '⭐'}</span>
                          <span>{tier.name}:</span>
                          <span className="font-mono-num">
                            {reqMmk.toLocaleString('en-US')}+
                          </span>
                          <span>→ {Number(tier.discountPercent) || 0}%</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      ) : (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5 shadow-[var(--theme-card-shadow)] text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] flex items-center justify-center mx-auto">
            <UserCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-[var(--ink-main)]">
              {shopSettings?.shopName || 'Yan Yan Gaming Shop'} Account
            </h1>
            <p className="text-xs text-[var(--ink-muted)] mt-1 max-w-sm mx-auto">
              Gmail Verification (2-Step OTP) ဖြင့် အကောင့်ဝင်ရောက်ပြီး Wallet ငွေဖြည့်သွင်းခြင်းနှင့်
              Order မှတ်တမ်းများကို သိမ်းဆည်းပါ။
            </p>
            {activeTiers.length > 0 && (
              <p className="text-[11px] font-bold text-[var(--theme-accent-text)] mt-1.5">
                👑 VIP Program: {(Number(activeTiers[0].requiredAmountMmk) || 0).toLocaleString('en-US')} MMK မှစတင်၍ Order တိုင်း {Number(activeTiers[0].discountPercent) || 0}%+ Discount ရရှိနိုင်ပါသည်။
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex items-center justify-center gap-2 px-5 h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold shadow-sm hover:brightness-95 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Login with Gmail Verification</span>
          </button>
        </div>
      )}

      {/* Shortcut Menu Rows */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl overflow-hidden shadow-[var(--theme-card-shadow)] divide-y divide-[var(--border-soft)]">
        {shortcuts.map((row) => {
          const Icon = row.icon;
          return (
            <button
              key={row.label}
              type="button"
              onClick={row.onClick}
              className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--ink-main)] truncate">
                    {row.label}
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">{row.meta}</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--ink-soft)] shrink-0" />
            </button>
          );
        })}
      </div>

      {/* Saved Game IDs */}
      {savedEntries.length > 0 && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 shadow-[var(--theme-card-shadow)] space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink-main)]">
            <Bookmark className="w-3.5 h-3.5 text-[var(--theme-accent-text)]" />
            <span>Saved Game IDs</span>
          </div>
          <div className="divide-y divide-[var(--border-soft)]">
            {savedEntries.map((entry) => {
              const gameName =
                safeGames.find((g) => g.id === entry.gameId)?.title || entry.gameId;
              return (
                <div
                  key={entry.gameId}
                  className="py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[var(--ink-main)]">{gameName}</div>
                    <div className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                      ID: {entry.userId}
                      {entry.serverId ? ` · Server: ${entry.serverId}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveSavedId(entry.gameId);
                      onNotify(`${gameName} Saved ID ကို ဖျက်ပြီးပါပြီ။`, 'info');
                    }}
                    aria-label={`Remove saved ID for ${gameName}`}
                    className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[var(--ink-soft)] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Contact Rows (Dynamic Phone, Viber, Facebook & Extra Channels) */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl overflow-hidden shadow-[var(--theme-card-shadow)] divide-y divide-[var(--border-soft)]">
        <div className="px-4 py-2.5 bg-[var(--bg-subtle)] flex items-center justify-between gap-2 text-[11px] font-bold text-[var(--ink-muted)]">
          <span>Customer Support &amp; Contact</span>
          {support.hours && (
            <span className="text-[10px] font-semibold text-[var(--ink-soft)] truncate">
              {support.hours}
            </span>
          )}
        </div>

        {support.phoneEnabled !== false && (
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] flex items-center justify-center shrink-0">
                <Phone className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--ink-main)]">Phone Hotline</div>
                <div className="font-mono-num text-xs text-[var(--ink-muted)] truncate">
                  {support.phone}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleCopyValue(support.phone, 'ဖုန်းနံပါတ်')}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[11px] font-bold text-[var(--ink-main)] inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3 text-[var(--theme-accent-text)]" />
                <span>Copy</span>
              </button>
              <a
                href={buildTelHref(support.phone)}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-[11px] font-bold"
              >
                Call
              </a>
            </div>
          </div>
        )}

        {support.viberEnabled !== false && (
          <a
            href={buildViberHref(support.viber)}
            target={support.viber.startsWith('http') ? '_blank' : undefined}
            rel={support.viber.startsWith('http') ? 'noopener noreferrer' : undefined}
            className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center shrink-0">
                <MessageCircle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--ink-main)]">Viber Support</div>
                <div className="font-mono-num text-xs text-[var(--ink-muted)] truncate">
                  {support.viber}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--ink-soft)] shrink-0" />
          </a>
        )}

        {support.facebookEnabled !== false && (
          <a
            href={support.facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 font-extrabold text-xs flex items-center justify-center shrink-0">
                f
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--ink-main)]">Facebook Page</div>
                <div className="text-xs text-[var(--ink-muted)] truncate">
                  {support.facebookLabel}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--ink-soft)] shrink-0" />
          </a>
        )}

        {enabledExtraChannels.map((ch) => {
          const safeHref = sanitizeExternalUrl(ch.url);
          if (safeHref) {
            return (
              <a
                key={ch.id}
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#15803d] font-extrabold text-xs flex items-center justify-center shrink-0">
                    {(ch.label || 'SP').slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--ink-main)] truncate">
                      {ch.label}
                    </div>
                    <div className="text-xs text-[var(--ink-muted)] truncate">{ch.value}</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--ink-soft)] shrink-0" />
              </a>
            );
          }

          return (
            <div
              key={ch.id}
              className="px-4 py-3 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#15803d] font-extrabold text-xs flex items-center justify-center shrink-0">
                  {(ch.label || 'SP').slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--ink-main)] truncate">
                    {ch.label}
                  </div>
                  <div className="text-xs text-[var(--ink-muted)] truncate">{ch.value}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleCopyValue(ch.value, ch.label)}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[11px] font-bold text-[var(--ink-main)] inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Copy className="w-3 h-3 text-[var(--theme-accent-text)]" />
                <span>Copy</span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Clean Opt-In App Install Card (hidden when already installed) */}
      <PWAInstallButton
        shopName={shopSettings?.shopName}
        shopLogo={shopSettings?.shopLogo}
      />

      {/* Logout Button */}
      {user && (
        <button
          type="button"
          onClick={() => {
            onLogout();
            onNotify('အကောင့်မှ ထွက်ခွာပြီးပါပြီ။', 'info');
          }}
          className="w-full h-11 rounded-xl bg-white border border-red-200 text-red-700 text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-red-50 active:scale-[0.98] transition-all cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Logout (အကောင့်မှထွက်မည်)</span>
        </button>
      )}
    </div>
  );
}
