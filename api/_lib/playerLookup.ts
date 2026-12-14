import crypto from 'node:crypto';
import net from 'node:net';
import type { GameLookupCode } from '../../src/types/store.js';

export interface PlayerLookupResult {
  statusCode: number;
  payload: {
    ok: boolean;
    found: boolean;
    playerName?: string;
    gameCode: GameLookupCode;
    source?: string;
    unavailable?: boolean;
    message?: string;
  };
}

const SUPPORTED_GAME_CODES = new Set<GameLookupCode>([
  'mlbb',
  'pubg',
  'freefire',
  'hok',
  'roblox',
  'sausageman',
  'none',
]);

const LOOKUP_CACHE = new Map<
  string,
  { expiresAt: number; payload: PlayerLookupResult['payload'] }
>();
const CACHE_TTL_MS = 120_000;

function sanitizeInputField(raw: unknown, maxLen = 80): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw)
    .replace(/[\r\n\0<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function normalizeGameCode(raw: unknown): GameLookupCode {
  if (typeof raw !== 'string') return 'none';
  const clean = raw.trim().toLowerCase();
  if (SUPPORTED_GAME_CODES.has(clean as GameLookupCode)) {
    return clean as GameLookupCode;
  }
  if (clean.includes('mobile') || clean === 'mobilelegends') return 'mlbb';
  if (clean.includes('pubg')) return 'pubg';
  if (clean.includes('free')) return 'freefire';
  if (clean.includes('honor') || clean === 'honorofkings') return 'hok';
  if (clean.includes('roblox')) return 'roblox';
  if (clean.includes('sausage')) return 'sausageman';
  return 'none';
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
  const trimmed = (rawUrl || '').trim();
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
  timeoutMs = 5500,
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

function extractPlayerNameFromJson(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const directKeys = [
    'playerName',
    'player_name',
    'username',
    'nickname',
    'nick_name',
    'role_name',
    'roleName',
    'ign',
    'displayName',
    'name',
  ];

  for (const key of directKeys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim() && val.trim().length <= 100) {
      const clean = val.trim();
      if (!['ok', 'success', 'error', 'not found', 'failed'].includes(clean.toLowerCase())) {
        return clean;
      }
    }
  }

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

  return null;
}

function indicatesExplicitNotFound(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (obj.found === false || obj.success === false || obj.status === false) {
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
          found: true,
          playerName: formatted,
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
            return {
              ok: true,
              found: true,
              playerName:
                displayName && displayName.toLowerCase() !== username.toLowerCase()
                  ? `${displayName} (@${username})`
                  : username,
              gameCode: 'roblox',
              source: 'roblox_official_id',
            };
          }
        }
      }

      return {
        ok: true,
        found: false,
        gameCode: 'roblox',
        source: 'roblox_official',
        message: 'Roblox username not found. Please check spelling.',
      };
    }

    return {
      ok: true,
      found: false,
      unavailable: true,
      gameCode: 'roblox',
      message:
        'Roblox name verification is temporarily busy. Please verify your username and proceed with your order.',
    };
  } catch {
    return {
      ok: true,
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
  gameCode: GameLookupCode;
  userId: string;
  serverId: string;
  region: string;
  sourceLabel: string;
}): Promise<{ handled: boolean; result?: PlayerLookupResult['payload'] }> {
  const rawTemplate = params.baseUrl.toString();
  const hasPlaceholders =
    rawTemplate.includes('{userId}') ||
    rawTemplate.includes('{game}') ||
    rawTemplate.includes('{serverId}');

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (params.apiKey) {
    headers.Authorization = `Bearer ${params.apiKey}`;
    headers['x-api-key'] = params.apiKey;
  }

  try {
    let res: Response;
    if (hasPlaceholders) {
      const filledUrl = rawTemplate
        .replace(/\{game\}/g, encodeURIComponent(params.gameCode))
        .replace(/\{userId\}/g, encodeURIComponent(params.userId))
        .replace(/\{serverId\}/g, encodeURIComponent(params.serverId))
        .replace(/\{region\}/g, encodeURIComponent(params.region));
      res = await fetchWithTimeout(filledUrl, { method: 'GET', headers }, 5500);
    } else {
      res = await fetchWithTimeout(
        rawTemplate,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            game: params.gameCode,
            gameCode: params.gameCode,
            userId: params.userId,
            playerId: params.userId,
            serverId: params.serverId,
            zoneId: params.serverId,
            region: params.region,
          }),
        },
        5500,
      );

      if (res.status === 405) {
        const getUrl = new URL(rawTemplate);
        getUrl.searchParams.set('game', params.gameCode);
        getUrl.searchParams.set('id', params.userId);
        getUrl.searchParams.set('userId', params.userId);
        if (params.serverId) {
          getUrl.searchParams.set('server', params.serverId);
          getUrl.searchParams.set('zoneId', params.serverId);
        }
        res = await fetchWithTimeout(getUrl.toString(), { method: 'GET', headers }, 5500);
      }
    }

    const json = await res.json().catch(() => null);
    if (!json || typeof json !== 'object') {
      return { handled: false };
    }

    const playerName = extractPlayerNameFromJson(json);
    if (playerName) {
      return {
        handled: true,
        result: {
          ok: true,
          found: true,
          playerName,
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
          found: false,
          gameCode: params.gameCode,
          source: params.sourceLabel,
          message: 'Player ID not found. Please double-check your ID / Server ID.',
        },
      };
    }

    return { handled: false };
  } catch {
    return { handled: false };
  }
}

