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

const DEFAULT_RAPIDAPI_CHECK_URL =
  'https://game-id-checker-api.p.rapidapi.com/checkPlayer';

const LOOKUP_CACHE = new Map<
  string,
  { expiresAt: number; payload: PlayerLookupResult['payload'] }
>();
const RESOLVED_ENDPOINT_CACHE = new Map<string, string>();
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

const GAME_CODE_FALLBACK_ALIASES: Record<string, string[]> = {
  pubg: ['pubgm'],
  freefire: ['ff', 'free_fire'],
  hok: ['honor_of_kings', 'honor-of-kings'],
  hsr: ['honkai_star_rail', 'honkai-star-rail'],
  genshin: ['genshin_impact', 'genshin-impact'],
  bloodstrike: ['blood_strike', 'blood-strike'],
  mcgg: ['magic_chess', 'magic-chess'],
  sausageman: ['sausage_man', 'sausage-man'],
  aov: ['arena_of_valor', 'arena-of-valor'],
  codm: ['cod_mobile', 'call_of_duty_mobile'],
};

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

function cleanRapidApiKey(raw: string | undefined): string {
  let cleaned = cleanEnvValue(raw);
  if (!cleaned) return '';
  cleaned = cleaned
    .replace(/^x-rapidapi-key\s*:\s*/i, '')
    .replace(/^bearer\s+/i, '')
    .trim();
  return cleaned;
}

