import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Droplets,
  Edit3,
  Eye,
  EyeOff,
  Flame,
  Gauge,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  PartyPopper,
  Play,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  dataUrlToBlob,
  isSupabaseConfigured,
  uploadReceiptToStorage,
} from '../lib/supabaseClient';
import type {
  SeasonalControlMode,
  SeasonalDensity,
  SeasonalEffectType,
  SeasonalManagerSettings,
  SeasonalPreset,
  SeasonalSpeed,
  ToastItem,
} from '../types/store';
import { sanitizeMediaUrl } from '../utils/crypto';
import { compressImageToDataUrl } from '../utils/imageHelper';
import {
  DEFAULT_SEASONAL_MANAGER_SETTINGS,
  SEASONAL_EFFECT_OPTIONS,
  detectSeasonByDate,
  normalizeSeasonalEffectType,
  resolveActiveSeasonalPresentation,
  resolveSeasonalManagerSettings,
} from '../utils/seasonalOverlay';
import { SeasonalPreviewStage } from './SeasonalStorefrontLayer';

interface SeasonalManagerPanelProps {
  seasonalManager?: SeasonalManagerSettings;
  onSave: (next: SeasonalManagerSettings) => void;
  onNotify: (msg: string, tone: ToastItem['tone']) => void;
}

