import { useEffect, useMemo, useRef, useState } from 'react';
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
  { left: '8%', size: 9, delay: '0s', duration: '7.4s', drift: '18px', rot: '110deg', opacity: 0.72 },
  { left: '22%', size: 7, delay: '-2.1s', duration: '8.6s', drift: '-14px', rot: '-85deg', opacity: 0.6 },
  { left: '38%', size: 8, delay: '-4.2s', duration: '7.9s', drift: '16px', rot: '140deg', opacity: 0.68 },
  { left: '54%', size: 10, delay: '-1.3s', duration: '9.1s', drift: '-18px', rot: '95deg', opacity: 0.64 },
  { left: '71%', size: 7, delay: '-5.4s', duration: '8.2s', drift: '14px', rot: '-120deg', opacity: 0.6 },
  { left: '86%', size: 9, delay: '-3.0s', duration: '7.6s', drift: '-15px', rot: '130deg', opacity: 0.68 },
  { left: '94%', size: 7, delay: '-6.1s', duration: '8.9s', drift: '-10px', rot: '75deg', opacity: 0.54 },
];

const THINGYAN_DROPLETS: DropletSpec[] = [
  { left: '14%', height: 10, delay: '-0.8s', duration: '3.6s', opacity: 0.5 },
  { left: '31%', height: 8, delay: '-2.3s', duration: '4.1s', opacity: 0.42 },
  { left: '47%', height: 11, delay: '-1.5s', duration: '3.9s', opacity: 0.48 },
  { left: '63%', height: 9, delay: '-3.1s', duration: '4.3s', opacity: 0.4 },
  { left: '79%', height: 10, delay: '-0.4s', duration: '3.7s', opacity: 0.5 },
  { left: '91%', height: 8, delay: '-2.7s', duration: '4.2s', opacity: 0.38 },
];

const THINGYAN_SPLASHES: SplashSpec[] = [
  { left: '16%', top: '76%', size: 18, delay: '-0.5s', duration: '3.4s', opacity: 0.54 },
  { left: '44%', top: '82%', size: 22, delay: '-1.9s', duration: '4.0s', opacity: 0.46 },
  { left: '76%', top: '74%', size: 16, delay: '-1.1s', duration: '3.7s', opacity: 0.52 },
  { left: '88%', top: '60%', size: 14, delay: '-2.6s', duration: '4.2s', opacity: 0.42 },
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
];

const THADINGYUT_LANTERNS: LanternSpec[] = [
  { left: '10%', width: 12, height: 15, delay: '0s', duration: '8.6s', drift: '14px', opacity: 0.8 },
  { left: '25%', width: 9, height: 12, delay: '-3.1s', duration: '9.8s', drift: '-10px', opacity: 0.68 },
  { left: '43%', width: 13, height: 16, delay: '-1.7s', duration: '8.9s', drift: '12px', opacity: 0.82 },
  { left: '62%', width: 10, height: 13, delay: '-5.2s', duration: '10.2s', drift: '-14px', opacity: 0.72 },
  { left: '78%', width: 12, height: 15, delay: '-2.4s', duration: '9.1s', drift: '10px', opacity: 0.78 },
  { left: '91%', width: 9, height: 11, delay: '-4.4s', duration: '9.6s', drift: '-9px', opacity: 0.64 },
];

const THADINGYUT_CANDLES: CandleGlowSpec[] = [
  { left: '18%', top: '78%', size: 32, delay: '0s', duration: '3.8s' },
  { left: '49%', top: '84%', size: 38, delay: '-1.5s', duration: '4.3s' },
  { left: '82%', top: '76%', size: 30, delay: '-2.4s', duration: '3.9s' },
];

const NEWYEAR_CONFETTI: ConfettiSpec[] = [
  { left: '9%', width: 5, height: 8, color: '#FDE68A', delay: '0s', duration: '7.2s', drift: '16px', rot: '160deg', opacity: 0.78 },
  { left: '21%', width: 4, height: 7, color: '#C7D2FE', delay: '-2.2s', duration: '8.1s', drift: '-14px', rot: '-140deg', opacity: 0.72 },
  { left: '36%', width: 5, height: 8, color: '#FBCFE8', delay: '-4.1s', duration: '7.6s', drift: '14px', rot: '190deg', opacity: 0.74 },
  { left: '52%', width: 4, height: 8, color: '#FDE68A', delay: '-1.1s', duration: '8.4s', drift: '-16px', rot: '145deg', opacity: 0.76 },
  { left: '67%', width: 5, height: 7, color: '#BAE6FD', delay: '-3.4s', duration: '7.8s', drift: '12px', rot: '-170deg', opacity: 0.72 },
  { left: '82%', width: 4, height: 8, color: '#FDE68A', delay: '-5.0s', duration: '7.4s', drift: '-12px', rot: '155deg', opacity: 0.78 },
  { left: '93%', width: 5, height: 7, color: '#DDD6FE', delay: '-2.6s', duration: '8.6s', drift: '-10px', rot: '-130deg', opacity: 0.68 },
];

