import { ErrorLog, generateErrorId, sanitizeData } from '../models/ErrorLog.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { ApiError } from '../utils/apiError.js';
import mongoose from 'mongoose';

/**
 * Report client-side error from Web Admin or Mobile App
 */
export async function reportClientError(req, res, next) {
  try {
    const {
      source = 'UNKNOWN',
      module = 'CLIENT',
      apiEndpoint = '',
      httpMethod = '',
      httpStatus = 0,
      message,
      stackTrace = '',
      severity = 'ERROR',
      deviceInfo = {},
      requestData = null,
    } = req.body;

    if (!message) {
      throw ApiError.badRequest('Error message is required');
    }

    const validSources = ['BACKEND', 'WEB_ADMIN', 'MOBILE_APP'];
    const validSeverities = ['INFO', 'WARNING', 'ERROR', 'CRITICAL'];

    const clientSource = validSources.includes(source?.toUpperCase())
      ? source.toUpperCase()
      : 'WEB_ADMIN';

    const clientSeverity = validSeverities.includes(severity?.toUpperCase())
      ? severity.toUpperCase()
      : 'ERROR';

    const cleanRequestData = requestData ? sanitizeData(requestData) : null;
    const cleanDeviceInfo = deviceInfo ? sanitizeData(deviceInfo) : {};

    const errorId = generateErrorId();

    const log = await ErrorLog.create({
      errorId,
      source: clientSource,
      module: String(module).slice(0, 50).toUpperCase(),
      apiEndpoint: String(apiEndpoint).slice(0, 200),
      httpMethod: String(httpMethod).slice(0, 10).toUpperCase(),
      httpStatus: Number(httpStatus) || 0,
      message: String(message).slice(0, 1000),
      stackTrace: String(stackTrace).slice(0, 4000),
      severity: clientSeverity,
      userId: req.user?._id || null,
      sellerId: req.sellerContext?.sellerId || req.user?.sellerId || null,
      sellerType: req.user?.role || 'UNKNOWN',
      deviceInfo: {
        ...cleanDeviceInfo,
        ip: req.ip || req.connection?.remoteAddress || cleanDeviceInfo.ip || '',
        userAgent: req.get('user-agent') || cleanDeviceInfo.userAgent || '',
      },
      requestData: cleanRequestData,
    });

    return ApiResponse.created(
      res,
      { errorId: log.errorId, loggedAt: log.timestamp },
      'Error report recorded successfully.'
    );
  } catch (error) {
    return next(error);
  }
}

/**
 * Get aggregate error metrics for monitoring dashboard
 */
export async function getErrorMetrics(req, res, next) {
  try {
    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [totalErrors, criticalErrors, unresolvedErrors, last24hCount, sourceAgg, severityAgg] =
      await Promise.all([
        ErrorLog.countDocuments(),
        ErrorLog.countDocuments({ severity: 'CRITICAL' }),
        ErrorLog.countDocuments({ resolutionStatus: 'UNRESOLVED' }),
        ErrorLog.countDocuments({ createdAt: { $gte: last24h } }),
        ErrorLog.aggregate([
          { $group: { _id: '$source', count: { $sum: 1 } } },
        ]),
        ErrorLog.aggregate([
          { $group: { _id: '$severity', count: { $sum: 1 } } },
        ]),
      ]);

    const bySource = {
      BACKEND: 0,
      WEB_ADMIN: 0,
      MOBILE_APP: 0,
    };
    sourceAgg.forEach((item) => {
      if (item._id && bySource[item._id] !== undefined) {
        bySource[item._id] = item.count;
      }
    });

    const bySeverity = {
      CRITICAL: 0,
      ERROR: 0,
      WARNING: 0,
      INFO: 0,
    };
    severityAgg.forEach((item) => {
      if (item._id && bySeverity[item._id] !== undefined) {
        bySeverity[item._id] = item.count;
      }
    });

    return ApiResponse.success(
      res,
      {
        totalErrors,
        criticalErrors,
        unresolvedErrors,
        last24hCount,
        bySource,
        bySeverity,
        systemStatus: criticalErrors > 10 ? 'DEGRADED' : 'HEALTHY',
      },
      'Error metrics retrieved successfully.'
    );
  } catch (error) {
    return next(error);
  }
}

/**
 * Get paginated, filterable error logs (Admin only)
 */
