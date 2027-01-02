import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Coins,
  Gift,
  Lock,
  Sparkles,
  Trophy,
  WalletCards,
  X,
} from 'lucide-react';
import { formatMmk } from '../data/catalog';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import type { SpinWheelSegment, SpinWheelSettings, UserAccount } from '../types/store';
import {
  type SpinEligibilitySummary,
  computeWheelTargetRotation,
  getActiveSpinSegments,
  getContrastTextColor,
  sanitizeHexColor,
} from '../utils/spinWheel';

interface SpinWheelSvgProps {
  segments: SpinWheelSegment[];
  size: number;
  rotation?: number;
  isSpinning?: boolean;
  mini?: boolean;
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

export function SpinWheelSvg({
  segments,
  size,
  rotation = 0,
  isSpinning = false,
  mini = false,
}: SpinWheelSvgProps) {
  const safeSegments = segments.length > 0 ? segments : [];
  const count = Math.max(1, safeSegments.length);
  const sliceDeg = 360 / count;
  const cx = 160;
  const cy = 160;
  const wheelRadius = 144;
  const outerRimRadius = 154;

  const rimDots = useMemo(() => {
    const dotsCount = mini ? 12 : 18;
    return Array.from({ length: dotsCount }, (_, idx) => {
      const deg = (idx * 360) / dotsCount;
      const pt = polarToCartesian(cx, cy, 149, deg);
      return { idx, x: pt.x, y: pt.y };
    });
  }, [mini]);

  return (
    <div
      className="relative inline-flex items-center justify-center select-none"
      style={{ width: size, height: size }}
    >
      {/* Top 12-o'clock Pointer */}
      <svg
        viewBox="0 0 36 32"
        className={`absolute left-1/2 -translate-x-1/2 z-20 drop-shadow-[0_2px_4px_rgba(41,32,18,0.4)] ${
          mini ? '-top-1.5 w-4 h-3.5' : '-top-2.5 w-8 h-7'
        }`}
        aria-hidden="true"
      >
        <path
          d="M18 30 L4 5 Q2 1 7 1 L29 1 Q34 1 32 5 Z"
          fill="#292012"
          stroke="#fbbf24"
          strokeWidth="2.4"
        />
        <circle cx="18" cy="8" r="3" fill="#fbbf24" />
      </svg>

      {/* Rotating Wheel */}
      <svg
        viewBox="0 0 320 320"
        width={size}
        height={size}
        className="w-full h-full drop-shadow-[0_6px_18px_rgba(41,32,18,0.22)]"
        style={{
          transform: `rotate(${rotation}deg)`,
          transition: isSpinning
            ? 'transform 4200ms cubic-bezier(0.12, 0.85, 0.18, 1)'
            : 'transform 220ms ease-out',
          willChange: 'transform',
        }}
        aria-hidden="true"
      >
        {/* Outer Bezel Ring */}
        <circle cx={cx} cy={cy} r={outerRimRadius} fill="#292012" />
        <circle
          cx={cx}
          cy={cy}
          r={outerRimRadius - 2}
          fill="none"
          stroke="#fbbf24"
          strokeWidth="2"
          opacity="0.7"
        />

        {/* Rim Decorative Studs */}
        {rimDots.map((dot) => (
          <circle
            key={dot.idx}
            cx={dot.x}
            cy={dot.y}
            r={mini ? 2.6 : 2.3}
            fill={dot.idx % 2 === 0 ? '#fde68a' : '#f59e0b'}
          />
        ))}

        {/* Pie Slices */}
        {count === 1 ? (
          <g>
            <circle
              cx={cx}
              cy={cy}
              r={wheelRadius}
              fill={sanitizeHexColor(safeSegments[0]?.color, '#f59e0b')}
              stroke="#fffaf0"
              strokeWidth={mini ? '2' : '2.2'}
            />
            {!mini && safeSegments[0]?.label && (
              <text
                x={cx}
                y={cy - wheelRadius * 0.48}
                fill={getContrastTextColor(sanitizeHexColor(safeSegments[0]?.color, '#f59e0b'))}
                fontSize="14"
                fontWeight="800"
                textAnchor="middle"
                dominantBaseline="central"
                style={{ fontFamily: 'Plus Jakarta Sans, sans-serif' }}
              >
                {safeSegments[0].label.length > 14
                  ? `${safeSegments[0].label.slice(0, 13)}…`
                  : safeSegments[0].label}
              </text>
            )}
          </g>
        ) : (
          safeSegments.map((seg, idx) => {
            const startDeg = idx * sliceDeg;
            const endDeg = (idx + 1) * sliceDeg;
            const midDeg = startDeg + sliceDeg / 2;
            const fill = sanitizeHexColor(seg.color, '#f59e0b');
            const textFill = getContrastTextColor(fill);
            const labelRadius = count >= 10 ? 96 : 92;
            const textPt = polarToCartesian(cx, cy, labelRadius, midDeg);
            const displayLabel =
              seg.label.length > 12 ? `${seg.label.slice(0, 11)}…` : seg.label;
            const fontSize =
              count >= 12 ? 9.5 : count >= 9 ? 10.5 : count >= 7 ? 11.5 : 13;

            return (
              <g key={seg.id}>
                <path
                  d={describeSectorPath(cx, cy, wheelRadius, startDeg, endDeg)}
                  fill={fill}
                  stroke="#fffaf0"
                  strokeWidth={mini ? '2' : '2.2'}
                />
                {!mini && (
                  <g
                    transform={`translate(${textPt.x.toFixed(2)}, ${textPt.y.toFixed(
                      2,
                    )}) rotate(${(midDeg - 90).toFixed(2)})`}
                  >
                    <text
                      x="0"
                      y="0"
                      fill={textFill}
                      fontSize={fontSize}
                      fontWeight="800"
                      textAnchor="middle"
                      dominantBaseline="central"
                      style={{
                        fontFamily: 'Plus Jakarta Sans, sans-serif',
                        letterSpacing: '-0.01em',
                      }}
                    >
                      {displayLabel}
                    </text>
                  </g>
                )}
              </g>
            );
          })
        )}

        {/* Inner Hub */}
        <circle
          cx={cx}
          cy={cy}
          r={mini ? 28 : 26}
          fill="#292012"
          stroke="#fef3c7"
          strokeWidth="3.5"
        />
        <circle cx={cx} cy={cy} r={mini ? 16 : 15} fill="#fbbf24" />
        <circle cx={cx} cy={cy} r={mini ? 6 : 5.5} fill="#292012" />
      </svg>
    </div>
  );
}

interface SpinWheelFloatingWidgetProps {
  settings: SpinWheelSettings;
  eligibility?: SpinEligibilitySummary;
  onOpen: () => void;
  onDismiss: () => void;
}

export function SpinWheelFloatingWidget({
  settings,
  eligibility,
  onOpen,
  onDismiss,
}: SpinWheelFloatingWidgetProps) {
  const activeSegments = useMemo(
    () => getActiveSpinSegments(settings),
    [settings],
  );

  if (!settings.enabled || activeSegments.length === 0) {
    return null;
  }

  const remainingSpins =
    eligibility &&
    eligibility.remainingSpinsToday !== null &&
    eligibility.remainingSpinsToday > 0
      ? eligibility.remainingSpinsToday
      : 0;
  const openAriaLabel =
    remainingSpins > 0
      ? `Open Lucky Spin Wheel — ${remainingSpins} spin${remainingSpins > 1 ? 's' : ''} left today`
      : `Open ${settings.title || 'Lucky Spin Wheel'} — Spin & Win`;

  return (
    <div
      className="fixed bottom-[calc(68px+env(safe-area-inset-bottom,0px))] right-3 md:bottom-6 md:right-6 z-40 flex flex-col items-end"
      aria-label="Spin Wheel shortcut"
    >
      <div className="relative">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
          aria-label="Close Spin Wheel"
          title="ပိတ်မည်"
          className="absolute -top-2 -right-1.5 z-40 w-5 h-5 md:w-6 md:h-6 rounded-full bg-[#292012] text-[#fef3c7] border-2 border-white shadow-md flex items-center justify-center hover:bg-red-600 transition-colors cursor-pointer"
        >
          <X className="w-2.5 h-2.5 md:w-3 md:h-3 stroke-[2.8]" />
        </button>

        {remainingSpins > 0 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-2 -left-1.5 z-40 min-w-[20px] h-[20px] md:min-w-[22px] md:h-[22px] px-1 rounded-full bg-emerald-500 text-white border-2 border-white shadow-md flex items-center justify-center text-[10px] font-black font-mono-num leading-none"
          >
            {remainingSpins}
          </span>
        )}

        <button
          type="button"
          onClick={onOpen}
          aria-label={openAriaLabel}
          className="group flex flex-row md:flex-col items-center gap-1.5 md:gap-0 pl-1 pr-2.5 py-0.5 md:p-1.5 rounded-full md:rounded-2xl bg-[var(--bg-surface)]/95 backdrop-blur-md border border-[var(--border-strong)] shadow-[0_8px_24px_rgba(0,0,0,0.24)] hover:border-[var(--ink-main)] active:scale-[0.96] transition-all cursor-pointer"
        >
          <div className="transition-transform duration-300 group-hover:scale-105 shrink-0">
            <div className="yy-spin-idle-wheel md:hidden">
              <SpinWheelSvg
                segments={activeSegments}
                size={28}
                rotation={0}
                mini
              />
            </div>
            <div className="yy-spin-idle-wheel hidden md:block">
              <SpinWheelSvg
                segments={activeSegments}
                size={60}
                rotation={0}
                mini
              />
            </div>
          </div>
          <span className="md:mt-1 px-1.5 py-0.5 rounded-full md:rounded-lg bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-[10px] font-extrabold font-mono-num tracking-tight whitespace-nowrap leading-none">
            Spin &amp; Win
          </span>
        </button>
      </div>
    </div>
  );
}

