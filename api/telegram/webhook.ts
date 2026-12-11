import { handleTelegramWebhook } from '../_lib/shopServerCore';
import {
  getHeaderValue,
  readJsonBody,
  sendJson,
  type VercelRequestLike,
  type VercelResponseLike,
} from '../_lib/vercelHttp';

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike,
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }
  const secretHeader = getHeaderValue(req, 'x-telegram-bot-api-secret-token');
  const body = await readJsonBody(req);
  const result = await handleTelegramWebhook(secretHeader, body);
  sendJson(res, result.statusCode, result.payload);
}
