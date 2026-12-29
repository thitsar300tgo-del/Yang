import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Gift,
  Link2,
  LogIn,
  RefreshCw,
  Send,
  Sparkles,
  Trophy,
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
} from '../types/store';
import { sanitizeMediaUrl } from '../utils/crypto';
import {
  buildReferralLink,
  buildTelegramShareUrl,
  formatReferralDate,
  generateReferralCode,
  getReferralMilestoneProgress,
  getStoredRefCode,
  maskReferredFriendName,
  normalizeReferralCode,
} from '../utils/referral';

interface InviteViewProps {
  user: UserAccount | null;
  referralCode: string;
  referredBy: string | null;
  settings: ReferralSettings;
  referrals: ReferralRecord[];
  stats: CustomerReferralStats;
  isLoading: boolean;
  referralError?: string | null;
  onRefresh: () => Promise<{ ok: boolean; error?: string; referralCode: string } | void> | void;
  onApplyReferralCode: (code: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenAuth: () => void;
  onNotify: (message: string, tone?: 'info' | 'success' | 'warn' | 'error') => void;
}

export function InviteView({
  user,
  referralCode,
  referredBy,
  settings,
  referrals,
  stats,
  isLoading,
  referralError = null,
  onRefresh,
  onApplyReferralCode,
  onOpenAuth,
  onNotify,
}: InviteViewProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [applyInput, setApplyInput] = useState('');
  const [applying, setApplying] = useState(false);
  const applyLockRef = useRef(false);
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

  const milestone = getReferralMilestoneProgress(settings, stats.successfulFriends);
  const highestTierReward =
    milestone.tiers[milestone.tiers.length - 1]?.rewardAmountMmk ??
    settings.rewardAmountMmk ??
    0;
  const telegramShareUrl =
    effectiveCode && shareLink
      ? buildTelegramShareUrl(shareLink, effectiveCode, highestTierReward)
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
              သူငယ်ချင်း မိတ်ဆက်ကုတ်
            </span>
            <h1 className="text-[18px] sm:text-[20px] font-extrabold leading-snug text-white drop-shadow-xs">
              သူငယ်ချင်း မိတ်ဆက်ပြီး Bonus ယူပါ
            </h1>
            <p className="text-[12px] leading-relaxed text-purple-100/90 drop-shadow-xs">
              သူငယ်ချင်းတစ်ယောက် ပထမဆုံး{' '}
              <span className="font-bold text-amber-200 font-mono-num">
                {formatMmk(settings.minOrderAmountMmk)}
              </span>{' '}
              နှင့်အထက် ဝယ်ယူ / Recharge လုပ်ပြီးတာနဲ့ အဆင့်လိုက် Bonus{' '}
              <span className="font-bold text-amber-300 font-mono-num">
                +{formatMmk(highestTierReward)}
              </span>{' '}
              အထိ Wallet ထဲသို့ အလိုအလျောက် ထည့်သွင်းပေးပါမည်။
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

      {!user ? (
        <section className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 p-5 text-center backdrop-blur-md">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-purple-400/30 bg-purple-500/15 text-amber-300">
            <Users className="h-6 w-6" />
          </div>
          <h2 className="text-sm font-bold text-[var(--ink-main)]">
            သင့်ကိုယ်ပိုင် Invite Code ကို ရယူရန် Login ဝင်ပါ
          </h2>
          <p className="mt-1 text-[12px] text-[var(--ink-muted)]">
            အကောင့်ဝင်ပြီးသည်နှင့် သူငယ်ချင်းများကို ဖိတ်ခေါ်ရန် YY-XXXX ကုတ်နှင့် Share Link ရရှိပါမည်။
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

          {/* 3 Compact Stats Cards */}
          <section className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 p-3 text-center backdrop-blur-md">
              <div className="mx-auto mb-1.5 flex h-8 w-8 items-center justify-center rounded-xl bg-purple-500/15 text-purple-300">
                <UserPlus className="h-4 w-4" />
              </div>
              <div className="font-mono-num text-[17px] font-extrabold text-[var(--ink-main)]">
                {stats.totalInvited}
              </div>
              <div className="text-[10px] font-semibold text-[var(--ink-muted)] leading-tight">
                Total Invited
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 p-3 text-center backdrop-blur-md">
              <div className="mx-auto mb-1.5 flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
              </div>
              <div className="font-mono-num text-[17px] font-extrabold text-emerald-300">
                {stats.successfulFriends}
              </div>
              <div className="text-[10px] font-semibold text-[var(--ink-muted)] leading-tight">
                Successful Friends
              </div>
            </div>

            <div className="rounded-2xl border border-amber-400/25 bg-[var(--bg-surface)]/95 p-3 text-center backdrop-blur-md">
              <div className="mx-auto mb-1.5 flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
                <Wallet className="h-4 w-4" />
              </div>
              <div className="font-mono-num text-[14px] sm:text-[16px] font-extrabold text-amber-300 truncate">
                {stats.totalEarnedMmk.toLocaleString('en-US')}
              </div>
              <div className="text-[10px] font-semibold text-[var(--ink-muted)] leading-tight">
                Earned (MMK)
              </div>
            </div>
          </section>

          {/* Compact Milestone Progress Bar & Tier List */}
          <section className="rounded-2xl border border-amber-400/20 bg-[var(--bg-surface)]/95 p-4 backdrop-blur-md space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink-main)]">
                <Trophy className="h-4 w-4 text-amber-300" />
                <span>Bonus Milestones (အဆင့်လိုက် ဆုကြေးများ)</span>
              </div>
              <span className="font-mono-num text-[11px] font-bold text-amber-300">
                {milestone.currentCount}/{milestone.maxTarget} Friends
              </span>
            </div>

            {/* Progress Track */}
            <div className="space-y-1.5">
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)] border border-[var(--border-soft)]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-purple-500 via-amber-400 to-yellow-300 transition-all duration-500"
                  style={{ width: `${milestone.progressPercent}%` }}
                />
              </div>
              <div className="text-[11px] text-[var(--ink-muted)]">
                {milestone.nextTier ? (
                  <>
                    နောက်ထပ်{' '}
                    <span className="font-bold text-amber-300 font-mono-num">
                      {milestone.remainingFriends}
                    </span>{' '}
                    ဦး ထပ်မံအောင်မြင်ပါက{' '}
                    <span className="font-bold text-amber-200 font-mono-num">
                      +{formatMmk(milestone.nextTier.rewardAmountMmk)}
                    </span>{' '}
                    Bonus ရရှိမည်။
                  </>
                ) : (
                  <span className="font-semibold text-emerald-300">
                    အမြင့်ဆုံး Milestone အဆင့်သို့ ရောက်ရှိပြီးပါပြီ! 🎉
                  </span>
                )}
              </div>
            </div>

            {/* Tier Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {milestone.tiers.map((tier) => {
                const reached = milestone.currentCount >= tier.requiredFriends;
                const isNext = milestone.nextTier?.id === tier.id;
                return (
                  <div
                    key={tier.id}
                    className={`rounded-xl border px-3 py-2.5 transition-colors ${
                      reached
                        ? 'border-emerald-400/40 bg-emerald-500/12'
                        : isNext
                          ? 'border-amber-400/45 bg-amber-400/10'
                          : 'border-[var(--border-soft)] bg-[var(--bg-subtle)]/65'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-[var(--ink-muted)]">
                        {tier.requiredFriends} {tier.requiredFriends === 1 ? 'Friend' : 'Friends'}
                      </span>
                      {reached ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                      ) : isNext ? (
                        <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                      ) : null}
                    </div>
                    <div
                      className={`mt-1 font-mono-num text-[13px] font-extrabold ${
                        reached
                          ? 'text-emerald-300'
                          : isNext
                            ? 'text-amber-300'
                            : 'text-[var(--ink-main)]'
                      }`}
                    >
                      +{formatMmk(tier.rewardAmountMmk)}
                    </div>
                  </div>
                );
              })}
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

          {/* 3-Step Burmese Guide */}
          <section className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 p-4 backdrop-blur-md space-y-3">
            <h2 className="text-xs font-bold text-[var(--ink-main)]">
              အလုပ်လုပ်ပုံ (၃ ဆင့်)
            </h2>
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
                  title: `Wallet ထဲသို့ အဆင့်လိုက် Bonus (+${formatMmk(highestTierReward)} အထိ) ရယူပါ`,
                  desc: 'Order / Recharge အတည်ပြုပြီးတာနဲ့ သင့် Wallet ထဲသို့ အလိုအလျောက် ထည့်သွင်းပေးပါမည်။',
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

          {/* Recent Referral History */}
          <section className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/95 p-4 backdrop-blur-md space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-[var(--ink-main)]">
                Recent Referral History
              </h2>
              <span className="font-mono-num text-[11px] font-semibold text-[var(--ink-muted)]">
                {referrals.length} items
              </span>
            </div>

            {referrals.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-soft)] bg-[var(--bg-subtle)]/40 px-4 py-6 text-center">
                <Users className="mx-auto mb-2 h-6 w-6 text-[var(--ink-muted)] opacity-70" />
                <p className="text-[12px] font-semibold text-[var(--ink-main)]">
                  ဖိတ်ခေါ်ထားသော သူငယ်ချင်း မရှိသေးပါ
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                  သင့် Invite Link ကို မျှဝေပြီး Bonus စတင်ရယူလိုက်ပါ။
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {referrals.map((rec) => {
                  const isCredited = rec.status === 'credited';
                  return (
                    <div
                      key={rec.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/70 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[12px] font-bold text-[var(--ink-main)]">
                          {maskReferredFriendName(rec.referredUserName, rec.referredUserPhone)}
                        </div>
                        <div className="mt-0.5 text-[10px] text-[var(--ink-muted)]">
                          {formatReferralDate(rec.createdAt)}
                        </div>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 font-mono-num text-[10px] font-bold ${
                          isCredited
                            ? 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                            : 'border border-amber-400/30 bg-amber-500/15 text-amber-200'
                        }`}
                      >
                        {isCredited ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Credited +{rec.rewardAmount.toLocaleString('en-US')} MMK</span>
                          </>
                        ) : (
                          <>
                            <Clock className="h-3 w-3" />
                            <span>Pending</span>
                          </>
                        )}
                      </span>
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
