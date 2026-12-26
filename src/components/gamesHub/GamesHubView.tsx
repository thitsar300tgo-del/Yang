import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Lock, Play, Volume2, VolumeX, Wallet } from 'lucide-react';
import { formatMmk } from '../../data/catalog';
import type { GamesHubSettings, MiniGameId, UserAccount } from '../../types/store';
import { gamesAudio } from '../../utils/gamesAudio';
import {
  DEFAULT_GAMES_HUB_SETTINGS,
  getImpliedRtpPercent,
  MINI_GAME_ORDER,
  sanitizeGamesHubSettings,
} from '../../utils/gamesHub';
import type { MiniGameRoundPayload, MiniGameSettlement } from './gameTypes';

const AviatorPanel = lazy(() =>
  import('./AviatorPanel').then((m) => ({ default: m.AviatorPanel })),
);
const Golden777Panel = lazy(() =>
  import('./Golden777Panel').then((m) => ({ default: m.Golden777Panel })),
);
const LuckyWheelPanel = lazy(() =>
  import('./LuckyWheelPanel').then((m) => ({ default: m.LuckyWheelPanel })),
);
const Mines25Panel = lazy(() =>
  import('./Mines25Panel').then((m) => ({ default: m.Mines25Panel })),
);
const PlinkoPanel = lazy(() =>
  import('./PlinkoPanel').then((m) => ({ default: m.PlinkoPanel })),
);

interface GamesHubViewProps {
  settings?: GamesHubSettings;
  user: UserAccount | null;
  walletBalance: number;
  onAdjustLiveWallet: (deltaMmk: number, summary: string) => void;
  onSettleGameRound?: (params: {
    action: 'reserve' | 'settle' | 'refund';
    roundId: string;
    gameId: string;
    stakeMmk: number;
    payoutMmk?: number;
    summary?: string;
  }) => Promise<{ ok: boolean; walletBalance?: number; duplicate?: boolean; error?: string }>;
  onUpdateSettings: (next: GamesHubSettings) => void;
  onRequireLogin: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warn' | 'error') => void;
}

interface RecentPlay {
  id: string;
  gameName: string;
  stakeMmk: number;
  mult: number;
  payoutMmk: number;
  summary: string;
}

const LOG_STORAGE_KEY = 'yy_gameshub_recent_v1';

