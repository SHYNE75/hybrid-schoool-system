import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { isDemoLoginEnabled } from './auth.js';
import { createDatabase } from './db.js';
import { seedIfEmpty } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.DATA_DIR ?? path.resolve(__dirname, '../data');
const dbPath = process.env.DB_PATH ?? path.join(dataDir, 'school.db');
const uploadDir = process.env.UPLOAD_DIR ?? path.join(dataDir, 'uploads');
const port = Number(process.env.PORT ?? 3001);

function resolveSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    return process.env.SESSION_SECRET.trim();
  }
  if (process.env.NODE_ENV === 'production') {
    fs.mkdirSync(dataDir, { recursive: true });
    const secretFile = path.join(dataDir, '.session-secret');
    if (fs.existsSync(secretFile)) {
      return fs.readFileSync(secretFile, 'utf8').trim();
    }
    const generated = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(secretFile, generated, 'utf8');
    return generated;
  }
  return 'edubridge-local-dev-secret';
}

const db = createDatabase(dbPath);
if (isDemoLoginEnabled() || process.env.SEED_DEMO_SCHOOL === 'true') {
  seedIfEmpty(db);
}

const app = createApp(db, { sessionSecret: resolveSessionSecret(), uploadDir });
app.listen(port, () => {
  console.log(`EduBridge Hybrid API listening on http://localhost:${port}`);
});
