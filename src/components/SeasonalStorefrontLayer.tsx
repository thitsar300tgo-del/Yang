import { useEffect, useState } from 'react';
import { Droplets, Flame, PartyPopper, Snowflake, Sparkles } from 'lucide-react';
import type {
  SeasonalDensity,
  SeasonalEffectType,
  SeasonalManagerSettings,
  SeasonalPreset,
  SeasonalSpeed,
} from '../types/store';
import { resolveActiveSeasonalPresentation } from '../utils/seasonalOverlay';
import { SeasonalBannerOverlay } from './SeasonalBannerOverlay';

interface SeasonalTopGarlandProps {
  effectType: SeasonalEffectType;
  speed?: SeasonalSpeed;
  scope?: 'viewport' | 'preview';
  className?: string;
}

const GARLAND_ACCENT_STOPS = [
  { left: '8%', dropTop: '11px', mobileHidden: false },
  { left: '22%', dropTop: '17px', mobileHidden: true },
  { left: '36%', dropTop: '13px', mobileHidden: false },
  { left: '50%', dropTop: '16px', mobileHidden: false },
  { left: '64%', dropTop: '12px', mobileHidden: false },
  { left: '78%', dropTop: '17px', mobileHidden: true },
  { left: '92%', dropTop: '11px', mobileHidden: false },
];

const GARLAND_BULB_STOPS = [
  { left: '4%', top: '7px', delay: '0s', duration: '3.2s' },
  { left: '15%', top: '15px', delay: '-0.8s', duration: '3.7s' },
  { left: '29%', top: '15px', delay: '-1.5s', duration: '3.4s' },
  { left: '43%', top: '10px', delay: '-2.1s', duration: '3.9s' },
  { left: '57%', top: '16px', delay: '-0.5s', duration: '3.5s' },
  { left: '71%', top: '11px', delay: '-1.8s', duration: '3.8s' },
  { left: '85%', top: '16px', delay: '-2.6s', duration: '3.3s' },
  { left: '96%', top: '8px', delay: '-1.1s', duration: '3.6s' },
];

function HollyPineClusterSvg() {
  return (
    <svg viewBox="0 0 28 20" className="w-6 h-4.5 drop-shadow-xs">
      <path
        d="M14 5 C9 2, 4 4, 2 9 C6 9, 9 11, 13 8 Z"
        fill="#15803d"
        opacity="0.92"
      />
      <path
        d="M14 5 C19 2, 24 4, 26 9 C22 9, 19 11, 15 8 Z"
        fill="#166534"
        opacity="0.92"
      />
      <path
        d="M14 6 L9 14 M14 6 L19 14 M14 6 L14 15"
        stroke="#22c55e"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.7"
      />
      <circle cx="12.2" cy="7.2" r="2" fill="#ef4444" />
      <circle cx="15.8" cy="7.2" r="2" fill="#dc2626" />
      <circle cx="14" cy="9.8" r="2" fill="#b91c1c" />
    </svg>
  );
}

function PadaukFlowerSvg() {
  return (
    <svg viewBox="0 0 26 24" className="w-5.5 h-5 drop-shadow-xs">
      <path
        d="M5 10 C3 6, 7 3, 11 7 Z"
        fill="#22c55e"
        opacity="0.78"
      />
      <path
        d="M21 10 C23 6, 19 3, 15 7 Z"
        fill="#16a34a"
        opacity="0.78"
      />
      <circle cx="13" cy="6.5" r="3" fill="#fde047" />
      <circle cx="17.2" cy="9.6" r="3" fill="#facc15" />
      <circle cx="15.6" cy="14.4" r="3" fill="#fde047" />
      <circle cx="10.4" cy="14.4" r="3" fill="#facc15" />
      <circle cx="8.8" cy="9.6" r="3" fill="#fde047" />
      <circle cx="13" cy="10.8" r="2" fill="#ca8a04" />
      <path
        d="M13 17 Q15.3 20.5 13 22.8 Q10.7 20.5 13 17 Z"
        fill="#7dd3fc"
        opacity="0.92"
      />
    </svg>
  );
}

