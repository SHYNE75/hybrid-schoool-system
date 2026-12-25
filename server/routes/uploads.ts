import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type Response } from 'express';
import multer from 'multer';
import type { UploadedFileRecord } from '../../shared/types.js';
import type { AuthenticatedRequest } from '../auth.js';
import type { SchoolDb } from '../db.js';

const ALLOWED_DOCUMENT_EXTS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.xls',
  '.xlsx',
  '.txt',
  '.csv',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
]);

const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

const INLINE_SAFE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
]);

export function createUploadMiddleware(maxBytes: number, imagesOnly = false) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const allowed = imagesOnly ? ALLOWED_IMAGE_EXTS : ALLOWED_DOCUMENT_EXTS;
      if (!allowed.has(ext)) {
        cb(
          new Error(
            imagesOnly
              ? 'Only PNG, JPG, WebP, or GIF image files are allowed for logos.'
              : 'Unsupported file type. Allowed: PDF, Word, PowerPoint, Excel, TXT, CSV, PNG, JPG, WebP, GIF.'
          )
        );
        return;
      }
      cb(null, true);
    },
  });
}

/**
 * Persists an uploaded file buffer to disk under <uploadDir>/<schoolId>/ and inserts its metadata row.
 */
export function saveUploadedFile(
  db: SchoolDb,
  uploadDir: string,
  schoolId: number,
  uploadedByUserId: number,
  file: Express.Multer.File
): UploadedFileRecord {
  const safeExt = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '');
  const storedName = `${crypto.randomUUID()}${safeExt}`;
  const schoolDir = path.join(uploadDir, String(schoolId));
  fs.mkdirSync(schoolDir, { recursive: true });
  fs.writeFileSync(path.join(schoolDir, storedName), file.buffer);

  const originalName = path.basename(file.originalname).slice(0, 180) || `file${safeExt}`;
  const mimeType = file.mimetype || 'application/octet-stream';
  const result = db
    .prepare(
      `INSERT INTO uploaded_files (school_id, stored_name, original_name, mime_type, size_bytes, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(schoolId, storedName, originalName, mimeType, file.size, uploadedByUserId);

  const id = Number(result.lastInsertRowid);
  return {
    id,
    originalName,
    mimeType,
    sizeBytes: file.size,
    url: `/api/files/${id}`,
  };
}

/**
 * Streams a stored file securely to the response with safe headers.
 */
export function sendStoredFile(
  db: SchoolDb,
  uploadDir: string,
  fileId: number,
  res: Response,
  expectedSchoolId?: number
): void {
  const row = db
    .prepare('SELECT * FROM uploaded_files WHERE id = ?')
    .get(fileId) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'File not found' });
    return;
  }

  const schoolId = Number(row.school_id);
  if (expectedSchoolId !== undefined && schoolId !== expectedSchoolId) {
    res.status(403).json({ error: 'You do not have access to this file' });
    return;
  }

  const filePath = path.resolve(uploadDir, String(schoolId), String(row.stored_name));
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Stored file missing on disk' });
    return;
  }

  const mimeType = String(row.mime_type);
  const originalName = String(row.original_name).replace(/["\r\n]/g, '_');
  const disposition = INLINE_SAFE_MIMES.has(mimeType) ? 'inline' : 'attachment';

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Disposition', `${disposition}; filename="${originalName}"`);
  res.sendFile(filePath, { dotfiles: 'allow' });
}

export function createUploadsRouter(
  db: SchoolDb,
  uploadDir: string,
  requireAuth: ReturnType<typeof import('../auth.js').createRequireAuth>
): Router {
  const router = Router();
  const uploadDoc = createUploadMiddleware(10 * 1024 * 1024, false);

  router.post('/uploads', requireAuth, (req: AuthenticatedRequest, res) => {
    uploadDoc.single('file')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'File upload failed' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Please select a file to upload' });
        return;
      }
      const saved = saveUploadedFile(db, uploadDir, req.user!.schoolId, req.user!.id, req.file);
      res.status(201).json({ file: saved });
    });
  });

  router.get('/files/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const fileId = Number(req.params.id);
    if (!Number.isInteger(fileId) || fileId <= 0) {
      res.status(400).json({ error: 'Invalid file id' });
      return;
    }
    sendStoredFile(db, uploadDir, fileId, res, req.user!.schoolId);
  });

  return router;
}
