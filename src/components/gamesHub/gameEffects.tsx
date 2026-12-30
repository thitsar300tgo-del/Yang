import { useEffect, useMemo, useRef, useState } from 'react';
import { Award, Flame, Trophy } from 'lucide-react';
import { GAME_REWARD_AMOUNTS, UNIVERSAL_SCORE_THRESHOLDS } from '../../utils/gamesHub';

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    setReduced(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return reduced;
}

export function useCountUp(target: number, durationMs = 680, enabled = true): number {
  const reduced = usePrefersReducedMotion();
  const [display, setDisplay] = useState<number>(enabled && !reduced ? 0 : target);

  useEffect(() => {
    if (!enabled || reduced || target <= 0) {
      setDisplay(target);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(target * eased));
      if (p < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [durationMs, enabled, reduced, target]);

  return display;
}

export type MilestoneInfo = {
  key: number;
  tier: 'bronze' | 'silver' | 'gold';
  label: string;
  rewardText: string;
};

/**
 * Pure visual milestone tracker (1000 / 5000 / 10000 pts).
 * Never mutates gameplay score or timers.
 */
export function useTierMilestone(score: number): MilestoneInfo | null {
  const reachedRef = useRef({ bronze: false, silver: false, gold: false });
  const keyRef = useRef(1);
  const timerRef = useRef<number | null>(null);
  const [milestone, setMilestone] = useState<MilestoneInfo | null>(null);

  useEffect(() => {
    let next: Omit<MilestoneInfo, 'key'> | null = null;
    if (score >= UNIVERSAL_SCORE_THRESHOLDS.gold && !reachedRef.current.gold) {
      reachedRef.current.gold = true;
      reachedRef.current.silver = true;
      reachedRef.current.bronze = true;
      next = {
        tier: 'gold',
        label: 'GOLD TIER!',
        rewardText: `${GAME_REWARD_AMOUNTS.gold.toLocaleString()} MMK`,
      };
    } else if (score >= UNIVERSAL_SCORE_THRESHOLDS.silver && !reachedRef.current.silver) {
      reachedRef.current.silver = true;
      reachedRef.current.bronze = true;
      next = {
        tier: 'silver',
        label: 'SILVER TIER!',
        rewardText: `${GAME_REWARD_AMOUNTS.silver.toLocaleString()} MMK`,
      };
    } else if (score >= UNIVERSAL_SCORE_THRESHOLDS.bronze && !reachedRef.current.bronze) {
      reachedRef.current.bronze = true;
      next = {
        tier: 'bronze',
        label: 'BRONZE TIER!',
        rewardText: `${GAME_REWARD_AMOUNTS.bronze.toLocaleString()} MMK`,
      };
    }

    if (next) {
      setMilestone({ ...next, key: keyRef.current++ });
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        setMilestone(null);
        timerRef.current = null;
      }, 1700);
    }
  }, [score]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  return milestone;
}

const CONFETTI_COLORS = [
  '#fbbf24',
  '#38bdf8',
  '#34d399',
  '#fb7185',
  '#c084fc',
  '#fde047',
  '#f97316',
];

export function ConfettiBurst({
  burstKey,
  count = 26,
  originX = 50,
  originY = 26,
  colors = CONFETTI_COLORS,
}: {
  burstKey: string | number;
  count?: number;
  originX?: number;
  originY?: number;
  colors?: string[];
}) {
  const reduced = usePrefersReducedMotion();
  const pieces = useMemo(() => {
    const capped = Math.min(36, Math.max(8, count));
    return Array.from({ length: capped }, (_, idx) => {
      const seed = (idx * 73 + 19) % 100;
      const angle = ((idx / capped) * Math.PI * 2) + ((seed - 50) / 100) * 0.45;
      const dist = 72 + (seed / 100) * 140;
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist * 0.72 + 78;
      const rot = (idx % 2 === 0 ? 1 : -1) * (240 + (seed * 4));
      const w = 5 + (idx % 4) * 2;
      const h = 4 + ((idx + 1) % 3) * 2.5;
      return {
        id: idx,
        color: colors[idx % colors.length],
        dx: `${Math.round(dx)}px`,
        dy: `${Math.round(dy)}px`,
        rot: `${Math.round(rot)}deg`,
        dur: `${860 + (seed % 5) * 110}ms`,
        delay: `${(idx % 6) * 22}ms`,
        w,
        h,
      };
    });
  }, [burstKey, colors, count]);

  if (reduced || !burstKey) return null;

  return (
    <div
      key={burstKey}
      className="pointer-events-none absolute inset-0 overflow-hidden z-30"
      aria-hidden="true"
    >
      {pieces.map((p) => (
        <span
          key={p.id}
          className="yy-confetti-piece"
          style={{
            left: `${originX}%`,
            top: `${originY}%`,
            width: `${p.w}px`,
            height: `${p.h}px`,
            backgroundColor: p.color,
            ['--yy-dx' as string]: p.dx,
            ['--yy-dy' as string]: p.dy,
            ['--yy-rot' as string]: p.rot,
            ['--yy-c-dur' as string]: p.dur,
            ['--yy-c-delay' as string]: p.delay,
          }}
        />
      ))}
    </div>
  );
}

export function MilestoneToast({ milestone }: { milestone: MilestoneInfo | null }) {
  if (!milestone) return null;
  const styles =
    milestone.tier === 'gold'
      ? 'from-amber-400 via-yellow-300 to-amber-500 text-slate-950 border-yellow-100 shadow-amber-400/50'
      : milestone.tier === 'silver'
        ? 'from-slate-200 via-white to-slate-300 text-slate-900 border-white shadow-sky-200/40'
        : 'from-orange-400 via-amber-300 to-orange-500 text-slate-950 border-orange-100 shadow-orange-400/45';

  const Icon = milestone.tier === 'gold' ? Trophy : milestone.tier === 'silver' ? Award : Flame;

  return (
    <>
      <ConfettiBurst
        burstKey={`ms-${milestone.key}`}
        count={milestone.tier === 'gold' ? 32 : 20}
        originX={50}
        originY={20}
      />
      <div
        key={`toast-${milestone.key}`}
        className={`pointer-events-none absolute top-14 left-1/2 z-30 yy-milestone-pop px-4 py-1.5 rounded-full border bg-gradient-to-r shadow-xl inline-flex items-center gap-1.5 text-xs font-black whitespace-nowrap ${styles}`}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span>{milestone.label}</span>
        <span className="font-mono-num opacity-85">· {milestone.rewardText}</span>
      </div>
    </>
  );
}

export function GameStartFlash({ label = 'GO!' }: { label?: string }) {
  const reduced = usePrefersReducedMotion();
  const [visible, setVisible] = useState(!reduced);

  useEffect(() => {
    if (reduced) {
      setVisible(false);
      return;
    }
    const id = window.setTimeout(() => setVisible(false), 680);
    return () => window.clearTimeout(id);
  }, [reduced]);

  if (!visible) return null;
  return (
    <div
      className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
      aria-hidden="true"
    >
      <div className="yy-countdown-pop text-5xl sm:text-6xl font-black tracking-tight text-amber-200 drop-shadow-[0_4px_24px_rgba(251,191,36,0.75)]">
        {label}
      </div>
    </div>
  );
}

export function GameTimerBar({
  current,
  max,
  accentClass = 'from-emerald-400 to-cyan-400',
}: {
  current: number;
  max: number;
  accentClass?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (current / max) * 100)) : 0;
  const barClass =
    pct <= 20
      ? 'from-rose-500 to-red-400'
      : pct <= 45
        ? 'from-amber-400 to-orange-400'
        : accentClass;

  return (
    <div className="pointer-events-none absolute top-0 left-0 right-0 h-1 bg-white/10 z-20 overflow-hidden">
      <div
        className={`h-full bg-gradient-to-r transition-transform duration-150 ease-linear origin-left ${barClass}`}
        style={{ transform: `scaleX(${pct / 100})` }}
      />
    </div>
  );
}

