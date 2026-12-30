import { useEffect, useRef, useState } from 'react';
import { gamesAudio } from '../../utils/gamesAudio';
import type { InternalGameEngineProps } from './gameTypes';

interface RunnerEntity {
  x: number; // normalized 0..1.2
  y: number; // vertical offset above ground (px)
  w: number;
  h: number;
  kind: 'obstacle' | 'lantern' | 'goldLantern';
  collected?: boolean;
}

export function LanternSkyRunnerEngine({ onFinish }: InternalGameEngineProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const finishedRef = useRef(false);
  const [hud, setHud] = useState({ score: 0, hearts: 3, lanterns: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;
    let spawnTimer = 0.85;
    let score = 0;
    let distance = 0;
    let lanterns = 0;
    let hearts = 3;
    let hitCooldown = 0;
    let hudTick = 0;

    // Player physics (px relative to ground)
    let py = 0;
    let pvy = 0;
    let jumpsLeft = 2;
    const gravity = 1950;
    const jumpVel = 690;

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

      // Increasing pace
      const speedNorm = Math.min(0.95, 0.44 + elapsed * 0.015);
      distance += speedNorm * dt * 26;
      score = Math.floor(distance) + lanterns * 20;

      // Player physics
      pvy -= gravity * dt;
      py += pvy * dt;
      if (py <= 0) {
        py = 0;
        pvy = 0;
        jumpsLeft = 2;
      }

      // Spawn obstacles and lanterns
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnTimer = Math.max(0.68, 1.35 - elapsed * 0.014);
        if (Math.random() < 0.56) {
          entities.push({
            x: 1.08,
            y: 0,
            w: 28 + Math.random() * 14,
            h: 34 + Math.random() * 24,
            kind: 'obstacle',
          });
          // Often place a lantern right above obstacle to reward jumping
          if (Math.random() < 0.72) {
            entities.push({
              x: 1.1,
              y: 105 + Math.random() * 50,
              w: 24,
              h: 30,
              kind: Math.random() < 0.25 ? 'goldLantern' : 'lantern',
            });
          }
        } else {
          entities.push({
            x: 1.08,
            y: 65 + Math.random() * 115,
            w: 24,
            h: 30,
            kind: Math.random() < 0.28 ? 'goldLantern' : 'lantern',
          });
        }
      }

      // Draw Dusk Sky
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#1e1b4b');
      grad.addColorStop(0.55, '#6b21a8');
      grad.addColorStop(1, '#c2410c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Background drifting soft lanterns
      for (let i = 0; i < 6; i++) {
        const bx = ((i * 210 - elapsed * 24) % (w + 120) + (w + 120)) % (w + 120) - 60;
        const by = h * (0.14 + (i % 3) * 0.14) + Math.sin(elapsed * 1.4 + i) * 8;
        ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
        ctx.beginPath();
        ctx.ellipse(bx, by, 9, 12, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ground rooftop deck
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, groundY, w, h - groundY);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, groundY, w, 4);

      // Update & draw entities
      const pTop = groundY - py - playerH;
      const pBottom = groundY - py;
      const pLeft = playerX - playerW / 2;
      const pRight = playerX + playerW / 2;

      for (let i = entities.length - 1; i >= 0; i--) {
        const en = entities[i];
        en.x -= speedNorm * dt;
        const ex = en.x * w;
        const eBottom = groundY - en.y;
        const eTop = eBottom - en.h;

        const overlap =
          pRight > ex - en.w / 2 + 4 &&
          pLeft < ex + en.w / 2 - 4 &&
          pBottom > eTop + 4 &&
          pTop < eBottom - 4;

        if (overlap && !en.collected) {
          if (en.kind === 'obstacle') {
            if (hitCooldown <= 0) {
              hearts -= 1;
              hitCooldown = 1.05;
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
            lanterns += en.kind === 'goldLantern' ? 2 : 1;
            score = Math.floor(distance) + lanterns * 20;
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
          ctx.strokeStyle = '#fb7185';
          ctx.lineWidth = 2;
          ctx.strokeRect(ex - en.w / 2, eTop, en.w, en.h);
        } else {
          // Glowing sky lantern
          const isGold = en.kind === 'goldLantern';
          ctx.save();
          ctx.translate(ex, eTop + en.h / 2);
          ctx.fillStyle = isGold ? 'rgba(253,224,71,0.3)' : 'rgba(251,146,60,0.3)';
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

      // Draw hooded runner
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
      // Scarf trail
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
        setHud({ score, hearts, lanterns });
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
          <span className="ml-2 text-orange-300">Lanterns: {hud.lanterns}</span>
        </div>
        <div className="px-3 py-1.5 rounded-xl bg-slate-950/75 border border-white/15 text-xs font-mono-num font-black text-rose-300">
          HP: {'●'.repeat(Math.max(0, hud.hearts))}{'○'.repeat(Math.max(0, 3 - hud.hearts))}
        </div>
      </div>

      <canvas
        ref={canvasRef}
        className="w-full h-full touch-none block cursor-pointer"
      />

      <div className="absolute bottom-2 left-0 right-0 text-center text-[11px] text-white/75 pointer-events-none">
        Tap anywhere or press Space to jump (double jump supported!)
      </div>
    </div>
  );
}
