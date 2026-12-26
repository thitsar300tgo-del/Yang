import { useEffect, useMemo, useRef, useState } from 'react';
import type { SeasonalDensity, SeasonalSpeed } from '../types/store';
import {
  detectBannerSeason,
  type BannerSeason,
  type BannerSeasonSetting,
} from '../utils/seasonalOverlay';

interface SeasonalBannerOverlayProps {
  explicitSeason?: BannerSeasonSetting | null;
  dataSeason?: string | null;
  src?: string | null;
  alt?: string | null;
  textHints?: Array<string | null | undefined>;
  compact?: boolean;
  scope?: 'banner' | 'viewport';
  density?: SeasonalDensity;
  speed?: SeasonalSpeed;
  className?: string;
}

interface PetalSpec {
  left: string;
  size: number;
  delay: string;
  duration: string;
  drift: string;
  rot: string;
  opacity: number;
}

interface DropletSpec {
  left: string;
  height: number;
  delay: string;
  duration: string;
  opacity: number;
}

interface SplashSpec {
  left: string;
  top: string;
  size: number;
  delay: string;
  duration: string;
  opacity: number;
}

interface SnowSpec {
  left: string;
  size: number;
  delay: string;
  duration: string;
  drift: string;
  opacity: number;
}

interface FairyBulbSpec {
  left: string;
  top: string;
  color: string;
  delay: string;
  duration: string;
}

interface LanternSpec {
  left: string;
  width: number;
  height: number;
  delay: string;
  duration: string;
  drift: string;
  opacity: number;
}

interface CandleGlowSpec {
  left: string;
  top: string;
  size: number;
  delay: string;
  duration: string;
}

interface ConfettiSpec {
  left: string;
  width: number;
  height: number;
  color: string;
  delay: string;
  duration: string;
  drift: string;
  rot: string;
  opacity: number;
}

interface BurstSpec {
  left: string;
  top: string;
  size: number;
  delay: string;
  duration: string;
  opacity: number;
}

interface SparkleSpec {
  left: string;
  top: string;
  size: number;
  delay: string;
  duration: string;
  color: string;
  kind: 'star' | 'mote';
}

const THINGYAN_PETALS: PetalSpec[] = [
  { left: '6%', size: 9, delay: '0s', duration: '7.4s', drift: '18px', rot: '110deg', opacity: 0.74 },
  { left: '19%', size: 7, delay: '-2.1s', duration: '8.6s', drift: '-14px', rot: '-85deg', opacity: 0.62 },
  { left: '34%', size: 8, delay: '-4.2s', duration: '7.9s', drift: '16px', rot: '140deg', opacity: 0.7 },
  { left: '51%', size: 10, delay: '-1.3s', duration: '9.1s', drift: '-18px', rot: '95deg', opacity: 0.66 },
  { left: '68%', size: 7, delay: '-5.4s', duration: '8.2s', drift: '14px', rot: '-120deg', opacity: 0.62 },
  { left: '84%', size: 9, delay: '-3.0s', duration: '7.6s', drift: '-15px', rot: '130deg', opacity: 0.7 },
  { left: '94%', size: 7, delay: '-6.1s', duration: '8.9s', drift: '-10px', rot: '75deg', opacity: 0.56 },
  { left: '13%', size: 8, delay: '-3.7s', duration: '8.1s', drift: '12px', rot: '105deg', opacity: 0.65 },
  { left: '43%', size: 9, delay: '-2.7s', duration: '7.7s', drift: '-12px', rot: '-115deg', opacity: 0.68 },
  { left: '76%', size: 8, delay: '-4.9s', duration: '8.4s', drift: '15px', rot: '135deg', opacity: 0.64 },
];

const THINGYAN_DROPLETS: DropletSpec[] = [
  { left: '11%', height: 10, delay: '-0.8s', duration: '3.6s', opacity: 0.52 },
  { left: '28%', height: 8, delay: '-2.3s', duration: '4.1s', opacity: 0.44 },
  { left: '45%', height: 11, delay: '-1.5s', duration: '3.9s', opacity: 0.5 },
  { left: '62%', height: 9, delay: '-3.1s', duration: '4.3s', opacity: 0.42 },
  { left: '78%', height: 10, delay: '-0.4s', duration: '3.7s', opacity: 0.52 },
  { left: '91%', height: 8, delay: '-2.7s', duration: '4.2s', opacity: 0.4 },
  { left: '21%', height: 9, delay: '-1.9s', duration: '3.8s', opacity: 0.46 },
  { left: '54%', height: 11, delay: '-2.9s', duration: '4.0s', opacity: 0.48 },
  { left: '85%', height: 9, delay: '-1.2s', duration: '3.5s', opacity: 0.45 },
];

