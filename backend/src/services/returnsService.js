import mongoose from 'mongoose';
import { Invoice } from '../models/Invoice.js';
import { Purchase } from '../models/Purchase.js';
import { SalesReturn } from '../models/SalesReturn.js';
import { PurchaseReturn } from '../models/PurchaseReturn.js';
import { Party } from '../models/Party.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { InventoryBatch } from '../models/InventoryBatch.js';
import { AccountLedger } from '../models/AccountLedger.js';
import { VoucherEntry } from '../models/VoucherEntry.js';
import { ApiError } from '../utils/apiError.js';
import {
  seedDefaultChartOfAccounts,
  getOrCreatePartyLedger
} from './chartOfAccountsService.js';
import { postDoubleEntryVoucher } from './accountingEngine.js';
import { recordStockMovement } from './stockMovementService.js';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export const RETURN_REASON_CATEGORIES = [
  'DAMAGED',
  'DEFECTIVE',
  'WRONG_PRODUCT',
  'EXCESS_QUANTITY',
  'QUALITY_REJECTION',
  'OTHER'
];

export const SALES_RETURN_REASON_CATEGORIES = [
  'DAMAGED',
  'DEFECTIVE',
  'WRONG_PRODUCT',
  'EXCESS_QUANTITY',
  'OTHER'
];

export function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function getFiscalYearCode(dateValue = new Date()) {
  const d = new Date(dateValue);
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth();
  const startYr = month >= 3 ? year : year - 1;
  const endYr = startYr + 1;
  return `${String(startYr).slice(-2)}-${String(endYr).slice(-2)}`;
}

