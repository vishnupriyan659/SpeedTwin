import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { env } from '../config/env.js';

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many API requests from this client; please retry shortly.'
  }
});

export const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.MAX_UPLOAD_MB * 1024 * 1024
  },
  fileFilter: (_req, file, cb) => {
    const allowedExt = ['.csv', '.json', '.geojson'];
    const lower = (file.originalname || '').toLowerCase();
    const ok = allowedExt.some((ext) => lower.endsWith(ext));
    if (!ok) {
      return cb(new Error('Unsupported file format. Only .csv, .json, and .geojson uploads are permitted.'));
    }
    cb(null, true);
  }
});

export const imageUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024 // Strict 5 MB image limit
  },
  fileFilter: (_req, file, cb) => {
    const allowedMime = ['image/jpeg', 'image/png', 'image/webp'];
    const lower = (file.originalname || '').toLowerCase();
    const extOk = ['.jpg', '.jpeg', '.png', '.webp'].some((ext) => lower.endsWith(ext));
    if (!allowedMime.includes(file.mimetype) && !extOk) {
      return cb(new Error('Unsupported image format. Only JPEG, PNG, and WebP road photographs are permitted.'));
    }
    cb(null, true);
  }
});

/**
 * Optional Role-Based Header Guard (Section 41)
 * Reads x-speedtwin-role and x-api-key if present; defaults to engineer reviewer in demo mode
 * while blocking explicitly read-only viewer role from mutating verified ledger state.
 */
export function requireReviewerRole(req, res, next) {
  const role = req.headers['x-speedtwin-role'] || 'engineer';
  if (role === 'viewer') {
    return res.status(403).json({
      success: false,
      error: 'Read-only viewer role is not authorised to modify engineering evidence or configuration.'
    });
  }
  req.actorName = req.headers['x-speedtwin-actor'] || `Highway Safety ${role}`;
  next();
}

export function errorHandler(err, _req, res, _next) {
  let status = err.statusCode || 500;
  let message = err.message || 'Internal server error';

  if (err.name === 'ZodError') {
    status = 400;
    message = err.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
  } else if (err.name === 'CastError') {
    status = 400;
    message = `Invalid identifier for ${err.path || 'resource'}`;
  } else if (err.name === 'MulterError') {
    status = 400;
  } else if (status >= 500 && env.NODE_ENV === 'production') {
    message = 'Internal server error';
  }

  res.status(status).json({
    success: false,
    error: message
  });
}
