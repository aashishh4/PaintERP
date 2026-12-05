import { Purchase } from '../models/Purchase.js';
import { InventoryBatch } from '../models/InventoryBatch.js';
import { Party } from '../models/Party.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { Product } from '../models/Product.js';
import { StockMovement } from '../models/StockMovement.js';
import { ApiError } from '../utils/apiError.js';
import { generateNextPurchaseNumber } from './invoiceNumberService.js';
import { calculateGST } from './gstEngine.js';
import { autoPostPurchaseVoucher } from './accountingEngine.js';
import { recordStockMovement } from './stockMovementService.js';
import { logAuditEvent } from '../utils/auditLogger.js';

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Pure domain service for recording an Inward Purchase Bill inside a specific Seller tenant.
 * Reused by:
 *  - POST /api/v1/purchases (Distributor, Dealer, Company normal purchases)
 *  - Mall Integration Dealer GRN-to-Purchase (with separate sellableQuantity & damagedQuantity)
 *
 * Guarantees:
 *  - Strict seller-owned Supplier & Product validation
 *  - GST Input Tax calculation via PaintERP GST engine
 *  - Damaged quantities NEVER enter sellable stock (availableQuantity += sellableQuantity,
 *    damagedQuantity += damagedQuantity)
 *  - Immutable PURCHASE_IN and DAMAGE_IN StockMovement records
 *  - Balanced double-entry PURCHASE (+ optional immediate PAYMENT) vouchers
 *  - Deterministic compensating rollback on standalone MongoDB
 */