function sanitizeInputField(raw: unknown, maxLen = 80): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw)
    .replace(/[\r\n\0<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function cleanZoneIdInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Handle common copy-pasted Zone IDs like "(1234)" -> "1234"
  const parenDigits = /^\((\d{1,12})\)$/.exec(trimmed);
  if (parenDigits?.[1]) {
    return parenDigits[1];
  }
  return trimmed;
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
    // Strip trailing slash from non-root pathnames so POST requests never hit 301/308 redirects
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.replace(/\/+$/, '');
    }
    // If bare RapidAPI host is provided without an endpoint path, target /checkPlayer
    if (
      parsed.pathname === '/' &&
      parsed.hostname.toLowerCase() === 'game-id-checker-api.p.rapidapi.com'
    ) {
      parsed.pathname = '/checkPlayer';
    }
    return parsed;
  } catch {
    return null;
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 18000,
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

function extractUpstreamErrorCode(raw: unknown): string {
  const obj = normalizeJsonRoot(raw);
  if (!obj) return '';
  const errObj = normalizeJsonRoot(obj.error);
  const dataObj = normalizeJsonRoot(obj.data);
  const candidates = [errObj?.code, dataObj?.code, obj.code, errObj?.type];
  for (const item of candidates) {
    if (typeof item === 'string' && item.trim()) {
      return item.trim().slice(0, 60);
    }
    if (typeof item === 'number' && Number.isFinite(item)) {
      return String(item);
    }
  }
  return '';
}

function extractUpstreamMessage(raw: unknown): string {
  const obj = normalizeJsonRoot(raw);
  if (!obj) return '';
  const data = normalizeJsonRoot(obj.data);
  const errObj = normalizeJsonRoot(obj.error);
  const dataErrObj = normalizeJsonRoot(data?.error);
  const candidates: unknown[] = [
    data?.message,
    dataErrObj?.message,
    data?.error,
    errObj?.message,
    errObj?.detail,
    errObj?.title,
    errObj?.error,
    obj.message,
    obj.error,
    obj.detail,
  ];
  for (const item of candidates) {
    if (typeof item === 'string' && item.trim()) {
      return redactPotentialSecrets(item.trim());
    }
  }
  // Handle structured validation details array like error.details = [{ message: "..." }]
  const details = errObj?.details ?? obj.details;
  if (Array.isArray(details) && details.length > 0) {
    const first = details[0];
    if (typeof first === 'string' && first.trim()) {
      return redactPotentialSecrets(first.trim());
    }
    const firstObj = normalizeJsonRoot(first);
    if (typeof firstObj?.message === 'string' && firstObj.message.trim()) {
      return redactPotentialSecrets(firstObj.message.trim());
    }
  }
  return '';
}

function isEndpointOrGatewayError(status: number, msg: string): boolean {
  const lower = msg.toLowerCase();
  if (
    lower.includes('endpoint') ||
    lower.includes('cannot post') ||
    lower.includes('cannot get') ||
    lower.includes('route not found') ||
    lower.includes('not subscribed') ||
    lower.includes('api key') ||
    lower.includes('rapidapi')
  ) {
    return true;
  }
  if (status === 404 && (lower === 'not found' || lower === 'page not found' || !lower)) {
    return true;
  }
  return false;
}

function isUnsupportedGameError(msg: string, errorCode = ''): boolean {
  const lower = msg.toLowerCase();
  const codeLower = errorCode.toLowerCase();
  return (
    lower.includes('unsupported game') ||
    lower.includes('game not supported') ||
    lower.includes('invalid game') ||
    lower.includes('unknown game') ||
    lower.includes('game not found') ||
    codeLower.includes('unsupported_game') ||
    codeLower.includes('invalid_game')
  );
}

function isInputValidationError(status: number, msg: string, errorCode = ''): boolean {
  if (status !== 400) return false;
  const lower = msg.toLowerCase();
  const codeLower = errorCode.toLowerCase();
  return (
    codeLower.includes('validation') ||
    codeLower.includes('invalid_input') ||
    codeLower.includes('invalid_param') ||
    codeLower.includes('bad_request') ||
    lower.includes('player_id') ||
    lower.includes('zone_id') ||
    lower.includes('must be') ||
    lower.includes('required') ||
    lower.includes('invalid format') ||
    lower.includes('digits')
  );
}

function indicatesExplicitPlayerNotFound(raw: unknown, msg: string): boolean {
  const obj = normalizeJsonRoot(raw);
  if (!obj) return false;
  const data = normalizeJsonRoot(obj.data);

  if (
    parseBooleanLike(obj.valid) === false ||
    parseBooleanLike(data?.valid) === false ||
    parseBooleanLike(obj.found) === false ||
    parseBooleanLike(data?.found) === false
  ) {
    return true;
  }

  const lower = msg.toLowerCase();
  if (isEndpointOrGatewayError(0, lower) || isUnsupportedGameError(lower)) {
    return false;
  }

  return (
    lower.includes('player not found') ||
    lower.includes('user not found') ||
    lower.includes('account not found') ||
    lower.includes('character not found') ||
    lower.includes('id not found') ||
    lower.includes('does not exist') ||
    lower.includes('invalid id') ||
    lower.includes('invalid player') ||
    lower.includes('invalid user') ||
    lower.includes('invalid zone')
  );
}

function describeObjectKeys(raw: unknown): string {
  const obj = normalizeJsonRoot(raw);
  if (!obj) return 'none';
  const topKeys = Object.keys(obj).slice(0, 10);
  const dataObj = normalizeJsonRoot(obj.data);
  const errObj = normalizeJsonRoot(obj.error);
  const parts = [`top=[${topKeys.join(',')}]`];
  if (dataObj) parts.push(`data=[${Object.keys(dataObj).slice(0, 10).join(',')}]`);
  if (errObj) parts.push(`error=[${Object.keys(errObj).slice(0, 10).join(',')}]`);
  return parts.join(' ');
}

function getAlternateEndpointUrl(url: URL): URL | null {
  const lowerPath = url.pathname.toLowerCase();
  const next = new URL(url.toString());
  if (lowerPath.endsWith('/checkplayer')) {
    next.pathname = url.pathname.replace(/\/checkplayer$/i, '/check');
    return next;
  }
  if (lowerPath.endsWith('/check')) {
    next.pathname = url.pathname.replace(/\/check$/i, '/checkPlayer');
    return next;
  }
  return null;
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

async function sendConfiguredLookupRequest(params: {
  targetUrl: URL;
  headers: Record<string, string>;
  gameToSend: string;
  userId: string;
  serverId: string;
  region: string;
}): Promise<{ res: Response; rawText: string; json: unknown }> {
  const rawTemplate = params.targetUrl.toString();
  const hasPlaceholders =
    rawTemplate.includes('{userId}') ||
    rawTemplate.includes('{playerId}') ||
    rawTemplate.includes('{player_id}') ||
    rawTemplate.includes('{game}') ||
    rawTemplate.includes('{serverId}') ||
    rawTemplate.includes('{zoneId}') ||
    rawTemplate.includes('{zone_id}');

  const executeOnce = async (): Promise<Response> => {
    if (hasPlaceholders) {
      const filledUrl = rawTemplate
        .replace(/\{game\}/g, encodeURIComponent(params.gameToSend))
        .replace(/\{userId\}/g, encodeURIComponent(params.userId))
        .replace(/\{playerId\}/g, encodeURIComponent(params.userId))
        .replace(/\{player_id\}/g, encodeURIComponent(params.userId))
        .replace(/\{serverId\}/g, encodeURIComponent(params.serverId))
        .replace(/\{zoneId\}/g, encodeURIComponent(params.serverId))
        .replace(/\{zone_id\}/g, encodeURIComponent(params.serverId))
        .replace(/\{region\}/g, encodeURIComponent(params.region));
      return fetchWithTimeout(filledUrl, { method: 'GET', headers: params.headers }, 18000);
    }

    const requestBody: Record<string, string> = {
      game: params.gameToSend,
      player_id: params.userId,
    };
    if (params.serverId) {
      requestBody.zone_id = params.serverId;
    }

    let response = await fetchWithTimeout(
      rawTemplate,
      {
        method: 'POST',
        headers: params.headers,
        body: JSON.stringify(requestBody),
      },
      18000,
    );

    if (response.status === 405) {
      const getUrl = new URL(rawTemplate);
      getUrl.searchParams.set('game', params.gameToSend);
      getUrl.searchParams.set('player_id', params.userId);
      if (params.serverId) {
        getUrl.searchParams.set('zone_id', params.serverId);
      }
      response = await fetchWithTimeout(
        getUrl.toString(),
        { method: 'GET', headers: params.headers },
        18000,
      );
    }

    return response;
  };

  let res: Response;
  try {
    res = await executeOnce();
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || err.message.toLowerCase().includes('aborted'));
    if (isAbort) {
      throw err;
    }
    // Single quick retry on fast transient socket/network reset
    res = await executeOnce();
  }

  const rawText = await res.text().catch(() => '');
  const json = parseResponseJson(rawText);
  return { res, rawText, json };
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
  const isRapidApi = params.baseUrl.hostname.toLowerCase().includes('rapidapi');
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (params.apiKey) {
    headers['X-RapidAPI-Key'] = params.apiKey;
    headers['X-RapidAPI-Host'] = params.baseUrl.host;
    if (!isRapidApi) {
      headers.Authorization = `Bearer ${params.apiKey}`;
      headers['x-api-key'] = params.apiKey;
    }
  } else if (isRapidApi) {
    console.warn(
      '[playerLookup] PLAYER_LOOKUP RapidAPI key is missing while targeting RapidAPI.',
    );
  }

  try {
    const cachedUrlStr = RESOLVED_ENDPOINT_CACHE.get(params.baseUrl.toString());
    let activeUrl = cachedUrlStr ? new URL(cachedUrlStr) : params.baseUrl;
    let activeGameCode = params.gameCode;
    let attempt = await sendConfiguredLookupRequest({
      targetUrl: activeUrl,
      headers,
      gameToSend: activeGameCode,
      userId: params.userId,
      serverId: params.serverId,
      region: params.region,
    });

    // If RapidAPI gateway returns an endpoint-not-found 404 (e.g. /checkPlayer vs /check), try the alternate route
    const firstMsg = attempt.json ? extractUpstreamMessage(attempt.json) : attempt.rawText.slice(0, 120);
    if (attempt.res.status === 404 && isEndpointOrGatewayError(404, firstMsg)) {
      const altUrl = getAlternateEndpointUrl(activeUrl);
      if (altUrl) {
        console.info(
          `[playerLookup] Route ${activeUrl.pathname} returned gateway 404 (${redactPotentialSecrets(firstMsg) || 'empty'}); retrying ${altUrl.pathname}`,
        );
        activeUrl = altUrl;
        attempt = await sendConfiguredLookupRequest({
          targetUrl: activeUrl,
          headers,
          gameToSend: activeGameCode,
          userId: params.userId,
          serverId: params.serverId,
          region: params.region,
        });
        if (attempt.res.status !== 404) {
          RESOLVED_ENDPOINT_CACHE.set(params.baseUrl.toString(), activeUrl.toString());
        }
      }
    }

    // If API reports unsupported game slug (e.g. pubg -> pubgm), retry with alias once
    const postRouteMsg = attempt.json
      ? extractUpstreamMessage(attempt.json)
      : attempt.rawText.slice(0, 120);
    const postRouteCode = attempt.json ? extractUpstreamErrorCode(attempt.json) : '';
    const aliases = GAME_CODE_FALLBACK_ALIASES[params.gameCode] || [];
    if (
      aliases.length > 0 &&
      (attempt.res.status === 400 ||
        attempt.res.status === 404 ||
        parseBooleanLike(normalizeJsonRoot(attempt.json)?.success) === false) &&
      isUnsupportedGameError(postRouteMsg, postRouteCode)
    ) {
      for (const alias of aliases) {
        console.info(
          `[playerLookup] Game '${activeGameCode}' unsupported on ${activeUrl.hostname}; retrying alias '${alias}'`,
        );
        activeGameCode = alias;
        attempt = await sendConfiguredLookupRequest({
          targetUrl: activeUrl,
          headers,
          gameToSend: activeGameCode,
          userId: params.userId,
          serverId: params.serverId,
          region: params.region,
        });
        const aliasMsg = attempt.json ? extractUpstreamMessage(attempt.json) : '';
        const aliasCode = attempt.json ? extractUpstreamErrorCode(attempt.json) : '';
        if (!isUnsupportedGameError(aliasMsg, aliasCode)) {
          break;
        }
      }
    }

    const { res, rawText, json } = attempt;
    if (!json || typeof json !== 'object') {
      console.warn(
        `[playerLookup] Upstream returned non-JSON HTTP ${res.status} (${activeUrl.hostname}${activeUrl.pathname}) game=${activeGameCode} hasZone=${Boolean(params.serverId)} bodyLen=${rawText.length}`,
      );
      return { handled: false };
    }

    const explicitValid = extractValidFlag(json);
    const nickname = extractPlayerNameFromJson(json);
    const regionCode = extractRegionCodeFromJson(json);
    const rawMsg = extractUpstreamMessage(json);
    const errorCode = extractUpstreamErrorCode(json);
    const keyShape = describeObjectKeys(json);

    const rootObj = normalizeJsonRoot(json);
    const outerSuccess = parseBooleanLike(rootObj?.success);

    // 1. Valid player profile returned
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

    // 2. Auth, subscription, rate limit, gateway 404, or server errors -> non-blocking "unavailable"
    if (
      res.status === 401 ||
      res.status === 403 ||
      res.status === 429 ||
      res.status >= 500 ||
      isEndpointOrGatewayError(res.status, rawMsg) ||
      isUnsupportedGameError(rawMsg, errorCode)
    ) {
      console.warn(
        `[playerLookup] Upstream service HTTP ${res.status} (${activeUrl.hostname}${activeUrl.pathname}) game=${activeGameCode} hasZone=${Boolean(params.serverId)} code=${errorCode || 'none'} keys=${keyShape} msg=${rawMsg || 'none'}`,
      );
      return { handled: false };
    }

    // 3. Explicit player invalid / not found or parameter validation 400 response
    if (
      explicitValid === false ||
      indicatesExplicitPlayerNotFound(json, rawMsg) ||
      isInputValidationError(res.status, rawMsg, errorCode)
    ) {
      console.info(
        `[playerLookup] Player not valid/found HTTP ${res.status} (${activeUrl.hostname}${activeUrl.pathname}) game=${activeGameCode} hasZone=${Boolean(params.serverId)} valid=${String(explicitValid)} code=${errorCode || 'none'} keys=${keyShape} msg=${rawMsg || 'none'}`,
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

    // 4. Structured HTTP 400 / 4xx error envelope (e.g. { success: false, error, request_id }) -> graceful unavailable
    if (res.status >= 400 || outerSuccess === false) {
      console.info(
        `[playerLookup] Upstream rejected request HTTP ${res.status} (${activeUrl.hostname}${activeUrl.pathname}) game=${activeGameCode} hasZone=${Boolean(params.serverId)} code=${errorCode || 'none'} keys=${keyShape} msg=${rawMsg || 'none'}`,
      );
      return { handled: false };
    }

    console.warn(
      `[playerLookup] Unrecognized upstream payload HTTP ${res.status} (${activeUrl.hostname}${activeUrl.pathname}) game=${activeGameCode} hasZone=${Boolean(params.serverId)} valid=${String(explicitValid)} hasNick=${Boolean(nickname)} hasRegion=${Boolean(regionCode)} code=${errorCode || 'none'} keys=${keyShape} msg=${rawMsg || 'none'}`,
    );
    return { handled: false };
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || err.message.toLowerCase().includes('aborted'));
    if (isAbort) {
      console.info(
        `[playerLookup] Upstream lookup timed out after 18s (${params.baseUrl.hostname}${params.baseUrl.pathname}) game=${params.gameCode} hasZone=${Boolean(params.serverId)}; returning non-blocking fallback`,
      );
    } else {
      console.warn(
        `[playerLookup] Upstream request failed (${params.baseUrl.hostname}${params.baseUrl.pathname}) game=${params.gameCode} hasZone=${Boolean(params.serverId)}:`,
        err instanceof Error ? err.message : 'Unknown error',
      );
    }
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
  const serverId = cleanZoneIdInput(
    sanitizeInputField(src.zone_id ?? src.serverId ?? src.zoneId ?? src.server),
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
  const apiKey =
    cleanRapidApiKey(process.env.PLAYER_LOOKUP) ||
    cleanRapidApiKey(process.env.PLAYER_LOOKUP_API_KEY) ||
    cleanRapidApiKey(process.env.RAPIDAPI_KEY) ||
    undefined;

  const configuredLookupUrl = parseValidatedUpstreamUrl(process.env.PLAYER_LOOKUP_API_URL);
  const effectiveLookupUrl =
    configuredLookupUrl ||
    (apiKey ? parseValidatedUpstreamUrl(DEFAULT_RAPIDAPI_CHECK_URL) : null);

  if (effectiveLookupUrl) {
    const customRes = await lookupViaConfiguredApi({
      baseUrl: effectiveLookupUrl,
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
      `[playerLookup] PLAYER_LOOKUP_API_URL and PLAYER_LOOKUP are unset; falling back for game=${gameCode}`,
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
      message: effectiveLookupUrl
        ? 'Live nickname & region check is currently unavailable. Please double-check your ID and continue with your order.'
        : 'Player Lookup API is not configured yet (PLAYER_LOOKUP_API_URL). Please double-check your ID and continue with your order.',
    },
  };
}
