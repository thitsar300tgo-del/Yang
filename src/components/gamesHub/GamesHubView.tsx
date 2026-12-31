import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  Gamepad2,
  Infinity as InfinityIcon,
  Loader2,
  RefreshCw,
  Sparkles,
  Ticket,
  Trophy,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react';
import { formatMmk } from '../../data/catalog';
import type {
  ActiveMiniGameId,
  GameSessionSummary,
  GamesHubSettings,
  HubSpinEntryType,
  HubSpinHistoryRecord,
  HubSpinSegment,
  MiniGameId,
  TicketPackId,
  UserAccount,
} from '../../types/store';
import { gamesAudio } from '../../utils/gamesAudio';
import {
  GAME_REWARD_AMOUNTS,
  GAME_TICKET_PACKS,
  MAX_GAME_REWARD_MMK,
  MINI_GAME_ORDER,
  TICKET_PRICE_MMK,
  getMiniGameConfig,
  sanitizeGamesHubSettings,
} from '../../utils/gamesHub';
import { HUB_SPIN_SEGMENT_MAP, HUB_SPIN_SEGMENTS } from '../../utils/spinWheel';
import { FullScreenArcadeGame } from './FullScreenArcadeGame';
import { SpinWheelGame } from './SpinWheelGame';
import { MINI_GAME_ARTWORK } from './gameArtwork';
import type { ArcadeSessionResult } from './gameTypes';

