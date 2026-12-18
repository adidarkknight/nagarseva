import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { APP_CONFIG, getAllowedOrigins, isProductionEnv, validateProductionSecrets } from './server/config';
import { getDb } from './server/db';
import { checkPostgresHealth, connectPostgresWithRetry } from './server/pg';
import { createApiRouter } from './server/routes';
import { createWebSocketGateway } from './server/ws';
import { startJobScheduler } from './server/jobs/scheduler';

async function startServer() {
  validateProductionSecrets();
  // Initialize SQLite schema & deterministic seed data
  getDb();
  connectPostgresWithRetry().catch(() => {});

  const app = express();
  app.set('trust proxy', 1);

  // CORS middleware for separate Render Static Site frontend + local dev
  app.use((req, res, next) => {
    const origin = req.headers.origin?.replace(/\/+$/, '');
    const allowed = getAllowedOrigins();
    const isRenderOrigin = Boolean(origin && /^https:\/\/[a-z0-9-]+\.onrender\.com$/i.test(origin));
    if (origin && (allowed.includes(origin) || isRenderOrigin || !isProductionEnv())) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-lang, x-ws-ticket');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });
  app.use(
    express.json({
      limit: '6mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(express.urlencoded({ extended: true }));

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=(self)');
    next();
  });

  const server = http.createServer(app);
  const wsGateway = createWebSocketGateway(server);
  startJobScheduler(wsGateway.broadcast);

  app.get('/health', async (_req, res) => {
    try {
      const db = getDb();
      db.prepare('SELECT 1 as ok').get();
      const postgres = await checkPostgresHealth();
      if (postgres === 'error') {
        return res.status(503).json({ status: 'degraded', sqlite: 'ok', postgres: 'error' });
      }
      return res.status(200).json({ status: 'ok', sqlite: 'ok', postgres });
    } catch {
      return res.status(503).json({ status: 'error' });
    }
  });

  app.use('/api/v1', createApiRouter(wsGateway.broadcast, wsGateway.revalidateActiveSessions));

  // Centralized API error handler (prevents leaking stack traces or HTML error pages)
  app.use('/api/v1', (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(err);
    const e = err as { type?: string; status?: number; statusCode?: number };
    if (e?.type === 'entity.parse.failed' || (err instanceof SyntaxError && e?.status === 400)) {
      return res.status(400).json({ error: 'invalid_json' });
    }
    if (e?.type === 'entity.too.large' || e?.status === 413) {
      return res.status(413).json({ error: 'payload_too_large' });
    }
    return res.status(500).json({ error: 'internal_error' });
  });

  // Production static vs Vite dev middleware
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Global Express fallback error handler
  app.use((_err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (res.headersSent) return;
    res.status(500).json({ error: 'internal_error' });
  });

  server.listen(APP_CONFIG.port, '0.0.0.0', () => {
    console.log(`${APP_CONFIG.appName} server listening on http://localhost:${APP_CONFIG.port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NagarSeva server:', err);
  process.exit(1);
});
