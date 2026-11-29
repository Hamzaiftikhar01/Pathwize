import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './server/config.ts';
import { errorHandler, requestLogger } from './server/middleware/auth.ts';
import { createApiRouter } from './server/routes/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers (frameguard disabled so AI Studio iframe preview works cleanly)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: false,
    })
  );

  // Strict CORS (never wildcard with credentials; always allows same-origin requests)
  const normalizeOrigin = (value: string) => value.trim().replace(/\/+$/, '');
  const allowedOrigins = [
    ...config.clientOrigin.split(','),
    config.appUrl,
  ]
    .map(normalizeOrigin)
    .filter(Boolean);

  app.use(
    cors((req, callback) => {
      const rawOrigin = req.headers.origin;
      if (!rawOrigin) {
        return callback(null, { origin: true, credentials: true });
      }
      const origin = normalizeOrigin(rawOrigin);
      const host = req.get('host');
      const proto = req.protocol;
      const sameOriginHttps = host ? `https://${host}` : '';
      const sameOriginProto = host ? `${proto}://${host}` : '';

      const isAllowed =
        origin === sameOriginProto ||
        origin === sameOriginHttps ||
        allowedOrigins.includes(origin) ||
        origin.startsWith('http://localhost:') ||
        origin.startsWith('http://127.0.0.1:');

      return callback(null, { origin: isAllowed, credentials: true });
    })
  );

  app.set('etag', false);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(requestLogger);

  // API v1 (never cache authenticated API responses)
  app.use('/api/v1', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/v1', createApiRouter());
  app.use(errorHandler);

  // Vite dev middleware or production static assets
  if (!config.isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`Pathwise server listening on http://0.0.0.0:${config.port}`);
  });
}

void startServer();
