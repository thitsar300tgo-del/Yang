import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatMmk } from '../../data/catalog';
import { gamesAudio } from '../../utils/gamesAudio';
import { getWinFactor } from '../../utils/gamesHub';
import { BetBar, GameStageHeader, GameStatStrip } from './BetBar';
import type { MiniGamePanelProps } from './gameTypes';

type Risk = 'low' | 'medium' | 'high';
const ROWS = 10;

// 11 symmetric buckets spanning 33x ... 0.3x ... 33x on High risk
const RISK_BUCKETS: Record<Risk, number[]> = {
  low: [5.6, 2.4, 1.6, 1.1, 0.9, 0.6, 0.9, 1.1, 1.6, 2.4, 5.6],
  medium: [16, 6, 2.5, 1.3, 0.7, 0.4, 0.7, 1.3, 2.5, 6, 16],
  high: [33, 12, 5, 2, 0.8, 0.3, 0.8, 2, 5, 12, 33],
};

export function PlinkoPanel({
  config,
  mode,
  balance,
  muted,
  onToggleMute,
  onBack,
  onReserveStake,
  onSettleRound,
  onNotify,
}: MiniGamePanelProps) {
  const [stake, setStake] = useState(Math.min(config.maxBetMmk, Math.max(config.minBetMmk, 1000)));
  const [risk, setRisk] = useState<Risk>(config.plinkoDefaultRisk ?? 'high');
  const [dropping, setDropping] = useState(false);
  const [autoDrop, setAutoDrop] = useState(false);
  const [ball, setBall] = useState<{ x: number; y: number } | null>(null);
  const [landedSlot, setLandedSlot] = useState<number | null>(null);
  const [lastWin, setLastWin] = useState(0);
  const [status, setStatus] = useState('DROP နှိပ်ပါ (သို့) အောက်သို့ Swipe လုပ်ပါ');

  const rafRef = useRef<number | null>(null);
  const autoTimerRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const autoRef = useRef(autoDrop);
  const dropRef = useRef<() => void>(() => {});
  autoRef.current = autoDrop;

  useEffect(() => {
    setStake((s) => Math.min(config.maxBetMmk, Math.max(config.minBetMmk, s)));
  }, [config.minBetMmk, config.maxBetMmk]);

  useEffect(() => {
    if (!dropping && config.plinkoDefaultRisk) {
      setRisk(config.plinkoDefaultRisk);
    }
  }, [config.plinkoDefaultRisk, dropping]);

  useEffect(() => {
    const cleanup = () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (autoTimerRef.current) {
        window.clearTimeout(autoTimerRef.current);
        autoTimerRef.current = null;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (autoTimerRef.current) {
          window.clearTimeout(autoTimerRef.current);
          autoTimerRef.current = null;
        }
        setAutoDrop(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      cleanup();
    };
  }, []);

  const buckets = useMemo(
    () => RISK_BUCKETS[risk].map((m) => Number(Math.min(config.multiplierCap, m).toFixed(1))),
    [config.multiplierCap, risk],
  );

  const handleDrop = useCallback(() => {
    if (dropping) return;
    const resv = onReserveStake(config.id, stake);
    if (!resv.ok) {
      setAutoDrop(false);
      onNotify(resv.error || 'လောင်းကြေး မလုံလောက်ပါ။', 'error');
      return;
    }

    gamesAudio.click();
    const lowPull = ((config.plinkoLowBucketWeightPercent ?? 55) - 35) / 100; // higher = pulls toward 0.3x/0.6x center
    const biasPull = (getWinFactor(config) - 0.5) * 0.22;
    const centerPull = Math.min(0.42, Math.max(-0.22, lowPull * 0.45 - biasPull));
    const dirs: number[] = [];
    let pos = 0;
    for (let i = 0; i < ROWS; i++) {
      const center = i / 2;
      const rightChance =
        pos < center ? 0.5 + centerPull : pos > center ? 0.5 - centerPull : 0.5;
      const d = Math.random() < rightChance ? 1 : 0;
      pos += d;
      dirs.push(d);
    }
    const targetSlot = dirs.reduce((a, b) => a + b, 0);
    const mult = buckets[targetSlot];

    setDropping(true);
    setLandedSlot(null);
    setStatus('Dropping...');

    const start = performance.now();
    const stepMs = 135;
    let lastRow = -1;

    const tick = (now: number) => {
      const exact = (now - start) / stepMs;
      if (exact >= ROWS) {
        setBall(null);
        setLandedSlot(targetSlot);
        setDropping(false);
        const isJp = targetSlot === 0 || targetSlot === ROWS;
        const res = onSettleRound({
          gameId: config.id,
          stakeMmk: stake,
          rawMultiplier: mult,
          isJackpot: isJp,
          summary: `${risk.toUpperCase()} Plinko (${mult}x)`,
        });
        setLastWin(res.payoutMmk);
        if (isJp) gamesAudio.jackpot();
        else if (res.payoutMmk >= stake) gamesAudio.win();
        else gamesAudio.loss();
        setStatus(`Landed ${mult}x · +${formatMmk(res.payoutMmk)} MMK`);

        if (autoRef.current) {
          autoTimerRef.current = window.setTimeout(() => {
            if (autoRef.current) dropRef.current();
          }, 550);
        }
        return;
      }

      const row = Math.floor(exact);
      const frac = exact - row;
      if (row !== lastRow) {
        lastRow = row;
        gamesAudio.peg(row);
      }

      let xPrev = 0;
      for (let i = 0; i < row; i++) xPrev += dirs[i] === 1 ? 0.5 : -0.5;
      const xNext = xPrev + (dirs[row] === 1 ? 0.5 : -0.5);
      const xU = xPrev + (xNext - xPrev) * frac;

      setBall({
        x: 50 + xU * 8.4,
        y: 9 + (exact / ROWS) * 78 - Math.sin(frac * Math.PI) * 2.8,
      });
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [buckets, config, dropping, onNotify, onReserveStake, onSettleRound, risk, stake]);

  dropRef.current = handleDrop;

  const toggleAuto = () => {
    gamesAudio.click();
    if (autoDrop) {
      setAutoDrop(false);
      if (autoTimerRef.current) window.clearTimeout(autoTimerRef.current);
      return;
    }
    setAutoDrop(true);
    if (!dropping) {
      autoTimerRef.current = window.setTimeout(() => dropRef.current(), 120);
    }
  };

  return (
    <div
      className="rounded-3xl bg-[linear-gradient(165deg,#301157_0%,#190730_58%,#0d031a_100%)] border-2 border-violet-400/60 p-3.5 text-white shadow-[0_12px_36px_rgba(48,17,87,0.48)] space-y-3"
      onTouchStart={(e) => {
        touchStartYRef.current = e.touches[0]?.clientY ?? null;
      }}
      onTouchEnd={(e) => {
        const s = touchStartYRef.current;
        const end = e.changedTouches[0]?.clientY ?? null;
        touchStartYRef.current = null;
        if (s !== null && end !== null && end - s > 42) handleDrop();
      }}
    >
      <GameStageHeader
        title="PLINKO"
        subtitle="Drop · Multiplier"
        mode={mode}
        muted={muted}
        tone="purple"
        onBack={onBack}
        onToggleMute={onToggleMute}
      />

      <GameStatStrip
        tone="purple"
        stats={[
          { label: 'လက်ကျန်', value: formatMmk(balance) },
          { label: 'လောင်းငွေ', value: formatMmk(stake), accent: 'text-violet-200' },
          {
            label: 'နိုင်ငွေ',
            value: lastWin > 0 ? `+${formatMmk(lastWin)}` : '0',
            accent: lastWin >= stake && lastWin > 0 ? 'text-emerald-300' : 'text-amber-200',
          },
        ]}
      />

      {/* Pyramid Peg Board */}
      <div className="rounded-2xl bg-black/45 border border-violet-400/35 p-2.5 space-y-2">
        <svg viewBox="0 0 100 94" className="w-full h-[215px] overflow-visible">
          {Array.from({ length: ROWS }).map((_, r) =>
            Array.from({ length: r + 2 }).map((__, c) => (
              <circle
                key={`${r}-${c}`}
                cx={50 + (c - (r + 1) / 2) * 8.4}
                cy={12 + (r / (ROWS - 1)) * 73}
                r={1.15}
                fill="#e9d5ff"
              />
            )),
          )}
          {ball && (
            <g>
              <circle cx={ball.x} cy={ball.y} r={3.6} fill="#c084fc" opacity={0.45} />
              <circle cx={ball.x} cy={ball.y} r={2.2} fill="#fde047" stroke="#78350f" strokeWidth={0.45} />
            </g>
          )}
        </svg>

        {/* 11 Multiplier Buckets: 33x ... 0.3x ... 33x */}
        <div className="grid grid-cols-11 gap-0.5">
          {buckets.map((m, i) => {
            const distFromEdge = Math.min(i, buckets.length - 1 - i);
            const bucketTone =
              landedSlot === i
                ? 'bg-amber-300 text-stone-950 border-white scale-110 z-10'
                : distFromEdge === 0
                  ? 'bg-rose-600 text-white border-rose-300/70'
                  : distFromEdge <= 2
                    ? 'bg-violet-600 text-amber-100 border-violet-300/50'
                    : 'bg-purple-950/90 text-purple-200 border-violet-400/25';
            return (
              <div
                key={i}
                className={`py-1 rounded text-center font-mono-num text-[8px] sm:text-[9px] font-black border transition-transform ${bucketTone}`}
              >
                {m}x
              </div>
            );
          })}
        </div>

        <div className="text-center text-[11px] text-purple-100/90">{status}</div>
      </div>

      {/* Risk Selector */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/40 border border-violet-400/30">
        {(['low', 'medium', 'high'] as Risk[]).map((r) => (
          <button
            key={r}
            type="button"
            disabled={dropping}
            onClick={() => setRisk(r)}
            className={`min-h-[34px] rounded-lg text-[11px] font-bold uppercase cursor-pointer transition-colors ${
              risk === r ? 'bg-violet-500 text-white' : 'text-purple-200/70 hover:text-white'
            }`}
          >
            {r}
          </button>
        ))}
      </div>

      <BetBar config={config} stake={stake} disabled={dropping} tone="purple" onChangeStake={setStake} />

      <div className="grid grid-cols-[1fr_auto] gap-2">
        <button
          type="button"
          disabled={dropping}
          onClick={handleDrop}
          className="min-h-[50px] rounded-2xl bg-gradient-to-b from-fuchsia-500 via-violet-600 to-purple-800 border-2 border-violet-200/75 text-white text-base font-black tracking-wider shadow-[0_6px_20px_rgba(139,92,246,0.45)] cursor-pointer active:scale-[0.98] disabled:opacity-50"
        >
          {dropping ? 'DROPPING...' : 'DROP'}
        </button>

        <button
          type="button"
          onClick={toggleAuto}
          className={`min-h-[50px] px-3.5 rounded-2xl border-2 text-[11px] font-extrabold cursor-pointer ${
            autoDrop
              ? 'bg-amber-400 text-stone-950 border-amber-100'
              : 'bg-purple-950/85 text-purple-100 border-violet-400/45'
          }`}
        >
          {autoDrop ? 'AUTO ON' : 'AUTO OFF'}
        </button>
      </div>
    </div>
  );
}
