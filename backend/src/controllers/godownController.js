import { Godown } from '../models/Godown.js';
import { StockTransfer } from '../models/StockTransfer.js';
import { InventoryBatch } from '../models/InventoryBatch.js';
import { Product } from '../models/Product.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { logAuditEvent } from '../utils/auditLogger.js';

/**
 * 1. Godowns (Warehouses)
 */
export const getGodowns = async (req, res, next) => {
  try {
    let godowns = await Godown.find({ sellerId: req.sellerId }).sort({ isDefault: -1, createdAt: 1 });

    // Auto-seed default Central Depot if none exists
    if (godowns.length === 0) {
      const defaultGodown = await Godown.create({
        sellerId: req.sellerId,
        name: 'Central Paint Depot',
        code: 'GD-01',
        isDefault: true,
        address: {
          city: req.seller?.address?.city || 'Mumbai',
          state: req.seller?.stateName || 'Maharashtra'
        },
        capacity: 25000,
        status: 'ACTIVE'
      });
      godowns = [defaultGodown];
    }

    return ApiResponse.success(res, godowns, 'Godowns retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createGodown = async (req, res, next) => {
  try {
    const { name, code, address, capacity, isDefault } = req.body;

    if (!name || !code) {
      throw ApiError.badRequest('Godown name and code are required');
    }

    const cleanCode = code.trim().toUpperCase();
    const existing = await Godown.findOne({ sellerId: req.sellerId, code: cleanCode });
    if (existing) {
      throw ApiError.conflict(`A godown with code "${cleanCode}" already exists`);
    }

    if (isDefault) {
      await Godown.updateMany({ sellerId: req.sellerId }, { $set: { isDefault: false } });
    }

    const godown = await Godown.create({
      sellerId: req.sellerId,
      name: name.trim(),
      code: cleanCode,
      address: address || {},
      capacity: parseInt(capacity, 10) || 10000,
      isDefault: Boolean(isDefault),
      status: 'ACTIVE'
    });

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CREATE',
      module: 'INVENTORY',
      entityType: 'Godown',
      entityId: godown._id.toString(),
      description: `Created Godown "${godown.name}" (${godown.code})`,
      ipAddress: req.ip
    });

    return ApiResponse.created(res, godown, 'Godown created successfully');
  } catch (error) {
    next(error);
  }
};

