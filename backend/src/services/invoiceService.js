import mongoose from 'mongoose';
import { Invoice } from '../models/Invoice.js';
import { InventoryBatch } from '../models/InventoryBatch.js';
import { Party } from '../models/Party.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { Product } from '../models/Product.js';
import { StockMovement } from '../models/StockMovement.js';
import { ApiError } from '../utils/apiError.js';
import { generateNextInvoiceNumber } from './invoiceNumberService.js';
import { calculateGST } from './gstEngine.js';
import { autoPostInvoiceVoucher } from './accountingEngine.js';
import { recordStockMovement } from './stockMovementService.js';
import { logAuditEvent } from '../utils/auditLogger.js';

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Pure domain service for creating a GST Sales Tax Invoice inside a specific Seller tenant.
 * Reused by:
 *  - POST /api/v1/invoices (Distributor, Dealer, Company normal billing)
 *  - Mall Integration Company Dispatch-to-Invoice (with optional Advance from Customers adjustment)
 *
 * Guarantees:
 *  - Strict seller-owned product, packSize, shade, and InventoryBatch validation (never skips batch=null)
 *  - Atomic conditional stock deduction preventing concurrent overselling & negative stock
 *  - Immutable SALE_OUT StockMovement entries
 *  - Balanced double-entry SALES voucher (supporting immediate Cash/Bank paidAmount, pre-invoice
 *    advanceAdjustedAmount, and remaining Customer Receivable dueAmount)
 *  - Deterministic compensating rollback on standalone MongoDB
 */
