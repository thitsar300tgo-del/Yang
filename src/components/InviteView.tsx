import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Gift,
  Link2,
  Loader2,
  LogIn,
  RefreshCw,
  Send,
  Sparkles,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { formatMmk } from '../data/catalog';
import type {
  CustomerReferralStats,
  ReferralRecord,
  ReferralSettings,
  UserAccount,
  WalletHistoryRecord,
} from '../types/store';
import { sanitizeMediaUrl } from '../utils/crypto';
import {
  formatGiftCodeDate,
  normalizeGiftCode,
  validateGiftCodeFormat,
} from '../utils/giftCodes';
import {
  buildReferralLink,
  buildTelegramShareUrl,
  computeReferralStats,
  formatReferralDate,
  generateReferralCode,
  getPerMemberReferralReward,
  getStoredRefCode,
  isReferralClaimable,
  maskReferredFriendName,
  normalizeReferralCode,
} from '../utils/referral';

interface InviteViewProps {
  user: UserAccount | null;
  walletBalance?: number;
  referralCode: string;
  referredBy: string | null;
  settings: ReferralSettings;
  referrals: ReferralRecord[];
  stats: CustomerReferralStats;
  walletHistory?: WalletHistoryRecord[];
  isLoading: boolean;
  referralError?: string | null;
  onRefresh: () => Promise<{ ok: boolean; error?: string; referralCode: string } | void> | void;
  onApplyReferralCode: (code: string) => Promise<{ ok: boolean; error?: string }>;
  onClaimBonuses: (referralId?: string) => Promise<{
    ok: boolean;
    duplicate?: boolean;
    claimedCount?: number;
    claimedAmountMmk?: number;
    walletBalance?: number;
    error?: string;
  }>;
  onRedeemGiftCode: (
    code: string,
    requestId: string,
  ) => Promise<{
    ok: boolean;
    code?: string;
    amountMmk?: number;
    walletBalance?: number;
    duplicate?: boolean;
    errorCode?: string;
    error?: string;
  }>;
  onOpenAuth: () => void;
  onNotify: (message: string, tone?: 'info' | 'success' | 'warn' | 'error') => void;
}

