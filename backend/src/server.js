import app from './app.js';
import { ENV } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { startNtpDirectorySyncScheduler } from './services/ntpPartnerDirectoryService.js';

const startServer = async () => {
  try {
    await connectDB();

    const ntpSyncTimer =
      ENV.NODE_ENV !== 'test' ? startNtpDirectorySyncScheduler() : null;

    const server = app.listen(ENV.PORT, '0.0.0.0', () => {
      console.log(`====================================================`);
      console.log(` PaintERP Multi-Seller Backend running on port ${ENV.PORT} (0.0.0.0)`);
      console.log(` Environment : ${ENV.NODE_ENV}`);
      console.log(` Health URL  : http://localhost:${ENV.PORT}/api/v1/health`);
      console.log(` Auth URL    : http://localhost:${ENV.PORT}/api/v1/auth`);
      console.log(`====================================================`);
    });

    const gracefulShutdown = async (signal) => {
      console.log(`\n[Process] Received ${signal}. Gracefully shutting down...`);
      if (ntpSyncTimer) clearInterval(ntpSyncTimer);
      server.close(async () => {
        console.log('[Server] HTTP server closed');
        await disconnectDB();
        process.exit(0);
      });
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  } catch (error) {
    console.error(`[Server Error] Startup failed: ${error.message}`);
    process.exit(1);
  }
};

startServer();