function MiniLanternAccentSvg() {
  return (
    <svg viewBox="0 0 22 26" className="w-5 h-6 drop-shadow-[0_2px_6px_rgba(251,146,60,0.45)]">
      <line x1="11" y1="0" x2="11" y2="5" stroke="#b45309" strokeWidth="1.2" />
      <rect x="7" y="4.5" width="8" height="2" rx="1" fill="#78350f" />
      <rect x="5" y="6.2" width="12" height="12" rx="5.5" fill="url(#yyLanternGrad)" />
      <rect x="8" y="17.8" width="6" height="1.8" rx="0.8" fill="#78350f" />
      <line x1="11" y1="19.5" x2="11" y2="24" stroke="#f59e0b" strokeWidth="1.2" />
      <circle cx="11" cy="12" r="2.2" fill="#fffbeb" opacity="0.88" />
      <defs>
        <radialGradient id="yyLanternGrad" cx="50%" cy="55%" r="60%">
          <stop offset="0%" stopColor="#fef3c7" />
          <stop offset="55%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#ea580c" />
        </radialGradient>
      </defs>
    </svg>
  );
}

function BuntingFlagSvg({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 20 20" className="w-4.5 h-4.5 drop-shadow-xs">
      <polygon points="2,1 18,1 10,17" fill={color} opacity="0.92" />
      <circle cx="10" cy="6.5" r="1.4" fill="#ffffff" opacity="0.72" />
    </svg>
  );
}

/**
 * Lightweight top-edge hanging string lights and occasion-specific botanical/garland accents.
 * Strictly pointer-events: none so top navigation, search, ID lookup, and checkout are never blocked.
 */
export function SeasonalTopGarland({
  effectType,
  speed = 'normal',
  scope = 'viewport',
  className = '',
}: SeasonalTopGarlandProps) {
  if (effectType === 'none') return null;

  const speedScale = speed === 'slow' ? 1.45 : speed === 'fast' ? 0.65 : 1;
  const swayDuration = `${(4.4 * speedScale).toFixed(1)}s`;

  const wireStroke =
    effectType === 'christmas'
      ? 'rgba(21, 128, 61, 0.58)'
      : effectType === 'thingyan'
        ? 'rgba(56, 189, 248, 0.50)'
        : effectType === 'thadingyut'
          ? 'rgba(217, 119, 6, 0.58)'
          : 'rgba(245, 158, 11, 0.52)';

  const bulbPalette =
    effectType === 'christmas'
      ? ['#fde68a', '#bae6fd', '#fca5a5', '#bbf7d0']
      : effectType === 'thingyan'
        ? ['#7dd3fc', '#fde047', '#bae6fd', '#fef08a']
        : effectType === 'thadingyut'
          ? ['#fef3c7', '#fbbf24', '#fdba74', '#fde68a']
          : ['#fde68a', '#c7d2fe', '#fbcfe8', '#bae6fd'];

  const buntingPalette = ['#fde68a', '#c7d2fe', '#fbcfe8', '#bae6fd'];

  return (
    <div
      aria-hidden="true"
      data-garland-season={effectType}
      className={`pointer-events-none select-none overflow-hidden ${
        scope === 'viewport'
          ? 'fixed top-[52px] left-0 right-0 h-11 z-[23]'
          : 'absolute top-0 inset-x-0 h-11 z-20'
      } ${className}`}
      style={{ '--yy-sway-duration': swayDuration } as React.CSSProperties}
    >
      {/* Draped scalloped string wire */}
      <svg
        viewBox="0 0 1200 32"
        preserveAspectRatio="none"
        className="w-full h-7 block"
      >
        <path
          d="M0,4 Q150,24 300,6 Q450,24 600,6 Q750,24 900,6 Q1050,24 1200,4"
          fill="none"
          stroke={wireStroke}
          strokeWidth="1.8"
        />
      </svg>

      {/* String light bulbs / droplets / sparkles */}
      {GARLAND_BULB_STOPS.map((b, idx) => {
        const color = bulbPalette[idx % bulbPalette.length];
        const twinkleDur = `${(parseFloat(b.duration) * speedScale).toFixed(1)}s`;
        if (effectType === 'thingyan') {
          return (
            <span
              key={`garland-drop-${idx}`}
              className="yy-garland-sway absolute -translate-x-1/2"
              style={{ left: b.left, top: b.top }}
            >
              <span
                className="block w-1.5 h-2.5 rounded-full opacity-85"
                style={{
                  background: `linear-gradient(to bottom, #e0f2fe, ${color})`,
                  boxShadow: `0 0 6px ${color}80`,
                }}
              />
            </span>
          );
        }
        return (
          <span
            key={`garland-bulb-${idx}`}
            className="yy-seasonal-bulb"
            style={
              {
                left: b.left,
                top: b.top,
                width: '6px',
                height: '6px',
                backgroundColor: color,
                boxShadow: `0 0 9px 2px ${color}88`,
                animationDelay: b.delay,
                animationDuration: twinkleDur,
              } as React.CSSProperties
            }
          />
        );
      })}

      {/* Occasion-specific hanging botanical / lantern / bunting accents */}
      {GARLAND_ACCENT_STOPS.map((stop, idx) => (
        <div
          key={`garland-accent-${idx}`}
          className={`yy-garland-sway absolute -translate-x-1/2 ${
            stop.mobileHidden ? 'hidden sm:block' : 'block'
          }`}
          style={{ left: stop.left, top: stop.dropTop }}
        >
          {effectType === 'christmas' && <HollyPineClusterSvg />}
          {effectType === 'thingyan' && <PadaukFlowerSvg />}
          {effectType === 'thadingyut' && <MiniLanternAccentSvg />}
          {effectType === 'newyear' && (
            <BuntingFlagSvg color={buntingPalette[idx % buntingPalette.length]} />
          )}
        </div>
      ))}
    </div>
  );
}

