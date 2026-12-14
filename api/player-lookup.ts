import { handlePlayerLookup } from './_lib/playerLookup.js';
import {
  readJsonBody,
  sendJson,
  type VercelRequestLike,
  type VercelResponseLike,
} from './_lib/vercelHttp.js';

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike,
): Promise<void> {
  try {
    if (req.method === 'GET') {
      const q = req.query || {};
      const pick = (key: string) => {
        const val = q[key];
        return Array.isArray(val) ? val[0] : val;
      };
      const result = await handlePlayerLookup({
        gameCode: pick('gameCode') ?? pick('game') ?? pick('lookupCode'),
        userId: pick('userId') ?? pick('playerId') ?? pick('id'),
        serverId: pick('serverId') ?? pick('zoneId') ?? pick('server'),
        region: pick('region'),
      });
      sendJson(res, result.statusCode, result.payload);
      return;
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const result = await handlePlayerLookup(body);
      sendJson(res, result.statusCode, result.payload);
      return;
    }

    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
  } catch (err) {
    sendJson(res, 200, {
      ok: true,
      found: false,
      unavailable: true,
      gameCode: 'none',
      message:
        err instanceof Error
          ? err.message
          : 'Player lookup is temporarily unavailable.',
    });
  }
}
