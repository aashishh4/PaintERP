import mongoose from 'mongoose';
import { StockMovement } from '../models/StockMovement.js';

let cachedSupportsTransactions = null;

/**
 * Checks once whether the connected MongoDB deployment supports multi-document transactions
 * (replica set or mongos). Caches the result for zero per-request overhead.
 */
export async function supportsMongoTransactions() {
  if (cachedSupportsTransactions !== null) {
    return cachedSupportsTransactions;
  }
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    cachedSupportsTransactions = Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch {
    cachedSupportsTransactions = false;
  }
  return cachedSupportsTransactions;
}

/**
 * Executes `workFn(session)` inside a MongoDB transaction when supported (replica set / Atlas).
 * On standalone MongoDB deployments, runs `workFn(null)` so callers rely on atomic conditional
 * updates + explicit compensating rollback.
 */
export async function runWithOptionalTransaction(workFn) {
  const txSupported = await supportsMongoTransactions();
  if (!txSupported) {
    return workFn(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await workFn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Records an immutable StockMovement entry.
 * Idempotent on (sellerId, idempotencyKey) so retries NEVER duplicate movements.
 */
export async function recordStockMovement({
  sellerId,
  productId,
  batchId,
  batchNumber = '',
  packSize = '',
  shadeCode = '',
  shadeName = '',
  movementType,
  quantity,
  availableQuantityBefore,
  availableQuantityAfter,
  damagedQuantityBefore = 0,
  damagedQuantityAfter = 0,
  unitCost = 0,
  referenceType,
  referenceId = null,
  referenceNumber = '',
  idempotencyKey = undefined,
  remarks = '',
  createdBy = null,
  session = null
}) {
  const cleanKey =
    idempotencyKey && String(idempotencyKey).trim()
      ? String(idempotencyKey).trim()
      : undefined;

  if (cleanKey) {
    const query = StockMovement.findOne({ sellerId, idempotencyKey: cleanKey });
    if (session) query.session(session);
    const existing = await query;
    if (existing) {
      return existing;
    }
  }

  const payload = {
    sellerId,
    productId,
    batchId,
    batchNumber: String(batchNumber || '').trim().toUpperCase(),
    packSize: String(packSize || '').trim(),
    shadeCode: String(shadeCode || '').trim(),
    shadeName: String(shadeName || '').trim(),
    movementType,
    quantity: round2(quantity),
    availableQuantityBefore: Math.max(0, round2(availableQuantityBefore)),
    availableQuantityAfter: Math.max(0, round2(availableQuantityAfter)),
    damagedQuantityBefore: Math.max(0, round2(damagedQuantityBefore)),
    damagedQuantityAfter: Math.max(0, round2(damagedQuantityAfter)),
    unitCost: Math.max(0, round2(unitCost)),
    referenceType,
    referenceId: referenceId || null,
    referenceNumber: String(referenceNumber || '').trim(),
    idempotencyKey: cleanKey,
    remarks: String(remarks || '').trim(),
    createdBy: createdBy || null
  };

  if (session) {
    const [doc] = await StockMovement.create([payload], { session });
    return doc;
  }
  return StockMovement.create(payload);
}
