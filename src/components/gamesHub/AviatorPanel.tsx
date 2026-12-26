import { useCallback, useEffect, useRef, useState } from 'react';
import { formatMmk } from '../../data/catalog';
import { gamesAudio } from '../../utils/gamesAudio';
import { getHouseEdgeFraction } from '../../utils/gamesHub';
import { BetBar, GameStageHeader, GameStatStrip } from './BetBar';
import type { MiniGamePanelProps } from './gameTypes';

type Phase = 'idle' | 'flying' | 'crashed' | 'cashed';
const BEST_KEY = 'yy_aviator_best_v1';

export function AviatorPanel({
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
  const [autoCashOn, setAutoCashOn] = useState(false);
  const [autoCashTarget, setAutoCashTarget] = useState(2.0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [mult, setMult] = useState(1.0);
  const [bestMult, setBestMult] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem(BEST_KEY));
      return Number.isFinite(saved) && saved >= 1 ? saved : 1.0;
    } catch {
      return 1.0;
    }
  });
  const [history, setHistory] = useState<number[]>([2.15, 1.42, 4.6, 1.88, 3.2]);
  const [status, setStatus] = useState('စတင်မယ် နှိပ်ပြီး Crash မဖြစ်ခင် Cash Out လုပ်ပါ');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const roundRef = useRef<{ start: number; crashAt: number; stake: number; settled: boolean } | null>(
    null,
  );
  const autoRef = useRef({ on: autoCashOn, target: autoCashTarget });
  autoRef.current = { on: autoCashOn, target: autoCashTarget };

  useEffect(() => {
    setStake((s) => Math.min(config.maxBetMmk, Math.max(config.minBetMmk, s)));
  }, [config.minBetMmk, config.maxBetMmk]);

  const draw = useCallback(
    (m: number, p: Phase) => {
      const c = canvasRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const w = c.width;
      const h = c.height;
      ctx.clearRect(0, 0, w, h);

      // Subtle navy radar grid
      ctx.strokeStyle = 'rgba(56,189,248,0.12)';
      ctx.lineWidth = 1;
      for (let i = 1; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, (h / 5) * i);
        ctx.lineTo(w, (h / 5) * i);
        ctx.stroke();
      }
      for (let j = 1; j <= 5; j++) {
        ctx.beginPath();
        ctx.moveTo((w / 6) * j, 0);
        ctx.lineTo((w / 6) * j, h);
        ctx.stroke();
      }

      const prog = Math.min(
        1,
        Math.log(Math.max(1, m)) / Math.log(Math.max(3, Math.min(14, config.multiplierCap))),
      );
      const ex = 26 + prog * (w - 64);
      const ey = h - 24 - Math.pow(prog, 0.88) * (h - 62);

      const g = ctx.createLinearGradient(0, ey, 0, h);
      g.addColorStop(0, p === 'crashed' ? 'rgba(239,68,68,0.34)' : 'rgba(56,189,248,0.38)');
      g.addColorStop(1, 'rgba(3,12,28,0)');
      ctx.beginPath();
      ctx.moveTo(22, h - 22);
      ctx.quadraticCurveTo(22 + (ex - 22) * 0.56, h - 22, ex, ey);
      ctx.lineTo(ex, h - 22);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(22, h - 22);
      ctx.quadraticCurveTo(22 + (ex - 22) * 0.56, h - 22, ex, ey);
      ctx.strokeStyle = p === 'crashed' ? '#f87171' : '#38bdf8';
      ctx.lineWidth = 3.5;
      ctx.stroke();

      // Jet silhouette
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(-0.4);
      ctx.fillStyle = p === 'crashed' ? '#f87171' : '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-10, -8);
      ctx.lineTo(-6, -1.5);
      ctx.lineTo(-12, -4);
      ctx.lineTo(-9, 0);
      ctx.lineTo(-12, 4);
      ctx.lineTo(-6, 1.5);
      ctx.lineTo(-10, 8);
      ctx.closePath();
      ctx.fill();
      if (p === 'flying') {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(-10, -3);
        ctx.lineTo(-22, 0);
        ctx.lineTo(-10, 3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    },
    [config.multiplierCap],
  );

  useEffect(() => {
    draw(mult, phase);
  }, [draw, mult, phase]);

  const loopRef = useRef<((now: number) => void) | null>(null);

  useEffect(() => {
    const stopLoop = () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        stopLoop();
      } else if (roundRef.current && !roundRef.current.settled && loopRef.current) {
        rafRef.current = requestAnimationFrame(loopRef.current);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stopLoop();
    };
  }, []);

  const cashOut = useCallback(
    (exitM: number) => {
      const r = roundRef.current;
      if (!r || r.settled) return;
      r.settled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      const clean = Number(Math.min(exitM, config.multiplierCap).toFixed(2));
      const res = onSettleRound({
        gameId: config.id,
        stakeMmk: r.stake,
        rawMultiplier: clean,
        isJackpot: clean >= 10,
        summary: `Aviator cash-out ${clean}x`,
      });
      setPhase('cashed');
      setMult(clean);
      setBestMult((prev) => {
        const next = Math.max(prev, clean);
        try {
          window.localStorage.setItem(BEST_KEY, String(next));
        } catch {
          // ignore
        }
        return next;
      });
      setHistory((prev) => [r.crashAt, ...prev].slice(0, 6));
      if (clean >= 10) gamesAudio.jackpot();
      else gamesAudio.win();
      setStatus(`Cash Out ${clean.toFixed(2)}x · +${formatMmk(res.payoutMmk)} MMK`);
      onNotify(`Cashed out ${formatMmk(res.payoutMmk)} MMK!`, 'success');
    },
    [config.id, config.multiplierCap, onNotify, onSettleRound],
  );

  const launch = () => {
    if (phase === 'flying') return;
    const resv = onReserveStake(config.id, stake);
    if (!resv.ok) {
      onNotify(resv.error || 'လောင်းကြေး မလုံလောက်ပါ။', 'error');
      return;
    }

    gamesAudio.takeoff();
    const edge = getHouseEdgeFraction(config);
    const earlyChance = Math.min(0.6, Math.max(0, (config.aviatorEarlyCrashPercent ?? 12) / 100));
    let crashAt: number;
    if (Math.random() < earlyChance) {
      // Early bust between 1.00x and 1.18x controlled by Admin
      crashAt = Number((1.0 + Math.random() * 0.18).toFixed(2));
    } else {
      const rawCrash = (1 - edge) / Math.max(0.0001, Math.random());
      crashAt = Number(Math.max(1.12, Math.min(config.multiplierCap, rawCrash)).toFixed(2));
    }

    roundRef.current = { start: performance.now(), crashAt, stake, settled: false };
    setMult(1.0);
    setPhase('flying');
    setStatus('Crash မဖြစ်ခင် Cash Out နှိပ်ပါ!');

    const loop = (now: number) => {
      const r = roundRef.current;
      if (!r || r.settled) return;
      const sec = (now - r.start) / 1000;
      const cur = Number(Math.pow(Math.E, sec * 0.27).toFixed(2));

      if (autoRef.current.on && autoRef.current.target >= 1.1 && cur >= autoRef.current.target && cur < r.crashAt) {
        cashOut(autoRef.current.target);
        return;
      }

      if (cur >= r.crashAt) {
        r.settled = true;
        gamesAudio.loss();
        setMult(r.crashAt);
        setPhase('crashed');
        setHistory((prev) => [r.crashAt, ...prev].slice(0, 6));
        onSettleRound({
          gameId: config.id,
          stakeMmk: r.stake,
          rawMultiplier: 0,
          summary: `Crashed at ${r.crashAt}x`,
        });
        setStatus(`Flew away at ${r.crashAt.toFixed(2)}x`);
        return;
      }

      setMult(cur);
      rafRef.current = requestAnimationFrame(loop);
    };

    loopRef.current = loop;
    rafRef.current = requestAnimationFrame(loop);
  };

  return (
    <div className="rounded-3xl bg-[linear-gradient(165deg,#092447_0%,#05142b_58%,#020a16_100%)] border-2 border-sky-400/55 p-3.5 text-white shadow-[0_12px_36px_rgba(3,18,45,0.5)] space-y-3">
      <GameStageHeader
        title="AVIATOR"
        subtitle="Crash · Cash out"
        mode={mode}
        muted={muted}
        tone="navy"
        onBack={onBack}
        onToggleMute={onToggleMute}
      />

      <GameStatStrip
        tone="navy"
        stats={[
          { label: 'လက်ကျန်', value: formatMmk(balance) },
          { label: 'လောင်းငွေ', value: formatMmk(stake), accent: 'text-sky-200' },
          {
            label: 'အကောင်းဆုံး',
            value: `${bestMult.toFixed(2)}x`,
            accent: 'text-amber-300',
          },
        ]}
      />

      {/* History Pills */}
      <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {history.map((v, i) => (
            <span
              key={`${v}-${i}`}
              className={`px-2 py-0.5 rounded-md border shrink-0 font-bold ${
                v >= 3
                  ? 'bg-sky-500/25 border-sky-300/45 text-sky-200'
                  : 'bg-white/5 border-white/15 text-slate-300'
              }`}
            >
              {v.toFixed(2)}x
            </span>
          ))}
        </div>
        <span className="text-[10px] text-sky-300/80 shrink-0">Cap {config.multiplierCap}x</span>
      </div>

      {/* Flight Stage */}
      <div
        onClick={() => {
          if (phase === 'flying') cashOut(mult);
        }}
        className="relative rounded-2xl overflow-hidden bg-[#020a18] border border-sky-400/35 cursor-pointer"
      >
        <canvas ref={canvasRef} width={420} height={205} className="w-full h-[196px] block" />
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <div
            className={`font-mono-num text-5xl font-black drop-shadow-[0_4px_16px_rgba(56,189,248,0.45)] ${
              phase === 'crashed'
                ? 'text-red-400'
                : phase === 'cashed'
                  ? 'text-emerald-300'
                  : 'text-white'
            }`}
          >
            {mult.toFixed(2)}x
          </div>
          <div className="text-xs font-semibold text-sky-100/90 mt-1 px-3 py-0.5 rounded-full bg-black/45">
            {phase === 'flying' ? `${formatMmk(Math.round(stake * mult))} MMK` : status}
          </div>
        </div>
      </div>

      {/* Auto Cashout Toggle */}
      <div className="rounded-xl bg-black/40 border border-sky-400/30 px-3 py-2 flex items-center justify-between gap-2">
        <button
          type="button"
          disabled={phase === 'flying'}
          onClick={() => {
            gamesAudio.click();
            setAutoCashOn((v) => !v);
          }}
          className={`min-h-[34px] px-3 rounded-lg text-[11px] font-extrabold border cursor-pointer disabled:opacity-45 transition-colors ${
            autoCashOn
              ? 'bg-sky-500 text-white border-sky-200'
              : 'bg-slate-900/80 text-sky-200/80 border-sky-400/30'
          }`}
        >
          AUTO CASHOUT {autoCashOn ? 'ON' : 'OFF'}
        </button>

        <div className="flex items-center gap-1.5 text-xs">
          <span className="text-sky-200/70">Target</span>
          <input
            type="number"
            step="0.1"
            min="1.1"
            max={config.multiplierCap}
            disabled={phase === 'flying'}
            value={autoCashTarget}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) setAutoCashTarget(Math.min(config.multiplierCap, Math.max(1.1, v)));
            }}
            className="w-16 min-h-[34px] rounded-lg bg-slate-950 border border-sky-400/35 px-2 text-right font-mono-num font-bold text-white"
          />
          <span className="text-sky-300 font-bold">x</span>
        </div>
      </div>

      <BetBar config={config} stake={stake} disabled={phase === 'flying'} tone="navy" onChangeStake={setStake} />

      {phase === 'flying' ? (
        <button
          type="button"
          onClick={() => cashOut(mult)}
          className="w-full min-h-[50px] rounded-2xl bg-gradient-to-b from-sky-400 via-blue-500 to-blue-700 border-2 border-sky-200/80 text-white text-base font-black tracking-wide shadow-[0_6px_22px_rgba(14,165,233,0.45)] cursor-pointer active:scale-[0.98]"
        >
          Cash Out · {formatMmk(Math.round(stake * mult))} MMK
        </button>
      ) : (
        <button
          type="button"
          onClick={launch}
          className="w-full min-h-[50px] rounded-2xl bg-gradient-to-b from-blue-400 via-blue-600 to-blue-800 border-2 border-sky-200/70 text-white text-base font-black tracking-wide shadow-[0_6px_22px_rgba(37,99,235,0.45)] cursor-pointer active:scale-[0.98]"
        >
          စတင်မယ် · {formatMmk(stake)} MMK
        </button>
      )}
    </div>
  );
}
