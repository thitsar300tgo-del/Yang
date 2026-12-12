import { SHOP_CONTACT } from '../data/catalog.js';
import type { ShopSettings, SupportContactSettings } from '../types/store.js';

const SAFE_EXTERNAL_PROTOCOLS = new Set([
  'https:',
  'http:',
  'viber:',
  'tg:',
  'tel:',
  'mailto:',
]);

export function sanitizeExternalUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith('viber://') || trimmed.startsWith('tg://')) {
    return trimmed;
  }

  const normalized =
    !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && trimmed.includes('.')
      ? `https://${trimmed}`
      : trimmed;

  try {
    const parsed = new URL(normalized);
    if (SAFE_EXTERNAL_PROTOCOLS.has(parsed.protocol)) {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function buildTelHref(phone: string): string {
  const cleaned = phone.replace(/[^0-9+]/g, '');
  return `tel:${cleaned || SHOP_CONTACT.phone}`;
}

export function buildViberHref(viberValue: string): string {
  const trimmed = viberValue.trim();
  if (!trimmed) {
    return `viber://chat?number=%2B95${SHOP_CONTACT.viber.slice(1)}`;
  }

  if (
    trimmed.toLowerCase().startsWith('viber://') ||
    trimmed.toLowerCase().startsWith('http://') ||
    trimmed.toLowerCase().startsWith('https://')
  ) {
    return sanitizeExternalUrl(trimmed) || `viber://chat?number=%2B95${SHOP_CONTACT.viber.slice(1)}`;
  }

  const digitsOnly = trimmed.replace(/[^0-9+]/g, '');
  if (digitsOnly.startsWith('+')) {
    return `viber://chat?number=${encodeURIComponent(digitsOnly)}`;
  }
  if (digitsOnly.startsWith('09')) {
    return `viber://chat?number=${encodeURIComponent(`+95${digitsOnly.slice(1)}`)}`;
  }
  if (digitsOnly.startsWith('95')) {
    return `viber://chat?number=${encodeURIComponent(`+${digitsOnly}`)}`;
  }
  return `viber://chat?number=${encodeURIComponent(digitsOnly || `+95${SHOP_CONTACT.viber.slice(1)}`)}`;
}

export function resolveSupportContact(
  shopSettings?: ShopSettings,
): SupportContactSettings & {
  phone: string;
  viber: string;
  facebookLabel: string;
  facebookUrl: string;
  hours: string;
} {
  const saved = shopSettings?.supportContact;
  return {
    phone: saved?.phone?.trim() || SHOP_CONTACT.phone,
    phoneEnabled: saved?.phoneEnabled ?? true,
    viber: saved?.viber?.trim() || SHOP_CONTACT.viber,
    viberEnabled: saved?.viberEnabled ?? true,
    facebookLabel:
      saved?.facebookLabel?.trim() ||
      shopSettings?.shopName ||
      SHOP_CONTACT.facebookLabel,
    facebookUrl:
      sanitizeExternalUrl(saved?.facebookUrl) || SHOP_CONTACT.facebookUrl,
    facebookEnabled: saved?.facebookEnabled ?? true,
    hours: saved?.hours?.trim() || SHOP_CONTACT.hours,
    extraChannels: Array.isArray(saved?.extraChannels)
      ? saved.extraChannels
      : [],
  };
}
