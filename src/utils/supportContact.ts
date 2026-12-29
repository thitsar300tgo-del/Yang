import { SHOP_CONTACT } from '../data/catalog.js';
import type {
  CustomSupportChannel,
  ShopSettings,
  SupportContactSettings,
} from '../types/store.js';

const SAFE_EXTERNAL_PROTOCOLS = new Set([
  'https:',
  'http:',
  'viber:',
  'tg:',
  'tel:',
  'mailto:',
]);

export function resolveTelegramUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  // Convert tg://resolve?domain=handle (or invite links) to reliable https://t.me/ links
  if (/^tg:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname.toLowerCase() === 'resolve') {
        const domain = parsed.searchParams.get('domain')?.trim().replace(/^@+/, '');
        if (domain && /^[a-zA-Z0-9_]{3,64}$/.test(domain)) {
          return `https://t.me/${domain}`;
        }
      }
      if (parsed.hostname.toLowerCase() === 'join') {
        const invite = parsed.searchParams.get('invite')?.trim();
        if (invite && /^[a-zA-Z0-9_-]{4,80}$/.test(invite)) {
          return `https://t.me/+${invite}`;
        }
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  // Direct t.me / telegram.me URL (with or without protocol)
  const tgDomainMatch = trimmed.match(/^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me)\/([a-zA-Z0-9_+/?=&.-]+)$/i);
  if (tgDomainMatch && tgDomainMatch[1]) {
    const pathPart = tgDomainMatch[1].replace(/^\/+/, '');
    if (pathPart && !pathPart.includes('..')) {
      return `https://t.me/${pathPart}`;
    }
  }

  // @username handle
  const handleMatch = trimmed.match(/^@([a-zA-Z0-9_]{3,64})$/);
  if (handleMatch && handleMatch[1]) {
    return `https://t.me/${handleMatch[1]}`;
  }

  return undefined;
}

export function sanitizeExternalUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const tgNormalized = resolveTelegramUrl(trimmed);
  if (tgNormalized) return tgNormalized;

  if (/^viber:\/\//i.test(trimmed)) {
    return /^viber:\/\/[a-zA-Z0-9_./?=&+%:@-]+$/i.test(trimmed) ? trimmed : undefined;
  }

  if (/^tg:\/\//i.test(trimmed)) {
    return /^tg:\/\/[a-zA-Z0-9_./?=&+%:@-]+$/i.test(trimmed) ? trimmed : undefined;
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

export function isTelegramChannel(channel: Pick<CustomSupportChannel, 'label' | 'value' | 'url'>): boolean {
  const combined = `${channel.label || ''} ${channel.value || ''} ${channel.url || ''}`.toLowerCase();
  return (
    combined.includes('telegram') ||
    /\bt\.me\//i.test(combined) ||
    /\btelegram\.me\//i.test(combined) ||
    /\btg:\/\//i.test(combined) ||
    /\btg\b/.test((channel.label || '').toLowerCase())
  );
}

export function resolveChannelHref(
  channel: Pick<CustomSupportChannel, 'label' | 'value' | 'url'>,
): string | undefined {
  const fromUrl = sanitizeExternalUrl(channel.url);
  if (fromUrl) return fromUrl;

  if (isTelegramChannel(channel)) {
    const fromVal = resolveTelegramUrl(channel.value);
    if (fromVal) return fromVal;
    const bareHandle = (channel.value || '').trim().replace(/^@+/, '');
    if (/^[a-zA-Z0-9_]{3,64}$/.test(bareHandle)) {
      return `https://t.me/${bareHandle}`;
    }
  }

  // Also resolve bare Messenger / web URLs typed into value when url is empty
  if (channel.value && /^(?:https?:\/\/|m\.me\/|t\.me\/|telegram\.me\/|viber:\/\/)/i.test(channel.value.trim())) {
    return sanitizeExternalUrl(channel.value);
  }

  return undefined;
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
