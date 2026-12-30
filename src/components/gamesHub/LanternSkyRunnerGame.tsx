import { useEffect, useRef, useState } from 'react';
import { gamesAudio } from '../../utils/gamesAudio';
import { GAME_DIFFICULTY_RAMP } from '../../utils/gamesHub';
import {
  type CanvasParticle,
  type CanvasRing,
  GameStartFlash,
  MilestoneToast,
  spawnCanvasBurst,
  spawnCanvasRing,
  updateAndDrawCanvasParticles,
  updateAndDrawCanvasRings,
  usePrefersReducedMotion,
  useTierMilestone,
} from './gameEffects';
import type { InternalGameEngineProps } from './gameTypes';

interface RunnerEntity {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'obstacle' | 'lantern' | 'goldLantern';
  collected?: boolean;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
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
  const reducedMotion = usePrefersReducedMotion();
  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;

  const [hud, setHud] = useState({
    score: 0,
    hearts: 2,
    lanterns: 0,
    rampTier: 'normal' as 'normal' | 'extreme' | 'brutal',
  });
  const milestone = useTierMilestone(hud.score);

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
    let flashRed = 0;
    let shakePower = 0;
    let hudTick = 0;
    let wasAirborne = false;

    let py = 0;
    let pvy = 0;
    let jumpsLeft = 2;
    const gravity = 2300;
    const jumpVel = 720;

    const entities: RunnerEntity[] = [];
    const particles: CanvasParticle[] = [];
    const rings: CanvasRing[] = [];
    const floats: FloatingText[] = [];
    const scarfTrail: { x: number; y: number }[] = [];

    const stars = Array.from({ length: 26 }, (_, i) => ({
      x: ((i * 41 + 9) % 100) / 100,
      y: ((i * 29 + 5) % 48) / 100,
      r: 0.8 + (i % 3) * 0.65,
      phase: i * 1.4,
    }));
    const fireflies = Array.from({ length: 12 }, (_, i) => ({
      x: (i * 0.09 + 0.04) % 1,
      y: 0.35 + ((i * 17) % 42) / 100,
      phase: i * 0.9,
      speed: 0.05 + (i % 3) * 0.025,
    }));
    const speedLines = Array.from({ length: 9 }, (_, i) => ({
      x: (i * 0.14) % 1,
      y: 0.12 + ((i * 23) % 70) / 100,
      len: 36 + (i % 3) * 28,
    }));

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
        const isDouble = jumpsLeft === 1;
        pvy = jumpVel;
        jumpsLeft -= 1;
        gamesAudio.takeoff();
        if (!reducedRef.current) {
          const rect = canvas.getBoundingClientRect();
          const groundY = rect.height - Math.max(66, rect.height * 0.16);
          const px = Math.min(130, Math.max(68, rect.width * 0.2));
          spawnCanvasBurst(
            particles,
            px,
            groundY - py - 4,
            isDouble ? '#fde68a' : '#e2e8f0',
            isDouble ? 8 : 6,
            { kind: 'dust', speedMin: 25, speedMax: 95, sizeMin: 2.5, sizeMax: 5.5, gravity: 40, life: 0.36 },
          );
          if (isDouble) {
            spawnCanvasRing(rings, px, groundY - py - 6, 'rgba(253,224,71,0.8)', 28, 2, 0.26);
          }
        }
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

