import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Gift,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import { formatMmk } from '../data/catalog';
import {
  dataUrlToBlob,
  isSupabaseConfigured,
  uploadReceiptToStorage,
} from '../lib/supabaseClient';
import type {
  ReferralRecord,
  ReferralSettings,
  ReferralTier,
  TopReferrerSummary,
} from '../types/store';
import { sanitizeMediaUrl } from '../utils/crypto';
import { compressImageToDataUrl } from '../utils/imageHelper';
import {
  DEFAULT_REFERRAL_SETTINGS,
  DEFAULT_REFERRAL_TIERS,
  formatReferralDate,
  sanitizeReferralSettings,
  sanitizeReferralTiers,
} from '../utils/referral';

interface AdminReferralManagerPanelProps {
  settings?: ReferralSettings;
  referrals: ReferralRecord[];
  topReferrers: TopReferrerSummary[];
  onSaveSettings: (next: ReferralSettings) => Promise<{ ok: boolean; error?: string }>;
  onRefresh: () => Promise<boolean> | Promise<void> | void;
  onNotify: (message: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

export function AdminReferralManagerPanel({
  settings,
  referrals,
  topReferrers,
  onSaveSettings,
  onRefresh,
  onNotify,
}: AdminReferralManagerPanelProps) {
  const [enabled, setEnabled] = useState(settings?.enabled ?? DEFAULT_REFERRAL_SETTINGS.enabled);
  const [minOrderAmount, setMinOrderAmount] = useState(
    String(settings?.minOrderAmountMmk ?? DEFAULT_REFERRAL_SETTINGS.minOrderAmountMmk),
  );
  const [tiers, setTiers] = useState<ReferralTier[]>(() =>
    sanitizeReferralTiers(settings?.tiers, settings?.rewardAmountMmk),
  );
  const [bannerImageUrl, setBannerImageUrl] = useState<string>(settings?.bannerImageUrl || '');
  const [bannerPreviewFailed, setBannerPreviewFailed] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settings) {
      setEnabled(settings.enabled !== false);
      setMinOrderAmount(String(settings.minOrderAmountMmk));
      setTiers(sanitizeReferralTiers(settings.tiers, settings.rewardAmountMmk));
      setBannerImageUrl(settings.bannerImageUrl || '');
      setBannerPreviewFailed(false);
    }
  }, [
    settings?.enabled,
    settings?.minOrderAmountMmk,
    settings?.rewardAmountMmk,
    settings?.bannerImageUrl,
    settings?.tiers,
  ]);

  const creditedCount = referrals.filter((r) => r.status === 'credited').length;
  const totalPaidMmk = referrals
    .filter((r) => r.status === 'credited')
    .reduce((sum, r) => sum + (Number(r.rewardAmount) || 0), 0);

  const safeBannerPreview = sanitizeMediaUrl(bannerImageUrl.trim() || undefined);

  const handleAddTier = () => {
    const sorted = [...tiers].sort((a, b) => a.requiredFriends - b.requiredFriends);
    const last = sorted[sorted.length - 1];
    const nextFriends = (last?.requiredFriends ?? 0) + 1;
    const nextReward = (last?.rewardAmountMmk ?? 500) + 500;
    setTiers((prev) => [
      ...prev,
      {
        id: `tier-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        requiredFriends: nextFriends,
        rewardAmountMmk: nextReward,
      },
    ]);
  };

  const handleUpdateTier = (
    id: string,
    field: 'requiredFriends' | 'rewardAmountMmk',
    rawValue: string,
  ) => {
    const num = Math.max(0, Math.round(Number(rawValue) || 0));
    setTiers((prev) =>
      prev.map((tier) =>
        tier.id === id
          ? {
              ...tier,
              [field]: field === 'requiredFriends' ? Math.max(1, num) : num,
            }
          : tier,
      ),
    );
  };

  const handleDeleteTier = (id: string) => {
    if (tiers.length <= 1) {
      onNotify('အနည်းဆုံး Reward Tier ၁ ခု ရှိရပါမည်။', 'warn');
      return;
    }
    setTiers((prev) => prev.filter((t) => t.id !== id));
  };

  const handleResetTiers = () => {
    setTiers(DEFAULT_REFERRAL_TIERS.map((t) => ({ ...t })));
    onNotify('Default Tiers (1 / 2 / 3 friends) သို့ ပြန်လည်သတ်မှတ်ပြီးပါပြီ။', 'info');
  };

  const handleUploadBanner = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      onNotify('Image ဖိုင် (PNG / JPG / WebP) သာ ရွေးချယ်ပါ။', 'warn');
      return;
    }
    setUploadingBanner(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 960);
      let finalUrl = dataUrl;
      if (isSupabaseConfigured) {
        try {
          const blob = await dataUrlToBlob(dataUrl);
          const uploaded = await uploadReceiptToStorage(blob, {
            folder: 'banners',
            fileName: file.name,
          });
          finalUrl = uploaded.publicUrl;
        } catch {
          // Graceful fallback to compressed data URL
        }
      }
      setBannerImageUrl(finalUrl);
      setBannerPreviewFailed(false);
      onNotify('Banner ပုံ Upload တင်ပြီးပါပြီ။ Save Referral Settings နှိပ်ပါ။', 'success');
    } catch {
      onNotify('Banner ပုံ Upload တင်ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။', 'error');
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleSave = async () => {
    const cleanTiers = sanitizeReferralTiers(tiers);
    const clean = sanitizeReferralSettings({
      enabled,
      rewardAmountMmk: cleanTiers[0]?.rewardAmountMmk ?? DEFAULT_REFERRAL_SETTINGS.rewardAmountMmk,
      minOrderAmountMmk: Number(minOrderAmount),
      tiers: cleanTiers,
      bannerImageUrl: bannerImageUrl.trim() || undefined,
    });
    setSaving(true);
    try {
      const res = await onSaveSettings(clean);
      if (res.ok) {
        setTiers(clean.tiers);
        setBannerImageUrl(clean.bannerImageUrl || '');
        onNotify('Referral Settings ကို သိမ်းဆည်းပြီးပါပြီ။', 'success');
      } else {
        onNotify(res.error || 'Referral Settings သိမ်း၍မရပါ။', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Settings Card */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/70 p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gift className="h-4 w-4 text-amber-300" />
            <h3 className="text-xs font-bold text-[var(--ink-main)]">
              Referral Program Settings (သူငယ်ချင်း မိတ်ဆက်ကုတ်)
            </h3>
          </div>
          <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-[var(--ink-main)] cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 accent-amber-400"
            />
            <span>{enabled ? 'Active' : 'Paused'}</span>
          </label>
        </div>

        {/* Minimum Order Amount */}
        <label className="block space-y-1">
          <span className="text-[11px] font-semibold text-[var(--ink-muted)]">
            Minimum Qualifying Order / Recharge (MMK)
          </span>
          <input
            type="number"
            min={0}
            step={500}
            value={minOrderAmount}
            onChange={(e) => setMinOrderAmount(e.target.value)}
            className="w-full min-h-[40px] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 font-mono-num text-xs font-bold text-[var(--ink-main)] outline-none focus:border-amber-400/60"
          />
        </label>

        {/* Dynamic Tiered / Milestone Rewards */}
        <div className="space-y-2.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink-main)]">
                <Trophy className="h-3.5 w-3.5 text-amber-300" />
                <span>Tiered / Milestone Rewards</span>
              </div>
              <p className="text-[10px] text-[var(--ink-muted)]">
                သူငယ်ချင်း အရေအတွက်အလိုက် Bonus MMK ကို အလိုအလျောက် ပေးအပ်ပါမည်။
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleResetTiers}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-2 text-[10px] font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Defaults</span>
              </button>
              <button
                type="button"
                onClick={handleAddTier}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-400/15 px-2.5 text-[10px] font-bold text-amber-200 hover:bg-amber-400/25 cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                <span>Add Tier</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {tiers.map((tier, idx) => (
              <div
                key={tier.id}
                className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-subtle)]/70 p-2.5"
              >
                <label className="space-y-1">
                  <span className="text-[10px] font-semibold text-[var(--ink-muted)]">
                    Required Friends #{idx + 1}
                  </span>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={tier.requiredFriends}
                    onChange={(e) =>
                      handleUpdateTier(tier.id, 'requiredFriends', e.target.value)
                    }
                    className="w-full min-h-[36px] rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 font-mono-num text-xs font-bold text-[var(--ink-main)] outline-none focus:border-amber-400/60"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[10px] font-semibold text-[var(--ink-muted)]">
                    Reward Amount (MMK)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={tier.rewardAmountMmk}
                    onChange={(e) =>
                      handleUpdateTier(tier.id, 'rewardAmountMmk', e.target.value)
                    }
                    className="w-full min-h-[36px] rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 font-mono-num text-xs font-bold text-amber-300 outline-none focus:border-amber-400/60"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => handleDeleteTier(tier.id)}
                  aria-label="Delete tier"
                  className="flex h-[36px] w-[36px] items-center justify-center rounded-lg border border-red-400/30 bg-red-500/10 text-red-300 hover:bg-red-500/20 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Customizable Referral Banner Background Image */}
        <div className="space-y-2.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink-main)]">
              <ImageIcon className="h-3.5 w-3.5 text-purple-300" />
              <span>Referral Banner Background Image</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setBannerImageUrl('');
                setBannerPreviewFailed(false);
              }}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-2 text-[10px] font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset to Default</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={bannerImageUrl}
              onChange={(e) => {
                setBannerImageUrl(e.target.value);
                setBannerPreviewFailed(false);
              }}
              placeholder="Paste image URL (https://...) or upload below"
              className="min-h-[38px] flex-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 text-[11px] text-[var(--ink-main)] outline-none focus:border-amber-400/60"
            />
            <label className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-purple-400/35 bg-purple-500/15 px-3 text-[11px] font-bold text-[var(--ink-main)] hover:bg-purple-500/25 cursor-pointer">
              {uploadingBanner ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImagePlus className="h-3.5 w-3.5" />
              )}
              <span>{uploadingBanner ? 'Uploading...' : 'Upload'}</span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={uploadingBanner}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void handleUploadBanner(file);
                }}
              />
            </label>
          </div>

          {/* Live Small Hero Preview */}
          <div className="relative overflow-hidden rounded-xl border border-amber-400/25 bg-gradient-to-br from-[#2d1359] via-[#1c0f38] to-[#130b26] p-3.5">
            {safeBannerPreview && !bannerPreviewFailed && (
              <>
                <img
                  src={safeBannerPreview}
                  alt="Referral banner preview"
                  referrerPolicy="no-referrer"
                  onError={() => setBannerPreviewFailed(true)}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#190a32]/90 via-[#1b0e36]/78 to-[#0f0820]/90" />
              </>
            )}
            <div className="relative flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/30 bg-amber-400/15 px-2 py-0.5 text-[9px] font-bold text-amber-200">
                  <Sparkles className="h-2.5 w-2.5" />
                  Preview
                </span>
                <div className="text-[13px] font-extrabold text-white">
                  သူငယ်ချင်း မိတ်ဆက်ပြီး Bonus ယူပါ
                </div>
                <div className="text-[10px] text-purple-100/85">
                  {bannerImageUrl.trim() && bannerPreviewFailed
                    ? 'ပုံ Load မရပါ — Default gradient ပြထားပါသည်'
                    : safeBannerPreview
                      ? 'Custom Background + Dark Glass Overlay'
                      : 'Default Royal Purple & Gold Gradient'}
                </div>
              </div>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-300/30 bg-amber-400/20 text-amber-200">
                <Gift className="h-4 w-4" />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-[11px] font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh Logs</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || uploadingBanner}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 px-4 text-xs font-extrabold text-[#1c102e] shadow-sm hover:brightness-105 cursor-pointer disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : 'Save Referral Settings'}</span>
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/70 p-3 text-center">
          <div className="font-mono-num text-base font-extrabold text-[var(--ink-main)]">
            {referrals.length}
          </div>
          <div className="text-[10px] font-semibold text-[var(--ink-muted)]">Total Referrals</div>
        </div>
        <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/70 p-3 text-center">
          <div className="font-mono-num text-base font-extrabold text-emerald-300">
            {creditedCount}
          </div>
          <div className="text-[10px] font-semibold text-[var(--ink-muted)]">Credited Friends</div>
        </div>
        <div className="rounded-xl border border-amber-400/25 bg-[var(--bg-subtle)]/70 p-3 text-center">
          <div className="font-mono-num text-sm sm:text-base font-extrabold text-amber-300">
            {formatMmk(totalPaidMmk)}
          </div>
          <div className="text-[10px] font-semibold text-[var(--ink-muted)]">Total Bonus Paid</div>
        </div>
      </div>

      {/* Top Referrers */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/70 p-3.5 space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink-main)]">
          <Trophy className="h-3.5 w-3.5 text-amber-300" />
          <span>Top Referrers</span>
        </div>
        {topReferrers.length === 0 ? (
          <p className="text-[11px] text-[var(--ink-muted)]">No referral activity yet.</p>
        ) : (
          <div className="space-y-1.5">
            {topReferrers.slice(0, 10).map((ref, idx) => (
              <div
                key={ref.referrerId || `${idx}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400/20 font-mono-num text-[10px] font-bold text-amber-300">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[12px] font-bold text-[var(--ink-main)]">
                      {ref.referrerName}
                    </div>
                    <div className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                      {ref.referralCode || ref.referrerId} · {ref.creditedCount}/{ref.totalInvited} credited
                    </div>
                  </div>
                </div>
                <span className="shrink-0 font-mono-num text-[11px] font-extrabold text-amber-300">
                  +{formatMmk(ref.totalEarnedMmk)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent Referral Logs */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/70 p-3.5 space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink-main)]">
          <Users className="h-3.5 w-3.5 text-purple-300" />
          <span>Recent Referral Logs</span>
        </div>
        {referrals.length === 0 ? (
          <p className="text-[11px] text-[var(--ink-muted)]">No referral records yet.</p>
        ) : (
          <div className="max-h-72 space-y-1.5 overflow-y-auto pr-0.5">
            {referrals.slice(0, 50).map((rec) => {
              const isCredited = rec.status === 'credited';
              return (
                <div
                  key={rec.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-bold text-[var(--ink-main)]">
                      {rec.referrerName || 'Referrer'} ({rec.referrerCode || '-'}) →{' '}
                      {rec.referredUserName || 'Friend'}
                    </div>
                    <div className="text-[10px] text-[var(--ink-muted)]">
                      {formatReferralDate(rec.createdAt)}
                      {rec.qualifyingRef ? ` · ${rec.qualifyingRef}` : ''}
                    </div>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-mono-num text-[10px] font-bold ${
                      isCredited
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-amber-500/15 text-amber-200'
                    }`}
                  >
                    {isCredited ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" />
                        <span>+{formatMmk(rec.rewardAmount)}</span>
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
      </div>
    </div>
  );
}
