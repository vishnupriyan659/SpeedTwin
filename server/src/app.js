import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import fs from 'fs';
import { env } from './config/env.js';
import { apiRateLimiter, errorHandler } from './middleware/security.js';
import apiRouter from './routes/index.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false
    })
  );

  const allowedOrigins = [
    ...String(env.CLIENT_URL || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:4173',
    'http://127.0.0.1:4173'
  ];

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin) || /\.vercel\.app$|\.netlify\.app$/.test(origin)) {
          return cb(null, true);
        }
        return cb(null, false);
      },
      credentials: true
    })
  );

  app.use(express.json({ limit: `${env.MAX_UPLOAD_MB}mb` }));
  app.use(express.urlencoded({ extended: true, limit: `${env.MAX_UPLOAD_MB}mb` }));

  app.use('/api', apiRateLimiter, apiRouter);

  // Serve built React client in production if dist exists; otherwise expose API root metadata
  const clientDist = path.join(env.ROOT_DIR, 'client', 'dist');
  if (env.NODE_ENV === 'production' && fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        success: true,
        service: 'SpeedTwin v8 Live Road Intelligence API',
        version: 'v8.0.0',
        health: '/api/health'
      });
    });
  }

  app.use(errorHandler);
  return app;
}
