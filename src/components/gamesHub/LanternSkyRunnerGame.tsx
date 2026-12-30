import { useEffect, useRef, useState } from 'react';
import { gamesAudio } from '../../utils/gamesAudio';
import { GAME_DIFFICULTY_RAMP } from '../../utils/gamesHub';
import type { InternalGameEngineProps } from './gameTypes';

interface RunnerEntity {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'obstacle' | 'lantern' | 'goldLantern';
  collected?: boolean;
}

/** Smooth below 2,000 pts -> sharp extreme escalation at 2,000+ and brutal at 5,000+. */
export function getLanternRunnerParams(score: number) {
  if (score >= GAME_DIFFICULTY_RAMP.brutalAtScore) {
    const t = Math.min(1, (score - 5000) / 6000);
    return {
      tier: 'brutal' as const,
      speedNorm: 1.38 + t * 0.52,
      spawnInterval: 0.38 - t * 0.08,
      obstacleChance: 0.82,
      skyHazardChance: 0.48,
      hitboxInset: 1,
      hitCooldown: 0.6,
    };
  }
  if (score >= GAME_DIFFICULTY_RAMP.extremeAtScore) {
    const t = (score - 2000) / 3000;
    return {
      tier: 'extreme' as const,
      speedNorm: 0.92 + t * 0.38,
      spawnInterval: 0.56 - t * 0.16,
      obstacleChance: 0.74,
      skyHazardChance: 0.35,
      hitboxInset: 2,
      hitCooldown: 0.75,
    };
  }
  const t = Math.max(0, score) / 2000;
  return {
    tier: 'normal' as const,
    speedNorm: 0.5 + t * 0.25,
    spawnInterval: Math.max(0.68, 1.15 - t * 0.35),
    obstacleChance: 0.58,
    skyHazardChance: 0,
    hitboxInset: 3,
    hitCooldown: 0.95,
  };
}

