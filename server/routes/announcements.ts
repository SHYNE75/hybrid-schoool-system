import { Router } from 'express';
import { type AuthenticatedRequest, canAccessClass, requireRole } from '../auth.js';
import type { SchoolDb } from '../db.js';

export function createAnnouncementsRouter(
  db: SchoolDb,
  requireAuth: ReturnType<typeof import('../auth.js').createRequireAuth>
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/announcements', (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const rows = db
      .prepare(
        `SELECT an.*, c.name AS class_name, u.full_name AS author_name, u.role AS author_role
         FROM announcements an
         JOIN users u ON u.id = an.author_id
         LEFT JOIN classes c ON c.id = an.class_id
         WHERE an.school_id = ?
         ORDER BY an.created_at DESC, an.id DESC`
      )
      .all(user.schoolId) as Record<string, unknown>[];

    const visible = rows.filter((r) => {
      const audience = String(r.audience);
      const classId = r.class_id !== null && r.class_id !== undefined ? Number(r.class_id) : null;
      if (user.role === 'admin') return true;
      if (audience === 'all') return true;
      if (audience === 'teachers') return user.role === 'teacher';
      if (audience === 'students_parents') return user.role === 'student' || user.role === 'parent';
      if (audience === 'class' && classId !== null) return canAccessClass(db, user, classId);
      return false;
    });

    res.json({
      announcements: visible.map((r) => ({
        id: Number(r.id),
        title: String(r.title),
        body: String(r.body),
        audience: r.audience as 'all' | 'teachers' | 'students_parents' | 'class',
        classId: r.class_id !== null && r.class_id !== undefined ? Number(r.class_id) : null,
        className: r.class_name ? String(r.class_name) : null,
        authorId: Number(r.author_id),
        authorName: String(r.author_name),
        authorRole: String(r.author_role),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post(
    '/announcements',
    requireRole('admin', 'teacher'),
    (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
      const audience = typeof req.body?.audience === 'string' ? req.body.audience : 'all';
      const classId = req.body?.classId ? Number(req.body.classId) : null;

      if (!title || !body) {
        res.status(400).json({ error: 'Announcement title and message are required' });
        return;
      }

      if (!['all', 'teachers', 'students_parents', 'class'].includes(audience)) {
        res.status(400).json({ error: 'Invalid audience' });
        return;
      }

      if (user.role === 'teacher') {
        if (audience !== 'class' || !classId || !canAccessClass(db, user, classId)) {
          res.status(403).json({ error: 'Teachers can only post announcements to their own classes' });
          return;
        }
      }

      if (audience === 'class') {
        if (!classId || !canAccessClass(db, user, classId)) {
          res.status(400).json({ error: 'Valid class in your school is required for class announcements' });
          return;
        }
      }

      const result = db
        .prepare(
          'INSERT INTO announcements (school_id, title, body, audience, class_id, author_id) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(user.schoolId, title, body, audience, audience === 'class' ? classId : null, user.id);

      res.status(201).json({ id: Number(result.lastInsertRowid) });
    }
  );

  return router;
}
