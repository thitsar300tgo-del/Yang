import type { GameInputMode, GameItem, GameLookupCode } from '../types/store.js';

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
    hint: 'Checks Player ID + Zone/Server ID',
  },
  {
    value: 'roblox',
    label: 'roblox — Roblox (Official Public API)',
    hint: 'Instant live Roblox username verification (no API key needed)',
  },
  {
    value: 'pubg',
    label: 'pubg — PUBG Mobile',
    hint: 'Uses configured lookup service (PLAYER_LOOKUP_API_URL / SMILEONE_API_URL)',
  },
  {
    value: 'freefire',
    label: 'freefire — Free Fire',
    hint: 'Uses configured lookup service (PLAYER_LOOKUP_API_URL / SMILEONE_API_URL)',
  },
  {
    value: 'hok',
    label: 'hok — Honor of Kings',
    hint: 'Uses configured lookup service (PLAYER_LOOKUP_API_URL / SMILEONE_API_URL)',
  },
  {
    value: 'sausageman',
    label: 'sausageman — Sausage Man',
    hint: 'Uses configured lookup service (PLAYER_LOOKUP_API_URL / SMILEONE_API_URL)',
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
  if (haystack.includes('free-fire') || haystack.includes('free fire')) return 'freefire';
  if (haystack.includes('honor-of-kings') || haystack.includes('honor of kings') || haystack.includes('hok')) {
    return 'hok';
  }
  if (haystack.includes('sausage-man') || haystack.includes('sausage man')) {
    return 'sausageman';
  }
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
): ResolvedGameInputConfig {
  const inputMode = normalizeGameInputMode(
    game?.inputMode,
    game?.hasServerId !== false,
  );
  const lookupCode = inferGameLookupCode(game);
  const defaults = getDefaultLabelsForInputMode(inputMode);

  const showPrimaryInput =
    inputMode === 'id_only' || inputMode === 'id_server' || inputMode === 'username_only';
  const showServerInput = inputMode === 'id_server' || inputMode === 'server_only';
  const hasAnyInput = inputMode !== 'none';

  const primaryLabel =
    typeof game?.idLabel === 'string' && game.idLabel.trim()
      ? game.idLabel.trim()
      : defaults.idLabel;
  const primaryPlaceholder =
    typeof game?.idPlaceholder === 'string' && game.idPlaceholder.trim()
      ? game.idPlaceholder.trim()
      : defaults.idPlaceholder;
  const serverLabel =
    typeof game?.serverIdLabel === 'string' && game.serverIdLabel.trim()
      ? game.serverIdLabel.trim()
      : defaults.serverIdLabel;
  const serverPlaceholder =
    typeof game?.serverIdPlaceholder === 'string' && game.serverIdPlaceholder.trim()
      ? game.serverIdPlaceholder.trim()
      : defaults.serverIdPlaceholder;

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
    supportsLookup: hasAnyInput && lookupCode !== 'none',
  };
}
