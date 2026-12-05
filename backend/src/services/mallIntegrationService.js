import { Party } from '../models/Party.js';
import { Seller } from '../models/Seller.js';
import { Product } from '../models/Product.js';
import { Invoice } from '../models/Invoice.js';
import { Purchase } from '../models/Purchase.js';
import { SalesOrder } from '../models/SalesOrder.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { ExternalOrder } from '../models/ExternalOrder.js';
import { Voucher } from '../models/Voucher.js';
import { VoucherEntry } from '../models/VoucherEntry.js';
import { AccountLedger } from '../models/AccountLedger.js';
import { BankAccount } from '../models/BankAccount.js';
import { SELLER_TYPES } from '../constants/roles.js';
import { calculateGST } from './gstEngine.js';
import { ensureMallPaymentClearingLedgers } from './chartOfAccountsService.js';
import {
  postDoubleEntryVoucher,
  resolveSettlementAccountLedger
} from './accountingEngine.js';
import { createInvoiceForSeller } from './invoiceService.js';
import { createPurchaseForSeller } from './purchaseService.js';
import { ApiError } from '../utils/apiError.js';
import { logAuditEvent } from '../utils/auditLogger.js';

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function getCurrentFiscalYear(date = new Date()) {
  const d = new Date(date);
  const ist = new Date(d.getTime() + 5.5 * 60 * 60 * 1000);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth();
  const start = month >= 3 ? year : year - 1;
  return `${String(start).slice(-2)}-${String(start + 1).slice(-2)}`;
}

