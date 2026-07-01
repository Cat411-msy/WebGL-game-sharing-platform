import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'fs';
import path from 'path';

import authRoutes from './routes/auth';
import { createHealthRouter, type ReadinessCheck } from './routes/health';
import gameRoutes from './routes/games';
import ratingRoutes from './routes/ratings';
import playSessionRoutes from './routes/playSessions';
import adminUserRoutes from './routes/adminUsers';
import { errorHandler } from './middleware/errorHandler';
import { notFound } from './middleware/notFound';
import { setLegacyWebGLHeaders } from './config/mimeTypes';
import db from './utils/db';
import { runtimeConfig } from './config/runtime';
import { requestContextMiddleware } from './middleware/requestContext';
import { createMetricsRouter } from './routes/metrics';

export interface AppDependencies {
  uploadPath?: string;
  readinessCheck?: ReadinessCheck;
  corsOrigins?: string[];
}

const ensureUploadDirectories = (uploadPath: string) => {
  if (!fs.existsSync(uploadPath)) {
    fs.mkdirSync(uploadPath, { recursive: true });
  }

  const imagesPath = path.join(uploadPath, 'images');
  if (!fs.existsSync(imagesPath)) {
    fs.mkdirSync(imagesPath, { recursive: true });
  }

  return imagesPath;
};

export const createApp = (dependencies: AppDependencies = {}): Express => {
  const app = express();
  app.set('trust proxy', 1);
  const uploadPath = dependencies.uploadPath || process.env.UPLOAD_PATH || './public/games';
  const readinessCheck = dependencies.readinessCheck || db.checkReady;
  const corsOrigins = dependencies.corsOrigins || runtimeConfig.corsOrigins;
  const imagesPath = ensureUploadDirectories(uploadPath);

  app.use(requestContextMiddleware);
  app.use(helmet({
    frameguard: { action: 'sameorigin' },
  }));
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && !corsOrigins.includes(origin)) {
      return res.status(403).json({
        error: {
          code: 'CORS_ORIGIN_DENIED',
          message: 'Origin is not allowed',
        },
      });
    }
    next();
  });
  app.use(cors({
    origin: corsOrigins,
    credentials: true,
  }));
  app.use(express.json({ limit: '64kb' }));
  app.use(express.urlencoded({ extended: true, limit: '64kb' }));

  app.use(
    '/games',
    express.static(uploadPath, {
      setHeaders: setLegacyWebGLHeaders,
    })
  );

  app.use('/images', express.static(imagesPath));

  app.use('/health', createHealthRouter(readinessCheck));
  app.use('/metrics', createMetricsRouter());
  app.use('/api/auth', authRoutes);
  app.use('/api/games', gameRoutes);
  app.use('/api/ratings', ratingRoutes);
  app.use('/api/play-sessions', playSessionRoutes);
  app.use('/api/admin', adminUserRoutes);

  app.get('/', (_req, res) => {
    res.json({ message: 'Game review platform API is running' });
  });

  app.use(notFound);
  app.use(errorHandler);

  return app;
};
