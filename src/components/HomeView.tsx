import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  Headphones,
  History,
  MessageSquareText,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { GameItem, NavTab, PromoSlide, ShopSettings } from '../types/store';
import { resolveMainBannerSettings } from '../utils/newsAndBanner';
import { sanitizeGamesHubSettings } from '../utils/gamesHub';
import {
  LUCKY_SPIN_MAX_PRIZE_MMK,
  getActiveSpinDepositRules,
  resolveSpinWheelSettings,
} from '../utils/spinWheel';
import { detectBannerSeason } from '../utils/seasonalOverlay';
import { GameArtwork } from './GameArtwork';
import { SeasonalBannerOverlay } from './SeasonalBannerOverlay';
import { SeasonalHeroShowcase } from './SeasonalStorefrontLayer';

interface HomeViewProps {
  games: GameItem[];
  promoSlides: PromoSlide[];
  shopSettings: ShopSettings;
  unreadCount: number;
  spinChanceBalance?: number;
  ticketBalance?: number;
  isLoggedIn?: boolean;
  onSelectGame: (game: GameItem) => void;
  onOpenSpinWheel: () => void;
  onOpenGuide: () => void;
  onOpenSupport: () => void;
  onOpenNewsEvents: () => void;
  onNavigateOrders: (subView: 'orders' | 'messages') => void;
  onNavigateTab: (tab: NavTab) => void;
}