async function generateNextMallSalesOrderNumber(companySellerId, fy) {
  const prefix = `SO/MALL/${fy}/`;
  const last = await SalesOrder.findOne({
    sellerId: companySellerId,
    orderNumber: { $regex: `^SO/MALL/${fy}/` }
  })
    .sort({ orderNumber: -1 })
    .select('orderNumber')
    .lean();

  let seq = 1;
  if (last?.orderNumber) {
    const tail = Number(last.orderNumber.split('/').pop());
    if (!Number.isNaN(tail) && tail >= 1) seq = tail + 1;
  }
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

async function generateNextMallPurchaseOrderNumber(dealerSellerId, fy) {
  const prefix = `PO/MALL/${fy}/`;
  const last = await PurchaseOrder.findOne({
    sellerId: dealerSellerId,
    poNumber: { $regex: `^PO/MALL/${fy}/` }
  })
    .sort({ poNumber: -1 })
    .select('poNumber')
    .lean();

  let seq = 1;
  if (last?.poNumber) {
    const tail = Number(last.poNumber.split('/').pop());
    if (!Number.isNaN(tail) && tail >= 1) seq = tail + 1;
  }
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

/**
 * Resolves (or provisions) the tenant-local Party inside Company books representing the verified Dealer Seller.
 * Uses strictly verified internal Seller documents (never trusts payload partyId/sellerId).
 */
export async function resolveOrCreateCompanyDealerParty(companySellerId, dealerSeller) {
  let party = await Party.findOne({
    sellerId: companySellerId,
    linkedSellerId: dealerSeller._id
  });
  if (party) return party;

  if (dealerSeller.gstin) {
    party = await Party.findOne({
      sellerId: companySellerId,
      gstin: String(dealerSeller.gstin).trim().toUpperCase(),
      partyType: { $in: ['DEALER', 'CUSTOMER'] }
    });
    if (party) {
      party.linkedSellerId = dealerSeller._id;
      await party.save();
      return party;
    }
  }

  return Party.create({
    sellerId: companySellerId,
    linkedSellerId: dealerSeller._id,
    name: dealerSeller.businessName,
    tradeName: dealerSeller.tradeName || '',
    partyType: 'DEALER',
    gstin: dealerSeller.gstin || '',
    stateCode: dealerSeller.stateCode || '27',
    stateName: dealerSeller.stateName || 'Maharashtra',
    phone: dealerSeller.contact?.phone || '',
    email: dealerSeller.contact?.email || '',
    address: {
      street: dealerSeller.address?.street || '',
      city: dealerSeller.address?.city || '',
      state: dealerSeller.address?.state || dealerSeller.stateName || '',
      pincode: dealerSeller.address?.pincode || ''
    },
    status: 'ACTIVE'
  });
}

/**
 * Resolves (or provisions) the tenant-local Supplier Party inside Dealer books representing the verified Company Seller.
 * Uses strictly verified internal Seller documents (never trusts payload partyId/sellerId).
 */
export async function resolveOrCreateDealerCompanyParty(dealerSellerId, companySeller) {
  let party = await Party.findOne({
    sellerId: dealerSellerId,
    linkedSellerId: companySeller._id
  });
  if (party) return party;

  if (companySeller.gstin) {
    party = await Party.findOne({
      sellerId: dealerSellerId,
      gstin: String(companySeller.gstin).trim().toUpperCase(),
      partyType: 'SUPPLIER'
    });
    if (party) {
      party.linkedSellerId = companySeller._id;
      await party.save();
      return party;
    }
  }

  return Party.create({
    sellerId: dealerSellerId,
    linkedSellerId: companySeller._id,
    name: companySeller.businessName,
    tradeName: companySeller.tradeName || '',
    partyType: 'SUPPLIER',
    gstin: companySeller.gstin || '',
    stateCode: companySeller.stateCode || '27',
    stateName: companySeller.stateName || 'Maharashtra',
    phone: companySeller.contact?.phone || '',
    email: companySeller.contact?.email || '',
    address: {
      street: companySeller.address?.street || '',
      city: companySeller.address?.city || '',
      state: companySeller.address?.state || companySeller.stateName || '',
      pincode: companySeller.address?.pincode || ''
    },
    status: 'ACTIVE'
  });
}

/**
 * PHASE 2 WORKFLOW A — ORDER_ACCEPTED
 * Creates (or idempotently updates) ExternalOrder + Company SalesOrder + Dealer PurchaseOrder.
 * Strictly ZERO invoices, purchases, accounting vouchers, or stock movements.
 */
export async function processOrderAcceptedEvent({
  eventLog,
  payload,
  companySeller,
  dealerSeller,
  resolvedItems,
  sourceIp = ''
}) {
  const order = payload.order;
  const externalOrderId = String(order.externalOrderId).trim();
  const externalOrderNumber = String(order.externalOrderNumber || externalOrderId).trim();
  const orderDate = order.orderDate ? new Date(order.orderDate) : new Date();
  const fy = getCurrentFiscalYear(orderDate);

  if (!Array.isArray(resolvedItems) || resolvedItems.length === 0) {
    throw ApiError.badRequest('ORDER_ACCEPTED payload must include at least one valid line item.');
  }

  // Recompute GST strictly from verified Seller stateCodes & internal Product gstRate
  const gstResult = calculateGST({
    sellerStateCode: companySeller.stateCode || '27',
    buyerStateCode: dealerSeller.stateCode || '27',
    items: resolvedItems.map((ri) => ({
      ...ri,
      quantity: Number(ri.quantity),
      unitPrice: Number(ri.unitPrice),
      discountPercent: Number(ri.discountPercent || 0),
      gstRate: Number(ri.gstRate ?? 18)
    }))
  });

  const payloadGrandTotal =
    order.totals && order.totals.grandTotal !== undefined
      ? round2(order.totals.grandTotal)
      : gstResult.grandTotal;
  const variance = round2(payloadGrandTotal - gstResult.grandTotal);
  const isGstMatched = Math.abs(variance) <= 1.0;

  // Check if ExternalOrder already exists
  const existingOrder = await ExternalOrder.findOne({
    sourceSystem: eventLog.sourceSystem,
    externalOrderId
  });

  if (existingOrder) {
    // Enforce strict tenant ownership match
    if (
      String(existingOrder.companySellerId) !== String(companySeller._id) ||
      String(existingOrder.dealerSellerId) !== String(dealerSeller._id)
    ) {
      throw ApiError.conflict(
        `External order ${externalOrderId} is already bound to a different Company/Dealer tenant pair.`
      );
    }

    // Disallow backward state transitions after cancel/refund/dispatch/delivery/settlement
    const blockedStatuses = ['CANCELLED', 'REFUNDED', 'DISPATCHED', 'DELIVERED', 'SETTLED'];
    if (blockedStatuses.includes(existingOrder.status)) {
      throw ApiError.conflict(
        `Cannot apply ORDER_ACCEPTED to external order ${externalOrderId} in terminal/advanced status "${existingOrder.status}".`
      );
    }

    // Already staged with SalesOrder & PurchaseOrder -> idempotent update of metadata only
    if (existingOrder.salesOrderId && existingOrder.purchaseOrderId) {
      existingOrder.lastEventId = eventLog.eventId;
      existingOrder.lastEventAt = new Date();
      await existingOrder.save();

      return {
        externalOrder: existingOrder,
        salesOrderId: existingOrder.salesOrderId,
        purchaseOrderId: existingOrder.purchaseOrderId,
        alreadyStaged: true,
        message: `ExternalOrder ${externalOrderId} already staged (SalesOrder & PurchaseOrder preserved idempotently).`
      };
    }
  }

  // Resolve tenant-local Counterparty Party records
  const [companyParty, dealerSupplierParty] = await Promise.all([
    resolveOrCreateCompanyDealerParty(companySeller._id, dealerSeller),
    resolveOrCreateDealerCompanyParty(dealerSeller._id, companySeller)
  ]);

  const stagedItems = gstResult.items.map((it) => ({
    externalLineId: it.externalLineId || '',
    externalProductId: it.externalProductId,
    skuCode: it.skuCode || '',
    productName: it.companyProductName || it.productName,
    packSize: it.companyPackSize || it.packSize,
    shadeCode: it.companyShadeCode || it.shadeCode || '',
    shadeName: it.companyShadeName || it.shadeName || '',
    hsnCode: it.hsnCode || '3209',
    companyProductId: it.companyProductId,
    dealerProductId: it.dealerProductId,
    quantity: it.quantity,
    unitPrice: it.unitPrice,
    discountPercent: it.discountPercent,
    gstRate: it.gstRate,
    taxableAmount: it.taxableAmount,
    cgstAmount: it.cgstAmount,
    sgstAmount: it.sgstAmount,
    igstAmount: it.igstAmount,
    lineTotal: it.totalAmount
  }));

  const targetStatus = isGstMatched ? 'ACCEPTED' : 'DISCREPANCY_HOLD';

  let createdExternalOrderId = null;
  let createdSalesOrderId = null;
  let createdPurchaseOrderId = null;

  try {
    const extOrder =
      existingOrder ||
      (await ExternalOrder.create({
        sourceSystem: eventLog.sourceSystem,
        channel: 'COMPANY_TO_DEALER',
        externalOrderId,
        externalOrderNumber,
        orderDate,
        companySellerId: companySeller._id,
        dealerSellerId: dealerSeller._id,
        companyPartyId: companyParty._id,
        dealerSupplierPartyId: dealerSupplierParty._id,
        items: stagedItems,
        totals: {
          currency: String(order.totals?.currency || 'INR').toUpperCase(),
          taxableTotal: gstResult.totalTaxableAmount,
          cgstTotal: gstResult.totalCgst,
          sgstTotal: gstResult.totalSgst,
          igstTotal: gstResult.totalIgst,
          roundOff: gstResult.roundOff,
          grandTotal: gstResult.grandTotal
        },
        gstVerification: {
          isMatched: isGstMatched,
          computedGrandTotal: gstResult.grandTotal,
          variance,
          notes: isGstMatched
            ? 'Verified against PaintERP GST engine'
            : `Payload grandTotal (₹${payloadGrandTotal}) differs from PaintERP GST engine (₹${gstResult.grandTotal}) by ₹${variance}`
        },
        status: targetStatus,
        lastEventId: eventLog.eventId,
        lastEventAt: new Date()
      }));

    if (!existingOrder) createdExternalOrderId = extOrder._id;

    // 1. Company-side SalesOrder (strictly inside MANUFACTURER tenant)
    let salesOrder = await SalesOrder.findOne({
      sellerId: companySeller._id,
      sourceSystem: eventLog.sourceSystem,
      externalOrderId
    });
    if (!salesOrder) {
      const soNumber = await generateNextMallSalesOrderNumber(companySeller._id, fy);
      salesOrder = await SalesOrder.create({
        sellerId: companySeller._id,
        orderNumber: soNumber,
        partyId: companyParty._id,
        customerDetails: {
          name: companyParty.name,
          tradeName: companyParty.tradeName || '',
          gstin: companyParty.gstin || '',
          phone: companyParty.phone || '',
          address: companyParty.address || {}
        },
        orderDate,
        items: gstResult.items.map((it) => ({
          productId: it.companyProductId,
          productName: it.companyProductName || it.productName,
          packSize: it.companyPackSize || it.packSize,
          shadeCode: it.companyShadeCode || it.shadeCode || '',
          shadeName: it.companyShadeName || it.shadeName || '',
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          discountPercent: it.discountPercent,
          discountAmount: it.discountAmount,
          taxableAmount: it.taxableAmount,
          gstRate: it.gstRate,
          totalAmount: it.totalAmount
        })),
        totalTaxableAmount: gstResult.totalTaxableAmount,
        totalTax: gstResult.totalTax,
        grandTotal: gstResult.grandTotal,
        advancePaid: 0,
        status: 'CONFIRMED',
        sourceSystem: eventLog.sourceSystem,
        externalOrderId,
        externalOrderRef: extOrder._id,
        notes: `Mall Ordering App Order ${externalOrderNumber} (${externalOrderId})`
      });
      createdSalesOrderId = salesOrder._id;
    }

    // 2. Dealer-side PurchaseOrder (strictly inside DEALER tenant)
    let purchaseOrder = await PurchaseOrder.findOne({
      sellerId: dealerSeller._id,
      sourceSystem: eventLog.sourceSystem,
      externalOrderId
    });
    if (!purchaseOrder) {
      const poNumber = await generateNextMallPurchaseOrderNumber(dealerSeller._id, fy);
      purchaseOrder = await PurchaseOrder.create({
        sellerId: dealerSeller._id,
        poNumber,
        supplierId: dealerSupplierParty._id,
        supplierName: dealerSupplierParty.name,
        orderDate,
        status: 'CONFIRMED',
        items: gstResult.items.map((it) => ({
          productId: it.dealerProductId,
          productName: it.dealerProductName || it.productName,
          packSize: it.dealerPackSize || it.packSize,
          shadeCode: it.dealerShadeCode || it.shadeCode || '',
          shadeName: it.dealerShadeName || it.shadeName || '',
          quantity: it.quantity,
          receivedQuantity: 0,
          unitPrice: it.unitPrice,
          taxableAmount: it.taxableAmount,
          gstRate: it.gstRate,
          cgstAmount: it.cgstAmount,
          sgstAmount: it.sgstAmount,
          igstAmount: it.igstAmount,
          totalAmount: it.totalAmount
        })),
        subtotal: gstResult.totalTaxableAmount,
        totalTax: gstResult.totalTax,
        grandTotal: gstResult.grandTotal,
        sourceSystem: eventLog.sourceSystem,
        externalOrderId,
        externalOrderRef: extOrder._id,
        remarks: `Mall Ordering App Order ${externalOrderNumber} (${externalOrderId})`
      });
      createdPurchaseOrderId = purchaseOrder._id;
    }

    extOrder.salesOrderId = salesOrder._id;
    extOrder.purchaseOrderId = purchaseOrder._id;
    extOrder.lastEventId = eventLog.eventId;
    extOrder.lastEventAt = new Date();
    await extOrder.save();

    // Audit logs in both Company & Dealer tenants (Distributor untouched)
    await Promise.all([
      logAuditEvent({
        sellerId: companySeller._id,
        userName: 'Mall Integration Webhook',
        userRole: 'SYSTEM',
        action: 'CREATE',
        module: 'INTEGRATIONS',
        entityType: 'SalesOrder',
        entityId: salesOrder._id.toString(),
        description: `Staged Company SalesOrder ${salesOrder.orderNumber} from Mall Order ${externalOrderId} (₹${gstResult.grandTotal}, status=${targetStatus})`,
        ipAddress: sourceIp
      }),
      logAuditEvent({
        sellerId: dealerSeller._id,
        userName: 'Mall Integration Webhook',
        userRole: 'SYSTEM',
        action: 'CREATE',
        module: 'INTEGRATIONS',
        entityType: 'PurchaseOrder',
        entityId: purchaseOrder._id.toString(),
        description: `Staged Dealer PurchaseOrder ${purchaseOrder.poNumber} from Mall Order ${externalOrderId} (₹${gstResult.grandTotal})`,
        ipAddress: sourceIp
      })
    ]);

    return {
      externalOrder: extOrder,
      salesOrderId: salesOrder._id,
      salesOrderNumber: salesOrder.orderNumber,
      purchaseOrderId: purchaseOrder._id,
      purchaseOrderNumber: purchaseOrder.poNumber,
      alreadyStaged: false,
      message: isGstMatched
        ? `Staged Company SalesOrder ${salesOrder.orderNumber} and Dealer PurchaseOrder ${purchaseOrder.poNumber}.`
        : `Staged orders under DISCREPANCY_HOLD due to GST variance of ₹${variance}.`
    };
  } catch (error) {
    // Compensating rollback for standalone MongoDB safety
    if (createdPurchaseOrderId) {
      await PurchaseOrder.deleteOne({ _id: createdPurchaseOrderId }).catch(() => {});
    }
    if (createdSalesOrderId) {
      await SalesOrder.deleteOne({ _id: createdSalesOrderId }).catch(() => {});
    }
    if (createdExternalOrderId) {
      await ExternalOrder.deleteOne({ _id: createdExternalOrderId }).catch(() => {});
    }
    throw error;
  }
}

/**
 * PHASE 2 WORKFLOW B — PAYMENT_CAPTURED
 * Stores verified gateway capture evidence on ExternalOrder and posts ONE balanced Company-side
 * pre-invoice advance JOURNAL voucher:
 *   DR Payment Gateway Clearing A/c (Current Assets)       = capturedAmount
 *   CR Advance from Customers        (Current Liabilities)  = capturedAmount
 *
 * Strictly guarantees:
 *  - Company BankAccount & Bank/Cash ledgers are NEVER touched (settlement is separate).
 *  - Sales Account, Output GST, and normal Dealer Receivable are NEVER credited before invoice.
 *  - Dealer-side payment accounting is NEVER assumed/posted from Mall webhook alone.
 *  - Distributor tenant is completely untouched.
 */
export async function processPaymentCapturedEvent({
  eventLog,
  payload,
  companySeller,
  dealerSeller,
  sourceIp = ''
}) {
  const order = payload.order;
  const payment = payload.payment && typeof payload.payment === 'object' ? payload.payment : null;
  const externalOrderId = String(order.externalOrderId).trim();

  if (!payment) {
    throw ApiError.badRequest('PAYMENT_CAPTURED payload must include a payment object.');
  }

  const paymentStatus = String(payment.paymentStatus || '').trim().toUpperCase();
  const gatewayPaymentId = String(payment.gatewayPaymentId || '').trim();
  const currency = String(payment.currency || order.totals?.currency || 'INR')
    .trim()
    .toUpperCase();
  const capturedAmount = round2(payment.capturedAmount ?? payment.paidAmount ?? 0);

  if (paymentStatus !== 'CAPTURED') {
    throw ApiError.badRequest(
      `PAYMENT_CAPTURED requires payment.paymentStatus === 'CAPTURED' (received '${paymentStatus}').`
    );
  }
  if (!gatewayPaymentId) {
    throw ApiError.badRequest('PAYMENT_CAPTURED requires a non-empty payment.gatewayPaymentId.');
  }
  if (currency !== 'INR') {
    throw ApiError.badRequest(`Unsupported currency "${currency}". Only INR is supported.`);
  }
  if (!Number.isFinite(capturedAmount) || capturedAmount <= 0) {
    throw ApiError.badRequest('PAYMENT_CAPTURED requires a positive capturedAmount.');
  }

  const externalOrder = await ExternalOrder.findOne({
    sourceSystem: eventLog.sourceSystem,
    externalOrderId
  });

  if (!externalOrder) {
    throw ApiError.notFound(
      `Staged ExternalOrder "${externalOrderId}" not found. ORDER_ACCEPTED must be processed before PAYMENT_CAPTURED.`
    );
  }

  if (
    String(externalOrder.companySellerId) !== String(companySeller._id) ||
    String(externalOrder.dealerSellerId) !== String(dealerSeller._id)
  ) {
    throw ApiError.conflict(
      `ExternalOrder ${externalOrderId} does not belong to the mapped Company/Dealer tenant pair.`
    );
  }

  if (['CANCELLED', 'REFUNDED'].includes(externalOrder.status)) {
    throw ApiError.conflict(
      `Cannot record PAYMENT_CAPTURED for ExternalOrder ${externalOrderId} in status "${externalOrder.status}".`
    );
  }

  if (capturedAmount > round2((externalOrder.totals?.grandTotal || 0) + 1)) {
    throw ApiError.badRequest(
      `Captured amount (₹${capturedAmount}) exceeds staged order grandTotal (₹${externalOrder.totals?.grandTotal || 0}).`
    );
  }

  // Idempotency guard on already-captured order
  if (externalOrder.payment?.paymentStatus === 'CAPTURED') {
    if (externalOrder.payment.gatewayPaymentId === gatewayPaymentId) {
      return {
        externalOrder,
        clearingVoucherId: externalOrder.payment.clearingVoucherId,
        clearingVoucherNumber: externalOrder.payment.clearingVoucherNumber,
        alreadyCaptured: true,
        message: `Gateway payment ${gatewayPaymentId} already captured for ${externalOrderId} (idempotent no-op).`
      };
    }
    throw ApiError.conflict(
      `ExternalOrder ${externalOrderId} already has captured payment "${externalOrder.payment.gatewayPaymentId}". Duplicate payment "${gatewayPaymentId}" blocked.`
    );
  }

  // Ensure gatewayPaymentId has not already been used on any other Company order
  const duplicateGatewayOrder = await ExternalOrder.findOne({
    companySellerId: companySeller._id,
    'payment.gatewayPaymentId': gatewayPaymentId,
    _id: { $ne: externalOrder._id }
  }).lean();
  if (duplicateGatewayOrder) {
    throw ApiError.conflict(
      `Gateway payment reference "${gatewayPaymentId}" is already linked to ExternalOrder "${duplicateGatewayOrder.externalOrderId}".`
    );
  }

  // Provision / fetch Company-only Option B1 ledgers (Current Assets Clearing + Current Liabilities Customer Advances)
  const { paymentClearingLedger, customerAdvancesLedger } =
    await ensureMallPaymentClearingLedgers(companySeller._id);

  // Double idempotency check at Voucher layer (prevents duplicate voucher on crash-retry)
  let voucher = await Voucher.findOne({
    sellerId: companySeller._id,
    'sourceEntity.entityType': 'MallPaymentCapture',
    'sourceEntity.entityId': externalOrder._id,
    status: 'POSTED'
  });

  let newlyPostedVoucher = false;
  if (!voucher) {
    const captureDate = payment.capturedAt ? new Date(payment.capturedAt) : new Date();
    const fy = getCurrentFiscalYear(captureDate);
    const posted = await postDoubleEntryVoucher({
      sellerId: companySeller._id,
      voucherType: 'JOURNAL',
      voucherDate: captureDate,
      referenceNumber: gatewayPaymentId,
      narration: `Mall Payment Capture (Gateway Hold — Unsettled) for Order ${externalOrder.externalOrderNumber || externalOrderId} via ${payment.gatewayProvider || 'GATEWAY'} (${payment.paymentMode || 'ONLINE'})`,
      entries: [
        {
          ledgerId: paymentClearingLedger._id,
          entryType: 'DR',
          amount: capturedAmount,
          narration: `Gateway clearing receivable for ${externalOrderId} (${gatewayPaymentId})`
        },
        {
          ledgerId: customerAdvancesLedger._id,
          entryType: 'CR',
          amount: capturedAmount,
          partyId: externalOrder.companyPartyId || null,
          narration: `Pre-invoice customer advance for ${externalOrderId} (${gatewayPaymentId})`
        }
      ],
      sourceEntity: { entityType: 'MallPaymentCapture', entityId: externalOrder._id },
      createdBy: null,
      fiscalYear: fy
    });
    voucher = posted.voucher;
    newlyPostedVoucher = true;
  }

  try {
    externalOrder.payment = {
      paymentStatus: 'CAPTURED',
      currency,
      paymentMode: String(payment.paymentMode || '').trim().toUpperCase(),
      gatewayProvider: String(payment.gatewayProvider || '').trim().toUpperCase(),
      gatewayOrderId: String(payment.gatewayOrderId || '').trim(),
      gatewayPaymentId,
      buyerPaymentRef: String(payment.buyerPaymentRef || '').trim(),
      capturedAmount,
      capturedAt: payment.capturedAt ? new Date(payment.capturedAt) : new Date(),
      clearingVoucherId: voucher._id,
      clearingVoucherNumber: voucher.voucherNumber,
      paymentCapturedEventId: eventLog.eventId,
      dealerPaymentId: externalOrder.payment?.dealerPaymentId || null
    };

    externalOrder.settlement = {
      ...(externalOrder.settlement?.toObject ? externalOrder.settlement.toObject() : externalOrder.settlement || {}),
      settlementStatus: 'PENDING_SETTLEMENT',
      grossAmount: capturedAmount
    };

    if (externalOrder.status === 'ACCEPTED') {
      externalOrder.status = 'PAYMENT_CAPTURED';
    }
    externalOrder.lastEventId = eventLog.eventId;
    externalOrder.lastEventAt = new Date();
    await externalOrder.save();

    if (externalOrder.salesOrderId) {
      await SalesOrder.updateOne(
        { _id: externalOrder.salesOrderId, sellerId: companySeller._id },
        { $set: { advancePaid: capturedAmount } }
      );
    }
  } catch (persistErr) {
    // Compensating rollback if ExternalOrder update fails after voucher posting
    if (newlyPostedVoucher && voucher?._id) {
      await VoucherEntry.deleteMany({ voucherId: voucher._id }).catch(() => {});
      await Voucher.deleteOne({ _id: voucher._id }).catch(() => {});
      await AccountLedger.updateOne(
        { _id: paymentClearingLedger._id },
        { $inc: { currentBalance: -capturedAmount } }
      ).catch(() => {});
      await AccountLedger.updateOne(
        { _id: customerAdvancesLedger._id },
        { $inc: { currentBalance: -capturedAmount } }
      ).catch(() => {});
    }
    throw persistErr;
  }

  await logAuditEvent({
    sellerId: companySeller._id,
    userName: 'Mall Integration Webhook',
    userRole: 'SYSTEM',
    action: 'CREATE',
    module: 'INTEGRATIONS',
    entityType: 'ExternalOrder',
    entityId: externalOrder._id.toString(),
    description: `Recorded Mall PAYMENT_CAPTURED ₹${capturedAmount} (${gatewayPaymentId}) for ${externalOrderId}; posted ${voucher.voucherNumber} (DR Payment Gateway Clearing A/c / CR Advance from Customers; Company Bank untouched)`,
    ipAddress: sourceIp
  });

  return {
    externalOrder,
    clearingVoucherId: voucher._id,
    clearingVoucherNumber: voucher.voucherNumber,
    alreadyCaptured: false,
    message: `Payment capture ₹${capturedAmount} recorded in Payment Gateway Clearing A/c & Advance from Customers (${voucher.voucherNumber}). Bank settlement pending.`
  };
}

/**
 * PHASE 4A WORKFLOW — SETTLEMENT_COMPLETED
 * Settles captured gateway funds into the Company Bank Account and books Gateway Fee + GST:
 *   DR Company Bank Account          = netSettledAmount
 *   DR Payment Gateway Charges       = gatewayFee + gatewayGst (if > 0)
 *   CR Payment Gateway Clearing A/c  = grossAmount
 *
 * Strictly validates:
 *  - bankUtr, positive grossAmount & netSettledAmount, non-negative gatewayFee & gatewayGst
 *  - Equation: netSettledAmount + gatewayFee + gatewayGst === grossAmount (within ₹0.01)
 *  - grossAmount matches capturedAmount (within ₹0.01)
 *  - Idempotency on ExternalOrder.settlement, bankUtr uniqueness, and Voucher.sourceEntity
 */
export async function processSettlementCompletedEvent({
  eventLog,
  payload,
  companySeller,
  dealerSeller,
  companyMapping = null,
  sourceIp = ''
}) {
  const order = payload.order;
  const settlement =
    payload.settlement && typeof payload.settlement === 'object' ? payload.settlement : null;
  const externalOrderId = String(order.externalOrderId).trim();

  if (!settlement) {
    throw ApiError.badRequest('SETTLEMENT_COMPLETED payload must include a settlement object.');
  }

  const bankUtr = String(settlement.bankUtr || '').trim();
  const gatewaySettlementId = String(settlement.gatewaySettlementId || '').trim();
  const grossAmount = round2(settlement.grossAmount ?? 0);
  const gatewayFee = round2(settlement.gatewayFee ?? 0);
  const gatewayGst = round2(settlement.gatewayGst ?? 0);
  const netSettledAmount = round2(settlement.netSettledAmount ?? settlement.netAmount ?? 0);
  const settledAt = settlement.settledAt ? new Date(settlement.settledAt) : new Date();

  if (!bankUtr) {
    throw ApiError.badRequest('SETTLEMENT_COMPLETED requires a non-empty settlement.bankUtr.');
  }
  if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
    throw ApiError.badRequest('SETTLEMENT_COMPLETED requires a positive settlement.grossAmount.');
  }
  if (!Number.isFinite(netSettledAmount) || netSettledAmount <= 0) {
    throw ApiError.badRequest('SETTLEMENT_COMPLETED requires a positive settlement.netSettledAmount.');
  }
  if (!Number.isFinite(gatewayFee) || gatewayFee < 0 || !Number.isFinite(gatewayGst) || gatewayGst < 0) {
    throw ApiError.badRequest('SETTLEMENT_COMPLETED gatewayFee and gatewayGst must be non-negative numbers.');
  }

  const totalCharges = round2(gatewayFee + gatewayGst);
  const expectedGross = round2(netSettledAmount + totalCharges);
  if (Math.abs(grossAmount - expectedGross) >= 0.01) {
    throw ApiError.badRequest(
      `Settlement equation mismatch: grossAmount (₹${grossAmount}) must equal netSettledAmount (₹${netSettledAmount}) + gatewayFee (₹${gatewayFee}) + gatewayGst (₹${gatewayGst}) = ₹${expectedGross}.`
    );
  }

  const externalOrder = await ExternalOrder.findOne({
    sourceSystem: eventLog.sourceSystem,
    externalOrderId
  });

  if (!externalOrder) {
    throw ApiError.notFound(
      `Staged ExternalOrder "${externalOrderId}" not found for settlement.`
    );
  }

  if (
    String(externalOrder.companySellerId) !== String(companySeller._id) ||
    String(externalOrder.dealerSellerId) !== String(dealerSeller._id)
  ) {
    throw ApiError.conflict(
      `ExternalOrder ${externalOrderId} does not belong to the mapped Company/Dealer tenant pair.`
    );
  }

  // Idempotency guard on already-settled order
  if (externalOrder.settlement?.settlementStatus === 'SETTLED') {
    if (externalOrder.settlement.bankUtr === bankUtr) {
      const existingVch = externalOrder.settlement.settlementVoucherId
        ? await Voucher.findById(externalOrder.settlement.settlementVoucherId).select('voucherNumber').lean()
        : null;
      return {
        externalOrder,
        settlementVoucherId: externalOrder.settlement.settlementVoucherId,
        settlementVoucherNumber: existingVch?.voucherNumber || '',
        alreadySettled: true,
        message: `Settlement ${bankUtr} already recorded for ${externalOrderId} (idempotent no-op).`
      };
    }
    throw ApiError.conflict(
      `ExternalOrder ${externalOrderId} is already settled under bankUtr "${externalOrder.settlement.bankUtr}". Duplicate settlement "${bankUtr}" blocked.`
    );
  }

  if (externalOrder.payment?.paymentStatus !== 'CAPTURED') {
    throw ApiError.conflict(
      `Cannot settle ExternalOrder ${externalOrderId} because paymentStatus is "${externalOrder.payment?.paymentStatus || 'PENDING'}" (expected CAPTURED).`
    );
  }

  const capturedAmount = round2(externalOrder.payment?.capturedAmount || 0);
  if (Math.abs(grossAmount - capturedAmount) >= 0.01) {
    throw ApiError.badRequest(
      `Settlement grossAmount (₹${grossAmount}) does not match capturedAmount (₹${capturedAmount}) on ExternalOrder ${externalOrderId}.`
    );
  }

  // Ensure bankUtr has not already been used on another Company order
  const duplicateUtrOrder = await ExternalOrder.findOne({
    companySellerId: companySeller._id,
    'settlement.bankUtr': bankUtr,
    _id: { $ne: externalOrder._id }
  }).lean();
  if (duplicateUtrOrder) {
    throw ApiError.conflict(
      `Bank UTR "${bankUtr}" is already linked to ExternalOrder "${duplicateUtrOrder.externalOrderId}".`
    );
  }

  // Resolve Company Bank ledger & Option B1 Clearing/Charges ledgers
  const { paymentClearingLedger, gatewayChargesLedger } =
    await ensureMallPaymentClearingLedgers(companySeller._id);
  const { ledger: bankLedger, bankAccount } = await resolveSettlementAccountLedger(
    companySeller._id,
    {
      paymentMode: 'BANK_TRANSFER',
      bankAccountId: companyMapping?.settlementBankAccountId || null
    }
  );

  // Double idempotency check at Voucher layer (prevents duplicate voucher on crash-retry)
  let voucher = await Voucher.findOne({
    sellerId: companySeller._id,
    'sourceEntity.entityType': 'MallSettlement',
    'sourceEntity.entityId': externalOrder._id,
    status: 'POSTED'
  });

  let newlyPostedVoucher = false;
  if (!voucher) {
    const fy = getCurrentFiscalYear(settledAt);
    const entries = [
      {
        ledgerId: bankLedger._id,
        entryType: 'DR',
        amount: netSettledAmount,
        narration: `Net bank settlement for ${externalOrderId} (UTR: ${bankUtr})`
      }
    ];

    if (totalCharges > 0) {
      entries.push({
        ledgerId: gatewayChargesLedger._id,
        entryType: 'DR',
        amount: totalCharges,
        narration: `Gateway fee ₹${gatewayFee} + GST ₹${gatewayGst} for ${externalOrderId}`
      });
    }

    entries.push({
      ledgerId: paymentClearingLedger._id,
      entryType: 'CR',
      amount: grossAmount,
      narration: `Clear gateway receivable for ${externalOrderId} (UTR: ${bankUtr})`
    });

    const posted = await postDoubleEntryVoucher({
      sellerId: companySeller._id,
      voucherType: 'JOURNAL',
      voucherDate: settledAt,
      referenceNumber: bankUtr,
      narration: `Mall Bank Settlement (UTR: ${bankUtr}) for Order ${externalOrder.externalOrderNumber || externalOrderId}`,
      entries,
      sourceEntity: { entityType: 'MallSettlement', entityId: externalOrder._id },
      createdBy: null,
      fiscalYear: fy
    });
    voucher = posted.voucher;
    newlyPostedVoucher = true;
  }

  try {
    externalOrder.settlement = {
      settlementStatus: 'SETTLED',
      gatewaySettlementId,
      bankUtr,
      companyBankAccountId: bankAccount?._id || companyMapping?.settlementBankAccountId || null,
      grossAmount,
      gatewayFee,
      gatewayGst,
      netSettledAmount,
      settledAt,
      settlementVoucherId: voucher._id
    };

    if (externalOrder.status === 'DELIVERED') {
      externalOrder.status = 'SETTLED';
    }
    externalOrder.lastEventId = eventLog.eventId;
    externalOrder.lastEventAt = new Date();
    await externalOrder.save();
  } catch (persistErr) {
    // Compensating rollback if ExternalOrder update fails after voucher posting
    if (newlyPostedVoucher && voucher?._id) {
      await VoucherEntry.deleteMany({ voucherId: voucher._id }).catch(() => {});
      await Voucher.deleteOne({ _id: voucher._id }).catch(() => {});
      await AccountLedger.updateOne(
        { _id: bankLedger._id },
        { $inc: { currentBalance: -netSettledAmount } }
      ).catch(() => {});
      if (bankAccount?._id) {
        await BankAccount.updateOne(
          { _id: bankAccount._id },
          { $inc: { currentBalance: -netSettledAmount } }
        ).catch(() => {});
      }
      if (totalCharges > 0) {
        await AccountLedger.updateOne(
          { _id: gatewayChargesLedger._id },
          { $inc: { currentBalance: -totalCharges } }
        ).catch(() => {});
      }
      await AccountLedger.updateOne(
        { _id: paymentClearingLedger._id },
        { $inc: { currentBalance: grossAmount } }
      ).catch(() => {});
    }
    throw persistErr;
  }

  await logAuditEvent({
    sellerId: companySeller._id,
    userName: 'Mall Integration Webhook',
    userRole: 'SYSTEM',
    action: 'UPDATE',
    module: 'INTEGRATIONS',
    entityType: 'ExternalOrder',
    entityId: externalOrder._id.toString(),
    description: `Recorded Mall SETTLEMENT_COMPLETED (UTR: ${bankUtr}) for ${externalOrderId}: DR ${bankLedger.name} ₹${netSettledAmount}, DR ${gatewayChargesLedger.name} ₹${totalCharges}, CR ${paymentClearingLedger.name} ₹${grossAmount} (Voucher ${voucher.voucherNumber})`,
    ipAddress: sourceIp
  });

  return {
    externalOrder,
    settlementVoucherId: voucher._id,
    settlementVoucherNumber: voucher.voucherNumber,
    alreadySettled: false,
    message: `Bank settlement ₹${netSettledAmount} (UTR: ${bankUtr}) posted via ${voucher.voucherNumber}.`
  };
}

/**
 * PHASE 4B WORKFLOW — PAYMENT_REFUNDED
 * Reverses pre-invoice customer advance on a CANCELLED order once gateway refund is confirmed:
 *   - If payment was NOT yet settled to Bank:
 *       DR Advance from Customers        (Current Liabilities) = refundAmount
 *       CR Payment Gateway Clearing A/c  (Current Assets)      = refundAmount
 *   - If payment WAS already settled to Bank:
 *       DR Advance from Customers        (Current Liabilities) = refundAmount
 *       CR Company Bank Account          (Bank Accounts)       = refundAmount
 */
export async function processPaymentRefundedEvent({
  eventLog,
  payload,
  companySeller,
  dealerSeller,
  companyMapping = null,
  sourceIp = ''
}) {
  const order = payload.order;
  const refundObj =
    (payload.refund && typeof payload.refund === 'object' ? payload.refund : null) ||
    (payload.payment && typeof payload.payment === 'object' ? payload.payment : null);
  const externalOrderId = String(order.externalOrderId).trim();

  if (!refundObj) {
    throw ApiError.badRequest('PAYMENT_REFUNDED payload must include a refund (or payment) object.');
  }

  const gatewayRefundId = String(
    refundObj.gatewayRefundId || refundObj.refundId || refundObj.gatewayPaymentId || ''
  ).trim();
  if (!gatewayRefundId) {
    throw ApiError.badRequest('PAYMENT_REFUNDED requires a non-empty refund.gatewayRefundId (or refundId).');
  }

  const externalOrder = await ExternalOrder.findOne({
    sourceSystem: eventLog.sourceSystem,
    externalOrderId
  });

  if (!externalOrder) {
    throw ApiError.notFound(
      `Staged ExternalOrder "${externalOrderId}" not found for refund.`
    );
  }

  if (
    String(externalOrder.companySellerId) !== String(companySeller._id) ||
    String(externalOrder.dealerSellerId) !== String(dealerSeller._id)
  ) {
    throw ApiError.conflict(
      `ExternalOrder ${externalOrderId} does not belong to the mapped Company/Dealer tenant pair.`
    );
  }

  // Idempotency guard on already-refunded order
  if (
    externalOrder.status === 'REFUNDED' ||
    externalOrder.payment?.paymentStatus === 'REFUNDED' ||
    externalOrder.cancellation?.refundStatus === 'REFUNDED'
  ) {
    if (externalOrder.cancellation?.refundId === gatewayRefundId) {
      const existingVch = externalOrder.cancellation?.refundVoucherId
        ? await Voucher.findById(externalOrder.cancellation.refundVoucherId).select('voucherNumber').lean()
        : null;
      return {
        externalOrder,
        refundVoucherId: externalOrder.cancellation?.refundVoucherId || null,
        refundVoucherNumber: existingVch?.voucherNumber || '',
        alreadyRefunded: true,
        message: `Refund ${gatewayRefundId} already recorded for ${externalOrderId} (idempotent no-op).`
      };
    }
    throw ApiError.conflict(
      `ExternalOrder ${externalOrderId} is already refunded under "${externalOrder.cancellation?.refundId || 'UNKNOWN'}". Duplicate refund "${gatewayRefundId}" blocked.`
    );
  }

  if (externalOrder.status !== 'CANCELLED') {
    throw ApiError.conflict(
      `Cannot process PAYMENT_REFUNDED for ExternalOrder ${externalOrderId} in status "${externalOrder.status}". Order must be CANCELLED first.`
    );
  }

  if (externalOrder.payment?.paymentStatus !== 'CAPTURED') {
    throw ApiError.conflict(
      `Cannot refund ExternalOrder ${externalOrderId} because paymentStatus is "${externalOrder.payment?.paymentStatus || 'PENDING'}" (expected CAPTURED).`
    );
  }

  const capturedAmount = round2(externalOrder.payment?.capturedAmount || 0);
  const refundAmount = round2(refundObj.refundAmount ?? refundObj.amount ?? capturedAmount);
  const refundedAt = refundObj.refundedAt ? new Date(refundObj.refundedAt) : new Date();

  if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
    throw ApiError.badRequest('PAYMENT_REFUNDED requires a positive refundAmount.');
  }
  if (Math.abs(refundAmount - capturedAmount) >= 0.01) {
    throw ApiError.badRequest(
      `Refund amount (₹${refundAmount}) must match capturedAmount (₹${capturedAmount}) for cancelled pre-invoice order ${externalOrderId}.`
    );
  }

  const { paymentClearingLedger, customerAdvancesLedger } =
    await ensureMallPaymentClearingLedgers(companySeller._id);

  const isAlreadySettled = externalOrder.settlement?.settlementStatus === 'SETTLED';
  let creditLedger = paymentClearingLedger;
  let bankAccount = null;

  if (isAlreadySettled) {
    const resolvedBank = await resolveSettlementAccountLedger(companySeller._id, {
      paymentMode: 'BANK_TRANSFER',
      bankAccountId:
        externalOrder.settlement?.companyBankAccountId ||
        companyMapping?.settlementBankAccountId ||
        null
    });
    creditLedger = resolvedBank.ledger;
    bankAccount = resolvedBank.bankAccount;
  }

  // Double idempotency check at Voucher layer
  let voucher = await Voucher.findOne({
    sellerId: companySeller._id,
    'sourceEntity.entityType': 'MallPaymentRefund',
    'sourceEntity.entityId': externalOrder._id,
    status: 'POSTED'
  });

  let newlyPostedVoucher = false;
  if (!voucher) {
    const fy = getCurrentFiscalYear(refundedAt);
    const posted = await postDoubleEntryVoucher({
      sellerId: companySeller._id,
      voucherType: 'JOURNAL',
      voucherDate: refundedAt,
      referenceNumber: gatewayRefundId,
      narration: `Mall Payment Refund (${gatewayRefundId}) for Cancelled Order ${externalOrder.externalOrderNumber || externalOrderId}`,
      entries: [
        {
          ledgerId: customerAdvancesLedger._id,
          entryType: 'DR',
          amount: refundAmount,
          partyId: externalOrder.companyPartyId || null,
          narration: `Reverse customer advance on refund for ${externalOrderId} (${gatewayRefundId})`
        },
        {
          ledgerId: creditLedger._id,
          entryType: 'CR',
          amount: refundAmount,
          narration: `Refund outflow (${isAlreadySettled ? 'Bank' : 'Gateway Clearing'}) for ${externalOrderId} (${gatewayRefundId})`
        }
      ],
      sourceEntity: { entityType: 'MallPaymentRefund', entityId: externalOrder._id },
      createdBy: null,
      fiscalYear: fy
    });
    voucher = posted.voucher;
    newlyPostedVoucher = true;
  }

  try {
    externalOrder.payment.paymentStatus = 'REFUNDED';
    externalOrder.cancellation = {
      ...(externalOrder.cancellation?.toObject
        ? externalOrder.cancellation.toObject()
        : externalOrder.cancellation || {}),
      refundStatus: 'REFUNDED',
      refundId: gatewayRefundId,
      refundedAmount: refundAmount,
      refundedAt,
      refundVoucherId: voucher._id,
      refundEventId: eventLog.eventId
    };
    externalOrder.status = 'REFUNDED';
    externalOrder.lastEventId = eventLog.eventId;
    externalOrder.lastEventAt = new Date();
    await externalOrder.save();
  } catch (persistErr) {
    if (newlyPostedVoucher && voucher?._id) {
      await VoucherEntry.deleteMany({ voucherId: voucher._id }).catch(() => {});
      await Voucher.deleteOne({ _id: voucher._id }).catch(() => {});
      await AccountLedger.updateOne(
        { _id: customerAdvancesLedger._id },
        { $inc: { currentBalance: refundAmount } }
      ).catch(() => {});
      if (isAlreadySettled) {
        await AccountLedger.updateOne(
          { _id: creditLedger._id },
          { $inc: { currentBalance: refundAmount } }
        ).catch(() => {});
        if (bankAccount?._id) {
          await BankAccount.updateOne(
            { _id: bankAccount._id },
            { $inc: { currentBalance: refundAmount } }
          ).catch(() => {});
        }
      } else {
        await AccountLedger.updateOne(
          { _id: creditLedger._id },
          { $inc: { currentBalance: refundAmount } }
        ).catch(() => {});
      }
    }
    throw persistErr;
  }

  await logAuditEvent({
    sellerId: companySeller._id,
    userName: 'Mall Integration Webhook',
    userRole: 'SYSTEM',
    action: 'UPDATE',
    module: 'INTEGRATIONS',
    entityType: 'ExternalOrder',
    entityId: externalOrder._id.toString(),
    description: `Recorded Mall PAYMENT_REFUNDED ₹${refundAmount} (${gatewayRefundId}) for ${externalOrderId}: DR ${customerAdvancesLedger.name} / CR ${creditLedger.name} (Voucher ${voucher.voucherNumber})`,
    ipAddress: sourceIp
  });

  return {
    externalOrder,
    refundVoucherId: voucher._id,
    refundVoucherNumber: voucher.voucherNumber,
    alreadyRefunded: false,
    message: `Payment refund ₹${refundAmount} (${gatewayRefundId}) posted via ${voucher.voucherNumber}.`
  };
}

