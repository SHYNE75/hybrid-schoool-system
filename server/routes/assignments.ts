import { Router } from 'express';
import {
  type AuthenticatedRequest,
  canAccessClass,
  canAccessStudentRecord,
  getLinkedChildren,
  requireRole,
} from '../auth.js';
import type { SchoolDb } from '../db.js';

export function createAssignmentsRouter(
  db: SchoolDb,
  requireAuth: ReturnType<typeof import('../auth.js').createRequireAuth>
): Router {
  const router = Router();
  router.use(requireAuth);

  router.post(
    '/classes/:id/assignments',
    requireRole('admin', 'teacher'),
    (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      const classId = Number(req.params.id);
      if (!canAccessClass(db, user, classId)) {
        res.status(403).json({ error: 'You cannot create assignments for this class' });
        return;
      }

      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const instructions = typeof req.body?.instructions === 'string' ? req.body.instructions.trim() : '';
      const dueDate = typeof req.body?.dueDate === 'string' ? req.body.dueDate.trim() : '';
      const maxPoints = Number(req.body?.maxPoints ?? 100);

      if (!title || !instructions || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || !Number.isFinite(maxPoints) || maxPoints <= 0) {
        res.status(400).json({ error: 'Title, instructions, dueDate (YYYY-MM-DD), and positive maxPoints are required' });
        return;
      }

      const result = db
        .prepare(
          'INSERT INTO assignments (class_id, title, instructions, due_date, max_points) VALUES (?, ?, ?, ?, ?)'
        )
        .run(classId, title, instructions, dueDate, Math.round(maxPoints));

      res.status(201).json({ id: Number(result.lastInsertRowid) });
    }
  );

  router.patch('/assignments/:id', requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const assignmentId = Number(req.params.id);
    const existing = db
      .prepare('SELECT * FROM assignments WHERE id = ?')
      .get(assignmentId) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Assignment not found' });
      return;
    }
    if (!canAccessClass(db, user, Number(existing.class_id))) {
      res.status(403).json({ error: 'You cannot edit this assignment' });
      return;
    }

    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim()
        : String(existing.title);
    const instructions =
      typeof req.body?.instructions === 'string' && req.body.instructions.trim()
        ? req.body.instructions.trim()
        : String(existing.instructions);
    const dueDate =
      typeof req.body?.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.dueDate.trim())
        ? req.body.dueDate.trim()
        : String(existing.due_date);
    const maxPoints =
      req.body?.maxPoints !== undefined ? Number(req.body.maxPoints) : Number(existing.max_points);

    if (!Number.isFinite(maxPoints) || maxPoints <= 0) {
      res.status(400).json({ error: 'maxPoints must be positive' });
      return;
    }

    db.prepare(
      'UPDATE assignments SET title = ?, instructions = ?, due_date = ?, max_points = ? WHERE id = ?'
    ).run(title, instructions, dueDate, Math.round(maxPoints), assignmentId);

    res.json({ ok: true });
  });

  router.delete('/assignments/:id', requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const assignmentId = Number(req.params.id);
    const existing = db
      .prepare('SELECT id, class_id FROM assignments WHERE id = ?')
      .get(assignmentId) as { id: number; class_id: number } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Assignment not found' });
      return;
    }
    if (!canAccessClass(db, user, Number(existing.class_id))) {
      res.status(403).json({ error: 'You cannot delete this assignment' });
      return;
    }

    db.prepare('DELETE FROM assignments WHERE id = ?').run(assignmentId);
    res.json({ ok: true });
  });

  router.post(
    '/assignments/:id/submit',
    requireRole('student'),
    (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      const assignmentId = Number(req.params.id);

      const assignment = db
        .prepare(
          `SELECT a.id, a.class_id
           FROM assignments a
           JOIN classes c ON c.id = a.class_id
           WHERE a.id = ? AND c.school_id = ?`
        )
        .get(assignmentId, user.schoolId) as { id: number; class_id: number } | undefined;

      if (!assignment) {
        res.status(404).json({ error: 'Assignment not found' });
        return;
      }

      const enrolled = db
        .prepare('SELECT 1 FROM enrollments WHERE class_id = ? AND student_id = ?')
        .get(assignment.class_id, user.id);
      if (!enrolled) {
        res.status(403).json({ error: 'You are not enrolled in this class' });
        return;
      }

      const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
      const attachmentUrl =
        typeof req.body?.attachmentUrl === 'string' && req.body.attachmentUrl.trim()
          ? req.body.attachmentUrl.trim()
          : null;
      const attachmentFileName =
        typeof req.body?.attachmentFileName === 'string' && req.body.attachmentFileName.trim()
          ? req.body.attachmentFileName.trim()
          : null;

      if (!content && !attachmentUrl) {
        res.status(400).json({ error: 'Please write an answer or attach/upload a file' });
        return;
      }

      db.prepare(
        `INSERT INTO submissions (assignment_id, student_id, content, attachment_url, attachment_file_name, submitted_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(assignment_id, student_id)
         DO UPDATE SET content = excluded.content, attachment_url = excluded.attachment_url, attachment_file_name = excluded.attachment_file_name, submitted_at = datetime('now')`
      ).run(assignmentId, user.id, content || 'Attached file submission', attachmentUrl, attachmentFileName);

      const saved = db
        .prepare('SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ?')
        .get(assignmentId, user.id) as Record<string, unknown>;

      res.status(201).json({ id: Number(saved.id) });
    }
  );

  router.post(
    '/submissions/:id/grade',
    requireRole('admin', 'teacher'),
    (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      const submissionId = Number(req.params.id);

      const row = db
        .prepare(
          `SELECT s.id, a.class_id, a.max_points
           FROM submissions s
           JOIN assignments a ON a.id = s.assignment_id
           WHERE s.id = ?`
        )
        .get(submissionId) as { id: number; class_id: number; max_points: number } | undefined;

      if (!row) {
        res.status(404).json({ error: 'Submission not found' });
        return;
      }

      if (!canAccessClass(db, user, Number(row.class_id))) {
        res.status(403).json({ error: 'You cannot grade submissions for this class' });
        return;
      }

      const score = Number(req.body?.score);
      const feedback =
        typeof req.body?.feedback === 'string' && req.body.feedback.trim()
          ? req.body.feedback.trim()
          : null;

      if (!Number.isFinite(score) || score < 0 || score > Number(row.max_points)) {
        res.status(400).json({ error: `Score must be between 0 and ${row.max_points}` });
        return;
      }

      db.prepare(
        "UPDATE submissions SET score = ?, feedback = ?, graded_at = datetime('now') WHERE id = ?"
      ).run(Math.round(score), feedback, submissionId);

      res.json({ ok: true });
    }
  );

  router.get('/grades', (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const requestedStudentId = typeof req.query.studentId === 'string' ? req.query.studentId : undefined;

    let targetStudentId: number | null = null;
    if (user.role === 'student') {
      targetStudentId = user.id;
    } else if (user.role === 'parent') {
      const children = getLinkedChildren(db, user.id, user.schoolId);
      if (children.length === 0) {
        res.json({ grades: [] });
        return;
      }
      targetStudentId = requestedStudentId ? Number(requestedStudentId) : children[0].id;
      if (!canAccessStudentRecord(db, user, targetStudentId)) {
        res.status(403).json({ error: 'You are not linked to this student' });
        return;
      }
    } else if (user.role === 'admin' && requestedStudentId) {
      targetStudentId = Number(requestedStudentId);
      if (!canAccessStudentRecord(db, user, targetStudentId)) {
        res.status(404).json({ error: 'Student not found in your school' });
        return;
      }
    } else {
      res.status(400).json({ error: 'Student ID is required' });
      return;
    }

    const rows = db
      .prepare(
        `SELECT a.id AS assignment_id, a.title AS assignment_title, a.due_date, a.max_points,
                c.id AS class_id, c.name AS class_name,
                s.id AS submission_id, s.score, s.feedback, s.submitted_at, s.graded_at
         FROM enrollments e
         JOIN classes c ON c.id = e.class_id
         JOIN assignments a ON a.class_id = c.id
         LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = e.student_id
         WHERE c.school_id = ? AND e.student_id = ?
         ORDER BY a.due_date DESC, c.name ASC`
      )
      .all(user.schoolId, targetStudentId) as Record<string, unknown>[];

    res.json({
      grades: rows.map((r) => ({
        submissionId: r.submission_id ? Number(r.submission_id) : null,
        assignmentId: Number(r.assignment_id),
        assignmentTitle: String(r.assignment_title),
        classId: Number(r.class_id),
        className: String(r.class_name),
        dueDate: String(r.due_date),
        maxPoints: Number(r.max_points),
        score: r.score !== null && r.score !== undefined ? Number(r.score) : null,
        feedback: r.feedback ? String(r.feedback) : null,
        submittedAt: r.submitted_at ? String(r.submitted_at) : null,
        gradedAt: r.graded_at ? String(r.graded_at) : null,
      })),
    });
  });

  return router;
}
