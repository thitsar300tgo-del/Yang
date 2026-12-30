import { handleCustomerHistoryOrGamesDispatch } from '../_lib/shopServerCore.js';
import {
  getHeaderValue,
  readJsonBody,
  sendJson,
  type VercelRequestLike,
  type VercelResponseLike,
} from '../_lib/vercelHttp.js';

function getQueryAction(req: VercelRequestLike): string {
  const fromQuery = req.query?.action;
  if (typeof fromQuery === 'string' && fromQuery.trim()) {
    return fromQuery.trim();
  }
  if (Array.isArray(fromQuery) && typeof fromQuery[0] === 'string' && fromQuery[0].trim()) {
    return fromQuery[0].trim();
  }
  if (typeof req.url === 'string' && req.url.includes('?')) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      return parsed.searchParams.get('action')?.trim() || '';
    } catch {
      return '';
    }
  }
  return '';
}

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike,
): Promise<void> {
  try {
    const method = (req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
      return;
    }
    const authHeader = getHeaderValue(req, 'authorization');
    const action = getQueryAction(req);
    const body = method === 'POST' ? await readJsonBody(req) : undefined;
    const result = await handleCustomerHistoryOrGamesDispatch({
      method,
      authHeader,
      action,
      body,
    });
    sendJson(res, result.statusCode, result.payload);
  } catch (err) {
    console.error('[api/customer/history] Unexpected error:', err);
    sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}
