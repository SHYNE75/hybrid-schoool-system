import { Router } from 'express';
import type {
  AttendanceStatus,
  ClassRecord,
  ScheduleSessionRecord,
  SubmissionRecord,
  UserPublic,
} from '../../shared/types.js';
import {
  type AuthenticatedRequest,
  canAccessClass,
  canAccessStudentRecord,
  getLinkedChildren,
  requireRole,
} from '../auth.js';
import type { SchoolDb } from '../db.js';

const VALID_ATTENDANCE_STATUSES: AttendanceStatus[] = [
  'present_in_person',
  'present_online',
  'late',
  'absent',
  'excused',
];

function mapClassRow(row: Record<string, unknown>): ClassRecord {
  return {
    id: Number(row.id),
    name: String(row.name),
    code: String(row.code),
    subject: String(row.subject),
    gradeLevel: String(row.grade_level),
    teacherId: Number(row.teacher_id),
    teacherName: String(row.teacher_name),
    deliveryMode: row.delivery_mode as ClassRecord['deliveryMode'],
    roomNumber: row.room_number ? String(row.room_number) : null,
    meetingUrl: row.meeting_url ? String(row.meeting_url) : null,
    enrolledCount: Number(row.enrolled_count ?? 0),
  };
}

function mapScheduleRow(row: Record<string, unknown>): ScheduleSessionRecord {
  const sessionMode = row.session_mode as ScheduleSessionRecord['sessionMode'];
  const roomOverride = row.room_override ? String(row.room_override) : null;
  const classRoom = row.room_number ? String(row.room_number) : null;
  const meetingOverride = row.meeting_url_override ? String(row.meeting_url_override) : null;
  const classMeeting = row.meeting_url ? String(row.meeting_url) : null;

  return {
    id: Number(row.id),
    classId: Number(row.class_id),
    className: String(row.class_name),
    classCode: String(row.class_code),
    subject: String(row.subject),
    teacherName: String(row.teacher_name),
    dayOfWeek: Number(row.day_of_week),
    startTime: String(row.start_time),
    endTime: String(row.end_time),
    sessionMode,
    roomNumber: sessionMode === 'in_person' ? roomOverride ?? classRoom : null,
    meetingUrl: sessionMode === 'online' ? meetingOverride ?? classMeeting : null,
  };
}

function resolveTargetStudentId(
  db: SchoolDb,
  user: UserPublic,
  requestedStudentId?: string
): { studentId: number | null; error?: string; status?: number } {
  if (user.role === 'student') {
    return { studentId: user.id };
  }
  if (user.role === 'parent') {
    const children = getLinkedChildren(db, user.id, user.schoolId);
    if (children.length === 0) {
      return { studentId: null };
    }
    if (!requestedStudentId) {
      return { studentId: children[0].id };
    }
    const id = Number(requestedStudentId);
    if (!canAccessStudentRecord(db, user, id)) {
      return { studentId: null, error: 'You are not linked to this student', status: 403 };
    }
    return { studentId: id };
  }
  if (user.role === 'admin' && requestedStudentId) {
    const id = Number(requestedStudentId);
    if (!canAccessStudentRecord(db, user, id)) {
      return { studentId: null, error: 'Student not found in your school', status: 404 };
    }
    return { studentId: id };
  }
  return { studentId: null };
}

