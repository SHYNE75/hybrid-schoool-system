import { Router } from 'express';
import type { DeliveryMode, SessionMode, UserPublic, UserRole } from '../../shared/types.js';
import {
  type AuthenticatedRequest,
  hashPassword,
  mapSchoolRow,
  mapUserRow,
  requireRole,
} from '../auth.js';
import { type SchoolDb, slugifySchoolName } from '../db.js';
import { createUploadMiddleware, saveUploadedFile } from './uploads.js';

const VALID_ROLES: UserRole[] = ['admin', 'teacher', 'student', 'parent'];
const VALID_DELIVERY_MODES: DeliveryMode[] = ['in_person', 'online', 'hybrid'];
const VALID_SESSION_MODES: SessionMode[] = ['in_person', 'online'];

function autoEnrollStudentByGrade(
  db: SchoolDb,
  schoolId: number,
  studentId: number,
  gradeLevel: string | null
): number {
  if (!gradeLevel || !gradeLevel.trim()) return 0;
  const matchingClasses = db
    .prepare(
      `SELECT id FROM classes
       WHERE school_id = ? AND LOWER(TRIM(grade_level)) = LOWER(TRIM(?))`
    )
    .all(schoolId, gradeLevel) as { id: number }[];

  const insertEnroll = db.prepare(
    'INSERT OR IGNORE INTO enrollments (class_id, student_id) VALUES (?, ?)'
  );
  let added = 0;
  for (const cls of matchingClasses) {
    const res = insertEnroll.run(Number(cls.id), studentId);
    added += Number(res.changes);
  }
  return added;
}

function autoEnrollClassByGrade(
  db: SchoolDb,
  schoolId: number,
  classId: number,
  gradeLevel: string
): number {
  if (!gradeLevel.trim()) return 0;
  const matchingStudents = db
    .prepare(
      `SELECT id FROM users
       WHERE school_id = ? AND role = 'student'
         AND grade_level IS NOT NULL AND LOWER(TRIM(grade_level)) = LOWER(TRIM(?))`
    )
    .all(schoolId, gradeLevel) as { id: number }[];

  const insertEnroll = db.prepare(
    'INSERT OR IGNORE INTO enrollments (class_id, student_id) VALUES (?, ?)'
  );
  let added = 0;
  for (const stu of matchingStudents) {
    const res = insertEnroll.run(classId, Number(stu.id));
    added += Number(res.changes);
  }
  return added;
}

function getSchoolById(db: SchoolDb, schoolId: number) {
  const row = db
    .prepare('SELECT id, name, slug, theme_color, logo_file_id FROM schools WHERE id = ?')
    .get(schoolId) as Record<string, unknown>;
  return mapSchoolRow(row);
}