interface GamesHubViewProps {
  settings?: GamesHubSettings;
  user: UserAccount | null;
  walletBalance: number;
  ticketBalance: number;
  spinChanceBalance: number;
  recentSessions: GameSessionSummary[];
  recentSpins: HubSpinHistoryRecord[];
  spinSegments: HubSpinSegment[];
  isLoadingGames: boolean;
  onRefreshGames: () => void | Promise<void>;
  onBuyTickets: (packId: TicketPackId) => Promise<{
    ok: boolean;
    walletBalance?: number;
    ticketBalance?: number;
    error?: string;
  }>;
  onPlaySpinWheel: (requestId?: string) => Promise<{
    ok: boolean;
    duplicate?: boolean;
    spin?: HubSpinHistoryRecord;
    segment?: HubSpinSegment;
    segmentIndex?: number;
    entryType?: HubSpinEntryType;
    walletBalance?: number;
    ticketBalance?: number;
    spinChanceBalance?: number;
    insufficientBalance?: boolean;
    error?: string;
  }>;
  onStartGameSession: (gameId: MiniGameId) => Promise<{
    ok: boolean;
    sessionId?: string;
    ticketBalance?: number;
    walletBalance?: number;
    error?: string;
  }>;
  onCompleteGameSession: (sessionId: string, score: number) => Promise<{
    ok: boolean;
    result?: ArcadeSessionResult;
    error?: string;
  }>;
  onNavigateRecharge: () => void;
  onRequireLogin: () => void;
  onNotify: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

export function GamesHubView({
  settings,
  user,
  walletBalance,
  ticketBalance,
  spinChanceBalance,
  recentSessions,
  recentSpins,
  spinSegments,
  isLoadingGames,
  onRefreshGames,
  onBuyTickets,
  onPlaySpinWheel,
  onStartGameSession,
  onCompleteGameSession,
  onNavigateRecharge,
  onRequireLogin,
  onNotify,
}: GamesHubViewProps) {
  const safeSettings = useMemo(() => sanitizeGamesHubSettings(settings), [settings]);
  const [activeGameId, setActiveGameId] = useState<ActiveMiniGameId | null>(null);
  const [muted, setMuted] = useState<boolean>(() => gamesAudio.isMuted());
  const [buyingPackId, setBuyingPackId] = useState<TicketPackId | null>(null);
  const [buyError, setBuyError] = useState<string | null>(null);
  const buyLockRef = useRef(false);
  const ticketStoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (user) {
      void onRefreshGames();
    }
    // Only refresh when user identity changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.userId]);

  const handleToggleMute = () => {
    const nextMuted = gamesAudio.toggleMute();
    setMuted(nextMuted);
  };

  const handleBuyPack = async (packId: TicketPackId) => {
    if (buyLockRef.current) return;
    if (!user) {
      onRequireLogin();
      return;
    }
    setBuyError(null);
    buyLockRef.current = true;
    setBuyingPackId(packId);
    try {
      const res = await onBuyTickets(packId);
      if (!res.ok) {
        const msg = res.error || 'Ticket purchase failed.';
        setBuyError(msg);
        onNotify(msg, 'error');
        return;
      }
      const pack = GAME_TICKET_PACKS.find((p) => p.id === packId);
      gamesAudio.win();
      onNotify(
        `Purchased ${pack?.tickets ?? ''} ticket(s). Balance: ${res.ticketBalance ?? ticketBalance}`,
        'success',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ticket purchase error.';
      setBuyError(msg);
      onNotify(msg, 'error');
    } finally {
      buyLockRef.current = false;
      setBuyingPackId(null);
    }
  };

  const handleBuyTicketsFromGame = () => {
    setActiveGameId(null);
    window.setTimeout(() => {
      ticketStoreRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  };

  const activeConfig = activeGameId ? safeSettings.games[activeGameId] : null;
  const resolvedSegments =
    Array.isArray(spinSegments) && spinSegments.length > 0 ? spinSegments : HUB_SPIN_SEGMENTS;
  const completedSessions = recentSessions.filter((s) => s.status === 'completed').slice(0, 6);
  const latestSpins = recentSpins.slice(0, 6);

  return (
    <div className="space-y-4 pb-6">
      {/* Header Summary */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Gamepad2 className="w-5 h-5 text-[var(--theme-accent-text)] shrink-0" />
              <h1 className="text-lg font-black text-[var(--ink-main)] tracking-tight">
                Yan Yan Games Hub
              </h1>
            </div>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5 flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1">
                <InfinityIcon className="w-3.5 h-3.5 text-emerald-600" />
                5 Games
              </span>
              <span>·</span>
              <span>1 Ticket = {TICKET_PRICE_MMK.toLocaleString()} MMK</span>
              <span>·</span>
              <span>
                Rewards up to {MAX_GAME_REWARD_MMK.toLocaleString()} MMK
              </span>
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              className="w-9 h-9 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] inline-flex items-center justify-center text-[var(--ink-main)] cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void onRefreshGames()}
              disabled={isLoadingGames}
              aria-label="Refresh balances"
              className="w-9 h-9 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] inline-flex items-center justify-center text-[var(--ink-main)] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingGames ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Live Wallet, Ticket & Spin Chance Balances */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 py-2.5">
            <div className="text-[11px] font-bold text-[var(--ink-muted)] flex items-center gap-1">
              <Wallet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="truncate">Wallet</span>
            </div>
            <div className="text-sm sm:text-base font-mono-num font-black text-[var(--ink-main)] mt-0.5 tabular-nums truncate">
              {user ? formatMmk(walletBalance) : 'Sign in'}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 py-2.5">
            <div className="text-[11px] font-bold text-[var(--ink-muted)] flex items-center gap-1">
              <Ticket className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="truncate">Tickets</span>
            </div>
            <div className="text-sm sm:text-base font-mono-num font-black text-[var(--ink-main)] mt-0.5 tabular-nums">
              {user ? ticketBalance : 0}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-3 py-2.5">
            <div className="text-[11px] font-bold text-[var(--ink-muted)] flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-[var(--theme-accent-text)] shrink-0" />
              <span className="truncate">Spin Chances</span>
            </div>
            <div className="text-sm sm:text-base font-mono-num font-black text-[var(--theme-accent-text)] mt-0.5 tabular-nums">
              {user ? spinChanceBalance : 0}
            </div>
          </div>
        </div>
      </div>

      {/* Ticket Store (EXACT packs: 1/350, 5/1750, 10/3500) */}
      <div
        ref={ticketStoreRef}
        className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-[var(--ink-main)] flex items-center gap-1.5">
              <Ticket className="w-4 h-4 text-amber-600" />
              <span>Buy Game Tickets</span>
            </h2>
            <p className="text-[11px] text-[var(--ink-muted)]">
              1 ticket plays any arcade game or Spin Wheel (Spin Chances are always used first)
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {GAME_TICKET_PACKS.map((pack) => {
            const isBuying = buyingPackId === pack.id;
            return (
              <button
                key={pack.id}
                type="button"
                disabled={Boolean(buyingPackId)}
                onClick={() => void handleBuyPack(pack.id)}
                className="min-h-[76px] rounded-xl bg-[var(--bg-subtle)] hover:border-[var(--theme-accent-bg)] border border-[var(--border-soft)] p-3 text-left flex sm:flex-col items-center sm:items-start justify-between gap-2 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-60"
              >
                <div>
                  <div className="text-sm font-black text-[var(--ink-main)]">
                    {pack.label}
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">
                    {pack.subLabel}
                    {pack.savingsMmk ? ` · Save ${pack.savingsMmk}` : ''}
                  </div>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-mono-num font-black inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                  {isBuying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{formatMmk(pack.priceMmk)}</span>
                </div>
              </button>
            );
          })}
        </div>

        {buyError && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700">
            {buyError}
          </div>
        )}
      </div>

      {/* Exactly 5 Games Lobby Grid (Spin Wheel Featured First) */}
      {!safeSettings.globalEnabled ? (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-6 text-center text-sm text-[var(--ink-muted)]">
          Games Hub is temporarily paused by admin.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {MINI_GAME_ORDER.map((id) => {
            const game = safeSettings.games[id];
            const disabled = !game.enabled;
            const isSpinWheel = id === 'spinWheel';
            return (
              <button
                key={id}
                type="button"
                disabled={disabled}
                onClick={() => {
                  gamesAudio.click();
                  setActiveGameId(id);
                }}
                className={`group yy-hub-card rounded-2xl overflow-hidden bg-[var(--bg-surface)] text-left flex flex-col cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                  isSpinWheel
                    ? 'sm:col-span-2 lg:col-span-1 border-2 border-[var(--theme-accent-bg)] shadow-md'
                    : 'border border-[var(--border-soft)] hover:border-[var(--theme-accent-bg)]'
                }`}
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900">
                  <img
                    src={MINI_GAME_ARTWORK[id]}
                    alt={game.name}
                    loading={isSpinWheel ? 'eager' : 'lazy'}
                    className="w-full h-full object-cover group-hover:scale-[1.06] transition-transform duration-300"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent" />
                  {isSpinWheel && (
                    <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-[10px] font-black tracking-wide uppercase inline-flex items-center gap-1 shadow">
                      <Disc3 className="w-3 h-3" />
                      Featured
                    </span>
                  )}
                </div>

                <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1">
                    <div className="text-base font-black text-[var(--ink-main)] leading-snug">
                      {game.name}
                    </div>
                    <div className="text-xs font-semibold text-[var(--theme-accent-text)] leading-relaxed">
                      {game.myanmarName}
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                    {game.howToPlay}
                  </p>

                  <div className="pt-2 border-t border-[var(--border-soft)] flex items-center justify-between gap-2 text-[11px]">
                    {isSpinWheel ? (
                      <>
                        <span className="font-bold text-[var(--theme-accent-text)] inline-flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          Chance or 1 Ticket
                        </span>
                        <span className="font-mono-num font-bold text-emerald-700">
                          Up to {MAX_GAME_REWARD_MMK.toLocaleString()} MMK
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="font-bold text-[var(--ink-main)] inline-flex items-center gap-1">
                          <Ticket className="w-3.5 h-3.5 text-amber-600" />
                          1 Ticket
                        </span>
                        <span className="font-mono-num font-bold text-emerald-700">
                          {GAME_REWARD_AMOUNTS.bronze} · {GAME_REWARD_AMOUNTS.silver} · {GAME_REWARD_AMOUNTS.gold} MMK
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Recent Spin Wheel Outcomes */}
      {user && latestSpins.length > 0 && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-4 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-black text-[var(--ink-main)]">
            <Disc3 className="w-4 h-4 text-[var(--theme-accent-text)]" />
            <span>Recent Spin Wheel Results</span>
          </div>
          <div className="divide-y divide-[var(--border-soft)]">
            {latestSpins.map((sp) => (
              <div
                key={sp.id}
                className="py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[var(--ink-main)] truncate">
                    {sp.segmentLabel}
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">
                    {sp.entryType === 'spin_chance' ? 'Spin Chance' : '1 Ticket'} ·{' '}
                    {HUB_SPIN_SEGMENT_MAP[sp.segmentId]?.myanmarLabel || sp.segmentLabel}
                  </div>
                </div>
                <div
                  className={`font-mono-num font-black shrink-0 ${
                    sp.rewardMmk > 0
                      ? 'text-emerald-600'
                      : sp.ticketsAwarded > 0 || sp.chancesAwarded > 0
                        ? 'text-[var(--theme-accent-text)]'
                        : 'text-[var(--ink-muted)]'
                  }`}
                >
                  {sp.rewardMmk > 0
                    ? `+${sp.rewardMmk.toLocaleString()} MMK`
                    : sp.ticketsAwarded > 0
                      ? `+${sp.ticketsAwarded} Ticket`
                      : sp.chancesAwarded > 0
                        ? `+${sp.chancesAwarded} Spin`
                        : '0 MMK'}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Completed Arcade Plays */}
      {user && completedSessions.length > 0 && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-4 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-black text-[var(--ink-main)]">
            <Trophy className="w-4 h-4 text-amber-600" />
            <span>Recent Arcade Plays</span>
          </div>
          <div className="divide-y divide-[var(--border-soft)]">
            {completedSessions.map((s) => {
              const gName = getMiniGameConfig(s.gameId).name;
              return (
                <div
                  key={s.id}
                  className="py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[var(--ink-main)] truncate">{gName}</div>
                    <div className="text-[11px] font-mono-num text-[var(--ink-muted)]">
                      {s.score ?? 0} pts · {(s.rewardTier || 'none').toUpperCase()}
                    </div>
                  </div>
                  <div
                    className={`font-mono-num font-black shrink-0 ${
                      s.rewardMmk > 0 ? 'text-emerald-600' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {s.rewardMmk > 0 ? `+${s.rewardMmk} MMK` : '0 MMK'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Full-Screen Active Spin Wheel Overlay */}
      {activeGameId === 'spinWheel' && activeConfig && (
        <SpinWheelGame
          config={activeConfig}
          isLoggedIn={Boolean(user)}
          walletBalance={walletBalance}
          ticketBalance={ticketBalance}
          spinChanceBalance={spinChanceBalance}
          segments={resolvedSegments}
          recentSpins={recentSpins}
          isLoadingGames={isLoadingGames}
          muted={muted}
          onToggleMute={handleToggleMute}
          onRefreshGames={onRefreshGames}
          onPlaySpinWheel={onPlaySpinWheel}
          onBack={() => setActiveGameId(null)}
          onRequireLogin={onRequireLogin}
          onBuyTickets={handleBuyTicketsFromGame}
          onRechargeWallet={() => {
            setActiveGameId(null);
            onNavigateRecharge();
          }}
          onNotify={onNotify}
        />
      )}

      {/* Full-Screen Active Arcade Game Overlay */}
      {activeGameId && activeGameId !== 'spinWheel' && activeConfig && (
        <FullScreenArcadeGame
          config={activeConfig}
          artworkUrl={MINI_GAME_ARTWORK[activeGameId]}
          walletBalance={walletBalance}
          ticketBalance={ticketBalance}
          isLoggedIn={Boolean(user)}
          muted={muted}
          onToggleMute={handleToggleMute}
          onBack={() => setActiveGameId(null)}
          onRequireLogin={onRequireLogin}
          onBuyTicketsClick={handleBuyTicketsFromGame}
          onStartSession={onStartGameSession}
          onCompleteSession={onCompleteGameSession}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