export function AmbientMotes({
  color = 'rgba(253, 224, 71, 0.55)',
  count = 10,
}: {
  color?: string;
  count?: number;
}) {
  const reduced = usePrefersReducedMotion();
  const motes = useMemo(() => {
    const capped = Math.min(16, Math.max(4, count));
    return Array.from({ length: capped }, (_, idx) => {
      const s1 = (idx * 37 + 11) % 94;
      const s2 = (idx * 53 + 23) % 88;
      const size = 2.5 + (idx % 3) * 1.8;
      return {
        id: idx,
        left: `${3 + s1}%`,
        top: `${6 + s2}%`,
        size: `${size}px`,
        dur: `${5.5 + (idx % 4) * 1.6}s`,
        delay: `${-(idx * 0.85)}s`,
        dx: `${idx % 2 === 0 ? 12 : -14}px`,
        dy: `${-16 - (idx % 3) * 10}px`,
      };
    });
  }, [count]);

  if (reduced) return null;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {motes.map((m) => (
        <span
          key={m.id}
          className="yy-ambient-mote"
          style={{
            left: m.left,
            top: m.top,
            width: m.size,
            height: m.size,
            backgroundColor: color,
            boxShadow: `0 0 8px ${color}`,
            ['--yy-m-dur' as string]: m.dur,
            ['--yy-m-delay' as string]: m.delay,
            ['--yy-m-dx' as string]: m.dx,
            ['--yy-m-dy' as string]: m.dy,
          }}
        />
      ))}
    </div>
  );
}

