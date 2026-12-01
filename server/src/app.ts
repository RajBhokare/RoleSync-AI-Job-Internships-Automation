import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { db } from './db/client.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import applicationRoutes from './routes/applicationRoutes.js';
import authRoutes from './routes/authRoutes.js';
import gmailRoutes from './routes/gmailRoutes.js';
import jobsRoutes from './routes/jobs.js';
import profileRoutes from './routes/profileRoutes.js';
import qaVaultRoutes from './routes/qaVaultRoutes.js';

export function createApp() {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  if (env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'rolesync-api',
      dbMode: db.getMode(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/qa-vault', qaVaultRoutes);
  app.use('/api/jobs', jobsRoutes);
  app.use('/api/applications', applicationRoutes);
  app.use('/api/gmail', gmailRoutes);
  app.use('/api/analytics', analyticsRoutes);

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled express error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  });

  return app;
}