interface SeasonalShowcaseCardProps {
  preset: SeasonalPreset;
  density?: SeasonalDensity;
  speed?: SeasonalSpeed;
  showTopGarland?: boolean;
  showAmbientOverlay?: boolean;
  previewMode?: boolean;
  className?: string;
}

const EFFECT_STYLES: Record<
  SeasonalEffectType,
  {
    surface: string;
    border: string;
    titleColor: string;
    subColor: string;
    badgeBg: string;
    badgeText: string;
    frameBorder: string;
    defaultLabel: string;
  }
> = {
  christmas: {
    surface: 'from-[#0f172a] via-[#1e293b] to-[#0f172a]',
    border: 'border-sky-300/40',
    titleColor: 'text-white',
    subColor: 'text-sky-100/90',
    badgeBg: 'bg-sky-400/20',
    badgeText: 'text-sky-200',
    frameBorder: 'border-sky-300/40',
    defaultLabel: 'Christmas Season',
  },
  thingyan: {
    surface: 'from-[#fefce8] via-[#ecfeff] to-[#fef3c7]/80',
    border: 'border-amber-200/90',
    titleColor: 'text-amber-950',
    subColor: 'text-sky-900/85',
    badgeBg: 'bg-amber-100/90',
    badgeText: 'text-amber-900',
    frameBorder: 'border-amber-200',
    defaultLabel: 'Thingyan Festival',
  },
  thadingyut: {
    surface: 'from-[#291709] via-[#451a03] to-[#1c1008]',
    border: 'border-amber-400/35',
    titleColor: 'text-amber-50',
    subColor: 'text-amber-200/90',
    badgeBg: 'bg-amber-500/20',
    badgeText: 'text-amber-200',
    frameBorder: 'border-amber-400/40',
    defaultLabel: 'Thadingyut Festival',
  },
  newyear: {
    surface: 'from-[#1e1b4b] via-[#312e81] to-[#1e1b4b]',
    border: 'border-indigo-300/40',
    titleColor: 'text-white',
    subColor: 'text-indigo-100/90',
    badgeBg: 'bg-amber-300/20',
    badgeText: 'text-amber-200',
    frameBorder: 'border-indigo-300/40',
    defaultLabel: 'New Year Celebration',
  },
  none: {
    surface: 'from-[#fffaf0] via-[#ffffff] to-[#fef3c7]/50',
    border: 'border-[var(--border-soft)]',
    titleColor: 'text-[#292012]',
    subColor: 'text-[#786446]',
    badgeBg: 'bg-[#fef3c7]',
    badgeText: 'text-[#b45309]',
    frameBorder: 'border-[var(--border-strong)]',
    defaultLabel: 'Featured Theme',
  },
};