/* ==========================================================================
   Lightweight Canvas Particle & Ring Helpers (capped for steady 60fps)
   ========================================================================== */
export interface CanvasParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  kind?: 'spark' | 'smoke' | 'dust';
}

export interface CanvasRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth: number;
}

const MAX_CANVAS_PARTICLES = 90;
const MAX_CANVAS_RINGS = 12;

export function spawnCanvasBurst(
  list: CanvasParticle[],
  x: number,
  y: number,
  color: string,
  count: number,
  opts?: { speedMin?: number; speedMax?: number; sizeMin?: number; sizeMax?: number; gravity?: number; life?: number; kind?: CanvasParticle['kind'] },
) {
  const speedMin = opts?.speedMin ?? 55;
  const speedMax = opts?.speedMax ?? 185;
  const sizeMin = opts?.sizeMin ?? 2;
  const sizeMax = opts?.sizeMax ?? 5;
  const gravity = opts?.gravity ?? 260;
  const life = opts?.life ?? 0.48;
  const kind = opts?.kind ?? 'spark';

  for (let i = 0; i < count; i++) {
    if (list.length >= MAX_CANVAS_PARTICLES) list.shift();
    const angle = Math.random() * Math.PI * 2;
    const speed = speedMin + Math.random() * (speedMax - speedMin);
    const maxLife = life * (0.75 + Math.random() * 0.45);
    list.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (kind === 'dust' ? 28 : 40),
      size: sizeMin + Math.random() * (sizeMax - sizeMin),
      color,
      life: maxLife,
      maxLife,
      gravity,
      kind,
    });
  }
}

export function spawnCanvasRing(
  list: CanvasRing[],
  x: number,
  y: number,
  color: string,
  maxRadius = 48,
  lineWidth = 3,
  life = 0.36,
) {
  if (list.length >= MAX_CANVAS_RINGS) list.shift();
  list.push({ x, y, radius: 6, maxRadius, color, life, maxLife: life, lineWidth });
}

export function updateAndDrawCanvasParticles(
  ctx: CanvasRenderingContext2D,
  list: CanvasParticle[],
  dt: number,
) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life -= dt;
    if (p.life <= 0) {
      list.splice(i, 1);
      continue;
    }
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = p.kind === 'smoke' ? alpha * 0.55 : alpha;
    ctx.fillStyle = p.color;
    if (p.kind === 'smoke' || p.kind === 'dust') {
      const r = p.size * (1 + (1 - alpha) * 1.15);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * Math.max(0.4, alpha), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

export function updateAndDrawCanvasRings(
  ctx: CanvasRenderingContext2D,
  list: CanvasRing[],
  dt: number,
) {
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    r.life -= dt;
    if (r.life <= 0) {
      list.splice(i, 1);
      continue;
    }
    const p = 1 - r.life / r.maxLife;
    const curR = r.radius + (r.maxRadius - r.radius) * (1 - Math.pow(1 - p, 2));
    ctx.globalAlpha = Math.max(0, (1 - p) * 0.85);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = r.lineWidth * (1 - p * 0.55);
    ctx.beginPath();
    ctx.arc(r.x, r.y, curR, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
