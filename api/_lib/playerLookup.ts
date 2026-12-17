import net from 'node:net';

export interface PlayerLookupResult {
  statusCode: number;
  payload: {
    ok: boolean;
    valid: boolean;
    found: boolean;
    nickname?: string;
    playerName?: string;
    region_code?: string;
    regionCode?: string;
    gameCode: string;
    source?: string;
    unavailable?: boolean;
    message?: string;
  };
}

const LOOKUP_CACHE = new Map<
  string,
  { expiresAt: number; payload: PlayerLookupResult['payload'] }
>();
const CACHE_TTL_MS = 120_000;

function cleanEnvValue(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function sanitizeInputField(raw: unknown, maxLen = 80): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw)
    .replace(/[\r\n\0<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function normalizeGameCode(raw: unknown): string {
  if (typeof raw !== 'string') return 'none';
  const clean = raw.trim().toLowerCase();
  if (!clean || clean === 'none' || clean === 'null' || clean === 'undefined') {
    return 'none';
  }
  const compact = clean.replace(/[\s_-]+/g, '');
  if (compact === 'mlbb' || compact === 'mobilelegends' || compact.includes('mobilelegend')) {
    return 'mlbb';
  }
  if (compact === 'freefire' || compact === 'ff' || compact.includes('freefire')) {
    return 'freefire';
  }
  if (compact === 'pubg' || compact === 'pubgm' || compact === 'pubgmobile') {
    return 'pubg';
  }
  if (compact === 'hok' || compact === 'honorofkings') {
    return 'hok';
  }
  if (compact === 'roblox') {
    return 'roblox';
  }
  if (compact === 'sausageman') {
    return 'sausageman';
  }
  if (compact === 'hsr' || compact === 'honkaistarrail') {
    return 'hsr';
  }
  if (compact === 'genshin' || compact === 'genshinimpact') {
    return 'genshin';
  }
  if (compact === 'bloodstrike') {
    return 'bloodstrike';
  }
  if (compact === 'codm' || compact === 'callofdutymobile') {
    return 'codm';
  }
  if (compact === 'valorant') {
    return 'valorant';
  }
  if (compact === 'mcgg' || compact === 'magicchess' || compact === 'magicchessgogo') {
    return 'mcgg';
  }
  if (compact === 'aov' || compact === 'arenaofvalor') {
    return 'aov';
  }
  const safeSlug = clean.replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  return safeSlug || 'none';
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  if (!lower) return true;
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map((n) => Number(n));
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  }
  if (ipVersion === 6) {
    if (
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80')
    ) {
      return true;
    }
  }
  return false;
}

function parseValidatedUpstreamUrl(rawUrl: string | undefined): URL | null {
  const trimmed = cleanEnvValue(rawUrl);
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (isPrivateOrBlockedHost(parsed.hostname)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 6500,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function cleanDisplayValue(val: unknown, maxLen = 100): string | null {
  if (typeof val !== 'string' && typeof val !== 'number') return null;
  const clean = String(val).replace(/[\r\n\0<>]/g, '').trim();
  if (!clean || clean.length > maxLen) return null;
  const lower = clean.toLowerCase();
  if (
    [
      'null',
      'undefined',
      'n/a',
      'na',
      'none',
      'unknown',
      '-',
      'ok',
      'success',
      'error',
      'not found',
      'failed',
    ].includes(lower)
  ) {
    return null;
  }
  return clean;
}

function extractValidFlag(raw: unknown): boolean | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const data =
    obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : null;
  const result =
    obj.result && typeof obj.result === 'object' && !Array.isArray(obj.result)
      ? (obj.result as Record<string, unknown>)
      : null;

  if (data && typeof data.valid === 'boolean') return data.valid;
  if (typeof obj.valid === 'boolean') return obj.valid;
  if (result && typeof result.valid === 'boolean') return result.valid;
  if (data && typeof data.found === 'boolean') return data.found;
  if (typeof obj.found === 'boolean') return obj.found;
  return null;
}

function extractPlayerNameFromJson(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const directKeys = [
    'nickname',
    'nick_name',
    'playerName',
    'player_name',
    'username',
    'role_name',
    'roleName',
    'ign',
    'displayName',
    'name',
  ];

  // Prioritize `data.nickname` / nested `data` before root keys
  for (const nestedKey of ['data', 'result', 'player', 'user']) {
    const nested = obj[nestedKey];
    if (Array.isArray(nested) && nested.length > 0) {
      const fromFirst = extractPlayerNameFromJson(nested[0]);
      if (fromFirst) return fromFirst;
    } else if (nested && typeof nested === 'object') {
      const fromNested = extractPlayerNameFromJson(nested);
      if (fromNested) return fromNested;
    }
  }

  for (const key of directKeys) {
    const clean = cleanDisplayValue(obj[key], 100);
    if (clean) return clean;
  }

  return null;
}

function extractRegionCodeFromJson(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  for (const nestedKey of ['data', 'result', 'player', 'user']) {
    const nested = obj[nestedKey];
    if (Array.isArray(nested) && nested.length > 0) {
      const fromFirst = extractRegionCodeFromJson(nested[0]);
      if (fromFirst) return fromFirst;
    } else if (nested && typeof nested === 'object') {
      const fromNested = extractRegionCodeFromJson(nested);
      if (fromNested) return fromNested;
    }
  }

  const regionKeys = [
    'region_code',
    'regionCode',
    'server_region',
    'serverRegion',
    'country_code',
    'countryCode',
    'region',
    'server_name',
    'serverName',
    'country',
  ];

  for (const key of regionKeys) {
    const clean = cleanDisplayValue(obj[key], 40);
    if (clean) return clean;
  }

  return null;
}

function indicatesExplicitNotFound(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  const data =
    obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : null;

  if (
    obj.valid === false ||
    data?.valid === false ||
    obj.found === false ||
    data?.found === false ||
    obj.success === false ||
    obj.status === false
  ) {
    return true;
  }
  const code = Number(obj.code);
  if (code === 404 || code === 400) return true;
  const msg = typeof obj.message === 'string' ? obj.message.toLowerCase() : '';
  const err = typeof obj.error === 'string' ? obj.error.toLowerCase() : '';
  return (
    msg.includes('not found') ||
    msg.includes('does not exist') ||
    msg.includes('invalid id') ||
    msg.includes('invalid player') ||
    err.includes('not found')
  );
}

async function lookupRobloxPlayer(cleanUserId: string): Promise<PlayerLookupResult['payload']> {
  try {
    const res = await fetchWithTimeout(
      'https://users.roblox.com/v1/usernames/users',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          usernames: [cleanUserId],
          excludeBannedUsers: false,
        }),
      },
      5000,
    );

    if (res.ok) {
      const json = (await res.json().catch(() => null)) as {
        data?: Array<{
          id?: number;
          name?: string;
          displayName?: string;
          requestedUsername?: string;
        }>;
      } | null;

      const match = Array.isArray(json?.data) ? json.data[0] : undefined;
      if (match?.name) {
        const displayName = match.displayName?.trim();
        const username = match.name.trim();
        const formatted =
          displayName && displayName.toLowerCase() !== username.toLowerCase()
            ? `${displayName} (@${username})`
            : username;
        return {
          ok: true,
          valid: true,
          found: true,
          nickname: formatted,
          playerName: formatted,
          region_code: 'Global',
          regionCode: 'Global',
          gameCode: 'roblox',
          source: 'roblox_official',
        };
      }

      // Optional fallback: if user entered a numeric Roblox User ID
      if (/^\d{2,15}$/.test(cleanUserId)) {
        const byIdRes = await fetchWithTimeout(
          `https://users.roblox.com/v1/users/${encodeURIComponent(cleanUserId)}`,
          { method: 'GET', headers: { Accept: 'application/json' } },
          4500,
        );
        if (byIdRes.ok) {
          const byIdJson = (await byIdRes.json().catch(() => null)) as {
            id?: number;
            name?: string;
            displayName?: string;
          } | null;
          if (byIdJson?.name) {
            const displayName = byIdJson.displayName?.trim();
            const username = byIdJson.name.trim();
            const formatted =
              displayName && displayName.toLowerCase() !== username.toLowerCase()
                ? `${displayName} (@${username})`
                : username;
            return {
              ok: true,
              valid: true,
              found: true,
              nickname: formatted,
              playerName: formatted,
              region_code: 'Global',
              regionCode: 'Global',
              gameCode: 'roblox',
              source: 'roblox_official_id',
            };
          }
        }
      }

      return {
        ok: true,
        valid: false,
        found: false,
        gameCode: 'roblox',
        source: 'roblox_official',
        message: 'Roblox username not found. Please check spelling.',
      };
    }

    return {
      ok: true,
      valid: false,
      found: false,
      unavailable: true,
      gameCode: 'roblox',
      message:
        'Roblox name verification is temporarily busy. Please verify your username and proceed with your order.',
    };
  } catch {
    return {
      ok: true,
      valid: false,
      found: false,
      unavailable: true,
      gameCode: 'roblox',
      message:
        'Unable to reach Roblox lookup service right now. You can still submit your order normally.',
    };
  }
}

