import { BillOfMaterial } from '../models/BillOfMaterial.js';
import { ProductionOrder } from '../models/ProductionOrder.js';
import { Product } from '../models/Product.js';
import { InventoryBatch } from '../models/InventoryBatch.js';
import { Godown } from '../models/Godown.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { autoPostProductionVoucher } from '../services/accountingEngine.js';
import { logAuditEvent } from '../utils/auditLogger.js';

/**
 * 1. BILL OF MATERIALS (BOM)
 */
export const getBoms = async (req, res, next) => {
  try {
    const boms = await BillOfMaterial.find({ sellerId: req.sellerId, isActive: true })
      .populate('finishedProductId', 'name sku category unit mrp costPrice')
      .populate('rawMaterials.productId', 'name sku unit costPrice')
      .sort({ createdAt: -1 });

    return ApiResponse.success(res, boms, 'BOM formulations retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createBom = async (req, res, next) => {
  try {
    const {
      name,
      bomCode,
      finishedProductId,
      outputQuantity = 1000,
      outputUnit = 'LTR',
      rawMaterials = [],
      additionalExpenses = [],
      remarks
    } = req.body;

    if (!name || !bomCode || !finishedProductId || rawMaterials.length === 0) {
      throw ApiError.badRequest('BOM Name, Code, Finished Product, and at least one raw material are required');
    }

    const cleanCode = bomCode.trim().toUpperCase();
    const existing = await BillOfMaterial.findOne({ sellerId: req.sellerId, bomCode: cleanCode });
    if (existing) {
      throw ApiError.conflict(`BOM code ${cleanCode} already exists`);
    }

    const finishedProduct = await Product.findOne({ _id: finishedProductId, sellerId: req.sellerId });
    if (!finishedProduct) {
      throw ApiError.notFound('Finished product not found');
    }

    let totalRawMaterialCost = 0;
    const processedMaterials = rawMaterials.map((rm) => {
      const qty = Number(rm.quantity) || 1;
      const unitCost = Number(rm.unitCost) || 0;
      const wastage = Number(rm.wastagePercentage) || 0;
      const effectiveQty = qty * (1 + wastage / 100);
      const lineCost = Math.round(effectiveQty * unitCost * 100) / 100;

      totalRawMaterialCost += lineCost;

      return {
        productId: rm.productId,
        productName: rm.productName || 'Raw Material',
        quantity: qty,
        unit: rm.unit || 'KGS',
        unitCost,
        wastagePercentage: wastage,
        totalCost: lineCost
      };
    });

    let totalAdditionalCost = 0;
    const processedExpenses = additionalExpenses.map((exp) => {
      const cost = Number(exp.cost) || 0;
      totalAdditionalCost += cost;
      return {
        name: exp.name || 'Overhead',
        cost
      };
    });

    totalRawMaterialCost = Math.round(totalRawMaterialCost * 100) / 100;
    totalAdditionalCost = Math.round(totalAdditionalCost * 100) / 100;
    const totalBomCost = Math.round((totalRawMaterialCost + totalAdditionalCost) * 100) / 100;
    const costPerUnit = Math.round((totalBomCost / Number(outputQuantity)) * 100) / 100;

    const bom = await BillOfMaterial.create({
      sellerId: req.sellerId,
      branchId: req.user?.branchId || null,
      name: name.trim(),
      bomCode: cleanCode,
      finishedProductId,
      outputQuantity: Number(outputQuantity),
      outputUnit,
      rawMaterials: processedMaterials,
      additionalExpenses: processedExpenses,
      totalRawMaterialCost,
      totalAdditionalCost,
      totalBomCost,
      costPerUnit,
      remarks: remarks || ''
    });

    logAuditEvent({
      sellerId: req.sellerId,
      branchId: req.user?.branchId,
      userId: req.user?._id,
      userName: req.user?.name,
      action: 'CREATE',
      module: 'MANUFACTURING',
      targetId: bom._id,
      description: `Created Paint Formulation BOM ${bom.bomCode} (${bom.name}) with unit cost ₹${costPerUnit}`
    });

    return ApiResponse.created(res, bom, 'BOM formulation created successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * 2. PRODUCTION ORDERS
 */
export const getProductionOrders = async (req, res, next) => {
  try {
    const orders = await ProductionOrder.find({ sellerId: req.sellerId })
      .populate('bomId', 'name bomCode outputQuantity')
      .populate('finishedProductId', 'name sku category unit')
      .populate('sourceGodownId', 'name code')
      .populate('targetGodownId', 'name code')
      .sort({ createdAt: -1 });

    return ApiResponse.success(res, orders, 'Production orders retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createProductionOrder = async (req, res, next) => {
  try {
    const {
      bomId,
      plannedQuantity,
      sourceGodownId,
      targetGodownId,
      scheduledDate,
      remarks
    } = req.body;

    if (!bomId || !plannedQuantity || plannedQuantity <= 0) {
      throw ApiError.badRequest('BOM reference and planned quantity (> 0) are required');
    }

    const bom = await BillOfMaterial.findOne({ _id: bomId, sellerId: req.sellerId });
    if (!bom) {
      throw ApiError.notFound('BOM formulation not found');
    }

    const today = new Date();
    const dateStr = today.toISOString().slice(0, 10).replace(/-/g, '');
    const count = await ProductionOrder.countDocuments({ sellerId: req.sellerId });
    const orderNumber = `PROD-${dateStr}-${String(count + 1).padStart(4, '0')}`;

    const order = await ProductionOrder.create({
      sellerId: req.sellerId,
      branchId: req.user?.branchId || null,
      orderNumber,
      bomId: bom._id,
      finishedProductId: bom.finishedProductId,
      finishedProductName: bom.name,
      plannedQuantity: Number(plannedQuantity),
      sourceGodownId: sourceGodownId || null,
      targetGodownId: targetGodownId || null,
      status: 'PLANNED',
      scheduledDate: scheduledDate ? new Date(scheduledDate) : new Date(),
      remarks: remarks || '',
      createdBy: req.user?._id || null
    });

    logAuditEvent({
      sellerId: req.sellerId,
      branchId: req.user?.branchId,
      userId: req.user?._id,
      userName: req.user?.name,
      action: 'CREATE',
      module: 'MANUFACTURING',
      targetId: order._id,
      description: `Created Production Order ${orderNumber} for ${plannedQuantity} units`
    });

    return ApiResponse.created(res, order, 'Production order scheduled successfully');
  } catch (error) {
    next(error);
  }
};

export const completeProductionOrder = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { producedQuantity } = req.body;

    const order = await ProductionOrder.findOne({ _id: id, sellerId: req.sellerId });
    if (!order) {
      throw ApiError.notFound('Production order not found');
    }
    if (order.status === 'COMPLETED') {
      throw ApiError.badRequest('Production order has already been completed');
    }

    const bom = await BillOfMaterial.findById(order.bomId);
    if (!bom) {
      throw ApiError.notFound('Associated BOM formulation not found');
    }

    const actualQty = Number(producedQuantity) || order.plannedQuantity;
    const scaleFactor = actualQty / bom.outputQuantity;

    // 1. Deduct raw materials from inventory batches
    for (const rm of bom.rawMaterials) {
      const requiredAmount = (rm.quantity * (1 + (rm.wastagePercentage || 0) / 100)) * scaleFactor;
      let remainingToDeduct = requiredAmount;

      const filter = {
        sellerId: req.sellerId,
        productId: rm.productId,
        quantity: { $gt: 0 }
      };
      if (order.sourceGodownId) {
        filter.godownId = order.sourceGodownId;
      }

      const batches = await InventoryBatch.find(filter).sort({ createdAt: 1 });
      for (const b of batches) {
        if (remainingToDeduct <= 0) break;
        const deduct = Math.min(b.quantity, remainingToDeduct);
        b.quantity -= deduct;
        remainingToDeduct -= deduct;
        await b.save();
      }
    }

    // 2. Compute total cost and cost per unit
    const totalCost = Math.round(bom.totalBomCost * scaleFactor * 100) / 100;
    const unitCost = Math.round((totalCost / actualQty) * 100) / 100;

    // 3. Create Finished Goods Batch
    const today = new Date();
    const dateStr = today.toISOString().slice(0, 10).replace(/-/g, '');
    const bCount = await InventoryBatch.countDocuments({ sellerId: req.sellerId });
    const producedBatchNumber = `BAT-MFG-${dateStr}-${String(bCount + 1).padStart(4, '0')}`;

    const finishedProduct = await Product.findById(order.finishedProductId);

    await InventoryBatch.create({
      sellerId: req.sellerId,
      branchId: order.branchId,
      productId: order.finishedProductId,
      packSize: finishedProduct?.packSizes?.[0]?.size || '1 Ltr',
      batchNumber: producedBatchNumber,
      unitCost: unitCost,
      costPrice: unitCost,
      quantity: actualQty,
      availableQuantity: actualQty,
      godownId: order.targetGodownId || null,
      status: 'ACTIVE'
    });

    // 4. Update order details
    order.status = 'COMPLETED';
    order.producedQuantity = actualQty;
    order.producedBatchNumber = producedBatchNumber;
    order.totalCost = totalCost;
    order.unitCost = unitCost;
    order.completionDate = new Date();

    // 5. Auto-post double-entry STOCK_JOURNAL voucher
    try {
      const voucher = await autoPostProductionVoucher(order, req.user);
      if (voucher) {
        order.voucherId = voucher._id;
      }
    } catch (vErr) {
      console.error('[Manufacturing] Auto-post production voucher failed:', vErr.message);
    }

    await order.save();

    logAuditEvent({
      sellerId: req.sellerId,
      branchId: req.user?.branchId,
      userId: req.user?._id,
      userName: req.user?.name,
      action: 'UPDATE',
      module: 'MANUFACTURING',
      targetId: order._id,
      description: `Completed Production Order ${order.orderNumber}: produced ${actualQty} units in batch ${producedBatchNumber}`
    });

    return ApiResponse.success(res, order, 'Production completed, finished stock created, and Stock Journal posted!');
  } catch (error) {
    next(error);
  }
};

/**
 * 3. PAINT SHADE FORMULATION & TINTING CALCULATOR
 */
export const calculateTintingFormula = async (req, res, next) => {
  try {
    const {
      baseProductId,
      containerSizeLtr = 1,
      colorantDispenserShots = []
    } = req.body;

    const baseProduct = await Product.findOne({ _id: baseProductId, sellerId: req.sellerId });
    if (!baseProduct) {
      throw ApiError.notFound('Base paint product not found');
    }

    const containerLtr = Number(containerSizeLtr) || 1;
    const baseCost = (baseProduct.costPrice || 250) * containerLtr;
    const baseSellingPrice = (baseProduct.mrp || 350) * containerLtr;

    // Colorant pricing per ml standard average (e.g. ₹0.80 per ml)
    const colorantRates = {
      'YELLOW_OXIDE': 0.65,
      'RED_OXIDE': 0.75,
      'PHTHALO_BLUE': 1.10,
      'PHTHALO_GREEN': 1.25,
      'LAMP_BLACK': 0.50,
      'ORGANIC_YELLOW': 1.40,
      'MAGENTA': 1.60
    };

    let totalColorantVolumeMl = 0;
    let totalColorantCost = 0;

    const processedShots = colorantDispenserShots.map((shot) => {
      const ml = (Number(shot.shots) || 0) * 0.1; // 1 shot = 0.1 ml
      const rate = colorantRates[shot.colorantCode] || 0.85;
      const cost = Math.round(ml * rate * 100) / 100;

      totalColorantVolumeMl += ml;
      totalColorantCost += cost;

      return {
        colorantCode: shot.colorantCode,
        colorantName: shot.colorantName || shot.colorantCode,
        shots: shot.shots,
        volumeMl: Math.round(ml * 10) / 10,
        cost
      };
    });

    totalColorantVolumeMl = Math.round(totalColorantVolumeMl * 10) / 10;
    totalColorantCost = Math.round(totalColorantCost * 100) / 100;

    const machineFee = 25; // Standard computerized shaker & dispenser handling fee
    const netTintedCost = Math.round((baseCost + totalColorantCost + machineFee) * 100) / 100;
    const suggestedRetailPrice = Math.round((baseSellingPrice + totalColorantCost * 1.35 + machineFee) * 100) / 100;

    return ApiResponse.success(
      res,
      {
        baseProduct: {
          id: baseProduct._id,
          name: baseProduct.name,
          containerSizeLtr: containerLtr,
          baseCost,
          baseSellingPrice
        },
        dispenserShots: processedShots,
        totalColorantVolumeMl,
        totalColorantCost,
        machineDispensingFee: machineFee,
        netTintedCost,
        suggestedRetailPrice
      },
      'Tinting formulation and dispensing recipe calculated successfully'
    );
  } catch (error) {
    next(error);
  }
};