/**
 * PHASE 2 WORKFLOW C — ORDER_CANCELLED
 * Controlled cancellation of staged orders only:
 *  - Preserves IntegrationEventLog, ExternalOrder, SalesOrder, PurchaseOrder, and payment capture evidence.
 *  - If payment was captured, retains paymentStatus='CAPTURED' & clearingVoucherId and sets
 *    cancellation.refundStatus='PENDING_REFUND' (never assumes a refund occurred).
 *  - Blocks automatic cancellation if order was already DISPATCHED/DELIVERED/SETTLED.
 *  - Zero invoices, purchases, stock reversals, or refund vouchers.
 */
export async function processOrderCancelledEvent({
  eventLog,
  payload,
  companySeller,
  dealerSeller,
  sourceIp = ''
}) {
  const order = payload.order;
  const externalOrderId = String(order.externalOrderId).trim();
  const reason = String(
    payload.cancellation?.reason || order.cancellationReason || payload.reason || 'Cancelled in Mall Ordering App'
  ).trim();

  const externalOrder = await ExternalOrder.findOne({
    sourceSystem: eventLog.sourceSystem,
    externalOrderId
  });

  if (!externalOrder) {
    throw ApiError.notFound(
      `Staged ExternalOrder "${externalOrderId}" not found for cancellation.`
    );
  }

  if (
    String(externalOrder.companySellerId) !== String(companySeller._id) ||
    String(externalOrder.dealerSellerId) !== String(dealerSeller._id)
  ) {
    throw ApiError.conflict(
      `ExternalOrder ${externalOrderId} does not belong to the mapped Company/Dealer tenant pair.`
    );
  }

  if (externalOrder.status === 'CANCELLED') {
    return {
      externalOrder,
      alreadyCancelled: true,
      refundStatus: externalOrder.cancellation?.refundStatus || 'NONE',
      message: `ExternalOrder ${externalOrderId} was already cancelled (idempotent acknowledgement).`
    };
  }

  const postFulfillmentStatuses = ['DISPATCHED', 'DELIVERED', 'SETTLED', 'REFUNDED'];
  if (postFulfillmentStatuses.includes(externalOrder.status)) {
    throw ApiError.conflict(
      `Cannot auto-cancel ExternalOrder ${externalOrderId} in status "${externalOrder.status}". Controlled invoice cancellation / return workflow is required.`
    );
  }

  const hasCapturedPayment = externalOrder.payment?.paymentStatus === 'CAPTURED';
  const refundStatus = hasCapturedPayment ? 'PENDING_REFUND' : 'NONE';

  // Mark staged Company SalesOrder & Dealer PurchaseOrder CANCELLED (never delete!)
  if (externalOrder.salesOrderId) {
    await SalesOrder.updateOne(
      { _id: externalOrder.salesOrderId, sellerId: companySeller._id },
      { $set: { status: 'CANCELLED' } }
    );
  }
  if (externalOrder.purchaseOrderId) {
    await PurchaseOrder.updateOne(
      { _id: externalOrder.purchaseOrderId, sellerId: dealerSeller._id },
      { $set: { status: 'CANCELLED' } }
    );
  }

  // Retain payment capture evidence untouched; set refundStatus=PENDING_REFUND if captured
  externalOrder.status = 'CANCELLED';
  externalOrder.cancellation = {
    cancelledAt: new Date(),
    cancellationReason: reason,
    cancelledByEventId: eventLog.eventId,
    refundStatus
  };
  externalOrder.lastEventId = eventLog.eventId;
  externalOrder.lastEventAt = new Date();
  await externalOrder.save();

  await Promise.all([
    logAuditEvent({
      sellerId: companySeller._id,
      userName: 'Mall Integration Webhook',
      userRole: 'SYSTEM',
      action: 'CANCEL',
      module: 'INTEGRATIONS',
      entityType: 'ExternalOrder',
      entityId: externalOrder._id.toString(),
      description: `Cancelled staged Mall Order ${externalOrderId} (reason: ${reason}; paymentCaptured=${hasCapturedPayment}; refundStatus=${refundStatus})`,
      ipAddress: sourceIp
    }),
    logAuditEvent({
      sellerId: dealerSeller._id,
      userName: 'Mall Integration Webhook',
      userRole: 'SYSTEM',
      action: 'CANCEL',
      module: 'INTEGRATIONS',
      entityType: 'PurchaseOrder',
      entityId: String(externalOrder.purchaseOrderId || externalOrder._id),
      description: `Cancelled staged Dealer PurchaseOrder for Mall Order ${externalOrderId} (reason: ${reason})`,
      ipAddress: sourceIp
    })
  ]);

  return {
    externalOrder,
    alreadyCancelled: false,
    refundStatus,
    message: hasCapturedPayment
      ? `Cancelled staged orders for ${externalOrderId}. Captured payment preserved with refundStatus=PENDING_REFUND.`
      : `Cancelled staged orders for ${externalOrderId} cleanly.`
  };
}