export function LanternSkyRunnerEngine({ onFinish }: InternalGameEngineProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const finishedRef = useRef(false);
  const [hud, setHud] = useState({
    score: 0,
    hearts: 2,
    lanterns: 0,
    rampTier: 'normal' as 'normal' | 'extreme' | 'brutal',
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;
    let spawnTimer = 0.72;
    let score = 0;
    let distancePts = 0;
    let lanternPts = 0;
    let lanterns = 0;
    let hearts = 2;
    let hitCooldown = 0;
    let hudTick = 0;

    let py = 0;
    let pvy = 0;
    let jumpsLeft = 2;
    const gravity = 2300;
    const jumpVel = 720;

    const entities: RunnerEntity[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const doJump = () => {
      if (finishedRef.current) return;
      if (jumpsLeft > 0) {
        pvy = jumpVel;
        jumpsLeft -= 1;
        gamesAudio.takeoff();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      e.preventDefault();
      doJump();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        doJump();
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);

    const frame = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      elapsed += dt;
      hitCooldown = Math.max(0, hitCooldown - dt);

      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const groundY = h - Math.max(66, h * 0.16);
      const playerX = Math.min(130, Math.max(68, w * 0.2));
      const playerW = 30;
      const playerH = 44;

      const params = getLanternRunnerParams(score);
      distancePts += params.speedNorm * dt * 55;
      score = Math.floor(distancePts) + lanternPts;

      pvy -= gravity * dt;
      py += pvy * dt;
      if (py <= 0) {
        py = 0;
        pvy = 0;
        jumpsLeft = 2;
      }

      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnTimer = params.spawnInterval;
        const r = Math.random();
        if (r < params.obstacleChance) {
          const isSkyHazard = Math.random() < params.skyHazardChance;
          entities.push({
            x: 1.08,
            y: isSkyHazard ? 72 + Math.random() * 48 : 0,
            w: isSkyHazard ? 36 + Math.random() * 14 : 30 + Math.random() * 18,
            h: isSkyHazard ? 24 + Math.random() * 12 : 44 + Math.random() * 34,
            kind: 'obstacle',
          });
          if (!isSkyHazard && Math.random() < 0.68) {
            entities.push({
              x: 1.1,
              y: 118 + Math.random() * 52,
              w: 22,
              h: 28,
              kind: Math.random() < 0.26 ? 'goldLantern' : 'lantern',
            });
          }
        } else {
          entities.push({
            x: 1.08,
            y: 68 + Math.random() * 120,
            w: 22,
            h: 28,
            kind: Math.random() < 0.3 ? 'goldLantern' : 'lantern',
          });
        }
      }

      const grad = ctx.createLinearGradient(0, 0, 0, h);
      if (params.tier === 'brutal') {
        grad.addColorStop(0, '#2a050b');
        grad.addColorStop(0.55, '#7f1d1d');
        grad.addColorStop(1, '#1c0407');
      } else if (params.tier === 'extreme') {
        grad.addColorStop(0, '#2e1065');
        grad.addColorStop(0.55, '#9a3412');
        grad.addColorStop(1, '#1e1b4b');
      } else {
        grad.addColorStop(0, '#1e1b4b');
        grad.addColorStop(0.55, '#6b21a8');
        grad.addColorStop(1, '#c2410c');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 6; i++) {
        const bx = (((i * 210 - elapsed * 28 * params.speedNorm) % (w + 120)) + (w + 120)) % (w + 120) - 60;
        const by = h * (0.14 + (i % 3) * 0.14) + Math.sin(elapsed * 1.4 + i) * 8;
        ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
        ctx.beginPath();
        ctx.ellipse(bx, by, 9, 12, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, groundY, w, h - groundY);
      ctx.fillStyle = params.tier === 'brutal' ? '#ef4444' : params.tier === 'extreme' ? '#fb923c' : '#f59e0b';
      ctx.fillRect(0, groundY, w, 4);

      const pTop = groundY - py - playerH;
      const pBottom = groundY - py;
      const pLeft = playerX - playerW / 2;
      const pRight = playerX + playerW / 2;

      for (let i = entities.length - 1; i >= 0; i--) {
        const en = entities[i];
        en.x -= params.speedNorm * dt;
        const ex = en.x * w;
        const eBottom = groundY - en.y;
        const eTop = eBottom - en.h;

        const inset = params.hitboxInset;
        const overlap =
          pRight > ex - en.w / 2 + inset &&
          pLeft < ex + en.w / 2 - inset &&
          pBottom > eTop + inset &&
          pTop < eBottom - inset;

        if (overlap && !en.collected) {
          if (en.kind === 'obstacle') {
            if (hitCooldown <= 0) {
              hearts -= 1;
              hitCooldown = params.hitCooldown;
              gamesAudio.loss();
              if (hearts <= 0 && !finishedRef.current) {
                finishedRef.current = true;
                onFinish(score);
                return;
              }
            }
            en.collected = true;
          } else {
            en.collected = true;
            lanterns += 1;
            lanternPts += en.kind === 'goldLantern' ? 260 : 120;
            score = Math.floor(distancePts) + lanternPts;
            gamesAudio.gem(en.kind === 'goldLantern' ? 6 : 2);
          }
        }

        if (en.x < -0.15 || (en.collected && en.kind !== 'obstacle')) {
          entities.splice(i, 1);
          continue;
        }

        if (en.kind === 'obstacle') {
          ctx.fillStyle = en.collected ? 'rgba(15,23,42,0.4)' : '#1e293b';
          ctx.fillRect(ex - en.w / 2, eTop, en.w, en.h);
          ctx.strokeStyle = en.y > 0 ? '#facc15' : '#fb7185';
          ctx.lineWidth = 2;
          ctx.strokeRect(ex - en.w / 2, eTop, en.w, en.h);
        } else {
          const isGold = en.kind === 'goldLantern';
          ctx.save();
          ctx.translate(ex, eTop + en.h / 2);
          ctx.fillStyle = isGold ? 'rgba(253,224,71,0.32)' : 'rgba(251,146,60,0.3)';
          ctx.beginPath();
          ctx.arc(0, 0, 20, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = isGold ? '#facc15' : '#fb923c';
          ctx.beginPath();
          ctx.ellipse(0, 0, 11, 14, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fef9c3';
          ctx.beginPath();
          ctx.ellipse(0, 2, 5, 7, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      ctx.save();
      if (hitCooldown > 0 && Math.floor(hitCooldown * 12) % 2 === 0) {
        ctx.globalAlpha = 0.45;
      }
      ctx.fillStyle = '#e0e7ff';
      ctx.beginPath();
      ctx.arc(playerX, pTop + 10, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(playerX - 10, pTop + 20, 20, 18);
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(playerX - 8, pTop + 20);
      ctx.quadraticCurveTo(playerX - 24, pTop + 18 + Math.sin(elapsed * 16) * 5, playerX - 34, pTop + 26);
      ctx.stroke();
      ctx.restore();

      hudTick += dt;
      if (hudTick >= 0.08) {
        hudTick = 0;
        setHud({ score, hearts, lanterns, rampTier: params.tier });
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onFinish]);

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between pointer-events-none">
        <div className="px-3 py-1.5 rounded-xl bg-slate-950/75 border border-white/15 text-xs font-mono-num font-black">
          Score: <span className="text-amber-300">{hud.score}</span>
          <span className="ml-2 text-orange-300">L: {hud.lanterns}</span>
          {hud.rampTier !== 'normal' && (
            <span
              className={`ml-2 text-[10px] uppercase ${
                hud.rampTier === 'brutal' ? 'text-rose-400' : 'text-amber-400'
              }`}
            >
              {hud.rampTier}
            </span>
          )}
        </div>
        <div className="px-3 py-1.5 rounded-xl bg-slate-950/75 border border-white/15 text-xs font-mono-num font-black text-rose-300">
          HP: {'●'.repeat(Math.max(0, hud.hearts))}{'○'.repeat(Math.max(0, 2 - hud.hearts))}
        </div>
      </div>

      <canvas ref={canvasRef} className="w-full h-full touch-none block cursor-pointer" />

      <div className="absolute bottom-2 left-0 right-0 text-center text-[11px] text-white/75 pointer-events-none">
        Lantern +120 · Gold +260 · 2 HP · Past 2,000 pts: EXTREME speed &amp; sky hazards
      </div>
    </div>
  );
}
