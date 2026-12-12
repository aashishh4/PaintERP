import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import mongoose from 'mongoose';

import { ENV } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { ApiResponse } from './utils/apiResponse.js';
import { ApiError } from './utils/apiError.js';

import authRoutes from './routes/authRoutes.js';
import productRoutes from './routes/productRoutes.js';
import inventoryRoutes from './routes/inventoryRoutes.js';
import partyRoutes from './routes/partyRoutes.js';
import purchaseRoutes from './routes/purchaseRoutes.js';
import invoiceRoutes from './routes/invoiceRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import ledgerRoutes from './routes/ledgerRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import branchRoutes from './routes/branchRoutes.js';
import companySettingsRoutes from './routes/companySettingsRoutes.js';
import auditRoutes from './routes/auditRoutes.js';
import accountingRoutes from './routes/accountingRoutes.js';
import salesPipelineRoutes from './routes/salesPipelineRoutes.js';
import godownRoutes from './routes/godownRoutes.js';
import purchaseLifecycleRoutes from './routes/purchaseLifecycleRoutes.js';
import gstComplianceRoutes from './routes/gstComplianceRoutes.js';
import bankingRoutes from './routes/bankingRoutes.js';
import systemErrorRoutes from './routes/systemErrorRoutes.js';
import userRoutes from './routes/userRoutes.js';
import distributorRoutes from './routes/distributorRoutes.js';
import expenseRoutes from './routes/expenseRoutes.js';
import mallIntegrationRoutes from './routes/mallIntegrationRoutes.js';
import distributor360Routes from './routes/distributor360Routes.js';
import distributorAccountsRoutes from './routes/distributorAccountsRoutes.js';
import { getStaffMembers } from './controllers/authController.js';
import { verifyAuth } from './middleware/authMiddleware.js';
import { resolveSellerContext } from './middleware/sellerContext.js';

const app = express();

// Security and utility middlewares
const allowedOrigins = (ENV.CORS_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter((origin) => origin && origin !== '*');

if (ENV.NODE_ENV === 'production' && allowedOrigins.length === 0) {
  throw new Error('Production CORS_ORIGIN must contain approved origins.');
}

app.use(
  cors({
    origin: (origin, callback) => {
      // Native mobile apps and server-to-server requests may not send Origin.
      if (!origin) return callback(null, true);

      // Local development only.
      if (
        ENV.NODE_ENV !== 'production' &&
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
      ) {
        return callback(null, true);
      }

      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true
  })
);

app.use(
  express.json({
    limit: '10mb',
    verify: (req, _res, buf) => {
      if (req.originalUrl && req.originalUrl.startsWith('/api/v1/integrations/')) {
        req.rawBody = buf;
      }
    }
  })
);
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

if (ENV.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Health check endpoints (both root /health and versioned /api/v1/health)
app.get(['/health', '/api/v1/health'], (req, res) => {
  const dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  return ApiResponse.success(res, {
    status: 'online',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    database: dbStatus,
    service: 'PaintERP Multi-Seller Backend',
    version: '1.0.0'
  }, 'PaintERP API service is running smoothly');
});

// Mount modular API routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/inventory', inventoryRoutes);
app.use('/api/v1/parties', partyRoutes);
app.use('/api/v1/purchases', purchaseRoutes);
app.use('/api/v1/invoices', invoiceRoutes);
app.use('/api/v1/payments', paymentRoutes);
app.use('/api/v1/ledger', ledgerRoutes);
app.use('/api/v1/reports', reportRoutes);
app.use('/api/v1/branches', branchRoutes);
app.use('/api/v1/company', companySettingsRoutes);
app.use('/api/v1/audit', auditRoutes);
app.use('/api/v1/accounting', accountingRoutes);
app.use('/api/v1/sales', salesPipelineRoutes);
app.use('/api/v1/godowns', godownRoutes);
app.use('/api/v1/purchases/lifecycle', purchaseLifecycleRoutes);
app.use('/api/v1/gst', gstComplianceRoutes);
app.use('/api/v1/banking', bankingRoutes);
app.use('/api/v1/system/errors', systemErrorRoutes);

app.use('/api/v1/users', userRoutes);
app.use('/api/v1/distributor', distributorRoutes);
app.use('/api/v1/expenses', expenseRoutes);
app.use('/api/v1/integrations/mall', mallIntegrationRoutes);
app.use('/api/v1/distributor-360', distributor360Routes);
app.use('/api/v1/distributor-accounts', distributorAccountsRoutes);

// Handle unmatched routes
app.use('*', (req, res, next) => {
  next(ApiError.notFound(`Endpoint not found: ${req.method} ${req.originalUrl}`));
});

// Centralized error handler
app.use(errorHandler);

export default app;