const THINGYAN_SPLASHES: SplashSpec[] = [
  { left: '15%', top: '76%', size: 18, delay: '-0.5s', duration: '3.4s', opacity: 0.56 },
  { left: '43%', top: '82%', size: 22, delay: '-1.9s', duration: '4.0s', opacity: 0.48 },
  { left: '75%', top: '74%', size: 16, delay: '-1.1s', duration: '3.7s', opacity: 0.54 },
  { left: '88%', top: '60%', size: 14, delay: '-2.6s', duration: '4.2s', opacity: 0.44 },
  { left: '29%', top: '66%', size: 17, delay: '-2.2s', duration: '3.8s', opacity: 0.5 },
  { left: '61%', top: '70%', size: 19, delay: '-0.9s', duration: '3.6s', opacity: 0.5 },
];

const CHRISTMAS_SNOW: SnowSpec[] = [
  { left: '6%', size: 4, delay: '0s', duration: '8.2s', drift: '12px', opacity: 0.72 },
  { left: '15%', size: 3, delay: '-3.1s', duration: '9.6s', drift: '-10px', opacity: 0.56 },
  { left: '26%', size: 5, delay: '-1.6s', duration: '7.8s', drift: '14px', opacity: 0.74 },
  { left: '37%', size: 3.5, delay: '-5.2s', duration: '9.2s', drift: '-12px', opacity: 0.58 },
  { left: '49%', size: 4.5, delay: '-2.4s', duration: '8.5s', drift: '10px', opacity: 0.68 },
  { left: '60%', size: 3, delay: '-6.3s', duration: '10.1s', drift: '-14px', opacity: 0.52 },
  { left: '72%', size: 5, delay: '-0.9s', duration: '8.0s', drift: '11px', opacity: 0.72 },
  { left: '83%', size: 3.5, delay: '-4.4s', duration: '9.4s', drift: '-9px', opacity: 0.6 },
  { left: '93%', size: 4, delay: '-2.9s', duration: '8.8s', drift: '-12px', opacity: 0.64 },
  { left: '21%', size: 4, delay: '-4.0s', duration: '8.7s', drift: '9px', opacity: 0.62 },
  { left: '43%', size: 3.5, delay: '-1.1s', duration: '9.0s', drift: '-11px', opacity: 0.58 },
  { left: '66%', size: 4.5, delay: '-3.6s', duration: '8.3s', drift: '13px', opacity: 0.66 },
  { left: '88%', size: 3.5, delay: '-5.5s', duration: '9.3s', drift: '-10px', opacity: 0.56 },
];

const CHRISTMAS_FAIRY_LIGHTS: FairyBulbSpec[] = [
  { left: '7%', top: '7px', color: '#FDE68A', delay: '0s', duration: '3.6s' },
  { left: '20%', top: '11px', color: '#FED7AA', delay: '-1.2s', duration: '4.2s' },
  { left: '34%', top: '8px', color: '#E2E8F0', delay: '-2.4s', duration: '3.9s' },
  { left: '49%', top: '12px', color: '#FDE68A', delay: '-0.7s', duration: '4.5s' },
  { left: '64%', top: '8px', color: '#FECACA', delay: '-1.9s', duration: '4.1s' },
  { left: '79%', top: '11px', color: '#FDE68A', delay: '-2.9s', duration: '3.8s' },
  { left: '92%', top: '7px', color: '#E2E8F0', delay: '-1.1s', duration: '4.4s' },
];

const CHRISTMAS_STARS: SparkleSpec[] = [
  { left: '14%', top: '26%', size: 9, delay: '-0.4s', duration: '3.8s', color: '#FEF3C7', kind: 'star' },
  { left: '41%', top: '34%', size: 8, delay: '-2.1s', duration: '4.4s', color: '#E0F2FE', kind: 'star' },
  { left: '68%', top: '24%', size: 10, delay: '-1.2s', duration: '4.0s', color: '#FEF3C7', kind: 'star' },
  { left: '86%', top: '42%', size: 8, delay: '-2.8s', duration: '4.6s', color: '#E0F2FE', kind: 'star' },
  { left: '27%', top: '58%', size: 8, delay: '-1.7s', duration: '4.1s', color: '#FEF3C7', kind: 'star' },
  { left: '55%', top: '66%', size: 9, delay: '-0.8s', duration: '3.9s', color: '#E0F2FE', kind: 'star' },
];

