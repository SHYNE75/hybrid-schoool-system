import { Router } from 'express';
import type { DemoUserPreview, SchoolSummary } from '../../shared/types.js';
import {
  type AuthenticatedRequest,
  SESSION_COOKIE_NAME,
  createSessionToken,
  getLinkedChildren,
  hashPassword,
  isDemoLoginEnabled,
  mapSchoolRow,
  mapUserRow,
  verifyPassword,
} from '../auth.js';
import { DEFAULT_THEME_COLOR, type SchoolDb, slugifySchoolName } from '../db.js';
import { DEMO_PASSWORD, SAMPLE_SCHOOL_NAME } from '../seed.js';
import { sendStoredFile } from './uploads.js';

function setSessionCookie(
  req: import('express').Request,
  res: import('express').Response,
  token: string
): void {
  const isSecure = process.env.COOKIE_SECURE === 'true' || req.secure;
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function generateUniqueSlug(db: SchoolDb, schoolName: string): string {
  const base = slugifySchoolName(schoolName);
  let candidate = base;
  let counter = 2;
  while (db.prepare('SELECT 1 FROM schools WHERE slug = ?').get(candidate)) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  return candidate;
}

export function createAuthRouter(
  db: SchoolDb,
  sessionSecret: string,
  uploadDir: string,
  requireAuth: ReturnType<typeof import('../auth.js').createRequireAuth>
): Router {
  const router = Router();

  router.get('/schools', (_req, res) => {
    const rows = isDemoLoginEnabled()
      ? (db
          .prepare('SELECT id, name, slug, theme_color, logo_file_id FROM schools ORDER BY id ASC')
          .all() as Record<string, unknown>[])
      : (db
          .prepare(
            'SELECT id, name, slug, theme_color, logo_file_id FROM schools WHERE name != ? ORDER BY id ASC'
          )
          .all(SAMPLE_SCHOOL_NAME) as Record<string, unknown>[]);

    const schools: SchoolSummary[] = rows.map(mapSchoolRow);
    res.json({ schools });
  });

  router.get('/schools/:id/logo', (req, res) => {
    const schoolId = Number(req.params.id);
    const school = db
      .prepare('SELECT logo_file_id FROM schools WHERE id = ?')
      .get(schoolId) as { logo_file_id: number | null } | undefined;

    if (!school || !school.logo_file_id) {
      res.status(404).json({ error: 'Logo not found' });
      return;
    }

    sendStoredFile(db, uploadDir, Number(school.logo_file_id), res, schoolId);
  });

  router.post('/register-school', (req, res) => {
    const schoolName = typeof req.body?.schoolName === 'string' ? req.body.schoolName.trim() : '';
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rawColor = typeof req.body?.themeColor === 'string' ? req.body.themeColor.trim() : '';
    const themeColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : DEFAULT_THEME_COLOR;

    if (!schoolName || !fullName || !email || password.length < 4) {
      res.status(400).json({
        error: 'School name, admin full name, email, and password (min 4 chars) are required',
      });
      return;
    }

    const existingSchool = db.prepare('SELECT id FROM schools WHERE name = ?').get(schoolName);
    if (existingSchool) {
      res.status(409).json({
        error: 'A school with this name already exists. Please sign in or choose another name.',
      });
      return;
    }

    const slug = generateUniqueSlug(db, schoolName);
    const passwordHash = hashPassword(password);

    let newSchoolId = 0;
    let newUserId = 0;

    db.exec('BEGIN');
    try {
      newSchoolId = Number(
        db
          .prepare('INSERT INTO schools (name, slug, theme_color) VALUES (?, ?, ?)')
          .run(schoolName, slug, themeColor).lastInsertRowid
      );
      newUserId = Number(
        db
          .prepare(
            'INSERT INTO users (school_id, email, password_hash, full_name, role, grade_level) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(newSchoolId, email, passwordHash, fullName, 'admin', null).lastInsertRowid
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create school' });
      return;
    }

    const row = db
      .prepare(
        `SELECT u.id, u.school_id, s.name AS school_name, s.slug AS school_slug,
                s.theme_color, s.logo_file_id,
                u.email, u.full_name, u.role, u.grade_level, u.created_at
         FROM users u
         JOIN schools s ON s.id = u.school_id
         WHERE u.id = ?`
      )
      .get(newUserId) as Record<string, unknown>;

    const user = mapUserRow(row);
    const school = mapSchoolRow({
      id: row.school_id,
      name: row.school_name,
      slug: row.school_slug,
      theme_color: row.theme_color,
      logo_file_id: row.logo_file_id,
    });
    const token = createSessionToken(user.id, school.id, user.role, sessionSecret);
    setSessionCookie(req, res, token);

    res.status(201).json({ user, school, children: [] });
  });

  router.post('/login', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const schoolId = req.body?.schoolId ? Number(req.body.schoolId) : null;

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    const baseQuery = `
      SELECT u.id, u.school_id, s.name AS school_name, s.slug AS school_slug,
             s.theme_color, s.logo_file_id,
             u.email, u.password_hash, u.full_name, u.role, u.grade_level, u.created_at
      FROM users u
      JOIN schools s ON s.id = u.school_id
    `;

    let row: Record<string, unknown> | undefined;
    if (schoolId) {
      row = db
        .prepare(`${baseQuery} WHERE u.school_id = ? AND u.email = ?`)
        .get(schoolId, email) as Record<string, unknown> | undefined;
    } else {
      const matches = db
        .prepare(`${baseQuery} WHERE u.email = ?`)
        .all(email) as Record<string, unknown>[];
      if (matches.length > 1) {
        res.status(400).json({ error: 'Multiple schools use this email. Please select your school first.' });
        return;
      }
      row = matches[0];
    }

    if (!row || !verifyPassword(password, String(row.password_hash))) {
      res.status(401).json({ error: 'Invalid school, email, or password' });
      return;
    }

    const user = mapUserRow(row);
    const school = mapSchoolRow({
      id: row.school_id,
      name: row.school_name,
      slug: row.school_slug,
      theme_color: row.theme_color,
      logo_file_id: row.logo_file_id,
    });
    const token = createSessionToken(user.id, school.id, user.role, sessionSecret);
    setSessionCookie(req, res, token);

    const children = user.role === 'parent' ? getLinkedChildren(db, user.id, school.id) : [];
    res.json({ user, school, children });
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const school = req.school!;
    const children = user.role === 'parent' ? getLinkedChildren(db, user.id, school.id) : [];
    res.json({ user, school, children });
  });

  router.post('/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!currentPassword || newPassword.length < 6) {
      res.status(400).json({
        error: 'Current password is required and new password must be at least 6 characters',
      });
      return;
    }

    const row = db
      .prepare('SELECT password_hash FROM users WHERE id = ? AND school_id = ?')
      .get(user.id, user.schoolId) as { password_hash: string } | undefined;

    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      res.status(401).json({ error: 'Current password is incorrect' });
      return;
    }

    const nextHash = hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, user.id);
    res.json({ ok: true });
  });

  router.get('/demo-users', (_req, res) => {
    if (!isDemoLoginEnabled()) {
      res.json({ enabled: false, users: [] });
      return;
    }

    const demoEmails = [
      'admin@demoacademy.edu',
      'ms.rivera@demoacademy.edu',
      'maya.patel@demoacademy.edu',
      'priya.patel@demoacademy.edu',
    ];
    const placeholders = demoEmails.map(() => '?').join(', ');
    const rows = db
      .prepare(
        `SELECT u.email, u.full_name, u.role, u.grade_level, s.id AS school_id, s.name AS school_name
         FROM users u
         JOIN schools s ON s.id = u.school_id
         WHERE s.name = ? AND u.email IN (${placeholders})`
      )
      .all(SAMPLE_SCHOOL_NAME, ...demoEmails) as Record<string, unknown>[];

    const byEmail = new Map(rows.map((r) => [String(r.email).toLowerCase(), r]));
    const previews: DemoUserPreview[] = demoEmails
      .map((email) => byEmail.get(email))
      .filter((r): r is Record<string, unknown> => Boolean(r))
      .map((r) => ({
        schoolId: Number(r.school_id),
        schoolName: String(r.school_name),
        email: String(r.email),
        fullName: String(r.full_name),
        role: r.role as DemoUserPreview['role'],
        gradeLevel: r.grade_level ? String(r.grade_level) : null,
        hint: DEMO_PASSWORD,
      }));

    res.json({ enabled: previews.length > 0, users: previews });
  });

  return router;
}
