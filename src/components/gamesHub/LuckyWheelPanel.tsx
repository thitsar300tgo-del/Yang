import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatMmk } from '../../data/catalog';
import { gamesAudio } from '../../utils/gamesAudio';
import { normalizeWheelSegments } from '../../utils/gamesHub';
import { BetBar, GameStageHeader, GameStatStrip } from './BetBar';
import type { MiniGamePanelProps } from './gameTypes';

export function LuckyWheelPanel({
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
  const [rot, setRot] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [autoSpin, setAutoSpin] = useState(false);
  const [lastWin, setLastWin] = useState(0);
  const [status, setStatus] = useState('Spin နှိပ်ပါ (သို့) ဘီးကို Swipe လုပ်ပြီး လှည့်ပါ');

  const timerRef = useRef<number | null>(null);
  const tickRef = useRef<number | null>(null);
  const autoTimerRef = useRef<number | null>(null);
  const touchXRef = useRef<number | null>(null);
  const autoRef = useRef(autoSpin);
  const rotRef = useRef(rot);
  const spinRef = useRef<() => void>(() => {});
  autoRef.current = autoSpin;
  rotRef.current = rot;

  useEffect(() => {
    setStake((s) => Math.min(config.maxBetMmk, Math.max(config.minBetMmk, s)));
  }, [config.minBetMmk, config.maxBetMmk]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (tickRef.current) {
          window.clearInterval(tickRef.current);
          tickRef.current = null;
        }
        if (autoTimerRef.current) {
          window.clearTimeout(autoTimerRef.current);
          autoTimerRef.current = null;
        }
        setAutoSpin(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (tickRef.current) {
        window.clearInterval(tickRef.current);
        tickRef.current = null;
      }
      if (autoTimerRef.current) {
        window.clearTimeout(autoTimerRef.current);
        autoTimerRef.current = null;
      }
    };
  }, []);

  const slices = useMemo(() => {
    const raw = normalizeWheelSegments(config.wheelSegments);
    return raw.map((s) => {
      const capped = s.isLoss || s.mult <= 0 ? 0 : Number(Math.min(config.multiplierCap, s.mult).toFixed(2));
      return {
        ...s,
        mult: capped,
        fill: s.color || (capped === 0 ? '#1b0e30' : '#5b21b6'),
        label: s.label || `${capped}x`,
      };
    });
  }, [config.wheelSegments, config.multiplierCap]);

  const lossSlotsCount = slices.filter((s) => s.mult <= 0 || s.isLoss).length;

  const handleSpin = useCallback(() => {
    if (spinning) return;
    const resv = onReserveStake(config.id, stake);
    if (!resv.ok) {
      setAutoSpin(false);
      onNotify(resv.error || 'လောင်းကြေး မလုံလောက်ပါ။', 'error');
      return;
    }

    gamesAudio.click();
    const weights = slices.map((s) => Math.max(0.1, Number(s.weight) || 1));

    const sum = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * sum;
    let idx = 0;
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        idx = i;
        break;
      }
    }

    const sliceDeg = 360 / slices.length;
    const targetCenter = idx * sliceDeg + sliceDeg / 2;
    const curMod = ((rotRef.current % 360) + 360) % 360;
    const delta = (360 - targetCenter - curMod + 360) % 360;
    setRot((prev) => prev + 360 * 5 + delta);
    setSpinning(true);
    setStatus('Spinning...');

    tickRef.current = window.setInterval(() => {
      gamesAudio.tick(680 + Math.random() * 140);
    }, 150);

    timerRef.current = window.setTimeout(() => {
      if (tickRef.current) window.clearInterval(tickRef.current);
      setSpinning(false);
      const landed = slices[idx];
      const isJp = landed.mult >= 8;
      const res = onSettleRound({
        gameId: config.id,
        stakeMmk: stake,
        rawMultiplier: landed.mult,
        isJackpot: isJp,
        summary: `Lucky Wheel ${landed.label}`,
      });
      setLastWin(res.payoutMmk);
      if (isJp) gamesAudio.jackpot();
      else if (res.payoutMmk > 0) gamesAudio.win();
      else gamesAudio.loss();
      setStatus(
        res.payoutMmk > 0
          ? `Landed ${landed.label} · +${formatMmk(res.payoutMmk)} MMK`
          : 'Landed 0x · ထပ်မံလှည့်ကြည့်ပါ',
      );
      if (autoRef.current) {
        autoTimerRef.current = window.setTimeout(() => {
          if (autoRef.current) spinRef.current();
        }, 700);
      }
    }, 3050);
  }, [config, onNotify, onReserveStake, onSettleRound, slices, spinning, stake]);

  spinRef.current = handleSpin;

  const toggleAuto = () => {
    gamesAudio.click();
    if (autoSpin) {
      setAutoSpin(false);
      if (autoTimerRef.current) window.clearTimeout(autoTimerRef.current);
      return;
    }
    setAutoSpin(true);
    if (!spinning) {
      autoTimerRef.current = window.setTimeout(() => spinRef.current(), 120);
    }
  };

  const cx = 135;
  const cy = 135;
  const radius = 112;
  const step = (2 * Math.PI) / slices.length;

  return (
    <div
      className="rounded-3xl bg-[linear-gradient(165deg,#311056_0%,#19062f_58%,#0c0318_100%)] border-2 border-amber-400/65 p-3.5 text-white shadow-[0_12px_36px_rgba(49,16,86,0.5)] space-y-3"
      onTouchStart={(e) => {
        touchXRef.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        const sx = touchXRef.current;
        const ex = e.changedTouches[0]?.clientX ?? null;
        touchXRef.current = null;
        if (sx !== null && ex !== null && Math.abs(ex - sx) > 42) handleSpin();
      }}
    >
      <GameStageHeader
        title="LUCKY WHEEL"
        subtitle={`${slices.length} Slots · ${lossSlotsCount} Lose`}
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
          { label: 'လောင်းငွေ', value: formatMmk(stake), accent: 'text-amber-200' },
          {
            label: 'နိုင်ငွေ',
            value: lastWin > 0 ? `+${formatMmk(lastWin)}` : '0',
            accent: lastWin > 0 ? 'text-emerald-300' : 'text-purple-100',
          },
        ]}
      />

      {/* Wheel Stage */}
      <div className="rounded-2xl bg-black/45 border border-amber-400/35 py-3 flex flex-col items-center gap-2">
        <div className="relative w-[238px] h-[238px] flex items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute -top-1 left-1/2 -translate-x-1/2 z-10 w-0 h-0 border-l-[11px] border-r-[11px] border-t-[20px] border-l-transparent border-r-transparent border-t-amber-300 drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]"
          />
          <svg
            viewBox="0 0 270 270"
            className="w-full h-full drop-shadow-[0_8px_22px_rgba(0,0,0,0.5)]"
            style={{
              transform: `rotate(${rot}deg)`,
              transition: spinning ? 'transform 3s cubic-bezier(0.14,0.85,0.22,1)' : 'none',
            }}
          >
            <circle cx={cx} cy={cy} r={radius + 10} fill="#0b0615" stroke="#fbbf24" strokeWidth="6" />
            {slices.map((s, i) => {
              const a1 = i * step - Math.PI / 2;
              const a2 = a1 + step;
              const x1 = cx + radius * Math.cos(a1);
              const y1 = cy + radius * Math.sin(a1);
              const x2 = cx + radius * Math.cos(a2);
              const y2 = cy + radius * Math.sin(a2);
              const d = `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2} Z`;
              const mid = a1 + step / 2;
              const tx = cx + radius * 0.66 * Math.cos(mid);
              const ty = cy + radius * 0.66 * Math.sin(mid);
              return (
                <g key={i}>
                  <path d={d} fill={s.fill} stroke="rgba(251,191,36,0.55)" strokeWidth="1.5" />
                  <text
                    x={tx}
                    y={ty}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={s.mult >= 10 ? '#1b1203' : '#fef3c7'}
                    fontSize="13.5"
                    fontWeight="800"
                    transform={`rotate(${(mid * 180) / Math.PI + 90} ${tx} ${ty})`}
                  >
                    {s.label}
                  </text>
                </g>
              );
            })}
            <circle cx={cx} cy={cy} r={24} fill="#140826" stroke="#fde047" strokeWidth="4" />
            <text
              x={cx}
              y={cy + 1}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#fde047"
              fontSize="11"
              fontWeight="900"
            >
              YY
            </text>
          </svg>
        </div>
        <div className="text-[11px] text-amber-100/95 px-2 text-center">{status}</div>
      </div>

      <BetBar config={config} stake={stake} disabled={spinning} tone="purple" onChangeStake={setStake} />

      <div className="grid grid-cols-[1fr_auto] gap-2">
        <button
          type="button"
          disabled={spinning}
          onClick={handleSpin}
          className="min-h-[50px] rounded-2xl bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 border-2 border-amber-100 text-stone-950 text-base font-black tracking-wider shadow-[0_6px_20px_rgba(245,158,11,0.42)] cursor-pointer active:scale-[0.98] disabled:opacity-50"
        >
          {spinning ? 'SPINNING...' : 'SPIN'}
        </button>

        <button
          type="button"
          onClick={toggleAuto}
          className={`min-h-[50px] px-3.5 rounded-2xl border-2 text-[11px] font-extrabold cursor-pointer ${
            autoSpin
              ? 'bg-emerald-500 text-white border-emerald-200'
              : 'bg-purple-950/85 text-amber-200 border-amber-400/45'
          }`}
        >
          {autoSpin ? 'AUTO ON' : 'AUTO OFF'}
        </button>
      </div>
    </div>
  );
}
