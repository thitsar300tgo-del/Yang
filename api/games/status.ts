import { handleGamesStatus } from '../_lib/shopServerCore.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }
  try {
    const authHeader = req.headers?.authorization || '';
    const result = await handleGamesStatus(typeof authHeader === 'string' ? authHeader : '');
    return res.status(result.statusCode).json(result.payload);
  } catch (err) {
    console.error('[api/games/status] Unexpected error:', err);
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}
