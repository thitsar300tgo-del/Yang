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
  { left: '8%', size: 9, delay: '0s', duration: '7.4s', drift: '18px', rot: '110deg', opacity: 0.68 },
  { left: '22%', size: 7, delay: '-2.1s', duration: '8.6s', drift: '-14px', rot: '-85deg', opacity: 0.56 },
  { left: '38%', size: 8, delay: '-4.2s', duration: '7.9s', drift: '16px', rot: '140deg', opacity: 0.64 },
  { left: '54%', size: 10, delay: '-1.3s', duration: '9.1s', drift: '-18px', rot: '95deg', opacity: 0.62 },
  { left: '71%', size: 7, delay: '-5.4s', duration: '8.2s', drift: '14px', rot: '-120deg', opacity: 0.58 },
  { left: '86%', size: 9, delay: '-3.0s', duration: '7.6s', drift: '-15px', rot: '130deg', opacity: 0.66 },
  { left: '94%', size: 7, delay: '-6.1s', duration: '8.9s', drift: '-10px', rot: '75deg', opacity: 0.52 },
];

const THINGYAN_DROPLETS: DropletSpec[] = [
  { left: '14%', height: 10, delay: '-0.8s', duration: '3.6s', opacity: 0.45 },
  { left: '31%', height: 8, delay: '-2.3s', duration: '4.1s', opacity: 0.38 },
  { left: '47%', height: 11, delay: '-1.5s', duration: '3.9s', opacity: 0.44 },
  { left: '63%', height: 9, delay: '-3.1s', duration: '4.3s', opacity: 0.36 },
  { left: '79%', height: 10, delay: '-0.4s', duration: '3.7s', opacity: 0.46 },
  { left: '91%', height: 8, delay: '-2.7s', duration: '4.2s', opacity: 0.35 },
];

const CHRISTMAS_SNOW: SnowSpec[] = [
  { left: '6%', size: 4, delay: '0s', duration: '8.2s', drift: '12px', opacity: 0.68 },
  { left: '15%', size: 3, delay: '-3.1s', duration: '9.6s', drift: '-10px', opacity: 0.52 },
  { left: '26%', size: 5, delay: '-1.6s', duration: '7.8s', drift: '14px', opacity: 0.72 },
  { left: '37%', size: 3.5, delay: '-5.2s', duration: '9.2s', drift: '-12px', opacity: 0.56 },
  { left: '49%', size: 4.5, delay: '-2.4s', duration: '8.5s', drift: '10px', opacity: 0.65 },
  { left: '60%', size: 3, delay: '-6.3s', duration: '10.1s', drift: '-14px', opacity: 0.48 },
  { left: '72%', size: 5, delay: '-0.9s', duration: '8.0s', drift: '11px', opacity: 0.70 },
  { left: '83%', size: 3.5, delay: '-4.4s', duration: '9.4s', drift: '-9px', opacity: 0.58 },
  { left: '93%', size: 4, delay: '-2.9s', duration: '8.8s', drift: '-12px', opacity: 0.62 },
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
 * Lightweight, non-intrusive seasonal overlay layer for anime/promotional banners.
 * Renders only one matched season at a time (Thingyan, Christmas, or New Year),
 * preserves full anime image legibility, and respects prefers-reduced-motion.
 */
export function SeasonalBannerOverlay({
  explicitSeason,
  dataSeason,
  src,
  alt,
  textHints,
  compact = false,
  className = '',
}: SeasonalBannerOverlayProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [domDetected, setDomDetected] = useState<{
    attrSeason?: string | null;
    imgSrc?: string | null;
    imgAlt?: string | null;
  }>({});

  // Fallback DOM inspection from parent banner container when props aren't passed explicitly
  useEffect(() => {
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
  }, [explicitSeason, dataSeason, src, alt]);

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
  const snowflakes = compact ? CHRISTMAS_SNOW.slice(0, 5) : CHRISTMAS_SNOW;
  const fairyLights = compact
    ? CHRISTMAS_FAIRY_LIGHTS.filter((_, i) => i % 2 === 0)
    : CHRISTMAS_FAIRY_LIGHTS;
  const sparkles = compact ? NEWYEAR_SPARKLES.slice(0, 5) : NEWYEAR_SPARKLES;

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      data-season={season}
      className={`yy-seasonal-overlay ${
        season !== 'none' ? `yy-seasonal-overlay--${season}` : ''
      } ${className}`}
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
                  animationDuration: petal.duration,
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
                  animationDuration: drop.duration,
                  '--yy-op': drop.opacity,
                } as React.CSSProperties
              }
            />
          ))}
        </>
      )}

      {season === 'christmas' && (
        <>
          <div className="yy-seasonal-tint yy-seasonal-tint--christmas" />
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
                  animationDuration: flake.duration,
                  '--yy-drift': flake.drift,
                  '--yy-op': flake.opacity,
                } as React.CSSProperties
              }
            />
          ))}
        </>
      )}

      {season === 'newyear' && (
        <>
          <div className="yy-seasonal-tint yy-seasonal-tint--newyear" />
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
