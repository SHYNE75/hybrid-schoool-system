import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { LinkedStudentSummary, SchoolSummary, UserPublic, UserRole } from '../shared/types.js';
import { DEFAULT_THEME_COLOR, type SchoolDb } from './db.js';

export const SESSION_COOKIE_NAME = 'edubridge_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthenticatedRequest extends Request {
  user?: UserPublic;
  school?: SchoolSummary;
}

interface SessionPayload {
  userId: number;
  schoolId: number;
  role: UserRole;
  exp: number;
}

export function isDemoLoginEnabled(): boolean {
  if (process.env.ENABLE_DEMO_LOGIN === 'true') return true;
  if (process.env.ENABLE_DEMO_LOGIN === 'false') return false;
  return process.env.NODE_ENV !== 'production';
}

/**
 * Hashes a plain-text password using scrypt with a per-user random salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verifies a plain-text password against a stored salt:hash value in constant time.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

/**
 * Creates an HMAC-signed session token for a user within a specific school.
 */
export function createSessionToken(
  userId: number,
  schoolId: number,
  role: UserRole,
  secret: string
): string {
  const payload: SessionPayload = {
    userId,
    schoolId,
    role,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

/**
 * Verifies an HMAC-signed session token and returns its payload if valid and unexpired.
 */
export function verifySessionToken(token: string, secret: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.userId || !parsed.schoolId || !parsed.role || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function mapSchoolRow(row: Record<string, unknown>): SchoolSummary {
  const id = Number(row.id);
  const logoFileId =
    row.logo_file_id !== null && row.logo_file_id !== undefined ? Number(row.logo_file_id) : null;
  return {
    id,
    name: String(row.name),
    slug: String(row.slug),
    themeColor: row.theme_color ? String(row.theme_color) : DEFAULT_THEME_COLOR,
    logoUrl: logoFileId ? `/api/auth/schools/${id}/logo?v=${logoFileId}` : null,
  };
}

export function mapUserRow(row: Record<string, unknown>): UserPublic {
  return {
    id: Number(row.id),
    schoolId: Number(row.school_id),
    schoolName: String(row.school_name ?? ''),
    email: String(row.email),
    fullName: String(row.full_name),
    role: row.role as UserRole,
    gradeLevel: row.grade_level ? String(row.grade_level) : null,
    createdAt: String(row.created_at),
  };
}

/**
 * Fetches all students linked to a parent account within the same school.
 */
export function getLinkedChildren(
  db: SchoolDb,
  parentId: number,
  schoolId: number
): LinkedStudentSummary[] {
  const rows = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.grade_level
       FROM parent_links pl
       JOIN users u ON u.id = pl.student_id
       WHERE pl.parent_id = ? AND u.school_id = ?
       ORDER BY u.full_name ASC`
    )
    .all(parentId, schoolId) as Record<string, unknown>[];

  return rows.map((row) => ({
    id: Number(row.id),
    fullName: String(row.full_name),
    email: String(row.email),
    gradeLevel: row.grade_level ? String(row.grade_level) : null,
  }));
}

/**
 * Attaches req.user and req.school from the session cookie and rejects unauthenticated callers.
 */
export function createRequireAuth(db: SchoolDb, secret: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const payload = verifySessionToken(token, secret);
    if (!payload) {
      res.status(401).json({ error: 'Invalid or expired session' });
      return;
    }

    const row = db
      .prepare(
        `SELECT u.id, u.school_id, s.name AS school_name, s.slug AS school_slug,
                s.theme_color, s.logo_file_id,
                u.email, u.full_name, u.role, u.grade_level, u.created_at
         FROM users u
         JOIN schools s ON s.id = u.school_id
         WHERE u.id = ? AND u.school_id = ?`
      )
      .get(payload.userId, payload.schoolId) as Record<string, unknown> | undefined;

    if (!row) {
      res.status(401).json({ error: 'User account not found' });
      return;
    }

    req.user = mapUserRow(row);
    req.school = mapSchoolRow({
      id: row.school_id,
      name: row.school_name,
      slug: row.school_slug,
      theme_color: row.theme_color,
      logo_file_id: row.logo_file_id,
    });
    next();
  };
}

/**
 * Ensures the authenticated user holds one of the allowed roles.
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action' });
      return;
    }
    next();
  };
}

/**
 * Returns true if the caller may view/manage a specific class within their own school.
 */
export function canAccessClass(db: SchoolDb, user: UserPublic, classId: number): boolean {
  const cls = db
    .prepare('SELECT id, school_id, teacher_id FROM classes WHERE id = ?')
    .get(classId) as { id: number; school_id: number; teacher_id: number } | undefined;

  if (!cls || Number(cls.school_id) !== user.schoolId) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'teacher') return Number(cls.teacher_id) === user.id;

  if (user.role === 'student') {
    const row = db
      .prepare('SELECT 1 FROM enrollments WHERE class_id = ? AND student_id = ?')
      .get(classId, user.id);
    return Boolean(row);
  }

  const row = db
    .prepare(
      `SELECT 1
       FROM enrollments e
       JOIN parent_links pl ON pl.student_id = e.student_id
       JOIN users u ON u.id = e.student_id
       WHERE e.class_id = ? AND pl.parent_id = ? AND u.school_id = ?
       LIMIT 1`
    )
    .get(classId, user.id, user.schoolId);
  return Boolean(row);
}

/**
 * Returns true if the caller is allowed to view a specific student's grades/attendance in their school.
 */
export function canAccessStudentRecord(db: SchoolDb, user: UserPublic, studentId: number): boolean {
  const student = db
    .prepare('SELECT id, school_id FROM users WHERE id = ? AND role = ?')
    .get(studentId, 'student') as { id: number; school_id: number } | undefined;

  if (!student || Number(student.school_id) !== user.schoolId) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'student') return user.id === studentId;
  if (user.role === 'parent') {
    const link = db
      .prepare('SELECT 1 FROM parent_links WHERE parent_id = ? AND student_id = ?')
      .get(user.id, studentId);
    return Boolean(link);
  }
  return false;
}
