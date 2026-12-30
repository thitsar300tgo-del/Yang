import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { handlePlayerLookup } from './api/_lib/playerLookup.js';
import {
  handleAdminAction,
  handleAdminSnapshot,
  handleCustomerHistoryOrGamesDispatch,
  handleCustomerPasswordAction,
  handleCustomerReferral,
  handleHealth,
  handleNotifyOrder,
  handleNotifyRecharge,
  handleTelegramWebhook,
  startTelegramPolling,
  stopTelegramPolling,
} from './api/_lib/shopServerCore.js';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function bootstrapServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    try {
      const result = handleHealth();
      res.status(result.statusCode).json(result.payload);
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Health check error',
      });
    }
  });

  app.post('/api/telegram/notify-recharge', async (req: Request, res: Response) => {
    try {
      const result = await handleNotifyRecharge(req.body);
      res.status(result.statusCode).json(result.payload);
    } catch (err) {
      console.error('[server:/api/telegram/notify-recharge] Unexpected error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  });

  app.post('/api/telegram/notify-order', async (req: Request, res: Response) => {
    try {
      const result = await handleNotifyOrder(req.body);
      res.status(result.statusCode).json(result.payload);
    } catch (err) {
      console.error('[server:/api/telegram/notify-order] Unexpected error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  });

  app.post('/api/telegram/webhook', async (req: Request, res: Response) => {
    try {
      const secretHeader = req.header('x-telegram-bot-api-secret-token') || '';
      const result = await handleTelegramWebhook(secretHeader, req.body);
      res.status(result.statusCode).json(result.payload);
    } catch (err) {
      console.error('[server:/api/telegram/webhook] Unexpected error:', err);
      res.status(200).json({
        ok: true,
        handled: false,
        error: err instanceof Error ? err.message : 'Internal webhook error',
      });
    }
  });

  // Consolidated customer/games/retired-spin dispatcher (mirrors Vercel rewrites in vercel.json)
  const dispatchCustomerOrGames = async (
    req: Request,
    res: Response,
    forcedAction?: string,
  ) => {
    try {
      const authHeader = req.header('authorization') || '';
      const queryAction =
        typeof req.query.action === 'string' ? req.query.action : undefined;
      const result = await handleCustomerHistoryOrGamesDispatch({
        method: req.method,
        authHeader,
        action: forcedAction ?? queryAction,
        body: req.method === 'POST' ? req.body : undefined,
      });
      res.status(result.statusCode).json(result.payload);
    } catch (err) {
      console.error(`[server:${req.method} ${req.path}] Unexpected error:`, err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  };

  app.post('/api/admin/snapshot', async (req: Request, res: Response) => {
    try {
      const result = await handleAdminSnapshot(req.body);
      res.status(result.statusCode).json(result.payload);
    } catch (err) {
      console.error('[server:/api/admin/snapshot] Unexpected error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  });

  app.post('/api/admin/action', async (req: Request, res: Response) => {
    try {
      const result = await handleAdminAction(req.body);
      res.status(result.statusCode).json(result.payload);
    } catch (err) {
      console.error('[server:/api/admin/action] Unexpected error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  });

  app.get('/api/customer/history', (req: Request, res: Response) => {
    void dispatchCustomerOrGames(req, res);
  });

  app.post('/api/customer/history', (req: Request, res: Response) => {
    void dispatchCustomerOrGames(req, res);
  });

  app.post('/api/customer/password-action', async (req: Request, res: Response) => {
    try {
      const authHeader = req.header('authorization') || '';
      const result = await handleCustomerPasswordAction(authHeader, req.body);
      res.status(result.statusCode).json(result.payload);
    } catch (err) {
      console.error('[server:/api/customer/password-action] Unexpected error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  });

  app.get('/api/customer/referral', async (req: Request, res: Response) => {
    try {
      const authHeader = req.header('authorization') || '';
      const result = await handleCustomerReferral(authHeader, 'GET');
      res.status(result.statusCode).json(result.payload);
    } catch (err) {
      console.error('[server:GET /api/customer/referral] Unexpected error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  });

  app.post('/api/customer/referral', async (req: Request, res: Response) => {
    try {
      const authHeader = req.header('authorization') || '';
      const result = await handleCustomerReferral(authHeader, 'POST', req.body);
      res.status(result.statusCode).json(result.payload);
    } catch (err) {
      console.error('[server:POST /api/customer/referral] Unexpected error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  });

  // Legacy path aliases matching vercel.json rewrites (all delegate to /api/customer/history dispatcher)
  app.get('/api/games/status', (req: Request, res: Response) => {
    void dispatchCustomerOrGames(req, res, 'games-status');
  });
  app.post('/api/games/tickets/purchase', (req: Request, res: Response) => {
    void dispatchCustomerOrGames(req, res, 'games-tickets-purchase');
  });
  app.post('/api/games/session/start', (req: Request, res: Response) => {
    void dispatchCustomerOrGames(req, res, 'games-session-start');
  });
  app.post('/api/games/session/complete', (req: Request, res: Response) => {
    void dispatchCustomerOrGames(req, res, 'games-session-complete');
  });
  app.post('/api/games/settle', (req: Request, res: Response) => {
    void dispatchCustomerOrGames(req, res, 'games-settle');
  });
  app.post('/api/spin-wheel/play', (req: Request, res: Response) => {
    void dispatchCustomerOrGames(req, res, 'spin-wheel-play');
  });

  app.get('/api/player-lookup', async (req: Request, res: Response) => {
    try {
      const result = await handlePlayerLookup({
        game: req.query.game ?? req.query.gameCode ?? req.query.lookupCode,
        player_id:
          req.query.player_id ?? req.query.userId ?? req.query.playerId ?? req.query.id,
        zone_id:
          req.query.zone_id ?? req.query.serverId ?? req.query.zoneId ?? req.query.server,
        region: req.query.region,
      });
      res.status(result.statusCode).json(result.payload);
    } catch (err) {
      console.error('[server:GET /api/player-lookup] Unexpected error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  });

  app.post('/api/player-lookup', async (req: Request, res: Response) => {
    try {
      const result = await handlePlayerLookup(req.body);
      res.status(result.statusCode).json(result.payload);
    } catch (err) {
      console.error('[server:POST /api/player-lookup] Unexpected error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  });

  app.use(
    (err: unknown, req: Request, res: Response, next: NextFunction) => {
      if (!req.path.startsWith('/api/')) {
        next(err);
        return;
      }
      if (res.headersSent) {
        next(err);
        return;
      }
      const status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? ((err as { status: number }).status)
          : typeof (err as { statusCode?: unknown })?.statusCode === 'number'
            ? ((err as { statusCode: number }).statusCode)
            : 500;
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Internal server error';
      console.error(`[server:${req.method} ${req.path}] Middleware caught error:`, err);
      res.status(status >= 400 && status < 600 ? status : 500).json({
        ok: false,
        error: message,
      });
    },
  );

  if (!IS_PROD) {
    if (process.env.DISABLE_HMR === undefined) {
      process.env.DISABLE_HMR = 'true';
    }
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : undefined,
        ws: disableHmr ? false : undefined,
      },
      plugins: disableHmr
        ? [
            {
              name: 'disable-hmr-websocket-connect',
              enforce: 'post',
              transform(code, id) {
                if (
                  id.endsWith('/client/client.mjs') ||
                  id.includes('/@vite/client')
                ) {
                  return {
                    code: code
                      .replace(
                        'transport.connect(createHMRHandler(handleMessage));',
                        '/* HMR WebSocket disabled */',
                      )
                      .replace(
                        'else throw new SendBeforeConnectError("send was called before connect");',
                        'else return;',
                      ),
                    map: null,
                  };
                }
              },
            },
          ]
        : [],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*all', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    void startTelegramPolling();
  });

  const shutdown = () => {
    stopTelegramPolling();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

void bootstrapServer();
