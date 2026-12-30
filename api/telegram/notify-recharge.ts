import { handleNotifyRecharge } from '../_lib/shopServerCore.js';
import {
  readJsonBody,
  sendJson,
  type VercelRequestLike,
  type VercelResponseLike,
} from '../_lib/vercelHttp.js';

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike,
): Promise<void> {
  try {
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
      return;
    }
    const body = await readJsonBody(req);
    const result = await handleNotifyRecharge(body);
    sendJson(res, result.statusCode, result.payload);
  } catch (err) {
    console.error('[api/telegram/notify-recharge] Unexpected error:', err);
    sendJson(res, 500, {
      ok: false,
      error: 'Internal server error',
    });
  }
}
