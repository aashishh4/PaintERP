import dotenv from 'dotenv';
dotenv.config();

export const ENV = {
  PORT: process.env.PORT || 5000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://localhost:27017/painterp_db',
  JWT_SECRET: process.env.JWT_SECRET || 'painterp_jwt_secret_dev_key',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  CORS_ORIGIN: process.env.CORS_ORIGIN || '*',
  // Mall Ordering App Webhook Integration (HMAC-SHA256)
  MALL_WEBHOOK_SECRET:
    process.env.MALL_WEBHOOK_SECRET || 'painterp_mall_webhook_dev_secret_change_in_prod',
  MALL_WEBHOOK_SECRET_PREVIOUS: process.env.MALL_WEBHOOK_SECRET_PREVIOUS || '',
  MALL_WEBHOOK_KEY_ID: process.env.MALL_WEBHOOK_KEY_ID || 'mall_dev_k1',
  MALL_WEBHOOK_TOLERANCE_SECONDS: Math.max(
    30,
    Number(process.env.MALL_WEBHOOK_TOLERANCE_SECONDS) || 300
  ),
  MALL_WEBHOOK_ALLOWED_IPS: (process.env.MALL_WEBHOOK_ALLOWED_IPS || '')
    .split(',')
    .map((ip) => ip.trim())
    .filter(Boolean)
};