async function lookupViaConfiguredApi(params: {
  baseUrl: URL;
  apiKey?: string;
  gameCode: string;
  userId: string;
  serverId: string;
  region: string;
  sourceLabel: string;
}): Promise<{ handled: boolean; result?: PlayerLookupResult['payload'] }> {
  const rawTemplate = params.baseUrl.toString();
  const hasPlaceholders =
    rawTemplate.includes('{userId}') ||
    rawTemplate.includes('{playerId}') ||
    rawTemplate.includes('{player_id}') ||
    rawTemplate.includes('{game}') ||
    rawTemplate.includes('{serverId}') ||
    rawTemplate.includes('{zoneId}') ||
    rawTemplate.includes('{zone_id}');

  const isRapidApi = params.baseUrl.hostname.toLowerCase().includes('rapidapi');
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (params.apiKey) {
    headers['X-RapidAPI-Key'] = params.apiKey;
    headers['X-RapidAPI-Host'] = params.baseUrl.hostname;
    if (!isRapidApi) {
      headers.Authorization = `Bearer ${params.apiKey}`;
      headers['x-api-key'] = params.apiKey;
    }
  } else if (isRapidApi) {
    console.warn(
      '[playerLookup] PLAYER_LOOKUP RapidAPI key is missing while PLAYER_LOOKUP_API_URL points to RapidAPI.',
    );
  }

  try {
    let res: Response;
    if (hasPlaceholders) {
      const filledUrl = rawTemplate
        .replace(/\{game\}/g, encodeURIComponent(params.gameCode))
        .replace(/\{userId\}/g, encodeURIComponent(params.userId))
        .replace(/\{playerId\}/g, encodeURIComponent(params.userId))
        .replace(/\{player_id\}/g, encodeURIComponent(params.userId))
        .replace(/\{serverId\}/g, encodeURIComponent(params.serverId))
        .replace(/\{zoneId\}/g, encodeURIComponent(params.serverId))
        .replace(/\{zone_id\}/g, encodeURIComponent(params.serverId))
        .replace(/\{region\}/g, encodeURIComponent(params.region));
      res = await fetchWithTimeout(filledUrl, { method: 'GET', headers }, 6500);
    } else {
      const requestBody: Record<string, string> = {
        game: params.gameCode,
        player_id: params.userId,
      };
      if (params.serverId) {
        requestBody.zone_id = params.serverId;
      }

      res = await fetchWithTimeout(
        rawTemplate,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(requestBody),
        },
        6500,
      );

      if (res.status === 405) {
        const getUrl = new URL(rawTemplate);
        getUrl.searchParams.set('game', params.gameCode);
        getUrl.searchParams.set('player_id', params.userId);
        if (params.serverId) {
          getUrl.searchParams.set('zone_id', params.serverId);
        }
        res = await fetchWithTimeout(getUrl.toString(), { method: 'GET', headers }, 6500);
      }
    }

    const json = await res.json().catch(() => null);
    if (!json || typeof json !== 'object') {
      console.warn(
        `[playerLookup] Upstream returned non-JSON HTTP ${res.status} for game=${params.gameCode}`,
      );
      return { handled: false };
    }

    const obj = json as Record<string, unknown>;
    const explicitValid = extractValidFlag(json);
    const nickname = extractPlayerNameFromJson(json);
    const regionCode = extractRegionCodeFromJson(json);
    const rawMsg =
      typeof obj.message === 'string'
        ? obj.message.trim()
        : typeof obj.error === 'string'
          ? obj.error.trim()
          : '';

    // RapidAPI explicitly reports valid: false
    if (explicitValid === false) {
      return {
        handled: true,
        result: {
          ok: true,
          valid: false,
          found: false,
          ...(nickname ? { nickname, playerName: nickname } : {}),
          ...(regionCode ? { region_code: regionCode, regionCode } : {}),
          gameCode: params.gameCode,
          source: params.sourceLabel,
          message:
            rawMsg && !rawMsg.toLowerCase().includes('api key')
              ? rawMsg
              : 'Player ID could not be verified. Please double-check your ID / Zone ID, or continue placing your order.',
        },
      };
    }

    // RapidAPI explicitly reports valid: true (or returned nickname/region cleanly)
    if (explicitValid === true || (res.ok && (nickname || regionCode) && !indicatesExplicitNotFound(json))) {
      return {
        handled: true,
        result: {
          ok: true,
          valid: true,
          found: true,
          ...(nickname ? { nickname, playerName: nickname } : {}),
          ...(regionCode ? { region_code: regionCode, regionCode } : {}),
          gameCode: params.gameCode,
          source: params.sourceLabel,
        },
      };
    }

    if (indicatesExplicitNotFound(json) || res.status === 404) {
      return {
        handled: true,
        result: {
          ok: true,
          valid: false,
          found: false,
          gameCode: params.gameCode,
          source: params.sourceLabel,
          message:
            'Player ID not found. Please double-check your ID / Zone ID, or continue placing your order.',
        },
      };
    }

    console.warn(
      `[playerLookup] Unhandled upstream response HTTP ${res.status} for game=${params.gameCode}: ${rawMsg || 'no details'}`,
    );
    return { handled: false };
  } catch (err) {
    console.warn(
      `[playerLookup] Upstream request failed for game=${params.gameCode}:`,
      err instanceof Error ? err.message : 'Unknown error',
    );
    return { handled: false };
  }
}

