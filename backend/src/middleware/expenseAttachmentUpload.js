import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { ApiError } from '../utils/apiError.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAX_ATTACHMENT_SIZE = 5 * 1024 * 1024; // 5 MB
const EXPENSE_ATTACHMENT_DIR = path.resolve(
  process.env.EXPENSE_ATTACHMENTS_DIR ||
    path.join(__dirname, '..', '..', 'private-storage', 'expense-attachments')
);

const allowedMimesByExtension = {
  '.pdf': ['application/pdf', 'application/x-pdf', 'application/octet-stream'],
  '.jpg': ['image/jpeg', 'image/jpg', 'image/pjpeg', 'application/octet-stream'],
  '.jpeg': ['image/jpeg', 'image/jpg', 'image/pjpeg', 'application/octet-stream'],
  '.png': ['image/png', 'image/x-png', 'application/octet-stream']
};

const storage = multer.diskStorage({
  destination(req, file, callback) {
    fs.mkdir(EXPENSE_ATTACHMENT_DIR, { recursive: true }, (error) => {
      callback(error, EXPENSE_ATTACHMENT_DIR);
    });
  },
  filename(req, file, callback) {
    let extension = path.extname(file.originalname || '').toLowerCase();
    if (!extension && file.mimetype) {
      if (file.mimetype === 'image/jpeg' || file.mimetype === 'image/jpg') extension = '.jpg';
      else if (file.mimetype === 'image/png') extension = '.png';
      else if (file.mimetype === 'application/pdf') extension = '.pdf';
    }
    callback(null, `${crypto.randomUUID()}${extension || '.bin'}`);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_ATTACHMENT_SIZE,
    files: 1,
    fields: 24,
    parts: 25
  },
  fileFilter(req, file, callback) {
    let extension = path.extname(file.originalname || '').toLowerCase();
    if (!extension && file.mimetype) {
      if (file.mimetype === 'image/jpeg' || file.mimetype === 'image/jpg') extension = '.jpg';
      else if (file.mimetype === 'image/png') extension = '.png';
      else if (file.mimetype === 'application/pdf') extension = '.pdf';
      if (extension) {
        file.originalname = `${file.originalname || 'receipt'}${extension}`;
      }
    }

    const allowed = allowedMimesByExtension[extension];
    if (!allowed) {
      callback(ApiError.badRequest('Receipt attachment must be a PDF, JPG, JPEG, or PNG file.'));
      return;
    }

    const mime = (file.mimetype || '').toLowerCase();
    if (mime && !allowed.includes(mime)) {
      callback(
        ApiError.badRequest(
          `The attachment file type "${mime}" does not match its extension "${extension}".`
        )
      );
      return;
    }

    callback(null, true);
  }
});

export async function removeExpenseAttachmentFile(filePath) {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
  }
}

export async function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

/**
 * Supports both standard JSON requests and multipart/form-data requests
 * containing an optional `attachment` file field.
 */
export function expenseAttachmentUpload(req, res, next) {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    return next();
  }

  upload.single('attachment')(req, res, async (error) => {
    if (!error) {
      return next();
    }

    if (req.file?.path) {
      try {
        await removeExpenseAttachmentFile(req.file.path);
      } catch {
        // Ignore cleanup failure when already returning error
      }
    }

    if (error instanceof multer.MulterError) {
      return next(
        ApiError.badRequest(
          error.code === 'LIMIT_FILE_SIZE'
            ? 'Receipt attachment must be 5 MB or smaller.'
            : `Attachment upload error: ${error.message}`
        )
      );
    }
    return next(error);
  });
}

export { EXPENSE_ATTACHMENT_DIR, MAX_ATTACHMENT_SIZE };
