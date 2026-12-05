import crypto from 'node:crypto';
import { ENV } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';

const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQUESTS = 180;
const rateBuckets = new Map();

function normalizeIp(rawIp = '') {
  const ip = String(rawIp || '').trim();
  if (ip.startsWith('::ffff:')) {
    return ip.slice(7);
  }
  return ip;
}

/**
 * Computes canonical Mall webhook HMAC-SHA256 signature:
 *   v1=<hex(HMAC_SHA256(secret, `${timestamp}.${rawBody}`))>
 */
export function computeMallWebhookSignature(secret, timestamp, rawBodyBuffer) {
  const payloadStr = Buffer.isBuffer(rawBodyBuffer)
    ? rawBodyBuffer.toString('utf8')
    : String(rawBodyBuffer || '');
  const mac = crypto
    .createHmac('sha256', String(secret))
    .update(`${timestamp}.${payloadStr}`)
    .digest('hex');
  return `v1=${mac}`;
}

function timingSafeCompareSignature(provided, expected) {
  const a = Buffer.from(String(provided || ''), 'utf8');
  const b = Buffer.from(String(expected || ''), 'utf8');
  if (a.length === 0 || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

/**
 * Lightweight in-memory sliding-window rate limiter scoped to webhook ingestion.
 */
export const mallWebhookRateLimiter = (req, _res, next) => {
  const key = `${normalizeIp(req.ip)}::${String(req.headers['x-mall-key-id'] || 'default')}`;
  const now = Date.now();
  const bucket = rateBuckets.get(key) || [];
  const recent = bucket.filter((ts) => now - ts < RATE_WINDOW_MS);

  if (recent.length >= RATE_MAX_REQUESTS) {
    return next(
      new ApiError(429, 'Mall webhook rate limit exceeded. Please retry with exponential backoff.')
    );
  }

  recent.push(now);
  rateBuckets.set(key, recent);
  return next();
};

/**
 * Verifies Mall Ordering App webhook authenticity:
 *  1. Optional source IP allowlist (ENV.MALL_WEBHOOK_ALLOWED_IPS)
 *  2. Required raw body buffer & security headers (X-Mall-Event-Id, X-Mall-Timestamp, X-Mall-Signature)
 *  3. Timestamp drift / replay window enforcement (±ENV.MALL_WEBHOOK_TOLERANCE_SECONDS, default 300s)
 *  4. Constant-time HMAC-SHA256 signature verification supporting active + previous rotation secret
 */
export const verifyMallWebhookSignature = (req, _res, next) => {
  try {
    const sourceIp = normalizeIp(req.ip || req.socket?.remoteAddress || '');

    if (ENV.MALL_WEBHOOK_ALLOWED_IPS.length > 0) {
      const allowed = ENV.MALL_WEBHOOK_ALLOWED_IPS.map(normalizeIp);
      if (!allowed.includes(sourceIp)) {
        throw ApiError.forbidden('Webhook source IP is not allowlisted.');
      }
    }

    const sourceSystem = String(req.headers['x-mall-source'] || 'MALL_APP')
      .trim()
      .toUpperCase();
    const keyId = String(req.headers['x-mall-key-id'] || ENV.MALL_WEBHOOK_KEY_ID || '').trim();
    const eventId = String(req.headers['x-mall-event-id'] || '').trim();
    const timestampRaw = String(req.headers['x-mall-timestamp'] || '').trim();
    const signatureHeader = String(req.headers['x-mall-signature'] || '').trim();

    if (sourceSystem !== 'MALL_APP') {
      throw ApiError.unauthorized(`Unsupported webhook source system: ${sourceSystem}`);
    }
    if (!eventId) {
      throw ApiError.unauthorized('Missing required X-Mall-Event-Id header.');
    }
    if (!timestampRaw || !/^\d+$/.test(timestampRaw)) {
      throw ApiError.unauthorized('Missing or malformed X-Mall-Timestamp header (Unix epoch seconds required).');
    }
    if (!signatureHeader || !signatureHeader.startsWith('v1=')) {
      throw ApiError.unauthorized('Missing or malformed X-Mall-Signature header (expected v1=<hmac>).');
    }
    if (!Buffer.isBuffer(req.rawBody)) {
      throw ApiError.unauthorized('Raw webhook payload buffer unavailable for signature verification.');
    }

    const timestampSec = Number(timestampRaw);
    const nowSec = Math.floor(Date.now() / 1000);
    const driftSec = Math.abs(nowSec - timestampSec);

    if (driftSec > ENV.MALL_WEBHOOK_TOLERANCE_SECONDS) {
      throw ApiError.unauthorized(
        `Webhook timestamp outside allowed tolerance window (${driftSec}s > ${ENV.MALL_WEBHOOK_TOLERANCE_SECONDS}s). Possible replay rejected.`
      );
    }

    const candidateSecrets = [ENV.MALL_WEBHOOK_SECRET, ENV.MALL_WEBHOOK_SECRET_PREVIOUS].filter(
      (s) => typeof s === 'string' && s.trim().length > 0
    );
    if (candidateSecrets.length === 0) {
      throw ApiError.internal('Mall webhook secret is not configured on the server.');
    }

    const signatureValid = candidateSecrets.some((secret) => {
      const expected = computeMallWebhookSignature(secret, timestampRaw, req.rawBody);
      return timingSafeCompareSignature(signatureHeader, expected);
    });

    if (!signatureValid) {
      throw ApiError.unauthorized('Invalid Mall webhook HMAC signature.');
    }

    const signatureHash = crypto.createHash('sha256').update(signatureHeader).digest('hex');

    req.mallWebhook = {
      sourceSystem,
      keyId,
      eventId,
      eventTimestamp: new Date(timestampSec * 1000),
      signatureHash,
      sourceIp
    };

    return next();
  } catch (error) {
    return next(error);
  }
};
