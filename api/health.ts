import { handleHealth } from './_lib/shopServerCore';
import {
  sendJson,
  type VercelRequestLike,
  type VercelResponseLike,
} from './_lib/vercelHttp';

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike,
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }
  const result = handleHealth();
  sendJson(res, result.statusCode, result.payload);
}
