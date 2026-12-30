import { useEffect, useState } from 'react';
import { Gamepad2, Infinity as InfinityIcon, RotateCcw, Save, Ticket } from 'lucide-react';
import { formatMmk } from '../data/catalog';
import type { GamesHubSettings, MiniGameId } from '../types/store';
import {
  GAME_REWARD_AMOUNTS,
  GAME_TICKET_PACKS,
  MAX_GAME_REWARD_MMK,
  MINI_GAME_ORDER,
  createDefaultGamesHubSettings,
  sanitizeGamesHubSettings,
} from '../utils/gamesHub';

interface AdminGamesHubPanelProps {
  settings?: GamesHubSettings;
  onSaveSettings: (next: GamesHubSettings) => void;
  onNotify: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

export function AdminGamesHubPanel({
  settings,
  onSaveSettings,
  onNotify,
}: AdminGamesHubPanelProps) {
  const [draft, setDraft] = useState<GamesHubSettings>(() =>
    sanitizeGamesHubSettings(settings || createDefaultGamesHubSettings()),
  );
  const [isDirty, setIsDirty] = useState(false);

  useEffect(() => {
    if (!isDirty && settings) {
      setDraft(sanitizeGamesHubSettings(settings));
    }
  }, [settings, isDirty]);

  const toggleGame = (id: MiniGameId) => {
    setDraft((prev) => ({
      ...prev,
      games: {
        ...prev.games,
        [id]: {
          ...prev.games[id],
          enabled: !prev.games[id].enabled,
        },
      },
    }));
    setIsDirty(true);
  };

  const handleSave = () => {
    const cleaned = sanitizeGamesHubSettings({
      ...draft,
      updatedAt: new Date().toISOString(),
    });
    setDraft(cleaned);
    onSaveSettings(cleaned);
    setIsDirty(false);
    onNotify('Games Hub (5 new games) settings saved.', 'success');
  };

  const handleResetAll = () => {
    setDraft(createDefaultGamesHubSettings());
    setIsDirty(true);
    onNotify('Reset to defaults. Click Save to apply.', 'info');
  };

  return (
    <div className="space-y-3.5">
      {/* Header */}
      <div className="bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-extrabold text-[var(--ink-main)]">
            <Gamepad2 className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0" />
            <span>Games Hub Controls (5 Ticket Games)</span>
          </div>
          <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
            Diamond Rain Catch · Lantern Sky Runner · Lethwei Combo Clash · Thingyan Splash Battle · Hero Memory Match
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetAll}
            className="min-h-[36px] px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[11px] font-bold text-[var(--ink-main)] inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Defaults
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="min-h-[36px] px-3.5 rounded-lg bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>
        </div>
      </div>

      {/* Locked Server Rules Summary */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 space-y-2.5">
        <div className="text-xs font-extrabold text-[var(--ink-main)] flex items-center gap-1.5">
          <Ticket className="w-4 h-4 text-amber-600" />
          <span>Server-Enforced Pricing &amp; Reward Rules</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          {GAME_TICKET_PACKS.map((p) => (
            <div
              key={p.id}
              className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 py-2 flex items-center justify-between"
            >
              <span className="font-bold text-[var(--ink-main)]">{p.label}</span>
              <span className="font-mono-num font-black text-[var(--theme-accent-text)]">
                {formatMmk(p.priceMmk)}
              </span>
            </div>
          ))}
        </div>
        <div className="text-[11px] text-[var(--ink-muted)] flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>Play cost: 1 ticket</span>
          <span>·</span>
          <span>
            Reward tiers: {GAME_REWARD_AMOUNTS.bronze} / {GAME_REWARD_AMOUNTS.silver} / {GAME_REWARD_AMOUNTS.gold} MMK (Hard max {MAX_GAME_REWARD_MMK} MMK)
          </span>
          <span>·</span>
          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
            <InfinityIcon className="w-3.5 h-3.5" />
            Unlimited plays (no daily cap)
          </span>
        </div>
      </div>

      {/* Master Toggle */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-extrabold text-[var(--ink-main)]">
            Master Games Hub Switch
          </div>
          <div className="text-[11px] text-[var(--ink-muted)]">
            Enable or temporarily pause all 5 Games Hub games
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setDraft((prev) => ({ ...prev, globalEnabled: !prev.globalEnabled }));
            setIsDirty(true);
          }}
          className={`min-h-[36px] px-4 rounded-xl text-xs font-extrabold cursor-pointer ${
            draft.globalEnabled ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
          }`}
        >
          {draft.globalEnabled ? 'Enabled' : 'Paused'}
        </button>
      </div>

      {/* Per-Game Toggle List */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl divide-y divide-[var(--border-soft)]">
        {MINI_GAME_ORDER.map((id) => {
          const g = draft.games[id];
          return (
            <div key={id} className="p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[var(--ink-main)]">
                  {g.name} — {g.myanmarName}
                </div>
                <div className="text-[11px] text-[var(--ink-muted)] font-mono-num">
                  Bronze {g.tierThresholds.bronze.toLocaleString()}+ ({GAME_REWARD_AMOUNTS.bronze.toLocaleString()}) · Silver {g.tierThresholds.silver.toLocaleString()}+ ({GAME_REWARD_AMOUNTS.silver.toLocaleString()}) · Gold {g.tierThresholds.gold.toLocaleString()}+ ({GAME_REWARD_AMOUNTS.gold.toLocaleString()} MMK)
                </div>
              </div>
              <button
                type="button"
                onClick={() => toggleGame(id)}
                className={`min-h-[34px] px-3.5 rounded-xl text-[11px] font-extrabold shrink-0 cursor-pointer ${
                  g.enabled
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)] border border-[var(--border-soft)]'
                }`}
              >
                {g.enabled ? 'Enabled' : 'Off'}
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-[11px] text-[var(--ink-muted)]">
          {isDirty ? 'Unsaved changes' : 'Saved & active'}
        </span>
        <button
          type="button"
          onClick={handleSave}
          className="min-h-[42px] px-5 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          Save Games Hub
        </button>
      </div>
    </div>
  );
}
