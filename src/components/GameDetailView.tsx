import { useMemo, useState } from 'react';
import { ArrowLeft, Crown, Home, Search, ShieldCheck, Zap } from 'lucide-react';
import { formatMmk } from '../data/catalog';
import type { GameItem, GamePackage, SavedGameId, ServerRegion, VipTier } from '../types/store';
import { groupPackagesBySectionHeading } from '../utils/catalogHeadings';
import { resolveGameInputConfig } from '../utils/gameInput';
import { calculateVipDiscount, getVipColorPreset } from '../utils/vip';
import { GameArtwork } from './GameArtwork';

interface GameDetailViewProps {
  game: GameItem;
  games: GameItem[];
  savedId?: SavedGameId;
  vipTier?: VipTier | null;
  onBack: () => void;
  onGoHome: () => void;
  onSwitchGame: (game: GameItem) => void;
  onSelectPackage: (pkg: GamePackage, server: ServerRegion) => void;
}

export function GameDetailView({
  game,
  games,
  savedId,
  vipTier,
  onBack,
  onGoHome,
  onSwitchGame,
  onSelectPackage,
}: GameDetailViewProps) {
  const [server, setServer] = useState<ServerRegion>('Global');
  const [showQuickSearch, setShowQuickSearch] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');

  const inputConfig = useMemo(() => resolveGameInputConfig(game), [game]);

  const savedIdSummary = useMemo(() => {
    if (!savedId || !inputConfig.hasAnyInput) return '';
    if (inputConfig.inputMode === 'server_only') {
      return savedId.serverId || savedId.userId || '';
    }
    if (!savedId.userId) return '';
    if (inputConfig.showServerInput && savedId.serverId) {
      return `${savedId.userId} (${savedId.serverId})`;
    }
    return savedId.userId;
  }, [savedId, inputConfig]);

  const serverPackages = useMemo(
    () => (game?.packages?.[server] || []).filter((p) => p && p.enabled !== false),
    [game?.packages, server],
  );
  const sectionGroups = useMemo(
    () => groupPackagesBySectionHeading(serverPackages, game?.sectionHeadings),
    [game?.sectionHeadings, serverPackages],
  );

  const switchableGames = useMemo(
    () =>
      (Array.isArray(games) ? games : []).filter(
        (g) =>
          g &&
          !g.isNewsCard &&
          g.enabled !== false &&
          (g.title || '').toLowerCase().includes(quickQuery.trim().toLowerCase()),
      ),
    [games, quickQuery],
  );

  return (
    <div className="space-y-4">
      {/* Sub-Header: Back / Home / Search */}
      <div className="flex items-center justify-between gap-2 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl px-2.5 py-2 shadow-[var(--theme-card-shadow)]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="min-w-[40px] min-h-[40px] px-2.5 rounded-xl flex items-center gap-1 text-xs font-bold text-[var(--ink-main)] hover:bg-[var(--bg-subtle)] active:scale-[0.97] transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[var(--theme-accent-text)]" />
            <span>Back</span>
          </button>
          <button
            type="button"
            onClick={onGoHome}
            aria-label="Home"
            className="min-w-[40px] min-h-[40px] px-2.5 rounded-xl flex items-center gap-1 text-xs font-semibold text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-main)] transition-all cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span className="hidden sm:inline">Home</span>
          </button>
        </div>

        <h1 className="text-xs sm:text-sm font-bold text-[var(--ink-main)] truncate">
          {game.title}
        </h1>

        <button
          type="button"
          onClick={() => setShowQuickSearch((prev) => !prev)}
          aria-label="Search other games"
          className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
            showQuickSearch
              ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)]'
              : 'text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          <Search className="w-4 h-4" />
        </button>
      </div>

      {/* Quick Game Switcher Drawer */}
      {showQuickSearch && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-2xl p-3 space-y-2.5 shadow-[var(--theme-card-shadow)]">
          <input
            type="text"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            placeholder="တခြားဂိမ်းသို့ ပြောင်းမည်..."
            className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] text-xs text-[var(--ink-main)] outline-none focus:border-[var(--theme-accent-text)]"
          />
          <div className="flex flex-wrap gap-1.5">
            {switchableGames.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  onSwitchGame(g);
                  setShowQuickSearch(false);
                  setQuickQuery('');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  g.id === game.id
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--ink-main)] border border-[var(--border-soft)] hover:border-[var(--theme-accent-text)]'
                }`}
              >
                {g.shortTitle}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Game Hero Summary Card */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 shadow-[var(--theme-card-shadow)] flex items-center gap-3.5">
        <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0">
          <GameArtwork game={game} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-[var(--ink-main)] leading-tight">
            {game.title}
          </h2>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {game.currencyName} · ⚡ Instant Delivery · Official Top-Up
          </p>
          {!inputConfig.hasAnyInput ? (
            <p className="mt-1.5 text-[11px] text-[#15803d] font-medium">
              No ID Required · Package ရွေးချယ်ပြီး ချက်ချင်း ဝယ်ယူနိုင်ပါသည်။
            </p>
          ) : savedIdSummary ? (
            <div className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#15803d]">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono-num truncate">
                Saved: {savedIdSummary}
              </span>
            </div>
          ) : (
            <p className="mt-1.5 text-[11px] text-[var(--ink-soft)]">
              ပစ္စည်းရွေးချယ်ပြီး{' '}
              {inputConfig.showPrimaryInput ? inputConfig.primaryLabel : inputConfig.serverLabel}{' '}
              ထည့်သွင်းဝယ်ယူနိုင်ပါသည်။
            </p>
          )}
        </div>
      </div>

      {/* Active VIP Discount Strip */}
      {vipTier && vipTier.enabled !== false && vipTier.discountPercent > 0 && (() => {
        const preset = getVipColorPreset(vipTier.badgeColor);
        return (
          <div className={`rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold ${preset.badgeClass}`}>
            <div className="inline-flex items-center gap-1.5 min-w-0">
              <Crown className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {vipTier.badgeIcon || '⭐'} {vipTier.name} VIP Active — Order တိုင်း {vipTier.discountPercent}% Discount ရရှိနေပါသည်
              </span>
            </div>
          </div>
        );
      })()}

      {/* Server Toggle (Global | Myanmar) */}
      <div className="flex items-center justify-between gap-3 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-2.5 shadow-[var(--theme-card-shadow)]">
        <span className="text-xs font-bold text-[var(--ink-main)] pl-1">Server Region</span>
        <div className="grid grid-cols-2 gap-1 p-1 bg-[var(--bg-subtle)] border border-[var(--border-soft)] rounded-xl">
          {(['Global', 'Myanmar'] as ServerRegion[]).map((region) => {
            const active = server === region;
            return (
              <button
                key={region}
                type="button"
                onClick={() => setServer(region)}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-main)]'
                }`}
              >
                {region}
              </button>
            );
          })}
        </div>
      </div>

      {/* Dynamic Section Headings Grids */}
      {sectionGroups.map((group) => (
        <section key={group.heading} aria-label={group.heading}>
          <div className="flex items-baseline justify-between mb-2">
            <h3 className="text-sm font-bold text-[var(--theme-page-ink)]">
              {group.heading}
            </h3>
            <span className="text-[11px] text-[var(--theme-page-ink-muted)]">
              {server} Server · {group.items.length} items
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
            {group.items.map((pkg) => (
              <PackageCard
                key={pkg.id}
                pkg={pkg}
                vipTier={vipTier}
                onClick={() => onSelectPackage(pkg, server)}
              />
            ))}
          </div>
        </section>
      ))}

      {/* Empty state if no active packages */}
      {sectionGroups.length === 0 && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-6 text-center text-xs text-[var(--ink-muted)]">
          {server} Server အတွက် Package များ မရှိသေးပါ။
        </div>
      )}
    </div>
  );
}