/**
 * PHASE 3 WORKFLOW D — COMPANY DISPATCH-TO-INVOICE
 * Shared by:
 *  - Authenticated Company ERP Action: POST /api/v1/integrations/mall/company/orders/:id/dispatch
 *  - Signed Mall Webhook Event: ORDER_DISPATCHED (out-of-order safe & idempotent)
 *
 * Strictly executes inside Company (MANUFACTURER) tenant ONLY:
 *  1. Validates legal seller, staged SalesOrder, and ExternalOrder state (blocks CANCELLED/REFUNDED/DISCREPANCY_HOLD).
 *  2. Enforces idempotency so duplicate dispatch NEVER creates a duplicate invoice or stock deduction.
 *  3. Atomically deducts Company InventoryBatch stock & records immutable SALE_OUT StockMovement via createInvoiceForSeller.
 *  4. Computes GST via PaintERP GST engine using Company legal identity & Company invoice numbering.
 *  5. Adjusts previously captured pre-invoice Advance from Customers against the invoice:
 *       - Full advance -> DR Advance from Customers (grandTotal), Dealer Receivable = ₹0
 *       - Partial advance -> DR Advance from Customers (captured) + DR Dealer Receivable (remaining)
 *       - Unpaid -> DR Dealer Receivable (grandTotal)
 *  6. Updates SalesOrder -> DISPATCHED & ExternalOrder -> DISPATCHED.
 *  7. Never touches Dealer stock or Distributor books.
 */