interface SpinWheelModalProps {
  isOpen: boolean;
  settings: SpinWheelSettings;
  user: UserAccount | null;
  walletBalance: number;
  eligibility: SpinEligibilitySummary;
  onClose: () => void;
  onRequireLogin: () => void;
  onGoRecharge?: () => void;
  onPlaySpin: () => Promise<{
    ok: boolean;
    segment?: SpinWheelSegment;
    bonusAmountMmk: number;
    walletBalance?: number;
    error?: string;
  }>;
  onCommitReward: (params: {
    segment: SpinWheelSegment;
    bonusAmountMmk: number;
    nextWalletBalance?: number;
  }) => void;
  onNotify: (msg: string, tone: 'info' | 'success' | 'warn' | 'error') => void;
}

export function SpinWheelModal({
  isOpen,
  settings,
  user,
  walletBalance,
  eligibility,
  onClose,
  onRequireLogin,
  onGoRecharge,
  onPlaySpin,
  onCommitReward,
  onNotify,
}: SpinWheelModalProps) {
  const activeSegments = useMemo(
    () => getActiveSpinSegments(settings),
    [settings],
  );
  const [wheelRotation, setWheelRotation] = useState(0);
  const [isRequesting, setIsRequesting] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [winResult, setWinResult] = useState<{
    segment: SpinWheelSegment;
    bonusAmountMmk: number;
  } | null>(null);
  const [spinError, setSpinError] = useState('');
  const finishTimerRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    return () => {
      inFlightRef.current = false;
      if (finishTimerRef.current) {
        window.clearTimeout(finishTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      inFlightRef.current = false;
      if (finishTimerRef.current) {
        window.clearTimeout(finishTimerRef.current);
        finishTimerRef.current = null;
      }
      setSpinError('');
      setWinResult(null);
      setIsRequesting(false);
      setIsSpinning(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const requiresSignIn = isSupabaseConfigured && !user;
  const remainingToday = eligibility.remainingSpinsToday;
  const earnedToday = eligibility.earnedSpinsToday;
  const hasRemaining = remainingToday === null || remainingToday > 0;
  const isLocked = !requiresSignIn && !eligibility.canSpin;

  const progressPct = eligibility.nextRule
    ? Math.min(
        100,
        Math.round(
          (eligibility.todayApprovedDepositMmk /
            Math.max(1, eligibility.nextRule.minDailyDepositMmk)) *
            100,
        ),
      )
    : eligibility.matchedRule
      ? 100
      : 0;

  const handleSpinClick = async () => {
    if (inFlightRef.current || isRequesting || isSpinning) return;

    if (requiresSignIn) {
      onClose();
      onRequireLogin();
      return;
    }

    if (!settings.enabled) {
      const msg = 'Spin Wheel ကို ယာယီပိတ်ထားပါသည်။';
      setSpinError(msg);
      return;
    }

    if (!eligibility.canSpin) {
      const blockMsg =
        eligibility.blockReason ||
        'ယနေ့အတွက် လှည့်ခွင့်မရှိတော့ပါ / သတ်မှတ်ငွေပမာဏ ထပ်မံဖြည့်သွင်းပါ။';
      setSpinError(blockMsg);
      return;
    }

    inFlightRef.current = true;
    setSpinError('');
    setWinResult(null);
    setIsRequesting(true);
    let startedSpinAnimation = false;

    try {
      const res = await onPlaySpin();
      if (!res.ok || !res.segment) {
        const msg = res.error || 'Spin လှည့်ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။';
        setSpinError(msg);
        return;
      }

      const winningSeg = res.segment;
      const foundIndex = activeSegments.findIndex((s) => s.id === winningSeg.id);
      const targetIndex = foundIndex >= 0 ? foundIndex : 0;

      const nextRotation = computeWheelTargetRotation(
        wheelRotation,
        targetIndex,
        activeSegments.length,
      );

      startedSpinAnimation = true;
      setIsRequesting(false);
      setIsSpinning(true);
      setWheelRotation(nextRotation);

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const animationMs = prefersReduced ? 350 : 4250;

      if (finishTimerRef.current) {
        window.clearTimeout(finishTimerRef.current);
      }

      finishTimerRef.current = window.setTimeout(() => {
        inFlightRef.current = false;
        setIsSpinning(false);
        setWinResult({
          segment: winningSeg,
          bonusAmountMmk: res.bonusAmountMmk,
        });
        onCommitReward({
          segment: winningSeg,
          bonusAmountMmk: res.bonusAmountMmk,
          nextWalletBalance: res.walletBalance,
        });
        if (res.bonusAmountMmk > 0) {
          onNotify(
            `🎉 ဂုဏ်ယူပါတယ်! ${res.segment?.label || `${formatMmk(res.bonusAmountMmk)}`} Wallet ထဲသို့ ထည့်သွင်းပြီးပါပြီ။`,
            'success',
          );
        } else {
          onNotify(`${winningSeg.label} ကျပါသည်။`, 'info');
        }
      }, animationMs);
    } catch (err) {
      startedSpinAnimation = false;
      setIsSpinning(false);
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Spin Wheel ချိတ်ဆက်ရာတွင် အမှားဖြစ်ပေါ်ပါသည်။';
      setSpinError(msg);
    } finally {
      if (!startedSpinAnimation) {
        inFlightRef.current = false;
        setIsRequesting(false);
      }
    }
  };

  const handleCloseModal = () => {
    if (isSpinning) return;
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="spin-wheel-modal-title"
      onClick={handleCloseModal}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[430px] sm:max-w-md bg-[var(--bg-page)] rounded-t-3xl sm:rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
      >
        <div className="sm:hidden w-10 h-1.5 bg-[var(--border-strong)] rounded-full mx-auto mt-2.5" />

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-soft)] bg-[var(--bg-surface)] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] flex items-center justify-center shrink-0 shadow-xs">
              <Gift className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2
                id="spin-wheel-modal-title"
                className="text-sm font-bold text-[var(--ink-main)] truncate"
              >
                {settings.title || 'Lucky Spin Wheel'}
              </h2>
              <p className="text-[11px] text-[var(--ink-muted)] truncate">
                {settings.subtitle || 'ကံစမ်းမဲဘီးလှည့်ပြီး Wallet Bonus ရယူပါ'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSpinning}
            onClick={handleCloseModal}
            aria-label="Close Spin Wheel modal"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-40"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-3.5">
          {/* Wallet & Daily Remaining Spins Card */}
          <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <WalletCards className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0" />
                <span className="text-[var(--ink-muted)]">Wallet:</span>
                <span className="font-mono-num font-extrabold text-[var(--ink-main)] truncate">
                  {formatMmk(walletBalance)}
                </span>
              </div>
              <div className="text-right shrink-0">
                <div
                  className={`text-xs font-extrabold font-mono-num ${
                    hasRemaining ? 'text-[#15803d]' : 'text-[#b45309]'
                  }`}
                >
                  {remainingToday === null
                    ? 'Unlimited Spins'
                    : `ယနေ့ လှည့်ခွင့်ကျန်ရှိမှု: ${remainingToday} ကြိမ်`}
                </div>
                {earnedToday !== null && (
                  <div className="text-[10px] text-[var(--ink-muted)] font-mono-num">
                    သုံးပြီး {eligibility.spinsUsedToday} / ရရှိခွင့် {earnedToday} ကြိမ်
                  </div>
                )}
              </div>
            </div>

            {eligibility.depositRulesEnabled && (
              <div className="pt-2 border-t border-[var(--border-soft)] space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
                    <Coins className="w-3.5 h-3.5 text-[var(--theme-accent-text)]" />
                    <span>ယနေ့ Approved ငွေသွင်းမှု:</span>
                  </span>
                  <span className="font-mono-num font-extrabold text-[var(--ink-main)]">
                    {formatMmk(eligibility.todayApprovedDepositMmk)}
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-2 rounded-full bg-[var(--border-soft)] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      remainingToday && remainingToday > 0
                        ? 'bg-emerald-500'
                        : 'bg-[var(--theme-accent-bg)]'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                {/* Next-Tier Hint */}
                {eligibility.nextRule && eligibility.neededMoreMmk > 0 ? (
                  <p className="text-[11px] font-medium text-[var(--ink-muted)] bg-[var(--bg-subtle)] border border-[var(--border-soft)] rounded-lg px-2.5 py-1.5 leading-relaxed">
                    နောက်ထပ်{' '}
                    <span className="font-mono-num font-extrabold text-[var(--theme-accent-text)]">
                      {formatMmk(eligibility.neededMoreMmk)}
                    </span>{' '}
                    ထပ်သွင်းလျှင်{' '}
                    <span className="font-mono-num font-extrabold text-[var(--ink-main)]">
                      {eligibility.nextRuleEffectiveSpins} ကြိမ်
                    </span>{' '}
                    {eligibility.earnedSpinsToday !== null &&
                      eligibility.earnedSpinsToday > 0 && (
                        <span className="font-mono-num font-bold text-[#15803d]">
                          (+{eligibility.additionalSpinsForNextRule} ကြိမ်)
                        </span>
                      )}{' '}
                    ထပ်ရမည်
                  </p>
                ) : eligibility.matchedRule ? (
                  <p className="text-[11px] font-medium text-[#15803d] bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    အမြင့်ဆုံး Tier ({earnedToday} ကြိမ်) ရရှိထားပါသည် · ည ၁၂:၀၀ တွင်
                    အသစ်ပြန်စပါမည်
                  </p>
                ) : null}

                {/* Daily Recharge Tiers Strip */}
                {eligibility.activeRules.length > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-[#786446]">
                      <span>Daily Recharge Tiers (ည ၁၂:၀၀ MMT ပြန်စ)</span>
                      {eligibility.maxSpinsPerDay > 0 && (
                        <span className="font-mono-num font-bold">
                          Max {eligibility.maxSpinsPerDay} ကြိမ်/နေ့
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {eligibility.activeRules.map((rule) => {
                        const unlocked =
                          eligibility.todayApprovedDepositMmk >=
                          rule.minDailyDepositMmk;
                        const effectiveSpins =
                          eligibility.maxSpinsPerDay > 0
                            ? Math.min(rule.spinCount, eligibility.maxSpinsPerDay)
                            : rule.spinCount;
                        return (
                          <div
                            key={rule.id}
                            className={`rounded-lg border px-2 py-1 text-center ${
                              unlocked
                                ? 'bg-emerald-50 border-emerald-300 text-[#15803d]'
                                : 'bg-[#fffaf0] border-[#f3e4c3] text-[#786446]'
                            }`}
                          >
                            <div className="text-[10px] font-mono-num font-bold truncate">
                              {formatMmk(rule.minDailyDepositMmk)}
                            </div>
                            <div className="text-[10px] font-mono-num font-extrabold">
                              {effectiveSpins} ကြိမ် {unlocked ? '✓' : ''}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Interactive SVG Wheel */}
          <div className="flex flex-col items-center justify-center pt-0.5 pb-0.5">
            <SpinWheelSvg
              segments={activeSegments}
              size={256}
              rotation={wheelRotation}
              isSpinning={isSpinning}
            />
          </div>

          {/* Prize Result Banner */}
          {winResult && (
            <div
              role="status"
              className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex items-center gap-2.5"
            >
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Trophy className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-extrabold text-[#15803d] flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{winResult.segment.label} ပေါက်ပါသည်!</span>
                </div>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  {winResult.bonusAmountMmk > 0
                    ? `${formatMmk(winResult.bonusAmountMmk)} ကို Wallet ထဲသို့ အလိုအလျောက် ထည့်သွင်းပြီးပါပြီ။`
                    : 'နောက်တစ်ကြိမ် ထပ်မံကံစမ်းနိုင်ပါသည်။'}
                </p>
              </div>
            </div>
          )}

          {/* Error / Eligibility Alert */}
          {spinError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{spinError}</span>
            </div>
          )}

          {/* Primary Action CTA — clickable even when eligibility is 0 so user sees clear guidance */}
          <div className="space-y-2">
            <button
              type="button"
              disabled={isRequesting || isSpinning}
              onClick={handleSpinClick}
              className={`w-full h-12 rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait ${
                isLocked
                  ? 'bg-[var(--bg-subtle)] text-[var(--ink-muted)] border border-[var(--border-strong)] hover:brightness-95'
                  : 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-md hover:brightness-95 active:scale-[0.98]'
              }`}
            >
              {requiresSignIn ? (
                <>
                  <Lock className="w-4 h-4" />
                  <span>အကောင့်ဝင်ပြီး Spin လှည့်မည်</span>
                </>
              ) : isRequesting ? (
                <span>စစ်ဆေးနေပါသည်...</span>
              ) : isSpinning ? (
                <>
                  <Sparkles className="w-4 h-4 animate-spin" />
                  <span>ဘီးလှည့်နေပါသည်...</span>
                </>
              ) : isLocked ? (
                <>
                  <Lock className="w-4 h-4" />
                  <span>ယနေ့အတွက် လှည့်ခွင့်မရှိတော့ပါ</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>လှည့်မည် (SPIN NOW)</span>
                </>
              )}
            </button>

            {isLocked && onGoRecharge && (
              <button
                type="button"
                disabled={isSpinning || isRequesting}
                onClick={onGoRecharge}
                className="w-full h-10 rounded-xl bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm hover:brightness-95 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
              >
                <span>ငွေဖြည့်ရန် (Recharge)</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Active Prizes Overview */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3 space-y-2">
            <div className="text-[11px] font-bold text-[var(--ink-muted)]">
              Spin Wheel ဆုလာဘ်များ ({activeSegments.length} slots)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {(() => {
                const totalWeight = activeSegments.reduce(
                  (sum, s) => sum + Math.max(0, Number(s.weight) || 0),
                  0,
                );
                return activeSegments.map((seg) => {
                  const pct =
                    totalWeight > 0
                      ? ((Math.max(0, Number(seg.weight) || 0) / totalWeight) * 100).toFixed(1)
                      : '0.0';
                  return (
                    <div
                      key={seg.id}
                      className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-soft)] min-w-0"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                          style={{ backgroundColor: sanitizeHexColor(seg.color) }}
                        />
                        <span className="text-[11px] font-bold text-[var(--ink-main)] truncate">
                          {seg.label}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono-num font-bold text-[var(--ink-muted)] shrink-0">
                        {pct}%
                      </span>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

