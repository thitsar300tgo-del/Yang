import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Clock,
  Disc3,
  Gift,
  Loader2,
  RefreshCw,
  RotateCw,
  Sparkles,
  Ticket,
  Trophy,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import { formatMmk } from '../../data/catalog';
import type {
  HubSpinEntryType,
  HubSpinHistoryRecord,
  HubSpinSegment,
  MiniGameConfig,
  SpinWheelSettings,
} from '../../types/store';
import { gamesAudio } from '../../utils/gamesAudio';
import {
  LUCKY_SPIN_MAX_PRIZE_MMK,
  computeHubWheelTargetRotation,
  getActiveSpinDepositRules,
  getContrastTextColor,
  mapSpinWheelSegmentsToHubSegments,
  resolveSpinWheelSettings,
  type SpinEligibilitySummary,
} from '../../utils/spinWheel';
import { AmbientMotes, ConfettiBurst } from './gameEffects';

interface SpinWheelGameProps {
  config: MiniGameConfig;
  spinWheelSettings?: SpinWheelSettings;
  spinEligibility?: SpinEligibilitySummary;
  isLoggedIn: boolean;
  walletBalance: number;
  ticketBalance: number;
  spinChanceBalance: number;
  segments: HubSpinSegment[];
  recentSpins: HubSpinHistoryRecord[];
  isLoadingGames: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onRefreshGames: () => void | Promise<void>;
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
  onBack: () => void;
  onRequireLogin: () => void;
  onBuyTickets: () => void;
  onRechargeWallet: () => void;
  onNotify: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSectorPath(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return [
    `M ${cx} ${cy}`,
    `L ${start.x.toFixed(2)} ${start.y.toFixed(2)}`,
    `A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

function cubicEaseOutProgress(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3.6);
}

function formatSpinTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso || 'Recent';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getSpinOutcomeBadge(seg: {
  prizeType: HubSpinSegment['prizeType'];
  rewardMmk: number;
  ticketsAwarded: number;
  chancesAwarded: number;
}): { text: string; toneClass: string } {
  if (seg.prizeType === 'wallet' && seg.rewardMmk >= 1000) {
    return {
      text: `+${seg.rewardMmk.toLocaleString()} MMK`,
      toneClass: 'bg-amber-400/20 text-amber-200 border-amber-300/50',
    };
  }
  if (seg.prizeType === 'wallet' && seg.rewardMmk > 0) {
    return {
      text: `+${seg.rewardMmk.toLocaleString()} MMK`,
      toneClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
    };
  }
  if (seg.prizeType === 'ticket' || seg.ticketsAwarded > 0) {
    return {
      text: `+${seg.ticketsAwarded || 1} Ticket`,
      toneClass: 'bg-indigo-500/25 text-indigo-200 border-indigo-300/45',
    };
  }
  if (seg.prizeType === 'spin_chance' || seg.chancesAwarded > 0) {
    return {
      text: `+${seg.chancesAwarded || 1} Spin`,
      toneClass: 'bg-fuchsia-500/25 text-fuchsia-200 border-fuchsia-300/45',
    };
  }
  return {
    text: 'Try Again',
    toneClass: 'bg-white/10 text-white/75 border-white/15',
  };
}

export function SpinWheelGame({
  config,
  spinWheelSettings,
  spinEligibility,
  isLoggedIn,
  walletBalance,
  ticketBalance,
  spinChanceBalance,
  segments,
  recentSpins,
  isLoadingGames,
  muted,
  onToggleMute,
  onRefreshGames,
  onPlaySpinWheel,
  onBack,
  onRequireLogin,
  onRechargeWallet,
  onNotify,
}: SpinWheelGameProps) {
  const resolvedSettings = useMemo(
    () => resolveSpinWheelSettings(spinWheelSettings),
    [spinWheelSettings],
  );
  const wheelSegments = useMemo(() => {
    if (Array.isArray(segments) && segments.length > 0) return segments;
    return mapSpinWheelSegmentsToHubSegments(resolvedSettings);
  }, [resolvedSettings, segments]);
  const maxPrizeMmk = useMemo(() => {
    const segMax = wheelSegments.reduce(
      (max, seg) => Math.max(max, Math.round(Number(seg.rewardMmk) || 0)),
      0,
    );
    return segMax > 0 ? segMax : LUCKY_SPIN_MAX_PRIZE_MMK;
  }, [wheelSegments]);
  const activeDepositRules = useMemo(
    () => getActiveSpinDepositRules(resolvedSettings),
    [resolvedSettings],
  );
  const totalWeight = useMemo(
    () =>
      Math.max(
        1,
        wheelSegments.reduce((sum, seg) => sum + Math.max(0, Number(seg.weight) || 0), 0),
      ),
    [wheelSegments],
  );

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const [rotationDeg, setRotationDeg] = useState(0);
  const [transitionDurationMs, setTransitionDurationMs] = useState(0);
  const [isRequesting, setIsRequesting] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinError, setSpinError] = useState<string | null>(null);
  const [activeResult, setActiveResult] = useState<{
    segment: HubSpinSegment;
    entryType: HubSpinEntryType;
    duplicate: boolean;
    walletBalance: number;
    ticketBalance: number;
    spinChanceBalance: number;
  } | null>(null);
  const [confettiKey, setConfettiKey] = useState<string | null>(null);

  const rotationRef = useRef(0);
  const inFlightRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setPrefersReducedMotion(mql.matches);
    onChange();
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  // Lock page scrolling while the full-screen wheel overlay is open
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

  const remainingSpins =
    spinEligibility?.remainingSpinsToday !== undefined &&
    spinEligibility?.remainingSpinsToday !== null
      ? spinEligibility.remainingSpinsToday
      : spinChanceBalance;
  const usedSpinsToday = spinEligibility?.spinsUsedToday ?? 0;
  const todayDepositMmk = spinEligibility?.todayApprovedDepositMmk ?? 0;
  const earnedSpinsToday =
    spinEligibility?.earnedSpinsToday !== undefined && spinEligibility?.earnedSpinsToday !== null
      ? spinEligibility.earnedSpinsToday
      : 0;
  const adminBonusToday = spinEligibility?.adminBonusSpinsToday ?? 0;
  const maxSpinsPerDay =
    spinEligibility?.maxSpinsPerDay ?? resolvedSettings.maxSpinsPerDay ?? 5;
  const canSpinNow =
    isLoggedIn &&
    resolvedSettings.enabled !== false &&
    (spinEligibility ? spinEligibility.canSpin : remainingSpins > 0);
  const nextEntryLabel =
    !isLoggedIn
      ? 'Sign in to check your daily recharge spins'
      : canSpinNow
        ? `Ready to spin (${remainingSpins} spin${remainingSpins === 1 ? '' : 's'} left today)`
        : spinEligibility?.blockReason ||
          'Recharge 10,000 MMK = 1 · 30,000 MMK = 3 · 50,000 MMK = 5 (Max 5/day)';

  const handleSpinClick = useCallback(async () => {
    if (inFlightRef.current || isRequesting || isSpinning) return;
    if (!isLoggedIn) {
      onRequireLogin();
      return;
    }
    if (!canSpinNow) {
      setSpinError(
        spinEligibility?.blockReason ||
          'ယနေ့အတွက် Spin လှည့်ခွင့် မကျန်တော့ပါ။ အနည်းဆုံး 10,000 MMK ငွေဖြည့်၍ Spin ရယူပါ။',
      );
      return;
    }

    inFlightRef.current = true;
    setIsRequesting(true);
    setSpinError(null);
    setActiveResult(null);
    gamesAudio.lever();

    const requestId = `lspin_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    try {
      const res = await onPlaySpinWheel(requestId);
      if (!mountedRef.current) return;

      if (!res.ok || !res.segment) {
        inFlightRef.current = false;
        setIsRequesting(false);
        const errMsg = res.error || 'Spin Wheel request failed. Please try again.';
        setSpinError(errMsg);
        onNotify(errMsg, 'error');
        return;
      }

      const resolvedSeg = res.segment;
      const idxByServer =
        typeof res.segmentIndex === 'number' &&
        res.segmentIndex >= 0 &&
        res.segmentIndex < wheelSegments.length
          ? res.segmentIndex
          : wheelSegments.findIndex((s) => s.id === resolvedSeg.id);
      const targetIdx = idxByServer >= 0 ? idxByServer : 0;

      const startDeg = rotationRef.current;
      const targetDeg = computeHubWheelTargetRotation(
        startDeg,
        targetIdx,
        wheelSegments.length,
        prefersReducedMotion ? 1 : 6,
      );
      const durationMs = prefersReducedMotion ? 260 : 4200;

      setIsRequesting(false);
      setIsSpinning(true);
      setTransitionDurationMs(durationMs);

      // Force style transition on next animation frame so CSS always animates from startDeg -> targetDeg
      window.requestAnimationFrame(() => {
        if (!mountedRef.current) return;
        rotationRef.current = targetDeg;
        setRotationDeg(targetDeg);
      });

      const sliceDeg = 360 / Math.max(1, wheelSegments.length);
      let lastSliceBoundary = Math.floor(startDeg / sliceDeg);
      const animStart = performance.now();

      if (!prefersReducedMotion) {
        const tickLoop = (now: number) => {
          if (!mountedRef.current) return;
          const elapsed = now - animStart;
          const t = Math.min(1, elapsed / durationMs);
          const easedDeg = startDeg + (targetDeg - startDeg) * cubicEaseOutProgress(t);
          const sliceBoundary = Math.floor(easedDeg / sliceDeg);
          if (sliceBoundary !== lastSliceBoundary) {
            lastSliceBoundary = sliceBoundary;
            const pitch = 780 - t * 240;
            gamesAudio.tick(pitch);
          }
          if (t < 1) {
            rafRef.current = window.requestAnimationFrame(tickLoop);
          }
        };
        rafRef.current = window.requestAnimationFrame(tickLoop);
      }

      const settledWallet =
        typeof res.walletBalance === 'number' ? res.walletBalance : walletBalance;
      const settledTickets =
        typeof res.ticketBalance === 'number' ? res.ticketBalance : ticketBalance;
      const settledChances =
        typeof res.remainingSpinsToday === 'number'
          ? res.remainingSpinsToday
          : typeof res.spinChanceBalance === 'number'
            ? res.spinChanceBalance
            : Math.max(0, remainingSpins - 1);
      const usedEntryType: HubSpinEntryType =
        res.entryType || (res.spin?.entryType ?? 'recharge_spin');

      settleTimerRef.current = window.setTimeout(() => {
        if (!mountedRef.current) return;
        if (rafRef.current !== null) {
          window.cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        setIsSpinning(false);
        inFlightRef.current = false;

        const isWin =
          resolvedSeg.rewardMmk > 0 ||
          resolvedSeg.ticketsAwarded > 0 ||
          resolvedSeg.chancesAwarded > 0;

        if (resolvedSeg.rewardMmk >= 500) {
          gamesAudio.jackpot();
        } else if (isWin) {
          gamesAudio.win();
        } else {
          gamesAudio.reelStop();
        }

        if (isWin) {
          setConfettiKey(`win-${Date.now()}-${resolvedSeg.id}`);
        }

        setActiveResult({
          segment: resolvedSeg,
          entryType: usedEntryType,
          duplicate: Boolean(res.duplicate),
          walletBalance: settledWallet,
          ticketBalance: settledTickets,
          spinChanceBalance: settledChances,
        });

        if (resolvedSeg.rewardMmk > 0 && !res.duplicate) {
          onNotify(
            `Spin Wheel Win: +${resolvedSeg.rewardMmk.toLocaleString()} MMK credited to wallet!`,
            'success',
          );
        } else if (resolvedSeg.ticketsAwarded > 0 && !res.duplicate) {
          onNotify(
            `Spin Wheel Win: +${resolvedSeg.ticketsAwarded} Game Ticket added!`,
            'success',
          );
        } else if (resolvedSeg.chancesAwarded > 0 && !res.duplicate) {
          onNotify(
            `Spin Wheel Win: +${resolvedSeg.chancesAwarded} Free Spin Chance added!`,
            'success',
          );
        }
      }, durationMs + 70);
    } catch (err) {
      if (!mountedRef.current) return;
      inFlightRef.current = false;
      setIsRequesting(false);
      setIsSpinning(false);
      const errMsg = err instanceof Error ? err.message : 'Spin Wheel failed.';
      setSpinError(errMsg);
      onNotify(errMsg, 'error');
    }
  }, [
    canSpinNow,
    isLoggedIn,
    isRequesting,
    isSpinning,
    onNotify,
    onPlaySpinWheel,
    onRequireLogin,
    prefersReducedMotion,
    remainingSpins,
    spinEligibility?.blockReason,
    ticketBalance,
    walletBalance,
    wheelSegments,
  ]);

  const cx = 170;
  const cy = 170;
  const outerRimRadius = 162;
  const wheelRadius = 150;
  const count = Math.max(1, wheelSegments.length);
  const sliceDeg = 360 / count;

  const rimDots = useMemo(
    () =>
      Array.from({ length: 21 }, (_, idx) => {
        const deg = (idx * 360) / 21;
        const pt = polarToCartesian(cx, cy, 156, deg);
        return { idx, x: pt.x, y: pt.y };
      }),
    [],
  );

  const shellContent = (
    <div
      className="fixed inset-0 z-[9999] w-screen h-[100dvh] flex flex-col bg-gradient-to-br from-[#13072e] via-[#261052] to-[#12062b] text-white overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`${config.name} — ${config.myanmarName}`}
    >
      <AmbientMotes color="rgba(196, 181, 253, 0.45)" count={12} />

      {/* Top Glass Header */}
      <header className="relative z-20 shrink-0 min-h-[56px] px-3 py-2 flex items-center justify-between gap-2 bg-[#160936]/90 backdrop-blur-md border-b border-purple-300/20 shadow-lg">
        <button
          type="button"
          onClick={onBack}
          disabled={isRequesting || isSpinning}
          className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 active:scale-[0.96] transition-all text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0 border border-white/15 disabled:opacity-45"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Back</span>
        </button>

        <div className="min-w-0 flex-1 text-center px-1">
          <div className="text-xs sm:text-sm font-black leading-tight truncate text-white">
            {config.name}
          </div>
          <div className="text-[10px] font-semibold text-purple-200/85 truncate">
            {config.myanmarName}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute spin sounds' : 'Mute spin sounds'}
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 inline-flex items-center justify-center cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-white/70" />
            ) : (
              <Volume2 className="w-4 h-4 text-purple-200" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void onRefreshGames()}
            disabled={isLoadingGames || isRequesting || isSpinning}
            aria-label="Refresh balances"
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 inline-flex items-center justify-center cursor-pointer disabled:opacity-45"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingGames ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      {/* Scrollable Workspace */}
      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-5 py-4 pb-8">
        <div className="mx-auto w-full max-w-5xl grid grid-cols-1 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] gap-4 items-start">
          {/* LEFT STAGE: Balances + Interactive Wheel */}
          <div className="rounded-3xl bg-[#1d0d42]/88 backdrop-blur-md border border-purple-300/25 p-4 sm:p-5 space-y-4 shadow-2xl">
            {/* Live 3-Metric Lucky Spin Summary */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-white/8 border border-white/12 px-2.5 py-2">
                <div className="text-[10px] font-bold text-purple-200/80 flex items-center gap-1">
                  <Wallet className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span className="truncate">Wallet</span>
                </div>
                <div className="text-xs sm:text-sm font-mono-num font-black text-emerald-300 mt-0.5 tabular-nums truncate">
                  {isLoggedIn ? formatMmk(walletBalance) : 'Sign in'}
                </div>
              </div>

              <div className="rounded-2xl bg-white/8 border border-white/12 px-2.5 py-2">
                <div className="text-[10px] font-bold text-purple-200/80 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span className="truncate">Today Recharge</span>
                </div>
                <div className="text-xs sm:text-sm font-mono-num font-black text-amber-200 mt-0.5 tabular-nums truncate">
                  {isLoggedIn ? formatMmk(todayDepositMmk) : '0 MMK'}
                </div>
              </div>

              <div className="rounded-2xl bg-purple-500/25 border border-purple-300/35 px-2.5 py-2">
                <div className="text-[10px] font-bold text-purple-100 flex items-center gap-1">
                  <Disc3 className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />
                  <span className="truncate">Spins Left</span>
                </div>
                <div className="text-xs sm:text-sm font-mono-num font-black text-white mt-0.5 tabular-nums">
                  {isLoggedIn ? `${remainingSpins} / ${earnedSpinsToday}` : `0 / ${maxSpinsPerDay}`}
                </div>
              </div>
            </div>

            {/* Recharge Rule Tiers Banner */}
            <div className="rounded-xl bg-purple-500/15 border border-purple-300/25 px-3 py-2 space-y-1.5 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-purple-100 font-semibold min-w-0">
                  <Disc3 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span className="truncate">{nextEntryLabel}</span>
                </div>
                <span className="text-[10px] font-mono-num font-bold text-amber-200 shrink-0">
                  Max {maxPrizeMmk.toLocaleString()} MMK
                </span>
              </div>
              {activeDepositRules.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeDepositRules.map((rule) => {
                    const reached = isLoggedIn && todayDepositMmk >= rule.minDailyDepositMmk;
                    return (
                      <span
                        key={rule.id}
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-mono-num font-bold ${
                          reached
                            ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/45'
                            : 'bg-white/8 text-purple-100/90 border-white/15'
                        }`}
                      >
                        {rule.minDailyDepositMmk.toLocaleString()} MMK = {rule.spinCount} spin
                        {rule.spinCount > 1 ? 's' : ''}
                      </span>
                    );
                  })}
                  <span className="text-[10px] text-purple-200/75">
                    · Max {maxSpinsPerDay}/day (Resets 12:00 AM MMT)
                  </span>
                </div>
              )}
              {isLoggedIn && adminBonusToday > 0 && (
                <div className="text-[10px] font-bold text-fuchsia-200">
                  Includes +{adminBonusToday} admin bonus spin{adminBonusToday > 1 ? 's' : ''} today · Used: {usedSpinsToday}
                </div>
              )}
            </div>

            {/* SVG WHEEL */}
            <div className="relative flex flex-col items-center justify-center pt-2 pb-1">
              <div className="relative w-full max-w-[330px] aspect-square flex items-center justify-center">
                {/* Purple Ambient Glow Ring */}
                <div
                  className="pointer-events-none absolute inset-4 rounded-full bg-purple-500/25 blur-2xl"
                  aria-hidden="true"
                />

                {/* 12-o'clock Golden Pointer */}
                <svg
                  viewBox="0 0 40 36"
                  className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-30 w-9 h-8 drop-shadow-[0_3px_8px_rgba(0,0,0,0.6)]"
                  aria-hidden="true"
                >
                  <path
                    d="M20 33 L5 6 Q3 2 8 2 L32 2 Q37 2 35 6 Z"
                    fill="#3b0764"
                    stroke="#fbbf24"
                    strokeWidth="2.5"
                  />
                  <circle cx="20" cy="10" r="3.4" fill="#fef3c7" />
                </svg>

                {/* Rotating Wheel SVG */}
                <svg
                  viewBox="0 0 340 340"
                  className="w-full h-full drop-shadow-[0_12px_28px_rgba(8,3,24,0.65)]"
                  style={{
                    transform: `rotate(${rotationDeg}deg)`,
                    transition:
                      transitionDurationMs > 0
                        ? `transform ${transitionDurationMs}ms cubic-bezier(0.10, 0.88, 0.14, 1)`
                        : 'none',
                    willChange: 'transform',
                  }}
                  aria-hidden="true"
                >
                  {/* Outer Metallic Purple & Gold Bezel */}
                  <circle cx={cx} cy={cy} r={outerRimRadius} fill="#2e1065" />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={outerRimRadius - 2}
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="2.4"
                    opacity="0.85"
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={wheelRadius + 2}
                    fill="none"
                    stroke="#c4b5fd"
                    strokeWidth="1.2"
                    opacity="0.45"
                  />

                  {rimDots.map((dot) => (
                    <circle
                      key={dot.idx}
                      cx={dot.x}
                      cy={dot.y}
                      r={2.4}
                      fill={dot.idx % 2 === 0 ? '#fef3c7' : '#fbbf24'}
                      opacity={isSpinning ? 1 : 0.85}
                    />
                  ))}

                  {wheelSegments.map((seg, idx) => {
                    const startDeg = idx * sliceDeg;
                    const endDeg = (idx + 1) * sliceDeg;
                    const midDeg = startDeg + sliceDeg / 2;
                    const fill = seg.color || '#6d28d9';
                    const textFill = getContrastTextColor(fill);
                    const textPt = polarToCartesian(cx, cy, 98, midDeg);
                    const subPt = polarToCartesian(cx, cy, 70, midDeg);
                    const primaryText = seg.shortLabel || seg.label;
                    const showMyanmarSub = Boolean(seg.myanmarLabel && seg.rewardMmk >= 500);

                    return (
                      <g key={seg.id}>
                        <path
                          d={describeSectorPath(cx, cy, wheelRadius, startDeg, endDeg)}
                          fill={fill}
                          stroke="#f5f3ff"
                          strokeWidth="2"
                        />
                        <g
                          transform={`translate(${textPt.x.toFixed(2)}, ${textPt.y.toFixed(
                            2,
                          )}) rotate(${(midDeg - 90).toFixed(2)})`}
                        >
                          <text
                            x="0"
                            y="0"
                            fill={textFill}
                            fontSize={primaryText.length > 9 ? 10.5 : 12}
                            fontWeight="800"
                            textAnchor="middle"
                            dominantBaseline="central"
                            style={{ fontFamily: 'Plus Jakarta Sans, sans-serif' }}
                          >
                            {primaryText}
                          </text>
                        </g>
                        {showMyanmarSub && (
                          <g
                            transform={`translate(${subPt.x.toFixed(2)}, ${subPt.y.toFixed(
                              2,
                            )}) rotate(${(midDeg - 90).toFixed(2)})`}
                          >
                            <text
                              x="0"
                              y="0"
                              fill={textFill}
                              fontSize="8"
                              fontWeight="700"
                              opacity="0.9"
                              textAnchor="middle"
                              dominantBaseline="central"
                            >
                              {seg.myanmarLabel}
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  })}

                  {/* Center Hub Decorative Circles */}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={33}
                    fill="#1e0b4b"
                    stroke="#fef3c7"
                    strokeWidth="3.5"
                  />
                  <circle cx={cx} cy={cy} r={24} fill="#fbbf24" />
                </svg>

                {/* Accessible Center Hub Spin Button */}
                <button
                  type="button"
                  onClick={() => void handleSpinClick()}
                  disabled={isRequesting || isSpinning}
                  aria-label="Spin the wheel"
                  className="absolute z-20 w-14 h-14 rounded-full bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 text-slate-950 font-black text-xs tracking-wider shadow-[0_0_20px_rgba(251,191,36,0.5)] border-2 border-amber-100 flex items-center justify-center cursor-pointer transition-transform hover:scale-105 active:scale-95 disabled:opacity-75 disabled:cursor-not-allowed"
                >
                  {isRequesting || isSpinning ? (
                    <Loader2 className="w-5 h-5 animate-spin text-slate-950" />
                  ) : (
                    <span>SPIN</span>
                  )}
                </button>
              </div>
            </div>

            {spinError && (
              <div
                role="alert"
                className="rounded-xl bg-rose-500/18 border border-rose-300/45 px-3 py-2 text-xs text-rose-100"
              >
                {spinError}
              </div>
            )}

            {/* Primary CTA Buttons */}
            {!isLoggedIn ? (
              <button
                type="button"
                onClick={onRequireLogin}
                className="w-full min-h-[48px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] shadow-lg"
              >
                <span>Sign In to Spin / အကောင့်ဝင်ရန်</span>
              </button>
            ) : canSpinNow ? (
              <button
                type="button"
                onClick={() => void handleSpinClick()}
                disabled={isRequesting || isSpinning}
                className="w-full min-h-[50px] rounded-xl bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500 hover:brightness-110 active:scale-[0.98] transition-all text-white font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-purple-700/40 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isRequesting || isSpinning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isRequesting ? 'Preparing Spin...' : 'Spinning...'}</span>
                  </>
                ) : (
                  <>
                    <RotateCw className="w-4 h-4" />
                    <span>
                      {`Spin Now (${remainingSpins} spin${remainingSpins === 1 ? '' : 's'} left today)`}
                    </span>
                  </>
                )}
              </button>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={onRechargeWallet}
                  className="w-full min-h-[48px] rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-[0.98] transition-all text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg"
                >
                  <Wallet className="w-4 h-4" />
                  <span>Recharge Wallet to Earn Spins (10,000+ MMK)</span>
                </button>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Prize Table + Spin History */}
          <div className="space-y-4">
            {/* Prize & Odds Table */}
            <div className="rounded-3xl bg-[#1d0d42]/88 backdrop-blur-md border border-purple-300/25 p-4 space-y-3 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-sm font-black text-white">
                  <Gift className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>Prizes &amp; Clear Odds</span>
                </div>
                <span className="text-[11px] text-purple-200/80">
                  Max {maxPrizeMmk.toLocaleString()} MMK
                </span>
              </div>

              <div className="space-y-1.5">
                {wheelSegments.map((seg) => {
                  const pct = ((Math.max(0, seg.weight) / totalWeight) * 100).toFixed(1);
                  const badge = getSpinOutcomeBadge(seg);
                  return (
                    <div
                      key={seg.id}
                      className="rounded-xl bg-white/6 border border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-3.5 h-3.5 rounded-md shrink-0 border border-white/40"
                          style={{ backgroundColor: seg.color }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate">{seg.label}</div>
                          <div className="text-[10px] text-purple-200/80 truncate">
                            {seg.myanmarLabel}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-mono-num font-bold ${badge.toneClass}`}
                        >
                          {badge.text}
                        </span>
                        <span className="w-12 text-right font-mono-num font-black text-purple-100 tabular-nums">
                          {pct}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-purple-200/75 leading-relaxed">
                Approved wallet recharges earn daily spins: 10,000 MMK = 1, 30,000 MMK = 3,
                50,000 MMK = 5 (max {maxSpinsPerDay}/day, resets 12:00 AM MMT). Winning MMK
                credits directly to your Wallet balance.
              </p>
            </div>

            {/* Recent Spin History */}
            <div className="rounded-3xl bg-[#1d0d42]/88 backdrop-blur-md border border-purple-300/25 p-4 space-y-2.5 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-sm font-black text-white">
                  <Clock className="w-4 h-4 text-purple-300 shrink-0" />
                  <span>Recent Spin History</span>
                </div>
                {recentSpins.length > 0 && (
                  <span className="text-[11px] font-mono-num text-purple-200/75">
                    {recentSpins.length}
                  </span>
                )}
              </div>

              {!isLoggedIn ? (
                <div className="rounded-xl bg-white/5 border border-white/10 p-3 text-xs text-purple-200/75">
                  Sign in to track your personal Spin Wheel results and prizes.
                </div>
              ) : recentSpins.length === 0 ? (
                <div className="rounded-xl bg-white/5 border border-white/10 p-3 text-xs text-purple-200/75">
                  No spins yet. Recharge 10,000 MMK or more to unlock daily Lucky Spins up to{' '}
                  {maxPrizeMmk.toLocaleString()} MMK.
                </div>
              ) : (
                <div className="divide-y divide-white/10 max-h-[280px] overflow-y-auto pr-1">
                  {recentSpins.slice(0, 15).map((item) => {
                    const badge = getSpinOutcomeBadge(item);
                    return (
                      <div
                        key={item.id}
                        className="py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate">
                            {item.segmentLabel}
                          </div>
                          <div className="text-[10px] text-purple-200/75 flex items-center gap-1.5 flex-wrap">
                            <span>
                              {item.entryType === 'admin_spin'
                                ? 'Admin Bonus Spin'
                                : item.entryType === 'recharge_spin' || item.entryType === 'lucky_spin'
                                  ? 'Recharge Lucky Spin'
                                  : item.entryType === 'spin_chance'
                                    ? 'Spin Chance'
                                    : 'Legacy Ticket'}
                            </span>
                            <span>·</span>
                            <span>{formatSpinTimestamp(item.createdAt)}</span>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-mono-num font-black shrink-0 ${badge.toneClass}`}
                        >
                          {badge.text}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Celebration / Result Modal */}
      {activeResult && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Spin result"
        >
          {confettiKey &&
            (activeResult.segment.rewardMmk > 0 ||
              activeResult.segment.ticketsAwarded > 0 ||
              activeResult.segment.chancesAwarded > 0) && (
              <ConfettiBurst
                burstKey={confettiKey}
                count={activeResult.segment.rewardMmk >= 500 ? 38 : 24}
                originX={50}
                originY={30}
              />
            )}

          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-[#220f4d] border border-purple-300/35 p-5 text-center space-y-4 shadow-2xl">
            <button
              type="button"
              onClick={() => setActiveResult(null)}
              aria-label="Close result dialog"
              className="absolute top-3 right-3 w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center justify-center text-white/80 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div
              className={`mx-auto w-14 h-14 rounded-2xl border flex items-center justify-center ${
                activeResult.segment.rewardMmk > 0 ||
                activeResult.segment.ticketsAwarded > 0 ||
                activeResult.segment.chancesAwarded > 0
                  ? 'bg-gradient-to-br from-amber-400/30 to-purple-500/30 border-amber-300/60 shadow-[0_0_24px_rgba(251,191,36,0.35)]'
                  : 'bg-white/10 border-white/20'
              }`}
            >
              <Trophy
                className={`w-7 h-7 ${
                  activeResult.segment.rewardMmk > 0
                    ? 'text-amber-200'
                    : activeResult.segment.ticketsAwarded > 0 ||
                        activeResult.segment.chancesAwarded > 0
                      ? 'text-fuchsia-200'
                      : 'text-white/65'
                }`}
              />
            </div>

            <div className="space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-purple-200/80">
                {activeResult.entryType === 'admin_spin'
                  ? 'Admin Bonus Spin'
                  : 'Daily Lucky Spin'}
              </div>
              <h2 className="text-2xl font-black text-white">{activeResult.segment.label}</h2>
              <p className="text-xs font-semibold text-amber-200">
                {activeResult.segment.myanmarLabel}
              </p>
              {activeResult.duplicate && (
                <p className="text-[11px] text-purple-200/80">
                  Already processed for this spin request.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-white/8 border border-white/10 p-2">
                <div className="text-[10px] text-purple-200/75">Wallet</div>
                <div className="font-mono-num font-black text-emerald-300 mt-0.5 tabular-nums truncate">
                  {formatMmk(activeResult.walletBalance)}
                </div>
              </div>
              <div className="rounded-xl bg-white/8 border border-white/10 p-2">
                <div className="text-[10px] text-purple-200/75">Spins Left Today</div>
                <div className="font-mono-num font-black text-fuchsia-200 mt-0.5 tabular-nums">
                  {activeResult.spinChanceBalance}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {activeResult.spinChanceBalance > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveResult(null);
                    void handleSpinClick();
                  }}
                  className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 hover:brightness-110 text-white font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span>Spin Again ({activeResult.spinChanceBalance} left today)</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setActiveResult(null);
                    onRechargeWallet();
                  }}
                  className="w-full min-h-[46px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Wallet className="w-4 h-4" />
                  <span>Recharge Wallet for More Spins</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveResult(null)}
                className="w-full min-h-[40px] rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs cursor-pointer"
              >
                Continue Viewing
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (typeof document === 'undefined') return shellContent;
  return createPortal(shellContent, document.body);
}