const THADINGYUT_LANTERNS: LanternSpec[] = [
  { left: '9%', width: 12, height: 15, delay: '0s', duration: '8.6s', drift: '14px', opacity: 0.82 },
  { left: '24%', width: 9, height: 12, delay: '-3.1s', duration: '9.8s', drift: '-10px', opacity: 0.7 },
  { left: '42%', width: 13, height: 16, delay: '-1.7s', duration: '8.9s', drift: '12px', opacity: 0.84 },
  { left: '61%', width: 10, height: 13, delay: '-5.2s', duration: '10.2s', drift: '-14px', opacity: 0.74 },
  { left: '77%', width: 12, height: 15, delay: '-2.4s', duration: '9.1s', drift: '10px', opacity: 0.8 },
  { left: '91%', width: 9, height: 11, delay: '-4.4s', duration: '9.6s', drift: '-9px', opacity: 0.66 },
  { left: '16%', width: 10, height: 13, delay: '-6.0s', duration: '9.4s', drift: '11px', opacity: 0.72 },
  { left: '52%', width: 11, height: 14, delay: '-3.9s', duration: '8.8s', drift: '-12px', opacity: 0.76 },
  { left: '84%', width: 10, height: 13, delay: '-1.1s', duration: '9.3s', drift: '9px', opacity: 0.74 },
];

const THADINGYUT_CANDLES: CandleGlowSpec[] = [
  { left: '16%', top: '78%', size: 32, delay: '0s', duration: '3.8s' },
  { left: '48%', top: '84%', size: 38, delay: '-1.5s', duration: '4.3s' },
  { left: '81%', top: '76%', size: 30, delay: '-2.4s', duration: '3.9s' },
  { left: '32%', top: '62%', size: 28, delay: '-0.9s', duration: '4.1s' },
  { left: '67%', top: '68%', size: 34, delay: '-2.0s', duration: '4.0s' },
];

const NEWYEAR_CONFETTI: ConfettiSpec[] = [
  { left: '8%', width: 5, height: 8, color: '#FDE68A', delay: '0s', duration: '7.2s', drift: '16px', rot: '160deg', opacity: 0.8 },
  { left: '20%', width: 4, height: 7, color: '#C7D2FE', delay: '-2.2s', duration: '8.1s', drift: '-14px', rot: '-140deg', opacity: 0.74 },
  { left: '35%', width: 5, height: 8, color: '#FBCFE8', delay: '-4.1s', duration: '7.6s', drift: '14px', rot: '190deg', opacity: 0.76 },
  { left: '51%', width: 4, height: 8, color: '#FDE68A', delay: '-1.1s', duration: '8.4s', drift: '-16px', rot: '145deg', opacity: 0.78 },
  { left: '66%', width: 5, height: 7, color: '#BAE6FD', delay: '-3.4s', duration: '7.8s', drift: '12px', rot: '-170deg', opacity: 0.74 },
  { left: '81%', width: 4, height: 8, color: '#FDE68A', delay: '-5.0s', duration: '7.4s', drift: '-12px', rot: '155deg', opacity: 0.8 },
  { left: '93%', width: 5, height: 7, color: '#DDD6FE', delay: '-2.6s', duration: '8.6s', drift: '-10px', rot: '-130deg', opacity: 0.7 },
  { left: '14%', width: 4, height: 7, color: '#FDE68A', delay: '-3.8s', duration: '7.9s', drift: '13px', rot: '175deg', opacity: 0.74 },
  { left: '43%', width: 5, height: 8, color: '#BAE6FD', delay: '-1.6s', duration: '7.5s', drift: '-15px', rot: '-165deg', opacity: 0.74 },
  { left: '73%', width: 4, height: 8, color: '#FBCFE8', delay: '-4.5s', duration: '8.0s', drift: '11px', rot: '150deg', opacity: 0.76 },
];

const NEWYEAR_BURSTS: BurstSpec[] = [
  { left: '19%', top: '26%', size: 28, delay: '-0.4s', duration: '3.6s', opacity: 0.56 },
  { left: '64%', top: '22%', size: 32, delay: '-2.0s', duration: '4.1s', opacity: 0.58 },
  { left: '84%', top: '58%', size: 26, delay: '-1.2s', duration: '3.8s', opacity: 0.5 },
  { left: '37%', top: '62%', size: 30, delay: '-2.7s', duration: '3.9s', opacity: 0.52 },
  { left: '78%', top: '28%', size: 28, delay: '-0.9s', duration: '4.0s', opacity: 0.52 },
];

