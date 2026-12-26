import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import fs from 'fs';
import { env } from './config/env.js';
import { apiRateLimiter, errorHandler } from './middleware/security.js';
import { createCorsOriginChecker } from './utils/corsOrigins.js';
import apiRouter from './routes/index.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginOpenerPolicy: false,
      originAgentCluster: false,
      contentSecurityPolicy: false
    })
  );

  app.use(
    cors({
      origin: createCorsOriginChecker(),
      credentials: true
    })
  );

  app.use(express.json({ limit: `${env.MAX_UPLOAD_MB}mb` }));
  app.use(express.urlencoded({ extended: true, limit: `${env.MAX_UPLOAD_MB}mb` }));

  app.use('/api', apiRateLimiter, apiRouter);

  // Serve built React frontend in production (prioritising final-frontend/dist, preserving new-frontend/dist & client/dist fallbacks)
  const finalFrontendDist = path.join(env.ROOT_DIR, 'final-frontend', 'dist');
  const newFrontendDist = path.join(env.ROOT_DIR, 'new-frontend', 'dist');
  const legacyClientDist = path.join(env.ROOT_DIR, 'client', 'dist');
  const activeDist = fs.existsSync(finalFrontendDist)
    ? finalFrontendDist
    : fs.existsSync(newFrontendDist)
      ? newFrontendDist
      : legacyClientDist;
  if (env.NODE_ENV === 'production' && fs.existsSync(activeDist)) {
    app.use(express.static(activeDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(activeDist, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        success: true,
        service: 'SpeedTwin V10 Phase 1 — Rural Road Safety Intelligence API',
        version: 'v10.0.0-phase1',
        health: '/api/health'
      });
    });
  }

  app.use(errorHandler);
  return app;
}