export async function createPurchaseForSeller({
  sellerId,
  seller,
  user = null,
  ipAddress = '',
  payload = {}
}) {
  let createdPurchaseId = null;
  const createdBatchIds = [];
  const incrementedBatches = [];
  const createdMovementIds = [];

  try {
    const {
      supplierId,
      supplierInvoiceNumber,
      purchaseDate,
      items,
      paidAmount,
      paymentMode,
      bankAccountId,
      clientRequestId,
      notes,
      supplierStateCodeOverride
    } = payload;

    // 1. Duplicate submission protection
    const cleanClientReqId =
      clientRequestId && String(clientRequestId).trim()
        ? String(clientRequestId).trim()
        : undefined;

    if (cleanClientReqId) {
      const existing = await Purchase.findOne({
        sellerId,
        clientRequestId: cleanClientReqId
      }).lean();
      if (existing) {
        throw ApiError.conflict(
          `Duplicate purchase submission blocked. Already recorded as ${existing.purchaseNumber}.`
        );
      }
    }

    if (!supplierId || !items || !items.length) {
      throw ApiError.badRequest('Supplier and at least one purchase item are required');
    }

    const supplier = await Party.findOne({
      _id: supplierId,
      sellerId
    });

    if (!supplier) {
      throw ApiError.notFound('Supplier party account not found');
    }

    // Validate sellable/damaged quantity splits before GST computation
    const normalizedInputItems = items.map((it) => {
      const damagedQty = Number(it.damagedQuantity) || 0;
      const hasExplicitSplit =
        it.sellableQuantity !== undefined || it.damagedQuantity !== undefined;
      const sellableQty = hasExplicitSplit
        ? Number(it.sellableQuantity ?? Math.max(0, (Number(it.quantity) || 0) - damagedQty))
        : Number(it.quantity);
      const totalQty =
        it.quantity !== undefined ? Number(it.quantity) : round2(sellableQty + damagedQty);

      if (!Number.isFinite(sellableQty) || sellableQty < 0) {
        throw ApiError.badRequest('Purchase item sellableQuantity cannot be negative.');
      }
      if (!Number.isFinite(damagedQty) || damagedQty < 0) {
        throw ApiError.badRequest('Purchase item damagedQuantity cannot be negative.');
      }
      if (!Number.isFinite(totalQty) || totalQty <= 0) {
        throw ApiError.badRequest('Purchase item quantity must be positive.');
      }
      if (Math.abs(round2(sellableQty + damagedQty) - round2(totalQty)) > 0.001) {
        throw ApiError.badRequest(
          `Purchase item sellableQuantity (${sellableQty}) + damagedQuantity (${damagedQty}) must equal quantity (${totalQty}).`
        );
      }

      return {
        ...it,
        quantity: totalQty,
        sellableQuantity: sellableQty,
        damagedQuantity: damagedQty,
        unitPrice: Number(it.unitPrice),
        discountPercent: Number(it.discountPercent || 0),
        gstRate: Number(it.gstRate ?? 18)
      };
    });

    // Run GST Calculation
    const gstResult = calculateGST({
      sellerStateCode: supplierStateCodeOverride || supplier.stateCode || seller.stateCode,
      buyerStateCode: seller.stateCode,
      items: normalizedInputItems
    });

    const paid = round2(Number(paidAmount) || 0);
    if (!Number.isFinite(paid) || paid < 0) {
      throw ApiError.badRequest('Paid amount cannot be negative.');
    }
    if (paid > gstResult.grandTotal) {
      throw ApiError.badRequest(
        `Paid amount (₹${paid}) cannot exceed purchase grand total (₹${gstResult.grandTotal}).`
      );
    }
    const due = round2(Math.max(0, gstResult.grandTotal - paid));

    const resolvedPaymentMode = String(
      paymentMode || (paid > 0 ? 'CASH' : 'CREDIT')
    )
      .trim()
      .toUpperCase();

    const purchaseNumber = await generateNextPurchaseNumber(sellerId);

    // Format purchase items & verify tenant Product ownership
    const formattedItems = [];
    for (const item of gstResult.items) {
      const product = await Product.findOne({
        _id: item.productId,
        sellerId
      });

      if (!product) {
        throw ApiError.badRequest(`Product ID ${item.productId} not found in catalog`);
      }

      formattedItems.push({
        productId: product._id,
        productName: product.name,
        packSize: item.packSize || '20L',
        shadeCode: String(item.shadeCode || '').trim(),
        shadeName: String(item.shadeName || '').trim(),
        batchNumber: String(
          item.batchNumber || `BAT-${Date.now().toString().slice(-4)}`
        )
          .trim()
          .toUpperCase(),
        mfgDate: item.mfgDate ? new Date(item.mfgDate) : new Date(),
        expDate: item.expDate
          ? new Date(item.expDate)
          : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000 * 2),
        quantity: item.quantity,
        sellableQuantity: item.sellableQuantity,
        damagedQuantity: item.damagedQuantity,
        unitPrice: item.unitPrice,
        taxableAmount: item.taxableAmount,
        gstRate: item.gstRate,
        cgstAmount: item.cgstAmount,
        sgstAmount: item.sgstAmount,
        igstAmount: item.igstAmount,
        totalAmount: item.totalAmount
      });
    }

    const purchase = await Purchase.create({
      sellerId,
      supplierId: supplier._id,
      supplierName: supplier.name,
      purchaseNumber,
      supplierInvoiceNumber: supplierInvoiceNumber || '',
      purchaseDate: purchaseDate || new Date(),
      items: formattedItems,
      subTotal: gstResult.totalTaxableAmount,
      taxTotal: gstResult.totalTax,
      roundOff: gstResult.roundOff,
      grandTotal: gstResult.grandTotal,
      paidAmount: paid,
      dueAmount: due,
      paymentMode: resolvedPaymentMode,
      bankAccountId: bankAccountId || null,
      paymentStatus: due === 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID',
      clientRequestId: cleanClientReqId,
      notes: notes || ''
    });
    createdPurchaseId = purchase._id;

    // Auto-post double-entry purchase + immediate payment voucher(s) FIRST (throws -> atomic rollback)
    const { voucher, paymentVoucher } = await autoPostPurchaseVoucher(purchase, user);
    purchase.voucherId = voucher._id;
    purchase.voucherNumber = voucher.voucherNumber;
    if (paymentVoucher) {
      purchase.paymentVoucherId = paymentVoucher._id;
      purchase.paymentVoucherNumber = paymentVoucher.voucherNumber;
    }
    await purchase.save();

    // Auto-increment / create InventoryBatch per item separating sellable & damaged quantities
    for (let idx = 0; idx < formattedItems.length; idx += 1) {
      const item = formattedItems[idx];
      const purLine = purchase.items[idx];
      const sellableQty = Number(item.sellableQuantity) || 0;
      const damagedQtyAdd = Number(item.damagedQuantity) || 0;

      let batch = await InventoryBatch.findOne({
        sellerId,
        productId: item.productId,
        packSize: item.packSize,
        batchNumber: item.batchNumber
      });

      let beforeAvail = 0;
      let beforeDamaged = 0;
      if (batch) {
        const prevUnitCost = batch.unitCost;
        const prevStatus = batch.status;
        beforeAvail = Number(batch.availableQuantity) || 0;
        beforeDamaged = Number(batch.damagedQuantity) || 0;

        batch.quantity = round2((Number(batch.quantity) || 0) + sellableQty);
        batch.availableQuantity = round2(beforeAvail + sellableQty);
        batch.damagedQuantity = round2(beforeDamaged + damagedQtyAdd);
        batch.unitCost = item.unitPrice;
        if (item.shadeCode && !batch.shadeCode) batch.shadeCode = item.shadeCode;
        if (item.shadeName && !batch.shadeName) batch.shadeName = item.shadeName;
        batch.status = batch.availableQuantity > 0 ? 'ACTIVE' : 'DEPLETED';
        await batch.save();

        incrementedBatches.push({
          batchId: batch._id,
          sellableQty,
          damagedQtyAdd,
          prevUnitCost,
          prevStatus
        });
      } else {
        batch = await InventoryBatch.create({
          sellerId,
          productId: item.productId,
          packSize: item.packSize,
          shadeCode: item.shadeCode || '',
          shadeName: item.shadeName || '',
          batchNumber: item.batchNumber,
          mfgDate: item.mfgDate,
          expDate: item.expDate,
          quantity: sellableQty,
          availableQuantity: sellableQty,
          damagedQuantity: damagedQtyAdd,
          unitCost: item.unitPrice,
          status: sellableQty > 0 ? 'ACTIVE' : 'DEPLETED'
        });
        createdBatchIds.push(batch._id);
      }

      const afterAvail = Number(batch.availableQuantity) || 0;
      const afterDamaged = Number(batch.damagedQuantity) || 0;

      if (sellableQty > 0) {
        const mv = await recordStockMovement({
          sellerId,
          productId: item.productId,
          batchId: batch._id,
          batchNumber: batch.batchNumber,
          packSize: item.packSize,
          shadeCode: item.shadeCode || batch.shadeCode || '',
          shadeName: item.shadeName || batch.shadeName || '',
          movementType: 'PURCHASE_IN',
          quantity: sellableQty,
          availableQuantityBefore: beforeAvail,
          availableQuantityAfter: afterAvail,
          damagedQuantityBefore: beforeDamaged,
          damagedQuantityAfter: beforeDamaged,
          unitCost: item.unitPrice,
          referenceType: 'PURCHASE',
          referenceId: purchase._id,
          referenceNumber: purchase.purchaseNumber,
          idempotencyKey: `PURCHASE_IN:${purchase._id}:${purLine?._id || idx}`,
          remarks: `Inward Purchase ${purchase.purchaseNumber} from ${supplier.name}`,
          createdBy: user?._id || null
        });
        if (mv?._id) createdMovementIds.push(mv._id);
      }

      if (damagedQtyAdd > 0) {
        const mvDmg = await recordStockMovement({
          sellerId,
          productId: item.productId,
          batchId: batch._id,
          batchNumber: batch.batchNumber,
          packSize: item.packSize,
          shadeCode: item.shadeCode || batch.shadeCode || '',
          shadeName: item.shadeName || batch.shadeName || '',
          movementType: 'DAMAGE_IN',
          quantity: damagedQtyAdd,
          availableQuantityBefore: afterAvail,
          availableQuantityAfter: afterAvail,
          damagedQuantityBefore: beforeDamaged,
          damagedQuantityAfter: afterDamaged,
          unitCost: item.unitPrice,
          referenceType: 'PURCHASE',
          referenceId: purchase._id,
          referenceNumber: purchase.purchaseNumber,
          idempotencyKey: `DAMAGE_IN:${purchase._id}:${purLine?._id || idx}`,
          remarks: `Damaged goods received on Purchase ${purchase.purchaseNumber} from ${supplier.name}`,
          createdBy: user?._id || null
        });
        if (mvDmg?._id) createdMovementIds.push(mvDmg._id);
      }
    }

    // Update supplier outstanding balance strictly by unpaid/remaining payable (due)
    supplier.outstandingBalance = round2((supplier.outstandingBalance || 0) - due);
    await supplier.save();

    // Record in PartyLedger with net impact = -due
    await PartyLedger.create({
      sellerId,
      partyId: supplier._id,
      date: purchase.purchaseDate,
      entryType: 'PURCHASE',
      referenceNumber: purchase.purchaseNumber,
      description:
        paid > 0
          ? `Inward Purchase Bill #${supplierInvoiceNumber || purchase.purchaseNumber} (Total ₹${gstResult.grandTotal}, Paid ₹${paid} via ${resolvedPaymentMode}, Unpaid ₹${due})`
          : `Inward Purchase Bill #${supplierInvoiceNumber || purchase.purchaseNumber}`,
      debit: 0,
      credit: due,
      runningBalance: supplier.outstandingBalance
    });

    await logAuditEvent({
      sellerId,
      userId: user?._id || null,
      userName: user?.name || 'System',
      userRole: user?.role || 'SYSTEM',
      action: 'CREATE',
      module: 'PURCHASE',
      entityType: 'Purchase',
      entityId: purchase._id.toString(),
      description: `Recorded Inward Purchase ${purchase.purchaseNumber} for ₹${purchase.grandTotal} (Paid: ₹${paid}, Due: ₹${due}, Voucher: ${voucher.voucherNumber}${paymentVoucher ? `, Payment: ${paymentVoucher.voucherNumber}` : ''})`,
      ipAddress
    });

    return { purchase, voucher, paymentVoucher };
  } catch (error) {
    if (createdMovementIds.length) {
      await StockMovement.deleteMany({ _id: { $in: createdMovementIds } }).catch(() => {});
    }
    if (createdPurchaseId) {
      await Purchase.deleteOne({ _id: createdPurchaseId }).catch(() => {});
    }
    if (createdBatchIds.length) {
      await InventoryBatch.deleteMany({ _id: { $in: createdBatchIds } }).catch(() => {});
    }
    for (const b of incrementedBatches) {
      await InventoryBatch.updateOne(
        { _id: b.batchId, sellerId },
        {
          $inc: {
            quantity: -b.sellableQty,
            availableQuantity: -b.sellableQty,
            damagedQuantity: -b.damagedQtyAdd
          },
          $set: { unitCost: b.prevUnitCost, status: b.prevStatus }
        }
      ).catch(() => {});
    }
    throw error;
  }
}
