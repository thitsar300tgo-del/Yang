import { handleNotifyOrder } from '../_lib/shopServerCore.js';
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
    const result = await handleNotifyOrder(body);
    sendJson(res, result.statusCode, result.payload);
  } catch (err) {
    console.error('[api/telegram/notify-order] Unexpected error:', err);
    sendJson(res, 500, {
      ok: false,
      error: 'Internal server error',
    });
  }
}
