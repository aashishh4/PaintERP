import mongoose from 'mongoose';
import { Seller } from '../models/Seller.js';
import { Product } from '../models/Product.js';
import { BankAccount } from '../models/BankAccount.js';
import {
  ExternalSellerMapping,
  EXTERNAL_SELLER_ENTITY_TYPES
} from '../models/ExternalSellerMapping.js';
import { ExternalProductMapping } from '../models/ExternalProductMapping.js';
import {
  IntegrationEventLog,
  MALL_EVENT_TYPES
} from '../models/IntegrationEventLog.js';
import { ExternalOrder } from '../models/ExternalOrder.js';
import { SELLER_TYPES } from '../constants/roles.js';
import { ensureMallPaymentClearingLedgers } from '../services/chartOfAccountsService.js';
import {
  processOrderAcceptedEvent,
  processPaymentCapturedEvent,
  processSettlementCompletedEvent,
  processPaymentRefundedEvent,
  processOrderCancelledEvent,
  dispatchCompanyMallOrder,
  receiveDealerMallGoods
} from '../services/mallIntegrationService.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { logAuditEvent } from '../utils/auditLogger.js';

/**
 * Helper: Resolve active Company (MANUFACTURER) sellerId for audit logging & config endpoints.
 */
async function resolveManufacturerSellerId(req) {
  if (req.seller && req.seller.sellerType === SELLER_TYPES.MANUFACTURER) {
    return req.seller._id;
  }
  const mfg = await Seller.findOne({
    sellerType: SELLER_TYPES.MANUFACTURER,
    status: 'ACTIVE'
  })
    .select('_id')
    .lean();
  return mfg?._id || req.sellerId || null;
}

/**
 * Helper: Resolve verified Seller & Product mappings for a Mall webhook payload.
 * Never trusts internal sellerId/productId from payload.
 */
async function resolveMallMappingsForPayload({ sourceSystem, order, eventType }) {
  const externalCompanyId = String(order.sellerCompany?.externalCompanyId || '').trim();
  const externalDealerId = String(order.buyerDealer?.externalDealerId || '').trim();

  const missingMappings = [];
  let companySeller = null;
  let dealerSeller = null;

  const companyMapping = await ExternalSellerMapping.findOne({
    sourceSystem,
    externalEntityType: 'COMPANY',
    externalId: externalCompanyId,
    status: 'ACTIVE'
  })
    .populate('sellerId')
    .lean();

  if (!companyMapping || !companyMapping.sellerId) {
    missingMappings.push(`COMPANY:${externalCompanyId}`);
  } else if (
    companyMapping.sellerId.sellerType !== SELLER_TYPES.MANUFACTURER ||
    companyMapping.sellerId.status !== 'ACTIVE'
  ) {
    missingMappings.push(`COMPANY_INVALID_OR_INACTIVE:${externalCompanyId}`);
  } else {
    companySeller = companyMapping.sellerId;
    const payloadCompanyGstin = String(order.sellerCompany?.gstin || '').trim().toUpperCase();
    const internalCompanyGstin = String(companySeller.gstin || '').trim().toUpperCase();
    if (payloadCompanyGstin && internalCompanyGstin && payloadCompanyGstin !== internalCompanyGstin) {
      missingMappings.push(`COMPANY_GSTIN_MISMATCH:${payloadCompanyGstin}!=${internalCompanyGstin}`);
    }
  }

  const dealerMapping = await ExternalSellerMapping.findOne({
    sourceSystem,
    externalEntityType: 'DEALER',
    externalId: externalDealerId,
    status: 'ACTIVE'
  })
    .populate('sellerId')
    .lean();

  if (!dealerMapping || !dealerMapping.sellerId) {
    missingMappings.push(`DEALER:${externalDealerId}`);
  } else if (
    dealerMapping.sellerId.sellerType !== SELLER_TYPES.DEALER ||
    dealerMapping.sellerId.status !== 'ACTIVE'
  ) {
    missingMappings.push(`DEALER_INVALID_OR_INACTIVE:${externalDealerId}`);
  } else {
    dealerSeller = dealerMapping.sellerId;
    const payloadDealerGstin = String(order.buyerDealer?.gstin || '').trim().toUpperCase();
    const internalDealerGstin = String(dealerSeller.gstin || '').trim().toUpperCase();
    if (payloadDealerGstin && internalDealerGstin && payloadDealerGstin !== internalDealerGstin) {
      missingMappings.push(`DEALER_GSTIN_MISMATCH:${payloadDealerGstin}!=${internalDealerGstin}`);
    }
  }

  const items = Array.isArray(order.items) ? order.items : [];
  const resolvedItems = [];
  let companyProductsMapped = 0;
  let dealerProductsMapped = 0;

  if (eventType === 'ORDER_ACCEPTED' && items.length === 0) {
    throw ApiError.badRequest('ORDER_ACCEPTED payload must contain at least one item in order.items.');
  }

  for (const item of items) {
    const extProdId = String(item.externalProductId || '').trim();
    const extPack = String(item.packSize || '').trim();
    const extShade = String(item.shadeCode || '').trim();
    if (!extProdId || !extPack) {
      missingMappings.push(`ITEM_INCOMPLETE:${item.externalLineId || extProdId || 'UNKNOWN'}`);
      continue;
    }

    let compProdMap = null;
    let dlrProdMap = null;

    if (companySeller?._id) {
      compProdMap = await ExternalProductMapping.findOne({
        sourceSystem,
        sellerId: companySeller._id,
        externalProductId: extProdId,
        externalPackSize: extPack,
        externalShadeCode: extShade,
        status: 'ACTIVE'
      })
        .populate('productId', 'name hsnCode gstRate status')
        .lean();
      if (compProdMap && compProdMap.productId) {
        companyProductsMapped += 1;
      } else {
        missingMappings.push(`COMPANY_PRODUCT:${extProdId}:${extPack}${extShade ? `:${extShade}` : ''}`);
      }
    }

    if (dealerSeller?._id) {
      dlrProdMap = await ExternalProductMapping.findOne({
        sourceSystem,
        sellerId: dealerSeller._id,
        externalProductId: extProdId,
        externalPackSize: extPack,
        externalShadeCode: extShade,
        status: 'ACTIVE'
      })
        .populate('productId', 'name hsnCode gstRate status')
        .lean();
      if (dlrProdMap && dlrProdMap.productId) {
        dealerProductsMapped += 1;
      } else {
        missingMappings.push(`DEALER_PRODUCT:${extProdId}:${extPack}${extShade ? `:${extShade}` : ''}`);
      }
    }

    if (compProdMap?.productId && dlrProdMap?.productId) {
      resolvedItems.push({
        externalLineId: String(item.externalLineId || '').trim(),
        externalProductId: extProdId,
        skuCode: String(item.skuCode || compProdMap.skuCode || '').trim().toUpperCase(),
        productName: compProdMap.productId.name,
        packSize: compProdMap.packSize,
        shadeCode: compProdMap.shadeCode || extShade,
        shadeName: compProdMap.shadeName || String(item.shadeName || '').trim(),
        hsnCode: compProdMap.productId.hsnCode || item.hsnCode || '3209',
        gstRate: Number(compProdMap.productId.gstRate ?? item.gstRate ?? 18),
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        discountPercent: Number(item.discountPercent || 0),
        companyProductId: compProdMap.productId._id,
        companyProductName: compProdMap.productId.name,
        companyPackSize: compProdMap.packSize,
        companyShadeCode: compProdMap.shadeCode || extShade,
        companyShadeName: compProdMap.shadeName || String(item.shadeName || '').trim(),
        dealerProductId: dlrProdMap.productId._id,
        dealerProductName: dlrProdMap.productId.name,
        dealerPackSize: dlrProdMap.packSize,
        dealerShadeCode: dlrProdMap.shadeCode || extShade,
        dealerShadeName: dlrProdMap.shadeName || String(item.shadeName || '').trim()
      });
    }
  }

  return {
    missingMappings,
    companySeller,
    dealerSeller,
    companyMapping,
    resolvedItems,
    companyProductsMapped,
    dealerProductsMapped,
    totalItems: items.length
  };
}