const NEWYEAR_SPARKLES: SparkleSpec[] = [
  { left: '10%', top: '24%', size: 11, delay: '0s', duration: '4.0s', color: '#FEF3C7', kind: 'star' },
  { left: '23%', top: '64%', size: 7, delay: '-1.4s', duration: '4.8s', color: '#FDE68A', kind: 'mote' },
  { left: '36%', top: '18%', size: 10, delay: '-2.6s', duration: '4.4s', color: '#E0E7FF', kind: 'star' },
  { left: '48%', top: '72%', size: 6, delay: '-0.8s', duration: '5.1s', color: '#FEF3C7', kind: 'mote' },
  { left: '61%', top: '22%', size: 12, delay: '-3.1s', duration: '4.2s', color: '#FDE68A', kind: 'star' },
  { left: '74%', top: '58%', size: 7, delay: '-1.9s', duration: '4.6s', color: '#E0E7FF', kind: 'mote' },
  { left: '84%', top: '20%', size: 10, delay: '-0.5s', duration: '3.9s', color: '#FEF3C7', kind: 'star' },
  { left: '92%', top: '66%', size: 8, delay: '-2.2s', duration: '4.7s', color: '#FDE68A', kind: 'star' },
  { left: '17%', top: '44%', size: 9, delay: '-2.9s', duration: '4.3s', color: '#FDE68A', kind: 'star' },
  { left: '69%', top: '40%', size: 10, delay: '-1.1s', duration: '4.1s', color: '#FEF3C7', kind: 'star' },
];

function pickByDensity<T>(
  list: T[],
  density: SeasonalDensity,
  compact: boolean,
): T[] {
  const ratio =
    density === 'low' ? (compact ? 0.4 : 0.45) : density === 'high' ? 1 : compact ? 0.55 : 0.72;
  const count = Math.max(1, Math.round(list.length * ratio));
  return list.slice(0, count);
}

/**
 * Lightweight, non-intrusive seasonal overlay layer for banners, optional custom showcase cards,
 * and storefront background particles. Supports Density (Low/Med/High) and Speed (Slow/Normal/Fast),
 * renders one isolated occasion at a time, and enforces pointer-events: none everywhere.
 */
