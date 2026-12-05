import { ApiError } from '../utils/apiError.js';
import { ENV } from '../config/env.js';
import { ErrorLog, generateErrorId, sanitizeData } from '../models/ErrorLog.js';

export const errorHandler = (err, req, res, next) => {
  let error = err;

  // Handle Mongoose CastError (invalid ObjectId)
  if (err.name === 'CastError') {
    error = ApiError.badRequest(`Invalid resource identifier: ${err.value}`);
  }

  // Handle Mongoose Validation Error
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((val) => val.message);
    error = ApiError.badRequest(`Validation failed: ${messages.join(', ')}`, messages);
  }

  // Handle Mongoose Duplicate Key Error (e.g. unique email or unique product SKU per seller)
  if (err.code === 11000) {
    const fields = Object.keys(err.keyValue || {});
    error = ApiError.conflict(`Duplicate value entered for ${fields.join(', ')}. Please use unique values.`);
  }

  // Handle JWT Errors
  if (err.name === 'JsonWebTokenError') {
    error = ApiError.unauthorized('Invalid authorization token');
  }
  if (err.name === 'TokenExpiredError') {
    error = ApiError.unauthorized('Authorization token has expired');
  }

  const statusCode = error.statusCode || 500;
  const message = error.message || 'Internal Server Error';
  const errorId = generateErrorId();

  // Async error logging to MongoDB collection
  (async () => {
    try {
      const severity = statusCode >= 500 ? 'CRITICAL' : statusCode >= 400 ? 'WARNING' : 'INFO';
      const cleanBody = req.body ? sanitizeData(req.body) : null;
      const url = req.originalUrl || req.url || '';

      let determinedModule = 'API';
      if (url.includes('/auth') || url.includes('/login')) determinedModule = 'AUTH';
      else if (url.includes('/registration')) determinedModule = 'REGISTRATION';
      else if (url.includes('/inventory') || url.includes('/products')) determinedModule = 'INVENTORY';
      else if (url.includes('/accounting') || url.includes('/ledger')) determinedModule = 'ACCOUNTING';
      else if (url.includes('/invoice')) determinedModule = 'INVOICE';
      else if (url.includes('/payment') || url.includes('/banking')) determinedModule = 'BANKING';
      else if (url.includes('/gst')) determinedModule = 'GST';

      await ErrorLog.create({
        errorId,
        source: 'BACKEND',
        module: determinedModule,
        apiEndpoint: url,
        httpMethod: req.method,
        httpStatus: statusCode,
        message,
        stackTrace: err.stack ? String(err.stack).slice(0, 4000) : '',
        severity,
        userId: req.user?._id || null,
        sellerId: req.sellerContext?.sellerId || req.sellerId || req.user?.sellerId || null,
        sellerType: req.user?.role || 'UNKNOWN',
        deviceInfo: {
          ip: req.ip || req.connection?.remoteAddress || '',
          userAgent: req.get('user-agent') || '',
        },
        requestData: {
          query: req.query ? sanitizeData(req.query) : undefined,
          body: cleanBody,
        },
      });
    } catch (logErr) {
      console.error('[ErrorLogger] Failed to persist error log:', logErr.message);
    }
  })();

  return res.status(statusCode).json({
    success: false,
    statusCode,
    errorId,
    message,
    errors: error.errors || [],
    ...(ENV.NODE_ENV === 'development' ? { stack: err.stack } : {})
  });
};
