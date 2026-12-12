import { handleTelegramWebhook } from '../_lib/shopServerCore.js';
import {
  getHeaderValue,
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
    const secretHeader = getHeaderValue(req, 'x-telegram-bot-api-secret-token');
    const body = await readJsonBody(req);
    const result = await handleTelegramWebhook(secretHeader, body);
    sendJson(res, result.statusCode, result.payload);
  } catch (err) {
    sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}