export async function dispatchCompanyMallOrder({
  externalOrder,
  companySeller,
  user = null,
  ipAddress = '',
  dispatchPayload = {},
  eventId = ''
}) {
  if (!companySeller || companySeller.sellerType !== SELLER_TYPES.MANUFACTURER) {
    throw ApiError.forbidden('Only the Company (MANUFACTURER) tenant can dispatch and invoice Mall orders.');
  }
  if (!externalOrder || String(externalOrder.companySellerId) !== String(companySeller._id)) {
    throw ApiError.notFound('Staged Company Mall order not found.');
  }

  if (['CANCELLED', 'REFUNDED'].includes(externalOrder.status)) {
    throw ApiError.conflict(
      `Cannot dispatch ExternalOrder ${externalOrder.externalOrderId} because its status is "${externalOrder.status}".`
    );
  }
  if (externalOrder.status === 'DISCREPANCY_HOLD') {
    throw ApiError.badRequest(
      `Cannot dispatch ExternalOrder ${externalOrder.externalOrderId} while under GST DISCREPANCY_HOLD.`
    );
  }

  // Idempotency guard: prevent duplicate invoice & stock deduction
  if (
    externalOrder.dispatch?.companyInvoiceId ||
    ['DISPATCHED', 'DELIVERED', 'SETTLED'].includes(externalOrder.status)
  ) {
    const existingInvoice = externalOrder.dispatch?.companyInvoiceId
      ? await Invoice.findOne({
          _id: externalOrder.dispatch.companyInvoiceId,
          sellerId: companySeller._id
        }).lean()
      : null;

    if (eventId) {
      return {
        externalOrder,
        invoice: existingInvoice,
        alreadyDispatched: true,
        message: `Order ${externalOrder.externalOrderId} was already dispatched as Invoice ${externalOrder.dispatch?.companyInvoiceNumber || ''} (idempotent no-op).`
      };
    }

    throw ApiError.conflict(
      `Order ${externalOrder.externalOrderId} has already been dispatched as Company Invoice ${externalOrder.dispatch?.companyInvoiceNumber || ''}.`
    );
  }

  // Validate staged Company SalesOrder
  const salesOrder = externalOrder.salesOrderId
    ? await SalesOrder.findOne({ _id: externalOrder.salesOrderId, sellerId: companySeller._id })
    : null;
  if (!salesOrder) {
    throw ApiError.badRequest(
      `Linked Company SalesOrder is missing for ExternalOrder ${externalOrder.externalOrderId}.`
    );
  }
  if (salesOrder.status === 'CANCELLED') {
    throw ApiError.conflict(`Linked Company SalesOrder ${salesOrder.orderNumber} is CANCELLED.`);
  }

  // Verify Company-side Dealer counterparty Party
  const companyParty = await Party.findOne({
    _id: externalOrder.companyPartyId,
    sellerId: companySeller._id
  }).lean();
  if (!companyParty) {
    throw ApiError.notFound('Company-side Dealer party record not found.');
  }

  // Resolve dispatch line items strictly against staged ExternalOrder items
  const stagedItems = externalOrder.items || [];
  if (stagedItems.length === 0) {
    throw ApiError.badRequest('Staged order has no items to dispatch.');
  }

  const requestedAllocations = Array.isArray(dispatchPayload?.items) && dispatchPayload.items.length > 0
    ? dispatchPayload.items
    : null;

  const invoiceLineInputs = [];
  const lineMetaMap = [];

  if (requestedAllocations) {
    const dispatchedQtyByStagedId = new Map();

    for (const alloc of requestedAllocations) {
      const matched = stagedItems.find((si) => {
        if (alloc.externalLineId && si.externalLineId === String(alloc.externalLineId).trim()) {
          return true;
        }
        if (
          alloc.externalProductId &&
          si.externalProductId === String(alloc.externalProductId).trim() &&
          (!alloc.packSize || si.packSize === String(alloc.packSize).trim())
        ) {
          return true;
        }
        if (
          alloc.companyProductId &&
          String(si.companyProductId) === String(alloc.companyProductId) &&
          (!alloc.packSize || si.packSize === String(alloc.packSize).trim())
        ) {
          return true;
        }
        return false;
      });

      if (!matched) {
        throw ApiError.badRequest(
          `Dispatch item "${alloc.externalLineId || alloc.externalProductId || alloc.companyProductId || 'UNKNOWN'}" does not match any verified staged order line.`
        );
      }

      // Reject spoofed/cross-tenant productId override
      if (alloc.productId && String(alloc.productId) !== String(matched.companyProductId)) {
        throw ApiError.badRequest(
          `Cross-tenant or mismatched productId rejected for line "${matched.externalLineId || matched.productName}".`
        );
      }

      const qty = Number(alloc.dispatchedQuantity ?? alloc.quantity ?? matched.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        throw ApiError.badRequest('Dispatched quantity must be a positive number.');
      }

      const key = String(matched._id);
      const cumulative = round2((dispatchedQtyByStagedId.get(key) || 0) + qty);
      if (cumulative > matched.quantity) {
        throw ApiError.badRequest(
          `Dispatched quantity (${cumulative}) exceeds ordered quantity (${matched.quantity}) for "${matched.productName}".`
        );
      }
      dispatchedQtyByStagedId.set(key, cumulative);

      invoiceLineInputs.push({
        productId: String(matched.companyProductId),
        productName: matched.productName,
        packSize: matched.packSize,
        shadeCode: matched.shadeCode || '',
        shadeName: matched.shadeName || '',
        batchId: alloc.batchId ? String(alloc.batchId) : undefined,
        quantity: qty,
        unitPrice: Number(matched.unitPrice),
        discountPercent: Number(matched.discountPercent || 0),
        gstRate: Number(matched.gstRate ?? 18),
        hsnCode: matched.hsnCode || '3209'
      });
      lineMetaMap.push(matched);
    }
  } else {
    for (const matched of stagedItems) {
      invoiceLineInputs.push({
        productId: String(matched.companyProductId),
        productName: matched.productName,
        packSize: matched.packSize,
        shadeCode: matched.shadeCode || '',
        shadeName: matched.shadeName || '',
        quantity: Number(matched.quantity),
        unitPrice: Number(matched.unitPrice),
        discountPercent: Number(matched.discountPercent || 0),
        gstRate: Number(matched.gstRate ?? 18),
        hsnCode: matched.hsnCode || '3209'
      });
      lineMetaMap.push(matched);
    }
  }

  // Pre-compute official Company GST grandTotal to determine exact Advance adjustment split
  const preGst = calculateGST({
    sellerStateCode: companySeller.stateCode,
    buyerStateCode: companyParty.stateCode || companySeller.stateCode,
    items: invoiceLineInputs
  });

  let advanceAdjustedAmount = 0;
  let advanceLedgerId = null;

  if (
    externalOrder.payment?.paymentStatus === 'CAPTURED' &&
    externalOrder.payment?.clearingVoucherId &&
    Number(externalOrder.payment?.capturedAmount) > 0
  ) {
    const { customerAdvancesLedger } = await ensureMallPaymentClearingLedgers(companySeller._id);
    advanceAdjustedAmount = round2(
      Math.min(Number(externalOrder.payment.capturedAmount), preGst.grandTotal)
    );
    advanceLedgerId = customerAdvancesLedger._id;
  }

  const invoiceClientRequestId = `MALL_INV:${externalOrder.externalOrderId}`;

  // Execute extracted Invoice domain service (atomic stock deduction, SALE_OUT, GST Invoice, SALES voucher)
  const { invoice, voucher, deductedBatches } = await createInvoiceForSeller({
    sellerId: companySeller._id,
    seller: companySeller,
    user,
    ipAddress,
    payload: {
      partyId: String(companyParty._id),
      invoiceDate: dispatchPayload?.invoiceDate || new Date(),
      items: invoiceLineInputs,
      paidAmount: 0,
      advanceAdjustedAmount,
      advanceLedgerId,
      paymentMode: 'CREDIT',
      clientRequestId: invoiceClientRequestId,
      notes:
        dispatchPayload?.notes ||
        `Mall Order ${externalOrder.externalOrderNumber || externalOrder.externalOrderId} (${salesOrder.orderNumber})`
    }
  });

  // Snapshot exact dispatched lines & batches onto ExternalOrder for Dealer's upcoming GRN
  const dispatchedBatchSnapshots = invoice.items.map((invItem, idx) => {
    const staged = lineMetaMap[idx];
    const batchSnap = deductedBatches[idx] || {};
    return {
      externalLineId: staged?.externalLineId || `LINE-${idx + 1}`,
      externalProductId: staged?.externalProductId || '',
      skuCode: staged?.skuCode || '',
      companyProductId: invItem.productId,
      dealerProductId: staged?.dealerProductId || null,
      productName: invItem.productName,
      packSize: invItem.packSize,
      shadeCode: invItem.shadeCode || '',
      shadeName: invItem.shadeName || '',
      hsnCode: invItem.hsnCode || '3209',
      batchId: invItem.batchId,
      batchNumber: invItem.batchNumber,
      mfgDate: batchSnap.mfgDate || null,
      expDate: batchSnap.expDate || null,
      dispatchedQuantity: invItem.quantity,
      unitPrice: invItem.unitPrice,
      discountPercent: invItem.discountPercent || 0,
      gstRate: invItem.gstRate,
      cgstAmount: invItem.cgstAmount,
      sgstAmount: invItem.sgstAmount,
      igstAmount: invItem.igstAmount,
      lineTotal: invItem.totalAmount
    };
  });

  salesOrder.status = 'DISPATCHED';
  salesOrder.convertedInvoiceId = invoice._id;
  await salesOrder.save();

  externalOrder.status = 'DISPATCHED';
  externalOrder.dispatch = {
    dispatchedAt: new Date(),
    dispatchedBy: user?._id || null,
    dispatchedEventId: eventId || '',
    companyInvoiceId: invoice._id,
    companyInvoiceNumber: invoice.invoiceNumber,
    invoiceGrandTotal: invoice.grandTotal,
    advanceAdjustedAmount: invoice.advanceAdjustedAmount || 0,
    isInterState: Boolean(invoice.isInterState),
    batches: dispatchedBatchSnapshots
  };
  if (eventId) {
    externalOrder.lastEventId = eventId;
    externalOrder.lastEventAt = new Date();
  }
  await externalOrder.save();

  await logAuditEvent({
    sellerId: companySeller._id,
    userId: user?._id || null,
    userName: user?.name || 'Mall Integration Webhook',
    userRole: user?.role || 'SYSTEM',
    action: 'UPDATE',
    module: 'INTEGRATIONS',
    entityType: 'ExternalOrder',
    entityId: externalOrder._id.toString(),
    description: `Dispatched Mall Order ${externalOrder.externalOrderId} -> Company Tax Invoice ${invoice.invoiceNumber} (₹${invoice.grandTotal}, Advance Adjusted: ₹${invoice.advanceAdjustedAmount || 0}, Due Receivable: ₹${invoice.dueAmount})`,
    ipAddress
  });

  return {
    externalOrder,
    invoice,
    voucher,
    alreadyDispatched: false,
    message: `Company dispatch completed: Invoice ${invoice.invoiceNumber} generated (₹${invoice.grandTotal}, Advance Adjusted: ₹${invoice.advanceAdjustedAmount || 0}, Dealer Receivable: ₹${invoice.dueAmount}).`
  };
}

