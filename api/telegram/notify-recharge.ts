import { handleNotifyRecharge } from '../_lib/shopServerCore.js';
import {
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
  const body = await readJsonBody(req);
  const result = await handleNotifyRecharge(body);
  sendJson(res, result.statusCode, result.payload);
}
