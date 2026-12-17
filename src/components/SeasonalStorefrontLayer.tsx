import { useEffect, useState } from 'react';
import { Droplets, Flame, PartyPopper, Snowflake, Sparkles } from 'lucide-react';
import type {
  SeasonalEffectType,
  SeasonalManagerSettings,
  SeasonalPreset,
} from '../types/store';
import { resolveActiveSeasonalPresentation } from '../utils/seasonalOverlay';
import { SeasonalBannerOverlay } from './SeasonalBannerOverlay';

interface SeasonalShowcaseCardProps {
  preset: SeasonalPreset;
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
    surface: 'from-[#f0f9ff] via-[#e0f2fe] to-[#fef9c3]/75',
    border: 'border-sky-200/90',
    titleColor: 'text-slate-900',
    subColor: 'text-slate-700',
    badgeBg: 'bg-sky-100/90',
    badgeText: 'text-sky-800',
    frameBorder: 'border-sky-200',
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
    surface: 'from-[#fffbeb] via-[#fef3c7] to-[#fed7aa]/80',
    border: 'border-orange-200/90',
    titleColor: 'text-orange-950',
    subColor: 'text-amber-900/90',
    badgeBg: 'bg-orange-100/90',
    badgeText: 'text-orange-900',
    frameBorder: 'border-orange-200',
    defaultLabel: 'Thadingyut Festival',
  },
  newyear: {
    surface: 'from-[#eef2ff] via-[#faf5ff] to-[#fef3c7]/80',
    border: 'border-indigo-200/90',
    titleColor: 'text-indigo-950',
    subColor: 'text-indigo-900/85',
    badgeBg: 'bg-indigo-100/90',
    badgeText: 'text-indigo-900',
    frameBorder: 'border-indigo-200',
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

export function SeasonalShowcaseCard({
  preset,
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
      {preset.effectType !== 'none' && (
        <SeasonalBannerOverlay
          explicitSeason={preset.effectType}
          dataSeason={preset.effectType}
          src={preset.imageUrl}
          alt={preset.name}
          textHints={[preset.name, preset.subtitle]}
          compact={previewMode}
        />
      )}

      <div className="relative z-10 p-3.5 md:p-4 flex items-center justify-between gap-3.5 pointer-events-none select-none">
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

        <div
          className={`yy-seasonal-image-float relative w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-28 rounded-xl overflow-hidden border ${palette.frameBorder} bg-white/80 shrink-0 shadow-sm flex items-center justify-center`}
        >
          {hasImage ? (
            <img
              src={preset.imageUrl}
              alt={preset.name}
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className={`flex flex-col items-center justify-center gap-1 p-2 text-center ${palette.badgeText}`}>
              <OccasionIcon effectType={preset.effectType} className="w-7 h-7 opacity-80" />
              <span className="text-[10px] font-bold opacity-85">
                {previewMode ? 'No Image Set' : preset.name}
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function SeasonalHeroShowcase({
  seasonalManager,
}: {
  seasonalManager?: SeasonalManagerSettings;
}) {
  if (seasonalManager && seasonalManager.showHeroShowcase === false) {
    return null;
  }

  const resolved = resolveActiveSeasonalPresentation(seasonalManager);
  if (!resolved.isActive || !resolved.activePreset) {
    return null;
  }

  // Only show the dedicated Home showcase card when a custom image is configured
  if (!resolved.activePreset.imageUrl) {
    return null;
  }

  return (
    <SeasonalShowcaseCard
      key={`${resolved.activePreset.id}-${resolved.activePreset.effectType}-${resolved.activePreset.imageUrl}`}
      preset={resolved.activePreset}
    />
  );
}

export function SeasonalAmbientOverlay({
  seasonalManager,
}: {
  seasonalManager?: SeasonalManagerSettings;
}) {
  if (seasonalManager && seasonalManager.showAmbientOverlay === false) {
    return null;
  }

  const resolved = resolveActiveSeasonalPresentation(seasonalManager);
  if (!resolved.isActive || resolved.effectType === 'none') {
    return null;
  }

  return (
    <SeasonalBannerOverlay
      explicitSeason={resolved.effectType}
      dataSeason={resolved.effectType}
      scope="viewport"
    />
  );
}