/**
 * PHASE 3 WORKFLOW E — DEALER GRN-TO-PURCHASE
 * Shared by:
 *  - Authenticated Dealer ERP Action: POST /api/v1/integrations/mall/dealer/orders/:id/receive-goods
 *  - Signed Mall Webhook Event: GOODS_RECEIVED (out-of-order safe & idempotent)
 *
 * Strictly executes inside Dealer (DEALER) tenant ONLY:
 *  1. Validates legal buyer, staged PurchaseOrder, and ExternalOrder === 'DISPATCHED' (with official Company Invoice).
 *  2. Enforces idempotency so duplicate GRN NEVER creates duplicate Purchase or double stock increase.
 *  3. Supports physical received quantity discrepancy (shortages) & separate sellable vs damaged stock:
 *       - sellableQuantity -> Dealer InventoryBatch.availableQuantity + PURCHASE_IN StockMovement
 *       - damagedQuantity  -> Dealer InventoryBatch.damagedQuantity   + DAMAGE_IN StockMovement (NEVER sellable!)
 *  4. Computes Dealer Input GST strictly from official Company Invoice pricing, GST rate & Company stateCode.
 *  5. Creates Dealer Purchase bill, PURCHASE accounting voucher, and updates Dealer Supplier Payable & PartyLedger.
 *  6. Updates PurchaseOrder (COMPLETED / PARTIALLY_RECEIVED) & ExternalOrder -> DELIVERED.
 *  7. Never touches Company stock or Distributor books.
 */
