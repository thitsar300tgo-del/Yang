import { NEWS_EVENTS } from '../data/catalog.js';
import type { MainBannerSettings, NewsEventItem } from '../types/store.js';
import { sanitizeMediaUrl } from './crypto.js';

export const DEFAULT_MAIN_BANNER: MainBannerSettings = {
  enabled: true,
  badgeText: '24/7 Instant Delivery',
  title: 'Yan Yan Gaming Shop',
  announcementText:
    '24 နာရီပတ်လုံး Game Diamond နှင့် Wallet ငွေဖြည့်ဝန်ဆောင်မှုများကို စက္ကန့်ပိုင်းအတွင်း ⚡ Instant Delivery ဖြင့် ဝယ်ယူနိုင်ပါပြီ။',
  imageUrl: undefined,
};

export function resolveMainBannerSettings(raw?: unknown): MainBannerSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_MAIN_BANNER };
  }
  const obj = raw as Record<string, unknown>;
  const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : true;
  const badgeText =
    typeof obj.badgeText === 'string'
      ? obj.badgeText.trim()
      : DEFAULT_MAIN_BANNER.badgeText;
  const title =
    typeof obj.title === 'string' && obj.title.trim()
      ? obj.title.trim()
      : DEFAULT_MAIN_BANNER.title;
  const announcementText =
    typeof obj.announcementText === 'string'
      ? obj.announcementText.trim()
      : DEFAULT_MAIN_BANNER.announcementText;
  const imageUrl =
    typeof obj.imageUrl === 'string'
      ? sanitizeMediaUrl(obj.imageUrl)
      : undefined;

  return {
    enabled,
    badgeText,
    title,
    announcementText,
    imageUrl,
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
