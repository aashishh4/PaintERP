import mongoose from 'mongoose';
import { InventoryBatch } from '../models/InventoryBatch.js';
import { Product } from '../models/Product.js';
import { StockMovement, STOCK_MOVEMENT_TYPES } from '../models/StockMovement.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { recordStockMovement } from '../services/stockMovementService.js';
import { logAuditEvent } from '../utils/auditLogger.js';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function parseIstDateBound(raw, isEndOfDay = false) {
  if (!raw) return null;
  const str = String(raw).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    if (isEndOfDay) {
      return new Date(Date.UTC(year, month, day + 1, 0, 0, 0, 0) - IST_OFFSET_MS - 1);
    }
    return new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - IST_OFFSET_MS);
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export const getInventoryBatches = async (req, res, next) => {
  try {
    const { lowStock, productId, search } = req.query;

    const query = { sellerId: req.sellerId };

    if (productId && mongoose.Types.ObjectId.isValid(productId)) {
      query.productId = productId;
    }

    if (lowStock === 'true') {
      query.availableQuantity = { $lte: 5 };
    }

    if (search) {
      query.batchNumber = { $regex: search, $options: 'i' };
    }

    const batches = await InventoryBatch.find(query)
      .populate('productId', 'name brand category baseType hsnCode gstRate shades')
      .sort({ availableQuantity: 1, createdAt: -1 })
      .lean();

    const enriched = batches.map((b) => {
      const unitCost = Number(b.unitCost || b.costPrice || 0);
      const avail = Number(b.availableQuantity) || 0;
      const damaged = Number(b.damagedQuantity) || 0;
      return {
        ...b,
        unitCost,
        damagedQuantity: damaged,
        stockValuation: round2(avail * unitCost)
      };
    });

    return ApiResponse.success(res, enriched, 'Inventory batches retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const adjustStock = async (req, res, next) => {
  try {
    const { batchId, adjustmentQuantity, reason, clientRequestId } = req.body;

    if (!batchId || adjustmentQuantity === undefined) {
      throw ApiError.badRequest('Batch ID and adjustment quantity are required');
    }

    if (!mongoose.Types.ObjectId.isValid(batchId)) {
      throw ApiError.badRequest('Invalid batch ID format');
    }

    const delta = Number(adjustmentQuantity);
    if (!Number.isFinite(delta) || delta === 0) {
      throw ApiError.badRequest('Adjustment quantity must be a non-zero number');
    }

    const cleanKey =
      clientRequestId && String(clientRequestId).trim()
        ? `ADJ:${String(clientRequestId).trim()}`
        : undefined;

    if (cleanKey) {
      const existingMv = await StockMovement.findOne({
        sellerId: req.sellerId,
        idempotencyKey: cleanKey
      }).lean();
      if (existingMv) {
        throw ApiError.conflict('Duplicate stock adjustment request blocked.');
      }
    }

    const existingBatch = await InventoryBatch.findOne({
      _id: batchId,
      sellerId: req.sellerId
    });
    if (!existingBatch) {
      throw ApiError.notFound('Inventory batch not found');
    }

    const absQty = Math.abs(delta);
    let updatedBatch = null;

    if (delta < 0) {
      // Atomic conditional update prevents negative stock under concurrency
      updatedBatch = await InventoryBatch.findOneAndUpdate(
        {
          _id: batchId,
          sellerId: req.sellerId,
          availableQuantity: { $gte: absQty }
        },
        { $inc: { availableQuantity: -absQty } },
        { new: true }
      );
      if (!updatedBatch) {
        const fresh = await InventoryBatch.findOne({ _id: batchId, sellerId: req.sellerId }).lean();
        throw ApiError.badRequest(
          `Cannot reduce stock below 0. Current available: ${fresh?.availableQuantity ?? 0}`
        );
      }
      if (updatedBatch.availableQuantity === 0) {
        updatedBatch.status = 'DEPLETED';
        await updatedBatch.save();
      }
    } else {
      updatedBatch = await InventoryBatch.findOneAndUpdate(
        { _id: batchId, sellerId: req.sellerId },
        {
          $inc: { availableQuantity: absQty },
          $set: { status: 'ACTIVE' }
        },
        { new: true }
      );
      if (updatedBatch.availableQuantity > updatedBatch.quantity) {
        updatedBatch.quantity = updatedBatch.availableQuantity;
        await updatedBatch.save();
      }
    }

    const beforeQty = round2(updatedBatch.availableQuantity - delta);
    const damagedQty = Number(updatedBatch.damagedQuantity) || 0;
    const movementType = delta > 0 ? 'STOCK_ADJUSTMENT_IN' : 'STOCK_ADJUSTMENT_OUT';

    const movement = await recordStockMovement({
      sellerId: req.sellerId,
      productId: updatedBatch.productId,
      batchId: updatedBatch._id,
      batchNumber: updatedBatch.batchNumber,
      packSize: updatedBatch.packSize,
      shadeCode: updatedBatch.shadeCode || '',
      shadeName: updatedBatch.shadeName || '',
      movementType,
      quantity: absQty,
      availableQuantityBefore: beforeQty,
      availableQuantityAfter: round2(updatedBatch.availableQuantity),
      damagedQuantityBefore: damagedQty,
      damagedQuantityAfter: damagedQty,
      unitCost: Number(updatedBatch.unitCost || updatedBatch.costPrice || 0),
      referenceType: 'MANUAL_ADJUSTMENT',
      referenceId: updatedBatch._id,
      referenceNumber: updatedBatch.batchNumber,
      idempotencyKey: cleanKey,
      remarks: reason || 'Manual Stock Adjustment',
      createdBy: req.user?._id || null
    });

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'UPDATE',
      module: 'INVENTORY',
      entityType: 'InventoryBatch',
      entityId: updatedBatch._id.toString(),
      description: `Adjusted batch ${updatedBatch.batchNumber} by ${delta > 0 ? '+' : ''}${delta} (${beforeQty} -> ${updatedBatch.availableQuantity}). Reason: ${reason || 'Manual Adjustment'}`,
      ipAddress: req.ip
    });

    return ApiResponse.success(
      res,
      { batch: updatedBatch, movement, ...updatedBatch.toObject() },
      `Stock adjusted by ${delta > 0 ? '+' : ''}${delta} units (${reason || 'Manual Adjustment'})`
    );
  } catch (error) {
    next(error);
  }
};