export async function receiveDealerMallGoods({
  externalOrder,
  dealerSeller,
  user = null,
  ipAddress = '',
  grnPayload = {},
  eventId = ''
}) {
  if (!dealerSeller || dealerSeller.sellerType !== SELLER_TYPES.DEALER) {
    throw ApiError.forbidden('Only the ordering Dealer (DEALER) tenant can confirm Goods Receipt (GRN).');
  }
  if (!externalOrder || String(externalOrder.dealerSellerId) !== String(dealerSeller._id)) {
    throw ApiError.notFound('Staged Dealer Mall order not found.');
  }

  if (['CANCELLED', 'REFUNDED'].includes(externalOrder.status)) {
    throw ApiError.conflict(
      `Cannot record GRN for ExternalOrder ${externalOrder.externalOrderId} because its status is "${externalOrder.status}".`
    );
  }

  // Idempotency guard: prevent duplicate purchase & stock increase
  if (
    externalOrder.grn?.dealerPurchaseId ||
    ['DELIVERED', 'SETTLED'].includes(externalOrder.status)
  ) {
    const existingPurchase = externalOrder.grn?.dealerPurchaseId
      ? await Purchase.findOne({
          _id: externalOrder.grn.dealerPurchaseId,
          sellerId: dealerSeller._id
        }).lean()
      : null;

    if (eventId) {
      return {
        externalOrder,
        purchase: existingPurchase,
        alreadyReceived: true,
        message: `Goods for order ${externalOrder.externalOrderId} were already received as Purchase ${externalOrder.grn?.dealerPurchaseNumber || ''} (idempotent no-op).`
      };
    }

    throw ApiError.conflict(
      `Goods for order ${externalOrder.externalOrderId} have already been received as Purchase ${externalOrder.grn?.dealerPurchaseNumber || ''}.`
    );
  }

  if (externalOrder.status !== 'DISPATCHED' || !externalOrder.dispatch?.companyInvoiceId) {
    throw ApiError.badRequest(
      `Cannot perform GRN before Company dispatch and Tax Invoice issuance (current status: "${externalOrder.status}").`
    );
  }

  // Load official Company GST Invoice & Company legal stateCode (server-side trusted read only)
  const [companyInvoice, companySeller, purchaseOrder, dealerSupplierParty] = await Promise.all([
    Invoice.findOne({
      _id: externalOrder.dispatch.companyInvoiceId,
      sellerId: externalOrder.companySellerId
    }).lean(),
    Seller.findById(externalOrder.companySellerId).select('businessName gstin stateCode stateName').lean(),
    PurchaseOrder.findOne({ _id: externalOrder.purchaseOrderId, sellerId: dealerSeller._id }),
    Party.findOne({ _id: externalOrder.dealerSupplierPartyId, sellerId: dealerSeller._id }).lean()
  ]);

  if (!companyInvoice || companyInvoice.status === 'CANCELLED') {
    throw ApiError.badRequest(
      'Official active Company Tax Invoice could not be verified for this shipment.'
    );
  }
  if (!companySeller) {
    throw ApiError.internal('Company seller profile not found.');
  }
  if (!purchaseOrder || purchaseOrder.status === 'CANCELLED') {
    throw ApiError.badRequest('Linked active Dealer PurchaseOrder not found.');
  }
  if (!dealerSupplierParty) {
    throw ApiError.notFound('Dealer-side Company supplier party record not found.');
  }

  const dispatchedLines = Array.isArray(externalOrder.dispatch.batches)
    ? externalOrder.dispatch.batches
    : [];
  if (dispatchedLines.length === 0) {
    throw ApiError.badRequest('No dispatched batch lines recorded on this shipment.');
  }

  const requestedGrnItems =
    Array.isArray(grnPayload?.items) && grnPayload.items.length > 0 ? grnPayload.items : null;

  const purchaseItems = [];
  const grnLineSummaries = [];
  let totalDispatchedQty = 0;
  let totalReceivedQty = 0;
  let totalSellableQty = 0;
  let totalDamagedQty = 0;

  for (const dl of dispatchedLines) {
    totalDispatchedQty = round2(totalDispatchedQty + Number(dl.dispatchedQuantity || 0));
  }

  const matchedDispatchedKeys = new Set();

  if (requestedGrnItems) {
    for (const rec of requestedGrnItems) {
      const matched = dispatchedLines.find((dl) => {
        if (rec.externalLineId && dl.externalLineId === String(rec.externalLineId).trim()) {
          return true;
        }
        if (
          rec.externalProductId &&
          dl.externalProductId === String(rec.externalProductId).trim() &&
          (!rec.packSize || dl.packSize === String(rec.packSize).trim())
        ) {
          return true;
        }
        if (
          rec.dealerProductId &&
          String(dl.dealerProductId) === String(rec.dealerProductId) &&
          (!rec.packSize || dl.packSize === String(rec.packSize).trim())
        ) {
          return true;
        }
        return false;
      });

      if (!matched) {
        throw ApiError.badRequest(
          `GRN item "${rec.externalLineId || rec.externalProductId || rec.dealerProductId || 'UNKNOWN'}" does not match any dispatched line on Company Invoice ${companyInvoice.invoiceNumber}.`
        );
      }

      // Reject cross-tenant / mismatched productId injection
      if (rec.productId && String(rec.productId) !== String(matched.dealerProductId)) {
        throw ApiError.badRequest(
          `Cross-tenant or mismatched productId rejected for Dealer GRN line "${matched.externalLineId}".`
        );
      }

      if (matchedDispatchedKeys.has(matched.externalLineId)) {
        throw ApiError.badRequest(
          `Duplicate GRN line entry detected for "${matched.externalLineId}".`
        );
      }
      matchedDispatchedKeys.add(matched.externalLineId);

      // Verify Dealer-owned Product exists inside Dealer tenant
      const dealerProduct = await Product.findOne({
        _id: matched.dealerProductId,
        sellerId: dealerSeller._id
      }).lean();
      if (!dealerProduct) {
        throw ApiError.notFound(
          `Mapped Dealer product not found inside Dealer catalog for "${matched.productName}".`
        );
      }

      const sellableQty = Number(
        rec.sellableQuantity !== undefined
          ? rec.sellableQuantity
          : Math.max(0, Number(rec.receivedQuantity ?? matched.dispatchedQuantity) - (Number(rec.damagedQuantity) || 0))
      );
      const damagedQty = Number(rec.damagedQuantity) || 0;
      const receivedQty = round2(sellableQty + damagedQty);

      if (!Number.isFinite(sellableQty) || sellableQty < 0 || !Number.isFinite(damagedQty) || damagedQty < 0) {
        throw ApiError.badRequest('GRN sellableQuantity and damagedQuantity must be non-negative numbers.');
      }
      if (receivedQty <= 0) {
        throw ApiError.badRequest(
          `GRN received quantity (sellable + damaged) must be > 0 for "${dealerProduct.name}".`
        );
      }
      if (receivedQty > Number(matched.dispatchedQuantity)) {
        throw ApiError.badRequest(
          `Received quantity (${receivedQty}) cannot exceed Company dispatched quantity (${matched.dispatchedQuantity}) for "${dealerProduct.name}".`
        );
      }

      const shortageQty = round2(Number(matched.dispatchedQuantity) - receivedQty);
      totalReceivedQty = round2(totalReceivedQty + receivedQty);
      totalSellableQty = round2(totalSellableQty + sellableQty);
      totalDamagedQty = round2(totalDamagedQty + damagedQty);

      purchaseItems.push({
        productId: dealerProduct._id,
        packSize: matched.packSize,
        shadeCode: matched.shadeCode || '',
        shadeName: matched.shadeName || '',
        batchNumber: String(rec.batchNumber || matched.batchNumber).trim().toUpperCase(),
        mfgDate: matched.mfgDate || undefined,
        expDate: matched.expDate || undefined,
        quantity: receivedQty,
        sellableQuantity: sellableQty,
        damagedQuantity: damagedQty,
        // Pricing & GST rate strictly from official Company Tax Invoice (never blindly from Mall payload!)
        unitPrice: Number(matched.unitPrice),
        discountPercent: Number(matched.discountPercent || 0),
        gstRate: Number(matched.gstRate)
      });

      grnLineSummaries.push({
        externalLineId: matched.externalLineId,
        dealerProductId: dealerProduct._id,
        productName: dealerProduct.name,
        packSize: matched.packSize,
        batchNumber: String(rec.batchNumber || matched.batchNumber).trim().toUpperCase(),
        dispatchedQuantity: Number(matched.dispatchedQuantity),
        receivedQuantity: receivedQty,
        sellableQuantity: sellableQty,
        damagedQuantity: damagedQty,
        shortageQuantity: shortageQty,
        notes: String(rec.notes || '').trim()
      });
    }
  } else {
    for (const matched of dispatchedLines) {
      const dealerProduct = await Product.findOne({
        _id: matched.dealerProductId,
        sellerId: dealerSeller._id
      }).lean();
      if (!dealerProduct) {
        throw ApiError.notFound(
          `Mapped Dealer product not found inside Dealer catalog for "${matched.productName}".`
        );
      }
      const qty = Number(matched.dispatchedQuantity);
      totalReceivedQty = round2(totalReceivedQty + qty);
      totalSellableQty = round2(totalSellableQty + qty);

      purchaseItems.push({
        productId: dealerProduct._id,
        packSize: matched.packSize,
        shadeCode: matched.shadeCode || '',
        shadeName: matched.shadeName || '',
        batchNumber: String(matched.batchNumber).trim().toUpperCase(),
        mfgDate: matched.mfgDate || undefined,
        expDate: matched.expDate || undefined,
        quantity: qty,
        sellableQuantity: qty,
        damagedQuantity: 0,
        unitPrice: Number(matched.unitPrice),
        discountPercent: Number(matched.discountPercent || 0),
        gstRate: Number(matched.gstRate)
      });

      grnLineSummaries.push({
        externalLineId: matched.externalLineId,
        dealerProductId: dealerProduct._id,
        productName: dealerProduct.name,
        packSize: matched.packSize,
        batchNumber: String(matched.batchNumber).trim().toUpperCase(),
        dispatchedQuantity: qty,
        receivedQuantity: qty,
        sellableQuantity: qty,
        damagedQuantity: 0,
        shortageQuantity: 0,
        notes: ''
      });
    }
  }

  const hasDiscrepancy = totalReceivedQty !== totalDispatchedQty || totalDamagedQty > 0;
  const discrepancyNotes = String(grnPayload?.discrepancyNotes || '').trim();
  const purchaseClientRequestId = `MALL_PUR:${externalOrder.externalOrderId}`;

  // Execute extracted Purchase domain service inside Dealer tenant ONLY
  const { purchase, voucher } = await createPurchaseForSeller({
    sellerId: dealerSeller._id,
    seller: dealerSeller,
    user,
    ipAddress,
    payload: {
      supplierId: String(dealerSupplierParty._id),
      supplierInvoiceNumber: companyInvoice.invoiceNumber,
      supplierStateCodeOverride: companySeller.stateCode,
      purchaseDate: grnPayload?.purchaseDate || new Date(),
      items: purchaseItems,
      paidAmount: 0,
      paymentMode: 'CREDIT',
      clientRequestId: purchaseClientRequestId,
      notes:
        discrepancyNotes ||
        `GRN for Mall Order ${externalOrder.externalOrderNumber || externalOrder.externalOrderId} (Company Inv: ${companyInvoice.invoiceNumber})`
    }
  });

  // Update Dealer PurchaseOrder receivedQuantity & status
  for (const poItem of purchaseOrder.items || []) {
    const matchedGrn = grnLineSummaries.find(
      (g) => String(g.dealerProductId) === String(poItem.productId) && g.packSize === poItem.packSize
    );
    if (matchedGrn) {
      poItem.receivedQuantity = matchedGrn.receivedQuantity;
    }
  }
  purchaseOrder.status = totalReceivedQty === totalDispatchedQty ? 'COMPLETED' : 'PARTIALLY_RECEIVED';
  purchaseOrder.convertedPurchaseId = purchase._id;
  await purchaseOrder.save();

  externalOrder.status = 'DELIVERED';
  externalOrder.grn = {
    receivedAt: new Date(),
    receivedBy: user?._id || null,
    grnEventId: eventId || '',
    dealerPurchaseId: purchase._id,
    dealerPurchaseNumber: purchase.purchaseNumber,
    totalDispatchedQty,
    totalReceivedQty,
    totalSellableQty,
    totalDamagedQty,
    hasDiscrepancy,
    items: grnLineSummaries,
    discrepancyNotes
  };
  if (eventId) {
    externalOrder.lastEventId = eventId;
    externalOrder.lastEventAt = new Date();
  }
  await externalOrder.save();

  await logAuditEvent({
    sellerId: dealerSeller._id,
    userId: user?._id || null,
    userName: user?.name || 'Mall Integration Webhook',
    userRole: user?.role || 'SYSTEM',
    action: 'UPDATE',
    module: 'INTEGRATIONS',
    entityType: 'ExternalOrder',
    entityId: externalOrder._id.toString(),
    description: `Dealer GRN completed for Mall Order ${externalOrder.externalOrderId} -> Purchase ${purchase.purchaseNumber} (₹${purchase.grandTotal}, Sellable: ${totalSellableQty}, Damaged: ${totalDamagedQty}, Dispatched: ${totalDispatchedQty})`,
    ipAddress
  });

  return {
    externalOrder,
    purchase,
    voucher,
    alreadyReceived: false,
    message: `Dealer GRN recorded: Purchase ${purchase.purchaseNumber} created (₹${purchase.grandTotal}, Sellable: ${totalSellableQty}, Damaged: ${totalDamagedQty}).`
  };
}