    const drawPagodaSilhouette = (x: number, groundY: number, scale: number, fill: string) => {
      ctx.save();
      ctx.translate(x, groundY);
      ctx.scale(scale, scale);
      ctx.fillStyle = fill;
      // Base platform
      ctx.fillRect(-34, -14, 68, 14);
      // Lower tier
      ctx.fillRect(-26, -34, 52, 20);
      // Mid roof + tier
      ctx.beginPath();
      ctx.moveTo(-34, -34);
      ctx.lineTo(0, -48);
      ctx.lineTo(34, -34);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(-16, -62, 32, 16);
      // Upper spire
      ctx.beginPath();
      ctx.moveTo(-22, -62);
      ctx.lineTo(0, -78);
      ctx.lineTo(22, -62);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-5, -76);
      ctx.lineTo(0, -108);
      ctx.lineTo(5, -76);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const frame = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      elapsed += dt;
      hitCooldown = Math.max(0, hitCooldown - dt);
      flashRed = Math.max(0, flashRed - dt * 2.8);
      shakePower = Math.max(0, shakePower - dt * 28);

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
        if (wasAirborne && !reducedRef.current) {
          spawnCanvasBurst(particles, playerX, groundY - 2, '#cbd5e1', 5, {
            kind: 'dust',
            speedMin: 20,
            speedMax: 75,
            sizeMin: 2.5,
            sizeMax: 5,
            gravity: 30,
            life: 0.3,
          });
        }
        py = 0;
        pvy = 0;
        jumpsLeft = 2;
        wasAirborne = false;
      } else {
        wasAirborne = true;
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

      ctx.save();
      if (!reducedRef.current && shakePower > 0.2) {
        ctx.translate(
          (Math.random() - 0.5) * shakePower * 2,
          (Math.random() - 0.5) * shakePower * 1.4,
        );
      }

      // Sky gradient
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      if (params.tier === 'brutal') {
        grad.addColorStop(0, '#23040a');
        grad.addColorStop(0.55, '#7f1d1d');
        grad.addColorStop(1, '#1a0407');
      } else if (params.tier === 'extreme') {
        grad.addColorStop(0, '#220b4f');
        grad.addColorStop(0.55, '#9a3412');
        grad.addColorStop(1, '#1b1640');
      } else {
        grad.addColorStop(0, '#141338');
        grad.addColorStop(0.52, '#581c87');
        grad.addColorStop(1, '#c2410c');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(-16, -16, w + 32, h + 32);

      // Crescent glow moon
      const moonGrad = ctx.createRadialGradient(w * 0.78, h * 0.2, 8, w * 0.78, h * 0.2, 86);
      moonGrad.addColorStop(0, 'rgba(254, 243, 199, 0.55)');
      moonGrad.addColorStop(0.4, 'rgba(251, 191, 36, 0.16)');
      moonGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = moonGrad;
      ctx.beginPath();
      ctx.arc(w * 0.78, h * 0.2, 86, 0, Math.PI * 2);
      ctx.fill();

      // Twinkling parallax stars
      for (const st of stars) {
        const sx = (((st.x * w - elapsed * 10 * params.speedNorm) % w) + w) % w;
        const a = reducedRef.current ? 0.35 : 0.2 + 0.55 * (0.5 + 0.5 * Math.sin(elapsed * 2 + st.phase));
        ctx.fillStyle = `rgba(254, 249, 195, ${a})`;
        ctx.beginPath();
        ctx.arc(sx, st.y * h, st.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Drifting parallax clouds
      ctx.fillStyle = 'rgba(255, 237, 213, 0.08)';
      for (let i = 0; i < 4; i++) {
        const cw = 90 + (i % 2) * 40;
        const cx = (((i * 260 - elapsed * 24 * params.speedNorm) % (w + cw * 2)) + (w + cw * 2)) % (w + cw * 2) - cw;
        const cy = h * (0.18 + (i % 3) * 0.12);
        ctx.beginPath();
        ctx.ellipse(cx, cy, cw * 0.5, 16, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Distant mountain ridge silhouette
      ctx.fillStyle =
        params.tier === 'brutal' ? 'rgba(38, 6, 12, 0.65)' : 'rgba(23, 15, 48, 0.58)';
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      const ridgeOffset = (elapsed * 32 * params.speedNorm) % 240;
      for (let x = -240; x <= w + 240; x += 60) {
        const rx = x - ridgeOffset;
        const peak = 38 + Math.sin(x * 0.025) * 26 + Math.cos(x * 0.015) * 18;
        ctx.lineTo(rx, groundY - Math.max(20, peak));
      }
      ctx.lineTo(w, groundY);
      ctx.closePath();
      ctx.fill();

      // Parallax pagoda silhouettes
      const pagodaColor = params.tier === 'brutal' ? '#2c070e' : '#181030';
      const spacing = Math.max(260, w * 0.45);
      for (let i = 0; i < 4; i++) {
        const pxPos = (((i * spacing - elapsed * 58 * params.speedNorm) % (spacing * 4)) + spacing * 4) % (spacing * 4) - 80;
        drawPagodaSilhouette(pxPos, groundY, 0.68 + (i % 2) * 0.22, pagodaColor);
      }

      // Glowing floating background lanterns
      for (let i = 0; i < 6; i++) {
        const bx = (((i * 210 - elapsed * 28 * params.speedNorm) % (w + 120)) + (w + 120)) % (w + 120) - 60;
        const by = h * (0.14 + (i % 3) * 0.14) + Math.sin(elapsed * 1.4 + i) * 8;
        const lg = ctx.createRadialGradient(bx, by, 2, bx, by, 20);
        lg.addColorStop(0, 'rgba(254, 240, 138, 0.42)');
        lg.addColorStop(1, 'rgba(251, 146, 60, 0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(bx, by, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(251, 191, 36, 0.45)';
        ctx.beginPath();
        ctx.ellipse(bx, by, 7, 10, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Drifting golden fireflies
      if (!reducedRef.current) {
        for (const f of fireflies) {
          const fx = (((f.x * w - elapsed * 45 * f.speed * params.speedNorm) % w) + w) % w;
          const fy = f.y * h + Math.sin(elapsed * 2.1 + f.phase) * 14;
          const fa = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(elapsed * 4.5 + f.phase));
          ctx.fillStyle = `rgba(254, 240, 138, ${fa})`;
          ctx.beginPath();
          ctx.arc(fx, fy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Speed lines at extreme / brutal pace
      if (!reducedRef.current && params.tier !== 'normal') {
        ctx.strokeStyle =
          params.tier === 'brutal'
            ? 'rgba(254, 202, 202, 0.28)'
            : 'rgba(254, 243, 199, 0.2)';
        ctx.lineWidth = 1.6;
        for (const sl of speedLines) {
          sl.x = ((sl.x - dt * params.speedNorm * 2.2) % 1 + 1) % 1;
          const lx = sl.x * w;
          const ly = sl.y * h;
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx + sl.len, ly);
          ctx.stroke();
        }
      }

      // Ground plane with glowing horizon strip
      ctx.fillStyle = '#090d1a';
      ctx.fillRect(-16, groundY, w + 32, h - groundY + 24);
      const railColor = params.tier === 'brutal' ? '#ef4444' : params.tier === 'extreme' ? '#fb923c' : '#f59e0b';
      ctx.fillStyle = railColor;
      ctx.fillRect(-16, groundY, w + 32, 4);
      const railGlow = ctx.createLinearGradient(0, groundY - 12, 0, groundY + 8);
      railGlow.addColorStop(0, 'rgba(251, 191, 36, 0)');
      railGlow.addColorStop(0.7, params.tier === 'brutal' ? 'rgba(239,68,68,0.28)' : 'rgba(251,191,36,0.24)');
      railGlow.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = railGlow;
      ctx.fillRect(0, groundY - 12, w, 20);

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
              flashRed = 0.85;
              shakePower = 8;
              gamesAudio.loss();
              if (!reducedRef.current) {
                spawnCanvasBurst(particles, ex, eTop + en.h / 2, '#fb7185', 14, {
                  speedMin: 80,
                  speedMax: 240,
                  sizeMin: 2.5,
                  sizeMax: 5.5,
                  life: 0.45,
                });
                spawnCanvasRing(rings, ex, eTop + en.h / 2, '#f87171', 56, 3.5, 0.34);
              }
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
            const gained = en.kind === 'goldLantern' ? 260 : 120;
            lanternPts += gained;
            score = Math.floor(distancePts) + lanternPts;
            gamesAudio.gem(en.kind === 'goldLantern' ? 6 : 2);
            if (!reducedRef.current) {
              const color = en.kind === 'goldLantern' ? '#fde047' : '#fdba74';
              spawnCanvasBurst(particles, ex, eTop + en.h / 2, color, en.kind === 'goldLantern' ? 14 : 9, {
                speedMin: 55,
                speedMax: 180,
                sizeMin: 2,
                sizeMax: 4.5,
                life: 0.44,
              });
              spawnCanvasRing(rings, ex, eTop + en.h / 2, color, 46, 2.5, 0.3);
            }
            floats.push({
              x: ex,
              y: eTop - 6,
              text: `+${gained}`,
              color: en.kind === 'goldLantern' ? '#fde047' : '#fed7aa',
              life: 0.68,
              maxLife: 0.68,
            });
          }
        }

        if (en.x < -0.15 || (en.collected && en.kind !== 'obstacle')) {
          entities.splice(i, 1);
          continue;
        }

        if (en.kind === 'obstacle') {
          ctx.save();
          if (en.collected) ctx.globalAlpha = 0.38;
          const obGrad = ctx.createLinearGradient(ex, eTop, ex, eBottom);
          obGrad.addColorStop(0, en.y > 0 ? '#3f3f46' : '#334155');
          obGrad.addColorStop(1, '#0f172a');
          ctx.fillStyle = obGrad;
          ctx.beginPath();
          ctx.roundRect(ex - en.w / 2, eTop, en.w, en.h, 5);
          ctx.fill();
          ctx.strokeStyle = en.y > 0 ? '#facc15' : '#fb7185';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        } else {
          const isGold = en.kind === 'goldLantern';
          ctx.save();
          ctx.translate(ex, eTop + en.h / 2 + Math.sin(elapsed * 5 + ex * 0.04) * 3);
          // Trailing glow tail behind moving lantern
          const tailGrad = ctx.createLinearGradient(10, 0, 42, 0);
          tailGrad.addColorStop(0, isGold ? 'rgba(253,224,71,0.42)' : 'rgba(251,146,60,0.34)');
          tailGrad.addColorStop(1, 'rgba(251,146,60,0)');
          ctx.fillStyle = tailGrad;
          ctx.fillRect(6, -6, 36, 12);

          const halo = ctx.createRadialGradient(0, 0, 3, 0, 0, 26);
          halo.addColorStop(0, isGold ? 'rgba(254,240,138,0.6)' : 'rgba(251,146,60,0.48)');
          halo.addColorStop(1, 'rgba(251,146,60,0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(0, 0, 26, 0, Math.PI * 2);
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

      // Runner glowing scarf motion trail
      if (!reducedRef.current) {
        scarfTrail.push({ x: playerX - 8, y: pTop + 21 });
        if (scarfTrail.length > 7) scarfTrail.shift();
        for (let t = 0; t < scarfTrail.length - 1; t++) {
          const pt = scarfTrail[t];
          const ratio = (t + 1) / scarfTrail.length;
          ctx.globalAlpha = ratio * 0.4;
          ctx.fillStyle = '#fb7185';
          ctx.beginPath();
          ctx.arc(pt.x - (scarfTrail.length - t) * 5, pt.y + Math.sin(elapsed * 16 + t) * 3, 4.5 * ratio, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // Runner character with soft aura
      ctx.save();
      if (hitCooldown > 0 && Math.floor(hitCooldown * 12) % 2 === 0) {
        ctx.globalAlpha = 0.45;
      }
      const pAura = ctx.createRadialGradient(playerX, pTop + 22, 4, playerX, pTop + 22, 34);
      pAura.addColorStop(0, 'rgba(251, 191, 36, 0.25)');
      pAura.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = pAura;
      ctx.beginPath();
      ctx.arc(playerX, pTop + 22, 34, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e0e7ff';
      ctx.beginPath();
      ctx.arc(playerX, pTop + 10, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.roundRect(playerX - 10, pTop + 20, 20, 18, 5);
      ctx.fill();
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(playerX - 8, pTop + 20);
      ctx.quadraticCurveTo(playerX - 24, pTop + 18 + Math.sin(elapsed * 16) * 5, playerX - 36, pTop + 26);
      ctx.stroke();
      ctx.restore();

      updateAndDrawCanvasRings(ctx, rings, dt);
      updateAndDrawCanvasParticles(ctx, particles, dt);

      for (let i = floats.length - 1; i >= 0; i--) {
        const f = floats[i];
        f.life -= dt;
        f.y -= dt * 48;
        if (f.life <= 0) {
          floats.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
        ctx.font = '900 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
        ctx.strokeText(f.text, f.x, f.y);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
        ctx.globalAlpha = 1;
      }

      if (flashRed > 0) {
        const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.22, w / 2, h / 2, Math.max(w, h) * 0.65);
        vig.addColorStop(0, `rgba(239,68,68,${flashRed * 0.06})`);
        vig.addColorStop(1, `rgba(239,68,68,${flashRed * 0.52})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);
      }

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
    <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
      <GameStartFlash label="RUN!" />
      <MilestoneToast milestone={milestone} />

      <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between pointer-events-none gap-2">
        <div
          className={`px-3 py-1.5 rounded-xl yy-glass-hud text-xs font-mono-num font-black inline-flex items-center gap-2 ${
            hud.rampTier === 'brutal' ? 'yy-combo-flame--hot' : hud.rampTier === 'extreme' ? 'yy-combo-flame' : ''
          }`}
        >
          <span>
            Score: <span className="text-amber-300">{hud.score.toLocaleString()}</span>
          </span>
          <span className="text-orange-300">L: {hud.lanterns}</span>
          {hud.rampTier !== 'normal' && (
            <span
              className={`text-[10px] uppercase ${
                hud.rampTier === 'brutal' ? 'text-rose-400' : 'text-amber-400'
              }`}
            >
              {hud.rampTier}
            </span>
          )}
        </div>
        <div className="px-3 py-1.5 rounded-xl yy-glass-hud text-xs font-mono-num font-black text-rose-300">
          HP: {'●'.repeat(Math.max(0, hud.hearts))}
          {'○'.repeat(Math.max(0, 2 - hud.hearts))}
        </div>
      </div>

      <canvas ref={canvasRef} className="w-full h-full touch-none block cursor-pointer" />

      <div className="absolute bottom-2 left-0 right-0 text-center text-[11px] text-white/80 pointer-events-none drop-shadow">
        Lantern +120 · Gold +260 · 2 HP · Past 2,000 pts: EXTREME speed &amp; sky hazards
      </div>
    </div>
  );
}
