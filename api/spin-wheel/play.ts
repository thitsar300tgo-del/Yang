import { handleSpinWheelPlay } from '../_lib/shopServerCore';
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
  const authHeader = getHeaderValue(req, 'authorization');
  const body = await readJsonBody(req);
  const result = await handleSpinWheelPlay(authHeader, body);
  sendJson(res, result.statusCode, result.payload);
}
