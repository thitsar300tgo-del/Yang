import { useEffect, useState } from 'react';
import { Gamepad2, Plus, RotateCcw, Save, ShieldAlert, Trash2 } from 'lucide-react';
import { formatMmk } from '../data/catalog';
import type {
  GamesHubSettings,
  MiniGameConfig,
  MiniGameId,
  PlinkoRiskLevel,
  SlotJackpotRule,
  WheelSegmentConfig,
} from '../types/store';
import {
  createDefaultGamesHubSettings,
  DEFAULT_WHEEL_COLORS,
  getImpliedRtpPercent,
  MINI_GAME_ORDER,
  normalizeMinesAllowedCounts,
  normalizeWheelSegments,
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
  const [selectedId, setSelectedId] = useState<MiniGameId>('golden777');
  const [isDirty, setIsDirty] = useState(false);

  useEffect(() => {
    if (!isDirty && settings) {
      setDraft(sanitizeGamesHubSettings(settings));
    }
  }, [settings, isDirty]);

  const active = draft.games[selectedId];

  const updateGame = (id: MiniGameId, patch: Partial<MiniGameConfig>) => {
    setDraft((prev) => ({
      ...prev,
      games: {
        ...prev.games,
        [id]: { ...prev.games[id], ...patch },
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
    onNotify('Games Hub settings (5 games) သိမ်းဆည်းပြီးပါပြီ။', 'success');
  };

  const handleResetAll = () => {
    const fresh = createDefaultGamesHubSettings();
    setDraft(fresh);
    setIsDirty(true);
    onNotify('Default settings ပြန်ချိန်ထားပါသည်။ Save ကိုနှိပ်ပြီး အတည်ပြုပါ။', 'info');
  };

  return (
    <div className="space-y-3.5">
      {/* Header */}
      <div className="bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-extrabold text-[var(--ink-main)]">
            <Gamepad2 className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0" />
            <span>5-Game Hub Controls</span>
          </div>
          <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
            Golden 777 · Aviator · Plinko · Mines 25 · Lucky Wheel အတွက် Min/Max Bet, Profit %, Payout Rules &amp; Jackpot Pool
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
            Save Games Config
          </button>
        </div>
      </div>

      {/* Master Toggle */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-extrabold text-[var(--ink-main)]">
            Master Games Hub Switch
          </div>
          <div className="text-[11px] text-[var(--ink-muted)]">
            ဂိမ်း (၅) မျိုးလုံးကို တစ်ချက်တည်း ဖွင့်/ပိတ်လုပ်နိုင်ပါသည်
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setDraft((prev) => ({ ...prev, globalEnabled: !prev.globalEnabled }));
            setIsDirty(true);
          }}
          className={`min-h-[36px] px-4 rounded-xl text-xs font-extrabold cursor-pointer transition-colors ${
            draft.globalEnabled
              ? 'bg-emerald-600 text-white'
              : 'bg-red-600 text-white'
          }`}
        >
          {draft.globalEnabled ? 'Enabled' : 'Disabled'}
        </button>
      </div>

      {/* 5-Game Selector */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
        {MINI_GAME_ORDER.map((id) => {
          const g = draft.games[id];
          const isActive = selectedId === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSelectedId(id)}
              className={`min-h-[42px] px-2 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] border-transparent'
                  : 'bg-[var(--bg-surface)] border-[var(--border-soft)] text-[var(--ink-main)]'
              }`}
            >
              {g.name}
              {!g.enabled && ' (Off)'}
            </button>
          );
        })}
      </div>

      {/* Active Game Editor */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-soft)]">
          <div>
            <div className="text-sm font-extrabold text-[var(--ink-main)]">
              {active.name} — {active.myanmarName}
            </div>
            <div className="text-[11px] text-[var(--ink-muted)]">
              {active.subtitle} · Implied RTP {getImpliedRtpPercent(active)}% · Live Jackpot {formatMmk(active.jackpotPoolMmk)} MMK
            </div>
          </div>
          <button
            type="button"
            onClick={() => updateGame(active.id, { enabled: !active.enabled })}
            className={`min-h-[36px] px-4 rounded-xl text-xs font-extrabold cursor-pointer ${
              active.enabled ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
            }`}
          >
            {active.enabled ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        {/* Bet Limits & Pool Cost */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-[var(--ink-muted)]">Min Bet (MMK)</span>
            <input
              type="number"
              min={100}
              max={100_000}
              value={active.minBetMmk}
              onChange={(e) => updateGame(active.id, { minBetMmk: Number(e.target.value) || 100 })}
              className="w-full min-h-[40px] rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 font-mono-num text-sm font-bold text-[var(--ink-main)]"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-[var(--ink-muted)]">Max Bet (MMK)</span>
            <input
              type="number"
              min={500}
              max={1_000_000}
              value={active.maxBetMmk}
              onChange={(e) => updateGame(active.id, { maxBetMmk: Number(e.target.value) || 500 })}
              className="w-full min-h-[40px] rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 font-mono-num text-sm font-bold text-[var(--ink-main)]"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-[var(--ink-muted)]">Cost / Pool Reserve (MMK)</span>
            <input
              type="number"
              min={0}
              step={5000}
              value={active.poolCostMmk}
              onChange={(e) => updateGame(active.id, { poolCostMmk: Number(e.target.value) || 0 })}
              className="w-full min-h-[40px] rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 font-mono-num text-sm font-bold text-[var(--ink-main)]"
            />
          </label>
        </div>

        {/* Target Profit % & Win/Loss Bias */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-soft)]">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[var(--ink-main)]">Target Profit %</span>
              <span className="font-mono-num font-bold text-[var(--theme-accent-text)]">
                {active.targetProfitPercent}% (RTP {getImpliedRtpPercent(active)}%)
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={35}
              value={active.targetProfitPercent}
              onChange={(e) =>
                updateGame(active.id, { targetProfitPercent: Number(e.target.value) })
              }
              className="w-full accent-[var(--theme-accent-bg)]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[var(--ink-main)]">Win / Loss Rule Bias</span>
              <span className="font-mono-num font-bold text-[var(--ink-main)]">
                {active.winBiasPercent > 0 ? `+${active.winBiasPercent}` : active.winBiasPercent}%
              </span>
            </div>
            <input
              type="range"
              min={-30}
              max={30}
              value={active.winBiasPercent}
              onChange={(e) => updateGame(active.id, { winBiasPercent: Number(e.target.value) })}
              className="w-full accent-[var(--theme-accent-bg)]"
            />
          </div>
        </div>

        {/* Payout Bonus, Double-Up / 0x Risk & Multiplier Cap */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[var(--border-soft)]">
          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-[var(--ink-muted)]">
              Win Payout Bonus (%)
            </span>
            <input
              type="number"
              min={0}
              max={50}
              value={active.payoutBonusPercent}
              onChange={(e) =>
                updateGame(active.id, { payoutBonusPercent: Number(e.target.value) || 0 })
              }
              className="w-full min-h-[40px] rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 font-mono-num text-sm font-bold text-[var(--ink-main)]"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-[var(--ink-muted)]">
              Cash-out / Multiplier Cap (x)
            </span>
            <input
              type="number"
              min={2}
              max={200}
              step="0.5"
              value={active.multiplierCap}
              onChange={(e) =>
                updateGame(active.id, { multiplierCap: Number(e.target.value) || 2 })
              }
              className="w-full min-h-[40px] rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 font-mono-num text-sm font-bold text-[var(--ink-main)]"
            />
          </label>

          {active.id === 'luckyWheel' ? (
            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-[var(--ink-muted)]">
                0x Risk Chance (%)
              </span>
              <input
                type="number"
                min={5}
                max={75}
                value={active.zeroRiskChancePercent}
                onChange={(e) =>
                  updateGame(active.id, { zeroRiskChancePercent: Number(e.target.value) || 30 })
                }
                className="w-full min-h-[40px] rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 font-mono-num text-sm font-bold text-[var(--ink-main)]"
              />
            </label>
          ) : (
            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-[var(--ink-muted)]">
                Double-Up Win Odds (%)
              </span>
              <input
                type="number"
                min={10}
                max={85}
                value={active.doubleUpOddsPercent}
                onChange={(e) =>
                  updateGame(active.id, { doubleUpOddsPercent: Number(e.target.value) || 45 })
                }
                className="w-full min-h-[40px] rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 font-mono-num text-sm font-bold text-[var(--ink-main)]"
              />
            </label>
          )}
        </div>

        {/* Jackpot Pool Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[var(--border-soft)]">
          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-[var(--ink-muted)]">
              Jackpot Pool (MMK)
            </span>
            <input
              type="number"
              min={0}
              step={10_000}
              value={active.jackpotPoolMmk}
              onChange={(e) =>
                updateGame(active.id, { jackpotPoolMmk: Number(e.target.value) || 0 })
              }
              className="w-full min-h-[40px] rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 font-mono-num text-sm font-bold text-[var(--ink-main)]"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-[var(--ink-muted)]">
              Pool Contribution (% / bet)
            </span>
            <input
              type="number"
              min={0}
              max={20}
              step="0.5"
              value={active.jackpotContributionPercent}
              onChange={(e) =>
                updateGame(active.id, {
                  jackpotContributionPercent: Number(e.target.value) || 0,
                })
              }
              className="w-full min-h-[40px] rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 font-mono-num text-sm font-bold text-[var(--ink-main)]"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-[var(--ink-muted)]">
              Jackpot Trigger Odds (%)
            </span>
            <input
              type="number"
              min={0}
              max={10}
              step="0.1"
              value={active.jackpotTriggerChancePercent}
              onChange={(e) =>
                updateGame(active.id, {
                  jackpotTriggerChancePercent: Number(e.target.value) || 0,
                })
              }
              className="w-full min-h-[40px] rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 font-mono-num text-sm font-bold text-[var(--ink-main)]"
            />
          </label>
        </div>

        {/* Per-Game Loss / Bomb / Risk Slots Section */}
        <div className="pt-3 border-t border-[var(--border-soft)] space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--ink-main)]">
            <ShieldAlert className="w-4 h-4 text-rose-500 shrink-0" />
            <span>ရှုံးစေမယ့် အကွက် / အန္တရာယ် (Loss / Bomb / Risk Slots)</span>
          </div>

          {active.id === 'mines25' && (() => {
            const minM = active.minesMinCount ?? 1;
            const maxM = active.minesMaxCount ?? 15;
            const allowed = normalizeMinesAllowedCounts(active.minesAllowedCounts, minM, maxM);
            const presets = [1, 2, 3, 5, 7, 10, 12, 15, 20];
            const toggleMine = (cnt: number) => {
              const exists = allowed.includes(cnt);
              const next = exists ? allowed.filter((x) => x !== cnt) : [...allowed, cnt].sort((a, b) => a - b);
              if (next.length === 0) return;
              updateGame('mines25', {
                minesAllowedCounts: next.slice(0, 6),
                minesDefaultCount: next.includes(active.minesDefaultCount ?? 3)
                  ? active.minesDefaultCount
                  : next[0],
              });
            };
            return (
              <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] p-3 space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1 block">
                    <span className="text-[10px] font-bold text-[var(--ink-muted)]">Min Bombs</span>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={minM}
                      onChange={(e) => {
                        const v = Math.min(20, Math.max(1, Number(e.target.value) || 1));
                        const nm = Math.max(v, maxM);
                        updateGame('mines25', {
                          minesMinCount: v,
                          minesMaxCount: nm,
                          minesAllowedCounts: normalizeMinesAllowedCounts(allowed, v, nm),
                        });
                      }}
                      className="w-full min-h-[36px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] px-2 font-mono-num text-xs font-bold text-[var(--ink-main)]"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-[10px] font-bold text-[var(--ink-muted)]">Max Bombs</span>
                    <input
                      type="number"
                      min={minM}
                      max={24}
                      value={maxM}
                      onChange={(e) => {
                        const v = Math.min(24, Math.max(minM, Number(e.target.value) || minM));
                        updateGame('mines25', {
                          minesMaxCount: v,
                          minesAllowedCounts: normalizeMinesAllowedCounts(allowed, minM, v),
                        });
                      }}
                      className="w-full min-h-[36px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] px-2 font-mono-num text-xs font-bold text-[var(--ink-main)]"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-[10px] font-bold text-[var(--ink-muted)]">Default Bombs</span>
                    <select
                      value={active.minesDefaultCount ?? allowed[0]}
                      onChange={(e) =>
                        updateGame('mines25', { minesDefaultCount: Number(e.target.value) })
                      }
                      className="w-full min-h-[36px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] px-2 font-mono-num text-xs font-bold text-[var(--ink-main)]"
                    >
                      {allowed.map((c) => (
                        <option key={c} value={c}>
                          {c} 💣
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="space-y-1">
                  <div className="text-[10px] font-bold text-[var(--ink-muted)]">
                    Allowed Bomb Buttons (max 6 chips)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {presets.map((c) => {
                      const inRange = c >= minM && c <= maxM;
                      const selected = allowed.includes(c);
                      return (
                        <button
                          key={c}
                          type="button"
                          disabled={!inRange}
                          onClick={() => toggleMine(c)}
                          className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-mono-num font-bold cursor-pointer disabled:opacity-35 ${
                            selected
                              ? 'bg-rose-600 text-white border-rose-500'
                              : 'bg-[var(--bg-surface)] border-[var(--border-soft)] text-[var(--ink-main)]'
                          }`}
                        >
                          {c} 💣
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}

          {active.id === 'luckyWheel' && (() => {
            const segs = normalizeWheelSegments(active.wheelSegments);
            const totalW = segs.reduce((s, x) => s + x.weight, 0) || 1;
            const updateSeg = (idx: number, patch: Partial<WheelSegmentConfig>) => {
              const next = segs.map((item, i) => (i === idx ? { ...item, ...patch } : item));
              updateGame('luckyWheel', { wheelSegments: next });
            };
            const addSeg = () => {
              if (segs.length >= 16) return;
              const next: WheelSegmentConfig[] = [
                ...segs,
                {
                  id: `seg-${Date.now()}`,
                  label: '0x',
                  mult: 0,
                  weight: 10,
                  isLoss: true,
                  color: DEFAULT_WHEEL_COLORS[segs.length % DEFAULT_WHEEL_COLORS.length],
                },
              ];
              updateGame('luckyWheel', { wheelSegments: next });
            };
            const removeSeg = (idx: number) => {
              if (segs.length <= 2) return;
              updateGame('luckyWheel', { wheelSegments: segs.filter((_, i) => i !== idx) });
            };
            return (
              <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[var(--ink-muted)]">
                    Segments ({segs.length}) · Lose/0x: {segs.filter((x) => x.isLoss || x.mult <= 0).length} slots
                  </span>
                  <button
                    type="button"
                    disabled={segs.length >= 16}
                    onClick={addSeg}
                    className="min-h-[30px] px-2.5 rounded-lg bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Slot
                  </button>
                </div>

                <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-0.5">
                  {segs.map((seg, i) => {
                    const pct = ((seg.weight / totalW) * 100).toFixed(1);
                    return (
                      <div
                        key={seg.id}
                        className="grid grid-cols-[1fr_64px_64px_auto_auto] gap-1.5 items-center bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg p-1.5"
                      >
                        <input
                          type="text"
                          value={seg.label}
                          onChange={(e) => updateSeg(i, { label: e.target.value })}
                          placeholder="Label"
                          className="min-w-0 min-h-[32px] rounded bg-[var(--bg-subtle)] px-2 text-[11px] font-bold text-[var(--ink-main)]"
                        />
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          max={200}
                          disabled={Boolean(seg.isLoss)}
                          value={seg.isLoss ? 0 : seg.mult}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 0;
                            updateSeg(i, { mult: v, isLoss: v <= 0 });
                          }}
                          title="Multiplier"
                          className="min-h-[32px] rounded bg-[var(--bg-subtle)] px-1.5 font-mono-num text-[11px] font-bold text-[var(--ink-main)] disabled:opacity-45"
                        />
                        <div className="relative">
                          <input
                            type="number"
                            step="1"
                            min={0.5}
                            max={100}
                            value={seg.weight}
                            onChange={(e) =>
                              updateSeg(i, { weight: Math.max(0.5, Number(e.target.value) || 1) })
                            }
                            title={`Weight (${pct}%)`}
                            className="w-full min-h-[32px] rounded bg-[var(--bg-subtle)] px-1.5 font-mono-num text-[11px] font-bold text-[var(--ink-main)]"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateSeg(i, {
                              isLoss: !seg.isLoss,
                              mult: !seg.isLoss ? 0 : seg.mult || 1.5,
                              label: !seg.isLoss ? '0x' : `${seg.mult || 1.5}x`,
                            })
                          }
                          title={`Chance: ${pct}%`}
                          className={`min-h-[32px] px-2 rounded text-[10px] font-extrabold cursor-pointer ${
                            seg.isLoss ? 'bg-rose-600 text-white' : 'bg-emerald-600/15 text-emerald-700'
                          }`}
                        >
                          {seg.isLoss ? `0x ${pct}%` : `${pct}%`}
                        </button>
                        <button
                          type="button"
                          disabled={segs.length <= 2}
                          onClick={() => removeSeg(i)}
                          aria-label="Remove slot"
                          className="w-7 h-7 rounded flex items-center justify-center text-rose-500 hover:bg-rose-50 cursor-pointer disabled:opacity-30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {active.id === 'aviator' && (
            <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[var(--ink-main)]">
                  Early Crash / Instant Bust (1.00x–1.18x)
                </span>
                <span className="font-mono-num font-bold text-rose-600">
                  {active.aviatorEarlyCrashPercent ?? 12}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={60}
                value={active.aviatorEarlyCrashPercent ?? 12}
                onChange={(e) =>
                  updateGame('aviator', { aviatorEarlyCrashPercent: Number(e.target.value) })
                }
                className="w-full accent-rose-600"
              />
              <p className="text-[10px] text-[var(--ink-muted)]">
                Max Multiplier Cap ကို အပေါ်က Cash-out / Multiplier Cap ({active.multiplierCap}x) မှာ တိုက်ရိုက် ချိန်ညှိနိုင်ပါသည်။
              </p>
            </div>
          )}

          {active.id === 'plinko' && (
            <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] p-3 space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[var(--ink-main)]">
                    Low/Loss Bucket Weight (0.3x / 0.6x)
                  </span>
                  <span className="font-mono-num font-bold text-rose-600">
                    {active.plinkoLowBucketWeightPercent ?? 55}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={95}
                  value={active.plinkoLowBucketWeightPercent ?? 55}
                  onChange={(e) =>
                    updateGame('plinko', { plinkoLowBucketWeightPercent: Number(e.target.value) })
                  }
                  className="w-full accent-rose-600"
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[var(--ink-main)]">Default Risk Level</span>
                <div className="grid grid-cols-3 gap-1">
                  {(['low', 'medium', 'high'] as PlinkoRiskLevel[]).map((rk) => (
                    <button
                      key={rk}
                      type="button"
                      onClick={() => updateGame('plinko', { plinkoDefaultRisk: rk })}
                      className={`min-h-[30px] px-2.5 rounded-lg border text-[10px] font-extrabold uppercase cursor-pointer ${
                        (active.plinkoDefaultRisk ?? 'high') === rk
                          ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] border-transparent'
                          : 'bg-[var(--bg-surface)] border-[var(--border-soft)] text-[var(--ink-main)]'
                      }`}
                    >
                      {rk}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {active.id === 'golden777' && (
            <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] p-3 space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[var(--ink-main)]">
                    No-Win / Blank Spin Weight
                  </span>
                  <span className="font-mono-num font-bold text-rose-600">
                    {active.slotNoWinWeightPercent ?? 58}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={95}
                  value={active.slotNoWinWeightPercent ?? 58}
                  onChange={(e) =>
                    updateGame('golden777', { slotNoWinWeightPercent: Number(e.target.value) })
                  }
                  className="w-full accent-rose-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 block">
                  <span className="text-[11px] font-bold text-[var(--ink-muted)]">
                    Jackpot Trigger Rule
                  </span>
                  <select
                    value={active.slotJackpotRule ?? 'random_odds'}
                    onChange={(e) =>
                      updateGame('golden777', {
                        slotJackpotRule: e.target.value as SlotJackpotRule,
                      })
                    }
                    className="w-full min-h-[38px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] px-2.5 text-xs font-bold text-[var(--ink-main)]"
                  >
                    <option value="random_odds">Random Odds %</option>
                    <option value="min_bet_threshold">Min Bet Threshold</option>
                    <option value="high_streak">After 12+ Spin Streak</option>
                  </select>
                </label>

                {(active.slotJackpotRule ?? 'random_odds') === 'min_bet_threshold' && (
                  <label className="space-y-1 block">
                    <span className="text-[11px] font-bold text-[var(--ink-muted)]">
                      Jackpot Min Bet (MMK)
                    </span>
                    <input
                      type="number"
                      min={100}
                      step={500}
                      value={active.slotJackpotMinBetMmk ?? 1000}
                      onChange={(e) =>
                        updateGame('golden777', {
                          slotJackpotMinBetMmk: Number(e.target.value) || 500,
                        })
                      }
                      className="w-full min-h-[38px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] px-2.5 font-mono-num text-xs font-bold text-[var(--ink-main)]"
                    />
                  </label>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Save */}
        <div className="pt-2 border-t border-[var(--border-soft)] flex items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--ink-muted)]">
            {isDirty ? 'Unsaved changes · Save နှိပ်ပြီး အတည်ပြုပါ' : 'Saved & live in Games Hub'}
          </span>
          <button
            type="button"
            onClick={handleSave}
            className="min-h-[42px] px-5 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Save All 5 Games
          </button>
        </div>
      </div>
    </div>
  );
}