export async function getErrorLogs(req, res, next) {
  try {
    const {
      source,
      severity,
      module: mod,
      resolutionStatus,
      startDate,
      endDate,
      search,
      page = 1,
      limit = 20,
    } = req.query;

    const query = {};

    if (source && source !== 'ALL') {
      query.source = source.toUpperCase();
    }
    if (severity && severity !== 'ALL') {
      query.severity = severity.toUpperCase();
    }
    if (mod && mod !== 'ALL') {
      query.module = mod.toUpperCase();
    }
    if (resolutionStatus && resolutionStatus !== 'ALL') {
      query.resolutionStatus = resolutionStatus.toUpperCase();
    }

    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }

    if (search && search.trim()) {
      const term = search.trim();
      query.$or = [
        { errorId: { $regex: term, $options: 'i' } },
        { message: { $regex: term, $options: 'i' } },
        { apiEndpoint: { $regex: term, $options: 'i' } },
        { module: { $regex: term, $options: 'i' } },
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [logs, total] = await Promise.all([
      ErrorLog.find(query)
        .populate('userId', 'name email role')
        .populate('sellerId', 'businessName tradeName sellerType')
        .populate('resolvedBy', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      ErrorLog.countDocuments(query),
    ]);

    return ApiResponse.success(
      res,
      {
        logs,
        pagination: {
          total,
          page: pageNum,
          limit: limitNum,
          totalPages: Math.ceil(total / limitNum) || 1,
        },
      },
      'Error logs retrieved successfully.'
    );
  } catch (error) {
    return next(error);
  }
}

/**
 * Get error log by ID
 */
export async function getErrorLogById(req, res, next) {
  try {
    const { id } = req.params;
    const isObjectId = mongoose.Types.ObjectId.isValid(id);

    const log = await ErrorLog.findOne(
      isObjectId ? { _id: id } : { errorId: id }
    )
      .populate('userId', 'name email role')
      .populate('sellerId', 'businessName tradeName sellerType')
      .populate('resolvedBy', 'name email')
      .lean();

    if (!log) {
      throw ApiError.notFound('Error log not found');
    }

    return ApiResponse.success(res, log, 'Error log loaded successfully.');
  } catch (error) {
    return next(error);
  }
}

/**
 * Update error resolution status and admin notes
 */
export async function updateErrorResolution(req, res, next) {
  try {
    const { id } = req.params;
    const { resolutionStatus, adminNotes } = req.body;

    const validStatuses = ['UNRESOLVED', 'INVESTIGATING', 'RESOLVED', 'IGNORED'];
    if (resolutionStatus && !validStatuses.includes(resolutionStatus)) {
      throw ApiError.badRequest('Invalid resolution status.');
    }

    const isObjectId = mongoose.Types.ObjectId.isValid(id);
    const log = await ErrorLog.findOne(
      isObjectId ? { _id: id } : { errorId: id }
    );

    if (!log) {
      throw ApiError.notFound('Error log not found');
    }

    if (resolutionStatus) {
      log.resolutionStatus = resolutionStatus;
      if (resolutionStatus === 'RESOLVED') {
        log.resolvedBy = req.user?._id || null;
        log.resolvedAt = new Date();
      }
    }

    if (adminNotes !== undefined) {
      log.adminNotes = adminNotes;
    }

    await log.save();

    return ApiResponse.success(
      res,
      {
        errorId: log.errorId,
        resolutionStatus: log.resolutionStatus,
        adminNotes: log.adminNotes,
        resolvedAt: log.resolvedAt,
      },
      'Error resolution updated successfully.'
    );
  } catch (error) {
    return next(error);
  }
}

/**
 * Tenant-isolated App Health and diagnostics for authenticated sellers
 */
export async function getMyHealthAndDiagnostics(req, res, next) {
  try {
    const sellerId = req.sellerContext?.sellerId || req.sellerId || req.user?.sellerId;
    const userId = req.user?._id;

    // Build strictly tenant-isolated query
    const tenantQuery = {
      $or: [],
    };
    if (sellerId) {
      tenantQuery.$or.push({ sellerId });
    }
    if (userId) {
      tenantQuery.$or.push({ userId });
    }

    let myRecentErrors = [];
    if (tenantQuery.$or.length > 0) {
      myRecentErrors = await ErrorLog.find(tenantQuery)
        .select('errorId timestamp source module httpStatus message severity resolutionStatus')
        .sort({ createdAt: -1 })
        .limit(10)
        .lean();
    }

    return ApiResponse.success(
      res,
      {
        status: 'HEALTHY',
        serverTime: new Date().toISOString(),
        version: '1.0.0',
        environment: process.env.NODE_ENV || 'development',
        database: 'CONNECTED',
        sellerId: sellerId || null,
        myRecentErrors,
      },
      'App health and diagnostics retrieved successfully.'
    );
  } catch (error) {
    return next(error);
  }
}
