import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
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
  SpinWheelSettings,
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
import {
  LUCKY_SPIN_MAX_PRIZE_MMK,
  getActiveSpinDepositRules,
  mapSpinWheelSegmentsToHubSegments,
  resolveSpinWheelSettings,
  type SpinEligibilitySummary,
} from '../../utils/spinWheel';
import { FullScreenArcadeGame } from './FullScreenArcadeGame';
import { SpinWheelGame } from './SpinWheelGame';
import { MINI_GAME_ARTWORK } from './gameArtwork';
import type { ArcadeSessionResult } from './gameTypes';

interface GamesHubViewProps {
  settings?: GamesHubSettings;
  spinWheelSettings?: SpinWheelSettings;
  spinEligibility?: SpinEligibilitySummary;
  user: UserAccount | null;
  walletBalance: number;
  ticketBalance: number;
  spinChanceBalance: number;
  recentSessions: GameSessionSummary[];
  recentSpins: HubSpinHistoryRecord[];
  spinSegments: HubSpinSegment[];
  isLoadingGames: boolean;
  initialActiveGameId?: ActiveMiniGameId | null;
  onConsumeInitialActiveGame?: () => void;
  onActiveGameChange?: (gameId: ActiveMiniGameId | null) => void;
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
    bonusAmountMmk?: number;
    walletBalance?: number;
    ticketBalance?: number;
    spinChanceBalance?: number;
    spinsUsedToday?: number;
    earnedSpinsToday?: number | null;
    adminBonusSpinsToday?: number;
    remainingSpinsToday?: number | null;
    todayApprovedDepositMmk?: number;
    maxSpinsPerDay?: number;
    noSpinsRemaining?: boolean;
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

function HubGameArtwork({
  src,
  alt,
  myanmarLabel,
  eager = false,
  isSpinWheel = false,
  className = '',
}: {
  src: string;
  alt: string;
  myanmarLabel: string;
  eager?: boolean;
  isSpinWheel?: boolean;
  className?: string;
}) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br from-[#230e48] via-[#37166b] to-[#170931] ${className}`}
    >
      {/* Immediate themed shimmer & emblem so cards never appear as blank dark rectangles */}
      {(!loaded || failed) && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-3 text-center bg-gradient-to-br from-[#2e1065]/90 via-[#4c1d95]/75 to-[#1e0b4b]/95"
        >
          <div className="w-10 h-10 rounded-xl bg-white/10 border border-purple-200/25 flex items-center justify-center">
            {isSpinWheel ? (
              <Disc3 className="w-5 h-5 text-amber-300 animate-spin" />
            ) : (
              <Gamepad2 className="w-5 h-5 text-purple-200" />
            )}
          </div>
          {failed && (
            <div className="space-y-0.5">
              <div className="text-xs font-black text-white">{alt}</div>
              <div className="text-[10px] font-semibold text-purple-200/80">{myanmarLabel}</div>
            </div>
          )}
        </div>
      )}

      {!failed && (
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          fetchPriority={eager ? 'high' : 'auto'}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => {
            setFailed(true);
            setLoaded(true);
          }}
          className={`w-full h-full object-cover transition-all duration-300 group-hover:scale-[1.05] ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent" />
    </div>
  );
}

export function GamesHubView({
  settings,
  spinWheelSettings,
  spinEligibility,
  user,
  walletBalance,
  ticketBalance,
  spinChanceBalance,
  recentSessions,
  recentSpins,
  spinSegments,
  isLoadingGames,
  initialActiveGameId = null,
  onConsumeInitialActiveGame,
  onActiveGameChange,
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
  const resolvedSpinSettings = useMemo(
    () => resolveSpinWheelSettings(spinWheelSettings),
    [spinWheelSettings],
  );
  const activeSpinRules = useMemo(
    () => getActiveSpinDepositRules(resolvedSpinSettings),
    [resolvedSpinSettings],
  );
  const remainingLuckySpins =
    spinEligibility?.remainingSpinsToday !== undefined &&
    spinEligibility?.remainingSpinsToday !== null
      ? spinEligibility.remainingSpinsToday
      : spinChanceBalance;
  const maxLuckyPrizeMmk = useMemo(() => {
    const segMax = resolvedSpinSettings.segments
      .filter((s) => s.enabled !== false)
      .reduce((m, s) => Math.max(m, Math.round(Number(s.bonusAmountMmk) || 0)), 0);
    return segMax > 0 ? segMax : LUCKY_SPIN_MAX_PRIZE_MMK;
  }, [resolvedSpinSettings]);
  const [activeGameId, setActiveGameId] = useState<ActiveMiniGameId | null>(null);
  const [muted, setMuted] = useState<boolean>(() => gamesAudio.isMuted());
  const [buyingPackId, setBuyingPackId] = useState<TicketPackId | null>(null);
  const [buyError, setBuyError] = useState<string | null>(null);
  const buyLockRef = useRef(false);
  const ticketStoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!initialActiveGameId) return;
    if (safeSettings.globalEnabled && safeSettings.games[initialActiveGameId]?.enabled) {
      setActiveGameId(initialActiveGameId);
    }
    onConsumeInitialActiveGame?.();
  }, [initialActiveGameId, onConsumeInitialActiveGame, safeSettings]);

  useEffect(() => {
    onActiveGameChange?.(activeGameId);
  }, [activeGameId, onActiveGameChange]);

  useEffect(() => {
    return () => {
      onActiveGameChange?.(null);
    };
  }, [onActiveGameChange]);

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
  const resolvedSegments = useMemo(() => {
    const mappedFromSettings = mapSpinWheelSegmentsToHubSegments(resolvedSpinSettings);
    if (mappedFromSettings.length > 0) return mappedFromSettings;
    return Array.isArray(spinSegments) && spinSegments.length > 0 ? spinSegments : mappedFromSettings;
  }, [resolvedSpinSettings, spinSegments]);
  const completedSessions = recentSessions.filter((s) => s.status === 'completed').slice(0, 6);
  const latestSpins = recentSpins.slice(0, 6);

  const spinWheelConfig = {
    ...safeSettings.games.spinWheel,
    enabled: safeSettings.games.spinWheel.enabled && resolvedSpinSettings.enabled !== false,
  };
  const arcadeGameIds = MINI_GAME_ORDER.filter((id) => id !== 'spinWheel');

  return (
    <div className="space-y-3 pb-6">
      {/* Compact Header Summary & Balances (keeps Featured Spin Wheel above the fold) */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Gamepad2 className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0" />
              <h1 className="text-base sm:text-lg font-black text-[var(--ink-main)] tracking-tight truncate">
                Yan Yan Games Hub
              </h1>
            </div>
            <p className="text-[11px] text-[var(--ink-muted)] mt-0.5 flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1">
                <InfinityIcon className="w-3 h-3 text-emerald-600" />
                5 Games
              </span>
              <span>·</span>
              <span>Spin up to {maxLuckyPrizeMmk.toLocaleString()} MMK</span>
              <span>·</span>
              <span>Arcade Ticket = {TICKET_PRICE_MMK.toLocaleString()} MMK</span>
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              className="w-8 h-8 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-soft)] inline-flex items-center justify-center text-[var(--ink-main)] cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void onRefreshGames()}
              disabled={isLoadingGames}
              aria-label="Refresh balances"
              className="w-8 h-8 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-soft)] inline-flex items-center justify-center text-[var(--ink-main)] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingGames ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Live Wallet, Ticket & Spin Chance Balances */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-2.5 py-1.5">
            <div className="text-[10px] font-bold text-[var(--ink-muted)] flex items-center gap-1">
              <Wallet className="w-3 h-3 text-emerald-600 shrink-0" />
              <span className="truncate">Wallet</span>
            </div>
            <div className="text-xs sm:text-sm font-mono-num font-black text-[var(--ink-main)] mt-0.5 tabular-nums truncate">
              {user ? formatMmk(walletBalance) : 'Sign in'}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-2.5 py-1.5">
            <div className="text-[10px] font-bold text-[var(--ink-muted)] flex items-center gap-1">
              <Ticket className="w-3 h-3 text-amber-600 shrink-0" />
              <span className="truncate">Tickets</span>
            </div>
            <div className="text-xs sm:text-sm font-mono-num font-black text-[var(--ink-main)] mt-0.5 tabular-nums">
              {user ? ticketBalance : 0}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] px-2.5 py-1.5">
            <div className="text-[10px] font-bold text-[var(--ink-muted)] flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[var(--theme-accent-text)] shrink-0" />
              <span className="truncate">Spins Today</span>
            </div>
            <div className="text-xs sm:text-sm font-mono-num font-black text-[var(--theme-accent-text)] mt-0.5 tabular-nums">
              {user ? remainingLuckySpins : 0}
            </div>
          </div>
        </div>
      </div>

      {/* Featured #1 Above-the-Fold Spin Wheel Spotlight + 4 Arcade Games (Exact 5 Games Total) */}
      {!safeSettings.globalEnabled ? (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-6 text-center text-sm text-[var(--ink-muted)]">
          Games Hub is temporarily paused by admin.
        </div>
      ) : (
        <>
          {/* #1 FEATURED ABOVE-THE-FOLD: SPIN WHEEL */}
          <button
            type="button"
            disabled={!spinWheelConfig.enabled}
            onClick={() => {
              gamesAudio.click();
              setActiveGameId('spinWheel');
            }}
            className="group yy-hub-card w-full rounded-2xl overflow-hidden bg-gradient-to-br from-[#230e48] via-[#341468] to-[#190938] text-white border-2 border-[var(--theme-accent-bg)] shadow-lg text-left grid grid-cols-1 sm:grid-cols-[240px_1fr] cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
          >
            <HubGameArtwork
              src={MINI_GAME_ARTWORK.spinWheel}
              alt={spinWheelConfig.name}
              myanmarLabel={spinWheelConfig.myanmarName}
              eager
              isSpinWheel
              className="h-36 sm:h-full min-h-[144px] w-full"
            />

            <div className="p-3.5 sm:p-4 flex flex-col justify-between gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1">
                    <Disc3 className="w-3 h-3 shrink-0" />
                    <span>Featured #1 · Purple Lucky Spin</span>
                  </div>
                  <div className="text-base sm:text-lg font-black text-white leading-tight mt-0.5">
                    {spinWheelConfig.name}
                  </div>
                  <div className="text-xs font-semibold text-purple-200">
                    {spinWheelConfig.myanmarName}
                  </div>
                </div>
                <span className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-amber-400 text-slate-950 text-xs font-black inline-flex items-center gap-1 shrink-0 shadow">
                  <span>Spin Now</span>
                  <ChevronRight className="w-3.5 h-3.5 stroke-[2.5]" />
                </span>
              </div>

              <p className="text-[11px] sm:text-xs leading-snug text-purple-100/85 line-clamp-2">
                {activeSpinRules.length > 0
                  ? `Earn spins from approved wallet recharges: ${activeSpinRules
                      .map((r) => `${r.minDailyDepositMmk.toLocaleString()} MMK = ${r.spinCount} spin${r.spinCount === 1 ? '' : 's'}`)
                      .join(', ')} (Max ${resolvedSpinSettings.maxSpinsPerDay || 5}/day, resets 12:00 AM MMT). Up to ${maxLuckyPrizeMmk.toLocaleString()} MMK.`
                  : `Up to ${maxLuckyPrizeMmk.toLocaleString()} MMK · Max ${resolvedSpinSettings.maxSpinsPerDay || 5} spins/day (resets 12:00 AM MMT).`}
              </p>

              <div className="pt-2 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-purple-100 inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>
                    {activeSpinRules.length > 0
                      ? `${activeSpinRules.map((r) => `${r.minDailyDepositMmk.toLocaleString()}=${r.spinCount}`).join(' · ')} · Max ${resolvedSpinSettings.maxSpinsPerDay || 5}/day`
                      : `Max ${resolvedSpinSettings.maxSpinsPerDay || 5}/day`}
                  </span>
                </span>
                <span className="font-mono-num font-black text-emerald-300 shrink-0">
                  Up to {maxLuckyPrizeMmk.toLocaleString()} MMK
                </span>
              </div>
            </div>
          </button>

          {/* Ticket Store for the 4 Arcade Games */}
          <div
            ref={ticketStoreRef}
            className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-black text-[var(--ink-main)] flex items-center gap-1.5">
                  <Ticket className="w-4 h-4 text-amber-600" />
                  <span>Buy Arcade Game Tickets</span>
                </h2>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  1 ticket plays any of the 4 arcade games below (up to {MAX_GAME_REWARD_MMK.toLocaleString()} MMK each)
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {GAME_TICKET_PACKS.map((pack) => {
                const isBuying = buyingPackId === pack.id;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    disabled={Boolean(buyingPackId)}
                    onClick={() => void handleBuyPack(pack.id)}
                    className="min-h-[72px] rounded-xl bg-[var(--bg-subtle)] hover:border-[var(--theme-accent-bg)] border border-[var(--border-soft)] p-2.5 text-left flex flex-col justify-between gap-1.5 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-60"
                  >
                    <div>
                      <div className="text-xs sm:text-sm font-black text-[var(--ink-main)] leading-tight">
                        {pack.label}
                      </div>
                      <div className="text-[10px] text-[var(--ink-muted)] truncate">
                        {pack.subLabel}
                      </div>
                    </div>
                    <div className="w-full px-2 py-1 rounded-lg bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-[11px] font-mono-num font-black inline-flex items-center justify-center gap-1 whitespace-nowrap">
                      {isBuying && <Loader2 className="w-3 h-3 animate-spin" />}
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

          {/* 4 Arcade Games Grid (Games #2-#5 = 5 Games Total) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {arcadeGameIds.map((id) => {
              const game = safeSettings.games[id];
              const disabled = !game.enabled;
              return (
                <button
                  key={id}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    gamesAudio.click();
                    setActiveGameId(id);
                  }}
                  className="group yy-hub-card rounded-2xl overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-soft)] hover:border-[var(--theme-accent-bg)] text-left flex flex-col cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
                >
                  <HubGameArtwork
                    src={MINI_GAME_ARTWORK[id]}
                    alt={game.name}
                    myanmarLabel={game.myanmarName}
                    className="aspect-[4/3] w-full"
                  />

                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                    <div className="space-y-1">
                      <div className="text-sm sm:text-base font-black text-[var(--ink-main)] leading-snug">
                        {game.name}
                      </div>
                      <div className="text-xs font-semibold text-[var(--theme-accent-text)] leading-relaxed">
                        {game.myanmarName}
                      </div>
                    </div>

                    <p className="text-xs leading-relaxed text-[var(--ink-muted)] line-clamp-3">
                      {game.howToPlay}
                    </p>

                    <div className="pt-2 border-t border-[var(--border-soft)] flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-[var(--ink-main)] inline-flex items-center gap-1 shrink-0">
                        <Ticket className="w-3.5 h-3.5 text-amber-600" />
                        1 Ticket
                      </span>
                      <span className="font-mono-num font-bold text-emerald-700 truncate">
                        {GAME_REWARD_AMOUNTS.bronze} · {GAME_REWARD_AMOUNTS.silver} · {GAME_REWARD_AMOUNTS.gold} MMK
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </>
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
                    {sp.entryType === 'admin_spin'
                      ? 'Admin Bonus Spin'
                      : sp.entryType === 'recharge_spin' || sp.entryType === 'lucky_spin'
                        ? 'Recharge Lucky Spin'
                        : sp.entryType === 'spin_chance'
                          ? 'Spin Chance'
                          : '1 Ticket'}{' '}
                    · {sp.segmentLabel}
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
          spinWheelSettings={resolvedSpinSettings}
          spinEligibility={spinEligibility}
          isLoggedIn={Boolean(user)}
          walletBalance={walletBalance}
          ticketBalance={ticketBalance}
          spinChanceBalance={remainingLuckySpins}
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