export function HomeView({
  games,
  promoSlides,
  shopSettings,
  unreadCount,
  spinChanceBalance = 0,
  ticketBalance = 0,
  isLoggedIn = false,
  onSelectGame,
  onOpenSpinWheel,
  onOpenGuide,
  onOpenSupport,
  onOpenNewsEvents,
  onNavigateOrders,
  onNavigateTab,
}: HomeViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [slideIndex, setSlideIndex] = useState(0);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [mainBannerIndex, setMainBannerIndex] = useState(0);
  const [failedMainBannerIds, setFailedMainBannerIds] = useState<
    Record<string, boolean>
  >({});
  const [isMainBannerPaused, setIsMainBannerPaused] = useState(false);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const safePromoSlides = Array.isArray(promoSlides) ? promoSlides : [];
  const safeGames = Array.isArray(games) ? games : [];
  const mainBanner = resolveMainBannerSettings(shopSettings?.mainBanner);
  const gamesHubSettings = useMemo(
    () => sanitizeGamesHubSettings(shopSettings?.gamesHubSettings),
    [shopSettings?.gamesHubSettings],
  );
  const spinWheelSettings = useMemo(
    () => resolveSpinWheelSettings(shopSettings?.spinWheel),
    [shopSettings?.spinWheel],
  );
  const spinRules = useMemo(
    () => getActiveSpinDepositRules(spinWheelSettings),
    [spinWheelSettings],
  );
  const spinMaxPrizeMmk = useMemo(() => {
    const activeMax = spinWheelSettings.segments
      .filter((s) => s.enabled !== false)
      .reduce((max, s) => Math.max(max, Math.round(Number(s.bonusAmountMmk) || 0)), 0);
    return activeMax > 0 ? activeMax : LUCKY_SPIN_MAX_PRIZE_MMK;
  }, [spinWheelSettings]);
  const spinRulesCopy = useMemo(() => {
    if (!spinWheelSettings.depositRulesEnabled) {
      return `Max ${spinWheelSettings.dailyLimitPerUser || spinWheelSettings.maxSpinsPerDay || 5}/day`;
    }
    if (spinRules.length === 0) return `Max ${spinWheelSettings.maxSpinsPerDay || 5}/day`;
    return `${spinRules.map((r) => `${r.minDailyDepositMmk.toLocaleString()}=${r.spinCount}`).join(' · ')} (Max ${spinWheelSettings.maxSpinsPerDay || 5}/day)`;
  }, [spinRules, spinWheelSettings]);
  const isSpinWheelVisibleOnHome =
    gamesHubSettings.globalEnabled &&
    gamesHubSettings.games.spinWheel.enabled &&
    spinWheelSettings.enabled !== false;

  const visibleMainCards = useMemo(
    () => (mainBanner.cards || []).filter((card) => card && card.enabled !== false),
    [mainBanner.cards],
  );
  const mainBannerIntervalMs =
    Math.max(1, Number(mainBanner.slideIntervalSeconds) || 5) * 1000;
  const safeMainBannerIndex =
    visibleMainCards.length > 0 ? mainBannerIndex % visibleMainCards.length : 0;

  const safeSlideIndex =
    safePromoSlides.length > 0 ? slideIndex % safePromoSlides.length : 0;
  const activeSlide: PromoSlide | undefined = safePromoSlides[safeSlideIndex];

  useEffect(() => {
    setBannerImgFailed(false);
  }, [activeSlide?.image]);

  useEffect(() => {
    setFailedMainBannerIds({});
    setMainBannerIndex(0);
  }, [visibleMainCards.length]);

  useEffect(() => {
    if (
      !mainBanner.enabled ||
      visibleMainCards.length <= 1 ||
      isMainBannerPaused
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setMainBannerIndex((prev) => (prev + 1) % visibleMainCards.length);
    }, mainBannerIntervalMs);
    return () => window.clearInterval(timer);
  }, [
    mainBanner.enabled,
    visibleMainCards.length,
    mainBannerIntervalMs,
    isMainBannerPaused,
  ]);

  useEffect(() => {
    if (safePromoSlides.length <= 1) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setSlideIndex((prev) => (prev + 1) % safePromoSlides.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [safePromoSlides.length]);

  const activeGames = safeGames.filter((g) => g && g.enabled !== false);

  const filteredGames = activeGames.filter((game) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (game.title || '').toLowerCase().includes(q) ||
      (game.subtitle || '').toLowerCase().includes(q) ||
      (game.currencyName || '').toLowerCase().includes(q)
    );
  });

  const handlePromoCta = (slide: PromoSlide) => {
    if (slide.actionType === 'game' && slide.targetGameId) {
      const found = activeGames.find((g) => g.id === slide.targetGameId);
      if (found) onSelectGame(found);
      return;
    }
    if (slide.actionType === 'recharge') {
      onNavigateTab('recharge');
      return;
    }
    onOpenNewsEvents();
  };

  const quickActions = [
    {
      id: 'guide',
      label: 'Guide',
      sub: 'ဝယ်ယူနည်း',
      icon: BookOpen,
      badge: 0,
      onClick: onOpenGuide,
    },
    {
      id: 'message',
      label: 'Message',
      sub: 'စာတိုများ',
      icon: MessageSquareText,
      badge: unreadCount,
      onClick: () => onNavigateOrders('messages'),
    },
    {
      id: 'history',
      label: 'History',
      sub: 'မှတ်တမ်း',
      icon: History,
      badge: 0,
      onClick: () => onNavigateOrders('orders'),
    },
    {
      id: 'support',
      label: 'Support',
      sub: 'ဆက်သွယ်ရန်',
      icon: Headphones,
      badge: 0,
      onClick: onOpenSupport,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Search Bar */}
      <div className="relative flex items-center bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-full px-3.5 py-2 shadow-[var(--theme-card-shadow)] focus-within:border-[var(--theme-accent-text)] transition-colors">
        <Search className="w-4 h-4 text-[var(--ink-soft)] shrink-0 mr-2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search games... (ဥပမာ - Mobile Legends, Honkai)"
          aria-label="Search games"
          className="w-full bg-transparent border-none outline-none text-xs md:text-sm text-[var(--ink-main)] placeholder:text-[var(--ink-soft)]"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="Clear search"
            className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Custom Seasonal Image Showcase & Matching Effect */}
      <SeasonalHeroShowcase seasonalManager={shopSettings?.seasonalManager} />

      {/* Main Promotional Banner Auto-Slide Carousel (Display-Only Informational Cards) */}
      {mainBanner.enabled && visibleMainCards.length > 0 && (
        <section
          aria-label="Main promotional banner"
          aria-roledescription="carousel"
          className="space-y-2 select-none"
          onMouseEnter={() => {
            if (visibleMainCards.length > 1) setIsMainBannerPaused(true);
          }}
          onMouseLeave={() => {
            setIsMainBannerPaused(false);
            swipeStartRef.current = null;
            setDragOffsetPx(0);
          }}
        >
          <div
            className="relative rounded-2xl overflow-hidden bg-gradient-to-br from-[#f5f3ff] via-[#ede9fe] to-[#e0e7ff] border border-[#d8b4fe]/80 shadow-[0_8px_24px_rgba(109,40,217,0.10)] touch-pan-y"
            onPointerDown={(e) => {
              if (visibleMainCards.length <= 1) return;
              swipeStartRef.current = { x: e.clientX, y: e.clientY };
              setIsMainBannerPaused(true);
            }}
            onPointerMove={(e) => {
              if (!swipeStartRef.current || visibleMainCards.length <= 1) return;
              const dx = e.clientX - swipeStartRef.current.x;
              const dy = e.clientY - swipeStartRef.current.y;
              if (Math.abs(dx) > Math.abs(dy)) {
                setDragOffsetPx(Math.max(-90, Math.min(90, dx)));
              }
            }}
            onPointerUp={(e) => {
              if (!swipeStartRef.current) return;
              const dx = e.clientX - swipeStartRef.current.x;
              const dy = e.clientY - swipeStartRef.current.y;
              swipeStartRef.current = null;
              setDragOffsetPx(0);
              setIsMainBannerPaused(false);
              if (
                visibleMainCards.length > 1 &&
                Math.abs(dx) >= 36 &&
                Math.abs(dx) > Math.abs(dy)
              ) {
                if (dx < 0) {
                  setMainBannerIndex(
                    (prev) => (prev + 1) % visibleMainCards.length,
                  );
                } else {
                  setMainBannerIndex(
                    (prev) =>
                      (prev - 1 + visibleMainCards.length) %
                      visibleMainCards.length,
                  );
                }
              }
            }}
            onPointerCancel={() => {
              swipeStartRef.current = null;
              setDragOffsetPx(0);
              setIsMainBannerPaused(false);
            }}
          >
            <div
              className="flex items-stretch transition-transform duration-500 ease-out will-change-transform"
              style={{
                transform: `translate3d(calc(-${safeMainBannerIndex * 100}% + ${dragOffsetPx}px), 0, 0)`,
              }}
            >
              {visibleMainCards.map((card, cardIdx) => {
                const imgFailed = Boolean(failedMainBannerIds[card.id]);
                const HeadingTag = cardIdx === 0 ? 'h1' : 'h2';
                const cardSeason = detectBannerSeason({
                  explicitSeason: card.seasonalTheme,
                  src: card.imageUrl,
                  alt: card.title,
                  textHints: [card.badgeText, card.announcementText],
                });
                return (
                  <div
                    key={card.id}
                    data-season={cardSeason}
                    aria-hidden={cardIdx !== safeMainBannerIndex}
                    className="relative overflow-hidden w-full shrink-0 p-4 md:p-5 flex items-center justify-between gap-3.5 md:gap-5"
                  >
                    {cardSeason !== 'none' && (
                      <SeasonalBannerOverlay
                        explicitSeason={card.seasonalTheme}
                        dataSeason={cardSeason}
                        src={card.imageUrl}
                        alt={card.title}
                        textHints={[card.badgeText, card.announcementText]}
                      />
                    )}

                    <div className="relative z-10 min-w-0 flex-1 space-y-1.5">
                      {card.badgeText && (
                        <div className="inline-flex max-w-full items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#ddd6fe]/85 text-[#5b21b6] text-[10px] md:text-[11px] font-extrabold tracking-wide uppercase">
                          <Sparkles className="w-3 h-3 shrink-0" />
                          <span className="truncate">{card.badgeText}</span>
                        </div>
                      )}

                      <HeadingTag className="text-base md:text-xl font-extrabold leading-relaxed text-[#2e1065] text-balance">
                        {card.title}
                      </HeadingTag>

                      {card.announcementText && (
                        <p className="text-[11px] md:text-[13px] leading-relaxed text-[#4c1d95]/90 max-w-xl">
                          {card.announcementText}
                        </p>
                      )}
                    </div>

                    {card.imageUrl && !imgFailed && (
                      <div className="relative z-[2] w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-24 rounded-xl overflow-hidden border border-[#c4b5fd]/80 bg-white/75 shrink-0 shadow-xs">
                        <img
                          src={card.imageUrl}
                          alt={card.title}
                          loading={cardIdx === 0 ? 'eager' : 'lazy'}
                          decoding="async"
                          draggable={false}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedMainBannerIds((prev) => ({
                              ...prev,
                              [card.id]: true,
                            }))
                          }
                          className="w-full h-full object-cover pointer-events-none"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {visibleMainCards.length > 1 && (
            <div
              className="flex items-center justify-center gap-1.5"
              role="tablist"
              aria-label="Main banner cards"
            >
              {visibleMainCards.map((card, idx) => {
                const isActive = idx === safeMainBannerIndex;
                return (
                  <button
                    key={card.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={`Banner ${idx + 1}: ${card.title}`}
                    onClick={() => setMainBannerIndex(idx)}
                    className="py-1.5 px-0.5 flex items-center justify-center cursor-pointer"
                  >
                    <span
                      className={`block h-2 rounded-full transition-all duration-300 ${
                        isActive
                          ? 'w-6 bg-[var(--theme-accent-bg)] shadow-xs'
                          : 'w-2 bg-[var(--theme-page-ink)]/30 hover:bg-[var(--theme-page-ink)]/55'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Promo Slides Carousel (Admin Controlled) */}
      {activeSlide && (() => {
        const promoSeason = detectBannerSeason({
          src: activeSlide.image,
          alt: activeSlide.title,
          textHints: [activeSlide.kicker, activeSlide.subtitle],
        });
        return (
        <section
          aria-label="Featured promotions"
          data-season={promoSeason}
          className="relative rounded-2xl overflow-hidden bg-[var(--theme-banner-bg)] text-[var(--theme-banner-ink)] border border-[var(--theme-banner-border)] shadow-[0_6px_20px_rgba(0,0,0,0.16)]"
        >
          {activeSlide.image && !bannerImgFailed && (
            <img
              src={activeSlide.image}
              alt={activeSlide.title}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setBannerImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity"
            />
          )}

          {promoSeason !== 'none' && (
            <SeasonalBannerOverlay
              dataSeason={promoSeason}
              src={activeSlide.image}
              alt={activeSlide.title}
              textHints={[activeSlide.kicker, activeSlide.subtitle]}
            />
          )}

          <div className="relative z-10 p-4 md:p-6 min-h-[144px] md:min-h-[168px] flex flex-col justify-between gap-3">
            <div>
              {activeSlide.kicker && (
                <p className="text-[11px] font-bold text-[var(--theme-banner-ink-muted)] tracking-wide mb-1">
                  {activeSlide.kicker}
                </p>
              )}
              <h2 className="text-base md:text-xl font-bold leading-relaxed text-[var(--theme-banner-ink)] max-w-lg text-balance">
                {activeSlide.title}
              </h2>
              {activeSlide.subtitle && (
                <p className="mt-1 text-[11px] md:text-xs text-[var(--theme-banner-ink-muted)] max-w-md leading-relaxed">
                  {activeSlide.subtitle}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => handlePromoCta(activeSlide)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--theme-header-pill-bg)] text-[var(--theme-header-pill-ink)] text-xs font-extrabold hover:brightness-95 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shadow-xs"
              >
                <span>{activeSlide.ctaLabel || 'Explore'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              {safePromoSlides.length > 1 && (
                <div className="flex items-center gap-1.5" role="tablist" aria-label="Promo slides">
                  {safePromoSlides.map((slide, idx) => (
                    <button
                      key={slide.id}
                      type="button"
                      role="tab"
                      aria-selected={idx === safeSlideIndex}
                      aria-label={`Slide ${idx + 1}`}
                      onClick={() => setSlideIndex(idx)}
                      className={`h-2 rounded-full transition-all duration-150 cursor-pointer ${
                        idx === safeSlideIndex
                          ? 'w-5 bg-[var(--theme-banner-ink)]'
                          : 'w-2 bg-[var(--theme-banner-ink)]/35 hover:bg-[var(--theme-banner-ink)]/65'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
        );
      })()}

      {/* 4 Quick-Action Tiles */}
      <section aria-label="Quick actions" className="grid grid-cols-4 gap-2 md:gap-3">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.id}
              type="button"
              onClick={action.onClick}
              className="relative flex flex-col items-center justify-center gap-1 py-2.5 px-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] shadow-[var(--theme-card-shadow)] hover:border-[var(--theme-accent-text)] hover:bg-[var(--bg-subtle)] active:scale-[0.97] transition-all cursor-pointer min-h-[68px]"
            >
              <div className="relative w-8 h-8 rounded-lg bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] flex items-center justify-center shadow-xs">
                <Icon className="w-4 h-4 stroke-[2.2]" />
                {action.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold font-mono-num flex items-center justify-center border border-white/90 shadow-xs">
                    {action.badge > 9 ? '9+' : action.badge}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-bold text-[var(--ink-main)] leading-tight whitespace-nowrap">
                {action.label}
              </span>
              <span className="text-[9px] text-[var(--ink-muted)] leading-tight whitespace-nowrap">
                {action.sub}
              </span>
            </button>
          );
        })}
      </section>

      {/* Prominent Spin Wheel Spotlight Card (Direct Entry into Spin Wheel) */}
      {isSpinWheelVisibleOnHome && (
        <section aria-label="Spin Wheel featured spotlight">
          <button
            type="button"
            onClick={onOpenSpinWheel}
            className="group w-full text-left rounded-2xl overflow-hidden bg-gradient-to-r from-[#2e1065] via-[#4c1d95] to-[#6d28d9] border border-purple-300/45 shadow-[0_10px_26px_rgba(76,29,149,0.28)] px-3.5 py-3 md:px-5 md:py-3.5 flex items-center justify-between gap-3 hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative w-12 h-12 md:w-14 md:h-14 rounded-2xl bg-[#1e0b4b]/90 border border-amber-300/50 flex items-center justify-center shrink-0 shadow-inner">
                <svg
                  viewBox="0 0 48 48"
                  className="w-9 h-9 md:w-10 md:h-10 yy-spin-idle-wheel"
                  aria-hidden="true"
                >
                  <circle cx="24" cy="24" r="21" fill="#3b0764" stroke="#fbbf24" strokeWidth="2.5" />
                  <path d="M24 24 L24 4 A20 20 0 0 1 41.3 14 Z" fill="#9333ea" />
                  <path d="M24 24 L41.3 14 A20 20 0 0 1 41.3 34 Z" fill="#d97706" />
                  <path d="M24 24 L41.3 34 A20 20 0 0 1 24 44 Z" fill="#6d28d9" />
                  <path d="M24 24 L24 44 A20 20 0 0 1 6.7 34 Z" fill="#a21caf" />
                  <path d="M24 24 L6.7 34 A20 20 0 0 1 6.7 14 Z" fill="#4f46e5" />
                  <path d="M24 24 L6.7 14 A20 20 0 0 1 24 4 Z" fill="#7e22ce" />
                  <circle cx="24" cy="24" r="6" fill="#fef3c7" stroke="#f59e0b" strokeWidth="2" />
                </svg>
                <span
                  className="absolute -top-1 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[5px] border-r-[5px] border-t-[7px] border-l-transparent border-r-transparent border-t-amber-300"
                  aria-hidden="true"
                />
              </div>

              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5 text-sm md:text-base font-black text-white leading-tight truncate">
                  <span>Lucky Spin Wheel</span>
                  <span aria-hidden="true" className="text-purple-200/75">·</span>
                  <span className="text-amber-200 truncate">ကံစမ်းမဲ လှည့်စက်</span>
                </div>
                <div className="text-[11px] md:text-xs text-purple-100/90 leading-snug flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="font-semibold text-amber-200">
                    Win up to {spinMaxPrizeMmk.toLocaleString()} MMK
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{spinRulesCopy}</span>
                  {isLoggedIn && spinChanceBalance > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num font-bold text-emerald-300">
                        {spinChanceBalance} Spin{spinChanceBalance > 1 ? 's' : ''} Left Today
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <span className="min-h-[40px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-300 to-amber-400 text-slate-950 text-xs font-black inline-flex items-center gap-1 shrink-0 whitespace-nowrap shadow-md group-hover:brightness-105">
              <span>Spin Now</span>
              <ChevronRight className="w-3.5 h-3.5 stroke-[2.6]" />
            </span>
          </button>
        </section>
      )}

      {/* 3-Column Game Grid */}
      <section aria-label="Games catalog">
        <div className="flex items-center justify-between mb-2.5">
          <div>
            <h2 className="luxury-metallic-title text-sm md:text-base font-bold text-[var(--theme-page-ink)]">
              {shopSettings?.shopName || 'Yan Yan Gaming Shop'} · Popular Games
            </h2>
            <p className="text-[11px] text-[var(--theme-page-ink-muted)]">
              {shopSettings?.shopBio || 'Instant Delivery · 24/7 MMK Top-Up'}
            </p>
          </div>
          <span className="text-[11px] font-medium text-[var(--theme-page-ink-muted)] font-mono-num">
            {filteredGames.length} items
          </span>
        </div>

        {filteredGames.length === 0 ? (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-6 text-center shadow-[var(--theme-card-shadow)]">
            <Sparkles className="w-6 h-6 text-[var(--theme-accent-text)] mx-auto mb-2" />
            <p className="text-xs font-semibold text-[var(--ink-main)]">
              &ldquo;{searchQuery}&rdquo; နှင့် ကိုက်ညီသော ဂိမ်းမတွေ့ပါ
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="mt-2.5 px-3 py-1.5 rounded-lg bg-[var(--theme-accent-bg)] text-[var(--theme-accent-ink)] text-xs font-bold cursor-pointer"
            >
              အားလုံးပြန်ကြည့်မည်
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-3 md:grid-cols-6 gap-2.5 md:gap-3.5">
            {filteredGames.map((game) => (
              <button
                key={game.id}
                type="button"
                onClick={() =>
                  game.isNewsCard ? onOpenNewsEvents() : onSelectGame(game)
                }
                className="group flex flex-col text-left bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-1.5 md:p-2 shadow-[var(--theme-card-shadow)] hover:border-[var(--theme-accent-text)] hover:-translate-y-0.5 active:scale-[0.98] transition-all cursor-pointer"
              >
                <GameArtwork
                  game={game}
                  className="group-hover:brightness-[1.03] transition-all"
                />
                <div className="pt-2 px-0.5 pb-1">
                  <h3 className="text-[11px] md:text-xs font-bold text-[var(--ink-main)] leading-tight line-clamp-2">
                    {game.title}
                  </h3>
                  <p className="mt-0.5 text-[10px] text-[var(--ink-muted)] truncate">
                    {game.subtitle}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
