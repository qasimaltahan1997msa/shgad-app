import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { appPool } from './db/pool.js';
import { authRouter } from './routes/auth.js';
import { syncRouter } from './routes/sync.js';
import { publicRouter } from './routes/public.js';
import { adminRouter } from './routes/admin.js';
import { env } from './config/env.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: [env.siteUrl, 'http://localhost:3000', 'http://127.0.0.1:3000'],
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  // Rate limiting (disabled in unit tests to allow concurrency tests)
  if (env.nodeEnv !== 'test') {
    app.use(
      '/api/v1/auth',
      rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 120,
        standardHeaders: true,
        legacyHeaders: false,
      })
    );
  }

  app.get('/health', async (_req, res) => {
    try {
      await appPool.query('SELECT 1');
      res.json({ status: 'ok', service: 'baqi-backend', timeUtc: new Date().toISOString() });
    } catch {
      res.status(503).json({ status: 'error' });
    }
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/sync', syncRouter);
  app.use('/api/v1/public', publicRouter);
  app.use('/api/v1/admin', adminRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'NOT_FOUND' });
  });

  return app;
}
