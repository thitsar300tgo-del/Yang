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

function getTierMeta(tier: GameRewardTier): {
  label: string;
  rewardText: string;
  className: string;
} {
  switch (tier) {
    case 'gold':
      return {
        label: 'GOLD TIER',
        rewardText: `+${GAME_REWARD_AMOUNTS.gold} MMK`,
        className: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
      };
    case 'silver':
      return {
        label: 'SILVER TIER',
        rewardText: `+${GAME_REWARD_AMOUNTS.silver} MMK`,
        className: 'bg-slate-400/20 text-slate-100 border-slate-300/50',
      };
    case 'bronze':
      return {
        label: 'BRONZE TIER',
        rewardText: `+${GAME_REWARD_AMOUNTS.bronze} MMK`,
        className: 'bg-orange-500/20 text-orange-200 border-orange-400/50',
      };
    default:
      return {
        label: 'NO REWARD',
        rewardText: '0 MMK',
        className: 'bg-white/10 text-white/75 border-white/20',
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
      className="fixed inset-0 z-[9999] w-screen h-[100dvh] flex flex-col bg-slate-950 text-white overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label={config.name}
    >
      {/* Sticky Top Bar — ALWAYS pinned at top of viewport, covers header & bottom nav */}
      <header className="shrink-0 sticky top-0 z-30 min-h-[56px] px-3 py-2 flex items-center justify-between gap-2 bg-slate-900 border-b border-white/15 shadow-lg">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] px-3 rounded-xl bg-white/15 hover:bg-white/25 active:scale-[0.98] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Back</span>
        </button>

        <div className="min-w-0 flex-1 text-center px-1">
          <div className="text-xs sm:text-sm font-black leading-tight truncate text-white">
            {config.name}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="h-9 px-2.5 rounded-lg bg-white/10 inline-flex items-center gap-1 text-[11px] font-mono-num font-bold whitespace-nowrap">
            <Wallet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{formatMmk(walletBalance)}</span>
          </div>
          <button
            type="button"
            onClick={onBuyTickets}
            className="h-9 px-2.5 rounded-lg bg-amber-500/20 border border-amber-400/40 inline-flex items-center gap-1 text-[11px] font-mono-num font-bold text-amber-200 cursor-pointer hover:bg-amber-500/30 whitespace-nowrap"
            title="Buy Tickets"
          >
            <Ticket className="w-3.5 h-3.5 shrink-0" />
            <span>{ticketBalance}</span>
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-white/70" />
            ) : (
              <Volume2 className="w-4 h-4 text-emerald-300" />
            )}
          </button>
        </div>
      </header>

      {/* Main Full-Viewport Area — internal vertical scrolling when tall */}
      <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
        {phase === 'PLAYING' && children}

        {phase === 'TITLE_MENU' && (
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 pb-8">
            <div className="mx-auto w-full max-w-md rounded-2xl overflow-hidden bg-slate-900 border border-white/10 shadow-2xl">
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-800">
                <img
                  src={artworkUrl}
                  alt={config.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="p-4 space-y-4">
                <div className="space-y-1">
                  <h2 className="text-xl font-black tracking-tight text-white leading-tight">
                    {config.name}
                  </h2>
                  <p className="text-xs font-semibold text-amber-200/90 leading-relaxed">
                    {config.myanmarName}
                  </p>
                </div>

                <p className="text-xs leading-relaxed text-white/80">
                  {config.howToPlay}
                </p>

                {/* Exact Tier Thresholds */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-orange-500/10 border border-orange-400/25 p-2">
                    <div className="text-[10px] font-bold text-orange-300">BRONZE</div>
                    <div className="text-sm font-mono-num font-black text-white">
                      {GAME_REWARD_AMOUNTS.bronze} MMK
                    </div>
                    <div className="text-[10px] font-mono-num text-white/65">
                      {config.tierThresholds.bronze.toLocaleString()}+ pts
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-400/10 border border-slate-300/30 p-2">
                    <div className="text-[10px] font-bold text-slate-200">SILVER</div>
                    <div className="text-sm font-mono-num font-black text-white">
                      {GAME_REWARD_AMOUNTS.silver.toLocaleString()} MMK
                    </div>
                    <div className="text-[10px] font-mono-num text-white/65">
                      {config.tierThresholds.silver.toLocaleString()}+ pts
                    </div>
                  </div>
                  <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 p-2">
                    <div className="text-[10px] font-bold text-amber-300">GOLD (MAX)</div>
                    <div className="text-sm font-mono-num font-black text-amber-200">
                      {GAME_REWARD_AMOUNTS.gold.toLocaleString()} MMK
                    </div>
                    <div className="text-[10px] font-mono-num text-white/65">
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
                    className="w-full min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer active:scale-[0.99]"
                  >
                    Sign In to Play
                  </button>
                ) : ticketBalance < 1 ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={onBuyTickets}
                      className="w-full min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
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
                    className="w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Start Game (1 Ticket)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onBack}
                  className="w-full min-h-[42px] rounded-xl bg-white/10 hover:bg-white/15 text-white/90 font-bold text-xs cursor-pointer"
                >
                  Back to Games Hub (No charge)
                </button>
              </div>
            </div>
          </div>
        )}

        {phase === 'STARTING' && (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
            <div className="text-sm font-bold">Validating ticket &amp; starting session...</div>
          </div>
        )}

        {phase === 'SUBMITTING' && (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
            <div className="text-base font-black font-mono-num">Score: {lastScore}</div>
            <div className="text-xs text-white/75">
              Verifying score &amp; crediting reward on server...
            </div>
          </div>
        )}

        {phase === 'GAME_OVER' && (
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 pb-8">
            <div className="mx-auto w-full max-w-md rounded-2xl bg-slate-900 border border-white/10 p-5 text-center space-y-4 shadow-2xl">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center">
                <Trophy className="w-7 h-7 text-amber-300" />
              </div>

              <div>
                <div className="text-xs uppercase tracking-wider font-bold text-white/60">
                  {config.name}
                </div>
                <div className="text-4xl font-mono-num font-black text-white mt-1">
                  {result?.score ?? lastScore} <span className="text-base text-white/60">pts</span>
                </div>
              </div>

              {submitError ? (
                <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 p-3 text-xs text-rose-200 space-y-2">
                  <div>{submitError}</div>
                  {onRetrySubmit && (
                    <button
                      type="button"
                      onClick={onRetrySubmit}
                      className="min-h-[38px] px-4 rounded-lg bg-rose-500 text-white font-bold text-xs cursor-pointer"
                    >
                      Retry Claim
                    </button>
                  )}
                </div>
              ) : (
                tierMeta && (
                  <div className={`rounded-2xl border p-3.5 ${tierMeta.className}`}>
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
                <div className="rounded-xl bg-white/5 border border-white/10 p-2.5">
                  <div className="text-[10px] text-white/55">Wallet Balance</div>
                  <div className="font-mono-num font-black text-emerald-300 mt-0.5">
                    {formatMmk(result?.walletBalance ?? walletBalance)}
                  </div>
                </div>
                <div className="rounded-xl bg-white/5 border border-white/10 p-2.5">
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
                    className="w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Play Again (1 Ticket)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onBuyTickets}
                    className="w-full min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Ticket className="w-4 h-4" />
                    <span>Buy More Tickets</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onBack}
                  className="w-full min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs cursor-pointer"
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
