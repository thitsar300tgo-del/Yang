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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[3px] p-0 sm:p-4"
    >
      <div className="w-full max-w-[430px] sm:max-w-md bg-[var(--bg-page)] rounded-t-3xl sm:rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="sm:hidden w-10 h-1.5 bg-[var(--border-strong)] rounded-full mx-auto mt-2.5 shrink-0" />

        {/* Modal Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-soft)] bg-[var(--bg-surface)] shrink-0">
          <div className="min-w-0">
            <h2
              id="avatar-picker-title"
              className="text-sm font-extrabold text-[var(--ink-main)] flex items-center gap-1.5"
            >
              <Sparkles className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0" />
              <span className="truncate">Choose Your Avatar / အရုပ်လေး ရွေးချယ်ပါ</span>
            </h2>
            <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
              နှစ်သက်ရာ Avatar ကို ရွေးချယ်ပြီး အတည်ပြုပါ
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

        {/* Scrollable Content */}
        <div className="overflow-y-auto flex-1 p-4 space-y-4">
          {/* Live Preview Banner */}
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-4 flex items-center gap-3.5 shadow-xs">
            <div className="relative w-16 h-16 rounded-full bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] border-2 border-[var(--theme-accent-text)] font-extrabold text-xl flex items-center justify-center overflow-hidden shrink-0 shadow-md">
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
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--theme-accent-text)]">
                Live Preview
              </div>
              <div className="text-sm font-extrabold text-[var(--ink-main)] truncate mt-0.5">
                {user.name}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] truncate">
                {selectedPreset
                  ? `Selected: ${selectedPreset.name}`
                  : `Using Initials (${initials})`}
              </div>
            </div>
          </div>

          {/* Use Initials Reset Option */}
          <button
            type="button"
            onClick={() => setSelectedAvatarId(null)}
            className={`w-full p-3 rounded-2xl border flex items-center justify-between gap-3 transition-all cursor-pointer active:scale-[0.98] ${
              selectedPreset === null
                ? 'bg-[var(--bg-surface)] border-[var(--theme-accent-text)] ring-2 ring-[var(--theme-accent-bg)]/45 shadow-sm'
                : 'bg-[var(--bg-surface)] border-[var(--border-soft)] hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-full bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] font-extrabold text-sm flex items-center justify-center shrink-0 border border-[var(--border-strong)]">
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
                  ? 'bg-[var(--theme-accent-bg)] border-[var(--theme-accent-text)] text-[var(--theme-accent-ink)]'
                  : 'bg-[var(--bg-subtle)] border-[var(--border-strong)] text-transparent'
              }`}
            >
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </div>
          </button>

          {/* Active Admin Preset Grid */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[var(--ink-muted)]">
                Preset Avatars ({activePresets.length})
              </span>
            </div>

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
                      className={`group relative rounded-2xl border p-2.5 flex flex-col items-center gap-2 transition-all cursor-pointer hover:scale-[1.02] active:scale-[0.97] ${
                        isSelected
                          ? 'bg-[var(--bg-surface)] border-[var(--theme-accent-text)] ring-2 ring-[var(--theme-accent-bg)]/50 shadow-sm'
                          : 'bg-[var(--bg-surface)] border-[var(--border-soft)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {isSelected && (
                        <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] border border-[var(--theme-accent-text)] flex items-center justify-center shadow-xs z-10">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}

                      <div
                        className={`w-16 h-16 rounded-full overflow-hidden flex items-center justify-center border-2 transition-transform group-hover:scale-105 ${
                          isSelected
                            ? 'border-[var(--theme-accent-text)]'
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

                      <span className="w-full text-[11px] font-bold text-[var(--ink-main)] truncate text-center">
                        {preset.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer Action */}
        <div className="px-4 py-3 border-t border-[var(--border-soft)] bg-[var(--bg-surface)] flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="px-4 h-11 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs font-bold text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
            className="flex-1 h-11 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm hover:brightness-95 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving Avatar...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Save Avatar (အရုပ်အသစ် အတည်ပြုမည်)</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
