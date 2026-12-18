import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
  UserCircle2,
  X,
} from 'lucide-react';
import {
  dataUrlToBlob,
  isSupabaseConfigured,
  uploadReceiptToStorage,
} from '../lib/supabaseClient';
import type { AvatarPreset, ToastItem } from '../types/store';
import { sanitizeAvatarPresets } from '../utils/avatars';
import { sanitizeMediaUrl } from '../utils/crypto';
import { compressImageToDataUrl } from '../utils/imageHelper';

interface AdminAvatarManagerPanelProps {
  avatarPresets?: AvatarPreset[];
  onSaveCollection: (presets: AvatarPreset[]) => Promise<void>;
  onNotify: (msg: string, tone: ToastItem['tone']) => void;
}

export function AdminAvatarManagerPanel({
  avatarPresets,
  onSaveCollection,
  onNotify,
}: AdminAvatarManagerPanelProps) {
  const normalizedProp = useMemo(
    () => sanitizeAvatarPresets(avatarPresets),
    [avatarPresets],
  );
  const [draftAvatars, setDraftAvatars] = useState<AvatarPreset[]>(normalizedProp);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSavingCollection, setIsSavingCollection] = useState(false);

  // Add New Avatar form state
  const [addFormOpen, setAddFormOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [isUploadingNew, setIsUploadingNew] = useState(false);

  // Inline Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editImageUrl, setEditImageUrl] = useState('');
  const [isUploadingEdit, setIsUploadingEdit] = useState(false);

  // Inline Remove confirmation state
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  // Track broken image URLs cleanly without spamming errors
  const [failedPreviewUrls, setFailedPreviewUrls] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!hasUnsavedChanges) {
      setDraftAvatars(normalizedProp);
    }
  }, [normalizedProp, hasUnsavedChanges]);

  const activeCount = useMemo(
    () => draftAvatars.filter((a) => a.isActive).length,
    [draftAvatars],
  );

  const duplicateNameCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of draftAvatars) {
      const key = item.name.trim().toLowerCase();
      if (!key) continue;
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }, [draftAvatars]);

  const newNameDuplicate = useMemo(() => {
    const key = newName.trim().toLowerCase();
    return Boolean(key && (duplicateNameCounts[key] || 0) > 0);
  }, [newName, duplicateNameCounts]);

  const uploadAvatarAsset = async (
    file: File,
    onSuccessUrl: (url: string) => void,
    setBusy: (busy: boolean) => void,
  ) => {
    if (!file.type.startsWith('image/')) {
      onNotify('Image ဖိုင် (PNG / JPG / WebP) သာ ရွေးချယ်ပါ။', 'warn');
      return;
    }
    setBusy(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 360);
      let finalUrl = dataUrl;
      if (isSupabaseConfigured) {
        try {
          const blob = await dataUrlToBlob(dataUrl);
          const uploaded = await uploadReceiptToStorage(blob, {
            folder: 'avatars',
            fileName: file.name,
          });
          finalUrl = uploaded.publicUrl;
        } catch {
          // Graceful fallback to compressed data URL when Storage upload is unavailable
        }
      }
      onSuccessUrl(finalUrl);
      setFailedPreviewUrls((prev) => {
        const next = { ...prev };
        delete next[finalUrl];
        return next;
      });
    } catch {
      onNotify('Avatar ပုံ Upload တင်ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddAvatar = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    const cleanUrl = sanitizeMediaUrl(newImageUrl);

    if (!cleanName) {
      onNotify('Avatar Name / Label ထည့်သွင်းပါ။', 'warn');
      return;
    }
    if (!cleanUrl) {
      onNotify('Avatar ပုံ Upload တင်ပါ သို့မဟုတ် Valid Image URL ထည့်သွင်းပါ။', 'warn');
      return;
    }

    const created: AvatarPreset = {
      id: `avatar-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      imageUrl: cleanUrl,
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    setDraftAvatars((prev) => [created, ...prev]);
    setHasUnsavedChanges(true);
    setNewName('');
    setNewImageUrl('');
    setAddFormOpen(false);
    onNotify(
      `“${cleanName}” ကို စာရင်းထဲ ထည့်ပြီးပါပြီ။ “Save Avatar Collection” နှိပ်၍ သိမ်းဆည်းပါ။`,
      'info',
    );
  };

  const handleToggleActive = (id: string) => {
    setDraftAvatars((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, isActive: !item.isActive } : item,
      ),
    );
    setHasUnsavedChanges(true);
  };

  const startEditing = (avatar: AvatarPreset) => {
    setEditingId(avatar.id);
    setEditName(avatar.name);
    setEditImageUrl(avatar.imageUrl);
    setConfirmRemoveId(null);
  };

  const handleApplyEdit = (id: string) => {
    const cleanName = editName.trim();
    const cleanUrl = sanitizeMediaUrl(editImageUrl);
    if (!cleanName) {
      onNotify('Avatar Name / Label မပါဝင်ပါ။', 'warn');
      return;
    }
    if (!cleanUrl) {
      onNotify('Valid Image URL သို့မဟုတ် Upload Image ကို ထည့်သွင်းပါ။', 'warn');
      return;
    }

    setDraftAvatars((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, name: cleanName, imageUrl: cleanUrl }
          : item,
      ),
    );
    setFailedPreviewUrls((prev) => {
      const next = { ...prev };
      delete next[cleanUrl];
      return next;
    });
    setHasUnsavedChanges(true);
    setEditingId(null);
  };

  const handleRemoveAvatar = (id: string) => {
    setDraftAvatars((prev) => prev.filter((item) => item.id !== id));
    setHasUnsavedChanges(true);
    setConfirmRemoveId(null);
    if (editingId === id) {
      setEditingId(null);
    }
  };

  const handleSaveCollection = async () => {
    if (isSavingCollection) return;
    setIsSavingCollection(true);
    try {
      let sourceAvatars = draftAvatars;
      if (editingId) {
        const cleanEditName = editName.trim();
        const cleanEditUrl = sanitizeMediaUrl(editImageUrl);
        if (cleanEditName && cleanEditUrl) {
          sourceAvatars = draftAvatars.map((item) =>
            item.id === editingId
              ? { ...item, name: cleanEditName, imageUrl: cleanEditUrl }
              : item,
          );
          setEditingId(null);
        }
      }
      const cleaned = sanitizeAvatarPresets(sourceAvatars);
      await onSaveCollection(cleaned);
      setDraftAvatars(cleaned);
      setHasUnsavedChanges(false);
      onNotify(
        `Avatar Collection (${cleaned.filter((a) => a.isActive).length} active presets) ကို Supabase နှင့် Local Storage သို့ သိမ်းဆည်းပြီးပါပြီ။`,
        'success',
      );
    } catch (err) {
      onNotify(
        err instanceof Error && err.message
          ? err.message
          : 'Avatar Collection သိမ်းဆည်းရာတွင် အမှားဖြစ်ပေါ်ပါသည်။',
        'error',
      );
    } finally {
      setIsSavingCollection(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Summary Counter Card */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-4 space-y-3.5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-[var(--ink-main)] flex items-center gap-2">
              <UserCircle2 className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0" />
              <span>Avatar Manager (Customer Preset Avatars)</span>
            </h3>
            <p className="text-[11px] text-[var(--ink-muted)] mt-0.5 leading-relaxed">
              Customer Account စာမျက်နှာတွင် ရွေးချယ်အသုံးပြုနိုင်မည့် Preset Avatar ပုံများကို Upload တင်ခြင်း / URL ထည့်ခြင်း နှင့် Active/Inactive ထိန်းချုပ်နိုင်ပါသည်။
            </p>
          </div>

          {/* Summary Counter */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-right">
              <div className="text-[10px] font-bold text-[var(--ink-muted)] uppercase tracking-wide">
                Active Presets
              </div>
              <div className="font-mono-num text-sm font-extrabold text-[var(--theme-accent-text)]">
                {activeCount}{' '}
                <span className="text-[11px] font-bold text-[var(--ink-soft)]">
                  / {draftAvatars.length} total
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border-soft)]">
          <button
            type="button"
            onClick={() => setAddFormOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--ink-main)] hover:border-[var(--theme-accent-text)] text-xs font-bold cursor-pointer transition-colors"
          >
            {addFormOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{addFormOpen ? 'Close Form' : 'Add New Avatar'}</span>
          </button>

          <div className="flex items-center gap-2">
            {hasUnsavedChanges && (
              <span className="text-[11px] font-bold text-amber-600">
                Unsaved changes
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleSaveCollection()}
              disabled={isSavingCollection}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-extrabold shadow-xs hover:brightness-95 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
            >
              {isSavingCollection ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Avatar Collection</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Add New Avatar Form */}
        {addFormOpen && (
          <form
            onSubmit={handleAddAvatar}
            className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-[var(--ink-main)] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[var(--theme-accent-text)]" />
                <span>Add New Preset Avatar</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-start gap-3">
              {/* Live Circle Preview */}
              <div className="w-16 h-16 rounded-full bg-[var(--bg-surface)] border-2 border-[var(--border-strong)] flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
                {sanitizeMediaUrl(newImageUrl) && !failedPreviewUrls[newImageUrl] ? (
                  <img
                    src={sanitizeMediaUrl(newImageUrl)}
                    alt="New avatar preview"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedPreviewUrls((prev) => ({
                        ...prev,
                        [newImageUrl]: true,
                      }))
                    }
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ImageIcon className="w-6 h-6 text-[var(--ink-soft)]" />
                )}
              </div>

              <div className="flex-1 w-full space-y-2.5">
                <div>
                  <label
                    htmlFor="new-avatar-name"
                    className="block text-[11px] font-bold text-[var(--ink-muted)] mb-1"
                  >
                    Name / Label
                  </label>
                  <input
                    id="new-avatar-name"
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="ဥပမာ - Cyber Ninja, Kawaii Cat, Gold Knight"
                    maxLength={40}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                  />
                  {newNameDuplicate && (
                    <p className="mt-1 text-[10px] font-bold text-amber-500">
                      သတိ: &ldquo;{newName.trim()}&rdquo; နာမည်ဖြင့် Avatar တစ်ခု ရှိပြီးသားဖြစ်ပါသည်။ မတူညီသော နာမည်ပေးရန် အကြံပြုပါသည်။
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="new-avatar-url"
                    className="block text-[11px] font-bold text-[var(--ink-muted)] mb-1"
                  >
                    Avatar Image (Upload or Paste Image URL)
                  </label>
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <input
                      id="new-avatar-url"
                      type="text"
                      inputMode="url"
                      value={newImageUrl}
                      onChange={(e) => setNewImageUrl(e.target.value)}
                      placeholder="https://example.com/avatar.png"
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                    />
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs font-bold text-[var(--ink-main)] hover:border-[var(--theme-accent-text)] cursor-pointer shrink-0">
                      {isUploadingNew ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="w-3.5 h-3.5 text-[var(--theme-accent-text)]" />
                      )}
                      <span>{isUploadingNew ? 'Uploading...' : 'Upload'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={isUploadingNew}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            void uploadAvatarAsset(file, setNewImageUrl, setIsUploadingNew);
                          }
                          e.target.value = '';
                        }}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setAddFormOpen(false);
                  setNewName('');
                  setNewImageUrl('');
                }}
                className="px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs font-bold text-[var(--ink-muted)] hover:text-[var(--ink-main)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isUploadingNew}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add to Grid</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Avatar Grid View */}
      {draftAvatars.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-dashed border-[var(--border-strong)] rounded-2xl p-8 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-soft)] flex items-center justify-center mx-auto">
            <UserCircle2 className="w-6 h-6 text-[var(--ink-soft)]" />
          </div>
          <div className="text-xs font-bold text-[var(--ink-main)]">
            No preset avatars added yet
          </div>
          <p className="text-[11px] text-[var(--ink-muted)] max-w-sm mx-auto">
            “Add New Avatar” ကိုနှိပ်ပြီး Avatar ပုံများ Upload တင်ပါ သို့မဟုတ် URL ထည့်သွင်းပြီး “Save Avatar Collection” ဖြင့် သိမ်းဆည်းပါ။
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {draftAvatars.map((avatar) => {
            const isEditing = editingId === avatar.id;
            const isConfirmingRemove = confirmRemoveId === avatar.id;
            const previewBroken = Boolean(failedPreviewUrls[avatar.imageUrl]);
            const isDuplicateLabel =
              (duplicateNameCounts[avatar.name.trim().toLowerCase()] || 0) > 1;

            return (
              <div
                key={avatar.id}
                className={`rounded-2xl border p-3.5 transition-all flex flex-col justify-between gap-3 ${
                  avatar.isActive
                    ? 'bg-[var(--bg-surface)] border-[var(--border-soft)] shadow-xs'
                    : 'bg-[var(--bg-subtle)] border-[var(--border-soft)] opacity-80'
                }`}
              >
                {!isEditing ? (
                  <>
                    {/* Top Row: Image + Name + Toggle */}
                    <div className="flex items-center gap-3">
                      <div className="relative w-14 h-14 rounded-full bg-[var(--bg-subtle)] border-2 border-[var(--border-strong)] overflow-hidden shrink-0 flex items-center justify-center">
                        {!previewBroken ? (
                          <img
                            src={avatar.imageUrl}
                            alt={avatar.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedPreviewUrls((prev) => ({
                                ...prev,
                                [avatar.imageUrl]: true,
                              }))
                            }
                            className={`w-full h-full object-cover transition-opacity ${
                              avatar.isActive ? 'opacity-100' : 'opacity-50 grayscale'
                            }`}
                          />
                        ) : (
                          <span className="text-xs font-extrabold text-[var(--ink-muted)]">
                            {avatar.name.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-xs font-extrabold text-[var(--ink-main)] leading-snug break-words whitespace-normal">
                          {avatar.name}
                        </div>
                        {isDuplicateLabel && (
                          <div className="inline-block px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-[10px] font-bold text-amber-500">
                            Duplicate label — Edit to rename
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={avatar.isActive}
                            aria-label={`Toggle ${avatar.name} active state`}
                            onClick={() => handleToggleActive(avatar.id)}
                            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                              avatar.isActive
                                ? 'bg-emerald-500 border-emerald-600'
                                : 'bg-stone-400/50 border-stone-400'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                                avatar.isActive ? 'translate-x-4.5' : 'translate-x-0.5'
                              }`}
                            />
                          </button>
                          <span
                            className={`text-[10px] font-bold ${
                              avatar.isActive
                                ? 'text-emerald-600'
                                : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            {avatar.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Action Row: Edit & Remove */}
                    {isConfirmingRemove ? (
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-soft)]">
                        <span className="text-[11px] font-bold text-rose-600">
                          ဖျက်မည်လား?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(null)}
                            className="px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[11px] font-bold text-[var(--ink-main)] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveAvatar(avatar.id)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Confirm Remove
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[var(--border-soft)]">
                        <button
                          type="button"
                          onClick={() => startEditing(avatar)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[11px] font-bold text-[var(--ink-main)] hover:border-[var(--theme-accent-text)] cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(avatar.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] font-bold text-rose-600 hover:bg-rose-500/20 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove</span>
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  /* Inline Edit Mode */
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-11 h-11 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-strong)] overflow-hidden shrink-0 flex items-center justify-center">
                        {sanitizeMediaUrl(editImageUrl) ? (
                          <img
                            src={sanitizeMediaUrl(editImageUrl)}
                            alt="Edit avatar preview"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ImageIcon className="w-4 h-4 text-[var(--ink-soft)]" />
                        )}
                      </div>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Avatar Name"
                        maxLength={40}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs font-bold text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        inputMode="url"
                        value={editImageUrl}
                        onChange={(e) => setEditImageUrl(e.target.value)}
                        placeholder="https://..."
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[11px] text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
                      />
                      <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[11px] font-bold text-[var(--ink-main)] cursor-pointer shrink-0">
                        {isUploadingEdit ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <ImagePlus className="w-3 h-3" />
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          disabled={isUploadingEdit}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              void uploadAvatarAsset(
                                file,
                                setEditImageUrl,
                                setIsUploadingEdit,
                              );
                            }
                            e.target.value = '';
                          }}
                          className="sr-only"
                        />
                      </label>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[11px] font-bold text-[var(--ink-muted)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isUploadingEdit}
                        onClick={() => handleApplyEdit(avatar.id)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-[11px] font-bold cursor-pointer disabled:opacity-60"
                      >
                        <Check className="w-3 h-3" />
                        <span>Apply</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