function OccasionIcon({
  effectType,
  className = 'w-4 h-4',
}: {
  effectType: SeasonalEffectType;
  className?: string;
}) {
  switch (effectType) {
    case 'christmas':
      return <Snowflake className={className} />;
    case 'thingyan':
      return <Droplets className={className} />;
    case 'thadingyut':
      return <Flame className={className} />;
    case 'newyear':
      return <PartyPopper className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

/**
 * Optional custom seasonal image showcase card (only rendered on storefront when explicitly enabled
 * and an image is configured). Smoothly layers top garland + matching particles over the custom image.
 */
export function SeasonalShowcaseCard({
  preset,
  density = 'medium',
  speed = 'normal',
  showTopGarland = true,
  showAmbientOverlay = true,
  previewMode = false,
  className = '',
}: SeasonalShowcaseCardProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [preset.imageUrl]);

  const palette = EFFECT_STYLES[preset.effectType] || EFFECT_STYLES.none;
  const hasImage = Boolean(preset.imageUrl && !imgFailed);

  return (
    <section
      aria-label={`${preset.name} seasonal decoration`}
      data-season={preset.effectType}
      className={`yy-seasonal-card-enter yy-seasonal-aura--${preset.effectType} relative overflow-hidden rounded-2xl bg-gradient-to-br ${palette.surface} border ${palette.border} ${className}`}
    >
      {showTopGarland && preset.effectType !== 'none' && (
        <SeasonalTopGarland
          effectType={preset.effectType}
          speed={speed}
          scope="preview"
        />
      )}

      {showAmbientOverlay && preset.effectType !== 'none' && (
        <SeasonalBannerOverlay
          explicitSeason={preset.effectType}
          dataSeason={preset.effectType}
          density={density}
          speed={speed}
          compact={previewMode}
        />
      )}

      <div
        className={`relative z-10 px-3.5 pb-3.5 md:px-4 md:pb-4 ${
          showTopGarland && preset.effectType !== 'none' ? 'pt-9' : 'pt-3.5'
        } flex items-center justify-between gap-3.5 pointer-events-none select-none`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div
            className={`inline-flex max-w-full items-center gap-1.5 px-2.5 py-0.5 rounded-md ${palette.badgeBg} ${palette.badgeText} text-[10px] font-extrabold tracking-wide uppercase`}
          >
            <OccasionIcon effectType={preset.effectType} className="w-3 h-3 shrink-0" />
            <span className="truncate">{preset.name || palette.defaultLabel}</span>
          </div>

          <h2 className={`text-sm md:text-base font-extrabold leading-snug ${palette.titleColor}`}>
            {preset.name}
          </h2>

          {preset.subtitle && (
            <p className={`text-[11px] md:text-xs leading-relaxed ${palette.subColor} line-clamp-2`}>
              {preset.subtitle}
            </p>
          )}
        </div>

        {hasImage && (
          <div
            className={`yy-seasonal-image-float relative w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden border ${palette.frameBorder} bg-white/80 shrink-0 shadow-sm flex items-center justify-center`}
          >
            <img
              src={preset.imageUrl}
              alt={preset.name}
              loading="lazy"
              decoding="async"
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Lightweight storefront preview stage for Admin Seasonal FX (renders top-edge hanging lights/garland
 * + background particles by default, without any large card/thumbnail unless optional custom image is enabled).
 */
export function SeasonalPreviewStage({
  preset,
  density,
  speed,
  showTopGarland,
  showAmbientOverlay,
  showCustomImage,
}: {
  preset: SeasonalPreset;
  density: SeasonalDensity;
  speed: SeasonalSpeed;
  showTopGarland: boolean;
  showAmbientOverlay: boolean;
  showCustomImage: boolean;
}) {
  if (showCustomImage && preset.imageUrl) {
    return (
      <SeasonalShowcaseCard
        key={`preview-img-${preset.id}-${preset.effectType}-${density}-${speed}-${preset.imageUrl}`}
        preset={preset}
        density={density}
        speed={speed}
        showTopGarland={showTopGarland}
        showAmbientOverlay={showAmbientOverlay}
        previewMode
      />
    );
  }

  const palette = EFFECT_STYLES[preset.effectType] || EFFECT_STYLES.none;

  return (
    <div
      data-season={preset.effectType}
      className={`relative overflow-hidden rounded-2xl border ${palette.border} bg-gradient-to-br ${palette.surface} min-h-[156px] select-none pointer-events-none`}
    >
      {/* Top-Edge Hanging String Lights & Garland Accents */}
      {showTopGarland && preset.effectType !== 'none' && (
        <SeasonalTopGarland
          effectType={preset.effectType}
          speed={speed}
          scope="preview"
        />
      )}

      {/* Matching Background Particles */}
      {showAmbientOverlay && preset.effectType !== 'none' && (
        <SeasonalBannerOverlay
          explicitSeason={preset.effectType}
          dataSeason={preset.effectType}
          density={density}
          speed={speed}
          compact={false}
        />
      )}

      {/* Clean Storefront Simulation Content (Zero large card/thumbnail image) */}
      <div className="relative z-10 px-4 pt-10 pb-4 flex items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div
            className={`inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider ${palette.badgeText}`}
          >
            <OccasionIcon effectType={preset.effectType} className="w-3.5 h-3.5" />
            <span>{preset.name} Preview</span>
          </div>
          <div className={`text-sm font-extrabold ${palette.titleColor}`}>
            Yan Yan Gaming Shop · Storefront Top Stage
          </div>
          <div className={`text-[11px] ${palette.subColor}`}>
            Top Garland: {showTopGarland ? 'On' : 'Off'} · Particles:{' '}
            {showAmbientOverlay ? `${density} / ${speed}` : 'Off'}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SeasonalHeroShowcase({
  seasonalManager,
}: {
  seasonalManager?: SeasonalManagerSettings;
}) {
  const resolved = resolveActiveSeasonalPresentation(seasonalManager);
  // Hidden by default unless custom image showcase is explicitly enabled AND an image is set
  if (
    !resolved.showHeroShowcase ||
    !resolved.isActive ||
    !resolved.activePreset ||
    !resolved.activePreset.imageUrl
  ) {
    return null;
  }

  return (
    <SeasonalShowcaseCard
      key={`${resolved.activePreset.id}-${resolved.activePreset.effectType}-${resolved.density}-${resolved.speed}-${resolved.activePreset.imageUrl}`}
      preset={resolved.activePreset}
      density={resolved.density}
      speed={resolved.speed}
      showTopGarland={false}
      showAmbientOverlay={resolved.showAmbientOverlay}
    />
  );
}

export function SeasonalAmbientOverlay({
  seasonalManager,
}: {
  seasonalManager?: SeasonalManagerSettings;
}) {
  const [pageHidden, setPageHidden] = useState(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => {
      setPageHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const resolved = resolveActiveSeasonalPresentation(seasonalManager);
  if (pageHidden || !resolved.isActive || resolved.effectType === 'none') {
    return null;
  }

  return (
    <>
      {resolved.showTopGarland && (
        <SeasonalTopGarland
          key={`garland-${resolved.effectType}-${resolved.speed}`}
          effectType={resolved.effectType}
          speed={resolved.speed}
          scope="viewport"
        />
      )}
      {resolved.showAmbientOverlay && (
        <SeasonalBannerOverlay
          key={`ambient-${resolved.effectType}-${resolved.density}-${resolved.speed}`}
          explicitSeason={resolved.effectType}
          dataSeason={resolved.effectType}
          scope="viewport"
          density={resolved.density}
          speed={resolved.speed}
        />
      )}
    </>
  );
}