export const createInventoryBatch = async (req, res, next) => {
  try {
    const {
      productId,
      packSize,
      shadeCode,
      shadeName,
      batchNumber,
      quantity,
      unitCost,
      location,
      mfgDate,
      expDate
    } = req.body;

    if (!productId || !packSize || !quantity || Number(quantity) <= 0) {
      throw ApiError.badRequest('Product ID, pack size, and positive quantity are required');
    }

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      throw ApiError.badRequest('Invalid product ID format');
    }

    const product = await Product.findOne({ _id: productId, sellerId: req.sellerId });
    if (!product) {
      throw ApiError.notFound('Product not found');
    }

    const qty = Number(quantity);
    const batch = await InventoryBatch.create({
      sellerId: req.sellerId,
      productId,
      packSize,
      shadeCode: String(shadeCode || '').trim(),
      shadeName: String(shadeName || '').trim(),
      batchNumber: (batchNumber || `BAT-${Date.now().toString().slice(-6)}`).trim().toUpperCase(),
      quantity: qty,
      availableQuantity: qty,
      damagedQuantity: 0,
      unitCost: Number(unitCost || 0),
      location: location || 'Main Warehouse',
      mfgDate: mfgDate || new Date(),
      expDate: expDate || null,
      status: 'ACTIVE'
    });

    await recordStockMovement({
      sellerId: req.sellerId,
      productId: product._id,
      batchId: batch._id,
      batchNumber: batch.batchNumber,
      packSize: batch.packSize,
      shadeCode: batch.shadeCode,
      shadeName: batch.shadeName,
      movementType: 'STOCK_ADJUSTMENT_IN',
      quantity: qty,
      availableQuantityBefore: 0,
      availableQuantityAfter: qty,
      damagedQuantityBefore: 0,
      damagedQuantityAfter: 0,
      unitCost: Number(unitCost || 0),
      referenceType: 'OPENING_BATCH',
      referenceId: batch._id,
      referenceNumber: batch.batchNumber,
      idempotencyKey: `OPENING_BATCH:${batch._id}`,
      remarks: `Initial stock batch created for ${product.name} (${packSize})`,
      createdBy: req.user?._id || null
    });

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CREATE',
      module: 'INVENTORY',
      entityType: 'InventoryBatch',
      entityId: batch._id.toString(),
      description: `Created inventory batch ${batch.batchNumber} (${product.name} ${packSize}, qty: ${qty})`,
      ipAddress: req.ip
    });

    return ApiResponse.created(res, batch, 'Inventory stock added successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/inventory/movements
 * Seller-scoped immutable stock movement ledger history.
 */
export const getStockMovements = async (req, res, next) => {
  try {
    const {
      batchId,
      productId,
      movementType,
      referenceType,
      referenceId,
      fromDate,
      toDate,
      page = 1,
      limit = 50
    } = req.query;

    const query = { sellerId: req.sellerId };

    if (batchId) {
      if (!mongoose.Types.ObjectId.isValid(batchId)) {
        throw ApiError.badRequest('Invalid batchId format');
      }
      query.batchId = batchId;
    }
    if (productId) {
      if (!mongoose.Types.ObjectId.isValid(productId)) {
        throw ApiError.badRequest('Invalid productId format');
      }
      query.productId = productId;
    }
    if (movementType && String(movementType).toUpperCase() !== 'ALL') {
      const mt = String(movementType).toUpperCase();
      if (!STOCK_MOVEMENT_TYPES.includes(mt)) {
        throw ApiError.badRequest(`Invalid movementType "${movementType}".`);
      }
      query.movementType = mt;
    }
    if (referenceType && String(referenceType).toUpperCase() !== 'ALL') {
      query.referenceType = String(referenceType).toUpperCase();
    }
    if (referenceId && mongoose.Types.ObjectId.isValid(referenceId)) {
      query.referenceId = referenceId;
    }

    const startBound = parseIstDateBound(fromDate, false);
    const endBound = parseIstDateBound(toDate, true);
    if (fromDate && !startBound) throw ApiError.badRequest('Invalid fromDate format (YYYY-MM-DD)');
    if (toDate && !endBound) throw ApiError.badRequest('Invalid toDate format (YYYY-MM-DD)');
    if (startBound || endBound) {
      query.createdAt = {};
      if (startBound) query.createdAt.$gte = startBound;
      if (endBound) query.createdAt.$lte = endBound;
    }

    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const skip = (safePage - 1) * safeLimit;

    const [total, movements] = await Promise.all([
      StockMovement.countDocuments(query),
      StockMovement.find(query)
        .populate('productId', 'name brand category')
        .populate('batchId', 'batchNumber packSize shadeCode shadeName availableQuantity damagedQuantity unitCost')
        .populate('createdBy', 'name role')
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(safeLimit)
        .lean()
    ]);

    return ApiResponse.success(
      res,
      {
        movements,
        pagination: {
          total,
          page: safePage,
          limit: safeLimit,
          pages: Math.ceil(total / safeLimit)
        }
      },
      'Stock movement history retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

export const getStockMovementById = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid stock movement ID format.');
    }

    const movement = await StockMovement.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    })
      .populate('productId', 'name brand category')
      .populate('batchId', 'batchNumber packSize shadeCode shadeName availableQuantity damagedQuantity unitCost')
      .populate('createdBy', 'name email role')
      .lean();

    if (!movement) {
      throw ApiError.notFound('Stock movement record not found');
    }

    return ApiResponse.success(res, movement, 'Stock movement retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const rejectStockMovementMutation = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid stock movement ID format.');
    }
    const exists = await StockMovement.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    }).lean();
    if (!exists) {
      throw ApiError.notFound('Stock movement record not found');
    }
    throw ApiError.badRequest(
      'Stock movement records are immutable audit entries and cannot be edited or deleted. Post a compensating adjustment or controlled reversal instead.'
    );
  } catch (error) {
    next(error);
  }
};
