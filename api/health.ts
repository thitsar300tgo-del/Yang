import { handleHealth } from './_lib/shopServerCore.js';
import {
  sendJson,
  type VercelRequestLike,
  type VercelResponseLike,
} from './_lib/vercelHttp.js';

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike,
): Promise<void> {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
      return;
    }
    const result = handleHealth();
    sendJson(res, result.statusCode, result.payload);
  } catch (err) {
    console.error('[api/health] Unexpected error:', err);
    sendJson(res, 500, {
      ok: false,
      error: 'Internal server error',
    });
  }
}