const SMILEONE_PRODUCT_MAP: Record<GameLookupCode, string> = {
  mlbb: 'mobilelegends',
  pubg: 'pubgmobile',
  freefire: 'freefire',
  hok: 'honorofkings',
  sausageman: 'sausageman',
  roblox: 'roblox',
  none: '',
};

async function lookupViaSmileOne(params: {
  smileUrl: URL | null;
  gameCode: GameLookupCode;
  userId: string;
  serverId: string;
}): Promise<{ handled: boolean; result?: PlayerLookupResult['payload'] }> {
  const smileProduct = SMILEONE_PRODUCT_MAP[params.gameCode];
  if (!smileProduct) return { handled: false };

  const uid = (process.env.SMILEONE_UID || '').trim();
  const email = (process.env.SMILEONE_EMAIL || '').trim();
  const key = (process.env.SMILEONE_KEY || process.env.SMILEONE_API_KEY || '').trim();

  // If custom SMILEONE_API_URL is provided, send SmileOne getrole payload (with signature if key/uid provided)
  if (params.smileUrl) {
    try {
      const form = new URLSearchParams();
      form.set('user_id', params.userId);
      if (params.serverId) form.set('zone_id', params.serverId);
      form.set('product', smileProduct);
      if (uid) form.set('uid', uid);
      if (email) form.set('email', email);

      if (uid && email && key) {
        const time = String(Math.floor(Date.now() / 1000));
        form.set('time', time);
        const rawEntries: Array<[string, string]> = [
          ['email', email],
          ['product', smileProduct],
          ['time', time],
          ['uid', uid],
          ['user_id', params.userId],
        ];
        if (params.serverId) rawEntries.push(['zone_id', params.serverId]);
        rawEntries.sort((a, b) => a[0].localeCompare(b[0]));
        const queryBase = rawEntries.map(([k, v]) => `${k}=${v}`).join('&') + `&${key}`;
        const firstHash = crypto.createHash('md5').update(queryBase).digest('hex');
        const sign = crypto.createHash('md5').update(firstHash).digest('hex');
        form.set('sign', sign);
      }

      const res = await fetchWithTimeout(
        params.smileUrl.toString(),
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        },
        5500,
      );
      const json = await res.json().catch(() => null);
      if (json && typeof json === 'object') {
        const playerName = extractPlayerNameFromJson(json);
        if (playerName) {
          return {
            handled: true,
            result: {
              ok: true,
              found: true,
              playerName,
              gameCode: params.gameCode,
              source: 'smileone',
            },
          };
        }
        if (indicatesExplicitNotFound(json)) {
          return {
            handled: true,
            result: {
              ok: true,
              found: false,
              gameCode: params.gameCode,
              source: 'smileone',
              message: 'Player ID / Server ID not found.',
            },
          };
        }
      }
    } catch {
      // Fall through cleanly
    }
    return { handled: false };
  }

  // Best-effort public SmileOne checkrole for MLBB when no custom API URL is set
  if (params.gameCode === 'mlbb' && params.userId && params.serverId) {
    try {
      const form = new URLSearchParams();
      form.set('user_id', params.userId);
      form.set('zone_id', params.serverId);
      form.set('pid', '26');
      form.set('checkrole', '1');
      const res = await fetchWithTimeout(
        'https://www.smile.one/merchant/mobilelegends/checkrole',
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: form.toString(),
        },
        3800,
      );
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        const playerName = extractPlayerNameFromJson(json);
        if (playerName) {
          return {
            handled: true,
            result: {
              ok: true,
              found: true,
              playerName,
              gameCode: 'mlbb',
              source: 'smileone_public',
            },
          };
        }
        if (json && (Number(json.code) === 201 || indicatesExplicitNotFound(json))) {
          return {
            handled: true,
            result: {
              ok: true,
              found: false,
              gameCode: 'mlbb',
              source: 'smileone_public',
              message: 'MLBB Player ID / Zone ID not found. Please check and try again.',
            },
          };
        }
      }
    } catch {
      // Fall through cleanly to non-blocking unavailable state
    }
  }

  return { handled: false };
}