export function InviteView({
  user,
  walletBalance = 0,
  referralCode,
  referredBy,
  settings,
  referrals,
  stats,
  walletHistory = [],
  isLoading,
  referralError = null,
  onRefresh,
  onApplyReferralCode,
  onClaimBonuses,
  onRedeemGiftCode,
  onOpenAuth,
  onNotify,
}: InviteViewProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [applyInput, setApplyInput] = useState('');
  const [applying, setApplying] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimFeedbackError, setClaimFeedbackError] = useState<string | null>(null);
  const [giftCodeInput, setGiftCodeInput] = useState('');
  const [redeemingGiftCode, setRedeemingGiftCode] = useState(false);
  const [giftCodeSuccess, setGiftCodeSuccess] = useState<{
    code: string;
    amountMmk: number;
    walletBalance: number;
  } | null>(null);
  const [giftCodeError, setGiftCodeError] = useState<string | null>(null);
  const applyLockRef = useRef(false);
  const claimLockRef = useRef(false);
  const giftRedeemLockRef = useRef(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);

  const safeBannerUrl = sanitizeMediaUrl(settings.bannerImageUrl);
  useEffect(() => {
    setBannerImgFailed(false);
  }, [safeBannerUrl]);

  const effectiveCode = user
    ? normalizeReferralCode(referralCode) ||
      normalizeReferralCode(user.referralCode) ||
      generateReferralCode(user.userId || user.phone || user.email)
    : '';
  const shareLink = effectiveCode ? buildReferralLink(effectiveCode) : '';

  const perMemberRewardMmk = getPerMemberReferralReward(settings);
  const derivedStats = useMemo(
    () => computeReferralStats(referrals, settings.minOrderAmountMmk),
    [referrals, settings.minOrderAmountMmk],
  );
  // Prefer derived client-matched counts when referrals are loaded, falling back to server stats
  const effectiveStats: CustomerReferralStats =
    referrals.length > 0
      ? derivedStats
      : {
          totalInvited: stats.totalInvited ?? 0,
          claimableCount: stats.claimableCount ?? 0,
          claimableAmountMmk: stats.claimableAmountMmk ?? 0,
          pendingCount: stats.pendingCount ?? 0,
          claimedCount: stats.claimedCount ?? stats.successfulFriends ?? 0,
          successfulFriends: stats.successfulFriends ?? 0,
          totalEarnedMmk: stats.totalEarnedMmk ?? 0,
        };

  const canClaimNow = effectiveStats.claimableCount >= 1 && effectiveStats.claimableAmountMmk > 0;
  const isClaimingAny = claimingId !== null;

  const telegramShareUrl =
    effectiveCode && shareLink
      ? buildTelegramShareUrl(shareLink, effectiveCode, perMemberRewardMmk)
      : '';

  useEffect(() => {
    if (!referredBy) {
      const stored = getStoredRefCode();
      if (stored && stored !== effectiveCode) {
        setApplyInput((prev) => prev || stored);
      }
    }
  }, [referredBy, effectiveCode]);

  const handleRefreshClick = async () => {
    setClaimFeedbackError(null);
    const res = await onRefresh();
    if (res && typeof res === 'object' && 'ok' in res) {
      if (res.ok) {
        onNotify(
          `Referral data ကို Refresh လုပ်ပြီးပါပြီ (${res.referralCode})။`,
          'success',
        );
      } else {
        onNotify(
          res.error
            ? `Server ချိတ်ဆက်မှု အခက်အခဲ: ${res.error} (Fallback code ဖြင့် ဆက်လက်အသုံးပြုနိုင်ပါသည်)`
            : 'Server မှ Referral history ကို ပြန်လည်ရယူ၍မရပါ။',
          'warn',
        );
      }
    }
  };

  const handleCopyText = async (text: string, type: 'code' | 'link') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'code') {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
        onNotify(`မိတ်ဆက်ကုတ် ${text} ကို Copy ကူးပြီးပါပြီ။`, 'success');
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
        onNotify('Invite Link ကို Copy ကူးပြီးပါပြီ။', 'success');
      }
    } catch {
      onNotify('Copy ကူး၍မရပါ။ ကျေးဇူးပြု၍ ကိုယ်တိုင်ရွေးချယ်ကူးယူပါ။', 'warn');
    }
  };

  const handleApplyCode = async () => {
    if (applyLockRef.current || applying) return;
    if (referredBy) {
      onNotify('ဤအကောင့်သည် မိတ်ဆက်ကုတ် တစ်ကြိမ် အသုံးပြုပြီးသား ဖြစ်ပါသည်။', 'warn');
      return;
    }
    const clean = normalizeReferralCode(applyInput);
    if (!clean) {
      onNotify('မိတ်ဆက်ကုတ် ပုံစံ မမှန်ကန်ပါ။ (ဥပမာ: YY-AB12)', 'warn');
      return;
    }
    if (effectiveCode && clean === effectiveCode) {
      onNotify('ကိုယ်တိုင်၏ မိတ်ဆက်ကုတ်ကို ပြန်လည်အသုံးပြု၍ မရပါ။', 'warn');
      return;
    }
    applyLockRef.current = true;
    setApplying(true);
    try {
      const res = await onApplyReferralCode(clean);
      if (res.ok) {
        onNotify(`မိတ်ဆက်ကုတ် ${clean} ကို အောင်မြင်စွာ ချိတ်ဆက်ပြီးပါပြီ။`, 'success');
        setApplyInput('');
      } else {
        onNotify(res.error || 'မိတ်ဆက်ကုတ် အသုံးပြု၍မရပါ။', 'error');
      }
    } finally {
      applyLockRef.current = false;
      setApplying(false);
    }
  };

  const handleClaim = async (referralId?: string) => {
    if (claimLockRef.current || isClaimingAny) return;
    if (!canClaimNow && !referralId) return;

    claimLockRef.current = true;
    setClaimingId(referralId || '__all__');
    setClaimFeedbackError(null);
    try {
      const res = await onClaimBonuses(referralId);
      if (res.ok) {
        const creditedAmt = res.claimedAmountMmk ?? 0;
        const creditedCount = res.claimedCount ?? 1;
        const balText =
          typeof res.walletBalance === 'number'
            ? ` · Wallet: ${formatMmk(res.walletBalance)}`
            : '';
        onNotify(
          `Bonus +${formatMmk(creditedAmt)} (${creditedCount} ${
            creditedCount === 1 ? 'friend' : 'friends'
          }) ကို Wallet ထဲသို့ ချက်ချင်း ထည့်သွင်းပြီးပါပြီ${balText}`,
          'success',
        );
      } else {
        const msg = res.error || 'Bonus ထုတ်ယူ၍မရပါ။ ထပ်မံကြိုးစားပါ။';
        setClaimFeedbackError(msg);
        onNotify(msg, res.duplicate ? 'warn' : 'error');
      }
    } finally {
      claimLockRef.current = false;
      setClaimingId(null);
    }
  };

  const recentGiftCodeHistory = useMemo(
    () =>
      walletHistory
        .filter((h) => h.entryType === 'gift_code_redeem')
        .slice(0, 5),
    [walletHistory],
  );

  const handleRedeemGiftCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    if (giftRedeemLockRef.current || redeemingGiftCode) return;

    setGiftCodeSuccess(null);
    setGiftCodeError(null);

    const check = validateGiftCodeFormat(giftCodeInput);
    if (!check.ok) {
      setGiftCodeError(check.error || 'Gift code ထည့်သွင်းပေးပါ။');
      return;
    }

    const requestId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `gc_${crypto.randomUUID().replace(/-/g, '')}`
        : `gc_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;

    giftRedeemLockRef.current = true;
    setRedeemingGiftCode(true);
    try {
      const res = await onRedeemGiftCode(check.code, requestId);
      if (res.ok) {
        const credited = res.amountMmk ?? 0;
        const newBal =
          typeof res.walletBalance === 'number' ? res.walletBalance : walletBalance;
        setGiftCodeSuccess({
          code: res.code || check.code,
          amountMmk: credited,
          walletBalance: newBal,
        });
        setGiftCodeInput('');
        onNotify(
          `You received ${formatMmk(credited)}! (${res.code || check.code}) Wallet ထဲသို့ ထည့်သွင်းပြီးပါပြီ။`,
          'success',
        );
      } else {
        const msg = res.error || 'Gift code ထုတ်ယူ၍မရပါ။ ထပ်မံကြိုးစားပါ။';
        setGiftCodeError(msg);
        onNotify(msg, res.errorCode === 'RATE_LIMITED' ? 'warn' : 'error');
      }
    } finally {
      giftRedeemLockRef.current = false;
      setRedeemingGiftCode(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Hero Banner with optional Admin Background Image */}
      <section className="relative overflow-hidden rounded-2xl border border-amber-400/25 bg-gradient-to-br from-[#2d1359] via-[#1c0f38] to-[#130b26] p-5 shadow-[0_12px_36px_rgba(32,12,72,0.45)]">
        {safeBannerUrl && !bannerImgFailed ? (
          <>
            <img
              src={safeBannerUrl}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={() => setBannerImgFailed(true)}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#190a32]/90 via-[#1b0e36]/78 to-[#0f0820]/90 backdrop-blur-[1px]" />
          </>
        ) : (
          <>
            <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-amber-400/15 blur-2xl" />
            <div className="pointer-events-none absolute -bottom-12 -left-10 h-36 w-36 rounded-full bg-purple-500/25 blur-2xl" />
          </>
        )}

        <div className="relative flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/35 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-amber-200 backdrop-blur-xs">
              <Sparkles className="h-3 w-3" />
              Instant Per-Friend Bonus
            </span>
            <h1 className="text-[18px] sm:text-[20px] font-extrabold leading-snug text-white drop-shadow-xs">
              သူငယ်ချင်း ၁ ယောက် = +{formatMmk(perMemberRewardMmk)} ချက်ချင်း Claim နိုင်သည်
            </h1>
            <p className="text-[12px] leading-relaxed text-purple-100/90 drop-shadow-xs">
              သူငယ်ချင်းတစ်ယောက် ပထမဆုံး{' '}
              <span className="font-bold text-amber-200 font-mono-num">
                {formatMmk(settings.minOrderAmountMmk)}
              </span>{' '}
              နှင့်အထက် ဝယ်ယူ / Recharge လုပ်ပြီးတာနဲ့{' '}
              <span className="font-bold text-amber-300 font-mono-num">
                +{formatMmk(perMemberRewardMmk)}
              </span>{' '}
              ကို ချက်ချင်း Claim နိုင်ပါသည်။ (စောင့်ဆိုင်းရန် မလိုပါ — 1 friend = instant claim)
            </p>
          </div>

          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-300/35 bg-gradient-to-br from-amber-300/25 to-purple-500/35 text-amber-200 shadow-inner backdrop-blur-xs">
            <Gift className="h-6 w-6" />
          </div>
        </div>

        {!settings.enabled && (
          <div className="relative mt-3 rounded-xl border border-amber-400/30 bg-amber-500/20 px-3 py-2 text-[11px] font-medium text-amber-100 backdrop-blur-xs">
            Referral Bonus အစီအစဉ်ကို ယာယီပိတ်ထားပါသည်။
          </div>
        )}
      </section>

      {/* Redeem Gift Code Card (visible to both logged-out and logged-in users) */}
      <section className="rounded-2xl border border-amber-400/30 bg-[var(--bg-surface)]/95 p-4 backdrop-blur-md shadow-[0_6px_22px_rgba(245,158,11,0.08)] space-y-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/35 bg-gradient-to-br from-amber-400/20 to-purple-500/20 text-amber-300">
            <Gift className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[14px] font-extrabold text-[var(--ink-main)]">
              Redeem Gift Code
            </h2>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--ink-muted)]">
              Gift code ရှိပါက ထည့်သွင်းပြီး MMK Wallet ထဲသို့ ချက်ချင်း ထည့်နိုင်ပါသည်။
            </p>
          </div>
        </div>

        {!user ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--border-soft)] bg-black/15 px-3 py-2.5">
            <p className="text-[11px] text-[var(--ink-muted)]">
              Gift code ထုတ်ယူရန် အကောင့်အရင် ဝင်ရောက်ပေးပါ။
            </p>
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-400 px-4 text-xs font-extrabold text-[#1c102e] shadow-sm transition-all hover:brightness-105 active:scale-[0.98] cursor-pointer"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Login ဝင်မည်</span>
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleRedeemGiftCode(e)} className="space-y-2.5">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={giftCodeInput}
                onChange={(e) => {
                  setGiftCodeInput(normalizeGiftCode(e.target.value));
                  if (giftCodeError) setGiftCodeError(null);
                  if (giftCodeSuccess) setGiftCodeSuccess(null);
                }}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData('text');
                  if (typeof pasted === 'string') {
                    e.preventDefault();
                    setGiftCodeInput(normalizeGiftCode(pasted));
                    if (giftCodeError) setGiftCodeError(null);
                    if (giftCodeSuccess) setGiftCodeSuccess(null);
                  }
                }}
                placeholder="ENTER CODE"
                maxLength={32}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                disabled={redeemingGiftCode}
                aria-label="Gift code"
                className="flex-1 min-h-[44px] rounded-xl border border-[var(--border-soft)] bg-black/20 px-3.5 font-mono text-sm font-bold tracking-widest uppercase text-[var(--ink-main)] placeholder:text-[var(--ink-muted)]/60 focus:border-amber-400/60 focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={redeemingGiftCode || giftCodeInput.trim().length === 0}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-400 px-5 text-xs font-extrabold text-[#1c102e] shadow-sm transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {redeemingGiftCode ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Checking...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Redeem</span>
                  </>
                )}
              </button>
            </div>

            {giftCodeSuccess && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2.5 text-[11px] text-emerald-100">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-300" />
                <div className="space-y-0.5">
                  <div className="font-bold text-emerald-200">
                    You received +{formatMmk(giftCodeSuccess.amountMmk)}! (Wallet ထဲသို့ ထည့်သွင်းပြီးပါပြီ)
                  </div>
                  <div className="text-emerald-100/90 font-mono-num">
                    Code: {giftCodeSuccess.code} · Updated Wallet:{' '}
                    {formatMmk(giftCodeSuccess.walletBalance)}
                  </div>
                </div>
              </div>
            )}

            {giftCodeError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2.5 text-[11px] font-medium text-rose-100">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-300" />
                <span>{giftCodeError}</span>
              </div>
            )}

            {recentGiftCodeHistory.length > 0 && (
              <div className="rounded-xl border border-[var(--border-soft)] bg-black/15 px-3 py-2 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                  Recent Gift Codes
                </div>
                {recentGiftCodeHistory.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="truncate text-[var(--ink-main)] font-medium">
                      {h.description || 'Gift Code Redeemed'}
                    </span>
                    <span className="shrink-0 font-mono-num font-bold text-emerald-300">
                      +{formatMmk(h.amountMmk)}
                      <span className="ml-1.5 text-[10px] font-normal text-[var(--ink-muted)]">
                        {formatGiftCodeDate(h.createdAt)}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </form>
        )}
      </section>

      {!user ? (
        <section className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 p-5 text-center backdrop-blur-md">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-purple-400/30 bg-purple-500/15 text-amber-300">
            <Users className="h-6 w-6" />
          </div>
          <h2 className="text-sm font-bold text-[var(--ink-main)]">
            သင့်ကိုယ်ပိုင် Invite Code ကို ရယူရန် Login ဝင်ပါ
          </h2>
          <p className="mt-1 text-[12px] text-[var(--ink-muted)]">
            အကောင့်ဝင်ပြီးသည်နှင့် သူငယ်ချင်း ၁ ယောက် = +{formatMmk(perMemberRewardMmk)} ချက်ချင်း Claim နိုင်သော YY-XXXX ကုတ် ရရှိပါမည်။
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-4 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-400 px-5 text-xs font-extrabold text-[#1c102e] shadow-md transition-all hover:brightness-105 active:scale-[0.98] cursor-pointer"
          >
            <LogIn className="h-4 w-4" />
            <span>Login / အကောင့်ဖွင့်မည်</span>
          </button>
        </section>
      ) : (
        <>
          {/* Instant Claim Bonus Card */}
          <section
            className={`rounded-2xl border p-4 backdrop-blur-md space-y-3 transition-colors ${
              canClaimNow
                ? 'border-amber-400/50 bg-gradient-to-br from-amber-500/15 via-[var(--bg-surface)]/95 to-purple-950/50 shadow-[0_8px_28px_rgba(245,158,11,0.16)]'
                : 'border-[var(--border-soft)] bg-[var(--bg-surface)]/95'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Instant Bonus Claim</span>
                </div>
                <div className="font-mono-num text-[22px] font-extrabold text-amber-300">
                  +{formatMmk(effectiveStats.claimableAmountMmk)}
                </div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  {canClaimNow ? (
                    <>
                      <span className="font-bold text-emerald-300 font-mono-num">
                        {effectiveStats.claimableCount}
                      </span>{' '}
                      {effectiveStats.claimableCount === 1 ? 'friend' : 'friends'} ready to claim now ·
                      Current wallet:{' '}
                      <span className="font-semibold text-[var(--ink-main)] font-mono-num">
                        {formatMmk(walletBalance)}
                      </span>
                    </>
                  ) : (
                    <>
                      သူငယ်ချင်း ၁ ယောက် {formatMmk(settings.minOrderAmountMmk)} အထက် Order / Recharge ပြီးတာနဲ့{' '}
                      <span className="font-semibold text-amber-200 font-mono-num">
                        +{formatMmk(perMemberRewardMmk)}
                      </span>{' '}
                      ကို ချက်ချင်း Claim နိုင်ပါမည်။
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleClaim()}
                disabled={!canClaimNow || isClaimingAny}
                className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-5 text-xs font-extrabold transition-all active:scale-[0.98] ${
                  canClaimNow && !isClaimingAny
                    ? 'bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-400 text-[#1c102e] shadow-md hover:brightness-105 cursor-pointer'
                    : 'border border-[var(--border-soft)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] opacity-60 cursor-not-allowed'
                }`}
              >
                {claimingId === '__all__' ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Claiming...</span>
                  </>
                ) : (
                  <>
                    <Gift className="h-4 w-4" />
                    <span>
                      {canClaimNow
                        ? `Claim +${formatMmk(effectiveStats.claimableAmountMmk)}`
                        : 'Claim Bonus (0)'}
                    </span>
                  </>
                )}
              </button>
            </div>

            {claimFeedbackError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-400/35 bg-red-500/12 px-3 py-2 text-[11px] text-red-200">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-300" />
                <span className="leading-snug">{claimFeedbackError}</span>
              </div>
            )}
          </section>

          {/* 4 Clear Stats Cards */}
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 p-3 text-center backdrop-blur-md">
              <div className="mx-auto mb-1.5 flex h-8 w-8 items-center justify-center rounded-xl bg-purple-500/15 text-purple-300">
                <UserPlus className="h-4 w-4" />
              </div>
              <div className="font-mono-num text-[17px] font-extrabold text-[var(--ink-main)]">
                {effectiveStats.totalInvited}
              </div>
              <div className="text-[10px] font-semibold text-[var(--ink-muted)] leading-tight">
                Total Friends
              </div>
            </div>

            <div className="rounded-2xl border border-amber-400/35 bg-[var(--bg-surface)]/95 p-3 text-center backdrop-blur-md">
              <div className="mx-auto mb-1.5 flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
                <Gift className="h-4 w-4" />
              </div>
              <div className="font-mono-num text-[17px] font-extrabold text-amber-300">
                {effectiveStats.claimableCount}
              </div>
              <div className="text-[10px] font-semibold text-amber-200/90 leading-tight truncate">
                Claimable ({effectiveStats.claimableAmountMmk.toLocaleString('en-US')})
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-400/25 bg-[var(--bg-surface)]/95 p-3 text-center backdrop-blur-md">
              <div className="mx-auto mb-1.5 flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                <Wallet className="h-4 w-4" />
              </div>
              <div className="font-mono-num text-[17px] font-extrabold text-emerald-300">
                {effectiveStats.claimedCount}
              </div>
              <div className="text-[10px] font-semibold text-[var(--ink-muted)] leading-tight truncate">
                Claimed ({effectiveStats.totalEarnedMmk.toLocaleString('en-US')})
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 p-3 text-center backdrop-blur-md">
              <div className="mx-auto mb-1.5 flex h-8 w-8 items-center justify-center rounded-xl bg-slate-500/15 text-slate-300">
                <Clock className="h-4 w-4" />
              </div>
              <div className="font-mono-num text-[17px] font-extrabold text-[var(--ink-main)]">
                {effectiveStats.pendingCount}
              </div>
              <div className="text-[10px] font-semibold text-[var(--ink-muted)] leading-tight">
                Pending
              </div>
            </div>
          </section>

          {/* Unique Referral Code Card */}
          <section className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 p-4 backdrop-blur-md space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                Your Referral Code
              </span>
              <button
                type="button"
                onClick={() => void handleRefreshClick()}
                disabled={isLoading}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-main)] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`} />
                <span>{isLoading ? 'Syncing...' : 'Refresh'}</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 rounded-xl border border-amber-400/30 bg-gradient-to-r from-purple-950/60 to-[#1f1238]/70 px-4 py-3">
              <div className="min-w-0">
                <div className="font-mono-num text-[22px] font-extrabold tracking-[0.14em] text-amber-300">
                  {effectiveCode}
                </div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  သူငယ်ချင်း အကောင့်ဖွင့်ချိန် ဤကုတ်ကို ထည့်သွင်းခိုင်းပါ
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyText(effectiveCode, 'code')}
                className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 px-4 text-xs font-extrabold text-[#1c102e] shadow-sm transition-all hover:brightness-105 active:scale-[0.98] cursor-pointer"
              >
                {copiedCode ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
              </button>
            </div>

            {referralError && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span className="leading-snug">
                  Server history sync: {referralError}. သင့် Invite Code နှင့် Link ကို ပုံမှန်အတိုင်း အသုံးပြုနိုင်ပါသည်။
                </span>
              </div>
            )}
          </section>

          {/* Shareable Link Card */}
          <section className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 p-4 backdrop-blur-md space-y-3">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              <Link2 className="h-3.5 w-3.5 text-amber-300" />
              <span>Shareable Referral Link</span>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-2.5">
              <span className="min-w-0 flex-1 truncate font-mono-num text-[12px] text-[var(--ink-main)]">
                {shareLink}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handleCopyText(shareLink, 'link')}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-purple-400/35 bg-purple-500/15 px-3 text-xs font-bold text-[var(--ink-main)] transition-all hover:bg-purple-500/25 active:scale-[0.98] cursor-pointer"
              >
                {copiedLink ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-4 w-4" />}
                <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
              </button>
              <a
                href={telegramShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="relative z-10 pointer-events-auto cursor-pointer inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#229ED9] to-[#1d89c0] px-3 text-xs font-bold text-white shadow-sm transition-all hover:brightness-110 active:scale-[0.98]"
              >
                <Send className="h-3.5 w-3.5" />
                <span className="whitespace-nowrap">Share to Telegram</span>
              </a>
            </div>
          </section>

          {/* Optional Apply Friend's Code (only if not yet referred) */}
          {!referredBy ? (
            <section className="rounded-2xl border border-purple-400/25 bg-[var(--bg-surface)]/95 p-4 backdrop-blur-md space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--ink-main)]">
                  သူငယ်ချင်း၏ မိတ်ဆက်ကုတ် ရှိပါသလား?
                </span>
                <span className="text-[10px] text-[var(--ink-muted)]">Optional</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={applyInput}
                  onChange={(e) => setApplyInput(e.target.value.toUpperCase())}
                  placeholder="YY-XXXX"
                  maxLength={12}
                  className="min-h-[42px] flex-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 font-mono-num text-xs font-bold uppercase tracking-wider text-[var(--ink-main)] outline-none focus:border-amber-400/60"
                />
                <button
                  type="button"
                  onClick={() => void handleApplyCode()}
                  disabled={applying || !applyInput.trim()}
                  className="min-h-[42px] shrink-0 rounded-xl border border-amber-400/35 bg-amber-400/15 px-4 text-xs font-bold text-amber-200 transition-all hover:bg-amber-400/25 cursor-pointer disabled:opacity-45"
                >
                  {applying ? 'Applying...' : 'Apply'}
                </button>
              </div>
            </section>
          ) : (
            <div className="flex items-center justify-between rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2.5 text-[11px] text-emerald-200">
              <span>မိတ်ဆက်ကုတ် ချိတ်ဆက်ပြီးပါပြီ</span>
              <span className="font-mono-num font-bold text-emerald-300">{referredBy}</span>
            </div>
          )}

          {/* 3-Step Instant Claim Guide */}
          <section className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 p-4 backdrop-blur-md space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-[var(--ink-main)]">
                အလုပ်လုပ်ပုံ (၃ ဆင့်)
              </h2>
              <span className="font-mono-num text-[11px] font-bold text-amber-300">
                +{formatMmk(perMemberRewardMmk)} / friend
              </span>
            </div>
            <div className="space-y-2.5">
              {[
                {
                  step: '1',
                  title: 'သင့် Invite Code သို့မဟုတ် Link ကို မျှဝေပါ',
                  desc: 'Telegram၊ Messenger သို့မဟုတ် Viber မှတဆင့် သူငယ်ချင်းများထံ ပေးပို့လိုက်ပါ။',
                },
                {
                  step: '2',
                  title: 'သူငယ်ချင်းက အကောင့်ဖွင့်ပြီး ပထမဆုံး ဝယ်ယူ/Recharge လုပ်ပါ',
                  desc: `အနည်းဆုံး ${formatMmk(settings.minOrderAmountMmk)} အထက် အတည်ပြုပြီးသား Order သို့မဟုတ် Recharge ဖြစ်ရပါမည်။`,
                },
                {
                  step: '3',
                  title: `1 friend = +${formatMmk(perMemberRewardMmk)} ချက်ချင်း Claim ပါ`,
                  desc: 'စောင့်ဆိုင်းရန် မလိုပါ — အထက်ပါ Claim Bonus ခလုတ်ကို နှိပ်သည်နှင့် Wallet ထဲသို့ ချက်ချင်း ဝင်ပါမည်။',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="flex items-start gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/70 p-3"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-amber-500 font-mono-num text-[11px] font-extrabold text-[#1b0f30]">
                    {item.step}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12px] font-bold text-[var(--ink-main)]">
                      {item.title}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-relaxed text-[var(--ink-muted)]">
                      {item.desc}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Referred Friends History */}
          <section className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 p-4 backdrop-blur-md space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-[var(--ink-main)]">
                Referred Friends
              </h2>
              <span className="font-mono-num text-[11px] font-semibold text-[var(--ink-muted)]">
                {referrals.length} {referrals.length === 1 ? 'friend' : 'friends'}
              </span>
            </div>

            {referrals.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-soft)] bg-[var(--bg-subtle)]/40 px-4 py-6 text-center">
                <Users className="mx-auto mb-2 h-6 w-6 text-[var(--ink-muted)] opacity-70" />
                <p className="text-[12px] font-semibold text-[var(--ink-main)]">
                  ဖိတ်ခေါ်ထားသော သူငယ်ချင်း မရှိသေးပါ
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                  သင့် Invite Link ကို မျှဝေပြီး သူငယ်ချင်း ၁ ယောက်ချင်းစီအတွက် Bonus ချက်ချင်း ရယူလိုက်ပါ။
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {referrals.map((rec) => {
                  const isClaimed = rec.status === 'credited';
                  const isClaimable = isReferralClaimable(rec, settings.minOrderAmountMmk);
                  const isClaimingThis = claimingId === rec.id;
                  return (
                    <div
                      key={rec.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                        isClaimable
                          ? 'border-amber-400/40 bg-amber-400/10'
                          : 'border-[var(--border-soft)] bg-[var(--bg-subtle)]/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[12px] font-bold text-[var(--ink-main)]">
                          {maskReferredFriendName(rec.referredUserName, rec.referredUserPhone)}
                        </div>
                        <div className="mt-0.5 text-[10px] text-[var(--ink-muted)]">
                          {formatReferralDate(rec.createdAt)}
                          {isClaimable && rec.qualifyingRef
                            ? ` · Qualified (${rec.qualifyingRef})`
                            : !isClaimed
                              ? ` · Waiting for ${formatMmk(settings.minOrderAmountMmk)}+`
                              : ''}
                        </div>
                      </div>
                      {isClaimed ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 font-mono-num text-[10px] font-bold text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>Claimed +{rec.rewardAmount.toLocaleString('en-US')} MMK</span>
                        </span>
                      ) : isClaimable ? (
                        <button
                          type="button"
                          onClick={() => void handleClaim(rec.id)}
                          disabled={isClaimingAny}
                          className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-gradient-to-r from-amber-400 to-yellow-400 px-3 font-mono-num text-[10px] font-extrabold text-[#1c102e] shadow-sm transition-all hover:brightness-105 active:scale-[0.98] cursor-pointer disabled:opacity-60"
                        >
                          {isClaimingThis ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Gift className="h-3 w-3" />
                          )}
                          <span>Claim +{rec.rewardAmount.toLocaleString('en-US')}</span>
                        </button>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono-num text-[10px] font-bold text-[var(--ink-muted)]">
                          <Clock className="h-3 w-3" />
                          <span>Pending</span>
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
