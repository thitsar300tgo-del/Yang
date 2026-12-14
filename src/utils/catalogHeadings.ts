import type { GameItem, GamePackage, ServerRegion } from '../types/store';

export const PRESET_SECTION_HEADINGS = [
  'Packs',
  'Small Diamond',
  'Big Diamond',
  '2x Diamond',
  'Weekly / Twilight Pass',
] as const;

export function resolvePackageSectionHeading(
  pkg: Pick<GamePackage, 'sectionHeading' | 'category'>,
): string {
  const custom =
    typeof pkg.sectionHeading === 'string' ? pkg.sectionHeading.trim() : '';
  if (custom) return custom;
  return pkg.category === 'small_diamond' ? 'Small Diamond' : 'Packs';
}

export function inferPackageCategoryFromHeading(
  heading: string,
): 'packs' | 'small_diamond' {
  return heading.trim().toLowerCase() === 'small diamond'
    ? 'small_diamond'
    : 'packs';
}

export function collectGameSectionHeadings(
  game: GameItem | undefined,
  server?: ServerRegion,
): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (raw: string | undefined) => {
    const clean = typeof raw === 'string' ? raw.trim() : '';
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    ordered.push(clean);
  };

  if (game) {
    if (Array.isArray(game.sectionHeadings)) {
      game.sectionHeadings.forEach((h) => pushUnique(h));
    }
    const targetServers: ServerRegion[] = server
      ? [server]
      : ['Global', 'Myanmar'];
    targetServers.forEach((srv) => {
      (game.packages?.[srv] || []).forEach((pkg) => {
        if (pkg) pushUnique(resolvePackageSectionHeading(pkg));
      });
    });
  }

  return ordered;
}

export function groupPackagesBySectionHeading(
  packages: GamePackage[],
  configuredHeadings?: string[],
): Array<{ heading: string; items: GamePackage[] }> {
  const buckets = new Map<string, { heading: string; items: GamePackage[] }>();

  for (const pkg of packages) {
    if (!pkg) continue;
    const heading = resolvePackageSectionHeading(pkg);
    const key = heading.toLowerCase();
    const existing = buckets.get(key);
    if (existing) {
      existing.items.push(pkg);
    } else {
      buckets.set(key, { heading, items: [pkg] });
    }
  }

  const orderedGroups: Array<{ heading: string; items: GamePackage[] }> = [];
  const usedKeys = new Set<string>();

  if (Array.isArray(configuredHeadings)) {
    for (const rawHeading of configuredHeadings) {
      const clean = typeof rawHeading === 'string' ? rawHeading.trim() : '';
      if (!clean) continue;
      const key = clean.toLowerCase();
      const bucket = buckets.get(key);
      if (bucket && !usedKeys.has(key)) {
        usedKeys.add(key);
        orderedGroups.push({
          heading: clean,
          items: bucket.items,
        });
      }
    }
  }

  for (const [key, bucket] of buckets.entries()) {
    if (!usedKeys.has(key)) {
      usedKeys.add(key);
      orderedGroups.push(bucket);
    }
  }

  return orderedGroups;
}
