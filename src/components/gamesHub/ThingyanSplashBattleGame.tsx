import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flame } from 'lucide-react';
import { gamesAudio } from '../../utils/gamesAudio';
import { GAME_DIFFICULTY_RAMP } from '../../utils/gamesHub';
import {
  GameStartFlash,
  GameTimerBar,
  MilestoneToast,
  usePrefersReducedMotion,
  useTierMilestone,
} from './gameEffects';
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
  ringColor: string;
  dropColor: string;
  isBig?: boolean;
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

const DROPLET_DIRS = [
  { dx: '-34px', dy: '-30px' },
  { dx: '0px', dy: '-44px' },
  { dx: '34px', dy: '-28px' },
  { dx: '42px', dy: '4px' },
  { dx: '28px', dy: '30px' },
  { dx: '-28px', dy: '30px' },
  { dx: '-42px', dy: '2px' },
];

export function ThingyanSplashBattleEngine({ config, onFinish }: InternalGameEngineProps) {
  const durationSec = config.durationSec || 55;
  const reducedMotion = usePrefersReducedMotion();
  const finishedRef = useRef(false);
  const nextIdRef = useRef(1);
  const scoreRef = useRef(0);
  const streakRef = useRef(0);
  const hitsRef = useRef(0);
  const shotsRef = useRef(0);
  const removeTargetRef = useRef<((id: number) => void) | null>(null);
  const timersRef = useRef<number[]>([]);

  const [timeLeft, setTimeLeft] = useState(durationSec);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [accuracy, setAccuracy] = useState(100);
  const [targets, setTargets] = useState<SplashTarget[]>([]);
  const [ripples, setRipples] = useState<SplashRipple[]>([]);
  const [isShaking, setIsShaking] = useState(false);
  const [flashKey, setFlashKey] = useState(0);

  const milestone = useTierMilestone(score);

  const bubbles = useMemo(
    () =>
      Array.from({ length: 12 }, (_, idx) => ({
        id: idx,
        left: `${6 + ((idx * 17) % 88)}%`,
        size: `${6 + (idx % 4) * 5}px`,
        dur: `${5.5 + (idx % 4) * 1.4}s`,
        delay: `${-(idx * 0.9)}s`,
        dx: `${idx % 2 === 0 ? 16 : -14}px`,
      })),
    [],
  );

  const schedule = useCallback((fn: () => void, ms: number) => {
    const tid = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== tid);
      fn();
    }, ms);
    timersRef.current.push(tid);
  }, []);

  useEffect(() => {
    return () => {
      for (const tid of timersRef.current) window.clearTimeout(tid);
      timersRef.current = [];
    };
  }, []);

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

    removeTargetRef.current = (id: number) => {
      activeTargets = activeTargets.filter((t) => t.id !== id);
      setTargets(activeTargets);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      removeTargetRef.current = null;
    };
  }, [durationSec, onFinish]);

  const spawnRipple = useCallback(
    (
      x: number,
      y: number,
      text: string,
      color: string,
      ringColor: string,
      dropColor: string,
      isBig = false,
    ) => {
      const id = nextIdRef.current++;
      setRipples((prev) => [
        ...prev.slice(-7),
        { id, x, y, text, color, ringColor, dropColor, isBig },
      ]);
      schedule(() => {
        setRipples((prev) => prev.filter((r) => r.id !== id));
      }, 680);
    },
    [schedule],
  );

  const handleHit = (t: SplashTarget) => {
    if (finishedRef.current) return;
    shotsRef.current += 1;
    const params = getThingyanParams(scoreRef.current);
    removeTargetRef.current?.(t.id);

    if (t.kind === 'decoy') {
      streakRef.current = 0;
      setStreak(0);
      scoreRef.current = Math.max(0, scoreRef.current - params.decoyPenalty);
      gamesAudio.loss();
      setIsShaking(true);
      schedule(() => setIsShaking(false), 260);
      setFlashKey((k) => k + 1);
      spawnRipple(
        t.x,
        t.y,
        `-${params.decoyPenalty}`,
        'text-rose-200',
        'text-rose-400',
        '#fb7185',
        true,
      );
    } else {
      hitsRef.current += 1;
      streakRef.current += 1;
      setStreak(streakRef.current);
      const streakBonus = streakRef.current >= 4 ? Math.min(90, (streakRef.current - 3) * 15) : 0;
      const pts = (t.kind === 'gold' ? 210 : 90) + streakBonus;
      scoreRef.current += pts;
      gamesAudio.gem(t.kind === 'gold' ? 7 : 3);
      if (t.kind === 'gold') {
        spawnRipple(t.x, t.y, `+${pts}`, 'text-amber-200', 'text-yellow-300', '#fde047', true);
      } else {
        spawnRipple(t.x, t.y, `+${pts}`, 'text-cyan-100', 'text-sky-200', '#7dd3fc', false);
      }
    }
    setScore(scoreRef.current);
    setAccuracy(shotsRef.current > 0 ? Math.round((hitsRef.current / shotsRef.current) * 100) : 100);
  };

  const params = getThingyanParams(score);
  const hotStreak = streak >= 7;
  const warmStreak = streak >= 4;

  return (
    <div
      className={`relative flex-1 min-h-0 overflow-hidden bg-gradient-to-b yy-game-bg-shift ${
        params.tier === 'brutal'
          ? 'from-rose-900 via-fuchsia-950 to-slate-950'
          : params.tier === 'extreme'
            ? 'from-indigo-700 via-cyan-800 to-slate-950'
            : 'from-sky-500 via-cyan-600 to-teal-800'
      } ${!reducedMotion && isShaking ? 'yy-shake-sm' : ''}`}
      onClick={(e) => {
        if (finishedRef.current) return;
        const p = getThingyanParams(scoreRef.current);
        shotsRef.current += 1;
        streakRef.current = 0;
        setStreak(0);
        scoreRef.current = Math.max(0, scoreRef.current - p.missPenalty);
        setScore(scoreRef.current);
        setFlashKey((k) => k + 1);
        const rect = e.currentTarget.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          spawnRipple(
            ((e.clientX - rect.left) / rect.width) * 100,
            ((e.clientY - rect.top) / rect.height) * 100,
            `-${p.missPenalty}`,
            'text-rose-200',
            'text-rose-300/80',
            '#fda4af',
            false,
          );
        }
        setAccuracy(shotsRef.current > 0 ? Math.round((hitsRef.current / shotsRef.current) * 100) : 100);
      }}
    >
      <GameTimerBar
        current={timeLeft}
        max={durationSec}
        accentClass="from-sky-200 to-yellow-300"
      />

      {/* Water caustics & rising ambient bubbles */}
      {!reducedMotion && (
        <>
          <div className="yy-caustic-wave" aria-hidden="true" />
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            {bubbles.map((b) => (
              <span
                key={b.id}
                className="yy-bubble-rise"
                style={{
                  left: b.left,
                  width: b.size,
                  height: b.size,
                  ['--yy-b-dur' as string]: b.dur,
                  ['--yy-b-delay' as string]: b.delay,
                  ['--yy-b-dx' as string]: b.dx,
                }}
              />
            ))}
          </div>
        </>
      )}

      <GameStartFlash label="SPLASH!" />
      <MilestoneToast milestone={milestone} />

      {!reducedMotion && flashKey > 0 && (
        <div
          key={`fl-${flashKey}`}
          className="pointer-events-none absolute inset-0 z-20 yy-flash-damage"
          aria-hidden="true"
        />
      )}

      <div className="relative z-10 p-3 flex items-center justify-between text-xs font-mono-num font-black pointer-events-none gap-2">
        <div
          className={`px-3 py-1.5 rounded-xl yy-glass-hud inline-flex items-center gap-1.5 ${
            hotStreak ? 'yy-combo-flame--hot' : warmStreak ? 'yy-combo-flame' : ''
          }`}
        >
          <span>
            Score: <span className="text-yellow-200">{score.toLocaleString()}</span>
          </span>
          {streak >= 3 && (
            <span className="inline-flex items-center gap-0.5 text-amber-300">
              {warmStreak && <Flame className="w-3.5 h-3.5 text-yellow-300" />}
              x{streak}
            </span>
          )}
          {params.tier !== 'normal' && (
            <span
              className={`text-[10px] uppercase ${
                params.tier === 'brutal' ? 'text-rose-400' : 'text-fuchsia-300'
              }`}
            >
              {params.tier}
            </span>
          )}
        </div>
        <div
          className={`px-3 py-1.5 rounded-xl yy-glass-hud ${
            timeLeft <= 10 ? 'text-rose-200 animate-pulse' : 'text-yellow-100'
          }`}
        >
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
            className={`absolute ${params.sizeClass} cursor-pointer group active:scale-90 transition-transform`}
          >
            <span
              className={`yy-target-pop w-full h-full rounded-full border-2 font-black text-[9px] shadow-xl flex flex-col items-center justify-center relative ${
                isGold
                  ? 'bg-gradient-to-br from-yellow-200 via-amber-400 to-orange-400 border-yellow-100 text-slate-950 shadow-[0_0_20px_rgba(253,224,71,0.65)]'
                  : isDecoy
                    ? 'bg-gradient-to-br from-rose-400 to-rose-600 border-rose-100 text-white shadow-[0_0_16px_rgba(244,63,94,0.5)]'
                    : 'bg-gradient-to-br from-white via-sky-200 to-cyan-300 border-white text-sky-950 shadow-[0_0_14px_rgba(125,211,252,0.5)]'
              }`}
            >
              <span className={!reducedMotion ? 'yy-target-wobble flex flex-col items-center justify-center' : 'flex flex-col items-center justify-center'}>
                <span className="text-[8px] leading-none">
                  {isGold ? 'GOLD' : isDecoy ? 'SKIP' : 'HIT'}
                </span>
                <span className="text-[8px] font-mono-num opacity-85 mt-0.5 leading-none">
                  {isGold ? '+210' : isDecoy ? `-${params.decoyPenalty}` : '+90'}
                </span>
              </span>
            </span>
          </button>
        );
      })}

      {ripples.map((r) => (
        <div
          key={r.id}
          style={{ left: `${r.x}%`, top: `${r.y}%` }}
          className="absolute pointer-events-none z-20"
          aria-hidden="true"
        >
          {!reducedMotion && (
            <>
              <span
                className={`yy-water-ripple block ${r.ringColor}`}
                style={{ width: r.isBig ? '48px' : '34px', height: r.isBig ? '48px' : '34px' }}
              />
              {DROPLET_DIRS.map((d, i) => (
                <span
                  key={i}
                  className="yy-droplet-burst"
                  style={{
                    width: r.isBig ? '8px' : '6px',
                    height: r.isBig ? '8px' : '6px',
                    backgroundColor: r.dropColor,
                    ['--yy-d-dx' as string]: d.dx,
                    ['--yy-d-dy' as string]: d.dy,
                  }}
                />
              ))}
            </>
          )}
          <div
            className={`yy-float-pop absolute left-1/2 -top-4 whitespace-nowrap font-black text-lg font-mono-num drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)] ${r.color}`}
          >
            {r.text}
          </div>
        </div>
      ))}

      <div className="absolute bottom-2 left-0 right-0 text-center text-[11px] text-white/90 pointer-events-none drop-shadow">
        SPLASH +90 · GOLD +210 · Streak x4+ bonus · Past 2,000 pts: tiny fast targets &amp; heavy penalties
      </div>
    </div>
  );
}
