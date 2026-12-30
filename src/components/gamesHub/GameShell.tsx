import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Loader2,
  Play,
  RotateCcw,
  Ticket,
  Trophy,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react';
import { formatMmk } from '../../data/catalog';
import type { GameRewardTier, MiniGameConfig } from '../../types/store';
import { GAME_REWARD_AMOUNTS, MAX_GAME_REWARD_MMK, TICKET_PRICE_MMK } from '../../utils/gamesHub';
import { AmbientMotes, ConfettiBurst, useCountUp } from './gameEffects';
import type { ArcadeGamePhase, ArcadeSessionResult } from './gameTypes';

interface GameShellProps {
  config: MiniGameConfig;
  artworkUrl: string;
  phase: ArcadeGamePhase;
  walletBalance: number;
  ticketBalance: number;
  isLoggedIn: boolean;
  muted: boolean;
  startError?: string | null;
  submitError?: string | null;
  result?: ArcadeSessionResult | null;
  lastScore: number;
  onToggleMute: () => void;
  onBack: () => void;
  onStartPlay: () => void;
  onRetrySubmit?: () => void;
  onBuyTickets: () => void;
  onRequireLogin: () => void;
  children: ReactNode;
}

function getThemeBackdrop(gameId: string): { bg: string; mote: string } {
  switch (gameId) {
    case 'diamondRainCatch':
      return {
        bg: 'from-slate-950 via-sky-950 to-indigo-950',
        mote: 'rgba(103, 232, 249, 0.5)',
      };
    case 'lanternSkyRunner':
      return {
        bg: 'from-indigo-950 via-purple-950 to-orange-950',
        mote: 'rgba(251, 191, 36, 0.55)',
      };
    case 'lethweiComboClash':
      return {
        bg: 'from-stone-950 via-amber-950 to-rose-950',
        mote: 'rgba(251, 146, 60, 0.5)',
      };
    case 'thingyanSplashBattle':
      return {
        bg: 'from-sky-950 via-cyan-900 to-teal-950',
        mote: 'rgba(125, 211, 252, 0.5)',
      };
    case 'heroMemoryMatch':
      return {
        bg: 'from-slate-950 via-emerald-950 to-teal-950',
        mote: 'rgba(52, 211, 153, 0.5)',
      };
    default:
      return {
        bg: 'from-slate-950 via-slate-900 to-slate-950',
        mote: 'rgba(253, 224, 71, 0.45)',
      };
  }
}

function getTierMeta(tier: GameRewardTier): {
  label: string;
  rewardText: string;
  className: string;
  shine: boolean;
} {
  switch (tier) {
    case 'gold':
      return {
        label: 'GOLD TIER',
        rewardText: `+${GAME_REWARD_AMOUNTS.gold.toLocaleString()} MMK`,
        className: 'bg-gradient-to-br from-amber-500/30 via-yellow-500/20 to-orange-500/30 text-amber-100 border-amber-300/70 shadow-[0_0_28px_rgba(251,191,36,0.35)]',
        shine: true,
      };
    case 'silver':
      return {
        label: 'SILVER TIER',
        rewardText: `+${GAME_REWARD_AMOUNTS.silver.toLocaleString()} MMK`,
        className: 'bg-gradient-to-br from-slate-300/25 via-white/15 to-slate-400/25 text-white border-slate-200/60 shadow-[0_0_20px_rgba(226,232,240,0.22)]',
        shine: true,
      };
    case 'bronze':
      return {
        label: 'BRONZE TIER',
        rewardText: `+${GAME_REWARD_AMOUNTS.bronze.toLocaleString()} MMK`,
        className: 'bg-gradient-to-br from-orange-500/25 via-amber-500/15 to-orange-600/25 text-orange-100 border-orange-300/60 shadow-[0_0_16px_rgba(251,146,60,0.2)]',
        shine: true,
      };
    default:
      return {
        label: 'NO REWARD',
        rewardText: '0 MMK',
        className: 'bg-white/10 text-white/75 border-white/20',
        shine: false,
      };
  }
}

