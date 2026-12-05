import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { ApiError } from '../utils/apiError.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAX_DOCUMENT_SIZE = 5 * 1024 * 1024;
const STORAGE_DIRECTORY = path.resolve(
  process.env.REGISTRATION_DOCUMENTS_DIR ||
    path.join(__dirname, '..', '..', 'private-storage', 'registration-documents'),
);

const allowedMimesByExtension = {
  '.pdf': ['application/pdf', 'application/x-pdf', 'application/octet-stream'],
  '.jpg': ['image/jpeg', 'image/jpg', 'image/pjpeg', 'application/octet-stream'],
  '.jpeg': ['image/jpeg', 'image/jpg', 'image/pjpeg', 'application/octet-stream'],
  '.png': ['image/png', 'image/x-png', 'application/octet-stream'],
};

const storage = multer.diskStorage({
  destination(req, file, callback) {
    fs.mkdir(STORAGE_DIRECTORY, { recursive: true }, error => {
      callback(error, STORAGE_DIRECTORY);
    });
  },
  filename(req, file, callback) {
    let extension = path.extname(file.originalname).toLowerCase();
    if (!extension && file.mimetype) {
      if (file.mimetype === 'image/jpeg' || file.mimetype === 'image/jpg') extension = '.jpg';
      else if (file.mimetype === 'image/png') extension = '.png';
      else if (file.mimetype === 'application/pdf') extension = '.pdf';
    }
    callback(null, `${crypto.randomUUID()}${extension || '.bin'}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_DOCUMENT_SIZE,
    files: 2,
    fields: 16,
    parts: 18,
  },
  fileFilter(req, file, callback) {
    let extension = path.extname(file.originalname).toLowerCase();
    if (!extension && file.mimetype) {
      if (file.mimetype === 'image/jpeg' || file.mimetype === 'image/jpg') extension = '.jpg';
      else if (file.mimetype === 'image/png') extension = '.png';
      else if (file.mimetype === 'application/pdf') extension = '.pdf';
      if (extension) {
        file.originalname = `${file.originalname || 'document'}${extension}`;
      }
    }

    const allowed = allowedMimesByExtension[extension];
    if (!allowed) {
      callback(ApiError.badRequest('Documents must be PDF, JPG, JPEG, or PNG files.'));
      return;
    }

    const mime = (file.mimetype || '').toLowerCase();
    if (mime && !allowed.includes(mime)) {
      callback(ApiError.badRequest(`The document file type "${mime}" does not match its extension "${extension}".`));
      return;
    }

    callback(null, true);
  },
});

async function removeUploadedFiles(files) {
  const uploaded = Object.values(files || {}).flat();
  await Promise.all(
    uploaded.map(async file => {
      try {
        await fs.promises.unlink(file.path);
      } catch (error) {
        if (error.code !== 'ENOENT') {
          throw error;
        }
      }
    }),
  );
}

export function registrationDocumentUpload(req, res, next) {
  const contentType = req.headers['content-type'] || 'None';
  console.log(`[RegistrationUpload] Request arrived: ${req.method} ${req.originalUrl}`);
  console.log(`[RegistrationUpload] Content-Type: ${contentType}`);

  upload.fields([
    { name: 'gstCertificate', maxCount: 1 },
    { name: 'gumastaCertificate', maxCount: 1 },
  ])(req, res, async error => {
    if (!error) {
      const filesSummary = Object.keys(req.files || {}).map(
        k => `${k}: ${req.files[k][0]?.originalname} (${req.files[k][0]?.size} bytes, ${req.files[k][0]?.mimetype})`
      );
      console.log(`[RegistrationUpload] Upload success. Files received: [${filesSummary.join('; ') || 'None'}]`);
      next();
      return;
    }

    console.error(`[RegistrationUpload] Upload failed:`, error.message);
    try {
      await removeUploadedFiles(req.files);
    } catch (cleanupError) {
      next(cleanupError);
      return;
    }

    if (error instanceof multer.MulterError) {
      next(
        ApiError.badRequest(
          error.code === 'LIMIT_FILE_SIZE'
            ? 'Each document must be 5 MB or smaller.'
            : `Upload error: ${error.message}`,
        ),
      );
      return;
    }
    next(error);
  });
}

export { MAX_DOCUMENT_SIZE, STORAGE_DIRECTORY, removeUploadedFiles };
