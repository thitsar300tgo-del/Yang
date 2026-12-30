import { useEffect, useRef, useState } from 'react';
import { Flame } from 'lucide-react';
import { gamesAudio } from '../../utils/gamesAudio';
import { GAME_DIFFICULTY_RAMP } from '../../utils/gamesHub';
import {
  type CanvasParticle,
  type CanvasRing,
  GameStartFlash,
  GameTimerBar,
  MilestoneToast,
  spawnCanvasBurst,
  spawnCanvasRing,
  updateAndDrawCanvasParticles,
  updateAndDrawCanvasRings,
  usePrefersReducedMotion,
  useTierMilestone,
} from './gameEffects';
import type { InternalGameEngineProps } from './gameTypes';

interface FallingItem {
  id: number;
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  speed: number;
  kind: 'diamond' | 'sapphire' | 'bomb';
  rot: number;
  rotSpeed: number;
  size: number;
  swayAmp: number;
  swayFreq: number;
  trail: { x: number; y: number }[];
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

/** Smooth below 2,000 pts -> sharp extreme escalation at 2,000+ and brutal at 5,000+. */
export function getDiamondRainParams(score: number) {
  if (score >= GAME_DIFFICULTY_RAMP.brutalAtScore) {
    const t = Math.min(1, (score - 5000) / 5000);
    return {
      tier: 'brutal' as const,
      speedMult: 2.65 + t * 0.85,
      spawnInterval: 0.17 - t * 0.03,
      bombChance: 0.5,
      sapphireChance: 0.16,
      bombPenalty: 600,
      basketRatio: 0.115,
      basketMin: 48,
      basketMax: 66,
      swayScale: 1.5,
    };
  }
  if (score >= GAME_DIFFICULTY_RAMP.extremeAtScore) {
    const t = (score - 2000) / 3000;
    return {
      tier: 'extreme' as const,
      speedMult: 1.75 + t * 0.85,
      spawnInterval: 0.24 - t * 0.06,
      bombChance: 0.4 + t * 0.08,
      sapphireChance: 0.18,
      bombPenalty: 350,
      basketRatio: 0.13,
      basketMin: 54,
      basketMax: 74,
      swayScale: 1.0,
    };
  }
  const t = Math.max(0, score) / 2000;
  return {
    tier: 'normal' as const,
    speedMult: 1.0 + t * 0.45,
    spawnInterval: Math.max(0.32, 0.58 / (1.0 + t * 0.45)),
    bombChance: 0.24,
    sapphireChance: 0.2,
    bombPenalty: 180,
    basketRatio: 0.165,
    basketMin: 66,
    basketMax: 92,
    swayScale: 0.35,
  };
}

export function DiamondRainCatchEngine({ config, onFinish }: InternalGameEngineProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const finishedRef = useRef(false);
  const reducedMotion = usePrefersReducedMotion();
  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;

  const durationSec = config.durationSec || 60;
  const [hud, setHud] = useState({
    score: 0,
    timeLeft: durationSec,
    combo: 0,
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
    let spawnTimer = 0;
    let nextId = 1;
    let score = 0;
    let combo = 0;
    let flashRed = 0;
    let flashCatch = 0;
    let shakePower = 0;
    let basketX = 0.5;
    let prevBasketX = 0.5;
    let targetBasketX = 0.5;
    let basketSquash = 0;
    let basketGlow = 0;
    let moveLeft = false;
    let moveRight = false;
    let hudTick = 0;

    const items: FallingItem[] = [];
    const floats: FloatingText[] = [];
    const particles: CanvasParticle[] = [];
    const rings: CanvasRing[] = [];
    const stars = Array.from({ length: 28 }, (_, i) => ({
      x: ((i * 37 + 13) % 100) / 100,
      y: ((i * 61 + 7) % 72) / 100,
      r: 0.8 + (i % 3) * 0.7,
      phase: i * 1.1,
    }));
    const streaks = Array.from({ length: 7 }, (_, i) => ({
      x: ((i * 19 + 7) % 96) / 100,
      y: (i * 0.17) % 1,
      speed: 0.45 + (i % 3) * 0.22,
      len: 42 + (i % 3) * 26,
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

    const setPointerX = (clientX: number) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0) return;
      targetBasketX = Math.max(0.08, Math.min(0.92, (clientX - rect.left) / rect.width));
    };

    const onPointerDown = (e: PointerEvent) => setPointerX(e.clientX);
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' || e.buttons > 0) {
        setPointerX(e.clientX);
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) {
        e.preventDefault();
        setPointerX(e.touches[0].clientX);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') moveLeft = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') moveRight = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') moveLeft = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') moveRight = false;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const drawDiamond = (cx: number, cy: number, s: number, kind: 'diamond' | 'sapphire', rot: number) => {
      const isGold = kind === 'sapphire';
      ctx.save();
      ctx.translate(cx, cy);

      // Pulsing aura halo
      if (isGold) {
        const pulse = 1 + Math.sin(elapsed * 8) * 0.14;
        const aura = ctx.createRadialGradient(0, 0, s * 0.2, 0, 0, s * 1.9 * pulse);
        aura.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
        aura.addColorStop(0.55, 'rgba(245, 158, 11, 0.22)');
        aura.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, s * 1.9 * pulse, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const aura = ctx.createRadialGradient(0, 0, s * 0.1, 0, 0, s * 1.45);
        aura.addColorStop(0, 'rgba(103, 232, 249, 0.35)');
        aura.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, s * 1.45, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.rotate(Math.sin(rot) * 0.18);
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.85, -s * 0.12);
      ctx.lineTo(0, s);
      ctx.lineTo(-s * 0.85, -s * 0.12);
      ctx.closePath();
      ctx.fillStyle = isGold ? '#f59e0b' : '#38bdf8';
      ctx.fill();

      // Inner facet highlight
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.92);
      ctx.lineTo(s * 0.42, -s * 0.12);
      ctx.lineTo(0, s * 0.82);
      ctx.lineTo(-s * 0.42, -s * 0.12);
      ctx.closePath();
      ctx.fillStyle = isGold ? 'rgba(254, 243, 199, 0.55)' : 'rgba(224, 242, 254, 0.45)';
      ctx.fill();

      ctx.lineWidth = 2;
      ctx.strokeStyle = isGold ? '#fef3c7' : '#e0f2fe';
      ctx.stroke();

      // Specular glint star on crown
      const glint = 0.55 + 0.45 * Math.sin(elapsed * 9 + rot);
      ctx.globalAlpha = glint;
      ctx.fillStyle = '#ffffff';
      const gx = -s * 0.25;
      const gy = -s * 0.48;
      ctx.beginPath();
      ctx.moveTo(gx, gy - 4.5);
      ctx.lineTo(gx + 1.4, gy - 1.4);
      ctx.lineTo(gx + 4.5, gy);
      ctx.lineTo(gx + 1.4, gy + 1.4);
      ctx.lineTo(gx, gy + 4.5);
      ctx.lineTo(gx - 1.4, gy + 1.4);
      ctx.lineTo(gx - 4.5, gy);
      ctx.lineTo(gx - 1.4, gy - 1.4);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.restore();
    };

    const drawBomb = (cx: number, cy: number, s: number, id: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      const pulse = 1 + Math.sin(elapsed * 12 + id) * 0.08;
      // Danger halo
      const halo = ctx.createRadialGradient(0, 0, s * 0.4, 0, 0, s * 1.45 * pulse);
      halo.addColorStop(0, 'rgba(239, 68, 68, 0.35)');
      halo.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, s * 1.45 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ef4444';
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + elapsed * 1.4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * s * 0.65, Math.sin(a) * s * 0.65);
        ctx.lineTo(Math.cos(a) * s * 1.06, Math.sin(a) * s * 1.06);
        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.fillStyle = '#ef4444';
      ctx.font = `bold ${Math.round(s * 0.9)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', 0, 1);
      ctx.restore();
    };

    const frame = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      elapsed += dt;
      flashRed = Math.max(0, flashRed - dt * 3);
      flashCatch = Math.max(0, flashCatch - dt * 4);
      shakePower = Math.max(0, shakePower - dt * 28);
      basketSquash = Math.max(0, basketSquash - dt * 5);
      basketGlow = Math.max(0, basketGlow - dt * 3.5);

      const timeLeft = Math.max(0, durationSec - elapsed);
      if (timeLeft <= 0 && !finishedRef.current) {
        finishedRef.current = true;
        gamesAudio.win();
        onFinish(score);
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const params = getDiamondRainParams(score);

      if (moveLeft) targetBasketX = Math.max(0.08, targetBasketX - dt * 1.2);
      if (moveRight) targetBasketX = Math.min(0.92, targetBasketX + dt * 1.2);
      prevBasketX = basketX;
      basketX += (targetBasketX - basketX) * Math.min(1, dt * 20);
      const basketVel = (basketX - prevBasketX) / dt;

      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnTimer = params.spawnInterval;
        const r = Math.random();
        const kind: FallingItem['kind'] =
          r < params.bombChance
            ? 'bomb'
            : r < params.bombChance + params.sapphireChance
              ? 'sapphire'
              : 'diamond';
        items.push({
          id: nextId++,
          x: 0.08 + Math.random() * 0.84,
          y: -0.06,
          speed: (0.3 + Math.random() * 0.16) * params.speedMult,
          kind,
          rot: 0,
          rotSpeed: (Math.random() - 0.5) * 3.5,
          size: kind === 'sapphire' ? 16 : 15,
          swayAmp: kind === 'diamond' && params.tier === 'normal' ? 0 : 0.1 * params.swayScale,
          swayFreq: 3.5 + Math.random() * 2.5,
          trail: [],
        });
      }

      ctx.save();
      if (!reducedRef.current && shakePower > 0.2) {
        ctx.translate(
          (Math.random() - 0.5) * shakePower * 2,
          (Math.random() - 0.5) * shakePower * 1.5,
        );
      }

      // Animated gradient backdrop shifting darker crimson past 2,000 / 5,000 pts
      const shift = Math.sin(elapsed * 0.6) * 0.08;
      const grad = ctx.createLinearGradient(0, 0, w * 0.35, h);
      if (params.tier === 'brutal') {
        grad.addColorStop(0, '#2a0808');
        grad.addColorStop(Math.min(0.85, 0.52 + shift), '#5c1120');
        grad.addColorStop(1, '#12050a');
      } else if (params.tier === 'extreme') {
        grad.addColorStop(0, '#190b30');
        grad.addColorStop(Math.min(0.85, 0.55 + shift), '#431f5c');
        grad.addColorStop(1, '#0f0a1f');
      } else {
        grad.addColorStop(0, '#0b1428');
        grad.addColorStop(Math.min(0.85, 0.55 + shift), '#183a64');
        grad.addColorStop(1, '#091a32');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(-16, -16, w + 32, h + 32);

      // Moon glow
      const moonGrad = ctx.createRadialGradient(w * 0.82, h * 0.18, 6, w * 0.82, h * 0.18, 92);
      moonGrad.addColorStop(0, 'rgba(224, 242, 254, 0.35)');
      moonGrad.addColorStop(0.4, 'rgba(186, 230, 253, 0.14)');
      moonGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
      ctx.fillStyle = moonGrad;
      ctx.beginPath();
      ctx.arc(w * 0.82, h * 0.18, 92, 0, Math.PI * 2);
      ctx.fill();

      // Twinkling stars
      for (const st of stars) {
        const a = reducedRef.current ? 0.35 : 0.18 + 0.52 * (0.5 + 0.5 * Math.sin(elapsed * 2.2 + st.phase));
        ctx.fillStyle = `rgba(224, 242, 254, ${a})`;
        ctx.beginPath();
        ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Falling light streaks
      if (!reducedRef.current) {
        const streakColor =
          params.tier === 'brutal'
            ? 'rgba(251, 113, 133, 0.18)'
            : params.tier === 'extreme'
              ? 'rgba(232, 121, 249, 0.18)'
              : 'rgba(125, 211, 252, 0.16)';
        ctx.strokeStyle = streakColor;
        ctx.lineWidth = 1.5;
        for (const s of streaks) {
          s.y = (s.y + s.speed * params.speedMult * dt * 0.65) % 1.2;
          const sx = s.x * w;
          const sy = (s.y - 0.1) * h;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx, sy + s.len);
          ctx.stroke();
        }
      }

      const basketY = h - Math.max(58, h * 0.12);
      const basketW = Math.min(params.basketMax, Math.max(params.basketMin, w * params.basketRatio));
      const basketH = 28;
      const bx = basketX * w;

      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        it.y += it.speed * dt;
        if (it.swayAmp > 0) {
          it.x = Math.max(0.06, Math.min(0.94, it.x + Math.sin(elapsed * it.swayFreq + it.id) * it.swayAmp * dt));
        }
        it.rot += it.rotSpeed * dt;
        const ix = it.x * w;
        const iy = it.y * h;

        if (!reducedRef.current && it.kind !== 'bomb') {
          it.trail.push({ x: ix, y: iy });
          if (it.trail.length > 5) it.trail.shift();
        }

        const caught =
          iy >= basketY - basketH * 0.6 &&
          iy <= basketY + basketH * 0.65 &&
          Math.abs(ix - bx) <= basketW * 0.52;

        if (caught) {
          if (it.kind === 'bomb') {
            score = Math.max(0, score - params.bombPenalty);
            combo = 0;
            flashRed = 0.85;
            shakePower = 7.5;
            basketSquash = 0.9;
            gamesAudio.loss();
            if (!reducedRef.current) {
              spawnCanvasBurst(particles, ix, iy, '#64748b', 10, { kind: 'smoke', gravity: -45, speedMin: 35, speedMax: 120, sizeMin: 5, sizeMax: 11, life: 0.62 });
              spawnCanvasBurst(particles, ix, iy, '#f97316', 12, { speedMin: 90, speedMax: 230, sizeMin: 2.5, sizeMax: 5.5, life: 0.42 });
              spawnCanvasRing(rings, ix, iy, '#f87171', 64, 4, 0.36);
            }
            floats.push({
              x: ix,
              y: iy - 12,
              text: `-${params.bombPenalty}`,
              color: '#fca5a5',
              life: 0.78,
              maxLife: 0.78,
              scale: 1.18,
            });
          } else {
            combo += 1;
            const comboBonus = combo >= 5 ? Math.min(80, (combo - 4) * 10) : 0;
            const pts = (it.kind === 'sapphire' ? 150 : 65) + comboBonus;
            score += pts;
            basketSquash = 0.75;
            basketGlow = it.kind === 'sapphire' ? 1 : 0.7;
            flashCatch = it.kind === 'sapphire' ? 0.5 : 0.25;
            gamesAudio.gem(combo);
            if (!reducedRef.current) {
              const burstColor = it.kind === 'sapphire' ? '#fde047' : '#67e8f9';
              spawnCanvasBurst(particles, ix, iy, burstColor, it.kind === 'sapphire' ? 14 : 9, {
                speedMin: 60,
                speedMax: it.kind === 'sapphire' ? 210 : 155,
                sizeMin: 2,
                sizeMax: 4.5,
                life: 0.45,
              });
              spawnCanvasRing(rings, ix, iy, burstColor, it.kind === 'sapphire' ? 54 : 40, 2.5, 0.32);
            }
            floats.push({
              x: ix,
              y: iy - 12,
              text: `+${pts}`,
              color: it.kind === 'sapphire' ? '#fde047' : '#67e8f9',
              life: 0.72,
              maxLife: 0.72,
              scale: it.kind === 'sapphire' ? 1.2 : 1,
            });
          }
          items.splice(i, 1);
          continue;
        }

        if (it.y > 1.08) {
          items.splice(i, 1);
          continue;
        }

        // Sparkling trail behind falling gems
        if (it.kind !== 'bomb' && it.trail.length > 1) {
          for (let t = 0; t < it.trail.length - 1; t++) {
            const tp = it.trail[t];
            const ratio = (t + 1) / it.trail.length;
            ctx.globalAlpha = ratio * 0.28;
            ctx.fillStyle = it.kind === 'sapphire' ? '#fde047' : '#67e8f9';
            ctx.beginPath();
            ctx.arc(tp.x, tp.y, it.size * 0.24 * ratio, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }

        if (it.kind === 'diamond') {
          drawDiamond(ix, iy, it.size, 'diamond', it.rot);
        } else if (it.kind === 'sapphire') {
          drawDiamond(ix, iy, it.size, 'sapphire', it.rot);
        } else {
          drawBomb(ix, iy, it.size, it.id);
        }
      }

      // Draw particles & shockwave rings behind/around basket
      updateAndDrawCanvasRings(ctx, rings, dt);
      updateAndDrawCanvasParticles(ctx, particles, dt);

      // Basket with velocity tilt, squash/stretch, and catch glow
      ctx.save();
      ctx.translate(bx, basketY);
      const tilt = reducedRef.current ? 0 : Math.max(-0.22, Math.min(0.22, basketVel * 0.14));
      ctx.rotate(tilt);
      const sx = 1 + basketSquash * 0.16;
      const sy = 1 - basketSquash * 0.18;
      ctx.scale(sx, sy);

      const bGlowColor =
        params.tier === 'brutal'
          ? 'rgba(248, 113, 113,'
          : params.tier === 'extreme'
            ? 'rgba(192, 132, 252,'
            : 'rgba(253, 224, 71,';
      const glowAlpha = Math.min(0.65, 0.18 + basketGlow * 0.45 + (combo >= 5 ? 0.16 : 0));
      const bg = ctx.createRadialGradient(0, -4, 4, 0, -4, basketW * 0.85);
      bg.addColorStop(0, `${bGlowColor}${glowAlpha})`);
      bg.addColorStop(1, `${bGlowColor}0)`);
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.ellipse(0, -2, basketW * 0.85, basketH * 1.1, 0, 0, Math.PI * 2);
      ctx.fill();

      const bodyGrad = ctx.createLinearGradient(0, -basketH / 2, 0, basketH / 2);
      if (params.tier === 'brutal') {
        bodyGrad.addColorStop(0, '#ef4444');
        bodyGrad.addColorStop(1, '#991b1b');
      } else if (params.tier === 'extreme') {
        bodyGrad.addColorStop(0, '#c084fc');
        bodyGrad.addColorStop(1, '#6b21a8');
      } else {
        bodyGrad.addColorStop(0, '#f59e0b');
        bodyGrad.addColorStop(1, '#b45309');
      }
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(-basketW / 2, -basketH / 2);
      ctx.lineTo(basketW / 2, -basketH / 2);
      ctx.lineTo(basketW * 0.36, basketH / 2);
      ctx.lineTo(-basketW * 0.36, basketH / 2);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#fde68a';
      ctx.stroke();

      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.roundRect(-basketW / 2 - 4, -basketH / 2 - 4, basketW + 8, 8, 4);
      ctx.fill();
      ctx.restore();

      // Floating score popups
      for (let i = floats.length - 1; i >= 0; i--) {
        const f = floats[i];
        f.life -= dt;
        f.y -= dt * 52;
        if (f.life <= 0) {
          floats.splice(i, 1);
          continue;
        }
        const p = f.life / f.maxLife;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p);
        const popScale = f.scale * (p > 0.78 ? 1 + (1 - p) * 0.9 : 1);
        ctx.translate(f.x, f.y);
        ctx.scale(popScale, popScale);
        ctx.font = '900 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
        ctx.strokeText(f.text, 0, 0);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, 0, 0);
        ctx.restore();
      }

      // Subtle catch glow flash
      if (flashCatch > 0) {
        ctx.fillStyle = `rgba(253, 224, 71, ${flashCatch * 0.08})`;
        ctx.fillRect(0, 0, w, h);
      }

      // Red radial vignette on bomb damage
      if (flashRed > 0) {
        const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.65);
        vig.addColorStop(0, `rgba(239,68,68,${flashRed * 0.05})`);
        vig.addColorStop(1, `rgba(239,68,68,${flashRed * 0.5})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);
      }

      ctx.restore();

      hudTick += dt;
      if (hudTick >= 0.08) {
        hudTick = 0;
        setHud({ score, timeLeft: Math.ceil(timeLeft), combo, rampTier: params.tier });
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [durationSec, onFinish]);

  return (
    <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
      <GameTimerBar
        current={hud.timeLeft}
        max={durationSec}
        accentClass="from-cyan-400 to-amber-300"
      />
      <GameStartFlash label="CATCH!" />
      <MilestoneToast milestone={milestone} />

      <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between pointer-events-none gap-2">
        <div
          className={`px-3 py-1.5 rounded-xl yy-glass-hud text-xs font-mono-num font-black inline-flex items-center gap-1.5 ${
            hud.combo >= 8 ? 'yy-combo-flame--hot' : hud.combo >= 5 ? 'yy-combo-flame' : ''
          }`}
        >
          <span>
            Score: <span className="text-cyan-300">{hud.score.toLocaleString()}</span>
          </span>
          {hud.combo >= 3 && (
            <span className="inline-flex items-center gap-0.5 text-amber-300">
              {hud.combo >= 5 && <Flame className="w-3.5 h-3.5 text-orange-400" />}
              x{hud.combo}
            </span>
          )}
          {hud.rampTier !== 'normal' && (
            <span
              className={`text-[10px] uppercase ${
                hud.rampTier === 'brutal' ? 'text-rose-400' : 'text-fuchsia-300'
              }`}
            >
              {hud.rampTier}
            </span>
          )}
        </div>
        <div
          className={`px-3 py-1.5 rounded-xl yy-glass-hud text-xs font-mono-num font-black ${
            hud.timeLeft <= 10 ? 'text-rose-300 animate-pulse' : 'text-amber-200'
          }`}
        >
          {hud.timeLeft}s
        </div>
      </div>

      <canvas ref={canvasRef} className="w-full h-full touch-none block cursor-ew-resize" />

      <div className="absolute bottom-2 left-0 right-0 text-center text-[11px] text-white/75 pointer-events-none drop-shadow">
        Cyan +65 · Gold +150 · Combo bonus x5+ · Past 2,000 pts: EXTREME speed &amp; swaying bombs
      </div>
    </div>
  );
}