export async function handlePlayerLookup(rawInput: unknown): Promise<PlayerLookupResult> {
  const src = (rawInput && typeof rawInput === 'object' ? rawInput : {}) as Record<
    string,
    unknown
  >;

  const gameCode = normalizeGameCode(src.game ?? src.gameCode ?? src.lookupCode);
  const userId = sanitizeInputField(
    src.player_id ?? src.userId ?? src.playerId ?? src.id,
  );
  const serverId = sanitizeInputField(
    src.zone_id ?? src.serverId ?? src.zoneId ?? src.server,
  );
  const region = sanitizeInputField(src.region || 'Global', 24) || 'Global';

  if (gameCode === 'none') {
    return {
      statusCode: 200,
      payload: {
        ok: true,
        valid: false,
        found: false,
        unavailable: true,
        gameCode: 'none',
        message: 'Nickname lookup is not enabled for this game.',
      },
    };
  }

  if (!userId && !serverId) {
    return {
      statusCode: 400,
      payload: {
        ok: false,
        valid: false,
        found: false,
        gameCode,
        message: 'Player ID or username is required.',
      },
    };
  }

  if (gameCode === 'mlbb' && (!userId || !serverId)) {
    return {
      statusCode: 400,
      payload: {
        ok: false,
        valid: false,
        found: false,
        gameCode,
        message: 'Both Player ID and Zone/Server ID are required for Mobile Legends.',
      },
    };
  }

  const cacheKey = `${gameCode}::${userId.toLowerCase()}::${serverId.toLowerCase()}::${region}`;
  const cached = LOOKUP_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { statusCode: 200, payload: cached.payload };
  }

  const storeCache = (payload: PlayerLookupResult['payload']) => {
    if (!payload.unavailable) {
      if (LOOKUP_CACHE.size >= 200) {
        const oldestKey = LOOKUP_CACHE.keys().next().value;
        if (oldestKey) LOOKUP_CACHE.delete(oldestKey);
      }
      LOOKUP_CACHE.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload });
    }
    return { statusCode: 200, payload };
  };

  // 1. Configurable RapidAPI / Player Lookup API (PLAYER_LOOKUP_API_URL + PLAYER_LOOKUP)
  const customLookupUrl = parseValidatedUpstreamUrl(process.env.PLAYER_LOOKUP_API_URL);
  const apiKey =
    cleanEnvValue(process.env.PLAYER_LOOKUP) ||
    cleanEnvValue(process.env.PLAYER_LOOKUP_API_KEY) ||
    cleanEnvValue(process.env.RAPIDAPI_KEY) ||
    undefined;

  if (customLookupUrl) {
    const customRes = await lookupViaConfiguredApi({
      baseUrl: customLookupUrl,
      apiKey,
      gameCode,
      userId,
      serverId,
      region,
      sourceLabel: 'player_lookup_api',
    });
    if (customRes.handled && customRes.result) {
      if (gameCode === 'roblox' && !customRes.result.valid) {
        const robloxFallback = await lookupRobloxPlayer(userId);
        if (robloxFallback.valid) {
          return storeCache(robloxFallback);
        }
      }
      return storeCache(customRes.result);
    }
  }

  // 2. Official Roblox Public Users API fallback
  if (gameCode === 'roblox') {
    const robloxRes = await lookupRobloxPlayer(userId);
    return storeCache(robloxRes);
  }

  // 3. Graceful non-blocking unavailable status so manual orders can always proceed
  return {
    statusCode: 200,
    payload: {
      ok: true,
      valid: false,
      found: false,
      unavailable: true,
      gameCode,
      message: customLookupUrl
        ? 'Live nickname & region check is currently unavailable. Please double-check your ID and continue with your order.'
        : 'Player Lookup API is not configured yet (PLAYER_LOOKUP_API_URL). Please double-check your ID and continue with your order.',
    },
  };
}
