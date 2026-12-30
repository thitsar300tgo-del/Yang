import { useEffect, useRef, useState } from 'react';
import { gamesAudio } from '../../utils/gamesAudio';
import type { InternalGameEngineProps } from './gameTypes';

interface SplashTarget {
  id: number;
  x: number; // % 12..88
  y: number; // % 18..82
  vx: number;
  vy: number;
  kind: 'normal' | 'gold' | 'decoy';
  life: number;
}

interface SplashRipple {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
}

export function ThingyanSplashBattleEngine({ config, onFinish }: InternalGameEngineProps) {
  const durationSec = config.durationSec || 40;
  const finishedRef = useRef(false);
  const nextIdRef = useRef(1);
  const scoreRef = useRef(0);
  const hitsRef = useRef(0);
  const shotsRef = useRef(0);
  const [timeLeft, setTimeLeft] = useState(durationSec);
  const [score, setScore] = useState(0);
  const [accuracy, setAccuracy] = useState(100);
  const [targets, setTargets] = useState<SplashTarget[]>([]);
  const [ripples, setRipples] = useState<SplashRipple[]>([]);

  useEffect(() => {
    const startMs = Date.now();
    let lastTs = performance.now();
    let spawnTimer = 0.25;
    let rafId = 0;
    let activeTargets: SplashTarget[] = [];

    const tick = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      const elapsed = (Date.now() - startMs) / 1000;
      const rem = Math.max(0, durationSec - elapsed);
      setTimeLeft(Math.ceil(rem));

      if (rem <= 0 && !finishedRef.current) {
        finishedRef.current = true;
        gamesAudio.win();
        onFinish(scoreRef.current);
        return;
      }

      spawnTimer -= dt;
      if (spawnTimer <= 0 && activeTargets.length < 5) {
        spawnTimer = Math.max(0.45, 0.9 - elapsed * 0.01);
        const r = Math.random();
        const kind: SplashTarget['kind'] =
          r < 0.2 ? 'decoy' : r < 0.42 ? 'gold' : 'normal';
        activeTargets.push({
          id: nextIdRef.current++,
          x: 14 + Math.random() * 72,
          y: 22 + Math.random() * 58,
          vx: (Math.random() - 0.5) * 26,
          vy: (Math.random() - 0.5) * 18,
          kind,
          life: kind === 'gold' ? 2.4 : 3.2,
        });
      }

      activeTargets = activeTargets
        .map((t) => {
          let nx = t.x + t.vx * dt;
          let ny = t.y + t.vy * dt;
          let vx = t.vx;
          let vy = t.vy;
          if (nx < 10 || nx > 90) {
            vx = -vx;
            nx = Math.max(10, Math.min(90, nx));
          }
          if (ny < 18 || ny > 84) {
            vy = -vy;
            ny = Math.max(18, Math.min(84, ny));
          }
          return { ...t, x: nx, y: ny, vx, vy, life: t.life - dt };
        })
        .filter((t) => t.life > 0);

      setTargets(activeTargets);
      rafId = requestAnimationFrame(tick);
    };

    const removeTargetById = (id: number) => {
      activeTargets = activeTargets.filter((t) => t.id !== id);
      setTargets(activeTargets);
    };

    (window as unknown as { __yyRemoveTarget?: (id: number) => void }).__yyRemoveTarget =
      removeTargetById;

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      delete (window as unknown as { __yyRemoveTarget?: (id: number) => void }).__yyRemoveTarget;
    };
  }, [durationSec, onFinish]);

  const spawnRipple = (x: number, y: number, text: string, color: string) => {
    const id = nextIdRef.current++;
    setRipples((prev) => [...prev.slice(-6), { id, x, y, text, color }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 520);
  };

  const handleHit = (t: SplashTarget) => {
    if (finishedRef.current) return;
    shotsRef.current += 1;
    const rm = (window as unknown as { __yyRemoveTarget?: (id: number) => void }).__yyRemoveTarget;
    rm?.(t.id);

    if (t.kind === 'decoy') {
      scoreRef.current = Math.max(0, scoreRef.current - 12);
      gamesAudio.loss();
      spawnRipple(t.x, t.y, '-12', 'text-rose-200');
    } else {
      hitsRef.current += 1;
      const pts = t.kind === 'gold' ? 30 : 15;
      scoreRef.current += pts;
      gamesAudio.gem(t.kind === 'gold' ? 7 : 3);
      spawnRipple(t.x, t.y, `+${pts}`, t.kind === 'gold' ? 'text-amber-200' : 'text-cyan-100');
    }
    setScore(scoreRef.current);
    setAccuracy(
      shotsRef.current > 0 ? Math.round((hitsRef.current / shotsRef.current) * 100) : 100,
    );
  };

  return (
    <div
      className="relative flex-1 min-h-0 overflow-hidden bg-gradient-to-b from-sky-500 via-cyan-600 to-teal-800"
      onClick={() => {
        if (finishedRef.current) return;
        shotsRef.current += 1;
        setAccuracy(
          shotsRef.current > 0 ? Math.round((hitsRef.current / shotsRef.current) * 100) : 100,
        );
      }}
    >
      {/* HUD */}
      <div className="relative z-10 p-3 flex items-center justify-between text-xs font-mono-num font-black pointer-events-none">
        <div className="px-3 py-1.5 rounded-xl bg-slate-950/60 border border-white/20">
          Score: <span className="text-yellow-200">{score}</span>
          <span className="ml-2 text-cyan-200">{accuracy}%</span>
        </div>
        <div className="px-3 py-1.5 rounded-xl bg-slate-950/60 border border-white/20 text-yellow-100">
          {timeLeft}s
        </div>
      </div>

      {/* Targets */}
      {targets.map((t) => {
        const isGold = t.kind === 'gold';
        const isDecoy = t.kind === 'decoy';
        return (
          <button
            key={t.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleHit(t);
            }}
            style={{
              left: `${t.x}%`,
              top: `${t.y}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className={`absolute w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-full border-3 font-black text-xs shadow-xl active:scale-90 transition-transform cursor-pointer flex flex-col items-center justify-center ${
              isGold
                ? 'bg-amber-400 border-yellow-100 text-slate-950'
                : isDecoy
                  ? 'bg-rose-500/90 border-rose-200 text-white'
                  : 'bg-sky-200 border-white text-sky-950'
            }`}
          >
            <span className="text-[11px] leading-none">
              {isGold ? 'GOLD' : isDecoy ? 'SKIP' : 'SPLASH'}
            </span>
            <span className="text-[10px] font-mono-num opacity-85 mt-0.5">
              {isGold ? '+30' : isDecoy ? '-12' : '+15'}
            </span>
          </button>
        );
      })}

      {/* Splash feedback ripples */}
      {ripples.map((r) => (
        <div
          key={r.id}
          style={{
            left: `${r.x}%`,
            top: `${r.y}%`,
            transform: 'translate(-50%, -50%)',
          }}
          className={`absolute pointer-events-none font-black text-xl font-mono-num animate-bounce ${r.color}`}
        >
          {r.text}
        </div>
      ))}

      <div className="absolute bottom-2 left-0 right-0 text-center text-[11px] text-white/85 pointer-events-none">
        Tap SPLASH (+15) &amp; GOLD (+30) bowls · Avoid red SKIP decoys
      </div>
    </div>
  );
}