export async function handlePlayerLookup(rawInput: unknown): Promise<PlayerLookupResult> {
  const src = (rawInput && typeof rawInput === 'object' ? rawInput : {}) as Record<
    string,
    unknown
  >;

  const gameCode = normalizeGameCode(src.gameCode ?? src.game ?? src.lookupCode);
  const userId = sanitizeInputField(src.userId ?? src.playerId ?? src.id);
  const serverId = sanitizeInputField(src.serverId ?? src.zoneId ?? src.server);
  const region = sanitizeInputField(src.region || 'Global', 24) || 'Global';

  if (gameCode === 'none') {
    return {
      statusCode: 200,
      payload: {
        ok: true,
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
    if (LOOKUP_CACHE.size >= 200) {
      const oldestKey = LOOKUP_CACHE.keys().next().value;
      if (oldestKey) LOOKUP_CACHE.delete(oldestKey);
    }
    LOOKUP_CACHE.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload });
    return { statusCode: 200, payload };
  };

  // 1. Official Roblox Public Users API (always available, zero API key needed)
  if (gameCode === 'roblox') {
    const robloxRes = await lookupRobloxPlayer(userId);
    return storeCache(robloxRes);
  }

  // 2. Configurable primary lookup API endpoint (PLAYER_LOOKUP_API_URL)
  const customLookupUrl = parseValidatedUpstreamUrl(process.env.PLAYER_LOOKUP_API_URL);
  if (customLookupUrl) {
    const customRes = await lookupViaConfiguredApi({
      baseUrl: customLookupUrl,
      apiKey: (process.env.PLAYER_LOOKUP_API_KEY || '').trim() || undefined,
      gameCode,
      userId,
      serverId,
      region,
      sourceLabel: 'player_lookup_api',
    });
    if (customRes.handled && customRes.result) {
      return storeCache(customRes.result);
    }
  }

  // 3. Configurable SmileOne lookup endpoint (SMILEONE_API_URL) or MLBB checkrole fallback
  const smileOneUrl = parseValidatedUpstreamUrl(process.env.SMILEONE_API_URL);
  const smileRes = await lookupViaSmileOne({
    smileUrl: smileOneUrl,
    gameCode,
    userId,
    serverId,
  });
  if (smileRes.handled && smileRes.result) {
    return storeCache(smileRes.result);
  }

  // 4. Graceful non-blocking unavailable status so orders can always proceed
  return {
    statusCode: 200,
    payload: {
      ok: true,
      found: false,
      unavailable: true,
      gameCode,
      message:
        'Live nickname check is currently unavailable for this game. Please double-check your ID and continue with your order.',
    },
  };
}