const NEWYEAR_BURSTS: BurstSpec[] = [
  { left: '19%', top: '26%', size: 28, delay: '-0.4s', duration: '3.6s', opacity: 0.52 },
  { left: '64%', top: '22%', size: 32, delay: '-2.0s', duration: '4.1s', opacity: 0.55 },
  { left: '84%', top: '58%', size: 26, delay: '-1.2s', duration: '3.8s', opacity: 0.48 },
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
];

/**
 * Lightweight, non-intrusive seasonal overlay layer for banners, custom showcase cards,
 * and optional storefront ambient presentation. Renders one isolated occasion at a time
 * and enforces pointer-events: none across all decorative elements.
 */
export function SeasonalBannerOverlay({
  explicitSeason,
  dataSeason,
  src,
  alt,
  textHints,
  compact = false,
  scope = 'banner',
  className = '',
}: SeasonalBannerOverlayProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [domDetected, setDomDetected] = useState<{
    attrSeason?: string | null;
    imgSrc?: string | null;
    imgAlt?: string | null;
  }>({});

  useEffect(() => {
    if (scope === 'viewport') return;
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

  const season: BannerSeason = useMemo(
    () =>
      detectBannerSeason({
        explicitSeason,
        dataSeason: dataSeason ?? domDetected.attrSeason,
        src: src ?? domDetected.imgSrc,
        alt: alt ?? domDetected.imgAlt,
        textHints,
      }),
    [explicitSeason, dataSeason, domDetected, src, alt, textHints],
  );

  const petals = compact ? THINGYAN_PETALS.slice(0, 4) : THINGYAN_PETALS;
  const droplets = compact ? THINGYAN_DROPLETS.slice(0, 3) : THINGYAN_DROPLETS;
  const splashes = compact ? THINGYAN_SPLASHES.slice(0, 2) : THINGYAN_SPLASHES;
  const snowflakes = compact ? CHRISTMAS_SNOW.slice(0, 5) : CHRISTMAS_SNOW;
  const fairyLights = compact
    ? CHRISTMAS_FAIRY_LIGHTS.filter((_, i) => i % 2 === 0)
    : CHRISTMAS_FAIRY_LIGHTS;
  const christmasStars = compact ? CHRISTMAS_STARS.slice(0, 2) : CHRISTMAS_STARS;
  const lanterns = compact ? THADINGYUT_LANTERNS.slice(0, 4) : THADINGYUT_LANTERNS;
  const candles = compact ? THADINGYUT_CANDLES.slice(0, 2) : THADINGYUT_CANDLES;
  const confetti = compact ? NEWYEAR_CONFETTI.slice(0, 4) : NEWYEAR_CONFETTI;
  const bursts = compact ? NEWYEAR_BURSTS.slice(0, 2) : NEWYEAR_BURSTS;
  const sparkles = compact ? NEWYEAR_SPARKLES.slice(0, 5) : NEWYEAR_SPARKLES;

  const durationScale = scope === 'viewport' ? 1.55 : 1;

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
                  animationDuration: `${(parseFloat(petal.duration) * durationScale).toFixed(1)}s`,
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
                  animationDuration: `${(parseFloat(drop.duration) * durationScale).toFixed(1)}s`,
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
                  animationDuration: sp.duration,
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
                      animationDuration: bulb.duration,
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
                  animationDuration: st.duration,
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
                  animationDuration: `${(parseFloat(flake.duration) * durationScale).toFixed(1)}s`,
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
                  animationDuration: candle.duration,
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
                  animationDuration: `${(parseFloat(lantern.duration) * durationScale).toFixed(1)}s`,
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
                  animationDuration: burst.duration,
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
                  animationDuration: `${(parseFloat(piece.duration) * durationScale).toFixed(1)}s`,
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
                    animationDuration: sp.duration,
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
                    animationDuration: sp.duration,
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
