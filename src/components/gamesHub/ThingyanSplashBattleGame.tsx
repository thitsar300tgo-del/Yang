import { useEffect, useRef, useState } from 'react';
import { gamesAudio } from '../../utils/gamesAudio';
import { GAME_DIFFICULTY_RAMP } from '../../utils/gamesHub';
import type { InternalGameEngineProps } from './gameTypes';

interface SplashTarget {
  id: number;
  x: number;
  y: number;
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

/** Smooth below 2,000 pts -> sharp extreme escalation at 2,000+ and brutal at 5,000+. */
export function getThingyanParams(score: number) {
  if (score >= GAME_DIFFICULTY_RAMP.brutalAtScore) {
    const t = Math.min(1, (score - 5000) / 5000);
    return {
      tier: 'brutal' as const,
      speedScale: 2.9 + t * 0.9,
      spawnInterval: 0.28 - t * 0.06,
      maxTargets: 7,
      decoyChance: 0.48,
      goldChance: 0.2,
      normalLife: 1.05,
      goldLife: 0.8,
      decoyLife: 2.4,
      sizeClass: 'w-[42px] h-[42px]',
      decoyPenalty: 600,
      missPenalty: 150,
    };
  }
  if (score >= GAME_DIFFICULTY_RAMP.extremeAtScore) {
    const t = (score - 2000) / 3000;
    return {
      tier: 'extreme' as const,
      speedScale: 2.0 + t * 0.7,
      spawnInterval: 0.42 - t * 0.12,
      maxTargets: 7,
      decoyChance: 0.38,
      goldChance: 0.22,
      normalLife: 1.45,
      goldLife: 1.05,
      decoyLife: 2.5,
      sizeClass: 'w-[46px] h-[46px]',
      decoyPenalty: 360,
      missPenalty: 90,
    };
  }
  const t = Math.max(0, score) / 2000;
  return {
    tier: 'normal' as const,
    speedScale: 1.0 + t * 0.35,
    spawnInterval: Math.max(0.55, 0.72 - t * 0.17),
    maxTargets: 5,
    decoyChance: 0.22,
    goldChance: 0.24,
    normalLife: 2.3,
    goldLife: 1.7,
    decoyLife: 2.6,
    sizeClass: 'w-14 h-14',
    decoyPenalty: 180,
    missPenalty: 45,
  };
}

export function ThingyanSplashBattleEngine({ config, onFinish }: InternalGameEngineProps) {
  const durationSec = config.durationSec || 55;
  const finishedRef = useRef(false);
  const nextIdRef = useRef(1);
  const scoreRef = useRef(0);
  const streakRef = useRef(0);
  const hitsRef = useRef(0);
  const shotsRef = useRef(0);
  const [timeLeft, setTimeLeft] = useState(durationSec);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [accuracy, setAccuracy] = useState(100);
  const [targets, setTargets] = useState<SplashTarget[]>([]);
  const [ripples, setRipples] = useState<SplashRipple[]>([]);

  useEffect(() => {
    const startMs = Date.now();
    let lastTs = performance.now();
    let spawnTimer = 0.2;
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

      const params = getThingyanParams(scoreRef.current);
      spawnTimer -= dt;
      if (spawnTimer <= 0 && activeTargets.length < params.maxTargets) {
        spawnTimer = params.spawnInterval;
        const r = Math.random();
        const kind: SplashTarget['kind'] =
          r < params.decoyChance
            ? 'decoy'
            : r < params.decoyChance + params.goldChance
              ? 'gold'
              : 'normal';
        const vxSign = Math.random() < 0.5 ? -1 : 1;
        const vySign = Math.random() < 0.5 ? -1 : 1;
        activeTargets.push({
          id: nextIdRef.current++,
          x: 14 + Math.random() * 72,
          y: 22 + Math.random() * 58,
          vx: vxSign * (22 + Math.random() * 14) * params.speedScale,
          vy: vySign * (15 + Math.random() * 11) * params.speedScale,
          kind,
          life:
            kind === 'gold'
              ? params.goldLife
              : kind === 'decoy'
                ? params.decoyLife
                : params.normalLife,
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
    const params = getThingyanParams(scoreRef.current);
    const rm = (window as unknown as { __yyRemoveTarget?: (id: number) => void }).__yyRemoveTarget;
    rm?.(t.id);

    if (t.kind === 'decoy') {
      streakRef.current = 0;
      setStreak(0);
      scoreRef.current = Math.max(0, scoreRef.current - params.decoyPenalty);
      gamesAudio.loss();
      spawnRipple(t.x, t.y, `-${params.decoyPenalty}`, 'text-rose-200');
    } else {
      hitsRef.current += 1;
      streakRef.current += 1;
      setStreak(streakRef.current);
      const streakBonus = streakRef.current >= 4 ? Math.min(90, (streakRef.current - 3) * 15) : 0;
      const pts = (t.kind === 'gold' ? 210 : 90) + streakBonus;
      scoreRef.current += pts;
      gamesAudio.gem(t.kind === 'gold' ? 7 : 3);
      spawnRipple(t.x, t.y, `+${pts}`, t.kind === 'gold' ? 'text-amber-200' : 'text-cyan-100');
    }
    setScore(scoreRef.current);
    setAccuracy(shotsRef.current > 0 ? Math.round((hitsRef.current / shotsRef.current) * 100) : 100);
  };

  const params = getThingyanParams(score);

  return (
    <div
      className={`relative flex-1 min-h-0 overflow-hidden bg-gradient-to-b ${
        params.tier === 'brutal'
          ? 'from-rose-900 via-fuchsia-950 to-slate-950'
          : params.tier === 'extreme'
            ? 'from-indigo-700 via-cyan-800 to-slate-950'
            : 'from-sky-500 via-cyan-600 to-teal-800'
      }`}
      onClick={(e) => {
        if (finishedRef.current) return;
        const p = getThingyanParams(scoreRef.current);
        shotsRef.current += 1;
        streakRef.current = 0;
        setStreak(0);
        scoreRef.current = Math.max(0, scoreRef.current - p.missPenalty);
        setScore(scoreRef.current);
        const rect = e.currentTarget.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          spawnRipple(
            ((e.clientX - rect.left) / rect.width) * 100,
            ((e.clientY - rect.top) / rect.height) * 100,
            `-${p.missPenalty}`,
            'text-rose-200',
          );
        }
        setAccuracy(shotsRef.current > 0 ? Math.round((hitsRef.current / shotsRef.current) * 100) : 100);
      }}
    >
      <div className="relative z-10 p-3 flex items-center justify-between text-xs font-mono-num font-black pointer-events-none">
        <div className="px-3 py-1.5 rounded-xl bg-slate-950/60 border border-white/20">
          Score: <span className="text-yellow-200">{score}</span>
          {streak >= 3 && <span className="ml-2 text-amber-300">x{streak}</span>}
          {params.tier !== 'normal' && (
            <span
              className={`ml-2 text-[10px] uppercase ${
                params.tier === 'brutal' ? 'text-rose-400' : 'text-fuchsia-300'
              }`}
            >
              {params.tier}
            </span>
          )}
        </div>
        <div className="px-3 py-1.5 rounded-xl bg-slate-950/60 border border-white/20 text-yellow-100">
          {timeLeft}s · {accuracy}%
        </div>
      </div>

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
            className={`absolute ${params.sizeClass} rounded-full border-2 font-black text-[9px] shadow-xl active:scale-90 transition-transform cursor-pointer flex flex-col items-center justify-center ${
              isGold
                ? 'bg-amber-400 border-yellow-100 text-slate-950'
                : isDecoy
                  ? 'bg-rose-500/90 border-rose-200 text-white'
                  : 'bg-sky-200 border-white text-sky-950'
            }`}
          >
            <span className="text-[8px] leading-none">
              {isGold ? 'GOLD' : isDecoy ? 'SKIP' : 'HIT'}
            </span>
            <span className="text-[8px] font-mono-num opacity-85 mt-0.5">
              {isGold ? '+210' : isDecoy ? `-${params.decoyPenalty}` : '+90'}
            </span>
          </button>
        );
      })}

      {ripples.map((r) => (
        <div
          key={r.id}
          style={{
            left: `${r.x}%`,
            top: `${r.y}%`,
            transform: 'translate(-50%, -50%)',
          }}
          className={`absolute pointer-events-none font-black text-lg font-mono-num animate-bounce ${r.color}`}
        >
          {r.text}
        </div>
      ))}

      <div className="absolute bottom-2 left-0 right-0 text-center text-[11px] text-white/85 pointer-events-none">
        SPLASH +90 · GOLD +210 · Streak x4+ bonus · Past 2,000 pts: tiny fast targets &amp; heavy penalties
      </div>
    </div>
  );
}