export function createClassesRouter(
  db: SchoolDb,
  requireAuth: ReturnType<typeof import('../auth.js').createRequireAuth>
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/classes', (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const requestedStudentId = typeof req.query.studentId === 'string' ? req.query.studentId : undefined;

    const baseSelect = `
      SELECT c.*, u.full_name AS teacher_name,
             (SELECT COUNT(*) FROM enrollments e2 WHERE e2.class_id = c.id) AS enrolled_count
      FROM classes c
      JOIN users u ON u.id = c.teacher_id
    `;

    let rows: Record<string, unknown>[] = [];
    if (user.role === 'admin') {
      rows = db
        .prepare(`${baseSelect} WHERE c.school_id = ? ORDER BY c.grade_level, c.name`)
        .all(user.schoolId) as Record<string, unknown>[];
    } else if (user.role === 'teacher') {
      rows = db
        .prepare(`${baseSelect} WHERE c.school_id = ? AND c.teacher_id = ? ORDER BY c.grade_level, c.name`)
        .all(user.schoolId, user.id) as Record<string, unknown>[];
    } else {
      const target = resolveTargetStudentId(db, user, requestedStudentId);
      if (target.error) {
        res.status(target.status ?? 403).json({ error: target.error });
        return;
      }
      if (!target.studentId) {
        res.json({ classes: [] });
        return;
      }
      rows = db
        .prepare(
          `${baseSelect}
           JOIN enrollments e ON e.class_id = c.id
           WHERE c.school_id = ? AND e.student_id = ?
           ORDER BY c.grade_level, c.name`
        )
        .all(user.schoolId, target.studentId) as Record<string, unknown>[];
    }

    res.json({ classes: rows.map(mapClassRow) });
  });

  router.get('/schedule', (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const requestedStudentId = typeof req.query.studentId === 'string' ? req.query.studentId : undefined;

    const baseSelect = `
      SELECT ss.*, c.name AS class_name, c.code AS class_code, c.subject,
             c.room_number, c.meeting_url, t.full_name AS teacher_name
      FROM schedule_sessions ss
      JOIN classes c ON c.id = ss.class_id
      JOIN users t ON t.id = c.teacher_id
    `;

    let rows: Record<string, unknown>[] = [];
    if (user.role === 'admin') {
      rows = db
        .prepare(`${baseSelect} WHERE c.school_id = ? ORDER BY ss.day_of_week ASC, ss.start_time ASC`)
        .all(user.schoolId) as Record<string, unknown>[];
    } else if (user.role === 'teacher') {
      rows = db
        .prepare(
          `${baseSelect} WHERE c.school_id = ? AND c.teacher_id = ? ORDER BY ss.day_of_week ASC, ss.start_time ASC`
        )
        .all(user.schoolId, user.id) as Record<string, unknown>[];
    } else {
      const target = resolveTargetStudentId(db, user, requestedStudentId);
      if (target.error) {
        res.status(target.status ?? 403).json({ error: target.error });
        return;
      }
      if (!target.studentId) {
        res.json({ sessions: [] });
        return;
      }
      rows = db
        .prepare(
          `${baseSelect}
           JOIN enrollments e ON e.class_id = c.id
           WHERE c.school_id = ? AND e.student_id = ?
           ORDER BY ss.day_of_week ASC, ss.start_time ASC`
        )
        .all(user.schoolId, target.studentId) as Record<string, unknown>[];
    }

    res.json({ sessions: rows.map(mapScheduleRow) });
  });

  router.get('/classes/:id', (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const classId = Number(req.params.id);
    if (!canAccessClass(db, user, classId)) {
      res.status(403).json({ error: 'You do not have access to this class' });
      return;
    }

    const classRow = db
      .prepare(
        `SELECT c.*, u.full_name AS teacher_name,
                (SELECT COUNT(*) FROM enrollments e2 WHERE e2.class_id = c.id) AS enrolled_count
         FROM classes c
         JOIN users u ON u.id = c.teacher_id
         WHERE c.id = ? AND c.school_id = ?`
      )
      .get(classId, user.schoolId) as Record<string, unknown> | undefined;

    if (!classRow) {
      res.status(404).json({ error: 'Class not found' });
      return;
    }

    const sessions = (
      db
        .prepare(
          `SELECT ss.*, c.name AS class_name, c.code AS class_code, c.subject,
                  c.room_number, c.meeting_url, t.full_name AS teacher_name
           FROM schedule_sessions ss
           JOIN classes c ON c.id = ss.class_id
           JOIN users t ON t.id = c.teacher_id
           WHERE ss.class_id = ?
           ORDER BY ss.day_of_week ASC, ss.start_time ASC`
        )
        .all(classId) as Record<string, unknown>[]
    ).map(mapScheduleRow);

    const lessons = (
      db
        .prepare('SELECT * FROM lessons WHERE class_id = ? ORDER BY published_at DESC, id DESC')
        .all(classId) as Record<string, unknown>[]
    ).map((r) => ({
      id: Number(r.id),
      classId: Number(r.class_id),
      title: String(r.title),
      description: String(r.description),
      resourceUrl: r.resource_url ? String(r.resource_url) : null,
      resourceFileName: r.resource_file_name ? String(r.resource_file_name) : null,
      videoUrl: r.video_url ? String(r.video_url) : null,
      publishedAt: String(r.published_at),
    }));

    const assignmentRows = db
      .prepare('SELECT * FROM assignments WHERE class_id = ? ORDER BY due_date ASC, id DESC')
      .all(classId) as Record<string, unknown>[];

    const isStaff = user.role === 'admin' || user.role === 'teacher';
    const assignments = assignmentRows.map((a) => {
      const assignmentId = Number(a.id);
      let mySubmission: SubmissionRecord | null = null;
      let submissions: SubmissionRecord[] | undefined;

      if (user.role === 'student') {
        const sub = db
          .prepare(
            `SELECT s.*, u.full_name AS student_name
             FROM submissions s
             JOIN users u ON u.id = s.student_id
             WHERE s.assignment_id = ? AND s.student_id = ?`
          )
          .get(assignmentId, user.id) as Record<string, unknown> | undefined;
        if (sub) {
          mySubmission = mapSubmissionRow(sub);
        }
      } else if (isStaff) {
        const subs = db
          .prepare(
            `SELECT s.*, u.full_name AS student_name
             FROM submissions s
             JOIN users u ON u.id = s.student_id
             WHERE s.assignment_id = ?
             ORDER BY s.submitted_at DESC`
          )
          .all(assignmentId) as Record<string, unknown>[];
        submissions = subs.map(mapSubmissionRow);
      }

      return {
        id: assignmentId,
        classId: Number(a.class_id),
        className: String(classRow.name),
        title: String(a.title),
        instructions: String(a.instructions),
        dueDate: String(a.due_date),
        maxPoints: Number(a.max_points),
        createdAt: String(a.created_at),
        mySubmission,
        submissions,
      };
    });

    const roster = isStaff
      ? (
          db
            .prepare(
              `SELECT u.id, u.full_name, u.email, u.grade_level
               FROM enrollments e
               JOIN users u ON u.id = e.student_id
               WHERE e.class_id = ?
               ORDER BY u.full_name ASC`
            )
            .all(classId) as Record<string, unknown>[]
        ).map((s) => ({
          id: Number(s.id),
          fullName: String(s.full_name),
          email: String(s.email),
          gradeLevel: s.grade_level ? String(s.grade_level) : null,
        }))
      : [];

    res.json({
      classInfo: mapClassRow(classRow),
      sessions,
      lessons,
      assignments,
      roster,
    });
  });

  router.post(
    '/classes/:id/lessons',
    requireRole('admin', 'teacher'),
    (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      const classId = Number(req.params.id);
      if (!canAccessClass(db, user, classId)) {
        res.status(403).json({ error: 'You cannot add lessons to this class' });
        return;
      }

      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const resourceUrl =
        typeof req.body?.resourceUrl === 'string' && req.body.resourceUrl.trim()
          ? req.body.resourceUrl.trim()
          : null;
      const resourceFileName =
        typeof req.body?.resourceFileName === 'string' && req.body.resourceFileName.trim()
          ? req.body.resourceFileName.trim()
          : null;
      const videoUrl =
        typeof req.body?.videoUrl === 'string' && req.body.videoUrl.trim()
          ? req.body.videoUrl.trim()
          : null;

      if (!title || !description) {
        res.status(400).json({ error: 'Lesson title and description are required' });
        return;
      }

      const result = db
        .prepare(
          'INSERT INTO lessons (class_id, title, description, resource_url, resource_file_name, video_url) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(classId, title, description, resourceUrl, resourceFileName, videoUrl);

      res.status(201).json({ id: Number(result.lastInsertRowid) });
    }
  );

  router.patch('/lessons/:id', requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const lessonId = Number(req.params.id);
    const existing = db
      .prepare('SELECT * FROM lessons WHERE id = ?')
      .get(lessonId) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Lesson not found' });
      return;
    }
    if (!canAccessClass(db, user, Number(existing.class_id))) {
      res.status(403).json({ error: 'You cannot edit this lesson' });
      return;
    }

    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim()
        : String(existing.title);
    const description =
      typeof req.body?.description === 'string' && req.body.description.trim()
        ? req.body.description.trim()
        : String(existing.description);
    const resourceUrl =
      req.body?.resourceUrl !== undefined
        ? typeof req.body.resourceUrl === 'string' && req.body.resourceUrl.trim()
          ? req.body.resourceUrl.trim()
          : null
        : existing.resource_url
          ? String(existing.resource_url)
          : null;
    const resourceFileName =
      req.body?.resourceFileName !== undefined
        ? typeof req.body.resourceFileName === 'string' && req.body.resourceFileName.trim()
          ? req.body.resourceFileName.trim()
          : null
        : existing.resource_file_name
          ? String(existing.resource_file_name)
          : null;
    const videoUrl =
      req.body?.videoUrl !== undefined
        ? typeof req.body.videoUrl === 'string' && req.body.videoUrl.trim()
          ? req.body.videoUrl.trim()
          : null
        : existing.video_url
          ? String(existing.video_url)
          : null;

    db.prepare(
      'UPDATE lessons SET title = ?, description = ?, resource_url = ?, resource_file_name = ?, video_url = ? WHERE id = ?'
    ).run(title, description, resourceUrl, resourceFileName, videoUrl, lessonId);

    res.json({ ok: true });
  });

  router.delete('/lessons/:id', requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const lessonId = Number(req.params.id);
    const existing = db
      .prepare('SELECT id, class_id FROM lessons WHERE id = ?')
      .get(lessonId) as { id: number; class_id: number } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Lesson not found' });
      return;
    }
    if (!canAccessClass(db, user, Number(existing.class_id))) {
      res.status(403).json({ error: 'You cannot delete this lesson' });
      return;
    }

    db.prepare('DELETE FROM lessons WHERE id = ?').run(lessonId);
    res.json({ ok: true });
  });

  router.get(
    '/classes/:id/attendance',
    requireRole('admin', 'teacher'),
    (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      const classId = Number(req.params.id);
      const sessionDate =
        typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
          ? req.query.date
          : new Date().toISOString().slice(0, 10);

      if (!canAccessClass(db, user, classId)) {
        res.status(403).json({ error: 'You cannot view attendance for this class' });
        return;
      }

      const rows = db
        .prepare(
          `SELECT u.id AS student_id, u.full_name AS student_name, u.email, u.grade_level,
                  a.status, a.notes
           FROM enrollments e
           JOIN users u ON u.id = e.student_id
           LEFT JOIN attendance a
             ON a.class_id = e.class_id AND a.student_id = e.student_id AND a.session_date = ?
           WHERE e.class_id = ?
           ORDER BY u.full_name ASC`
        )
        .all(sessionDate, classId) as Record<string, unknown>[];

      res.json({
        sessionDate,
        roster: rows.map((r) => ({
          studentId: Number(r.student_id),
          studentName: String(r.student_name),
          email: String(r.email),
          gradeLevel: r.grade_level ? String(r.grade_level) : null,
          status: r.status ? (r.status as AttendanceStatus) : null,
          notes: r.notes ? String(r.notes) : null,
        })),
      });
    }
  );

  router.post(
    '/classes/:id/attendance',
    requireRole('admin', 'teacher'),
    (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      const classId = Number(req.params.id);
      if (!canAccessClass(db, user, classId)) {
        res.status(403).json({ error: 'You cannot mark attendance for this class' });
        return;
      }

      const sessionDate = typeof req.body?.sessionDate === 'string' ? req.body.sessionDate : '';
      const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

      if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate) || entries.length === 0) {
        res.status(400).json({ error: 'Valid sessionDate (YYYY-MM-DD) and entries are required' });
        return;
      }

      const enrolledRows = db
        .prepare('SELECT student_id FROM enrollments WHERE class_id = ?')
        .all(classId) as { student_id: number }[];
      const enrolledSet = new Set(enrolledRows.map((r) => Number(r.student_id)));

      const upsert = db.prepare(
        `INSERT INTO attendance (class_id, student_id, session_date, status, notes, marked_by)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(class_id, student_id, session_date)
         DO UPDATE SET status = excluded.status, notes = excluded.notes, marked_by = excluded.marked_by`
      );

      db.exec('BEGIN');
      try {
        for (const entry of entries) {
          const studentId = Number(entry?.studentId);
          const status = entry?.status as AttendanceStatus;
          const notes = typeof entry?.notes === 'string' && entry.notes.trim() ? entry.notes.trim() : null;

          if (!enrolledSet.has(studentId) || !VALID_ATTENDANCE_STATUSES.includes(status)) {
            throw new Error('Invalid student or attendance status in entries');
          }
          upsert.run(classId, studentId, sessionDate, status, notes, user.id);
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save attendance' });
        return;
      }

      res.json({ ok: true, count: entries.length });
    }
  );

  router.get('/attendance/summary', (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const requestedStudentId = typeof req.query.studentId === 'string' ? req.query.studentId : undefined;

    if (user.role === 'teacher') {
      const rows = db
        .prepare(
          `SELECT a.*, c.name AS class_name, u.full_name AS student_name
           FROM attendance a
           JOIN classes c ON c.id = a.class_id
           JOIN users u ON u.id = a.student_id
           WHERE c.school_id = ? AND c.teacher_id = ?
           ORDER BY a.session_date DESC, c.name ASC
           LIMIT 50`
        )
        .all(user.schoolId, user.id) as Record<string, unknown>[];
      res.json({ records: rows.map(mapAttendanceRow) });
      return;
    }

    const target = resolveTargetStudentId(db, user, requestedStudentId);
    if (target.error) {
      res.status(target.status ?? 403).json({ error: target.error });
      return;
    }

    if (user.role === 'admin' && !target.studentId) {
      const rows = db
        .prepare(
          `SELECT a.*, c.name AS class_name, u.full_name AS student_name
           FROM attendance a
           JOIN classes c ON c.id = a.class_id
           JOIN users u ON u.id = a.student_id
           WHERE c.school_id = ?
           ORDER BY a.session_date DESC, c.name ASC
           LIMIT 100`
        )
        .all(user.schoolId) as Record<string, unknown>[];
      res.json({ records: rows.map(mapAttendanceRow) });
      return;
    }

    if (!target.studentId) {
      res.json({ records: [] });
      return;
    }

    const rows = db
      .prepare(
        `SELECT a.*, c.name AS class_name, u.full_name AS student_name
         FROM attendance a
         JOIN classes c ON c.id = a.class_id
         JOIN users u ON u.id = a.student_id
         WHERE c.school_id = ? AND a.student_id = ?
         ORDER BY a.session_date DESC, c.name ASC`
      )
      .all(user.schoolId, target.studentId) as Record<string, unknown>[];

    res.json({ records: rows.map(mapAttendanceRow) });
  });

  return router;
}

function mapSubmissionRow(row: Record<string, unknown>): SubmissionRecord {
  return {
    id: Number(row.id),
    assignmentId: Number(row.assignment_id),
    studentId: Number(row.student_id),
    studentName: String(row.student_name),
    content: String(row.content),
    attachmentUrl: row.attachment_url ? String(row.attachment_url) : null,
    attachmentFileName: row.attachment_file_name ? String(row.attachment_file_name) : null,
    submittedAt: String(row.submitted_at),
    score: row.score !== null && row.score !== undefined ? Number(row.score) : null,
    feedback: row.feedback ? String(row.feedback) : null,
    gradedAt: row.graded_at ? String(row.graded_at) : null,
  };
}

function mapAttendanceRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    classId: Number(row.class_id),
    className: String(row.class_name),
    studentId: Number(row.student_id),
    studentName: String(row.student_name),
    sessionDate: String(row.session_date),
    status: row.status as AttendanceStatus,
    notes: row.notes ? String(row.notes) : null,
  };
}