export function GameShell({
  config,
  artworkUrl,
  phase,
  walletBalance,
  ticketBalance,
  isLoggedIn,
  muted,
  startError,
  submitError,
  result,
  lastScore,
  onToggleMute,
  onBack,
  onStartPlay,
  onRetrySubmit,
  onBuyTickets,
  onRequireLogin,
  children,
}: GameShellProps) {
  const tierMeta = result ? getTierMeta(result.tier) : null;
  const theme = getThemeBackdrop(config.id);
  const targetScore = result?.score ?? lastScore;
  const animatedScore = useCountUp(targetScore, 720, phase === 'GAME_OVER');

  // Lock page scrolling while the full-screen game overlay is open
  useEffect(() => {
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, []);

  const shellContent = (
    <div
      className="fixed inset-0 z-[9999] w-screen h-[100dvh] flex flex-col bg-slate-950 text-white overflow-hidden select-none yy-shell-enter"
      role="dialog"
      aria-modal="true"
      aria-label={config.name}
    >
      {/* Sticky Glassmorphism Top Bar — ALWAYS pinned at top of viewport */}
      <header className="shrink-0 sticky top-0 z-30 min-h-[56px] px-3 py-2 flex items-center justify-between gap-2 bg-slate-900/85 backdrop-blur-md border-b border-white/15 shadow-lg">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] px-3 rounded-xl bg-white/12 hover:bg-white/22 active:scale-[0.96] transition-all text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0 border border-white/10"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Back</span>
        </button>

        <div className="min-w-0 flex-1 text-center px-1">
          <div className="text-xs sm:text-sm font-black leading-tight truncate text-white drop-shadow-sm">
            {config.name}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="h-9 px-2.5 rounded-lg bg-white/10 border border-white/10 inline-flex items-center gap-1 text-[11px] font-mono-num font-bold whitespace-nowrap">
            <Wallet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{formatMmk(walletBalance)}</span>
          </div>
          <button
            type="button"
            onClick={onBuyTickets}
            className="h-9 px-2.5 rounded-lg bg-amber-500/20 border border-amber-400/40 inline-flex items-center gap-1 text-[11px] font-mono-num font-bold text-amber-200 cursor-pointer hover:bg-amber-500/30 active:scale-[0.96] transition-all whitespace-nowrap"
            title="Buy Tickets"
          >
            <Ticket className="w-3.5 h-3.5 shrink-0" />
            <span>{ticketBalance}</span>
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 active:scale-[0.95] transition-all border border-white/10 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-white/70" />
            ) : (
              <Volume2 className="w-4 h-4 text-emerald-300" />
            )}
          </button>
        </div>
      </header>

      {/* Main Full-Viewport Area */}
      <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
        {phase === 'PLAYING' && children}

        {phase === 'TITLE_MENU' && (
          <div
            className={`relative flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 pb-8 bg-gradient-to-br yy-game-bg-shift ${theme.bg}`}
          >
            <AmbientMotes color={theme.mote} count={10} />
            <div className="relative z-10 mx-auto w-full max-w-md rounded-2xl overflow-hidden bg-slate-900/80 backdrop-blur-md border border-white/15 shadow-2xl yy-shell-enter">
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-800">
                <img
                  src={artworkUrl}
                  alt={config.name}
                  className="w-full h-full object-cover scale-[1.01]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/20 to-transparent" />
              </div>

              <div className="p-4 space-y-4 -mt-4 relative">
                <div className="space-y-1">
                  <h2 className="text-xl font-black tracking-tight text-white leading-tight drop-shadow-sm">
                    {config.name}
                  </h2>
                  <p className="text-xs font-semibold text-amber-200/95 leading-relaxed">
                    {config.myanmarName}
                  </p>
                </div>

                <p className="text-xs leading-relaxed text-white/80">
                  {config.howToPlay}
                </p>

                {/* Exact Tier Thresholds */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-orange-500/12 border border-orange-400/30 p-2 backdrop-blur-sm">
                    <div className="text-[10px] font-bold text-orange-300">BRONZE</div>
                    <div className="text-sm font-mono-num font-black text-white">
                      {GAME_REWARD_AMOUNTS.bronze} MMK
                    </div>
                    <div className="text-[10px] font-mono-num text-white/65">
                      {config.tierThresholds.bronze.toLocaleString()}+ pts
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-300/12 border border-slate-200/35 p-2 backdrop-blur-sm">
                    <div className="text-[10px] font-bold text-slate-100">SILVER</div>
                    <div className="text-sm font-mono-num font-black text-white">
                      {GAME_REWARD_AMOUNTS.silver.toLocaleString()} MMK
                    </div>
                    <div className="text-[10px] font-mono-num text-white/65">
                      {config.tierThresholds.silver.toLocaleString()}+ pts
                    </div>
                  </div>
                  <div className="rounded-xl bg-amber-500/18 border border-amber-300/50 p-2 backdrop-blur-sm yy-tier-shine">
                    <div className="text-[10px] font-bold text-amber-200">GOLD (MAX)</div>
                    <div className="text-sm font-mono-num font-black text-amber-100">
                      {GAME_REWARD_AMOUNTS.gold.toLocaleString()} MMK
                    </div>
                    <div className="text-[10px] font-mono-num text-white/70">
                      {config.tierThresholds.gold.toLocaleString()}+ pts
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-white/70 px-1 gap-2 flex-wrap">
                  <span>Cost: 1 Ticket ({TICKET_PRICE_MMK.toLocaleString()} MMK) / Play</span>
                  <span>Unlimited plays · Max {MAX_GAME_REWARD_MMK.toLocaleString()} MMK</span>
                </div>

                {startError && (
                  <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-2 text-xs text-rose-200">
                    {startError}
                  </div>
                )}

                {!isLoggedIn ? (
                  <button
                    type="button"
                    onClick={onRequireLogin}
                    className="w-full min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer transition-all hover:brightness-105 active:scale-[0.98] shadow-lg shadow-amber-500/25"
                  >
                    Sign In to Play
                  </button>
                ) : ticketBalance < 1 ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={onBuyTickets}
                      className="w-full min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] shadow-lg shadow-amber-500/25"
                    >
                      <Ticket className="w-4 h-4" />
                      <span>Buy Tickets (from {TICKET_PRICE_MMK.toLocaleString()} MMK)</span>
                    </button>
                    <p className="text-center text-[11px] text-white/60 leading-relaxed">
                      Opening this screen is free. 1 ticket is used only when you press Play.
                    </p>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onStartPlay}
                    className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] shadow-lg shadow-emerald-500/30 yy-tier-shine"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Start Game (1 Ticket)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onBack}
                  className="w-full min-h-[42px] rounded-xl bg-white/10 hover:bg-white/16 active:scale-[0.98] transition-all text-white/90 font-bold text-xs cursor-pointer"
                >
                  Back to Games Hub (No charge)
                </button>
              </div>
            </div>
          </div>
        )}

        {phase === 'STARTING' && (
          <div
            className={`relative flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center bg-gradient-to-br yy-game-bg-shift ${theme.bg}`}
          >
            <AmbientMotes color={theme.mote} count={8} />
            <div className="relative z-10 w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shadow-[0_0_24px_rgba(16,185,129,0.28)]">
              <Loader2 className="w-7 h-7 animate-spin text-emerald-300" />
            </div>
            <div className="relative z-10 text-sm font-bold">
              Validating ticket &amp; starting session...
            </div>
          </div>
        )}

        {phase === 'SUBMITTING' && (
          <div
            className={`relative flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center bg-gradient-to-br yy-game-bg-shift ${theme.bg}`}
          >
            <AmbientMotes color={theme.mote} count={8} />
            <div className="relative z-10 w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shadow-[0_0_24px_rgba(245,158,11,0.3)]">
              <Loader2 className="w-7 h-7 animate-spin text-amber-300" />
            </div>
            <div className="relative z-10 text-xl font-black font-mono-num">
              Score: {lastScore.toLocaleString()}
            </div>
            <div className="relative z-10 text-xs text-white/75">
              Verifying score &amp; crediting reward on server...
            </div>
          </div>
        )}

        {phase === 'GAME_OVER' && (
          <div
            className={`relative flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 pb-8 bg-gradient-to-br yy-game-bg-shift ${theme.bg}`}
          >
            <AmbientMotes color={theme.mote} count={10} />
            {result && result.rewardMmk > 0 && !submitError && (
              <ConfettiBurst
                burstKey={`res-${result.tier}-${result.score}`}
                count={result.tier === 'gold' ? 36 : result.tier === 'silver' ? 28 : 20}
                originX={50}
                originY={24}
              />
            )}
            <div className="relative z-10 mx-auto w-full max-w-md rounded-2xl bg-slate-900/85 backdrop-blur-md border border-white/15 p-5 text-center space-y-4 shadow-2xl yy-shell-enter">
              <div
                className={`mx-auto w-14 h-14 rounded-2xl border flex items-center justify-center ${
                  result && result.rewardMmk > 0
                    ? 'bg-gradient-to-br from-amber-400/30 to-orange-500/20 border-amber-300/60 shadow-[0_0_24px_rgba(251,191,36,0.4)] yy-tier-shine'
                    : 'bg-white/10 border-white/20'
                }`}
              >
                <Trophy
                  className={`w-7 h-7 ${
                    result && result.rewardMmk > 0 ? 'text-amber-200' : 'text-white/65'
                  }`}
                />
              </div>

              <div>
                <div className="text-xs uppercase tracking-wider font-bold text-white/60">
                  {config.name}
                </div>
                <div className="text-4xl font-mono-num font-black text-white mt-1 tabular-nums drop-shadow-sm">
                  {animatedScore.toLocaleString()}{' '}
                  <span className="text-base text-white/60">pts</span>
                </div>
              </div>

              {submitError ? (
                <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 p-3 text-xs text-rose-200 space-y-2">
                  <div>{submitError}</div>
                  {onRetrySubmit && (
                    <button
                      type="button"
                      onClick={onRetrySubmit}
                      className="min-h-[38px] px-4 rounded-lg bg-rose-500 hover:bg-rose-400 active:scale-[0.97] transition-all text-white font-bold text-xs cursor-pointer"
                    >
                      Retry Claim
                    </button>
                  )}
                </div>
              ) : (
                tierMeta && (
                  <div
                    className={`rounded-2xl border p-3.5 ${tierMeta.className} ${
                      tierMeta.shine ? 'yy-tier-shine' : ''
                    }`}
                  >
                    <div className="text-[11px] font-black tracking-wider">{tierMeta.label}</div>
                    <div className="text-2xl font-mono-num font-black mt-0.5">
                      {tierMeta.rewardText}
                    </div>
                    {result?.duplicate && (
                      <div className="text-[10px] opacity-80 mt-1">
                        Reward already claimed for this session.
                      </div>
                    )}
                  </div>
                )
              )}

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-white/6 border border-white/12 p-2.5 backdrop-blur-sm">
                  <div className="text-[10px] text-white/55">Wallet Balance</div>
                  <div className="font-mono-num font-black text-emerald-300 mt-0.5">
                    {formatMmk(result?.walletBalance ?? walletBalance)}
                  </div>
                </div>
                <div className="rounded-xl bg-white/6 border border-white/12 p-2.5 backdrop-blur-sm">
                  <div className="text-[10px] text-white/55">Tickets Left</div>
                  <div className="font-mono-num font-black text-amber-300 mt-0.5">
                    {result?.ticketBalance ?? ticketBalance}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                {ticketBalance >= 1 ? (
                  <button
                    type="button"
                    onClick={onStartPlay}
                    className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 active:scale-[0.98] transition-all text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-500/25 yy-tier-shine"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Play Again (1 Ticket)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onBuyTickets}
                    className="w-full min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] transition-all text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-amber-500/25"
                  >
                    <Ticket className="w-4 h-4" />
                    <span>Buy More Tickets</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onBack}
                  className="w-full min-h-[44px] rounded-xl bg-white/10 hover:bg-white/16 active:scale-[0.98] transition-all text-white font-bold text-xs cursor-pointer"
                >
                  Back to Games Hub
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document === 'undefined') {
    return shellContent;
  }
  return createPortal(shellContent, document.body);
}
