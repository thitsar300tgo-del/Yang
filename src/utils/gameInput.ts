import type {
  GameInputMode,
  GameItem,
  GameLookupCode,
  GamePackage,
} from '../types/store.js';

export interface GameInputModeOption {
  value: GameInputMode;
  label: string;
  shortLabel: string;
  hint: string;
}

export const GAME_INPUT_MODE_OPTIONS: GameInputModeOption[] = [
  {
    value: 'id_only',
    label: 'ID Only (Player ID တစ်ခုတည်း)',
    shortLabel: 'ID Only',
    hint: 'Shows 1 input box: Player ID (e.g., PUBG, Free Fire, Sausage Man)',
  },
  {
    value: 'id_server',
    label: 'ID + Server ID (Player ID နှင့် Server ID)',
    shortLabel: 'ID + Server ID',
    hint: 'Shows 2 input boxes: Player ID + Server ID (e.g., Mobile Legends)',
  },
  {
    value: 'username_only',
    label: 'Username / Name Only (In-Game Username တစ်ခုတည်း)',
    shortLabel: 'Username / Name Only',
    hint: 'Shows 1 input box: In-Game Username (e.g., Roblox)',
  },
  {
    value: 'server_only',
    label: 'Server ID Only (Server ID တစ်ခုတည်း)',
    shortLabel: 'Server ID Only',
    hint: 'Shows 1 input box: Server / Zone ID only',
  },
  {
    value: 'none',
    label: 'No ID Required (ID မလိုအပ်ပါ)',
    shortLabel: 'No ID Required',
    hint: 'Hides ID inputs completely (e.g., Gift Cards & Vouchers)',
  },
];

export interface GameLookupCodeOption {
  value: GameLookupCode;
  label: string;
  hint: string;
}

export const GAME_LOOKUP_CODE_OPTIONS: GameLookupCodeOption[] = [
  {
    value: 'none',
    label: 'none — No Nickname Lookup',
    hint: 'Skip automatic player name checking',
  },
  {
    value: 'mlbb',
    label: 'mlbb — Mobile Legends: Bang Bang',
    hint: 'Checks Player ID + Zone ID via RapidAPI / Player Lookup API',
  },
  {
    value: 'freefire',
    label: 'freefire — Free Fire',
    hint: 'Checks Player ID via RapidAPI / Player Lookup API',
  },
  {
    value: 'pubg',
    label: 'pubg — PUBG Mobile',
    hint: 'Checks Player ID via RapidAPI / Player Lookup API',
  },
  {
    value: 'hok',
    label: 'hok — Honor of Kings',
    hint: 'Checks Player ID via RapidAPI / Player Lookup API',
  },
  {
    value: 'roblox',
    label: 'roblox — Roblox',
    hint: 'Checks Username via RapidAPI or official Roblox public API',
  },
  {
    value: 'sausageman',
    label: 'sausageman — Sausage Man',
    hint: 'Checks Player ID via RapidAPI / Player Lookup API',
  },
  {
    value: 'hsr',
    label: 'hsr — Honkai: Star Rail',
    hint: 'Checks UID + Server via RapidAPI / Player Lookup API',
  },
  {
    value: 'genshin',
    label: 'genshin — Genshin Impact',
    hint: 'Checks UID + Server via RapidAPI / Player Lookup API',
  },
  {
    value: 'bloodstrike',
    label: 'bloodstrike — Blood Strike',
    hint: 'Checks Player ID via RapidAPI / Player Lookup API',
  },
  {
    value: 'codm',
    label: 'codm — Call of Duty: Mobile',
    hint: 'Checks Player ID via RapidAPI / Player Lookup API',
  },
  {
    value: 'valorant',
    label: 'valorant — Valorant',
    hint: 'Checks Riot ID via RapidAPI / Player Lookup API',
  },
  {
    value: 'mcgg',
    label: 'mcgg — Magic Chess: Go Go',
    hint: 'Checks Player ID + Zone ID via RapidAPI / Player Lookup API',
  },
  {
    value: 'aov',
    label: 'aov — Arena of Valor',
    hint: 'Checks Player ID via RapidAPI / Player Lookup API',
  },
];