function EffectBadgeIcon({
  effectType,
  className = 'w-4 h-4',
}: {
  effectType: SeasonalEffectType;
  className?: string;
}) {
  switch (effectType) {
    case 'christmas':
      return <Snowflake className={className} />;
    case 'thingyan':
      return <Droplets className={className} />;
    case 'thadingyut':
      return <Flame className={className} />;
    case 'newyear':
      return <PartyPopper className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

const OCCASION_GARLAND_SUMMARY: Record<SeasonalEffectType, string> = {
  christmas: 'Hanging fairy lights + pine/holly clusters + falling snow',
  thingyan: 'Padauk flower garland + water droplets + splash shimmer & petals',
  thadingyut: 'Warm string lights + mini lanterns + floating lanterns & candle glow',
  newyear: 'Festive bunting string + sparkles + confetti & light bursts',
  none: 'No decorative overlay',
};

export function SeasonalManagerPanel({
  seasonalManager,
  onSave,
  onNotify,
}: SeasonalManagerPanelProps) {
  const [settings, setSettings] = useState<SeasonalManagerSettings>(() =>
    resolveSeasonalManagerSettings(seasonalManager),
  );
  const [previewPresetId, setPreviewPresetId] = useState<string | null>(null);
  const [uploadingSlotId, setUploadingSlotId] = useState<string | null>(null);

  // Add Custom Preset form state
  const [addCustomOpen, setAddCustomOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newEffectType, setNewEffectType] = useState<SeasonalEffectType>('newyear');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [isUploadingNewCustom, setIsUploadingNewCustom] = useState(false);

  // Edit Custom Preset state
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editSubtitle, setEditSubtitle] = useState('');
  const [editEffectType, setEditEffectType] = useState<SeasonalEffectType>('newyear');
  const [editImageUrl, setEditImageUrl] = useState('');
  const [isUploadingEditCustom, setIsUploadingEditCustom] = useState(false);
  const [confirmDeleteCustomId, setConfirmDeleteCustomId] = useState<string | null>(null);

  useEffect(() => {
    setSettings(resolveSeasonalManagerSettings(seasonalManager));
  }, [seasonalManager]);

  const dateInfo = useMemo(() => detectSeasonByDate(), []);
  const liveResolution = useMemo(
    () => resolveActiveSeasonalPresentation(settings),
    [settings],
  );

  const builtInPresets = useMemo(
    () => settings.presets.filter((p) => p.isBuiltIn),
    [settings.presets],
  );
  const customPresets = useMemo(
    () => settings.presets.filter((p) => !p.isBuiltIn),
    [settings.presets],
  );

  const previewTarget: SeasonalPreset = useMemo(() => {
    if (previewPresetId) {
      const found = settings.presets.find((p) => p.id === previewPresetId);
      if (found) return found;
    }
    if (liveResolution.activePreset) {
      return liveResolution.activePreset;
    }
    return (
      settings.presets.find((p) => p.id === settings.activePresetId) ||
      settings.presets[0]
    );
  }, [previewPresetId, settings.presets, settings.activePresetId, liveResolution.activePreset]);

  const commitSettings = (next: SeasonalManagerSettings, message?: string) => {
    const resolved = resolveSeasonalManagerSettings(next);
    setSettings(resolved);
    onSave(resolved);
    if (message) {
      onNotify(message, 'success');
    }
  };

  const uploadSeasonalAsset = async (
    file: File,
    onUrl: (url: string) => void,
    setBusy: (busy: boolean) => void,
  ) => {
    if (!file.type.startsWith('image/')) {
      onNotify('Image ဖိုင် (PNG/JPG/WebP) သာ ရွေးချယ်ပါ။', 'warn');
      return;
    }
    setBusy(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 960);
      let finalUrl = dataUrl;
      if (isSupabaseConfigured) {
        try {
          const blob = await dataUrlToBlob(dataUrl);
          const uploaded = await uploadReceiptToStorage(blob, {
            folder: 'seasonal',
            fileName: file.name,
          });
          finalUrl = uploaded.publicUrl;
        } catch {
          // Graceful fallback to compressed data URL when Storage bucket is unavailable
        }
      }
      onUrl(finalUrl);
    } catch {
      onNotify('ပုံ Upload တင်ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePreset = (
    presetId: string,
    patch: Partial<SeasonalPreset>,
    toastMessage?: string,
  ) => {
    const nextPresets = settings.presets.map((p) =>
      p.id === presetId ? { ...p, ...patch } : p,
    );
    commitSettings({ ...settings, presets: nextPresets }, toastMessage);
  };

  const handleActivateManualPreset = (preset: SeasonalPreset) => {
    setPreviewPresetId(preset.id);
    const nextPresets = settings.presets.map((p) =>
      p.id === preset.id ? { ...p, enabled: true } : p,
    );
    commitSettings(
      {
        ...settings,
        enabled: true,
        mode: 'manual',
        activePresetId: preset.id,
        presets: nextPresets,
      },
      `“${preset.name}” (${preset.effectType}) ကို Storefront တွင် ချက်ချင်းပြသလိုက်ပါပြီ။`,
    );
  };

  const handleModeChange = (mode: SeasonalControlMode) => {
    if (mode === 'auto_date') {
      setPreviewPresetId(null);
    } else if (mode === 'manual') {
      const currentPreview =
        previewPresetId && settings.presets.some((p) => p.id === previewPresetId)
          ? previewPresetId
          : settings.activePresetId;
      setPreviewPresetId(currentPreview);
      commitSettings(
        {
          ...settings,
          enabled: true,
          mode: 'manual',
          activePresetId: currentPreview,
        },
        'Seasonal Control Mode ကို Manual Pick သို့ ပြောင်းလဲပြီးပါပြီ။',
      );
      return;
    }
    const label = mode === 'auto_date' ? 'Auto-Date Detection' : 'Off';
    commitSettings(
      {
        ...settings,
        enabled: mode === 'off' ? false : true,
        mode,
      },
      `Seasonal Control Mode ကို ${label} သို့ ပြောင်းလဲပြီးပါပြီ။`,
    );
  };

  const handleDensityChange = (density: SeasonalDensity) => {
    commitSettings(
      { ...settings, density },
      `Particle Density ကို ${density.toUpperCase()} သို့ ပြောင်းလဲပြီးပါပြီ။`,
    );
  };

  const handleSpeedChange = (speed: SeasonalSpeed) => {
    commitSettings(
      { ...settings, speed },
      `Animation Speed ကို ${speed.toUpperCase()} သို့ ပြောင်းလဲပြီးပါပြီ။`,
    );
  };

  const handleAddCustomPreset = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) {
      onNotify('Custom Event / Theme နာမည် ထည့်သွင်းပါ။', 'warn');
      return;
    }
    const rawUrl = newImageUrl.trim();
    const cleanUrl = rawUrl ? sanitizeMediaUrl(rawUrl) : undefined;
    if (rawUrl && !cleanUrl) {
      onNotify('Valid image URL (https://...) သို့မဟုတ် Upload Image ကိုသုံးပါ။', 'warn');
      return;
    }

    const created: SeasonalPreset = {
      id: `custom-season-${Date.now().toString(36)}`,
      name: cleanName,
      subtitle: newSubtitle.trim() || undefined,
      occasionKey: 'custom',
      effectType: newEffectType,
      ...(cleanUrl ? { imageUrl: cleanUrl } : {}),
      enabled: true,
      isBuiltIn: false,
    };

    const next = {
      ...settings,
      presets: [...settings.presets, created],
    };
    commitSettings(next, `Custom Preset “${created.name}” ထည့်သွင်းပြီးပါပြီ။`);
    setPreviewPresetId(created.id);
    setNewName('');
    setNewSubtitle('');
    setNewEffectType('newyear');
    setNewImageUrl('');
    setAddCustomOpen(false);
  };

  const startEditCustomPreset = (preset: SeasonalPreset) => {
    setEditingCustomId(preset.id);
    setEditName(preset.name);
    setEditSubtitle(preset.subtitle || '');
    setEditEffectType(preset.effectType);
    setEditImageUrl(preset.imageUrl || '');
    setConfirmDeleteCustomId(null);
  };

  const handleSaveCustomEdit = (presetId: string) => {
    const cleanName = editName.trim();
    if (!cleanName) {
      onNotify('Preset နာမည် မပါဝင်ပါ။', 'warn');
      return;
    }
    const rawUrl = editImageUrl.trim();
    const cleanUrl = rawUrl ? sanitizeMediaUrl(rawUrl) : undefined;
    if (rawUrl && !cleanUrl) {
      onNotify('Valid image URL (https://...) သာ ထည့်သွင်းပါ။', 'warn');
      return;
    }

    handleUpdatePreset(
      presetId,
      {
        name: cleanName,
        subtitle: editSubtitle.trim() || undefined,
        effectType: editEffectType,
        imageUrl: cleanUrl,
      },
      `“${cleanName}” ကို ပြင်ဆင်သိမ်းဆည်းပြီးပါပြီ။`,
    );
    setPreviewPresetId(presetId);
    setEditingCustomId(null);
  };

  const handleDeleteCustomPreset = (presetId: string) => {
    const nextPresets = settings.presets.filter((p) => p.id !== presetId);
    const nextActiveId =
      settings.activePresetId === presetId
        ? nextPresets[0]?.id || 'christmas'
        : settings.activePresetId;
    commitSettings(
      {
        ...settings,
        activePresetId: nextActiveId,
        presets: nextPresets,
      },
      'Custom Seasonal Preset ကို ဖျက်လိုက်ပါပြီ။',
    );
    if (previewPresetId === presetId) setPreviewPresetId(null);
    if (editingCustomId === presetId) setEditingCustomId(null);
    setConfirmDeleteCustomId(null);
  };

  const handleResetDefaults = () => {
    commitSettings(
      {
        ...DEFAULT_SEASONAL_MANAGER_SETTINGS,
        presets: DEFAULT_SEASONAL_MANAGER_SETTINGS.presets.map((p) => ({ ...p })),
      },
      'Seasonal Decoration & Effect Manager ကို မူလ Setting သို့ ပြန်လည်သတ်မှတ်ပြီးပါပြီ။',
    );
    setPreviewPresetId(null);
  };

  return (
    <div className="space-y-4">
      {/* Section 1: Master Control, Layer Toggles, Density & Speed */}
      <div className="bg-white border border-[#f3e4c3] rounded-2xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-[#292012] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Seasonal FX &amp; Top Garland Manager</span>
            </h3>
            <p className="text-[11px] text-[#786446] mt-0.5 leading-relaxed">
              ရာသီပွဲတော်တစ်ခုချင်းစီအတွက် Top-Edge Hanging String Lights / Garland နှင့်
              Background Particles များကို ခလုတ်များမပိတ်ဘဲ (pointer-events: none) သီးသန့်ဖွင့်/ပိတ် ပြုလုပ်နိုင်ပါသည်။
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                commitSettings(
                  {
                    ...settings,
                    enabled: !settings.enabled,
                    mode: !settings.enabled && settings.mode === 'off' ? 'auto_date' : settings.mode,
                  },
                  settings.enabled
                    ? 'Seasonal FX ကို ခေတ္တပိတ်လိုက်ပါပြီ။'
                    : 'Seasonal FX ကို ဖွင့်လိုက်ပါပြီ။',
                )
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                settings.enabled && settings.mode !== 'off'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-stone-100 border-stone-300 text-stone-700'
              }`}
            >
              {settings.enabled && settings.mode !== 'off' ? (
                <Eye className="w-3.5 h-3.5" />
              ) : (
                <EyeOff className="w-3.5 h-3.5" />
              )}
              <span>
                {settings.enabled && settings.mode !== 'off' ? 'System Active' : 'Paused'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[#786446] hover:text-[#292012] text-[11px] font-bold cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Auto-Date Readout Banner */}
        <div className="p-3 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Calendar className="w-4 h-4 text-[#d97706] shrink-0" />
            <div className="min-w-0 text-[11px]">
              <div className="font-bold text-[#292012]">
                Auto-Date Check ({dateInfo.dateLabel}):{' '}
                <span className="text-[#b45309]">{dateInfo.windowLabel}</span>
              </div>
              <div className="text-[#786446]">
                Currently Live on Storefront:{' '}
                <strong className="text-[#292012]">
                  {liveResolution.isActive && liveResolution.activePreset
                    ? `${liveResolution.activePreset.name} (${liveResolution.effectType})`
                    : 'None (Inactive)'}
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* Mode Selector */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-bold text-[#786446] uppercase tracking-wide flex items-center gap-1">
            <SlidersHorizontal className="w-3 h-3" />
            <span>Control Mode (Auto-Date / Manual Pick / Off)</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                {
                  id: 'auto_date',
                  title: 'Auto-Date',
                  sub: 'ရက်စွဲအလိုက် ပြမည်',
                },
                {
                  id: 'manual',
                  title: 'Manual Pick',
                  sub: 'ရွေးထားသည့်ပွဲတော် ပြမည်',
                },
                {
                  id: 'off',
                  title: 'Off',
                  sub: 'ပိတ်ထားမည်',
                },
              ] as const
            ).map((opt) => {
              const selected = settings.mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleModeChange(opt.id)}
                  className={`p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#292012] border-[#292012] text-[#fef3c7] shadow-xs'
                      : 'bg-white border-[#e8cfa0] text-[#292012] hover:bg-[#fffaf0]'
                  }`}
                >
                  <div className="text-xs font-extrabold">{opt.title}</div>
                  <div
                    className={`text-[10px] mt-0.5 ${
                      selected ? 'text-[#fef3c7]/80' : 'text-[#786446]'
                    }`}
                  >
                    {opt.sub}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Density (Low / Med / High) & Speed (Slow / Normal / Fast) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="p-2.5 rounded-xl bg-[#fffaf0] border border-[#f3e4c3] space-y-1.5">
            <div className="text-[10px] font-bold text-[#786446] uppercase tracking-wide flex items-center gap-1">
              <Layers className="w-3 h-3 text-[#d97706]" />
              <span>Particle Density (အနည်း / အများ)</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'low', label: 'Low' },
                  { id: 'medium', label: 'Med' },
                  { id: 'high', label: 'High' },
                ] as const
              ).map((opt) => {
                const active = settings.density === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleDensityChange(opt.id)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#d97706] border-[#d97706] text-white shadow-xs'
                        : 'bg-white border-[#e8cfa0] text-[#292012] hover:bg-[#fef3c7]/40'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-[#fffaf0] border border-[#f3e4c3] space-y-1.5">
            <div className="text-[10px] font-bold text-[#786446] uppercase tracking-wide flex items-center gap-1">
              <Gauge className="w-3 h-3 text-[#d97706]" />
              <span>Animation Speed (အမြန်နှုန်း)</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'slow', label: 'Slow' },
                  { id: 'normal', label: 'Normal' },
                  { id: 'fast', label: 'Fast' },
                ] as const
              ).map((opt) => {
                const active = settings.speed === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSpeedChange(opt.id)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#d97706] border-[#d97706] text-white shadow-xs'
                        : 'bg-white border-[#e8cfa0] text-[#292012] hover:bg-[#fef3c7]/40'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Independent Presentation Layer Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-0.5">
          <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#fffaf0] border border-[#f3e4c3] text-xs cursor-pointer">
            <div>
              <div className="font-bold text-[#292012]">Top Garland &amp; Lights</div>
              <div className="text-[10px] text-[#786446]">
                ထိပ်ပိုင်း မီးကြိုးနှင့် ပန်း/မီးပုံးတန်း ပြမည်
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.showTopGarland}
              onChange={(e) =>
                commitSettings(
                  { ...settings, showTopGarland: e.target.checked },
                  e.target.checked
                    ? 'Top Garland & String Lights ကို ဖွင့်လိုက်ပါပြီ။'
                    : 'Top Garland & String Lights ကို ပိတ်လိုက်ပါပြီ။',
                )
              }
              className="w-4 h-4 accent-[#d97706] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#fffaf0] border border-[#f3e4c3] text-xs cursor-pointer">
            <div>
              <div className="font-bold text-[#292012]">Background Particles</div>
              <div className="text-[10px] text-[#786446]">
                နှင်း/ပန်း/မီးပုံး/Confetti များ ပြမည်
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.showAmbientOverlay}
              onChange={(e) =>
                commitSettings(
                  { ...settings, showAmbientOverlay: e.target.checked },
                  e.target.checked
                    ? 'Background Particles ကို ဖွင့်လိုက်ပါပြီ။'
                    : 'Background Particles ကို ပိတ်လိုက်ပါပြီ။',
                )
              }
              className="w-4 h-4 accent-[#d97706] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#fffaf0] border border-[#f3e4c3] text-xs cursor-pointer">
            <div>
              <div className="font-bold text-[#292012] flex items-center gap-1">
                <ImageIcon className="w-3 h-3 text-[#d97706]" />
                <span>Custom Image (Optional)</span>
              </div>
              <div className="text-[10px] text-[#786446]">
                ပိတ်ထားပါက ပုံကတ်ကြီး မပြဘဲ သန့်ရှင်းစွာ ပြမည်
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.showHeroShowcase}
              onChange={(e) =>
                commitSettings(
                  { ...settings, showHeroShowcase: e.target.checked },
                  e.target.checked
                    ? 'Optional Custom Image Upload & Card ကို ဖွင့်လိုက်ပါပြီ။'
                    : 'Optional Custom Image Card ကို ပိတ်လိုက်ပါပြီ။',
                )
              }
              className="w-4 h-4 accent-[#d97706] shrink-0"
            />
          </label>
        </div>
      </div>

      {/* Section 2: Live Interactive Preview Stage */}
      <div className="bg-white border border-[#f3e4c3] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-[#292012] flex items-center gap-1.5">
              <Play className="w-3.5 h-3.5 text-[#d97706]" />
              <span>Live Preview Stage (စမ်းသပ်ကြည့်ရန်)</span>
            </h3>
            <p className="text-[11px] text-[#786446] mt-0.5">
              Occasion တစ်ခုချင်းစီ၏ Top Garland နှင့် Matching Effect ကို ချက်ချင်းပြောင်းလဲ စမ်းသပ်ကြည့်နိုင်ပါသည်။
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="Choose preset to preview"
              value={previewTarget.id}
              onChange={(e) => setPreviewPresetId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none"
            >
              {settings.presets.map((p) => (
                <option key={p.id} value={p.id}>
                  Preview: {p.name} ({p.effectType})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => handleActivateManualPreset(previewTarget)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#d97706] hover:brightness-95 text-white text-[11px] font-bold cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Activate on Storefront</span>
            </button>
          </div>
        </div>

        <SeasonalPreviewStage
          key={`stage-${previewTarget.id}-${previewTarget.effectType}-${settings.density}-${settings.speed}-${settings.showTopGarland}-${settings.showAmbientOverlay}-${settings.showHeroShowcase}`}
          preset={previewTarget}
          density={settings.density}
          speed={settings.speed}
          showTopGarland={settings.showTopGarland}
          showAmbientOverlay={settings.showAmbientOverlay}
          showCustomImage={settings.showHeroShowcase}
        />
      </div>

      {/* Section 3: 4 Built-in Occasion Slots */}
      <div className="bg-white border border-[#f3e4c3] rounded-2xl p-4 space-y-3">
        <div>
          <h3 className="text-xs font-bold text-[#292012]">
            Occasion Themes (4 Dedicated Seasonal Effects)
          </h3>
          <p className="text-[11px] text-[#786446] mt-0.5">
            တစ်ခုချင်းစီကို နှိပ်၍ Preview ကြည့်ခြင်း သို့မဟုတ် Manual Mode ဖြင့် Storefront တွင် ချက်ချင်းဖွင့်ခြင်း ပြုလုပ်နိုင်ပါသည်။
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {builtInPresets.map((slot) => {
            const isManualActive =
              settings.enabled &&
              settings.mode === 'manual' &&
              settings.activePresetId === slot.id;
            const isAutoDetectedNow =
              settings.enabled &&
              settings.mode === 'auto_date' &&
              dateInfo.season === slot.id;
            const isPreviewing = previewTarget.id === slot.id;
            const isUploading = uploadingSlotId === slot.id;

            return (
              <div
                key={slot.id}
                className={`rounded-2xl border p-3 space-y-2.5 transition-colors ${
                  isManualActive || isAutoDetectedNow
                    ? 'bg-[#fffaf0] border-[#d97706]'
                    : isPreviewing
                      ? 'bg-[#fffdf7] border-amber-400'
                      : 'bg-[#fdfaf3] border-[#e8cfa0]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-8 h-8 rounded-xl bg-[#fef3c7] text-[#b45309] flex items-center justify-center shrink-0">
                      <EffectBadgeIcon effectType={slot.effectType} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[#292012] flex items-center gap-1.5">
                        <span className="truncate">{slot.name}</span>
                        {(isManualActive || isAutoDetectedNow) && (
                          <span className="text-[10px] font-bold text-emerald-700">
                            · Live
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-[#786446] truncate">
                        {OCCASION_GARLAND_SUMMARY[slot.effectType]}
                      </div>
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-1 text-[10px] font-bold text-[#786446] cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={slot.enabled !== false}
                      onChange={(e) =>
                        handleUpdatePreset(slot.id, { enabled: e.target.checked })
                      }
                      className="w-3.5 h-3.5 accent-[#d97706]"
                    />
                    <span>Enabled</span>
                  </label>
                </div>

                {/* Optional Custom Image controls — hidden unless explicitly enabled */}
                {settings.showHeroShowcase && (
                  <div className="p-2.5 rounded-xl bg-white border border-[#e8cfa0] space-y-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-12 h-12 rounded-lg border border-[#e8cfa0] bg-[#fffaf0] overflow-hidden flex items-center justify-center shrink-0">
                        {slot.imageUrl ? (
                          <img
                            src={slot.imageUrl}
                            alt={slot.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <EffectBadgeIcon
                            effectType={slot.effectType}
                            className="w-4 h-4 text-[#9c8665]"
                          />
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <label className="px-2.5 py-1 rounded-lg bg-[#fef3c7] text-[#b45309] hover:brightness-95 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                            <ImagePlus className="w-3 h-3" />
                            <span>{isUploading ? 'Uploading...' : 'Upload Image'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={isUploading}
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (!file) return;
                                void uploadSeasonalAsset(
                                  file,
                                  (url) => {
                                    handleUpdatePreset(
                                      slot.id,
                                      { imageUrl: url },
                                      `${slot.name} ပုံ Upload တင်ပြီးပါပြီ။`,
                                    );
                                    setPreviewPresetId(slot.id);
                                  },
                                  (busy) => setUploadingSlotId(busy ? slot.id : null),
                                );
                              }}
                            />
                          </label>

                          {slot.imageUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdatePreset(
                                  slot.id,
                                  { imageUrl: undefined },
                                  `${slot.name} ပုံကို ဖယ်ရှားပြီးပါပြီ။`,
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[10px] font-bold cursor-pointer"
                            >
                              Clear Img
                            </button>
                          )}
                        </div>

                        <input
                          type="text"
                          value={slot.imageUrl || ''}
                          onChange={(e) => {
                            const rawVal = e.target.value;
                            const cleaned = rawVal.trim() ? sanitizeMediaUrl(rawVal) : undefined;
                            if (!rawVal.trim() || cleaned) {
                              handleUpdatePreset(slot.id, { imageUrl: cleaned });
                            } else {
                              setSettings((prev) => ({
                                ...prev,
                                presets: prev.presets.map((p) =>
                                  p.id === slot.id ? { ...p, imageUrl: rawVal } : p,
                                ),
                              }));
                            }
                          }}
                          placeholder="https://... optional image URL"
                          className="w-full px-2 py-1 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[11px] text-[#292012] outline-none focus:border-[#d97706]"
                        />
                      </div>
                    </div>

                    <input
                      type="text"
                      value={slot.subtitle || ''}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          presets: prev.presets.map((p) =>
                            p.id === slot.id ? { ...p, subtitle: e.target.value } : p,
                          ),
                        }))
                      }
                      onBlur={(e) =>
                        handleUpdatePreset(slot.id, {
                          subtitle: e.target.value.trim() || undefined,
                        })
                      }
                      placeholder="Optional caption text..."
                      className="w-full px-2.5 py-1 rounded-lg bg-[#fffaf0] border border-[#e8cfa0] text-[11px] text-[#292012] outline-none focus:border-[#d97706]"
                    />
                  </div>
                )}

                <div className="flex items-center justify-end gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewPresetId(slot.id)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                      isPreviewing
                        ? 'bg-amber-100 border-amber-300 text-amber-900'
                        : 'bg-white border-[#e8cfa0] text-[#292012] hover:bg-[#fffaf0]'
                    }`}
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => handleActivateManualPreset(slot)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      isManualActive
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#292012] text-[#fef3c7]'
                    }`}
                  >
                    {isManualActive ? 'Active (Manual)' : 'Use Now'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 4: Custom Event & Effect Presets */}
      <div className="bg-white border border-[#f3e4c3] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-[#292012]">
              Custom Event Presets ({customPresets.length})
            </h3>
            <p className="text-[11px] text-[#786446] mt-0.5">
              အထူး Promotion သို့မဟုတ် Custom Event များအတွက် နှစ်သက်ရာ Garland + Effect တွဲဖက်ဖန်တီးနိုင်ပါသည်။
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddCustomOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#d97706] hover:brightness-95 text-white text-[11px] font-bold cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{addCustomOpen ? 'Close Form' : 'Add Custom Preset'}</span>
          </button>
        </div>

        {addCustomOpen && (
          <form
            onSubmit={handleAddCustomPreset}
            className="p-3.5 rounded-xl bg-[#fffaf0] border border-[#e8cfa0] space-y-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-[#786446] mb-1">
                  Event / Preset Name
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Shop Anniversary Promo"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none focus:border-[#d97706]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#786446] mb-1">
                  Paired Garland &amp; Visual Effect
                </label>
                <select
                  value={newEffectType}
                  onChange={(e) =>
                    setNewEffectType(normalizeSeasonalEffectType(e.target.value))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs font-semibold text-[#292012] outline-none focus:border-[#d97706]"
                >
                  {SEASONAL_EFFECT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {settings.showHeroShowcase && (
              <>
                <div>
                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                    Subtitle / Caption (Optional)
                  </label>
                  <input
                    type="text"
                    value={newSubtitle}
                    onChange={(e) => setNewSubtitle(e.target.value)}
                    placeholder="e.g. Special Bonus Diamonds Weekend"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-[#786446] mb-1">
                    Custom Image URL or Upload (Optional)
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="text"
                      value={newImageUrl}
                      onChange={(e) => setNewImageUrl(e.target.value)}
                      placeholder="https://... or upload image"
                      className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none focus:border-[#d97706]"
                    />
                    <label className="px-3 py-1.5 rounded-lg bg-[#fef3c7] text-[#b45309] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0">
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>{isUploadingNewCustom ? 'Uploading...' : 'Upload Image'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={isUploadingNewCustom}
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          void uploadSeasonalAsset(
                            file,
                            (url) => setNewImageUrl(url),
                            setIsUploadingNewCustom,
                          );
                        }}
                      />
                    </label>
                  </div>
                </div>
              </>
            )}

            <div className="flex justify-end gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setAddCustomOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs font-bold text-[#786446] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-xs font-bold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Custom Preset</span>
              </button>
            </div>
          </form>
        )}

        {customPresets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#e8cfa0] bg-[#fffaf0] p-5 text-center">
            <p className="text-xs font-bold text-[#292012]">
              Custom Seasonal Preset မရှိသေးပါ။
            </p>
            <p className="text-[11px] text-[#786446] mt-0.5">
              &ldquo;Add Custom Preset&rdquo; ကိုနှိပ်ပြီး ကိုယ်ပိုင် Event များ ဖန်တီးနိုင်ပါသည်။
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {customPresets.map((preset) => {
              const isEditing = editingCustomId === preset.id;
              const isConfirmDelete = confirmDeleteCustomId === preset.id;
              const isManualActive =
                settings.enabled &&
                settings.mode === 'manual' &&
                settings.activePresetId === preset.id;

              return (
                <div
                  key={preset.id}
                  className={`rounded-2xl border p-3 space-y-2.5 ${
                    isManualActive
                      ? 'bg-[#fffaf0] border-[#d97706]'
                      : 'bg-[#fdfaf3] border-[#e8cfa0]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span className="w-9 h-9 rounded-xl border border-[#e8cfa0] bg-white flex items-center justify-center shrink-0">
                        <EffectBadgeIcon
                          effectType={preset.effectType}
                          className="w-4 h-4 text-[#b45309]"
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-[#292012] truncate">
                          {preset.name}
                        </div>
                        <div className="text-[10px] text-[#786446] truncate">
                          Effect:{' '}
                          {SEASONAL_EFFECT_OPTIONS.find((o) => o.value === preset.effectType)
                            ?.shortLabel || preset.effectType}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewPresetId(preset.id)}
                        className="px-2 py-1 rounded-lg bg-white border border-[#e8cfa0] text-[10px] font-bold text-[#292012] cursor-pointer"
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => handleActivateManualPreset(preset)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                          isManualActive
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[#292012] text-[#fef3c7]'
                        }`}
                      >
                        {isManualActive ? 'Active' : 'Use Now'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          isEditing
                            ? setEditingCustomId(null)
                            : startEditCustomPreset(preset)
                        }
                        className="p-1.5 rounded-lg bg-[#fef3c7] text-[#b45309] cursor-pointer"
                        aria-label={`Edit ${preset.name}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteCustomId(isConfirmDelete ? null : preset.id)
                        }
                        className="p-1.5 rounded-lg bg-white border border-red-200 text-red-600 cursor-pointer"
                        aria-label={`Delete ${preset.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isConfirmDelete && (
                    <div
                      role="alertdialog"
                      className="p-2.5 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between gap-2"
                    >
                      <span className="text-[11px] font-bold text-red-800">
                        Delete &ldquo;{preset.name}&rdquo;?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCustomId(null)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-red-200 text-[11px] font-bold text-[#292012] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomPreset(preset.id)}
                          className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                      </div>
                    </div>
                  )}

                  {isEditing && (
                    <div className="pt-2.5 border-t border-[#e8cfa0] space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="Preset Name"
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs font-bold text-[#292012] outline-none"
                        />
                        <select
                          value={editEffectType}
                          onChange={(e) =>
                            setEditEffectType(normalizeSeasonalEffectType(e.target.value))
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs font-semibold text-[#292012] outline-none"
                        >
                          {SEASONAL_EFFECT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {settings.showHeroShowcase && (
                        <>
                          <input
                            type="text"
                            value={editSubtitle}
                            onChange={(e) => setEditSubtitle(e.target.value)}
                            placeholder="Subtitle / Greeting (Optional)"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                          />

                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="text"
                              value={editImageUrl}
                              onChange={(e) => setEditImageUrl(e.target.value)}
                              placeholder="https://... optional image URL"
                              className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-white border border-[#e8cfa0] text-xs text-[#292012] outline-none"
                            />
                            <label className="px-2.5 py-1.5 rounded-lg bg-[#fef3c7] text-[#b45309] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                              <ImagePlus className="w-3.5 h-3.5" />
                              <span>
                                {isUploadingEditCustom ? 'Uploading...' : 'Upload'}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                disabled={isUploadingEditCustom}
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = '';
                                  if (!file) return;
                                  void uploadSeasonalAsset(
                                    file,
                                    (url) => setEditImageUrl(url),
                                    setIsUploadingEditCustom,
                                  );
                                }}
                              />
                            </label>
                          </div>
                        </>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleSaveCustomEdit(preset.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#292012] text-[#fef3c7] text-[11px] font-bold cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Save</span>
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
    </div>
  );
}