export function parseIstDateBound(raw, isEndOfDay = false) {
  if (!raw) return null;
  const str = String(raw).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const check = new Date(Date.UTC(year, month, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    if (isEndOfDay) {
      return new Date(Date.UTC(year, month, day + 1, 0, 0, 0, 0) - IST_OFFSET_MS - 1);
    }
    return new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - IST_OFFSET_MS);
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function parseReturnDate(raw) {
  if (!raw) return new Date();
  const str = String(raw).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const check = new Date(Date.UTC(year, month, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    return new Date(Date.UTC(year, month, day, 6, 30, 0, 0)); // 12:00 IST
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function buildLineKey(productId, packSize = '', batchNumber = '') {
  return `${String(productId)}::${String(packSize || '').trim().toUpperCase()}::${String(
    batchNumber || ''
  )
    .trim()
    .toUpperCase()}`;
}

/**
 * Generates next sequential Sales Return Number: SR/<FY>/0001
 */
export async function generateNextSalesReturnNumber(sellerId, returnDate = new Date()) {
  const fy = getFiscalYearCode(returnDate);
  const prefix = `SR/${fy}/`;
  const last = await SalesReturn.findOne({
    sellerId,
    returnNumber: { $regex: `^SR/${fy}/` }
  })
    .sort({ returnNumber: -1 })
    .select('returnNumber')
    .lean();

  let nextSeq = 1;
  if (last?.returnNumber) {
    const tail = Number(last.returnNumber.split('/').pop());
    if (!Number.isNaN(tail) && tail >= 1) {
      nextSeq = tail + 1;
    }
  }
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

/**
 * Generates next sequential Purchase Return Number: PR/<FY>/0001
 */
export async function generateNextPurchaseReturnNumber(sellerId, returnDate = new Date()) {
  const fy = getFiscalYearCode(returnDate);
  const prefix = `PR/${fy}/`;
  const last = await PurchaseReturn.findOne({
    sellerId,
    returnNumber: { $regex: `^PR/${fy}/` }
  })
    .sort({ returnNumber: -1 })
    .select('returnNumber')
    .lean();

  let nextSeq = 1;
  if (last?.returnNumber) {
    const tail = Number(last.returnNumber.split('/').pop());
    if (!Number.isNaN(tail) && tail >= 1) {
      nextSeq = tail + 1;
    }
  }
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

/**
 * Computes previously returned quantities (from POSTED SalesReturns only) for a given Invoice.
 */
export async function computeSalesReturnEligibility(sellerId, invoice) {
  const priorReturns = await SalesReturn.find({
    sellerId,
    invoiceId: invoice._id,
    status: { $ne: 'REVERSED' }
  }).lean();

  const returnedByItemId = new Map();
  const returnedByKey = new Map();

  for (const sr of priorReturns) {
    for (const item of sr.items || []) {
      const qty = Number(item.returnedQuantity) || 0;
      if (item.invoiceItemId) {
        const k = String(item.invoiceItemId);
        returnedByItemId.set(k, (returnedByItemId.get(k) || 0) + qty);
      } else {
        const key = buildLineKey(item.productId, item.packSize, item.batchNumber);
        returnedByKey.set(key, (returnedByKey.get(key) || 0) + qty);
      }
    }
  }

  let totalSoldQty = 0;
  let totalPreviouslyReturnedQty = 0;
  let totalRemainingReturnableQty = 0;

  const eligibleItems = (invoice.items || []).map((invItem) => {
    const itemIdKey = String(invItem._id);
    const fallbackKey = buildLineKey(invItem.productId, invItem.packSize, invItem.batchNumber);
    const previouslyReturned =
      (returnedByItemId.get(itemIdKey) || 0) + (returnedByKey.get(fallbackKey) || 0);
    const soldQuantity = Number(invItem.quantity) || 0;
    const remainingReturnableQuantity = Math.max(0, soldQuantity - previouslyReturned);

    totalSoldQty += soldQuantity;
    totalPreviouslyReturnedQty += previouslyReturned;
    totalRemainingReturnableQty += remainingReturnableQuantity;

    return {
      invoiceItemId: invItem._id,
      productId: invItem.productId,
      productName: invItem.productName,
      packSize: invItem.packSize,
      shadeCode: invItem.shadeCode || '',
      shadeName: invItem.shadeName || '',
      hsnCode: invItem.hsnCode || '3209',
      batchId: invItem.batchId || null,
      batchNumber: invItem.batchNumber || '',
      soldQuantity,
      previouslyReturnedQuantity: previouslyReturned,
      remainingReturnableQuantity,
      unitPrice: Number(invItem.unitPrice) || 0,
      discountPercent: Number(invItem.discountPercent) || 0,
      gstRate: Number(invItem.gstRate) || 0,
      cgstRate: Number(invItem.cgstRate) || 0,
      sgstRate: Number(invItem.sgstRate) || 0,
      igstRate: Number(invItem.igstRate) || 0
    };
  });

  return {
    invoiceId: invoice._id,
    invoiceNumber: invoice.invoiceNumber,
    invoiceDate: invoice.invoiceDate,
    partyId: invoice.partyId,
    customerName: invoice.buyerDetails?.name || '',
    customerPhone: invoice.buyerDetails?.phone || '',
    customerGstin: invoice.buyerDetails?.gstin || '',
    isInterState: Boolean(invoice.isInterState),
    grandTotal: Number(invoice.grandTotal) || 0,
    totalSoldQty,
    totalPreviouslyReturnedQty,
    totalRemainingReturnableQty,
    priorReturnCount: priorReturns.length,
    items: eligibleItems
  };
}

/**
 * Computes previously returned quantities (from POSTED PurchaseReturns only) AND live batch availableQuantity
 * for every item on a Purchase bill.
 */
export async function computePurchaseReturnEligibility(sellerId, purchase) {
  const priorReturns = await PurchaseReturn.find({
    sellerId,
    purchaseId: purchase._id,
    status: { $ne: 'REVERSED' }
  }).lean();

  const returnedByItemId = new Map();
  const returnedByKey = new Map();

  for (const pr of priorReturns) {
    for (const item of pr.items || []) {
      const qty = Number(item.quantity) || 0;
      if (item.purchaseItemId) {
        const k = String(item.purchaseItemId);
        returnedByItemId.set(k, (returnedByItemId.get(k) || 0) + qty);
      } else {
        const key = buildLineKey(item.productId, item.packSize, item.batchNumber);
        returnedByKey.set(key, (returnedByKey.get(key) || 0) + qty);
      }
    }
  }

  let totalPurchasedQty = 0;
  let totalPreviouslyReturnedQty = 0;
  let totalMaxReturnableQty = 0;

  const eligibleItems = [];
  for (const purItem of purchase.items || []) {
    const itemIdKey = String(purItem._id);
    const fallbackKey = buildLineKey(purItem.productId, purItem.packSize, purItem.batchNumber);
    const previouslyReturned =
      (returnedByItemId.get(itemIdKey) || 0) + (returnedByKey.get(fallbackKey) || 0);
    const purchasedQuantity = Number(purItem.quantity) || 0;
    const remainingFromPurchase = Math.max(0, purchasedQuantity - previouslyReturned);

    // Lookup live InventoryBatch (strict tenant isolation)
    const batch = await findSellerBatch(sellerId, {
      productId: purItem.productId,
      packSize: purItem.packSize,
      batchNumber: purItem.batchNumber
    });
    const batchAvailableQuantity = batch ? Number(batch.availableQuantity) || 0 : 0;
    const maxReturnableQuantity = Math.min(remainingFromPurchase, batchAvailableQuantity);

    totalPurchasedQty += purchasedQuantity;
    totalPreviouslyReturnedQty += previouslyReturned;
    totalMaxReturnableQty += maxReturnableQuantity;

    eligibleItems.push({
      purchaseItemId: purItem._id,
      productId: purItem.productId,
      productName: purItem.productName,
      packSize: purItem.packSize,
      batchId: batch?._id || null,
      batchNumber: purItem.batchNumber,
      purchasedQuantity,
      previouslyReturnedQuantity: previouslyReturned,
      remainingReturnableQuantity: remainingFromPurchase,
      batchAvailableQuantity,
      maxReturnableQuantity,
      unitPrice: Number(purItem.unitPrice) || 0,
      unitCost: batch ? Number(batch.unitCost || purItem.unitPrice) : Number(purItem.unitPrice) || 0,
      gstRate: Number(purItem.gstRate) || 0,
      isInterState: Number(purItem.igstAmount) > 0,
      cgstAmountOriginal: Number(purItem.cgstAmount) || 0,
      sgstAmountOriginal: Number(purItem.sgstAmount) || 0,
      igstAmountOriginal: Number(purItem.igstAmount) || 0
    });
  }

  const isInterState = (purchase.items || []).some((i) => Number(i.igstAmount) > 0);

  return {
    purchaseId: purchase._id,
    purchaseNumber: purchase.purchaseNumber,
    supplierInvoiceNumber: purchase.supplierInvoiceNumber || '',
    purchaseDate: purchase.purchaseDate,
    supplierId: purchase.supplierId,
    supplierName: purchase.supplierName || '',
    isInterState,
    grandTotal: Number(purchase.grandTotal) || 0,
    totalPurchasedQty,
    totalPreviouslyReturnedQty,
    totalMaxReturnableQty,
    priorReturnCount: priorReturns.length,
    items: eligibleItems
  };
}

/**
 * Tenant-scoped InventoryBatch resolver.
 */
export async function findSellerBatch(sellerId, { batchId, productId, packSize, batchNumber }) {
  if (batchId && mongoose.Types.ObjectId.isValid(batchId)) {
    const byId = await InventoryBatch.findOne({ _id: batchId, sellerId });
    if (byId) return byId;
  }

  if (productId && batchNumber) {
    const exact = await InventoryBatch.findOne({
      sellerId,
      productId,
      batchNumber: String(batchNumber).trim().toUpperCase(),
      ...(packSize ? { packSize } : {})
    });
    if (exact) return exact;

    const byProductAndBatch = await InventoryBatch.findOne({
      sellerId,
      productId,
      batchNumber: String(batchNumber).trim().toUpperCase()
    });
    if (byProductAndBatch) return byProductAndBatch;
  }

  return null;
}

/**
 * Applies physical goods restock for a SalesReturn (only when goodsAccepted === true).
 * - SELLABLE -> increments batch.availableQuantity (+ sets ACTIVE)
 * - DAMAGED  -> increments batch.damagedQuantity (keeps availableQuantity untouched!)
 */
export async function applySalesReturnInventory(sellerId, salesReturn, userId = null) {
  if (salesReturn.inventoryRestocked) {
    return;
  }

  for (const item of salesReturn.items) {
    const qty = Number(item.returnedQuantity) || 0;
    if (qty <= 0) continue;

    const condition = item.stockCondition || salesReturn.stockCondition || 'SELLABLE';
    const batch = await findSellerBatch(sellerId, {
      batchId: item.batchId,
      productId: item.productId,
      packSize: item.packSize,
      batchNumber: item.batchNumber
    });

    if (batch) {
      const beforeAvail = Number(batch.availableQuantity) || 0;
      const beforeDamaged = Number(batch.damagedQuantity) || 0;

      if (condition === 'DAMAGED') {
        batch.damagedQuantity = round2(beforeDamaged + qty);
      } else {
        batch.availableQuantity = round2(beforeAvail + qty);
        if (batch.availableQuantity > (batch.quantity || 0)) {
          batch.quantity = batch.availableQuantity;
        }
        batch.status = 'ACTIVE';
      }
      item.batchId = batch._id;
      item.unitCost = Number(batch.unitCost || batch.costPrice || item.unitCost || 0);
      item.inventoryAdjustedQty = qty;
      await batch.save();

      await recordStockMovement({
        sellerId,
        productId: batch.productId,
        batchId: batch._id,
        batchNumber: batch.batchNumber,
        packSize: batch.packSize,
        shadeCode: item.shadeCode || batch.shadeCode || '',
        shadeName: item.shadeName || batch.shadeName || '',
        movementType: condition === 'DAMAGED' ? 'DAMAGE_IN' : 'SALES_RETURN_IN',
        quantity: qty,
        availableQuantityBefore: beforeAvail,
        availableQuantityAfter: Number(batch.availableQuantity) || 0,
        damagedQuantityBefore: beforeDamaged,
        damagedQuantityAfter: Number(batch.damagedQuantity) || 0,
        unitCost: Number(batch.unitCost || item.unitCost || 0),
        referenceType: 'SALES_RETURN',
        referenceId: salesReturn._id,
        referenceNumber: salesReturn.returnNumber,
        idempotencyKey: `SALES_RETURN:${salesReturn._id}:${item._id || item.productId}`,
        remarks: `Sales return ${salesReturn.returnNumber} (${condition}) — ${salesReturn.reason || ''}`,
        createdBy: userId || salesReturn.createdBy || null
      });
    } else if (item.productId) {
      // Create a controlled return batch if the original batch record no longer exists
      const newBatch = await InventoryBatch.create({
        sellerId,
        productId: item.productId,
        packSize: item.packSize || '1L',
        shadeCode: item.shadeCode || '',
        shadeName: item.shadeName || '',
        batchNumber: (item.batchNumber || `RET-${Date.now().toString().slice(-4)}`).toUpperCase(),
        quantity: condition === 'DAMAGED' ? 0 : qty,
        availableQuantity: condition === 'DAMAGED' ? 0 : qty,
        damagedQuantity: condition === 'DAMAGED' ? qty : 0,
        unitCost: Number(item.unitCost || item.unitPrice || 0),
        status: condition === 'DAMAGED' ? 'DEPLETED' : 'ACTIVE'
      });
      item.batchId = newBatch._id;
      item.inventoryAdjustedQty = qty;

      await recordStockMovement({
        sellerId,
        productId: newBatch.productId,
        batchId: newBatch._id,
        batchNumber: newBatch.batchNumber,
        packSize: newBatch.packSize,
        shadeCode: newBatch.shadeCode || '',
        shadeName: newBatch.shadeName || '',
        movementType: condition === 'DAMAGED' ? 'DAMAGE_IN' : 'SALES_RETURN_IN',
        quantity: qty,
        availableQuantityBefore: 0,
        availableQuantityAfter: Number(newBatch.availableQuantity) || 0,
        damagedQuantityBefore: 0,
        damagedQuantityAfter: Number(newBatch.damagedQuantity) || 0,
        unitCost: Number(newBatch.unitCost || 0),
        referenceType: 'SALES_RETURN',
        referenceId: salesReturn._id,
        referenceNumber: salesReturn.returnNumber,
        idempotencyKey: `SALES_RETURN:${salesReturn._id}:${item._id || item.productId}`,
        remarks: `Sales return ${salesReturn.returnNumber} (${condition}, return batch created)`,
        createdBy: userId || salesReturn.createdBy || null
      });
    }
  }

  salesReturn.goodsAccepted = true;
  salesReturn.goodsAcceptedAt = new Date();
  salesReturn.inventoryRestocked = true;
}

/**
 * Posts balanced CREDIT_NOTE double-entry voucher for a SalesReturn.
 *   DR Sales Account           = subTotal
 *   DR Output CGST             = cgstAmount   (if intra-state)
 *   DR Output SGST             = sgstAmount   (if intra-state)
 *   DR Output IGST             = igstAmount   (if inter-state)
 *   DR/CR Round Off Account    = |roundOff|   (if non-zero)
 *   CR Customer Party Ledger   = grandTotal
 */
export async function postSalesReturnCreditNoteVoucher({ salesReturn, party, invoice, user }) {
  const sellerId = salesReturn.sellerId;
  await seedDefaultChartOfAccounts(sellerId);

  const customerLedger = await getOrCreatePartyLedger(sellerId, party);
  const salesLedger = await AccountLedger.findOne({ sellerId, name: 'Sales Account' });
  const outputCgstLedger = await AccountLedger.findOne({ sellerId, name: 'Output CGST' });
  const outputSgstLedger = await AccountLedger.findOne({ sellerId, name: 'Output SGST' });
  const outputIgstLedger = await AccountLedger.findOne({ sellerId, name: 'Output IGST' });
  const roundOffLedger = await AccountLedger.findOne({
    sellerId,
    name: { $in: ['Round Off Account', 'Round Off'] }
  });

  if (!customerLedger || !salesLedger) {
    throw ApiError.internal('Required accounting ledgers (Customer / Sales Account) are missing.');
  }

  const entries = [
    {
      ledgerId: customerLedger._id,
      entryType: 'CR',
      amount: round2(salesReturn.grandTotal),
      partyId: party._id,
      narration: `Credit Note ${salesReturn.returnNumber} against Invoice ${invoice.invoiceNumber}`
    },
    {
      ledgerId: salesLedger._id,
      entryType: 'DR',
      amount: round2(salesReturn.subTotal),
      narration: `Sales return taxable reversal on ${salesReturn.returnNumber}`
    }
  ];

  if (salesReturn.cgstAmount > 0 && outputCgstLedger) {
    entries.push({
      ledgerId: outputCgstLedger._id,
      entryType: 'DR',
      amount: round2(salesReturn.cgstAmount),
      narration: `Output CGST reversal on ${salesReturn.returnNumber}`
    });
  }
  if (salesReturn.sgstAmount > 0 && outputSgstLedger) {
    entries.push({
      ledgerId: outputSgstLedger._id,
      entryType: 'DR',
      amount: round2(salesReturn.sgstAmount),
      narration: `Output SGST reversal on ${salesReturn.returnNumber}`
    });
  }
  if (salesReturn.igstAmount > 0 && outputIgstLedger) {
    entries.push({
      ledgerId: outputIgstLedger._id,
      entryType: 'DR',
      amount: round2(salesReturn.igstAmount),
      narration: `Output IGST reversal on ${salesReturn.returnNumber}`
    });
  }

  if (salesReturn.roundOff && Math.abs(salesReturn.roundOff) > 0 && roundOffLedger) {
    entries.push({
      ledgerId: roundOffLedger._id,
      entryType: salesReturn.roundOff > 0 ? 'DR' : 'CR',
      amount: round2(Math.abs(salesReturn.roundOff)),
      narration: `Round off adjustment on ${salesReturn.returnNumber}`
    });
  }

  const fiscalYear = getFiscalYearCode(salesReturn.returnDate);
  return postDoubleEntryVoucher({
    sellerId,
    branchId: salesReturn.branchId || null,
    voucherType: 'CREDIT_NOTE',
    voucherDate: salesReturn.returnDate,
    referenceNumber: salesReturn.returnNumber,
    narration: `Credit Note for Sales Return ${salesReturn.returnNumber} (Ref Inv: ${invoice.invoiceNumber})`,
    entries,
    sourceEntity: { entityType: 'SalesReturn', entityId: salesReturn._id },
    createdBy: user?._id || null,
    fiscalYear
  });
}

/**
 * Posts balanced DEBIT_NOTE double-entry voucher for a PurchaseReturn.
 *   DR Supplier Party Ledger   = totalAmount
 *   CR Purchase Account        = taxableAmount
 *   CR Input CGST              = cgstAmount   (if intra-state)
 *   CR Input SGST              = sgstAmount   (if intra-state)
 *   CR Input IGST              = igstAmount   (if inter-state)
 *   CR/DR Round Off Account    = |roundOff|   (if non-zero)
 */
export async function postPurchaseReturnDebitNoteVoucher({ purchaseReturn, supplier, purchase, user }) {
  const sellerId = purchaseReturn.sellerId;
  await seedDefaultChartOfAccounts(sellerId);

  const supplierLedger = await getOrCreatePartyLedger(sellerId, supplier);
  const purchaseLedger = await AccountLedger.findOne({ sellerId, name: 'Purchase Account' });
  const inputCgstLedger = await AccountLedger.findOne({ sellerId, name: 'Input CGST' });
  const inputSgstLedger = await AccountLedger.findOne({ sellerId, name: 'Input SGST' });
  const inputIgstLedger = await AccountLedger.findOne({ sellerId, name: 'Input IGST' });
  const roundOffLedger = await AccountLedger.findOne({
    sellerId,
    name: { $in: ['Round Off Account', 'Round Off'] }
  });

  if (!supplierLedger || !purchaseLedger) {
    throw ApiError.internal('Required accounting ledgers (Supplier / Purchase Account) are missing.');
  }

  const entries = [
    {
      ledgerId: supplierLedger._id,
      entryType: 'DR',
      amount: round2(purchaseReturn.totalAmount),
      partyId: supplier._id,
      narration: `Debit Note ${purchaseReturn.returnNumber} against Purchase ${purchase.purchaseNumber}`
    },
    {
      ledgerId: purchaseLedger._id,
      entryType: 'CR',
      amount: round2(purchaseReturn.taxableAmount),
      narration: `Purchase return taxable reversal on ${purchaseReturn.returnNumber}`
    }
  ];

  if (purchaseReturn.cgstAmount > 0 && inputCgstLedger) {
    entries.push({
      ledgerId: inputCgstLedger._id,
      entryType: 'CR',
      amount: round2(purchaseReturn.cgstAmount),
      narration: `Input CGST reversal on ${purchaseReturn.returnNumber}`
    });
  }
  if (purchaseReturn.sgstAmount > 0 && inputSgstLedger) {
    entries.push({
      ledgerId: inputSgstLedger._id,
      entryType: 'CR',
      amount: round2(purchaseReturn.sgstAmount),
      narration: `Input SGST reversal on ${purchaseReturn.returnNumber}`
    });
  }
  if (purchaseReturn.igstAmount > 0 && inputIgstLedger) {
    entries.push({
      ledgerId: inputIgstLedger._id,
      entryType: 'CR',
      amount: round2(purchaseReturn.igstAmount),
      narration: `Input IGST reversal on ${purchaseReturn.returnNumber}`
    });
  }

  if (purchaseReturn.roundOff && Math.abs(purchaseReturn.roundOff) > 0 && roundOffLedger) {
    entries.push({
      ledgerId: roundOffLedger._id,
      entryType: purchaseReturn.roundOff > 0 ? 'CR' : 'DR',
      amount: round2(Math.abs(purchaseReturn.roundOff)),
      narration: `Round off adjustment on ${purchaseReturn.returnNumber}`
    });
  }

  const fiscalYear = getFiscalYearCode(purchaseReturn.returnDate);
  return postDoubleEntryVoucher({
    sellerId,
    branchId: purchaseReturn.branchId || null,
    voucherType: 'DEBIT_NOTE',
    voucherDate: purchaseReturn.returnDate,
    referenceNumber: purchaseReturn.returnNumber,
    narration: `Debit Note for Purchase Return ${purchaseReturn.returnNumber} (Ref Pur: ${purchase.purchaseNumber})`,
    entries,
    sourceEntity: { entityType: 'PurchaseReturn', entityId: purchaseReturn._id },
    createdBy: user?._id || null,
    fiscalYear
  });
}

/**
 * Posts an exact DR <-> CR reversal JOURNAL voucher for any posted Credit Note or Debit Note voucher.
 */
export async function postReturnReversalVoucher({
  sellerId,
  branchId = null,
  originalVoucherId,
  referenceNumber,
  narration,
  sourceEntity,
  user
}) {
  const originalEntries = await VoucherEntry.find({
    sellerId,
    voucherId: originalVoucherId
  }).lean();

  if (!originalEntries.length) {
    throw ApiError.internal('Original return accounting voucher entries not found for reversal.');
  }

  const reversedEntries = originalEntries.map((entry) => ({
    ledgerId: entry.ledgerId,
    entryType: entry.entryType === 'DR' ? 'CR' : 'DR',
    amount: round2(entry.amount),
    partyId: entry.partyId || null,
    narration
  }));

  const reversalDate = new Date();
  return postDoubleEntryVoucher({
    sellerId,
    branchId,
    voucherType: 'JOURNAL',
    voucherDate: reversalDate,
    referenceNumber,
    narration,
    entries: reversedEntries,
    sourceEntity,
    createdBy: user?._id || null,
    fiscalYear: getFiscalYearCode(reversalDate)
  });
}