/**
 * Helper: Execute the staged Mall event workflow for an IntegrationEventLog record.
 */
async function executeMallEventWorkflow({
  eventLog,
  body,
  companySeller,
  dealerSeller,
  companyMapping,
  resolvedItems,
  sourceIp
}) {
  const eventType = eventLog.eventType;
  const externalOrderId = eventLog.externalOrderId;

  if (eventType === 'ORDER_ACCEPTED') {
    const result = await processOrderAcceptedEvent({
      eventLog,
      payload: body,
      companySeller,
      dealerSeller,
      resolvedItems,
      sourceIp
    });

    eventLog.status = 'PROCESSED';
    eventLog.processingMessage = result.message;
    eventLog.processedAt = new Date();
    eventLog.errorStack = '';
    await eventLog.save();

    return {
      httpStatus: 200,
      payload: {
        eventId: eventLog.eventId,
        eventLogId: eventLog._id,
        eventType,
        externalOrderId,
        status: eventLog.status,
        duplicate: false,
        externalOrderRef: result.externalOrder._id,
        externalOrderStatus: result.externalOrder.status,
        salesOrderId: result.salesOrderId,
        salesOrderNumber: result.salesOrderNumber || '',
        purchaseOrderId: result.purchaseOrderId,
        purchaseOrderNumber: result.purchaseOrderNumber || '',
        alreadyStaged: result.alreadyStaged
      },
      message: result.message
    };
  }

  if (eventType === 'PAYMENT_CAPTURED') {
    const preCheckOrder = await ExternalOrder.findOne({
      sourceSystem: eventLog.sourceSystem,
      externalOrderId
    })
      .select('_id')
      .lean();

    if (!preCheckOrder) {
      const msg = `Out-of-order PAYMENT_CAPTURED for ${externalOrderId}: ORDER_ACCEPTED not yet processed. Persisted as PENDING_PREREQUISITE for retry.`;
      eventLog.status = 'PENDING_PREREQUISITE';
      eventLog.processingMessage = msg;
      await eventLog.save();

      return {
        httpStatus: 202,
        payload: {
          eventId: eventLog.eventId,
          eventLogId: eventLog._id,
          eventType,
          externalOrderId,
          status: eventLog.status,
          duplicate: false
        },
        message: msg
      };
    }

    const result = await processPaymentCapturedEvent({
      eventLog,
      payload: body,
      companySeller,
      dealerSeller,
      sourceIp
    });

    eventLog.status = 'PROCESSED';
    eventLog.processingMessage = result.message;
    eventLog.processedAt = new Date();
    eventLog.errorStack = '';
    await eventLog.save();

    return {
      httpStatus: 200,
      payload: {
        eventId: eventLog.eventId,
        eventLogId: eventLog._id,
        eventType,
        externalOrderId,
        status: eventLog.status,
        duplicate: false,
        externalOrderRef: result.externalOrder._id,
        externalOrderStatus: result.externalOrder.status,
        paymentStatus: result.externalOrder.payment?.paymentStatus,
        settlementStatus: result.externalOrder.settlement?.settlementStatus,
        clearingVoucherId: result.clearingVoucherId,
        clearingVoucherNumber: result.clearingVoucherNumber,
        alreadyCaptured: result.alreadyCaptured
      },
      message: result.message
    };
  }

  if (eventType === 'ORDER_DISPATCHED') {
    const stagedOrder = await ExternalOrder.findOne({
      sourceSystem: eventLog.sourceSystem,
      externalOrderId
    });

    if (!stagedOrder) {
      const msg = `Out-of-order ORDER_DISPATCHED for ${externalOrderId}: ORDER_ACCEPTED not yet processed. Persisted as PENDING_PREREQUISITE for retry.`;
      eventLog.status = 'PENDING_PREREQUISITE';
      eventLog.processingMessage = msg;
      await eventLog.save();

      return {
        httpStatus: 202,
        payload: {
          eventId: eventLog.eventId,
          eventLogId: eventLog._id,
          eventType,
          externalOrderId,
          status: eventLog.status,
          duplicate: false
        },
        message: msg
      };
    }

    if (
      String(stagedOrder.companySellerId) !== String(companySeller._id) ||
      String(stagedOrder.dealerSellerId) !== String(dealerSeller._id)
    ) {
      throw ApiError.conflict(
        `ExternalOrder ${externalOrderId} does not belong to the mapped Company/Dealer tenant pair.`
      );
    }

    const result = await dispatchCompanyMallOrder({
      externalOrder: stagedOrder,
      companySeller,
      user: null,
      ipAddress: sourceIp,
      dispatchPayload: body.dispatch || {},
      eventId: eventLog.eventId
    });

    eventLog.status = 'PROCESSED';
    eventLog.processingMessage = result.message;
    eventLog.processedAt = new Date();
    eventLog.errorStack = '';
    await eventLog.save();

    return {
      httpStatus: 200,
      payload: {
        eventId: eventLog.eventId,
        eventLogId: eventLog._id,
        eventType,
        externalOrderId,
        status: eventLog.status,
        duplicate: false,
        externalOrderRef: result.externalOrder._id,
        externalOrderStatus: result.externalOrder.status,
        companyInvoiceId: result.invoice?._id || result.externalOrder.dispatch?.companyInvoiceId,
        companyInvoiceNumber:
          result.invoice?.invoiceNumber || result.externalOrder.dispatch?.companyInvoiceNumber,
        advanceAdjustedAmount: result.externalOrder.dispatch?.advanceAdjustedAmount || 0,
        alreadyDispatched: result.alreadyDispatched
      },
      message: result.message
    };
  }

  if (eventType === 'GOODS_RECEIVED') {
    const stagedOrder = await ExternalOrder.findOne({
      sourceSystem: eventLog.sourceSystem,
      externalOrderId
    });

    if (
      !stagedOrder ||
      ['ACCEPTED', 'PAYMENT_CAPTURED', 'DISCREPANCY_HOLD'].includes(stagedOrder.status)
    ) {
      const msg = !stagedOrder
        ? `Out-of-order GOODS_RECEIVED for ${externalOrderId}: ORDER_ACCEPTED & Company dispatch not yet processed. Persisted as PENDING_PREREQUISITE for retry.`
        : `Out-of-order GOODS_RECEIVED for ${externalOrderId}: Company dispatch/invoice not yet completed (current status="${stagedOrder.status}"). Persisted as PENDING_PREREQUISITE for retry.`;
      eventLog.status = 'PENDING_PREREQUISITE';
      eventLog.processingMessage = msg;
      await eventLog.save();

      return {
        httpStatus: 202,
        payload: {
          eventId: eventLog.eventId,
          eventLogId: eventLog._id,
          eventType,
          externalOrderId,
          status: eventLog.status,
          duplicate: false
        },
        message: msg
      };
    }

    if (
      String(stagedOrder.companySellerId) !== String(companySeller._id) ||
      String(stagedOrder.dealerSellerId) !== String(dealerSeller._id)
    ) {
      throw ApiError.conflict(
        `ExternalOrder ${externalOrderId} does not belong to the mapped Company/Dealer tenant pair.`
      );
    }

    const result = await receiveDealerMallGoods({
      externalOrder: stagedOrder,
      dealerSeller,
      user: null,
      ipAddress: sourceIp,
      grnPayload: body.grn || body.receipt || {},
      eventId: eventLog.eventId
    });

    eventLog.status = 'PROCESSED';
    eventLog.processingMessage = result.message;
    eventLog.processedAt = new Date();
    eventLog.errorStack = '';
    await eventLog.save();

    return {
      httpStatus: 200,
      payload: {
        eventId: eventLog.eventId,
        eventLogId: eventLog._id,
        eventType,
        externalOrderId,
        status: eventLog.status,
        duplicate: false,
        externalOrderRef: result.externalOrder._id,
        externalOrderStatus: result.externalOrder.status,
        dealerPurchaseId: result.purchase?._id || result.externalOrder.grn?.dealerPurchaseId,
        dealerPurchaseNumber:
          result.purchase?.purchaseNumber || result.externalOrder.grn?.dealerPurchaseNumber,
        alreadyReceived: result.alreadyReceived
      },
      message: result.message
    };
  }

  if (eventType === 'ORDER_CANCELLED') {
    const result = await processOrderCancelledEvent({
      eventLog,
      payload: body,
      companySeller,
      dealerSeller,
      sourceIp
    });

    eventLog.status = 'PROCESSED';
    eventLog.processingMessage = result.message;
    eventLog.processedAt = new Date();
    eventLog.errorStack = '';
    await eventLog.save();

    return {
      httpStatus: 200,
      payload: {
        eventId: eventLog.eventId,
        eventLogId: eventLog._id,
        eventType,
        externalOrderId,
        status: eventLog.status,
        duplicate: false,
        externalOrderRef: result.externalOrder._id,
        externalOrderStatus: result.externalOrder.status,
        paymentStatus: result.externalOrder.payment?.paymentStatus || 'PENDING',
        refundStatus: result.refundStatus,
        alreadyCancelled: result.alreadyCancelled
      },
      message: result.message
    };
  }

  if (eventType === 'SETTLEMENT_COMPLETED') {
    const preCheckOrder = await ExternalOrder.findOne({
      sourceSystem: eventLog.sourceSystem,
      externalOrderId
    })
      .select('_id')
      .lean();

    if (!preCheckOrder) {
      const msg = `Out-of-order SETTLEMENT_COMPLETED for ${externalOrderId}: ORDER_ACCEPTED not yet processed. Persisted as PENDING_PREREQUISITE for retry.`;
      eventLog.status = 'PENDING_PREREQUISITE';
      eventLog.processingMessage = msg;
      await eventLog.save();

      return {
        httpStatus: 202,
        payload: {
          eventId: eventLog.eventId,
          eventLogId: eventLog._id,
          eventType,
          externalOrderId,
          status: eventLog.status,
          duplicate: false
        },
        message: msg
      };
    }

    const result = await processSettlementCompletedEvent({
      eventLog,
      payload: body,
      companySeller,
      dealerSeller,
      companyMapping,
      sourceIp
    });

    eventLog.status = 'PROCESSED';
    eventLog.processingMessage = result.message;
    eventLog.processedAt = new Date();
    eventLog.errorStack = '';
    await eventLog.save();

    return {
      httpStatus: 200,
      payload: {
        eventId: eventLog.eventId,
        eventLogId: eventLog._id,
        eventType,
        externalOrderId,
        status: eventLog.status,
        duplicate: false,
        externalOrderRef: result.externalOrder._id,
        externalOrderStatus: result.externalOrder.status,
        settlementStatus: result.externalOrder.settlement?.settlementStatus,
        bankUtr: result.externalOrder.settlement?.bankUtr || '',
        netSettledAmount: result.externalOrder.settlement?.netSettledAmount || 0,
        settlementVoucherId: result.settlementVoucherId,
        settlementVoucherNumber: result.settlementVoucherNumber,
        alreadySettled: result.alreadySettled
      },
      message: result.message
    };
  }

  if (eventType === 'PAYMENT_REFUNDED') {
    const preCheckOrder = await ExternalOrder.findOne({
      sourceSystem: eventLog.sourceSystem,
      externalOrderId
    })
      .select('_id')
      .lean();

    if (!preCheckOrder) {
      const msg = `Out-of-order PAYMENT_REFUNDED for ${externalOrderId}: ORDER_ACCEPTED not yet processed. Persisted as PENDING_PREREQUISITE for retry.`;
      eventLog.status = 'PENDING_PREREQUISITE';
      eventLog.processingMessage = msg;
      await eventLog.save();

      return {
        httpStatus: 202,
        payload: {
          eventId: eventLog.eventId,
          eventLogId: eventLog._id,
          eventType,
          externalOrderId,
          status: eventLog.status,
          duplicate: false
        },
        message: msg
      };
    }

    const result = await processPaymentRefundedEvent({
      eventLog,
      payload: body,
      companySeller,
      dealerSeller,
      companyMapping,
      sourceIp
    });

    eventLog.status = 'PROCESSED';
    eventLog.processingMessage = result.message;
    eventLog.processedAt = new Date();
    eventLog.errorStack = '';
    await eventLog.save();

    return {
      httpStatus: 200,
      payload: {
        eventId: eventLog.eventId,
        eventLogId: eventLog._id,
        eventType,
        externalOrderId,
        status: eventLog.status,
        duplicate: false,
        externalOrderRef: result.externalOrder._id,
        externalOrderStatus: result.externalOrder.status,
        paymentStatus: result.externalOrder.payment?.paymentStatus,
        refundStatus: result.externalOrder.cancellation?.refundStatus,
        refundId: result.externalOrder.cancellation?.refundId || '',
        refundedAmount: result.externalOrder.cancellation?.refundedAmount || 0,
        refundVoucherId: result.refundVoucherId,
        refundVoucherNumber: result.refundVoucherNumber,
        alreadyRefunded: result.alreadyRefunded
      },
      message: result.message
    };
  }

  throw ApiError.badRequest(`Unsupported eventType "${eventType}".`);
}