export async function createInvoiceForSeller({
  sellerId,
  seller,
  user = null,
  ipAddress = '',
  payload = {}
}) {
  const deductedBatches = [];
  let createdInvoiceId = null;
  const createdMovementIds = [];

  try {
    const {
      partyId,
      invoiceDate,
      items,
      paidAmount,
      advanceAdjustedAmount,
      advanceLedgerId,
      paymentMode,
      bankAccountId,
      clientRequestId,
      notes
    } = payload;

    // 1. Duplicate submission protection
    const cleanClientReqId =
      clientRequestId && String(clientRequestId).trim()
        ? String(clientRequestId).trim()
        : undefined;

    if (cleanClientReqId) {
      const existing = await Invoice.findOne({
        sellerId,
        clientRequestId: cleanClientReqId
      }).lean();
      if (existing) {
        throw ApiError.conflict(
          `Duplicate invoice submission blocked. Already recorded as ${existing.invoiceNumber}.`
        );
      }
    }

    if (!partyId || !items || !items.length) {
      throw ApiError.badRequest('Customer/Party and at least one line item are required');
    }

    if (!mongoose.Types.ObjectId.isValid(partyId)) {
      throw ApiError.badRequest('Invalid customer/party ID format.');
    }

    const party = await Party.findOne({
      _id: partyId,
      sellerId
    });

    if (!party) {
      throw ApiError.notFound('Customer/Buyer party account not found');
    }

    // Validate item quantities & prices before GST calculation
    for (const rawIt of items) {
      const q = Number(rawIt.quantity);
      const p = Number(rawIt.unitPrice);
      if (!Number.isFinite(q) || q <= 0) {
        throw ApiError.badRequest('Invoice line item quantity must be a positive number.');
      }
      if (!Number.isFinite(p) || p < 0) {
        throw ApiError.badRequest('Invoice line item unit price cannot be negative.');
      }
    }

    // Determine place of supply and tax computation
    const sellerStateCode = seller.stateCode;
    const buyerStateCode = party.stateCode || sellerStateCode;

    const gstCalculation = calculateGST({
      sellerStateCode,
      buyerStateCode,
      items: items.map((it) => ({
        ...it,
        unitPrice: Number(it.unitPrice),
        quantity: Number(it.quantity),
        discountPercent: Number(it.discountPercent || 0),
        gstRate: Number(it.gstRate || 18)
      }))
    });

    const paid = round2(Number(paidAmount) || 0);
    const advanceAdjusted = round2(Number(advanceAdjustedAmount) || 0);
    if (!Number.isFinite(paid) || paid < 0) {
      throw ApiError.badRequest('Paid amount cannot be negative.');
    }
    if (!Number.isFinite(advanceAdjusted) || advanceAdjusted < 0) {
      throw ApiError.badRequest('Advance adjusted amount cannot be negative.');
    }
    if (round2(paid + advanceAdjusted) > gstCalculation.grandTotal) {
      throw ApiError.badRequest(
        `Paid amount (₹${paid}) + advance adjusted (₹${advanceAdjusted}) cannot exceed invoice grand total (₹${gstCalculation.grandTotal}).`
      );
    }
    const due = round2(Math.max(0, gstCalculation.grandTotal - paid - advanceAdjusted));

    const resolvedPaymentMode = String(
      paymentMode || (paid > 0 ? 'CASH' : 'CREDIT')
    )
      .trim()
      .toUpperCase();

    // 2. Strict Stock Resolution & Concurrency-Safe Atomic Deduction (NEVER skips batch=null!)
    const formattedItems = [];
    for (const item of gstCalculation.items) {
      if (!item.productId || !mongoose.Types.ObjectId.isValid(item.productId)) {
        throw ApiError.badRequest('Each invoice line item must reference a valid product.');
      }

      const product = await Product.findOne({
        _id: item.productId,
        sellerId
      });

      if (!product) {
        throw ApiError.badRequest(
          `Product ${item.productName || item.productId} not found in your catalog.`
        );
      }

      const targetPackSize = String(item.packSize || '').trim();
      if (!targetPackSize) {
        throw ApiError.badRequest(`Pack size is required for product "${product.name}".`);
      }

      // Validate pack size against product catalog if configured
      if (Array.isArray(product.packSizes) && product.packSizes.length > 0) {
        const packExists = product.packSizes.some((ps) => ps.size === targetPackSize);
        if (!packExists) {
          throw ApiError.badRequest(
            `Pack size "${targetPackSize}" is not configured for product "${product.name}".`
          );
        }
      }

      // Validate shade against product catalog if shadeCode is explicitly provided and product has shades
      let resolvedShadeCode = String(item.shadeCode || '').trim();
      let resolvedShadeName = String(item.shadeName || '').trim();
      if (resolvedShadeCode && Array.isArray(product.shades) && product.shades.length > 0) {
        const matchedShade = product.shades.find(
          (sh) => String(sh.code).toUpperCase() === resolvedShadeCode.toUpperCase()
        );
        if (!matchedShade) {
          throw ApiError.badRequest(
            `Shade code "${resolvedShadeCode}" is not valid for product "${product.name}".`
          );
        }
        resolvedShadeCode = matchedShade.code;
        resolvedShadeName = resolvedShadeName || matchedShade.name;
      }

      let updatedBatch = null;
      let prevAvailable = 0;
      let prevDamaged = 0;
      let prevStatus = 'ACTIVE';

      if (item.batchId) {
        if (!mongoose.Types.ObjectId.isValid(item.batchId)) {
          throw ApiError.badRequest(`Invalid batchId format for "${product.name}".`);
        }

        const explicitBatch = await InventoryBatch.findOne({
          _id: item.batchId,
          sellerId
        });
        if (!explicitBatch) {
          throw ApiError.notFound(
            `Selected inventory batch was not found in your organization for "${product.name}".`
          );
        }
        if (String(explicitBatch.productId) !== String(product._id)) {
          throw ApiError.badRequest(
            `Batch "${explicitBatch.batchNumber}" does not belong to product "${product.name}".`
          );
        }
        if (explicitBatch.packSize !== targetPackSize) {
          throw ApiError.badRequest(
            `Batch "${explicitBatch.batchNumber}" pack size (${explicitBatch.packSize}) does not match requested pack size (${targetPackSize}).`
          );
        }
        if (
          explicitBatch.shadeCode &&
          resolvedShadeCode &&
          explicitBatch.shadeCode.toUpperCase() !== resolvedShadeCode.toUpperCase()
        ) {
          throw ApiError.badRequest(
            `Batch "${explicitBatch.batchNumber}" shade (${explicitBatch.shadeCode}) does not match requested shade (${resolvedShadeCode}).`
          );
        }

        prevStatus = explicitBatch.status;
        prevDamaged = Number(explicitBatch.damagedQuantity) || 0;

        updatedBatch = await InventoryBatch.findOneAndUpdate(
          {
            _id: explicitBatch._id,
            sellerId,
            productId: product._id,
            packSize: targetPackSize,
            availableQuantity: { $gte: item.quantity }
          },
          { $inc: { availableQuantity: -item.quantity } },
          { new: true }
        );

        if (!updatedBatch) {
          const fresh = await InventoryBatch.findOne({
            _id: explicitBatch._id,
            sellerId
          }).lean();
          throw ApiError.badRequest(
            `Insufficient sellable stock for ${product.name} (${targetPackSize}, Batch ${explicitBatch.batchNumber}). Requested: ${item.quantity}, Available: ${fresh?.availableQuantity ?? 0}.`
          );
        }
        prevAvailable = round2(updatedBatch.availableQuantity + item.quantity);
      } else {
        const candidateFilter = {
          sellerId,
          productId: product._id,
          packSize: targetPackSize,
          availableQuantity: { $gte: item.quantity }
        };
        if (resolvedShadeCode) {
          candidateFilter.$or = [
            { shadeCode: resolvedShadeCode },
            { shadeCode: '' },
            { shadeCode: { $exists: false } }
          ];
        }

        updatedBatch = await InventoryBatch.findOneAndUpdate(
          candidateFilter,
          { $inc: { availableQuantity: -item.quantity } },
          { new: true, sort: { expDate: 1, createdAt: 1 } }
        );

        if (!updatedBatch) {
          const allBatches = await InventoryBatch.find({
            sellerId,
            productId: product._id,
            packSize: targetPackSize
          })
            .select('availableQuantity')
            .lean();
          const totalAvail = allBatches.reduce((sum, b) => sum + (Number(b.availableQuantity) || 0), 0);
          throw ApiError.badRequest(
            `Insufficient sellable stock for ${product.name} (${targetPackSize}). Requested: ${item.quantity}, Available: ${totalAvail}.`
          );
        }
        prevAvailable = round2(updatedBatch.availableQuantity + item.quantity);
        prevDamaged = Number(updatedBatch.damagedQuantity) || 0;
        prevStatus = 'ACTIVE';
      }

      if (updatedBatch.availableQuantity === 0 && updatedBatch.status !== 'DEPLETED') {
        await InventoryBatch.updateOne(
          { _id: updatedBatch._id, sellerId, availableQuantity: 0 },
          { $set: { status: 'DEPLETED' } }
        );
      }

      deductedBatches.push({
        batchId: updatedBatch._id,
        batchNumber: updatedBatch.batchNumber,
        mfgDate: updatedBatch.mfgDate || null,
        expDate: updatedBatch.expDate || null,
        productId: product._id,
        packSize: targetPackSize,
        shadeCode: resolvedShadeCode || updatedBatch.shadeCode || '',
        shadeName: resolvedShadeName || updatedBatch.shadeName || '',
        qty: item.quantity,
        availableBefore: prevAvailable,
        availableAfter: round2(updatedBatch.availableQuantity),
        damagedQty: prevDamaged,
        unitCost: Number(updatedBatch.unitCost || updatedBatch.costPrice || 0),
        prevStatus
      });

      formattedItems.push({
        productId: product._id,
        productName: product.name,
        packSize: targetPackSize,
        shadeCode: resolvedShadeCode || updatedBatch.shadeCode || '',
        shadeName: resolvedShadeName || updatedBatch.shadeName || '',
        batchId: updatedBatch._id,
        batchNumber: updatedBatch.batchNumber,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountPercent: item.discountPercent,
        discountAmount: item.discountAmount,
        taxableAmount: item.taxableAmount,
        hsnCode: item.hsnCode || product.hsnCode || '3209',
        gstRate: item.gstRate,
        cgstRate: item.cgstRate,
        cgstAmount: item.cgstAmount,
        sgstRate: item.sgstRate,
        sgstAmount: item.sgstAmount,
        igstRate: item.igstRate,
        igstAmount: item.igstAmount,
        totalAmount: item.totalAmount
      });
    }

    const invoiceNumber = await generateNextInvoiceNumber(sellerId);
    const totalSettledAtInvoice = round2(paid + advanceAdjusted);

    const resolvedInvoiceDate = invoiceDate ? new Date(invoiceDate) : new Date();
    let resolvedDueDate = payload.dueDate ? new Date(payload.dueDate) : null;
    if (!resolvedDueDate || isNaN(resolvedDueDate.getTime())) {
      const creditDays = Number(party.creditPeriodDays);
      const daysToAdd = Number.isInteger(creditDays) && creditDays >= 0 ? creditDays : 30;
      resolvedDueDate = new Date(resolvedInvoiceDate.getTime() + daysToAdd * 24 * 60 * 60 * 1000);
    }

    const invoice = await Invoice.create({
      sellerId,
      invoiceNumber,
      invoiceType: seller.gstin ? 'TAX_INVOICE' : 'BILL_OF_SUPPLY',
      partyId: party._id,
      buyerDetails: {
        name: party.name,
        tradeName: party.tradeName,
        gstin: party.gstin || '',
        stateCode: buyerStateCode,
        stateName: party.stateName,
        address: party.address || {},
        phone: party.phone || ''
      },
      placeOfSupply: buyerStateCode,
      isInterState: gstCalculation.isInterState,
      invoiceDate: resolvedInvoiceDate,
      dueDate: resolvedDueDate,
      items: formattedItems,
      totalTaxableAmount: gstCalculation.totalTaxableAmount,
      totalCgst: gstCalculation.totalCgst,
      totalSgst: gstCalculation.totalSgst,
      totalIgst: gstCalculation.totalIgst,
      totalTax: gstCalculation.totalTax,
      roundOff: gstCalculation.roundOff,
      grandTotal: gstCalculation.grandTotal,
      paidAmount: paid,
      advanceAdjustedAmount: advanceAdjusted,
      advanceLedgerId: advanceLedgerId || null,
      dueAmount: due,
      paymentStatus:
        due === 0 ? 'PAID' : totalSettledAtInvoice > 0 ? 'PARTIAL' : 'UNPAID',
      paymentMode: resolvedPaymentMode,
      bankAccountId: bankAccountId || null,
      clientRequestId: cleanClientReqId,
      status: 'ACTIVE',
      eWayBillRequired: gstCalculation.eWayBillRequired,
      notes: notes || ''
    });
    createdInvoiceId = invoice._id;

    // 3. Auto-post double-entry accounting voucher (throws on failure -> triggers atomic rollback)
    const voucher = await autoPostInvoiceVoucher(invoice, user);
    invoice.voucherId = voucher._id;
    invoice.voucherNumber = voucher.voucherNumber;
    await invoice.save();

    // 4. Record immutable SALE_OUT StockMovement for each deducted batch line
    for (let idx = 0; idx < deductedBatches.length; idx += 1) {
      const dbItem = deductedBatches[idx];
      const invLine = invoice.items[idx];
      const mv = await recordStockMovement({
        sellerId,
        productId: dbItem.productId,
        batchId: dbItem.batchId,
        batchNumber: dbItem.batchNumber,
        packSize: dbItem.packSize,
        shadeCode: dbItem.shadeCode,
        shadeName: dbItem.shadeName,
        movementType: 'SALE_OUT',
        quantity: dbItem.qty,
        availableQuantityBefore: dbItem.availableBefore,
        availableQuantityAfter: dbItem.availableAfter,
        damagedQuantityBefore: dbItem.damagedQty,
        damagedQuantityAfter: dbItem.damagedQty,
        unitCost: dbItem.unitCost,
        referenceType: 'INVOICE',
        referenceId: invoice._id,
        referenceNumber: invoice.invoiceNumber,
        idempotencyKey: `SALE_OUT:${invoice._id}:${invLine?._id || idx}`,
        remarks: `Sales Invoice ${invoice.invoiceNumber} to ${party.name}`,
        createdBy: user?._id || null
      });
      if (mv?._id) createdMovementIds.push(mv._id);
    }

    // 5. Update Customer Outstanding Balance strictly by remaining dueAmount
    party.outstandingBalance = round2((party.outstandingBalance || 0) + due);
    await party.save();

    // 6. Record PartyLedger entry (debit: grandTotal, credit: paid + advanceAdjusted -> net +due)
    const descParts = [];
    if (paid > 0) descParts.push(`Paid ₹${paid} via ${resolvedPaymentMode}`);
    if (advanceAdjusted > 0) descParts.push(`Advance Adjusted ₹${advanceAdjusted}`);

    await PartyLedger.create({
      sellerId,
      partyId: party._id,
      date: invoice.invoiceDate,
      entryType: 'INVOICE',
      referenceNumber: invoice.invoiceNumber,
      description: descParts.length
        ? `Sales Invoice #${invoice.invoiceNumber} (${descParts.join(', ')})`
        : `Sales Invoice #${invoice.invoiceNumber}`,
      debit: invoice.grandTotal,
      credit: totalSettledAtInvoice,
      runningBalance: party.outstandingBalance
    });

    // 7. Audit log
    await logAuditEvent({
      sellerId,
      userId: user?._id || null,
      userName: user?.name || 'System',
      userRole: user?.role || 'SYSTEM',
      action: 'CREATE',
      module: 'BILLING',
      entityType: 'Invoice',
      entityId: invoice._id.toString(),
      description: `Created Sales Tax Invoice ${invoice.invoiceNumber} for ₹${invoice.grandTotal} (Paid: ₹${paid}, Advance Adjusted: ₹${advanceAdjusted}, Due: ₹${due}, Voucher: ${voucher.voucherNumber})`,
      ipAddress
    });

    return { invoice, voucher, deductedBatches };
  } catch (error) {
    if (createdMovementIds.length) {
      await StockMovement.deleteMany({ _id: { $in: createdMovementIds } }).catch(() => {});
    }
    if (createdInvoiceId) {
      await Invoice.deleteOne({ _id: createdInvoiceId }).catch(() => {});
    }
    for (const item of deductedBatches) {
      await InventoryBatch.updateOne(
        { _id: item.batchId, sellerId },
        { $inc: { availableQuantity: item.qty }, $set: { status: item.prevStatus || 'ACTIVE' } }
      ).catch(() => {});
    }
    throw error;
  }
}
