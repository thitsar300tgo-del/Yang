import type { AvatarPreset, UserAccount } from '../types/store';
import { sanitizeMediaUrl } from './crypto';

export function getUserInitials(name?: string | null): string {
  const clean = typeof name === 'string' ? name.trim() : '';
  if (!clean) return 'U';
  return clean.slice(0, 2).toUpperCase();
}

export function sanitizeAvatarPresets(raw: unknown): AvatarPreset[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const result: AvatarPreset[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
    const rawUrl =
      typeof obj.imageUrl === 'string'
        ? obj.imageUrl
        : typeof obj.image_url === 'string'
          ? obj.image_url
          : undefined;
    const cleanUrl = sanitizeMediaUrl(rawUrl);
    if (!rawId || !cleanUrl || seenIds.has(rawId)) continue;
    seenIds.add(rawId);

    const rawName = typeof obj.name === 'string' ? obj.name.trim() : '';
    const isActive =
      typeof obj.isActive === 'boolean'
        ? obj.isActive
        : typeof obj.enabled === 'boolean'
          ? obj.enabled
          : true;

    result.push({
      id: rawId,
      name: rawName || 'Avatar',
      imageUrl: cleanUrl,
      isActive,
      ...(typeof obj.createdAt === 'string' && obj.createdAt.trim()
        ? { createdAt: obj.createdAt.trim() }
        : {}),
    });
  }

  return result;
}

export function getActiveAvatarPresets(presets?: AvatarPreset[]): AvatarPreset[] {
  return sanitizeAvatarPresets(presets).filter((preset) => preset.isActive);
}

export function resolveCustomerAvatar(
  user?: Pick<UserAccount, 'name' | 'avatarId' | 'avatarUrl'> | null,
  presets?: AvatarPreset[],
): {
  imageUrl?: string;
  preset?: AvatarPreset;
  initials: string;
} {
  const initials = getUserInitials(user?.name);
  if (!user) {
    return { initials };
  }

  const allPresets = sanitizeAvatarPresets(presets);
  const activePresets = allPresets.filter((p) => p.isActive);
  const targetId = typeof user.avatarId === 'string' ? user.avatarId.trim() : '';

  if (targetId) {
    const activeMatch = activePresets.find((p) => p.id === targetId);
    if (activeMatch) {
      return {
        imageUrl: activeMatch.imageUrl,
        preset: activeMatch,
        initials,
      };
    }
    const anyMatch = allPresets.find((p) => p.id === targetId);
    if (anyMatch && anyMatch.isActive) {
      return {
        imageUrl: anyMatch.imageUrl,
        preset: anyMatch,
        initials,
      };
    }
  }

  const directUrl = sanitizeMediaUrl(user.avatarUrl);
  if (directUrl) {
    const urlMatch = activePresets.find((p) => p.imageUrl === directUrl);
    return {
      imageUrl: directUrl,
      preset: urlMatch,
      initials,
    };
  }

  return { initials };
}