const VALID_INPUT_MODES = new Set<GameInputMode>([
  'id_only',
  'id_server',
  'username_only',
  'server_only',
  'none',
]);

const VALID_LOOKUP_CODES = new Set<GameLookupCode>([
  'mlbb',
  'pubg',
  'freefire',
  'hok',
  'roblox',
  'sausageman',
  'hsr',
  'genshin',
  'bloodstrike',
  'codm',
  'valorant',
  'mcgg',
  'aov',
  'none',
]);

export function normalizeGameInputMode(
  rawMode: unknown,
  fallbackHasServerId = true,
): GameInputMode {
  if (typeof rawMode === 'string' && VALID_INPUT_MODES.has(rawMode as GameInputMode)) {
    return rawMode as GameInputMode;
  }
  return fallbackHasServerId ? 'id_server' : 'id_only';
}

export function inferGameLookupCode(game: Partial<GameItem> | null | undefined): GameLookupCode {
  if (
    game?.lookupCode &&
    VALID_LOOKUP_CODES.has(game.lookupCode as GameLookupCode)
  ) {
    return game.lookupCode;
  }
  const haystack = `${game?.id || ''} ${game?.title || ''} ${game?.shortTitle || ''}`.toLowerCase();
  if (haystack.includes('mobile-legends') || haystack.includes('mobile legends') || haystack.includes('mlbb')) {
    return 'mlbb';
  }
  if (haystack.includes('roblox')) return 'roblox';
  if (haystack.includes('pubg')) return 'pubg';
  if (haystack.includes('free-fire') || haystack.includes('free fire') || haystack.includes('freefire')) {
    return 'freefire';
  }
  if (haystack.includes('honor-of-kings') || haystack.includes('honor of kings') || haystack.includes('hok')) {
    return 'hok';
  }
  if (haystack.includes('sausage-man') || haystack.includes('sausage man')) {
    return 'sausageman';
  }
  if (haystack.includes('honkai-star-rail') || haystack.includes('honkai star rail') || haystack.includes('hsr')) {
    return 'hsr';
  }
  if (haystack.includes('genshin')) return 'genshin';
  if (haystack.includes('blood-strike') || haystack.includes('blood strike') || haystack.includes('bloodstrike')) {
    return 'bloodstrike';
  }
  if (haystack.includes('codm') || haystack.includes('call of duty')) return 'codm';
  if (haystack.includes('valorant')) return 'valorant';
  if (haystack.includes('magic-chess') || haystack.includes('magic chess') || haystack.includes('mcgg')) {
    return 'mcgg';
  }
  if (haystack.includes('arena of valor') || haystack.includes('arena-of-valor')) return 'aov';
  return 'none';
}

export interface ResolvedGameInputConfig {
  inputMode: GameInputMode;
  lookupCode: GameLookupCode;
  showPrimaryInput: boolean;
  showServerInput: boolean;
  hasAnyInput: boolean;
  primaryLabel: string;
  primaryPlaceholder: string;
  serverLabel: string;
  serverPlaceholder: string;
  supportsLookup: boolean;
}

export function getDefaultLabelsForInputMode(mode: GameInputMode): {
  idLabel: string;
  idPlaceholder: string;
  serverIdLabel: string;
  serverIdPlaceholder: string;
} {
  switch (mode) {
    case 'username_only':
      return {
        idLabel: 'In-Game Username',
        idPlaceholder: 'Enter Roblox Username',
        serverIdLabel: 'Zone/Server ID',
        serverIdPlaceholder: 'Zone/Server ID',
      };
    case 'id_only':
      return {
        idLabel: 'Player ID',
        idPlaceholder: 'Enter Player ID',
        serverIdLabel: 'Zone/Server ID',
        serverIdPlaceholder: 'Zone/Server ID',
      };
    case 'server_only':
      return {
        idLabel: 'Player ID',
        idPlaceholder: 'Enter Player ID',
        serverIdLabel: 'Zone/Server ID',
        serverIdPlaceholder: 'Enter Server ID',
      };
    case 'none':
      return {
        idLabel: 'Voucher / Direct Top-Up',
        idPlaceholder: 'No ID Required',
        serverIdLabel: 'Zone/Server ID',
        serverIdPlaceholder: 'No Server Required',
      };
    case 'id_server':
    default:
      return {
        idLabel: 'Player ID',
        idPlaceholder: 'Enter Player ID',
        serverIdLabel: 'Zone/Server ID',
        serverIdPlaceholder: 'Zone/Server ID',
      };
  }
}

