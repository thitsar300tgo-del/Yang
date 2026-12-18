import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, Sparkles, UserCircle2, X } from 'lucide-react';
import type { AvatarPreset, UserAccount } from '../types/store';
import {
  getActiveAvatarPresets,
  getUserInitials,
  resolveCustomerAvatar,
} from '../utils/avatars';

interface AvatarPickerModalProps {
  isOpen: boolean;
  user: UserAccount;
  avatarPresets?: AvatarPreset[];
  onClose: () => void;
  onSaveAvatar: (params: {
    avatarId?: string | null;
    avatarUrl?: string | null;
  }) => Promise<void>;
  onNotify: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

export function AvatarPickerModal({
  isOpen,
  user,
  avatarPresets,
  onClose,
  onSaveAvatar,
  onNotify,
}: AvatarPickerModalProps) {
  const activePresets = useMemo(
    () => getActiveAvatarPresets(avatarPresets),
    [avatarPresets],
  );
  const initials = useMemo(() => getUserInitials(user.name), [user.name]);
  const resolvedCurrent = useMemo(
    () => resolveCustomerAvatar(user, activePresets),
    [user, activePresets],
  );

  const [selectedAvatarId, setSelectedAvatarId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      setIsSaving(false);
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setSelectedAvatarId(resolvedCurrent.preset?.id || null);
    }
  }, [isOpen, resolvedCurrent.preset?.id]);

  if (!isOpen) return null;

  const selectedPreset = selectedAvatarId
    ? activePresets.find((p) => p.id === selectedAvatarId) || null
    : null;
  const previewUrl =
    selectedPreset && !brokenUrls[selectedPreset.imageUrl]
      ? selectedPreset.imageUrl
      : undefined;

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      if (selectedPreset) {
        await onSaveAvatar({
          avatarId: selectedPreset.id,
          avatarUrl: selectedPreset.imageUrl,
        });
        onNotify(
          `Avatar "${selectedPreset.name}" ကို အကောင့်တွင် သိမ်းဆည်းပြီးပါပြီ။`,
          'success',
        );
      } else {
        await onSaveAvatar({ avatarId: null, avatarUrl: null });
        onNotify(
          `Initials (${initials}) Avatar သို့ ပြန်လည်သတ်မှတ်ပြီးပါပြီ။`,
          'success',
        );
      }
      onClose();
    } catch (err) {
      onNotify(
        err instanceof Error && err.message
          ? err.message
          : 'Avatar သိမ်းဆည်းရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
        'error',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="avatar-picker-title"
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-[3px] p-0 sm:p-4"
    >
      <div className="w-full max-w-[430px] sm:max-w-md bg-[var(--bg-page)] rounded-t-3xl sm:rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden max-h-[85dvh] flex flex-col">
        <div className="sm:hidden w-10 h-1.5 bg-[var(--border-strong)] rounded-full mx-auto mt-2.5 shrink-0" />

        {/* Fixed Modal Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-soft)] bg-[var(--bg-surface)] shrink-0">
          <div className="min-w-0">
            <h2
              id="avatar-picker-title"
              className="text-sm font-extrabold text-[var(--ink-main)] flex items-center gap-1.5"
            >
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="truncate">Choose Your Avatar / အရုပ်လေး ရွေးချယ်ပါ</span>
            </h2>
            <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
              နှစ်သက်ရာ Avatar ကို ရွေးချယ်ပြီး Save နှိပ်ပါ
            </p>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Close avatar picker"
            className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Non-scrolling Quick Reset Option */}
        <div className="px-4 pt-3 pb-2 border-b border-[var(--border-soft)] bg-[var(--bg-page)] shrink-0 space-y-2">
          <button
            type="button"
            onClick={() => setSelectedAvatarId(null)}
            className={`w-full p-2.5 rounded-2xl border flex items-center justify-between gap-3 transition-all cursor-pointer active:scale-[0.98] ${
              selectedPreset === null
                ? 'bg-[var(--bg-surface)] border-amber-400 ring-2 ring-purple-500/40 shadow-sm'
                : 'bg-[var(--bg-surface)] border-[var(--border-soft)] hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] font-extrabold text-xs flex items-center justify-center shrink-0 border border-[var(--border-strong)]">
                {initials}
              </div>
              <div className="text-left min-w-0">
                <div className="text-xs font-extrabold text-[var(--ink-main)]">
                  Use Initials ({initials})
                </div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  နာမည်အတိုကောက် ({initials}) ဖြင့် ပြန်လည်ထားရှိမည်
                </div>
              </div>
            </div>
            <div
              className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                selectedPreset === null
                  ? 'bg-gradient-to-br from-purple-600 to-amber-500 border-amber-300 text-white'
                  : 'bg-[var(--bg-subtle)] border-[var(--border-strong)] text-transparent'
              }`}
            >
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </div>
          </button>

          <div className="flex items-center justify-between px-0.5">
            <span className="text-[11px] font-bold text-[var(--ink-muted)]">
              Active Preset Avatars ({activePresets.length})
            </span>
            <span className="text-[10px] font-semibold text-amber-500">
              Tap to select
            </span>
          </div>
        </div>

        {/* Scrollable Avatar Grid ONLY */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3">
          {activePresets.length === 0 ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-dashed border-[var(--border-strong)] p-6 text-center space-y-1.5">
              <UserCircle2 className="w-7 h-7 text-[var(--ink-soft)] mx-auto" />
              <div className="text-xs font-bold text-[var(--ink-main)]">
                Preset Avatar များ မထည့်သွင်းရသေးပါ
              </div>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Admin မှ Avatar ပုံအသစ်များ ထည့်သွင်းပြီးပါက ဤနေရာတွင် ရွေးချယ်နိုင်ပါမည်။
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5">
              {activePresets.map((preset) => {
                const isSelected = selectedPreset?.id === preset.id;
                const imgFailed = Boolean(brokenUrls[preset.imageUrl]);

                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSelectedAvatarId(preset.id)}
                    aria-pressed={isSelected}
                    className={`group relative rounded-2xl border p-2.5 flex flex-col items-center gap-2 transition-all cursor-pointer hover:scale-[1.02] active:scale-[0.97] ${
                      isSelected
                        ? 'bg-[var(--bg-surface)] border-amber-400 ring-2 ring-purple-500/50 shadow-md'
                        : 'bg-[var(--bg-surface)] border-[var(--border-soft)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {isSelected && (
                      <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-gradient-to-br from-purple-600 to-amber-500 text-white border border-amber-200 flex items-center justify-center shadow-xs z-10">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}

                    <div
                      className={`w-16 h-16 rounded-full overflow-hidden flex items-center justify-center border-2 transition-transform group-hover:scale-105 shrink-0 ${
                        isSelected
                          ? 'border-amber-400'
                          : 'border-[var(--border-strong)]'
                      } bg-[var(--bg-subtle)]`}
                    >
                      {!imgFailed ? (
                        <img
                          src={preset.imageUrl}
                          alt={preset.name}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenUrls((prev) => ({
                              ...prev,
                              [preset.imageUrl]: true,
                            }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-xs font-extrabold text-[var(--ink-muted)]">
                          {preset.name.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>

                    <span className="w-full text-[11px] font-bold text-[var(--ink-main)] text-center leading-tight break-words whitespace-normal">
                      {preset.name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Sticky / Pinned Footer with Live Preview + Cancel + Save Button */}
        <div className="shrink-0 sticky bottom-0 z-10 px-4 pt-2.5 pb-[max(0.85rem,env(safe-area-inset-bottom))] border-t border-[var(--border-strong)] bg-[var(--bg-surface)] space-y-2.5 shadow-[0_-6px_20px_rgba(0,0,0,0.22)]">
          {/* Small Live Preview of Selected Avatar */}
          <div className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)]">
            <div className="w-9 h-9 rounded-full bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] border-2 border-amber-400 font-extrabold text-xs flex items-center justify-center overflow-hidden shrink-0">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={selectedPreset?.name || user.name}
                  referrerPolicy="no-referrer"
                  onError={() => {
                    if (selectedPreset) {
                      setBrokenUrls((prev) => ({
                        ...prev,
                        [selectedPreset.imageUrl]: true,
                      }));
                    }
                  }}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{initials}</span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-500">
                Selected Preview
              </div>
              <div className="text-xs font-extrabold text-[var(--ink-main)] leading-snug break-words whitespace-normal">
                {selectedPreset
                  ? selectedPreset.name
                  : `Use Initials (${initials})`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 h-11 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs font-bold text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer disabled:opacity-50 shrink-0"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave()}
              className="flex-1 h-11 px-3 rounded-xl bg-gradient-to-r from-[#7c3aed] via-[#9333ea] to-[#b45309] border border-amber-300/60 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-[0_4px_14px_rgba(147,51,234,0.35)] hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4 shrink-0 stroke-[2.75]" />
                  <span>Save Avatar / အတည်ပြုမည်</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