function PackageCard({
  pkg,
  vipTier,
  onClick,
}: {
  pkg: GamePackage;
  vipTier?: VipTier | null;
  onClick: () => void;
}) {
  const badge = pkg.badgeText?.trim() || (pkg.popular ? 'Hot' : '');
  const discountCalc = calculateVipDiscount(pkg.priceMmk, vipTier);
  const hasVipPrice = discountCalc.discountAmountMmk > 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col justify-between text-left bg-[var(--bg-surface)] border border-[var(--border-soft)] hover:border-[var(--theme-accent-text)] rounded-2xl p-3 shadow-[var(--theme-card-shadow)] hover:bg-[var(--bg-subtle)] active:scale-[0.98] transition-all cursor-pointer min-h-[98px]"
    >
      <div className="flex items-start gap-2.5">
        {(pkg.image || pkg.iconBadge) && (
          <div className="w-9 h-9 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-soft)] flex items-center justify-center overflow-hidden shrink-0">
            {pkg.image ? (
              <img
                src={pkg.image}
                alt={pkg.name}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-sm font-bold text-[var(--theme-accent-text)] leading-none">
                {pkg.iconBadge}
              </span>
            )}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1.5">
            <span className="text-xs font-bold text-[var(--ink-main)] leading-snug">
              {pkg.name}
            </span>
            {badge && (
              <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] shrink-0">
                {badge}
              </span>
            )}
          </div>
          {pkg.subLabel && (
            <p className="mt-0.5 text-[10px] text-[var(--ink-muted)] leading-tight">
              {pkg.subLabel}
            </p>
          )}
          {pkg.customNote && (
            <p className="mt-0.5 text-[10px] text-[var(--ink-soft)] leading-tight">
              {pkg.customNote}
            </p>
          )}
        </div>
      </div>

      <div className="mt-2.5 pt-2 border-t border-[var(--border-soft)] flex items-center justify-between gap-1">
        <div className="min-w-0">
          <span className="font-mono-num text-xs font-extrabold text-[var(--theme-accent-text)]">
            {formatMmk(discountCalc.finalAmountMmk)}
          </span>
          {hasVipPrice && (
            <div className="flex items-center gap-1 mt-0.5">
              <span className="font-mono-num text-[10px] text-[var(--ink-soft)] line-through">
                {formatMmk(pkg.priceMmk)}
              </span>
              <span className="text-[9px] font-extrabold text-[#15803d]">
                -{discountCalc.discountPercent}%
              </span>
            </div>
          )}
        </div>
        {pkg.instantDelivery && (
          <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-[#15803d] whitespace-nowrap">
            <Zap className="w-2.5 h-2.5 fill-current" />
            Instant
          </span>
        )}
      </div>
    </button>
  );
}
