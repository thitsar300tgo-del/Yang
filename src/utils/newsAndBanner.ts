import { NEWS_EVENTS } from '../data/catalog.js';
import type {
  MainBannerCard,
  MainBannerSettings,
  NewsEventItem,
} from '../types/store.js';
import { sanitizeMediaUrl } from './crypto.js';
import { normalizeBannerSeasonSetting } from './seasonalOverlay.js';

export const DEFAULT_MAIN_BANNER_INTERVAL_SECONDS = 5;

export function clampBannerIntervalSeconds(raw?: unknown): number {
  const num =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim()
        ? Number(raw)
        : NaN;
  if (!Number.isFinite(num) || num <= 0) {
    return DEFAULT_MAIN_BANNER_INTERVAL_SECONDS;
  }
  return Math.min(60, Math.max(1, Math.round(num)));
}

const DEFAULT_PRIMARY_CARD: MainBannerCard = {
  id: 'banner-1',
  enabled: true,
  badgeText: '24/7 Instant Delivery',
  title: 'Yan Yan Gaming Shop',
  announcementText:
    '24 နာရီပတ်လုံး Game Diamond နှင့် Wallet ငွေဖြည့်ဝန်ဆောင်မှုများကို စက္ကန့်ပိုင်းအတွင်း ⚡ Instant Delivery ဖြင့် ဝယ်ယူနိုင်ပါပြီ။',
  imageUrl: undefined,
};

export const DEFAULT_MAIN_BANNER: MainBannerSettings = {
  enabled: true,
  badgeText: DEFAULT_PRIMARY_CARD.badgeText,
  title: DEFAULT_PRIMARY_CARD.title,
  announcementText: DEFAULT_PRIMARY_CARD.announcementText,
  imageUrl: undefined,
  slideIntervalSeconds: DEFAULT_MAIN_BANNER_INTERVAL_SECONDS,
  cards: [{ ...DEFAULT_PRIMARY_CARD }],
};

export function sanitizeMainBannerCards(
  raw?: unknown,
  legacyFallback?: Partial<MainBannerCard>,
): MainBannerCard[] {
  if (!Array.isArray(raw)) {
    return [
      {
        id: legacyFallback?.id || 'banner-1',
        enabled: legacyFallback?.enabled ?? true,
        badgeText:
          typeof legacyFallback?.badgeText === 'string'
            ? legacyFallback.badgeText.trim()
            : DEFAULT_PRIMARY_CARD.badgeText,
        title:
          typeof legacyFallback?.title === 'string' && legacyFallback.title.trim()
            ? legacyFallback.title.trim()
            : DEFAULT_PRIMARY_CARD.title,
        announcementText:
          typeof legacyFallback?.announcementText === 'string'
            ? legacyFallback.announcementText.trim()
            : DEFAULT_PRIMARY_CARD.announcementText,
        imageUrl: sanitizeMediaUrl(legacyFallback?.imageUrl),
      },
    ];
  }

  const seen = new Set<string>();
  const cleaned: MainBannerCard[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return;
    const obj = item as Record<string, unknown>;
    const rawId =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `banner-${idx + 1}`;
    const id = seen.has(rawId) ? `${rawId}-${idx}` : rawId;
    seen.add(id);

    const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : true;
    const badgeText =
      typeof obj.badgeText === 'string' ? obj.badgeText.trim() : '';
    const title =
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim()
        : DEFAULT_PRIMARY_CARD.title;
    const announcementText =
      typeof obj.announcementText === 'string'
        ? obj.announcementText.trim()
        : '';
    const imageUrl =
      typeof obj.imageUrl === 'string'
        ? sanitizeMediaUrl(obj.imageUrl)
        : undefined;
    const seasonalTheme =
      obj.seasonalTheme !== undefined
        ? normalizeBannerSeasonSetting(obj.seasonalTheme)
        : undefined;

    cleaned.push({
      id,
      enabled,
      badgeText,
      title,
      announcementText,
      ...(imageUrl ? { imageUrl } : {}),
      ...(seasonalTheme && seasonalTheme !== 'auto' ? { seasonalTheme } : {}),
    });
  });

  return cleaned;
}

export function resolveMainBannerSettings(raw?: unknown): MainBannerSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...DEFAULT_MAIN_BANNER,
      cards: [{ ...DEFAULT_PRIMARY_CARD }],
    };
  }
  const obj = raw as Record<string, unknown>;
  const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : true;
  const legacyBadgeText =
    typeof obj.badgeText === 'string'
      ? obj.badgeText.trim()
      : DEFAULT_PRIMARY_CARD.badgeText;
  const legacyTitle =
    typeof obj.title === 'string' && obj.title.trim()
      ? obj.title.trim()
      : DEFAULT_PRIMARY_CARD.title;
  const legacyAnnouncementText =
    typeof obj.announcementText === 'string'
      ? obj.announcementText.trim()
      : DEFAULT_PRIMARY_CARD.announcementText;
  const legacyImageUrl =
    typeof obj.imageUrl === 'string'
      ? sanitizeMediaUrl(obj.imageUrl)
      : undefined;

  const slideIntervalSeconds = clampBannerIntervalSeconds(
    obj.slideIntervalSeconds,
  );
  const cards = sanitizeMainBannerCards(obj.cards, {
    id: 'banner-1',
    enabled: true,
    badgeText: legacyBadgeText,
    title: legacyTitle,
    announcementText: legacyAnnouncementText,
    imageUrl: legacyImageUrl,
  });

  const leadCard = cards.find((c) => c.enabled) || cards[0];

  return {
    enabled,
    badgeText: leadCard ? leadCard.badgeText : legacyBadgeText,
    title: leadCard ? leadCard.title : legacyTitle,
    announcementText: leadCard
      ? leadCard.announcementText
      : legacyAnnouncementText,
    imageUrl: leadCard ? leadCard.imageUrl : legacyImageUrl,
    slideIntervalSeconds,
    cards,
  };
}

export function sanitizeNewsEvents(raw?: unknown): NewsEventItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const cleaned: NewsEventItem[] = [];

  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return;
    const obj = item as Record<string, unknown>;
    const rawId = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `ne-${idx + 1}`;
    const id = seen.has(rawId) ? `${rawId}-${idx}` : rawId;
    seen.add(id);

    const gameName = typeof obj.gameName === 'string' ? obj.gameName.trim() : '';
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const summary = typeof obj.summary === 'string' ? obj.summary.trim() : '';
    const dateRange = typeof obj.dateRange === 'string' ? obj.dateRange.trim() : '';
    const highlight = typeof obj.highlight === 'string' ? obj.highlight.trim() : '';
    const targetGameId =
      typeof obj.targetGameId === 'string' && obj.targetGameId.trim()
        ? obj.targetGameId.trim()
        : undefined;
    const ctaLabel =
      typeof obj.ctaLabel === 'string' && obj.ctaLabel.trim()
        ? obj.ctaLabel.trim()
        : undefined;

    if (!title && !gameName) return;

    cleaned.push({
      id,
      gameName: gameName || 'Featured Event',
      title: title || gameName || 'Game Event',
      summary,
      dateRange,
      highlight,
      ...(targetGameId ? { targetGameId } : {}),
      ...(ctaLabel ? { ctaLabel } : {}),
    });
  });

  return cleaned;
}

export function resolveNewsEvents(raw?: unknown): NewsEventItem[] {
  const sanitized = sanitizeNewsEvents(raw);
  if (sanitized !== undefined) return sanitized;
  return NEWS_EVENTS.map((ev) => ({ ...ev }));
}