export function GamesHubView({
  settings,
  user,
  walletBalance,
  onAdjustLiveWallet,
  onSettleGameRound,
  onUpdateSettings,
  onRequireLogin,
  onNotify,
}: GamesHubViewProps) {
  const hub = sanitizeGamesHubSettings(settings || DEFAULT_GAMES_HUB_SETTINGS);

  const [selectedId, setSelectedId] = useState<MiniGameId | null>(null);
  const [muted, setMuted] = useState(() => gamesAudio.isMuted());
  const [recentPlays, setRecentPlays] = useState<RecentPlay[]>(() => {
    try {
      const raw = JSON.parse(window.localStorage.getItem(LOG_STORAGE_KEY) || '[]');
      return Array.isArray(raw) ? raw.slice(0, 12) : [];
    } catch {
      return [];
    }
  });

  const lastSavedPlaysRef = useRef<string>('');
  const didMountPlaysRef = useRef(false);
  const activeRoundByGameRef = useRef<
    Record<string, { roundId: string; stakeMmk: number; reservePromise?: Promise<{ ok: boolean }> }>
  >({});
  const settledRoundIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!didMountPlaysRef.current) {
      didMountPlaysRef.current = true;
      try {
        lastSavedPlaysRef.current = JSON.stringify(recentPlays);
      } catch {
        lastSavedPlaysRef.current = '';
      }
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        const serialized = JSON.stringify(recentPlays);
        if (serialized !== lastSavedPlaysRef.current) {
          lastSavedPlaysRef.current = serialized;
          window.localStorage.setItem(LOG_STORAGE_KEY, serialized);
        }
      } catch {
        // ignore storage quota errors
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [recentPlays]);

  const handleToggleMute = () => {
    const next = gamesAudio.toggleMute();
    setMuted(next);
    onNotify(next ? 'Game SFX muted.' : 'Game SFX enabled.', 'info');
  };

  const handleReserveStake = useCallback(
    (gameId: MiniGameId, stakeMmk: number): { ok: boolean; error?: string } => {
      const cfg = hub.games[gameId];
      if (!hub.globalEnabled || !cfg.enabled) {
        return { ok: false, error: `${cfg.name} ကို ယာယီပိတ်ထားပါသည်။` };
      }
      if (!user) {
        onRequireLogin();
        return { ok: false, error: 'Live Wallet ဖြင့် ကစားရန် အရင် Login ဝင်ပါ။' };
      }
      const cleanStake = Math.round(stakeMmk);
      if (cleanStake < cfg.minBetMmk || cleanStake > cfg.maxBetMmk) {
        return {
          ok: false,
          error: `Bet must be ${formatMmk(cfg.minBetMmk)} – ${formatMmk(cfg.maxBetMmk)} MMK.`,
        };
      }
      if (cleanStake > walletBalance) {
        return { ok: false, error: 'MMK Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။' };
      }

      const roundId = `rnd-${gameId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      if (onSettleGameRound) {
        const reservePromise = onSettleGameRound({
          action: 'reserve',
          roundId,
          gameId,
          stakeMmk: cleanStake,
          summary: `${cfg.name} bet`,
        }).then((res) => {
          if (!res.ok) {
            if (activeRoundByGameRef.current[gameId]?.roundId === roundId) {
              delete activeRoundByGameRef.current[gameId];
            }
            onNotify(res.error || 'Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။', 'error');
          }
          return res;
        });
        activeRoundByGameRef.current[gameId] = { roundId, stakeMmk: cleanStake, reservePromise };
      } else {
        activeRoundByGameRef.current[gameId] = { roundId, stakeMmk: cleanStake };
        onAdjustLiveWallet(-cleanStake, `${cfg.name} bet`);
      }

      const contrib = Math.round((cleanStake * cfg.jackpotContributionPercent) / 100);
      if (contrib > 0) {
        onUpdateSettings({
          ...hub,
          updatedAt: new Date().toISOString(),
          games: {
            ...hub.games,
            [gameId]: { ...cfg, jackpotPoolMmk: cfg.jackpotPoolMmk + contrib },
          },
        });
      }

      return { ok: true };
    },
    [hub, onAdjustLiveWallet, onNotify, onRequireLogin, onSettleGameRound, onUpdateSettings, user, walletBalance],
  );

  const handleSettleRound = useCallback(
    (payload: MiniGameRoundPayload): MiniGameSettlement => {
      const cfg = hub.games[payload.gameId];
      const activeRound = activeRoundByGameRef.current[payload.gameId];
      const resolvedRoundId =
        payload.roundId ||
        activeRound?.roundId ||
        `rnd-${payload.gameId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      // Prevent duplicate settlement of the same roundId
      if (settledRoundIdsRef.current.has(resolvedRoundId)) {
        return {
          ok: true,
          appliedMultiplier: 0,
          payoutMmk: 0,
          bonusMmk: 0,
          jackpotWonMmk: 0,
          capped: false,
        };
      }
      settledRoundIdsRef.current.add(resolvedRoundId);
      if (settledRoundIdsRef.current.size > 200) {
        const oldest = settledRoundIdsRef.current.values().next().value;
        if (oldest) settledRoundIdsRef.current.delete(oldest);
      }
      delete activeRoundByGameRef.current[payload.gameId];

      const capped = payload.rawMultiplier > cfg.multiplierCap;
      const mult = Number(Math.min(Math.max(0, payload.rawMultiplier), cfg.multiplierCap).toFixed(2));
      const basePayout = Math.round(payload.stakeMmk * mult);
      const bonusMmk =
        basePayout > 0
          ? Math.round(
              Math.max(basePayout - payload.stakeMmk, basePayout * 0.4) *
                (cfg.payoutBonusPercent / 100),
            )
          : 0;

      let jackpotWonMmk = 0;
      if (payload.isJackpot && cfg.jackpotPoolMmk > 0) {
        jackpotWonMmk = Math.round(cfg.jackpotPoolMmk);
        onUpdateSettings({
          ...hub,
          updatedAt: new Date().toISOString(),
          games: {
            ...hub.games,
            [payload.gameId]: { ...cfg, jackpotPoolMmk: 0 },
          },
        });
      }

      const total = basePayout + bonusMmk + jackpotWonMmk;
      if (onSettleGameRound) {
        const pendingReserve = activeRound?.reservePromise;
        void (async () => {
          if (pendingReserve) {
            const reserveRes = await pendingReserve;
            if (!reserveRes.ok) return;
          }
          const res = await onSettleGameRound({
            action: 'settle',
            roundId: resolvedRoundId,
            gameId: payload.gameId,
            stakeMmk: Math.round(payload.stakeMmk),
            payoutMmk: total,
            summary: `${cfg.name} payout (${mult}x)`,
          });
          if (!res.ok && total > 0) {
            onNotify(res.error || 'Round settlement sync error.', 'warn');
          }
        })();
      } else if (total > 0) {
        onAdjustLiveWallet(total, `${cfg.name} payout (${mult}x)`);
      }

      setRecentPlays((prev) =>
        [
          {
            id: resolvedRoundId,
            gameName: cfg.name,
            stakeMmk: payload.stakeMmk,
            mult,
            payoutMmk: total,
            summary: payload.summary,
          },
          ...prev,
        ].slice(0, 12),
      );

      return { ok: true, appliedMultiplier: mult, payoutMmk: total, bonusMmk, jackpotWonMmk, capped };
    },
    [hub, onAdjustLiveWallet, onNotify, onSettleGameRound, onUpdateSettings],
  );

  const selectedConfig = selectedId ? hub.games[selectedId] : null;

  const renderGame = () => {
    if (!selectedConfig) return null;
    if (!hub.globalEnabled || !selectedConfig.enabled) {
      return (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-8 text-center space-y-3">
          <Lock className="w-8 h-8 mx-auto text-[var(--ink-muted)]" />
          <p className="text-sm font-bold text-[var(--ink-main)]">
            {selectedConfig.name} ကို Admin မှ ယာယီပိတ်ထားပါသည်။
          </p>
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="px-4 py-2 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold cursor-pointer"
          >
            ← နောက်သို့
          </button>
        </div>
      );
    }

    const props = {
      config: selectedConfig,
      mode: 'live' as const,
      balance: walletBalance,
      muted,
      onToggleMute: handleToggleMute,
      onBack: () => setSelectedId(null),
      onReserveStake: handleReserveStake,
      onSettleRound: handleSettleRound,
      onNotify,
    };

    const fallback = (
      <div className="rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-soft)] py-16 flex items-center justify-center">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ink-muted)]">
          <Loader2 className="w-4 h-4 animate-spin text-[var(--theme-accent-text)]" />
          <span>Loading game...</span>
        </div>
      </div>
    );

    const content = (() => {
      switch (selectedConfig.id) {
        case 'golden777':
          return <Golden777Panel {...props} />;
        case 'aviator':
          return <AviatorPanel {...props} />;
        case 'plinko':
          return <PlinkoPanel {...props} />;
        case 'mines25':
          return <Mines25Panel {...props} />;
        case 'luckyWheel':
          return <LuckyWheelPanel {...props} />;
        default:
          return null;
      }
    })();

    return <Suspense fallback={fallback}>{content}</Suspense>;
  };

  return (
    <div className="space-y-4">
      {!selectedConfig && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-[var(--ink-main)]">
                Games Hub (5 Games)
              </h1>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Golden 777 · Aviator · Plinko · Mines 25 · Lucky Wheel
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
              className="w-10 h-10 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] flex items-center justify-center text-[var(--theme-accent-text)] cursor-pointer shrink-0"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-soft)]">
            <div className="inline-flex items-center gap-1.5 px-3 min-h-[34px] rounded-xl bg-emerald-600/15 border border-emerald-500/35 text-xs font-extrabold text-emerald-700">
              <Wallet className="w-3.5 h-3.5" />
              <span>Live Wallet</span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="font-mono-num text-sm font-extrabold text-[var(--ink-main)]">
                {formatMmk(walletBalance)} MMK
              </span>
              {!user && (
                <button
                  type="button"
                  onClick={onRequireLogin}
                  className="text-[11px] font-bold text-[var(--theme-accent-text)] hover:underline cursor-pointer"
                >
                  Login
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {selectedConfig ? (
        <div className="max-w-[440px] mx-auto">{renderGame()}</div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {MINI_GAME_ORDER.map((id) => {
              const g = hub.games[id];
              const locked = !hub.globalEnabled || !g.enabled;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    gamesAudio.click();
                    setSelectedId(id);
                  }}
                  className={`group text-left bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl overflow-hidden shadow-xs transition-all cursor-pointer flex flex-col ${
                    locked ? 'opacity-70' : 'hover:border-[var(--theme-accent-bg)] active:scale-[0.985]'
                  }`}
                >
                  <div className="relative aspect-square w-full bg-[#120b20] overflow-hidden">
                    <img
                      src={g.image}
                      alt={g.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                    />
                    <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />
                    {locked && (
                      <div className="absolute inset-0 bg-black/65 flex flex-col items-center justify-center gap-1 text-white">
                        <Lock className="w-5 h-5" />
                        <span className="text-[11px] font-bold">Locked</span>
                      </div>
                    )}
                    <div className="absolute bottom-2 left-2.5 right-2.5 flex items-end justify-between gap-1">
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-extrabold text-white truncate">
                          {g.name}
                        </div>
                        <div className="text-[10px] text-amber-300 truncate">{g.subtitle}</div>
                      </div>
                      {!locked && (
                        <span className="w-7 h-7 rounded-full bg-amber-400 text-stone-950 flex items-center justify-center shrink-0">
                          <Play className="w-3 h-3 fill-current ml-0.5" />
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="px-2.5 py-2 flex items-center justify-between text-[10px] text-[var(--ink-muted)] font-mono-num">
                    <span>RTP {getImpliedRtpPercent(g)}%</span>
                    <span>JP {formatMmk(g.jackpotPoolMmk)}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {recentPlays.length > 0 && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 space-y-2">
              <div className="text-xs font-extrabold text-[var(--ink-main)]">Recent Plays</div>
              <div className="divide-y divide-[var(--border-soft)]">
                {recentPlays.slice(0, 5).map((r) => (
                  <div key={r.id} className="py-2 flex items-center justify-between text-xs gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--ink-main)] truncate">{r.gameName}</div>
                      <div className="text-[10px] text-[var(--ink-muted)] truncate">{r.summary}</div>
                    </div>
                    <span
                      className={`font-mono-num font-bold shrink-0 ${
                        r.payoutMmk >= r.stakeMmk ? 'text-emerald-600' : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      {r.mult}x
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