export function resolveGameInputConfig(
  game: Partial<GameItem> | null | undefined,
  pkg?: Partial<GamePackage> | null | undefined,
): ResolvedGameInputConfig {
  const gameMode = normalizeGameInputMode(
    game?.inputMode,
    game?.hasServerId !== false,
  );
  const hasPkgMode = Boolean(
    pkg?.inputMode && VALID_INPUT_MODES.has(pkg.inputMode as GameInputMode),
  );
  const inputMode = hasPkgMode
    ? normalizeGameInputMode(pkg?.inputMode, game?.hasServerId !== false)
    : gameMode;
  const isPkgModeOverride = Boolean(hasPkgMode && inputMode !== gameMode);

  const lookupCode = inferGameLookupCode(game);
  const defaults = getDefaultLabelsForInputMode(inputMode);

  const showPrimaryInput =
    inputMode === 'id_only' || inputMode === 'id_server' || inputMode === 'username_only';
  const showServerInput = inputMode === 'id_server' || inputMode === 'server_only';
  const hasAnyInput = inputMode !== 'none';

  const pkgIdLabel = typeof pkg?.idLabel === 'string' ? pkg.idLabel.trim() : '';
  const pkgIdPlaceholder =
    typeof pkg?.idPlaceholder === 'string' ? pkg.idPlaceholder.trim() : '';
  const pkgServerLabel =
    typeof pkg?.serverIdLabel === 'string' ? pkg.serverIdLabel.trim() : '';
  const pkgServerPlaceholder =
    typeof pkg?.serverIdPlaceholder === 'string' ? pkg.serverIdPlaceholder.trim() : '';

  const gameIdLabel = typeof game?.idLabel === 'string' ? game.idLabel.trim() : '';
  const gameIdPlaceholder =
    typeof game?.idPlaceholder === 'string' ? game.idPlaceholder.trim() : '';
  const gameServerLabel =
    typeof game?.serverIdLabel === 'string' ? game.serverIdLabel.trim() : '';
  const gameServerPlaceholder =
    typeof game?.serverIdPlaceholder === 'string' ? game.serverIdPlaceholder.trim() : '';

  const primaryLabel =
    pkgIdLabel || (isPkgModeOverride ? defaults.idLabel : gameIdLabel || defaults.idLabel);
  const primaryPlaceholder =
    pkgIdPlaceholder ||
    (pkgIdLabel
      ? `Enter ${pkgIdLabel}`
      : isPkgModeOverride
        ? defaults.idPlaceholder
        : gameIdPlaceholder || defaults.idPlaceholder);

  const serverLabel =
    pkgServerLabel ||
    (isPkgModeOverride ? defaults.serverIdLabel : gameServerLabel || defaults.serverIdLabel);
  const serverPlaceholder =
    pkgServerPlaceholder ||
    (pkgServerLabel
      ? `Enter ${pkgServerLabel}`
      : isPkgModeOverride
        ? defaults.serverIdPlaceholder
        : gameServerPlaceholder || defaults.serverIdPlaceholder);

  const lookupCompatible =
    lookupCode !== 'none' && (lookupCode !== 'mlbb' || inputMode === 'id_server');

  return {
    inputMode,
    lookupCode,
    showPrimaryInput,
    showServerInput,
    hasAnyInput,
    primaryLabel,
    primaryPlaceholder,
    serverLabel,
    serverPlaceholder,
    supportsLookup: hasAnyInput && lookupCompatible,
  };
}

export function formatOrderAccountValue(
  gameUserId: string,
  gameServerId?: string | null,
): string {
  const uid = (gameUserId || '').trim();
  const sid = (gameServerId || '').trim();
  if (!uid) return sid || '';
  if (uid === 'No ID Required') return 'No ID Required';
  if (sid && sid !== uid) {
    return `${uid} (${sid})`;
  }
  return uid;
}