/**
 * POST /api/v1/integrations/mall/events
 *
 * Webhook Ingestion & Processing Endpoint (HMAC-SHA256 authenticated).
 */
export const ingestMallWebhookEvent = async (req, res, next) => {
  try {
    const webhookMeta = req.mallWebhook;
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    const bodyEventId = String(body.eventId || '').trim();
    const eventType = String(body.eventType || '').trim().toUpperCase();
    const order = body.order && typeof body.order === 'object' ? body.order : null;

    if (!bodyEventId) {
      throw ApiError.badRequest('Webhook payload must include a non-empty eventId.');
    }
    if (bodyEventId !== webhookMeta.eventId) {
      throw ApiError.badRequest('X-Mall-Event-Id header does not match payload eventId.');
    }
    if (!MALL_EVENT_TYPES.includes(eventType)) {
      throw ApiError.badRequest(
        `Unsupported eventType "${eventType}". Allowed: ${MALL_EVENT_TYPES.join(', ')}`
      );
    }
    if (!order || !String(order.externalOrderId || '').trim()) {
      throw ApiError.badRequest('Webhook payload must include order.externalOrderId.');
    }

    const channel = String(order.channel || '').trim().toUpperCase();
    if (channel !== 'COMPANY_TO_DEALER') {
      throw ApiError.badRequest(
        `Unsupported order channel "${channel}". Mall integration accepts COMPANY_TO_DEALER orders only.`
      );
    }

    const externalOrderId = String(order.externalOrderId).trim();
    const externalCompanyId = String(order.sellerCompany?.externalCompanyId || '').trim();
    const externalDealerId = String(order.buyerDealer?.externalDealerId || '').trim();

    if (!externalCompanyId || !externalDealerId) {
      throw ApiError.badRequest(
        'Webhook payload must include order.sellerCompany.externalCompanyId and order.buyerDealer.externalDealerId.'
      );
    }

    // 1. Strict Idempotency Check on (sourceSystem, eventId)
    const existingEvent = await IntegrationEventLog.findOneAndUpdate(
      { sourceSystem: webhookMeta.sourceSystem, eventId: bodyEventId },
      { $inc: { duplicateCount: 1 }, $set: { lastDuplicateAt: new Date() } },
      { new: true }
    ).lean();

    if (existingEvent) {
      return ApiResponse.success(
        res,
        {
          eventId: existingEvent.eventId,
          eventLogId: existingEvent._id,
          status: existingEvent.status,
          duplicate: true,
          duplicateCount: existingEvent.duplicateCount
        },
        'Duplicate webhook event acknowledged idempotently (no reprocessing performed).'
      );
    }

    // 2. Resolve Company, Dealer & Per-Tenant Product Mappings
    const {
      missingMappings,
      companySeller,
      dealerSeller,
      companyMapping,
      resolvedItems,
      companyProductsMapped,
      dealerProductsMapped,
      totalItems
    } = await resolveMallMappingsForPayload({
      sourceSystem: webhookMeta.sourceSystem,
      order,
      eventType
    });

    const hasMissingMappings = missingMappings.length > 0;
    const initialStatus = hasMissingMappings ? 'NEEDS_MAPPING' : 'PROCESSING';
    const initialMessage = hasMissingMappings
      ? `Event staged in inbox pending mapping resolution (${missingMappings.length} issue(s)).`
      : `Processing ${eventType} for ${externalOrderId}.`;

    // 3. Persist immutable IntegrationEventLog FIRST (handle concurrent E11000 race idempotently)
    let eventLog;
    try {
      eventLog = await IntegrationEventLog.create({
        sourceSystem: webhookMeta.sourceSystem,
        eventId: bodyEventId,
        eventType,
        channel: 'COMPANY_TO_DEALER',
        externalOrderId,
        keyId: webhookMeta.keyId,
        signatureHash: webhookMeta.signatureHash,
        eventTimestamp: webhookMeta.eventTimestamp,
        sourceIp: webhookMeta.sourceIp,
        companySellerId: companySeller?._id || null,
        dealerSellerId: dealerSeller?._id || null,
        payload: body,
        status: initialStatus,
        processingMessage: initialMessage,
        missingMappings,
        attemptCount: 1
      });
    } catch (err) {
      if (err?.code === 11000) {
        const raced = await IntegrationEventLog.findOneAndUpdate(
          { sourceSystem: webhookMeta.sourceSystem, eventId: bodyEventId },
          { $inc: { duplicateCount: 1 }, $set: { lastDuplicateAt: new Date() } },
          { new: true }
        ).lean();
        return ApiResponse.success(
          res,
          {
            eventId: bodyEventId,
            eventLogId: raced?._id || null,
            status: raced?.status || 'RECEIVED',
            duplicate: true,
            duplicateCount: raced?.duplicateCount || 1
          },
          'Duplicate concurrent webhook event acknowledged idempotently.'
        );
      }
      throw err;
    }

    // 4. If mappings are incomplete, stage safely in NEEDS_MAPPING without touching ERP tables
    if (hasMissingMappings) {
      if (companySeller?._id) {
        await logAuditEvent({
          sellerId: companySeller._id,
          userName: 'Mall Integration Webhook',
          userRole: 'SYSTEM',
          action: 'CREATE',
          module: 'INTEGRATIONS',
          entityType: 'IntegrationEventLog',
          entityId: eventLog._id.toString(),
          description: `Mall webhook ${eventType} (${bodyEventId}) staged as NEEDS_MAPPING: ${missingMappings.join(', ')}`,
          ipAddress: webhookMeta.sourceIp
        });
      }

      return res.status(202).json({
        success: true,
        message: initialMessage,
        data: {
          eventId: eventLog.eventId,
          eventLogId: eventLog._id,
          eventType: eventLog.eventType,
          externalOrderId: eventLog.externalOrderId,
          status: eventLog.status,
          duplicate: false,
          resolved: {
            companyMapped: Boolean(companySeller?._id),
            dealerMapped: Boolean(dealerSeller?._id),
            companyProductsMapped,
            dealerProductsMapped,
            totalItems
          },
          missingMappings
        }
      });
    }

    // 5. Execute Event Workflow
    try {
      const outcome = await executeMallEventWorkflow({
        eventLog,
        body,
        companySeller,
        dealerSeller,
        companyMapping,
        resolvedItems,
        sourceIp: webhookMeta.sourceIp
      });

      if (outcome.httpStatus === 202) {
        return res.status(202).json({
          success: true,
          message: outcome.message,
          data: outcome.payload
        });
      }
      return ApiResponse.success(res, outcome.payload, outcome.message);
    } catch (processingError) {
      eventLog.status = 'FAILED';
      eventLog.processingMessage = processingError.message || 'Event processing failed';
      eventLog.errorStack = String(processingError.stack || '').slice(0, 2000);
      await eventLog.save().catch(() => {});
      throw processingError;
    }
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/integrations/mall/config/clearing-ledgers
 * Company Admin only: Idempotently provisions Company's Payment Gateway Clearing A/c (Current Assets),
 * Advance from Customers (Current Liabilities), and Payment Gateway Charges (Indirect Expenses) ledgers.
 */
export const configureCompanyClearingLedgers = async (req, res, next) => {
  try {
    const companySellerId = await resolveManufacturerSellerId(req);
    if (!companySellerId) {
      throw ApiError.notFound('Active Manufacturer Company seller organization not found.');
    }

    const result = await ensureMallPaymentClearingLedgers(companySellerId);

    await logAuditEvent({
      sellerId: companySellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'UPDATE',
      module: 'INTEGRATIONS',
      entityType: 'AccountLedger',
      entityId: result.paymentClearingLedger._id.toString(),
      description:
        'Verified/provisioned Company Payment Gateway Clearing A/c (Current Assets), Advance from Customers (Current Liabilities), and Payment Gateway Charges ledgers',
      ipAddress: req.ip
    });

    return ApiResponse.success(
      res,
      result,
      'Company Payment Gateway Clearing, Customer Advances, and Charges ledgers are configured.'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/integrations/mall/mappings/sellers
 */
export const getSellerMappings = async (req, res, next) => {
  try {
    const { externalEntityType, status, search } = req.query;
    const query = { sourceSystem: 'MALL_APP' };

    if (externalEntityType && EXTERNAL_SELLER_ENTITY_TYPES.includes(String(externalEntityType).toUpperCase())) {
      query.externalEntityType = String(externalEntityType).toUpperCase();
    }
    if (status && ['ACTIVE', 'INACTIVE'].includes(String(status).toUpperCase())) {
      query.status = String(status).toUpperCase();
    }
    if (search && String(search).trim()) {
      const q = String(search).trim();
      query.$or = [
        { externalId: { $regex: q, $options: 'i' } },
        { externalName: { $regex: q, $options: 'i' } },
        { externalGstin: { $regex: q, $options: 'i' } }
      ];
    }

    const mappings = await ExternalSellerMapping.find(query)
      .populate('sellerId', 'businessName tradeName sellerType gstin stateCode stateName status')
      .populate('settlementBankAccountId', 'accountName bankName accountNumber ifscCode isActive')
      .populate('paymentClearingLedgerId', 'name code currentBalance status')
      .populate('gatewayChargesLedgerId', 'name code currentBalance status')
      .populate('customerAdvancesLedgerId', 'name code currentBalance status')
      .populate('verifiedBy', 'name email role')
      .sort({ externalEntityType: 1, createdAt: -1 })
      .lean();

    return ApiResponse.success(res, mappings, 'Mall seller mappings retrieved successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/integrations/mall/mappings/sellers
 * Strictly allows COMPANY (Seller.sellerType === 'MANUFACTURER') and DEALER (Seller.sellerType === 'DEALER').
 * Strictly rejects DISTRIBUTOR sellers for COMPANY_TO_DEALER Mall integration.
 */
export const createSellerMapping = async (req, res, next) => {
  try {
    const {
      externalEntityType,
      externalId,
      sellerId,
      externalName = '',
      externalGstin = '',
      settlementBankAccountId = null,
      notes = ''
    } = req.body;

    const entityType = String(externalEntityType || '').trim().toUpperCase();
    const cleanExternalId = String(externalId || '').trim();

    if (!EXTERNAL_SELLER_ENTITY_TYPES.includes(entityType)) {
      throw ApiError.badRequest(
        'externalEntityType must be COMPANY or DEALER for COMPANY_TO_DEALER Mall integration.'
      );
    }
    if (!cleanExternalId) {
      throw ApiError.badRequest('externalId is required.');
    }
    if (!sellerId || !mongoose.Types.ObjectId.isValid(sellerId)) {
      throw ApiError.badRequest('A valid internal PaintERP sellerId is required.');
    }

    const seller = await Seller.findById(sellerId);
    if (!seller) {
      throw ApiError.notFound('Target PaintERP Seller organization not found.');
    }
    if (seller.status !== 'ACTIVE') {
      throw ApiError.badRequest('Cannot map an inactive or suspended Seller organization.');
    }

    if (entityType === 'COMPANY' && seller.sellerType !== SELLER_TYPES.MANUFACTURER) {
      throw ApiError.badRequest(
        `COMPANY mapping requires a MANUFACTURER Seller organization (received sellerType='${seller.sellerType}').`
      );
    }
    if (entityType === 'DEALER' && seller.sellerType !== SELLER_TYPES.DEALER) {
      throw ApiError.badRequest(
        `DEALER mapping requires a DEALER Seller organization (received sellerType='${seller.sellerType}'). Distributors cannot be mapped as COMPANY_TO_DEALER buyers.`
      );
    }

    let validBankAccountId = null;
    let paymentClearingLedgerId = null;
    let gatewayChargesLedgerId = null;
    let customerAdvancesLedgerId = null;

    if (entityType === 'COMPANY') {
      const { paymentClearingLedger, gatewayChargesLedger, customerAdvancesLedger } =
        await ensureMallPaymentClearingLedgers(seller._id);
      paymentClearingLedgerId = paymentClearingLedger._id;
      gatewayChargesLedgerId = gatewayChargesLedger._id;
      customerAdvancesLedgerId = customerAdvancesLedger._id;

      if (settlementBankAccountId) {
        if (!mongoose.Types.ObjectId.isValid(settlementBankAccountId)) {
          throw ApiError.badRequest('Invalid settlementBankAccountId format.');
        }
        const bankAcc = await BankAccount.findOne({
          _id: settlementBankAccountId,
          sellerId: seller._id,
          isActive: true
        }).lean();
        if (!bankAcc) {
          throw ApiError.badRequest(
            'Selected settlementBankAccountId must belong to the Company (MANUFACTURER) tenant and be active.'
          );
        }
        validBankAccountId = bankAcc._id;
      }
    }

    let mapping;
    try {
      mapping = await ExternalSellerMapping.create({
        sourceSystem: 'MALL_APP',
        externalEntityType: entityType,
        externalId: cleanExternalId,
        sellerId: seller._id,
        externalName: String(externalName || seller.businessName || '').trim(),
        externalGstin: String(externalGstin || seller.gstin || '').trim().toUpperCase(),
        settlementBankAccountId: validBankAccountId,
        paymentClearingLedgerId,
        gatewayChargesLedgerId,
        customerAdvancesLedgerId,
        status: 'ACTIVE',
        verifiedBy: req.user?._id || null,
        verifiedAt: new Date(),
        notes: String(notes || '').trim()
      });
    } catch (err) {
      if (err?.code === 11000) {
        throw ApiError.conflict(
          `A Mall ${entityType} mapping already exists for externalId "${cleanExternalId}" or Seller "${seller.businessName}".`
        );
      }
      throw err;
    }

    const auditSellerId = (await resolveManufacturerSellerId(req)) || seller._id;
    await logAuditEvent({
      sellerId: auditSellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CREATE',
      module: 'INTEGRATIONS',
      entityType: 'ExternalSellerMapping',
      entityId: mapping._id.toString(),
      description: `Created verified Mall ${entityType} mapping: ${cleanExternalId} -> ${seller.businessName} (${seller.sellerType})`,
      ipAddress: req.ip
    });

    const populated = await ExternalSellerMapping.findById(mapping._id)
      .populate('sellerId', 'businessName tradeName sellerType gstin stateCode stateName status')
      .populate('settlementBankAccountId', 'accountName bankName accountNumber ifscCode')
      .populate('paymentClearingLedgerId', 'name code status')
      .populate('gatewayChargesLedgerId', 'name code status')
      .populate('customerAdvancesLedgerId', 'name code status')
      .lean();

    return ApiResponse.created(res, populated, `Mall ${entityType} mapping created successfully`);
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/v1/integrations/mall/mappings/sellers/:id
 */
export const updateSellerMapping = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid seller mapping ID.');
    }

    const mapping = await ExternalSellerMapping.findById(req.params.id);
    if (!mapping) {
      throw ApiError.notFound('Seller mapping not found.');
    }

    const { status, externalName, externalGstin, settlementBankAccountId, notes } = req.body;

    if (status !== undefined) {
      const cleanStatus = String(status).trim().toUpperCase();
      if (!['ACTIVE', 'INACTIVE'].includes(cleanStatus)) {
        throw ApiError.badRequest('status must be ACTIVE or INACTIVE.');
      }
      mapping.status = cleanStatus;
    }
    if (externalName !== undefined) mapping.externalName = String(externalName).trim();
    if (externalGstin !== undefined) mapping.externalGstin = String(externalGstin).trim().toUpperCase();
    if (notes !== undefined) mapping.notes = String(notes).trim();

    if (settlementBankAccountId !== undefined && mapping.externalEntityType === 'COMPANY') {
      if (settlementBankAccountId === null || settlementBankAccountId === '') {
        mapping.settlementBankAccountId = null;
      } else {
        if (!mongoose.Types.ObjectId.isValid(settlementBankAccountId)) {
          throw ApiError.badRequest('Invalid settlementBankAccountId format.');
        }
        const bankAcc = await BankAccount.findOne({
          _id: settlementBankAccountId,
          sellerId: mapping.sellerId,
          isActive: true
        }).lean();
        if (!bankAcc) {
          throw ApiError.badRequest(
            'Selected settlementBankAccountId must belong to the mapped Company (MANUFACTURER) tenant and be active.'
          );
        }
        mapping.settlementBankAccountId = bankAcc._id;
      }
    }

    mapping.verifiedBy = req.user?._id || mapping.verifiedBy;
    mapping.verifiedAt = new Date();
    await mapping.save();

    const auditSellerId = (await resolveManufacturerSellerId(req)) || mapping.sellerId;
    await logAuditEvent({
      sellerId: auditSellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'UPDATE',
      module: 'INTEGRATIONS',
      entityType: 'ExternalSellerMapping',
      entityId: mapping._id.toString(),
      description: `Updated Mall ${mapping.externalEntityType} mapping ${mapping.externalId} (status=${mapping.status})`,
      ipAddress: req.ip
    });

    const populated = await ExternalSellerMapping.findById(mapping._id)
      .populate('sellerId', 'businessName tradeName sellerType gstin stateCode stateName status')
      .populate('settlementBankAccountId', 'accountName bankName accountNumber ifscCode')
      .populate('paymentClearingLedgerId', 'name code status')
      .populate('gatewayChargesLedgerId', 'name code status')
      .populate('customerAdvancesLedgerId', 'name code status')
      .lean();

    return ApiResponse.success(res, populated, 'Mall seller mapping updated successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/integrations/mall/mappings/products
 */
export const getProductMappings = async (req, res, next) => {
  try {
    const { sellerId, externalProductId, skuCode, status } = req.query;
    const query = { sourceSystem: 'MALL_APP' };

    if (sellerId && mongoose.Types.ObjectId.isValid(sellerId)) {
      query.sellerId = sellerId;
    }
    if (externalProductId && String(externalProductId).trim()) {
      query.externalProductId = String(externalProductId).trim();
    }
    if (skuCode && String(skuCode).trim()) {
      query.skuCode = String(skuCode).trim().toUpperCase();
    }
    if (status && ['ACTIVE', 'INACTIVE'].includes(String(status).toUpperCase())) {
      query.status = String(status).toUpperCase();
    }

    const mappings = await ExternalProductMapping.find(query)
      .populate('sellerId', 'businessName sellerType status')
      .populate('productId', 'name brand category hsnCode gstRate status')
      .populate('verifiedBy', 'name email role')
      .sort({ createdAt: -1 })
      .lean();

    return ApiResponse.success(res, mappings, 'Mall product mappings retrieved successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/integrations/mall/mappings/products
 * Strictly validates that sellerId is MANUFACTURER or DEALER (never DISTRIBUTOR)
 * and productId belongs strictly to sellerId.
 */
export const createProductMapping = async (req, res, next) => {
  try {
    const {
      sellerId,
      externalProductId,
      skuCode = '',
      externalPackSize,
      externalShadeCode = '',
      productId,
      packSize,
      shadeCode = '',
      shadeName = ''
    } = req.body;

    if (!sellerId || !mongoose.Types.ObjectId.isValid(sellerId)) {
      throw ApiError.badRequest('A valid PaintERP sellerId (Company or Dealer) is required.');
    }
    if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
      throw ApiError.badRequest('A valid PaintERP productId is required.');
    }
    const cleanExtProdId = String(externalProductId || '').trim();
    const cleanExtPack = String(externalPackSize || packSize || '').trim();
    const cleanInternalPack = String(packSize || externalPackSize || '').trim();
    const cleanExtShade = String(externalShadeCode || '').trim();

    if (!cleanExtProdId || !cleanExtPack || !cleanInternalPack) {
      throw ApiError.badRequest('externalProductId and packSize are required.');
    }

    const seller = await Seller.findById(sellerId).select('sellerType status businessName').lean();
    if (!seller || seller.status !== 'ACTIVE') {
      throw ApiError.notFound('Active target PaintERP Seller not found.');
    }
    if (![SELLER_TYPES.MANUFACTURER, SELLER_TYPES.DEALER].includes(seller.sellerType)) {
      throw ApiError.badRequest(
        `Product mappings for COMPANY_TO_DEALER Mall orders are restricted to MANUFACTURER and DEALER tenants (received '${seller.sellerType}').`
      );
    }

    const product = await Product.findOne({ _id: productId, sellerId: seller._id }).lean();
    if (!product) {
      throw ApiError.notFound(
        'Product not found under the specified Seller tenant (cross-tenant product mapping blocked).'
      );
    }

    if (Array.isArray(product.packSizes) && product.packSizes.length > 0) {
      const hasPack = product.packSizes.some((ps) => ps.size === cleanInternalPack);
      if (!hasPack) {
        throw ApiError.badRequest(
          `Pack size "${cleanInternalPack}" is not configured on product "${product.name}".`
        );
      }
    }

    let mapping;
    try {
      mapping = await ExternalProductMapping.create({
        sourceSystem: 'MALL_APP',
        sellerId: seller._id,
        externalProductId: cleanExtProdId,
        skuCode: String(skuCode || '').trim().toUpperCase(),
        externalPackSize: cleanExtPack,
        externalShadeCode: cleanExtShade,
        productId: product._id,
        packSize: cleanInternalPack,
        shadeCode: String(shadeCode || cleanExtShade).trim(),
        shadeName: String(shadeName || '').trim(),
        status: 'ACTIVE',
        verifiedBy: req.user?._id || null,
        verifiedAt: new Date()
      });
    } catch (err) {
      if (err?.code === 11000) {
        throw ApiError.conflict(
          `A product mapping already exists for Seller "${seller.businessName}" and Mall product "${cleanExtProdId}" (${cleanExtPack}${cleanExtShade ? ` / ${cleanExtShade}` : ''}).`
        );
      }
      throw err;
    }

    const auditSellerId = (await resolveManufacturerSellerId(req)) || seller._id;
    await logAuditEvent({
      sellerId: auditSellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CREATE',
      module: 'INTEGRATIONS',
      entityType: 'ExternalProductMapping',
      entityId: mapping._id.toString(),
      description: `Created Mall product mapping for ${seller.businessName}: ${cleanExtProdId} (${cleanExtPack}) -> ${product.name}`,
      ipAddress: req.ip
    });

    const populated = await ExternalProductMapping.findById(mapping._id)
      .populate('sellerId', 'businessName sellerType status')
      .populate('productId', 'name brand category hsnCode gstRate')
      .lean();

    return ApiResponse.created(res, populated, 'Mall product mapping created successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/v1/integrations/mall/mappings/products/:id
 */
export const updateProductMapping = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid product mapping ID.');
    }

    const mapping = await ExternalProductMapping.findById(req.params.id);
    if (!mapping) {
      throw ApiError.notFound('Product mapping not found.');
    }

    const { status, skuCode, shadeName } = req.body;
    if (status !== undefined) {
      const cleanStatus = String(status).trim().toUpperCase();
      if (!['ACTIVE', 'INACTIVE'].includes(cleanStatus)) {
        throw ApiError.badRequest('status must be ACTIVE or INACTIVE.');
      }
      mapping.status = cleanStatus;
    }
    if (skuCode !== undefined) mapping.skuCode = String(skuCode).trim().toUpperCase();
    if (shadeName !== undefined) mapping.shadeName = String(shadeName).trim();

    mapping.verifiedBy = req.user?._id || mapping.verifiedBy;
    mapping.verifiedAt = new Date();
    await mapping.save();

    return ApiResponse.success(res, mapping, 'Mall product mapping updated successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/integrations/mall/events
 * Company Admin inbox inspection endpoint.
 */
export const getIntegrationEvents = async (req, res, next) => {
  try {
    const { status, eventType, externalOrderId, eventId, limit = 50, page = 1 } = req.query;
    const query = { sourceSystem: 'MALL_APP' };

    if (status && String(status).toUpperCase() !== 'ALL') {
      query.status = String(status).toUpperCase();
    }
    if (eventType && MALL_EVENT_TYPES.includes(String(eventType).toUpperCase())) {
      query.eventType = String(eventType).toUpperCase();
    }
    if (externalOrderId && String(externalOrderId).trim()) {
      query.externalOrderId = String(externalOrderId).trim();
    }
    if (eventId && String(eventId).trim()) {
      query.eventId = String(eventId).trim();
    }

    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
    const safePage = Math.max(1, Number(page) || 1);
    const skip = (safePage - 1) * safeLimit;

    const [events, total] = await Promise.all([
      IntegrationEventLog.find(query)
        .populate('companySellerId', 'businessName sellerType gstin')
        .populate('dealerSellerId', 'businessName sellerType gstin')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(safeLimit)
        .lean(),
      IntegrationEventLog.countDocuments(query)
    ]);

    return ApiResponse.success(
      res,
      {
        events,
        pagination: {
          total,
          page: safePage,
          limit: safeLimit,
          pages: Math.ceil(total / safeLimit)
        }
      },
      'Mall integration events retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/integrations/mall/events/:eventId
 */
export const getIntegrationEventById = async (req, res, next) => {
  try {
    const param = String(req.params.eventId || '').trim();
    const filter = mongoose.Types.ObjectId.isValid(param)
      ? { $or: [{ _id: param }, { sourceSystem: 'MALL_APP', eventId: param }] }
      : { sourceSystem: 'MALL_APP', eventId: param };

    const event = await IntegrationEventLog.findOne(filter)
      .populate('companySellerId', 'businessName sellerType gstin stateCode')
      .populate('dealerSellerId', 'businessName sellerType gstin stateCode')
      .lean();

    if (!event) {
      throw ApiError.notFound('Mall integration event not found.');
    }

    return ApiResponse.success(res, event, 'Mall integration event retrieved successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/integrations/mall/events/:eventId/retry
 * Company Admin only: Re-evaluates mappings and retries a staged NEEDS_MAPPING,
 * PENDING_PREREQUISITE, VALIDATED, or FAILED webhook event.
 */
export const retryIntegrationEvent = async (req, res, next) => {
  try {
    const param = String(req.params.eventId || '').trim();
    const filter = mongoose.Types.ObjectId.isValid(param)
      ? { $or: [{ _id: param }, { sourceSystem: 'MALL_APP', eventId: param }] }
      : { sourceSystem: 'MALL_APP', eventId: param };

    const eventLog = await IntegrationEventLog.findOne(filter);
    if (!eventLog) {
      throw ApiError.notFound('Mall integration event not found.');
    }

    if (eventLog.status === 'PROCESSED') {
      return ApiResponse.success(
        res,
        {
          eventId: eventLog.eventId,
          eventLogId: eventLog._id,
          status: eventLog.status,
          alreadyProcessed: true
        },
        'Mall integration event was already processed (idempotent no-op).'
      );
    }

    const retryableStatuses = ['NEEDS_MAPPING', 'PENDING_PREREQUISITE', 'VALIDATED', 'FAILED'];
    if (!retryableStatuses.includes(eventLog.status)) {
      throw ApiError.conflict(`Cannot retry event in status "${eventLog.status}".`);
    }

    const body = eventLog.payload && typeof eventLog.payload === 'object' ? eventLog.payload : {};
    const order = body.order && typeof body.order === 'object' ? body.order : {};

    eventLog.attemptCount = (eventLog.attemptCount || 1) + 1;

    const {
      missingMappings,
      companySeller,
      dealerSeller,
      companyMapping,
      resolvedItems,
      companyProductsMapped,
      dealerProductsMapped,
      totalItems
    } = await resolveMallMappingsForPayload({
      sourceSystem: eventLog.sourceSystem,
      order,
      eventType: eventLog.eventType
    });

    eventLog.companySellerId = companySeller?._id || null;
    eventLog.dealerSellerId = dealerSeller?._id || null;
    eventLog.missingMappings = missingMappings;

    if (missingMappings.length > 0) {
      eventLog.status = 'NEEDS_MAPPING';
      eventLog.processingMessage = `Retry #${eventLog.attemptCount}: still pending mapping resolution (${missingMappings.length} issue(s)).`;
      await eventLog.save();

      return res.status(202).json({
        success: true,
        message: eventLog.processingMessage,
        data: {
          eventId: eventLog.eventId,
          eventLogId: eventLog._id,
          eventType: eventLog.eventType,
          externalOrderId: eventLog.externalOrderId,
          status: eventLog.status,
          attemptCount: eventLog.attemptCount,
          resolved: {
            companyMapped: Boolean(companySeller?._id),
            dealerMapped: Boolean(dealerSeller?._id),
            companyProductsMapped,
            dealerProductsMapped,
            totalItems
          },
          missingMappings
        }
      });
    }

    try {
      const outcome = await executeMallEventWorkflow({
        eventLog,
        body,
        companySeller,
        dealerSeller,
        companyMapping,
        resolvedItems,
        sourceIp: req.ip
      });

      const companySellerId = await resolveManufacturerSellerId(req);
      if (companySellerId) {
        await logAuditEvent({
          sellerId: companySellerId,
          userId: req.user?._id,
          userName: req.user?.name,
          userRole: req.user?.role,
          action: 'UPDATE',
          module: 'INTEGRATIONS',
          entityType: 'IntegrationEventLog',
          entityId: eventLog._id.toString(),
          description: `Retried Mall event ${eventLog.eventId} (${eventLog.eventType}, attempt #${eventLog.attemptCount}) -> status=${eventLog.status}`,
          ipAddress: req.ip
        });
      }

      if (outcome.httpStatus === 202) {
        return res.status(202).json({
          success: true,
          message: outcome.message,
          data: { ...outcome.payload, attemptCount: eventLog.attemptCount }
        });
      }
      return ApiResponse.success(
        res,
        { ...outcome.payload, attemptCount: eventLog.attemptCount },
        outcome.message
      );
    } catch (processingError) {
      eventLog.status = 'FAILED';
      eventLog.processingMessage = processingError.message || 'Event retry failed';
      eventLog.errorStack = String(processingError.stack || '').slice(0, 2000);
      await eventLog.save().catch(() => {});
      throw processingError;
    }
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/integrations/mall/company/orders
 * Company-scoped staged ExternalOrder listing (strictly companySellerId).
 */
export const getCompanyMallOrders = async (req, res, next) => {
  try {
    const companySellerId = await resolveManufacturerSellerId(req);
    if (!companySellerId) {
      throw ApiError.notFound('Active Manufacturer Company seller organization not found.');
    }

    const { status, externalOrderId, limit = 50 } = req.query;
    const query = { sourceSystem: 'MALL_APP', companySellerId };
    if (status && String(status).toUpperCase() !== 'ALL') {
      query.status = String(status).toUpperCase();
    }
    if (externalOrderId && String(externalOrderId).trim()) {
      query.externalOrderId = String(externalOrderId).trim();
    }

    const orders = await ExternalOrder.find(query)
      .populate('dealerSellerId', 'businessName gstin stateCode stateName')
      .populate('companyPartyId', 'name gstin phone')
      .populate('salesOrderId', 'orderNumber status grandTotal advancePaid')
      .sort({ createdAt: -1 })
      .limit(Math.min(200, Math.max(1, Number(limit) || 50)))
      .lean();

    return ApiResponse.success(res, orders, 'Company Mall orders retrieved successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/integrations/mall/company/orders/:id
 */
export const getCompanyMallOrderById = async (req, res, next) => {
  try {
    const companySellerId = await resolveManufacturerSellerId(req);
    if (!companySellerId) {
      throw ApiError.notFound('Active Manufacturer Company seller organization not found.');
    }

    const param = String(req.params.id || '').trim();
    const idFilter = mongoose.Types.ObjectId.isValid(param)
      ? { $or: [{ _id: param }, { externalOrderId: param }] }
      : { externalOrderId: param };

    const order = await ExternalOrder.findOne({
      sourceSystem: 'MALL_APP',
      companySellerId,
      ...idFilter
    })
      .populate('dealerSellerId', 'businessName gstin stateCode stateName')
      .populate('companyPartyId', 'name gstin phone outstandingBalance')
      .populate('salesOrderId', 'orderNumber status grandTotal advancePaid')
      .populate('payment.clearingVoucherId', 'voucherNumber voucherType totalDebit totalCredit status')
      .lean();

    if (!order) {
      throw ApiError.notFound('Company Mall order not found.');
    }

    return ApiResponse.success(res, order, 'Company Mall order details retrieved successfully');
  } catch (error) {
    next(error);
  }
};

function sanitizeOrderForDealer(order) {
  return {
    _id: order._id,
    sourceSystem: order.sourceSystem,
    channel: order.channel,
    externalOrderId: order.externalOrderId,
    externalOrderNumber: order.externalOrderNumber,
    orderDate: order.orderDate,
    companySeller: order.companySellerId,
    dealerSupplierParty: order.dealerSupplierPartyId,
    purchaseOrder: order.purchaseOrderId,
    items: (order.items || []).map((it) => ({
      externalLineId: it.externalLineId,
      externalProductId: it.externalProductId,
      skuCode: it.skuCode,
      productName: it.productName,
      packSize: it.packSize,
      shadeCode: it.shadeCode,
      shadeName: it.shadeName,
      dealerProductId: it.dealerProductId,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      gstRate: it.gstRate,
      taxableAmount: it.taxableAmount,
      cgstAmount: it.cgstAmount,
      sgstAmount: it.sgstAmount,
      igstAmount: it.igstAmount,
      lineTotal: it.lineTotal
    })),
    totals: order.totals,
    payment: {
      paymentStatus: order.payment?.paymentStatus || 'PENDING',
      currency: order.payment?.currency || 'INR',
      paymentMode: order.payment?.paymentMode || '',
      gatewayProvider: order.payment?.gatewayProvider || '',
      buyerPaymentRef: order.payment?.buyerPaymentRef || '',
      capturedAmount: order.payment?.capturedAmount || 0,
      capturedAt: order.payment?.capturedAt || null
    },
    dispatch: order.dispatch?.companyInvoiceId
      ? {
          dispatchedAt: order.dispatch.dispatchedAt,
          companyInvoiceNumber: order.dispatch.companyInvoiceNumber,
          invoiceGrandTotal: order.dispatch.invoiceGrandTotal,
          isInterState: order.dispatch.isInterState,
          batches: (order.dispatch.batches || []).map((b) => ({
            externalLineId: b.externalLineId,
            externalProductId: b.externalProductId,
            dealerProductId: b.dealerProductId,
            productName: b.productName,
            packSize: b.packSize,
            shadeCode: b.shadeCode,
            shadeName: b.shadeName,
            batchNumber: b.batchNumber,
            dispatchedQuantity: b.dispatchedQuantity,
            unitPrice: b.unitPrice,
            gstRate: b.gstRate
          }))
        }
      : null,
    grn: order.grn?.dealerPurchaseId ? order.grn : null,
    cancellation: order.cancellation || null,
    status: order.status,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt
  };
}

/**
 * GET /api/v1/integrations/mall/dealer/orders
 * Strictly scoped to authenticated Dealer (dealerSellerId === req.sellerId).
 * Hides Company-internal clearing vouchers and Company-internal party/product IDs.
 */
export const getDealerMallOrders = async (req, res, next) => {
  try {
    const { status, externalOrderId, limit = 50 } = req.query;
    const query = { sourceSystem: 'MALL_APP', dealerSellerId: req.sellerId };
    if (status && String(status).toUpperCase() !== 'ALL') {
      query.status = String(status).toUpperCase();
    }
    if (externalOrderId && String(externalOrderId).trim()) {
      query.externalOrderId = String(externalOrderId).trim();
    }

    const orders = await ExternalOrder.find(query)
      .populate('companySellerId', 'businessName gstin stateCode stateName')
      .populate('dealerSupplierPartyId', 'name gstin phone')
      .populate('purchaseOrderId', 'poNumber status grandTotal')
      .sort({ createdAt: -1 })
      .limit(Math.min(200, Math.max(1, Number(limit) || 50)))
      .lean();

    return ApiResponse.success(
      res,
      orders.map(sanitizeOrderForDealer),
      'Dealer Mall orders retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/integrations/mall/dealer/orders/:id
 */
export const getDealerMallOrderById = async (req, res, next) => {
  try {
    const param = String(req.params.id || '').trim();
    const idFilter = mongoose.Types.ObjectId.isValid(param)
      ? { $or: [{ _id: param }, { externalOrderId: param }] }
      : { externalOrderId: param };

    const order = await ExternalOrder.findOne({
      sourceSystem: 'MALL_APP',
      dealerSellerId: req.sellerId,
      ...idFilter
    })
      .populate('companySellerId', 'businessName gstin stateCode stateName')
      .populate('dealerSupplierPartyId', 'name gstin phone')
      .populate('purchaseOrderId', 'poNumber status grandTotal')
      .lean();

    if (!order) {
      throw ApiError.notFound('Dealer Mall order not found.');
    }

    return ApiResponse.success(
      res,
      sanitizeOrderForDealer(order),
      'Dealer Mall order details retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/integrations/mall/company/orders/:id/dispatch
 * Authenticated Company Admin / Operations ERP action:
 * Allocates Company batches -> atomically deducts Company stock (SALE_OUT) ->
 * issues Company GST Tax Invoice & adjusts pre-invoice Advance from Customers.
 */
export const dispatchCompanyMallOrderAction = async (req, res, next) => {
  try {
    const companySellerId = await resolveManufacturerSellerId(req);
    if (!companySellerId) {
      throw ApiError.notFound('Active Manufacturer Company seller organization not found.');
    }

    const companySeller = await Seller.findById(companySellerId);
    if (!companySeller || companySeller.sellerType !== SELLER_TYPES.MANUFACTURER) {
      throw ApiError.forbidden('Only the active Company (MANUFACTURER) tenant can dispatch Mall orders.');
    }

    const param = String(req.params.id || '').trim();
    const idFilter = mongoose.Types.ObjectId.isValid(param)
      ? { $or: [{ _id: param }, { externalOrderId: param }] }
      : { externalOrderId: param };

    const externalOrder = await ExternalOrder.findOne({
      sourceSystem: 'MALL_APP',
      companySellerId,
      ...idFilter
    });

    if (!externalOrder) {
      throw ApiError.notFound('Company Mall order not found.');
    }

    const result = await dispatchCompanyMallOrder({
      externalOrder,
      companySeller,
      user: req.user,
      ipAddress: req.ip,
      dispatchPayload: req.body || {}
    });

    return ApiResponse.created(
      res,
      {
        externalOrder: result.externalOrder,
        invoice: result.invoice,
        voucher: result.voucher
      },
      result.message
    );
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/integrations/mall/dealer/orders/:id/receive-goods
 * Authenticated Dealer ERP action (GRN):
 * Verifies physical received sellable & damaged quantities -> creates Dealer Purchase bill,
 * PURCHASE_IN / DAMAGE_IN StockMovements, and Dealer PURCHASE accounting voucher.
 */
export const receiveDealerMallGoodsAction = async (req, res, next) => {
  try {
    const param = String(req.params.id || '').trim();
    const idFilter = mongoose.Types.ObjectId.isValid(param)
      ? { $or: [{ _id: param }, { externalOrderId: param }] }
      : { externalOrderId: param };

    const externalOrder = await ExternalOrder.findOne({
      sourceSystem: 'MALL_APP',
      dealerSellerId: req.sellerId,
      ...idFilter
    });

    if (!externalOrder) {
      throw ApiError.notFound('Dealer Mall order not found.');
    }

    const result = await receiveDealerMallGoods({
      externalOrder,
      dealerSeller: req.seller,
      user: req.user,
      ipAddress: req.ip,
      grnPayload: req.body || {}
    });

    return ApiResponse.created(
      res,
      {
        externalOrder: sanitizeOrderForDealer(result.externalOrder.toObject ? result.externalOrder.toObject() : result.externalOrder),
        purchase: result.purchase,
        voucher: result.voucher
      },
      result.message
    );
  } catch (error) {
    next(error);
  }
};
