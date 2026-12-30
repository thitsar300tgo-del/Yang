import { useEffect, useRef, useState } from 'react';
import { gamesAudio } from '../../utils/gamesAudio';
import { GAME_DIFFICULTY_RAMP } from '../../utils/gamesHub';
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
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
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
  const [hud, setHud] = useState({
    score: 0,
    timeLeft: config.durationSec || 60,
    combo: 0,
    rampTier: 'normal' as 'normal' | 'extreme' | 'brutal',
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const durationSec = config.durationSec || 60;
    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;
    let spawnTimer = 0;
    let nextId = 1;
    let score = 0;
    let combo = 0;
    let flashRed = 0;
    let basketX = 0.5;
    let targetBasketX = 0.5;
    let moveLeft = false;
    let moveRight = false;
    let hudTick = 0;

    const items: FallingItem[] = [];
    const floats: FloatingText[] = [];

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

    const drawDiamond = (cx: number, cy: number, s: number, color: string, rim: string) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.85, -s * 0.12);
      ctx.lineTo(0, s);
      ctx.lineTo(-s * 0.85, -s * 0.12);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = rim;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-s * 0.35, -s * 0.12);
      ctx.lineTo(0, -s * 0.65);
      ctx.lineTo(s * 0.35, -s * 0.12);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    };

    const drawBomb = (cx: number, cy: number, s: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = '#1f2937';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ef4444';
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * s * 0.65, Math.sin(a) * s * 0.65);
        ctx.lineTo(Math.cos(a) * s * 1.05, Math.sin(a) * s * 1.05);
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
      basketX += (targetBasketX - basketX) * Math.min(1, dt * 20);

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
        });
      }

      // Background shifts darker crimson past 2,000 / 5,000 pts
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      if (params.tier === 'brutal') {
        grad.addColorStop(0, '#2a0808');
        grad.addColorStop(0.55, '#4c1018');
        grad.addColorStop(1, '#16060b');
      } else if (params.tier === 'extreme') {
        grad.addColorStop(0, '#1e1033');
        grad.addColorStop(0.55, '#3b1d4a');
        grad.addColorStop(1, '#120b22');
      } else {
        grad.addColorStop(0, '#0f172a');
        grad.addColorStop(0.55, '#1e3a5f');
        grad.addColorStop(1, '#0c1c36');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(224, 242, 254, 0.14)';
      ctx.beginPath();
      ctx.arc(w * 0.82, h * 0.18, 34, 0, Math.PI * 2);
      ctx.fill();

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

        const caught =
          iy >= basketY - basketH * 0.6 &&
          iy <= basketY + basketH * 0.65 &&
          Math.abs(ix - bx) <= basketW * 0.52;

        if (caught) {
          if (it.kind === 'bomb') {
            score = Math.max(0, score - params.bombPenalty);
            combo = 0;
            flashRed = 0.8;
            gamesAudio.loss();
            floats.push({
              x: ix,
              y: iy - 12,
              text: `-${params.bombPenalty}`,
              color: '#f87171',
              life: 0.75,
            });
          } else {
            combo += 1;
            const comboBonus = combo >= 5 ? Math.min(80, (combo - 4) * 10) : 0;
            const pts = (it.kind === 'sapphire' ? 150 : 65) + comboBonus;
            score += pts;
            gamesAudio.gem(combo);
            floats.push({
              x: ix,
              y: iy - 12,
              text: `+${pts}`,
              color: it.kind === 'sapphire' ? '#fcd34d' : '#67e8f9',
              life: 0.7,
            });
          }
          items.splice(i, 1);
          continue;
        }

        if (it.y > 1.08) {
          items.splice(i, 1);
          continue;
        }

        if (it.kind === 'diamond') {
          drawDiamond(ix, iy, it.size, '#38bdf8', '#e0f2fe');
        } else if (it.kind === 'sapphire') {
          drawDiamond(ix, iy, it.size, '#f59e0b', '#fef3c7');
        } else {
          drawBomb(ix, iy, it.size);
        }
      }

      ctx.save();
      ctx.translate(bx, basketY);
      ctx.fillStyle = params.tier === 'brutal' ? '#dc2626' : params.tier === 'extreme' ? '#a855f7' : '#d97706';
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
      ctx.fillRect(-basketW / 2 - 4, -basketH / 2 - 4, basketW + 8, 8);
      ctx.restore();

      for (let i = floats.length - 1; i >= 0; i--) {
        const f = floats[i];
        f.life -= dt;
        f.y -= dt * 42;
        if (f.life <= 0) {
          floats.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.max(0, f.life / 0.75);
        ctx.font = 'bold 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
        ctx.globalAlpha = 1;
      }

      if (flashRed > 0) {
        ctx.fillStyle = `rgba(239,68,68,${flashRed * 0.38})`;
        ctx.fillRect(0, 0, w, h);
      }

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
  }, [config.durationSec, onFinish]);

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between pointer-events-none">
        <div className="px-3 py-1.5 rounded-xl bg-slate-950/75 border border-white/15 text-xs font-mono-num font-black">
          Score: <span className="text-cyan-300">{hud.score}</span>
          {hud.combo >= 3 && <span className="ml-2 text-amber-300">x{hud.combo}</span>}
          {hud.rampTier !== 'normal' && (
            <span
              className={`ml-2 text-[10px] uppercase ${
                hud.rampTier === 'brutal' ? 'text-rose-400' : 'text-fuchsia-300'
              }`}
            >
              {hud.rampTier}
            </span>
          )}
        </div>
        <div className="px-3 py-1.5 rounded-xl bg-slate-950/75 border border-white/15 text-xs font-mono-num font-black text-amber-200">
          {hud.timeLeft}s
        </div>
      </div>

      <canvas ref={canvasRef} className="w-full h-full touch-none block cursor-ew-resize" />

      <div className="absolute bottom-2 left-0 right-0 text-center text-[11px] text-white/75 pointer-events-none">
        Cyan +65 · Gold +150 · Combo bonus x5+ · Past 2,000 pts: EXTREME speed &amp; swaying bombs
      </div>
    </div>
  );
}
