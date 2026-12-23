import { handleCustomerReferral } from '../_lib/shopServerCore.js';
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
    if (req.method !== 'GET' && req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
      return;
    }
    const authHeader = getHeaderValue(req, 'authorization');
    const body = req.method === 'POST' ? await readJsonBody(req) : undefined;
    const result = await handleCustomerReferral(authHeader, req.method, body);
    sendJson(res, result.statusCode, result.payload);
  } catch (err) {
    sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}
