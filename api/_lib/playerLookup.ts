import net from 'node:net';

export interface PlayerLookupResult {
  statusCode: number;
  payload: {
    ok: boolean;
    success?: boolean;
    valid: boolean;
    found: boolean;
    nickname?: string;
    playerName?: string;
    region_code?: string;
    regionCode?: string;
    data?: {
      valid: boolean;
      nickname?: string;
      region_code?: string;
    };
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

const WRAPPER_KEYS = [
  'data',
  'result',
  'response',
  'payload',
  'body',
  'player',
  'user',
  'account',
  'profile',
  'info',
] as const;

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

function redactPotentialSecrets(text: string): string {
  return text
    .replace(/(bearer\s+)[a-z0-9._-]+/gi, '$1[REDACTED]')
    .replace(/((?:api[_-]?key|rapidapi[_-]?key|token|secret)\s*[:=]\s*)[^\s,;]+/gi, '$1[REDACTED]')
    .slice(0, 240);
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
  timeoutMs = 10000,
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

function parseResponseJson(rawText: string): unknown {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return null;
  try {
    let parsed: unknown = JSON.parse(cleaned);
    // Unwrap double-encoded JSON strings if any proxy returns JSON as a string
    for (let i = 0; i < 2 && typeof parsed === 'string'; i++) {
      const inner = parsed.trim();
      if (inner.startsWith('{') || inner.startsWith('[')) {
        parsed = JSON.parse(inner);
      } else {
        break;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function normalizeJsonRoot(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  if (Array.isArray(raw)) {
    const first = raw[0];
    return first && typeof first === 'object' && !Array.isArray(first)
      ? (first as Record<string, unknown>)
      : null;
  }
  return raw as Record<string, unknown>;
}

function parseBooleanLike(val: unknown): boolean | null {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') {
    if (val === 1) return true;
    if (val === 0) return false;
  }
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower === 'true' || lower === '1' || lower === 'yes') return true;
    if (lower === 'false' || lower === '0' || lower === 'no') return false;
  }
  return null;
}

function cleanNicknameValue(val: unknown, keyName: string, maxLen = 100): string | null {
  if (typeof val !== 'string' && typeof val !== 'number') return null;
  const clean = String(val).replace(/[\r\n\0]/g, '').trim();
  if (!clean || clean.length > maxLen) return null;
  const lower = clean.toLowerCase();
  if (['null', 'undefined', 'n/a', '-'].includes(lower)) {
    return null;
  }
  // Only filter status-like strings for generic fallback keys like `name`
  const isStrictNameKey = [
    'nickname',
    'nick_name',
    'nickName',
    'playerName',
    'player_name',
    'ign',
  ].includes(keyName);
  if (
    !isStrictNameKey &&
    ['ok', 'success', 'error', 'not found', 'failed', 'none', 'unknown'].includes(lower)
  ) {
    return null;
  }
  return clean;
}

function cleanRegionValue(val: unknown, maxLen = 40): string | null {
  if (typeof val !== 'string' && typeof val !== 'number') return null;
  const clean = String(val).replace(/[\r\n\0]/g, '').trim();
  if (!clean || clean.length > maxLen) return null;
  const lower = clean.toLowerCase();
  // Note: keep "NA" (North America) valid! Only reject explicit empty/null placeholders.
  if (['null', 'undefined', 'n/a', '-', 'none', 'unknown'].includes(lower)) {
    return null;
  }
  return clean;
}

function collectObjectsInPriorityOrder(
  root: unknown,
  maxDepth = 5,
): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];
  const seen = new Set<object>();

  const visit = (node: unknown, depth: number) => {
    const obj = normalizeJsonRoot(node);
    if (!obj || depth > maxDepth || seen.has(obj)) return;
    seen.add(obj);

    // Visit nested `data` / `result` / `response` wrappers BEFORE outer envelope
    // so `data.valid`, `data.nickname`, `data.region_code` always take priority.
    for (const key of WRAPPER_KEYS) {
      const child = obj[key];
      if (child && typeof child === 'object') {
        visit(child, depth + 1);
      }
    }

    results.push(obj);
  };

  visit(root, 0);
  return results;
}

function extractValidFlag(raw: unknown): boolean | null {
  const objects = collectObjectsInPriorityOrder(raw);
  for (const obj of objects) {
    for (const key of ['valid', 'is_valid', 'isValid']) {
      const parsed = parseBooleanLike(obj[key]);
      if (parsed !== null) return parsed;
    }
  }
  for (const obj of objects) {
    for (const key of ['found', 'exists']) {
      const parsed = parseBooleanLike(obj[key]);
      if (parsed !== null) return parsed;
    }
  }
  return null;
}

function extractPlayerNameFromJson(raw: unknown): string | null {
  const objects = collectObjectsInPriorityOrder(raw);
  const directKeys = [
    'nickname',
    'nick_name',
    'nickName',
    'playerName',
    'player_name',
    'username',
    'user_name',
    'role_name',
    'roleName',
    'ign',
    'displayName',
    'display_name',
    'name',
  ];

  for (const obj of objects) {
    for (const key of directKeys) {
      const clean = cleanNicknameValue(obj[key], key, 100);
      if (clean) return clean;
    }
  }
  return null;
}

function extractRegionCodeFromJson(raw: unknown): string | null {
  const objects = collectObjectsInPriorityOrder(raw);
  const regionKeys = [
    'region_code',
    'regionCode',
    'server_region',
    'serverRegion',
    'country_code',
    'countryCode',
    'server_code',
    'serverCode',
    'zone_code',
    'zoneCode',
    'region',
    'server_name',
    'serverName',
    'country',
  ];

  for (const obj of objects) {
    for (const key of regionKeys) {
      const clean = cleanRegionValue(obj[key], 40);
      if (clean) return clean;
    }
  }
  return null;
}

function extractUpstreamMessage(raw: unknown): string {
  const obj = normalizeJsonRoot(raw);
  if (!obj) return '';
  const data = normalizeJsonRoot(obj.data);
  const candidates = [
    data?.message,
    data?.error,
    obj.message,
    obj.error,
    obj.detail,
  ];
  for (const item of candidates) {
    if (typeof item === 'string' && item.trim()) {
      return redactPotentialSecrets(item.trim());
    }
  }
  return '';
}

function indicatesExplicitNotFound(raw: unknown): boolean {
  const obj = normalizeJsonRoot(raw);
  if (!obj) return false;
  const data = normalizeJsonRoot(obj.data);

  if (
    parseBooleanLike(obj.valid) === false ||
    parseBooleanLike(data?.valid) === false ||
    parseBooleanLike(obj.found) === false ||
    parseBooleanLike(data?.found) === false ||
    parseBooleanLike(obj.success) === false ||
    parseBooleanLike(obj.status) === false
  ) {
    return true;
  }
  const code = Number(obj.code);
  if (code === 404 || code === 400) return true;
  const msg = extractUpstreamMessage(obj).toLowerCase();
  return (
    msg.includes('not found') ||
    msg.includes('does not exist') ||
    msg.includes('invalid id') ||
    msg.includes('invalid player') ||
    msg.includes('invalid user') ||
    msg.includes('invalid zone')
  );
}

function describeObjectKeys(raw: unknown): string {
  const obj = normalizeJsonRoot(raw);
  if (!obj) return 'none';
  const topKeys = Object.keys(obj).slice(0, 10);
  const dataObj = normalizeJsonRoot(obj.data);
  const dataKeys = dataObj ? Object.keys(dataObj).slice(0, 10) : [];
  return dataKeys.length > 0
    ? `top=[${topKeys.join(',')}] data=[${dataKeys.join(',')}]`
    : `top=[${topKeys.join(',')}]`;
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
          success: true,
          valid: true,
          found: true,
          nickname: formatted,
          playerName: formatted,
          region_code: 'Global',
          regionCode: 'Global',
          data: {
            valid: true,
            nickname: formatted,
            region_code: 'Global',
          },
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
              success: true,
              valid: true,
              found: true,
              nickname: formatted,
              playerName: formatted,
              region_code: 'Global',
              regionCode: 'Global',
              data: {
                valid: true,
                nickname: formatted,
                region_code: 'Global',
              },
              gameCode: 'roblox',
              source: 'roblox_official_id',
            };
          }
        }
      }

      return {
        ok: true,
        success: false,
        valid: false,
        found: false,
        data: { valid: false },
        gameCode: 'roblox',
        source: 'roblox_official',
        message: 'Roblox username not found. Please check spelling.',
      };
    }

    return {
      ok: true,
      success: false,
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
      success: false,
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
      res = await fetchWithTimeout(filledUrl, { method: 'GET', headers }, 10000);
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
        10000,
      );

      if (res.status === 405) {
        const getUrl = new URL(rawTemplate);
        getUrl.searchParams.set('game', params.gameCode);
        getUrl.searchParams.set('player_id', params.userId);
        if (params.serverId) {
          getUrl.searchParams.set('zone_id', params.serverId);
        }
        res = await fetchWithTimeout(getUrl.toString(), { method: 'GET', headers }, 10000);
      }
    }

    const rawText = await res.text().catch(() => '');
    const json = parseResponseJson(rawText);
    if (!json || typeof json !== 'object') {
      console.warn(
        `[playerLookup] Upstream returned non-JSON HTTP ${res.status} (${params.baseUrl.hostname}) game=${params.gameCode} hasZone=${Boolean(params.serverId)} bodyLen=${rawText.length}`,
      );
      return { handled: false };
    }

    const explicitValid = extractValidFlag(json);
    const nickname = extractPlayerNameFromJson(json);
    const regionCode = extractRegionCodeFromJson(json);
    const rawMsg = extractUpstreamMessage(json);
    const keyShape = describeObjectKeys(json);

    // 1. Explicit valid: true (or outer success: true with parsed nickname/region)
    const rootObj = normalizeJsonRoot(json);
    const outerSuccess = parseBooleanLike(rootObj?.success);

    if (
      explicitValid === true ||
      (explicitValid === null &&
        res.ok &&
        (nickname || regionCode) &&
        (outerSuccess !== false || Boolean(nickname)))
    ) {
      return {
        handled: true,
        result: {
          ok: true,
          success: true,
          valid: true,
          found: true,
          ...(nickname ? { nickname, playerName: nickname } : {}),
          ...(regionCode ? { region_code: regionCode, regionCode } : {}),
          data: {
            valid: true,
            ...(nickname ? { nickname } : {}),
            ...(regionCode ? { region_code: regionCode } : {}),
          },
          gameCode: params.gameCode,
          source: params.sourceLabel,
        },
      };
    }

    // 2. Upstream auth / rate-limit / server errors should degrade gracefully as unavailable (not "Not found")
    if (res.status === 401 || res.status === 403 || res.status === 429 || res.status >= 500) {
      console.warn(
        `[playerLookup] Upstream service HTTP ${res.status} (${params.baseUrl.hostname}) game=${params.gameCode} hasZone=${Boolean(params.serverId)} keys=${keyShape} msg=${rawMsg || 'none'}`,
      );
      return { handled: false };
    }

    // 3. Explicit valid: false or explicit player-not-found response
    if (explicitValid === false || indicatesExplicitNotFound(json) || res.status === 404) {
      console.info(
        `[playerLookup] Player not valid/found HTTP ${res.status} (${params.baseUrl.hostname}) game=${params.gameCode} hasZone=${Boolean(params.serverId)} valid=${String(explicitValid)} hasNick=${Boolean(nickname)} hasRegion=${Boolean(regionCode)} keys=${keyShape} msg=${rawMsg || 'none'}`,
      );
      return {
        handled: true,
        result: {
          ok: true,
          success: false,
          valid: false,
          found: false,
          ...(nickname ? { nickname, playerName: nickname } : {}),
          ...(regionCode ? { region_code: regionCode, regionCode } : {}),
          data: {
            valid: false,
            ...(nickname ? { nickname } : {}),
            ...(regionCode ? { region_code: regionCode } : {}),
          },
          gameCode: params.gameCode,
          source: params.sourceLabel,
          message:
            rawMsg && !rawMsg.toLowerCase().includes('api key')
              ? rawMsg
              : 'Player ID could not be verified. Please double-check your ID / Zone ID, or continue placing your order.',
        },
      };
    }

    console.warn(
      `[playerLookup] Unrecognized upstream payload HTTP ${res.status} (${params.baseUrl.hostname}) game=${params.gameCode} hasZone=${Boolean(params.serverId)} valid=${String(explicitValid)} hasNick=${Boolean(nickname)} hasRegion=${Boolean(regionCode)} keys=${keyShape} msg=${rawMsg || 'none'}`,
    );
    return { handled: false };
  } catch (err) {
    console.warn(
      `[playerLookup] Upstream request failed (${params.baseUrl.hostname}) game=${params.gameCode} hasZone=${Boolean(params.serverId)}:`,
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
        success: false,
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
        success: false,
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
        success: false,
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

  // Only cache confirmed valid lookups so re-checks after temporary errors or fixes always run live
  const storeCache = (payload: PlayerLookupResult['payload']) => {
    if (payload.valid && payload.found && !payload.unavailable) {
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
  } else {
    console.info(
      `[playerLookup] PLAYER_LOOKUP_API_URL is unset or invalid; falling back for game=${gameCode}`,
    );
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
      success: false,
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