export function createAdminRouter(
  db: SchoolDb,
  uploadDir: string,
  requireAuth: ReturnType<typeof import('../auth.js').createRequireAuth>
): Router {
  const router = Router();
  router.use(requireAuth, requireRole('admin'));
  const uploadLogo = createUploadMiddleware(3 * 1024 * 1024, true);

  router.patch('/school', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const current = getSchoolById(db, schoolId);
    const nextName =
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim()
        : current.name;
    const rawColor =
      typeof req.body?.themeColor === 'string' ? req.body.themeColor.trim() : current.themeColor;

    if (!/^#[0-9a-fA-F]{6}$/.test(rawColor)) {
      res.status(400).json({ error: 'Theme color must be a valid 6-digit hex color (e.g. #4f46e5)' });
      return;
    }

    if (nextName.toLowerCase() !== current.name.toLowerCase()) {
      const duplicate = db
        .prepare('SELECT id FROM schools WHERE name = ? AND id != ?')
        .get(nextName, schoolId);
      if (duplicate) {
        res.status(409).json({ error: 'Another school already uses that name' });
        return;
      }
    }

    let nextSlug = current.slug;
    if (nextName !== current.name) {
      const base = slugifySchoolName(nextName);
      nextSlug = base;
      let counter = 2;
      while (db.prepare('SELECT 1 FROM schools WHERE slug = ? AND id != ?').get(nextSlug, schoolId)) {
        nextSlug = `${base}-${counter}`;
        counter += 1;
      }
    }

    db.prepare('UPDATE schools SET name = ?, slug = ?, theme_color = ? WHERE id = ?').run(
      nextName,
      nextSlug,
      rawColor,
      schoolId
    );

    res.json({ school: getSchoolById(db, schoolId) });
  });

  router.post('/school/logo', (req: AuthenticatedRequest, res) => {
    uploadLogo.single('logo')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Logo upload failed' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Please select an image file for the school logo' });
        return;
      }

      const schoolId = req.user!.schoolId;
      const saved = saveUploadedFile(db, uploadDir, schoolId, req.user!.id, req.file);
      db.prepare('UPDATE schools SET logo_file_id = ? WHERE id = ?').run(saved.id, schoolId);
      res.json({ school: getSchoolById(db, schoolId) });
    });
  });

  router.delete('/school/logo', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    db.prepare('UPDATE schools SET logo_file_id = NULL WHERE id = ?').run(schoolId);
    res.json({ school: getSchoolById(db, schoolId) });
  });

  router.get('/overview', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const roleCounts = db
      .prepare('SELECT role, COUNT(*) AS count FROM users WHERE school_id = ? GROUP BY role')
      .all(schoolId) as { role: UserRole; count: number }[];

    const countsByRole = new Map(roleCounts.map((r) => [r.role, Number(r.count)]));
    const classCountRow = db
      .prepare('SELECT COUNT(*) AS count FROM classes WHERE school_id = ?')
      .get(schoolId) as { count: number };

    const attRows = db
      .prepare(
        `SELECT a.status, COUNT(*) AS count
         FROM attendance a
         JOIN classes c ON c.id = a.class_id
         WHERE c.school_id = ?
         GROUP BY a.status`
      )
      .all(schoolId) as { status: string; count: number }[];
    const attMap = new Map(attRows.map((r) => [r.status, Number(r.count)]));

    res.json({
      totalStudents: countsByRole.get('student') ?? 0,
      totalTeachers: countsByRole.get('teacher') ?? 0,
      totalParents: countsByRole.get('parent') ?? 0,
      totalClasses: Number(classCountRow.count),
      attendanceSummary: {
        presentInPerson: attMap.get('present_in_person') ?? 0,
        presentOnline: attMap.get('present_online') ?? 0,
        late: attMap.get('late') ?? 0,
        absent: attMap.get('absent') ?? 0,
        excused: attMap.get('excused') ?? 0,
      },
    });
  });

  router.get('/users', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const roleFilter = typeof req.query.role === 'string' ? req.query.role : null;
    if (roleFilter && !VALID_ROLES.includes(roleFilter as UserRole)) {
      res.status(400).json({ error: 'Invalid role filter' });
      return;
    }

    const baseSelect = `
      SELECT u.id, u.school_id, s.name AS school_name, u.email, u.full_name, u.role, u.grade_level, u.created_at
      FROM users u
      JOIN schools s ON s.id = u.school_id
      WHERE u.school_id = ?
    `;

    const rows = roleFilter
      ? (db
          .prepare(`${baseSelect} AND u.role = ? ORDER BY u.full_name ASC`)
          .all(schoolId, roleFilter) as Record<string, unknown>[])
      : (db
          .prepare(`${baseSelect} ORDER BY u.role, u.full_name ASC`)
          .all(schoolId) as Record<string, unknown>[]);

    res.json({ users: rows.map(mapUserRow) });
  });

  router.post('/users', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const role = req.body?.role as UserRole;
    const gradeLevel =
      typeof req.body?.gradeLevel === 'string' && req.body.gradeLevel.trim()
        ? req.body.gradeLevel.trim()
        : null;

    if (!email || !password || password.length < 4 || !fullName || !VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'Valid email, password (min 4 chars), fullName, and role are required' });
      return;
    }

    if (role === 'student' && !gradeLevel) {
      res.status(400).json({ error: 'Grade level is required for student accounts' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE school_id = ? AND email = ?')
      .get(schoolId, email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists in your school' });
      return;
    }

    const parentInput = req.body?.parent as
      | {
          mode?: 'new' | 'existing' | 'none';
          parentId?: number;
          fullName?: string;
          email?: string;
          password?: string;
        }
      | undefined;

    if (role === 'student' && parentInput && parentInput.mode === 'new') {
      const pName = typeof parentInput.fullName === 'string' ? parentInput.fullName.trim() : '';
      const pEmail = typeof parentInput.email === 'string' ? parentInput.email.trim().toLowerCase() : '';
      const pPassword = typeof parentInput.password === 'string' ? parentInput.password : '';

      if (!pName || !pEmail || pPassword.length < 4) {
        res.status(400).json({
          error: 'Parent full name, email, and password (min 4 chars) are required when creating a linked parent',
        });
        return;
      }
      if (pEmail === email) {
        res.status(400).json({ error: 'Parent email must be different from the student email' });
        return;
      }
    }

    const fetchUserById = (userId: number): UserPublic => {
      const row = db
        .prepare(
          `SELECT u.id, u.school_id, s.name AS school_name, u.email, u.full_name, u.role, u.grade_level, u.created_at
           FROM users u
           JOIN schools s ON s.id = u.school_id
           WHERE u.id = ?`
        )
        .get(userId) as Record<string, unknown>;
      return mapUserRow(row);
    };

    let createdUserId = 0;
    let linkedParent: UserPublic | null = null;
    let autoEnrolledCount = 0;

    db.exec('BEGIN');
    try {
      const passwordHash = hashPassword(password);
      createdUserId = Number(
        db
          .prepare(
            'INSERT INTO users (school_id, email, password_hash, full_name, role, grade_level) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(schoolId, email, passwordHash, fullName, role, role === 'student' ? gradeLevel : null)
          .lastInsertRowid
      );

      if (role === 'student') {
        autoEnrolledCount = autoEnrollStudentByGrade(db, schoolId, createdUserId, gradeLevel);

        if (parentInput && parentInput.mode === 'existing') {
          const parentId = Number(parentInput.parentId);
          const existingParent = db
            .prepare('SELECT id, role FROM users WHERE id = ? AND school_id = ?')
            .get(parentId, schoolId) as { id: number; role: string } | undefined;

          if (!existingParent || existingParent.role !== 'parent') {
            throw new Error('Selected parent account was not found in your school');
          }
          db.prepare('INSERT OR IGNORE INTO parent_links (parent_id, student_id) VALUES (?, ?)').run(
            parentId,
            createdUserId
          );
          linkedParent = fetchUserById(parentId);
        } else if (parentInput && parentInput.mode === 'new') {
          const pName = parentInput.fullName!.trim();
          const pEmail = parentInput.email!.trim().toLowerCase();
          const pPassword = parentInput.password!;

          const existingByEmail = db
            .prepare('SELECT id, role FROM users WHERE school_id = ? AND email = ?')
            .get(schoolId, pEmail) as { id: number; role: string } | undefined;

          let parentId: number;
          if (existingByEmail) {
            if (existingByEmail.role !== 'parent') {
              throw new Error('A non-parent account already uses that parent email address');
            }
            parentId = Number(existingByEmail.id);
          } else {
            const pHash = hashPassword(pPassword);
            parentId = Number(
              db
                .prepare(
                  'INSERT INTO users (school_id, email, password_hash, full_name, role, grade_level) VALUES (?, ?, ?, ?, ?, ?)'
                )
                .run(schoolId, pEmail, pHash, pName, 'parent', null).lastInsertRowid
            );
          }

          db.prepare('INSERT OR IGNORE INTO parent_links (parent_id, student_id) VALUES (?, ?)').run(
            parentId,
            createdUserId
          );
          linkedParent = fetchUserById(parentId);
        }
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create account' });
      return;
    }

    res.status(201).json({
      user: fetchUserById(createdUserId),
      linkedParent,
      autoEnrolledCount,
    });
  });

  router.patch('/users/:id', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const userId = Number(req.params.id);

    const existing = db
      .prepare('SELECT id, email, full_name, role, grade_level FROM users WHERE id = ? AND school_id = ?')
      .get(userId, schoolId) as
      | { id: number; email: string; full_name: string; role: UserRole; grade_level: string | null }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'User not found in your school' });
      return;
    }

    const fullName =
      typeof req.body?.fullName === 'string' && req.body.fullName.trim()
        ? req.body.fullName.trim()
        : existing.full_name;
    const email =
      typeof req.body?.email === 'string' && req.body.email.trim()
        ? req.body.email.trim().toLowerCase()
        : existing.email;
    const gradeLevel =
      existing.role === 'student'
        ? typeof req.body?.gradeLevel === 'string' && req.body.gradeLevel.trim()
          ? req.body.gradeLevel.trim()
          : existing.grade_level
        : null;
    const newPassword = typeof req.body?.password === 'string' ? req.body.password : '';

    if (newPassword && newPassword.length < 4) {
      res.status(400).json({ error: 'Password must be at least 4 characters' });
      return;
    }

    const dup = db
      .prepare('SELECT id FROM users WHERE school_id = ? AND email = ? AND id != ?')
      .get(schoolId, email, userId);
    if (dup) {
      res.status(409).json({ error: 'Another user in your school already uses that email' });
      return;
    }

    db.exec('BEGIN');
    try {
      db.prepare('UPDATE users SET full_name = ?, email = ?, grade_level = ? WHERE id = ?').run(
        fullName,
        email,
        gradeLevel,
        userId
      );
      if (newPassword) {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
          hashPassword(newPassword),
          userId
        );
      }
      if (existing.role === 'student' && gradeLevel && gradeLevel !== existing.grade_level) {
        autoEnrollStudentByGrade(db, schoolId, userId, gradeLevel);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update user' });
      return;
    }

    const updated = db
      .prepare(
        `SELECT u.id, u.school_id, s.name AS school_name, u.email, u.full_name, u.role, u.grade_level, u.created_at
         FROM users u
         JOIN schools s ON s.id = u.school_id
         WHERE u.id = ?`
      )
      .get(userId) as Record<string, unknown>;

    res.json({ user: mapUserRow(updated) });
  });

  router.delete('/users/:id', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const userId = Number(req.params.id);

    if (userId === req.user!.id) {
      res.status(400).json({ error: 'You cannot delete your own currently signed-in admin account' });
      return;
    }

    const existing = db
      .prepare('SELECT id, role FROM users WHERE id = ? AND school_id = ?')
      .get(userId, schoolId) as { id: number; role: UserRole } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'User not found in your school' });
      return;
    }

    if (existing.role === 'teacher') {
      const assignedClass = db
        .prepare('SELECT id FROM classes WHERE teacher_id = ? AND school_id = ? LIMIT 1')
        .get(userId, schoolId);
      if (assignedClass) {
        res.status(400).json({
          error: 'Reassign or delete this teacher’s classes before removing their account',
        });
        return;
      }
    }

    db.prepare('DELETE FROM attendance WHERE marked_by = ?').run(userId);
    db.prepare('DELETE FROM users WHERE id = ? AND school_id = ?').run(userId, schoolId);
    res.json({ ok: true });
  });

  router.get('/parent-links', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const rows = db
      .prepare(
        `SELECT pl.id,
                pl.parent_id, p.full_name AS parent_name, p.email AS parent_email,
                pl.student_id, s.full_name AS student_name, s.email AS student_email, s.grade_level
         FROM parent_links pl
         JOIN users p ON p.id = pl.parent_id
         JOIN users s ON s.id = pl.student_id
         WHERE p.school_id = ? AND s.school_id = ?
         ORDER BY p.full_name ASC, s.full_name ASC`
      )
      .all(schoolId, schoolId) as Record<string, unknown>[];

    res.json({
      links: rows.map((r) => ({
        id: Number(r.id),
        parentId: Number(r.parent_id),
        parentName: String(r.parent_name),
        parentEmail: String(r.parent_email),
        studentId: Number(r.student_id),
        studentName: String(r.student_name),
        studentEmail: String(r.student_email),
        gradeLevel: r.grade_level ? String(r.grade_level) : null,
      })),
    });
  });

  router.post('/parent-links', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const parentId = Number(req.body?.parentId);
    const studentId = Number(req.body?.studentId);

    const parent = db
      .prepare('SELECT id, role FROM users WHERE id = ? AND school_id = ?')
      .get(parentId, schoolId) as { id: number; role: string } | undefined;
    const student = db
      .prepare('SELECT id, role FROM users WHERE id = ? AND school_id = ?')
      .get(studentId, schoolId) as { id: number; role: string } | undefined;

    if (!parent || parent.role !== 'parent' || !student || student.role !== 'student') {
      res.status(400).json({ error: 'Valid parent and student accounts in your school are required' });
      return;
    }

    const duplicate = db
      .prepare('SELECT id FROM parent_links WHERE parent_id = ? AND student_id = ?')
      .get(parentId, studentId);
    if (duplicate) {
      res.status(409).json({ error: 'Parent is already linked to this student' });
      return;
    }

    const result = db
      .prepare('INSERT INTO parent_links (parent_id, student_id) VALUES (?, ?)')
      .run(parentId, studentId);

    res.status(201).json({ id: Number(result.lastInsertRowid), parentId, studentId });
  });

  router.delete('/parent-links/:id', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const id = Number(req.params.id);
    const result = db
      .prepare(
        `DELETE FROM parent_links
         WHERE id = ?
           AND parent_id IN (SELECT id FROM users WHERE school_id = ?)`
      )
      .run(id, schoolId);
    if (Number(result.changes) === 0) {
      res.status(404).json({ error: 'Parent link not found' });
      return;
    }
    res.json({ ok: true });
  });

  router.post('/classes', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
    const gradeLevel = typeof req.body?.gradeLevel === 'string' ? req.body.gradeLevel.trim() : '';
    const teacherId = Number(req.body?.teacherId);
    const deliveryMode = req.body?.deliveryMode as DeliveryMode;
    const roomNumber =
      typeof req.body?.roomNumber === 'string' && req.body.roomNumber.trim()
        ? req.body.roomNumber.trim()
        : null;
    const meetingUrl =
      typeof req.body?.meetingUrl === 'string' && req.body.meetingUrl.trim()
        ? req.body.meetingUrl.trim()
        : null;

    if (!name || !code || !subject || !gradeLevel || !VALID_DELIVERY_MODES.includes(deliveryMode)) {
      res.status(400).json({ error: 'Name, code, subject, gradeLevel, and valid deliveryMode are required' });
      return;
    }

    const teacher = db
      .prepare('SELECT id, role FROM users WHERE id = ? AND school_id = ?')
      .get(teacherId, schoolId) as { id: number; role: string } | undefined;
    if (!teacher || teacher.role !== 'teacher') {
      res.status(400).json({ error: 'Selected teacher does not exist in your school' });
      return;
    }

    const existingCode = db
      .prepare('SELECT id FROM classes WHERE school_id = ? AND code = ?')
      .get(schoolId, code);
    if (existingCode) {
      res.status(409).json({ error: 'A class with that code already exists in your school' });
      return;
    }

    let classId = 0;
    let autoEnrolledCount = 0;

    db.exec('BEGIN');
    try {
      classId = Number(
        db
          .prepare(
            `INSERT INTO classes (school_id, name, code, subject, grade_level, teacher_id, delivery_mode, room_number, meeting_url)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(schoolId, name, code, subject, gradeLevel, teacherId, deliveryMode, roomNumber, meetingUrl)
          .lastInsertRowid
      );
      autoEnrolledCount = autoEnrollClassByGrade(db, schoolId, classId, gradeLevel);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create class' });
      return;
    }

    res.status(201).json({ id: classId, autoEnrolledCount });
  });

  router.patch('/classes/:id', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const classId = Number(req.params.id);

    const existing = db
      .prepare('SELECT * FROM classes WHERE id = ? AND school_id = ?')
      .get(classId, schoolId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Class not found in your school' });
      return;
    }

    const name =
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim()
        : String(existing.name);
    const code =
      typeof req.body?.code === 'string' && req.body.code.trim()
        ? req.body.code.trim().toUpperCase()
        : String(existing.code);
    const subject =
      typeof req.body?.subject === 'string' && req.body.subject.trim()
        ? req.body.subject.trim()
        : String(existing.subject);
    const gradeLevel =
      typeof req.body?.gradeLevel === 'string' && req.body.gradeLevel.trim()
        ? req.body.gradeLevel.trim()
        : String(existing.grade_level);
    const teacherId = req.body?.teacherId ? Number(req.body.teacherId) : Number(existing.teacher_id);
    const deliveryMode = (req.body?.deliveryMode ?? existing.delivery_mode) as DeliveryMode;
    const roomNumber =
      req.body?.roomNumber !== undefined
        ? typeof req.body.roomNumber === 'string' && req.body.roomNumber.trim()
          ? req.body.roomNumber.trim()
          : null
        : existing.room_number
          ? String(existing.room_number)
          : null;
    const meetingUrl =
      req.body?.meetingUrl !== undefined
        ? typeof req.body.meetingUrl === 'string' && req.body.meetingUrl.trim()
          ? req.body.meetingUrl.trim()
          : null
        : existing.meeting_url
          ? String(existing.meeting_url)
          : null;

    if (!VALID_DELIVERY_MODES.includes(deliveryMode)) {
      res.status(400).json({ error: 'Invalid deliveryMode' });
      return;
    }

    const teacher = db
      .prepare('SELECT id, role FROM users WHERE id = ? AND school_id = ?')
      .get(teacherId, schoolId) as { id: number; role: string } | undefined;
    if (!teacher || teacher.role !== 'teacher') {
      res.status(400).json({ error: 'Selected teacher does not exist in your school' });
      return;
    }

    const dupCode = db
      .prepare('SELECT id FROM classes WHERE school_id = ? AND code = ? AND id != ?')
      .get(schoolId, code, classId);
    if (dupCode) {
      res.status(409).json({ error: 'Another class in your school already uses that code' });
      return;
    }

    db.exec('BEGIN');
    try {
      db.prepare(
        `UPDATE classes
         SET name = ?, code = ?, subject = ?, grade_level = ?, teacher_id = ?, delivery_mode = ?, room_number = ?, meeting_url = ?
         WHERE id = ? AND school_id = ?`
      ).run(name, code, subject, gradeLevel, teacherId, deliveryMode, roomNumber, meetingUrl, classId, schoolId);

      if (gradeLevel !== String(existing.grade_level)) {
        autoEnrollClassByGrade(db, schoolId, classId, gradeLevel);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update class' });
      return;
    }

    res.json({ ok: true });
  });

  router.delete('/classes/:id', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const classId = Number(req.params.id);
    const result = db
      .prepare('DELETE FROM classes WHERE id = ? AND school_id = ?')
      .run(classId, schoolId);
    if (Number(result.changes) === 0) {
      res.status(404).json({ error: 'Class not found in your school' });
      return;
    }
    res.json({ ok: true });
  });

  router.post('/classes/:id/enroll', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const classId = Number(req.params.id);
    const studentId = Number(req.body?.studentId);

    const cls = db
      .prepare('SELECT id FROM classes WHERE id = ? AND school_id = ?')
      .get(classId, schoolId);
    const student = db
      .prepare('SELECT id, role FROM users WHERE id = ? AND school_id = ?')
      .get(studentId, schoolId) as { id: number; role: string } | undefined;

    if (!cls || !student || student.role !== 'student') {
      res.status(400).json({ error: 'Valid class and student in your school are required' });
      return;
    }

    const exists = db
      .prepare('SELECT id FROM enrollments WHERE class_id = ? AND student_id = ?')
      .get(classId, studentId);
    if (exists) {
      res.status(409).json({ error: 'Student is already enrolled in this class' });
      return;
    }

    const result = db
      .prepare('INSERT INTO enrollments (class_id, student_id) VALUES (?, ?)')
      .run(classId, studentId);

    res.status(201).json({ id: Number(result.lastInsertRowid), classId, studentId });
  });

  router.delete('/classes/:id/enroll/:studentId', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const classId = Number(req.params.id);
    const studentId = Number(req.params.studentId);
    const result = db
      .prepare(
        `DELETE FROM enrollments
         WHERE class_id = ? AND student_id = ?
           AND class_id IN (SELECT id FROM classes WHERE school_id = ?)`
      )
      .run(classId, studentId, schoolId);

    if (Number(result.changes) === 0) {
      res.status(404).json({ error: 'Enrollment not found' });
      return;
    }
    res.json({ ok: true });
  });

  router.post('/schedules', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const classId = Number(req.body?.classId);
    const dayOfWeek = Number(req.body?.dayOfWeek);
    const startTime = typeof req.body?.startTime === 'string' ? req.body.startTime.trim() : '';
    const endTime = typeof req.body?.endTime === 'string' ? req.body.endTime.trim() : '';
    const sessionMode = req.body?.sessionMode as SessionMode;
    const roomOverride =
      typeof req.body?.roomOverride === 'string' && req.body.roomOverride.trim()
        ? req.body.roomOverride.trim()
        : null;
    const meetingUrlOverride =
      typeof req.body?.meetingUrlOverride === 'string' && req.body.meetingUrlOverride.trim()
        ? req.body.meetingUrlOverride.trim()
        : null;

    if (
      !Number.isInteger(dayOfWeek) ||
      dayOfWeek < 1 ||
      dayOfWeek > 5 ||
      !startTime ||
      !endTime ||
      !VALID_SESSION_MODES.includes(sessionMode)
    ) {
      res.status(400).json({ error: 'Valid dayOfWeek (1-5), startTime, endTime, and sessionMode are required' });
      return;
    }

    const cls = db
      .prepare('SELECT id FROM classes WHERE id = ? AND school_id = ?')
      .get(classId, schoolId);
    if (!cls) {
      res.status(404).json({ error: 'Class not found in your school' });
      return;
    }

    const result = db
      .prepare(
        `INSERT INTO schedule_sessions (class_id, day_of_week, start_time, end_time, session_mode, room_override, meeting_url_override)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(classId, dayOfWeek, startTime, endTime, sessionMode, roomOverride, meetingUrlOverride);

    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  router.delete('/schedules/:id', (req: AuthenticatedRequest, res) => {
    const schoolId = req.user!.schoolId;
    const id = Number(req.params.id);
    const result = db
      .prepare(
        `DELETE FROM schedule_sessions
         WHERE id = ? AND class_id IN (SELECT id FROM classes WHERE school_id = ?)`
      )
      .run(id, schoolId);
    if (Number(result.changes) === 0) {
      res.status(404).json({ error: 'Schedule session not found' });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}