export const getGodownStock = async (req, res, next) => {
  try {
    const { id } = req.params;
    const godown = await Godown.findOne({ _id: id, sellerId: req.sellerId });
    if (!godown) throw ApiError.notFound('Godown not found');

    const batches = await InventoryBatch.find({
      sellerId: req.sellerId,
      $or: [{ godownId: godown._id }, { location: godown.name }]
    })
      .populate('productId', 'name category brand hsnCode gstRate')
      .sort({ availableQuantity: -1 })
      .lean();

    return ApiResponse.success(res, { godown, batches }, 'Godown stock retrieved successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * 2. Inter-Godown Stock Transfers
 */
export const getStockTransfers = async (req, res, next) => {
  try {
    const transfers = await StockTransfer.find({ sellerId: req.sellerId })
      .populate('sourceGodownId', 'name code')
      .populate('destinationGodownId', 'name code')
      .populate('transferredBy', 'name')
      .sort({ transferDate: -1, createdAt: -1 });

    return ApiResponse.success(res, transfers, 'Stock transfers retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createStockTransfer = async (req, res, next) => {
  try {
    const { sourceGodownId, destinationGodownId, items, notes } = req.body;

    if (!sourceGodownId || !destinationGodownId || !items || items.length === 0) {
      throw ApiError.badRequest('Source godown, destination godown, and items are required');
    }

    if (sourceGodownId === destinationGodownId) {
      throw ApiError.badRequest('Source and destination godowns must be different');
    }

    const source = await Godown.findOne({ _id: sourceGodownId, sellerId: req.sellerId });
    const dest = await Godown.findOne({ _id: destinationGodownId, sellerId: req.sellerId });
    if (!source || !dest) throw ApiError.notFound('Source or destination godown not found');

    const count = await StockTransfer.countDocuments({ sellerId: req.sellerId });
    const transferNumber = `TRF/${req.seller?.invoiceSettings?.financialYear || '26-27'}/${String(count + 1).padStart(4, '0')}`;

    let totalQuantity = 0;
    let totalCost = 0;
    const validatedItems = [];

    // Deduct stock from source godown
    for (const it of items) {
      const qty = parseFloat(it.quantity) || 0;
      if (qty <= 0) throw ApiError.badRequest('Transfer quantity must be greater than 0');

      let batch = null;
      if (it.batchId) {
        batch = await InventoryBatch.findOne({ _id: it.batchId, sellerId: req.sellerId });
      } else {
        batch = await InventoryBatch.findOne({
          sellerId: req.sellerId,
          productId: it.productId,
          packSize: it.packSize,
          batchNumber: it.batchNumber,
          $or: [{ godownId: source._id }, { location: source.name }, { godownId: null }]
        });
      }

      if (!batch || batch.availableQuantity < qty) {
        throw ApiError.badRequest(
          `Insufficient stock in ${source.name} for ${it.productName || batch?.batchNumber || 'batch'}. Available: ${batch ? batch.availableQuantity : 0}`
        );
      }

      batch.quantity = Math.max(0, (batch.quantity || 0) - qty);
      batch.availableQuantity -= qty;
      if (batch.availableQuantity === 0) batch.status = 'DEPLETED';
      await batch.save();

      const unitCost = batch.unitCost || parseFloat(it.unitCost) || 0;
      totalQuantity += qty;
      totalCost += qty * unitCost;

      const prod = await Product.findById(batch.productId);

      validatedItems.push({
        productId: batch.productId,
        productName: it.productName || prod?.name || 'Product',
        packSize: batch.packSize,
        batchNumber: batch.batchNumber,
        quantity: qty,
        unitCost
      });
    }

    const transfer = await StockTransfer.create({
      sellerId: req.sellerId,
      transferNumber,
      sourceGodownId: source._id,
      destinationGodownId: dest._id,
      items: validatedItems,
      totalQuantity,
      totalCost,
      status: 'IN_TRANSIT',
      notes: notes || '',
      transferredBy: req.user?._id
    });

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CREATE',
      module: 'INVENTORY',
      entityType: 'StockTransfer',
      entityId: transfer._id.toString(),
      description: `Dispatched stock transfer ${transferNumber} from ${source.name} to ${dest.name} (${totalQuantity} units)`,
      ipAddress: req.ip
    });

    return ApiResponse.created(res, transfer, `Stock transfer ${transferNumber} dispatched in transit`);
  } catch (error) {
    next(error);
  }
};

export const receiveStockTransfer = async (req, res, next) => {
  try {
    const transfer = await StockTransfer.findOne({ _id: req.params.id, sellerId: req.sellerId })
      .populate('destinationGodownId', 'name');

    if (!transfer) throw ApiError.notFound('Stock transfer not found');
    if (transfer.status !== 'IN_TRANSIT') {
      throw ApiError.badRequest(`Cannot receive transfer with status "${transfer.status}"`);
    }

    const destGodown = transfer.destinationGodownId;

    // Inward stock into destination godown
    for (const it of transfer.items) {
      let destBatch = await InventoryBatch.findOne({
        sellerId: req.sellerId,
        productId: it.productId,
        packSize: it.packSize,
        batchNumber: it.batchNumber,
        godownId: destGodown._id
      });

      if (destBatch) {
        destBatch.quantity += it.quantity;
        destBatch.availableQuantity += it.quantity;
        destBatch.status = 'ACTIVE';
        await destBatch.save();
      } else {
        await InventoryBatch.create({
          sellerId: req.sellerId,
          productId: it.productId,
          packSize: it.packSize,
          batchNumber: it.batchNumber,
          quantity: it.quantity,
          availableQuantity: it.quantity,
          unitCost: it.unitCost,
          godownId: destGodown._id,
          location: destGodown.name,
          status: 'ACTIVE'
        });
      }
    }

    transfer.status = 'RECEIVED';
    transfer.receivedBy = req.user?._id;
    transfer.receivedDate = new Date();
    await transfer.save();

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'UPDATE',
      module: 'INVENTORY',
      entityType: 'StockTransfer',
      entityId: transfer._id.toString(),
      description: `Received stock transfer ${transfer.transferNumber} at ${destGodown.name}`,
      ipAddress: req.ip
    });

    return ApiResponse.success(res, transfer, `Transfer received and stock added to ${destGodown.name}`);
  } catch (error) {
    next(error);
  }
};

/**
 * 3. Inventory Valuation
 */
export const getStockValuation = async (req, res, next) => {
  try {
    const batches = await InventoryBatch.find({
      sellerId: req.sellerId,
      availableQuantity: { $gt: 0 }
    })
      .populate('productId', 'name category brand packSizes')
      .populate('godownId', 'name code')
      .lean();

    let totalValuation = 0;
    let totalStockUnits = 0;
    const categorySummary = {};

    const items = batches.map((b) => {
      const qty = b.availableQuantity;
      const cost = b.unitCost || 0;
      const assetValue = qty * cost;

      totalStockUnits += qty;
      totalValuation += assetValue;

      const cat = b.productId?.category || 'GENERAL';
      if (!categorySummary[cat]) {
        categorySummary[cat] = { category: cat, totalQty: 0, totalValue: 0 };
      }
      categorySummary[cat].totalQty += qty;
      categorySummary[cat].totalValue += assetValue;

      return {
        batchId: b._id,
        productName: b.productId?.name || 'Product',
        category: cat,
        packSize: b.packSize,
        batchNumber: b.batchNumber,
        godownName: b.godownId?.name || b.location || 'Main Warehouse',
        availableQuantity: qty,
        unitCost: cost,
        valuation: Math.round(assetValue * 100) / 100
      };
    });

    return ApiResponse.success(res, {
      items,
      totalStockUnits,
      totalUnits: totalStockUnits,
      totalValuation: Math.round(totalValuation * 100) / 100,
      categorySummary: Object.values(categorySummary)
    }, 'Stock valuation calculated successfully');
  } catch (error) {
    next(error);
  }
};