export function SeasonalBannerOverlay({
  explicitSeason,
  dataSeason,
  src,
  alt,
  textHints,
  compact = false,
  scope = 'banner',
  density = 'medium',
  speed = 'normal',
  className = '',
}: SeasonalBannerOverlayProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [domDetected, setDomDetected] = useState<{
    attrSeason?: string | null;
    imgSrc?: string | null;
    imgAlt?: string | null;
  }>({});

  useEffect(() => {
    if (scope === 'viewport' || (explicitSeason && explicitSeason !== 'auto')) return;
    const parent = hostRef.current?.parentElement;
    if (!parent) return;
    const parentAttr =
      parent.getAttribute('data-season') || parent.getAttribute('data-theme');
    const imgEl = parent.querySelector('img');
    const next = {
      attrSeason: parentAttr,
      imgSrc: imgEl?.getAttribute('src') || null,
      imgAlt: imgEl?.getAttribute('alt') || null,
    };
    setDomDetected((prev) =>
      prev.attrSeason === next.attrSeason &&
      prev.imgSrc === next.imgSrc &&
      prev.imgAlt === next.imgAlt
        ? prev
        : next,
    );
  }, [explicitSeason, dataSeason, src, alt, scope]);

  const season: BannerSeason = useMemo(() => {
    if (explicitSeason && explicitSeason !== 'auto') {
      return detectBannerSeason({ explicitSeason });
    }
    return detectBannerSeason({
      explicitSeason,
      dataSeason: dataSeason ?? domDetected.attrSeason,
      src: src ?? domDetected.imgSrc,
      alt: alt ?? domDetected.imgAlt,
      textHints,
    });
  }, [explicitSeason, dataSeason, domDetected, src, alt, textHints]);

  const isMobile =
    typeof window !== 'undefined' &&
    (window.innerWidth < 640 || window.matchMedia?.('(pointer: coarse)').matches);
  const effectiveCompact = compact || isMobile;

  const petals = pickByDensity(THINGYAN_PETALS, density, effectiveCompact);
  const droplets = pickByDensity(THINGYAN_DROPLETS, density, effectiveCompact);
  const splashes = pickByDensity(THINGYAN_SPLASHES, density, effectiveCompact);
  const snowflakes = pickByDensity(CHRISTMAS_SNOW, density, effectiveCompact);
  const fairyLights = effectiveCompact
    ? CHRISTMAS_FAIRY_LIGHTS.filter((_, i) => i % 2 === 0)
    : CHRISTMAS_FAIRY_LIGHTS;
  const christmasStars = pickByDensity(CHRISTMAS_STARS, density, effectiveCompact);
  const lanterns = pickByDensity(THADINGYUT_LANTERNS, density, effectiveCompact);
  const candles = pickByDensity(THADINGYUT_CANDLES, density, effectiveCompact);
  const confetti = pickByDensity(NEWYEAR_CONFETTI, density, effectiveCompact);
  const bursts = pickByDensity(NEWYEAR_BURSTS, density, effectiveCompact);
  const sparkles = pickByDensity(NEWYEAR_SPARKLES, density, effectiveCompact);

  const scopeScale = scope === 'viewport' ? 1.55 : 1;
  const speedScale = speed === 'slow' ? 1.45 : speed === 'fast' ? 0.65 : 1;
  const scaleDuration = (raw: string, applyScope = true) =>
    `${(parseFloat(raw) * (applyScope ? scopeScale : 1) * speedScale).toFixed(1)}s`;

  if (season === 'none') {
    return null;
  }

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      data-season={season}
      className={`yy-seasonal-overlay ${
        scope === 'viewport' ? 'yy-seasonal-overlay--viewport' : ''
      } yy-seasonal-overlay--${season} ${className}`}
    >
      {season === 'thingyan' && (
        <>
          <div className="yy-seasonal-tint yy-seasonal-tint--thingyan" />
          {petals.map((petal, idx) => (
            <span
              key={`petal-${idx}`}
              className="yy-seasonal-petal"
              style={
                {
                  left: petal.left,
                  width: `${petal.size}px`,
                  height: `${Math.round(petal.size * 0.72)}px`,
                  animationDelay: petal.delay,
                  animationDuration: scaleDuration(petal.duration),
                  '--yy-drift': petal.drift,
                  '--yy-rot': petal.rot,
                  '--yy-op': petal.opacity,
                } as React.CSSProperties
              }
            />
          ))}
          {droplets.map((drop, idx) => (
            <span
              key={`drop-${idx}`}
              className="yy-seasonal-droplet"
              style={
                {
                  left: drop.left,
                  height: `${drop.height}px`,
                  animationDelay: drop.delay,
                  animationDuration: scaleDuration(drop.duration),
                  '--yy-op': drop.opacity,
                } as React.CSSProperties
              }
            />
          ))}
          {splashes.map((sp, idx) => (
            <span
              key={`splash-${idx}`}
              className="yy-seasonal-splash"
              style={
                {
                  left: sp.left,
                  top: sp.top,
                  width: `${sp.size}px`,
                  height: `${Math.round(sp.size * 0.55)}px`,
                  animationDelay: sp.delay,
                  animationDuration: scaleDuration(sp.duration, false),
                  '--yy-op': sp.opacity,
                } as React.CSSProperties
              }
            />
          ))}
        </>
      )}

      {season === 'christmas' && (
        <>
          <div className="yy-seasonal-tint yy-seasonal-tint--christmas" />
          {scope !== 'viewport' && (
            <>
              <svg
                className="yy-seasonal-wire"
                viewBox="0 0 400 22"
                preserveAspectRatio="none"
              >
                <path
                  d="M0,4 Q100,18 200,7 T400,6"
                  fill="none"
                  stroke="rgba(226, 232, 240, 0.28)"
                  strokeWidth="1"
                />
              </svg>
              {fairyLights.map((bulb, idx) => (
                <span
                  key={`bulb-${idx}`}
                  className="yy-seasonal-bulb"
                  style={
                    {
                      left: bulb.left,
                      top: bulb.top,
                      backgroundColor: bulb.color,
                      boxShadow: `0 0 8px 1px ${bulb.color}80`,
                      animationDelay: bulb.delay,
                      animationDuration: scaleDuration(bulb.duration, false),
                    } as React.CSSProperties
                  }
                />
              ))}
            </>
          )}
          {christmasStars.map((st, idx) => (
            <svg
              key={`xmas-star-${idx}`}
              viewBox="0 0 24 24"
              className="yy-seasonal-sparkle"
              style={
                {
                  left: st.left,
                  top: st.top,
                  width: `${st.size}px`,
                  height: `${st.size}px`,
                  color: st.color,
                  animationDelay: st.delay,
                  animationDuration: scaleDuration(st.duration, false),
                } as React.CSSProperties
              }
            >
              <path
                fill="currentColor"
                d="M12 1.5 L14.1 9.9 L22.5 12 L14.1 14.1 L12 22.5 L9.9 14.1 L1.5 12 L9.9 9.9 Z"
              />
            </svg>
          ))}
          {snowflakes.map((flake, idx) => (
            <span
              key={`snow-${idx}`}
              className="yy-seasonal-snow"
              style={
                {
                  left: flake.left,
                  width: `${flake.size}px`,
                  height: `${flake.size}px`,
                  animationDelay: flake.delay,
                  animationDuration: scaleDuration(flake.duration),
                  '--yy-drift': flake.drift,
                  '--yy-op': flake.opacity,
                } as React.CSSProperties
              }
            />
          ))}
        </>
      )}

      {season === 'thadingyut' && (
        <>
          <div className="yy-seasonal-tint yy-seasonal-tint--thadingyut" />
          {candles.map((candle, idx) => (
            <span
              key={`candle-${idx}`}
              className="yy-seasonal-candle-glow"
              style={
                {
                  left: candle.left,
                  top: candle.top,
                  width: `${candle.size}px`,
                  height: `${candle.size}px`,
                  animationDelay: candle.delay,
                  animationDuration: scaleDuration(candle.duration, false),
                } as React.CSSProperties
              }
            />
          ))}
          {lanterns.map((lantern, idx) => (
            <span
              key={`lantern-${idx}`}
              className="yy-seasonal-lantern"
              style={
                {
                  left: lantern.left,
                  width: `${lantern.width}px`,
                  height: `${lantern.height}px`,
                  animationDelay: lantern.delay,
                  animationDuration: scaleDuration(lantern.duration),
                  '--yy-drift': lantern.drift,
                  '--yy-op': lantern.opacity,
                } as React.CSSProperties
              }
            >
              <span className="yy-seasonal-lantern-body" />
            </span>
          ))}
        </>
      )}

      {season === 'newyear' && (
        <>
          <div className="yy-seasonal-tint yy-seasonal-tint--newyear" />
          {bursts.map((burst, idx) => (
            <span
              key={`burst-${idx}`}
              className="yy-seasonal-burst"
              style={
                {
                  left: burst.left,
                  top: burst.top,
                  width: `${burst.size}px`,
                  height: `${burst.size}px`,
                  animationDelay: burst.delay,
                  animationDuration: scaleDuration(burst.duration, false),
                  '--yy-op': burst.opacity,
                } as React.CSSProperties
              }
            />
          ))}
          {confetti.map((piece, idx) => (
            <span
              key={`confetti-${idx}`}
              className="yy-seasonal-confetti"
              style={
                {
                  left: piece.left,
                  width: `${piece.width}px`,
                  height: `${piece.height}px`,
                  backgroundColor: piece.color,
                  animationDelay: piece.delay,
                  animationDuration: scaleDuration(piece.duration),
                  '--yy-drift': piece.drift,
                  '--yy-rot': piece.rot,
                  '--yy-op': piece.opacity,
                } as React.CSSProperties
              }
            />
          ))}
          {sparkles.map((sp, idx) =>
            sp.kind === 'star' ? (
              <svg
                key={`sparkle-${idx}`}
                viewBox="0 0 24 24"
                className="yy-seasonal-sparkle"
                style={
                  {
                    left: sp.left,
                    top: sp.top,
                    width: `${sp.size}px`,
                    height: `${sp.size}px`,
                    color: sp.color,
                    animationDelay: sp.delay,
                    animationDuration: scaleDuration(sp.duration, false),
                  } as React.CSSProperties
                }
              >
                <path
                  fill="currentColor"
                  d="M12 1.5 L14.1 9.9 L22.5 12 L14.1 14.1 L12 22.5 L9.9 14.1 L1.5 12 L9.9 9.9 Z"
                />
              </svg>
            ) : (
              <span
                key={`mote-${idx}`}
                className="yy-seasonal-mote"
                style={
                  {
                    left: sp.left,
                    top: sp.top,
                    width: `${sp.size}px`,
                    height: `${sp.size}px`,
                    backgroundColor: sp.color,
                    animationDelay: sp.delay,
                    animationDuration: scaleDuration(sp.duration, false),
                  } as React.CSSProperties
                }
              />
            ),
          )}
        </>
      )}
    </div>
  );
}
