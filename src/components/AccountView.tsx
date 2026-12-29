import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Bookmark,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Copy,
  Crown,
  Eye,
  EyeOff,
  Gift,
  History,
  KeyRound,
  Loader2,
  Lock,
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
  isTelegramChannel,
  resolveChannelHref,
  resolveSupportContact,
} from '../utils/supportContact';
import { getVipColorPreset, type CustomerVipSummary } from '../utils/vip';
import { resolveCustomerAvatar } from '../utils/avatars';
import { AvatarPickerModal } from './AvatarPickerModal';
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
  onChangePassword?: (params: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<void>;
  onUpdateAvatar?: (params: {
    avatarId?: string | null;
    avatarUrl?: string | null;
  }) => Promise<void>;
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
  onChangePassword,
  onUpdateAvatar,
  onOpenAuth,
  onLogout,
  onNavigateTab,
  onNavigateOrders,
  onRemoveSavedId,
  onNotify,
}: AccountViewProps) {
  const [claimingTierId, setClaimingTierId] = useState<string | null>(null);
  const [selectedVipTierId, setSelectedVipTierId] = useState<string>('');
  const [changePwdOpen, setChangePwdOpen] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [isChangingPwd, setIsChangingPwd] = useState(false);
  const [pwdError, setPwdError] = useState('');
  const [pwdSuccess, setPwdSuccess] = useState('');
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [avatarImgFailed, setAvatarImgFailed] = useState(false);

  const resolvedAvatar = resolveCustomerAvatar(user, shopSettings?.avatarPresets);

  useEffect(() => {
    setAvatarImgFailed(false);
  }, [resolvedAvatar.imageUrl]);

  const savedEntries = Object.values(savedIds || {});
  const safeGames = Array.isArray(games) ? games : [];
  const activeTiers = Array.isArray(vipSummary?.activeTiers) ? vipSummary.activeTiers : [];
  const claimableTiers = Array.isArray(vipSummary?.claimableTiers) ? vipSummary.claimableTiers : [];
  const claimedTierIds = Array.isArray(vipSummary?.claimedTierIds) ? vipSummary.claimedTierIds : [];
  const selectedVipTier =
    activeTiers.find((t) => t.id === selectedVipTierId) ||
    (vipSummary?.currentTier
      ? activeTiers.find((t) => t.id === vipSummary.currentTier?.id)
      : undefined) ||
    activeTiers[0] ||
    null;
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
      label: 'Invite Friends (သူငယ်ချင်း မိတ်ဆက်ကုတ်)',
      meta: user?.referralCode ? user.referralCode : 'Earn Bonus',
      icon: Gift,
      onClick: () => onNavigateTab('invite'),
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
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5 min-w-0">
              <button
                type="button"
                onClick={() => setAvatarPickerOpen(true)}
                aria-label="Choose your avatar"
                className="relative w-14 h-14 rounded-full bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] font-extrabold text-base flex items-center justify-center shrink-0 border-2 border-[var(--theme-accent-text)]/70 shadow-sm hover:scale-[1.04] active:scale-[0.96] transition-transform cursor-pointer group"
              >
                <span className="w-full h-full rounded-full overflow-hidden flex items-center justify-center">
                  {resolvedAvatar.imageUrl && !avatarImgFailed ? (
                    <img
                      src={resolvedAvatar.imageUrl}
                      alt={resolvedAvatar.preset?.name || user.name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{resolvedAvatar.initials}</span>
                  )}
                </span>
                <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[var(--bg-page)] text-[var(--theme-accent-text)] border border-[var(--border-strong)] flex items-center justify-center shadow-xs group-hover:scale-110 transition-transform">
                  <Camera className="w-3 h-3" />
                </span>
              </button>
              <div className="min-w-0 flex-1">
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
                <button
                  type="button"
                  onClick={() => setAvatarPickerOpen(true)}
                  className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] hover:border-[var(--theme-accent-text)] text-[11px] font-bold text-[var(--theme-accent-text)] transition-all hover:brightness-105 active:scale-[0.97] cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span>Edit Avatar / အရုပ်လေး ရွေးရန်</span>
                </button>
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

          {/* Customer VIP Membership & Interactive Level Tabs */}
          {(() => {
            const currentPreset = vipSummary.currentTier
              ? getVipColorPreset(vipSummary.currentTier.badgeColor)
              : null;

            return (
              <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] p-3.5 space-y-3">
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
                        <span className="text-[11px] font-bold text-[var(--theme-accent-text)]">
                          ·{' '}
                          {vipSummary.currentTier
                            ? `${vipSummary.currentTier.discountPercent}% OFF Order တိုင်း`
                            : '0% Discount'}
                        </span>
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
                ) : (
                  <div className="pt-2 border-t border-[var(--border-soft)] space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[var(--ink-main)]">
                      <span className="inline-flex items-center gap-1">
                        <Gift className="w-3.5 h-3.5 text-[#d97706]" />
                        <span>VIP Bonus Rewards (Level ရွေးချယ်ကြည့်ရန်)</span>
                      </span>
                      {claimableTiers.length > 0 && (
                        <span className="text-[10px] font-extrabold text-[#15803d]">
                          {claimableTiers.length} Bonus Ready
                        </span>
                      )}
                    </div>

                    {/* Interactive VIP Level Tabs */}
                    <div
                      role="tablist"
                      aria-label="VIP Levels"
                      className="grid gap-1.5"
                      style={{
                        gridTemplateColumns: `repeat(${Math.min(activeTiers.length, 4)}, minmax(0, 1fr))`,
                      }}
                    >
                      {activeTiers.map((tier) => {
                        const isSelected = selectedVipTier?.id === tier.id;
                        const isCurrentUserTier = vipSummary?.currentTier?.id === tier.id;
                        const hasReadyBonus =
                          (Number(tier.bonusAmountMmk) || 0) > 0 &&
                          (vipSummary?.totalSpentMmk || 0) >=
                            (Number(tier.requiredAmountMmk) || 0) &&
                          !claimedTierIds.includes(tier.id);

                        return (
                          <button
                            key={tier.id}
                            type="button"
                            role="tab"
                            aria-selected={isSelected}
                            onClick={() => setSelectedVipTierId(tier.id)}
                            className={`relative px-2 py-2 rounded-xl border text-[11px] font-extrabold transition-all flex items-center justify-center gap-1 cursor-pointer min-w-0 ${
                              isSelected
                                ? 'bg-[var(--theme-accent-bg)] border-transparent text-[var(--theme-accent-ink)] shadow-xs'
                                : 'bg-[var(--bg-surface)] border-[var(--border-soft)] text-[var(--ink-muted)] hover:text-[var(--ink-main)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            <span className="shrink-0">{tier.badgeIcon || '⭐'}</span>
                            <span className="truncate">{tier.name}</span>
                            {hasReadyBonus && (
                              <span
                                aria-label="Bonus ready"
                                className="w-2 h-2 rounded-full bg-[#16a34a] shrink-0"
                              />
                            )}
                            {!hasReadyBonus && isCurrentUserTier && (
                              <span
                                aria-label="Current level"
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  isSelected ? 'bg-current' : 'bg-[#d97706]'
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Single Selected VIP Level Details Panel */}
                    {selectedVipTier && (() => {
                      const tier = selectedVipTier;
                      const reqMmk = Math.max(0, Math.round(Number(tier.requiredAmountMmk) || 0));
                      const qualifyingMmk = Math.max(
                        0,
                        Math.round(Number(vipSummary?.qualifyingAmountMmk) || 0),
                      );
                      const bonusMmk = Math.max(0, Math.round(Number(tier.bonusAmountMmk) || 0));
                      const isCurrentLevel = vipSummary?.currentTier?.id === tier.id;
                      const isUnlocked = qualifyingMmk >= reqMmk;
                      const isClaimed = claimedTierIds.includes(tier.id);
                      const isClaiming = claimingTierId === tier.id;
                      const remainingForTier = Math.max(0, reqMmk - qualifyingMmk);
                      const tierProgressPct =
                        reqMmk > 0
                          ? Math.min(100, Math.round((qualifyingMmk / reqMmk) * 100))
                          : 100;
                      const tierPreset = getVipColorPreset(tier.badgeColor);

                      return (
                        <div
                          role="tabpanel"
                          className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-3 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-extrabold ${tierPreset.badgeClass}`}
                                >
                                  <span>{tier.badgeIcon || '⭐'}</span>
                                  <span>{tier.name}</span>
                                </span>
                                {isCurrentLevel ? (
                                  <span className="text-[10px] font-extrabold text-[var(--success-text)]">
                                    Current Level
                                  </span>
                                ) : isUnlocked ? (
                                  <span className="text-[10px] font-bold text-[var(--success-text)]">
                                    Unlocked
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-bold text-[var(--ink-soft)]">
                                    Locked
                                  </span>
                                )}
                              </div>
                            </div>
                            <span className="font-mono-num text-xs font-extrabold text-[var(--theme-accent-text)] shrink-0">
                              {Number(tier.discountPercent) || 0}% OFF Order တိုင်း
                            </span>
                          </div>

                          {/* Spending Requirement & Progress for the selected VIP tier */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="text-[var(--ink-muted)] font-semibold">
                                Spending Requirement
                              </span>
                              <span className="font-mono-num font-bold text-[var(--ink-main)]">
                                {formatMmk(qualifyingMmk)} / {formatMmk(reqMmk)}
                              </span>
                            </div>

                            <div className="w-full h-2 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-soft)] overflow-hidden">
                              <div
                                style={{ width: `${tierProgressPct}%` }}
                                className={`h-full rounded-full transition-all duration-300 ${
                                  isUnlocked ? 'bg-[#16a34a]' : tierPreset.barClass
                                }`}
                              />
                            </div>

                            <p className="text-[11px] text-[var(--ink-muted)] font-medium">
                              {isUnlocked ? (
                                <span className="text-[var(--success-text)] font-bold inline-flex items-center gap-1">
                                  <Sparkles className="w-3 h-3 shrink-0" />
                                  <span>
                                    {tier.name} သတ်မှတ်ချက် ({formatMmk(reqMmk)}) ပြည့်မီပြီး ဖြစ်ပါသည်။
                                  </span>
                                </span>
                              ) : (
                                <>
                                  {tier.name} ရရှိရန် Completed Order စုစုပေါင်း{' '}
                                  <span className="font-mono-num font-extrabold text-[var(--ink-main)]">
                                    {formatMmk(remainingForTier)}
                                  </span>{' '}
                                  ထပ်မံဝယ်ယူရန် လိုပါသေးသည်။
                                </>
                              )}
                            </p>
                          </div>

                          {/* Bonus Claim Card ONLY for selected VIP tier */}
                          {bonusMmk > 0 ? (
                            <div className="pt-2 border-t border-[var(--border-soft)] flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[10px] font-bold text-[var(--ink-muted)]">
                                  {tier.name} Welcome Bonus
                                </div>
                                <div className="font-mono-num text-xs font-extrabold text-[var(--theme-accent-text)]">
                                  +{formatMmk(bonusMmk)} Wallet Bonus
                                </div>
                              </div>

                              {isClaimed ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--success-bg)] border border-[var(--border-soft)] text-[var(--success-text)] text-[10px] font-extrabold shrink-0">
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
                                <span className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-soft)] text-[var(--ink-soft)] text-[10px] font-bold shrink-0">
                                  Locked
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="pt-2 border-t border-[var(--border-soft)] text-[11px] text-[var(--ink-muted)]">
                              {tier.name} တွင် Order တိုင်း {Number(tier.discountPercent) || 0}% Discount အလိုအလျောက် ရရှိပါမည်။
                            </div>
                          )}
                        </div>
                      );
                    })()}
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

      {/* Account Settings: Change Password (when signed in) */}
      {user && onChangePassword && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl overflow-hidden shadow-[var(--theme-card-shadow)]">
          <button
            type="button"
            onClick={() => {
              setChangePwdOpen((prev) => !prev);
              setPwdError('');
              setPwdSuccess('');
            }}
            className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--ink-main)]">
                  Change Password (စကားဝှက်ပြောင်းရန်)
                </div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  အကောင့်လုံခြုံရေးအတွက် စကားဝှက်အသစ် ပြောင်းလဲပါ
                </div>
              </div>
            </div>
            <ChevronRight
              className={`w-4 h-4 text-[var(--ink-soft)] shrink-0 transition-transform ${
                changePwdOpen ? 'rotate-90' : ''
              }`}
            />
          </button>

          {changePwdOpen && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (isChangingPwd) return;
                setPwdError('');
                setPwdSuccess('');

                if (!currentPwd) {
                  setPwdError('လက်ရှိ Password ကို ထည့်သွင်းပါ။');
                  return;
                }
                if (newPwd.trim().length < 6) {
                  setPwdError('စကားဝှက်အသစ်သည် အနည်းဆုံး စာလုံး ၆ လုံး ရှိရပါမည်။');
                  return;
                }
                if (newPwd !== confirmPwd) {
                  setPwdError('New Password နှင့် Confirm New Password မတူညီပါ။');
                  return;
                }

                setIsChangingPwd(true);
                try {
                  await onChangePassword({
                    currentPassword: currentPwd,
                    newPassword: newPwd,
                  });
                  setCurrentPwd('');
                  setNewPwd('');
                  setConfirmPwd('');
                  const msg = 'စကားဝှက်အသစ် ပြောင်းလဲသိမ်းဆည်းပြီးပါပြီ။';
                  setPwdSuccess(msg);
                  onNotify(msg, 'success');
                } catch (err) {
                  const msg =
                    err instanceof Error && err.message
                      ? err.message
                      : 'စကားဝှက်ပြောင်းလဲရာတွင် အမှားဖြစ်ပေါ်ပါသည်။';
                  setPwdError(msg);
                  onNotify(msg, 'error');
                } finally {
                  setIsChangingPwd(false);
                }
              }}
              className="p-4 pt-3 border-t border-[var(--border-soft)] bg-[var(--bg-subtle)] space-y-3"
            >
              {pwdError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-medium"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{pwdError}</span>
                </div>
              )}

              {pwdSuccess && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-[#15803d] font-medium"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{pwdSuccess}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="acct-current-password"
                  className="block text-[11px] font-bold text-[var(--ink-muted)] mb-1"
                >
                  Current Password (လက်ရှိ စကားဝှက်)
                </label>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 text-[var(--ink-soft)] absolute left-3" />
                  <input
                    id="acct-current-password"
                    type={showCurrentPwd ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={currentPwd}
                    onChange={(e) => {
                      setCurrentPwd(e.target.value);
                      if (pwdError) setPwdError('');
                    }}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPwd((p) => !p)}
                    aria-label={showCurrentPwd ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
                  >
                    {showCurrentPwd ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="acct-new-password"
                  className="block text-[11px] font-bold text-[var(--ink-muted)] mb-1"
                >
                  New Password (စကားဝှက်အသစ် · အနည်းဆုံး ၆ လုံး)
                </label>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 text-[var(--ink-soft)] absolute left-3" />
                  <input
                    id="acct-new-password"
                    type={showNewPwd ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPwd}
                    onChange={(e) => {
                      setNewPwd(e.target.value);
                      if (pwdError) setPwdError('');
                    }}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPwd((p) => !p)}
                    aria-label={showNewPwd ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
                  >
                    {showNewPwd ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="acct-confirm-password"
                  className="block text-[11px] font-bold text-[var(--ink-muted)] mb-1"
                >
                  Confirm New Password (စကားဝှက်အသစ် ထပ်မံအတည်ပြုပါ)
                </label>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 text-[var(--ink-soft)] absolute left-3" />
                  <input
                    id="acct-confirm-password"
                    type={showConfirmPwd ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPwd}
                    onChange={(e) => {
                      setConfirmPwd(e.target.value);
                      if (pwdError) setPwdError('');
                    }}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPwd((p) => !p)}
                    aria-label={showConfirmPwd ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
                  >
                    {showConfirmPwd ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isChangingPwd}
                className="w-full h-10 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs hover:brightness-95 disabled:opacity-60 cursor-pointer"
              >
                {isChangingPwd ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Updating Password...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Update Password (စကားဝှက်ပြောင်းမည်)</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      )}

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
          const safeHref = resolveChannelHref(ch);
          const isTg = isTelegramChannel(ch);
          if (safeHref) {
            return (
              <a
                key={ch.id}
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="relative z-10 pointer-events-auto cursor-pointer px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl font-extrabold text-xs flex items-center justify-center shrink-0 ${
                      isTg
                        ? 'bg-[#229ED9]/15 text-[#229ED9]'
                        : 'bg-emerald-50 text-[#15803d]'
                    }`}
                  >
                    {isTg ? 'TG' : (ch.label || 'SP').slice(0, 2).toUpperCase()}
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
          className="w-full h-11 rounded-xl bg-[var(--bg-surface)] border border-rose-400/40 text-rose-500 text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-rose-500/10 active:scale-[0.98] transition-all cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Logout (အကောင့်မှထွက်မည်)</span>
        </button>
      )}

      {user && onUpdateAvatar && (
        <AvatarPickerModal
          isOpen={avatarPickerOpen}
          user={user}
          avatarPresets={shopSettings?.avatarPresets}
          onClose={() => setAvatarPickerOpen(false)}
          onSaveAvatar={onUpdateAvatar}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
