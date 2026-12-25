import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { createRequireAuth } from './auth.js';
import type { SchoolDb } from './db.js';
import { createAdminRouter } from './routes/admin.js';
import { createAnnouncementsRouter } from './routes/announcements.js';
import { createAssignmentsRouter } from './routes/assignments.js';
import { createAuthRouter } from './routes/auth.js';
import { createClassesRouter } from './routes/classes.js';
import { createUploadsRouter } from './routes/uploads.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface AppOptions {
  sessionSecret?: string;
  uploadDir?: string;
}

export function createApp(db: SchoolDb, options: AppOptions = {}): Express {
  const sessionSecret =
    options.sessionSecret ?? process.env.SESSION_SECRET ?? 'edubridge-local-dev-secret';
  const uploadDir =
    options.uploadDir ?? process.env.UPLOAD_DIR ?? path.resolve(__dirname, '../data/uploads');

  const app = express();
  app.set('trust proxy', 1);
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json());
  app.use(cookieParser());

  const requireAuth = createRequireAuth(db, sessionSecret);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/auth', createAuthRouter(db, sessionSecret, uploadDir, requireAuth));
  app.use('/api/admin', createAdminRouter(db, uploadDir, requireAuth));
  app.use('/api', createUploadsRouter(db, uploadDir, requireAuth));
  app.use('/api', createClassesRouter(db, requireAuth));
  app.use('/api', createAssignmentsRouter(db, requireAuth));
  app.use('/api', createAnnouncementsRouter(db, requireAuth));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  const clientDist = path.resolve(__dirname, '../dist/client');
  if (fs.existsSync(path.join(clientDist, 'index.html'))) {
    app.use(express.static(clientDist, { dotfiles: 'allow' }));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'), { dotfiles: 'allow' });
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
