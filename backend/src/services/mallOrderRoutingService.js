import { ExternalOrder } from '../models/ExternalOrder.js';
import { ExternalOrderAuditLog } from '../models/ExternalOrderAuditLog.js';
import { ExternalProductMapping } from '../models/ExternalProductMapping.js';
import { InventoryBatch } from '../models/InventoryBatch.js';
import { Party } from '../models/Party.js';
import { Product } from '../models/Product.js';
import { Seller } from '../models/Seller.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/apiError.js';
import { SELLER_TYPES, USER_ROLES } from '../constants/roles.js';
import { createInvoiceForSeller } from './invoiceService.js';

export function mapExternalOrderStatus(rawStatus = '') {
  const s = String(rawStatus).trim().toUpperCase();
  if (s.includes('CANCEL')) return 'CANCELLED';
  if (s.includes('REFUND')) return 'REFUNDED';
  if (s.includes('DELIVER') || s.includes('COMPLETE')) return 'DELIVERED';
  if (s.includes('DISPATCH') || s.includes('SHIP')) return 'DISPATCHED';
  if (s.includes('SETTLE')) return 'SETTLED';
  if (s.includes('PAYMENT') || s.includes('CAPTURED')) return 'PAYMENT_CAPTURED';
  return 'ACCEPTED';
}

export async function recordOrderAuditEvent({
  order,
  eventType,
  previousStatus = '',
  newStatus = '',
  user = null,
  reason = '',
  source = 'SYSTEM',
  metadata = null
}) {
  if (!order?._id || !order?.companySellerId) return null;
  return ExternalOrderAuditLog.create({
    orderId: order._id,
    externalOrderId: order.externalOrderId,
    companySellerId: order.companySellerId,
    sellerId: order.distributorSellerId || order.dealerSellerId || order.companySellerId,
    eventType,
    previousStatus,
    newStatus,
    userId: user?._id || null,
    userRole: user?.role || 'SYSTEM',
    reason,
    source,
    metadata
  });
}

async function buildActivePartnerMaps() {
  const [sellers, users] = await Promise.all([
    Seller.find({
      sellerType: { $in: [SELLER_TYPES.DISTRIBUTOR, SELLER_TYPES.DEALER] },
      status: 'ACTIVE'
    })
      .select('_id businessName tradeName sellerType gstin stateCode stateName contact address')
      .lean(),
    User.find({
      role: { $in: [USER_ROLES.DISTRIBUTOR, USER_ROLES.DEALER] },
      status: 'ACTIVE'
    })
      .select('email sellerId role')
      .lean()
  ]);

  const sellerById = new Map(sellers.map((s) => [s._id.toString(), s]));
  const distributorsByEmail = new Map();
  const dealersByEmail = new Map();

  for (const s of sellers) {
    const email = String(s.contact?.email || '').trim().toLowerCase();
    if (email) {
      if (s.sellerType === SELLER_TYPES.DISTRIBUTOR) distributorsByEmail.set(email, s);
      if (s.sellerType === SELLER_TYPES.DEALER) dealersByEmail.set(email, s);
    }
  }

  for (const u of users) {
    const email = String(u.email || '').trim().toLowerCase();
    const s = u.sellerId ? sellerById.get(u.sellerId.toString()) : null;
    if (!email || !s) continue;
    if (s.sellerType === SELLER_TYPES.DISTRIBUTOR && !distributorsByEmail.has(email)) {
      distributorsByEmail.set(email, s);
    }
    if (s.sellerType === SELLER_TYPES.DEALER && !dealersByEmail.has(email)) {
      dealersByEmail.set(email, s);
    }
  }

  return { distributorsByEmail, dealersByEmail };
}

export function resolveOrderRouting(
  ord,
  { distributorsByEmail, dealersByEmail, fallbackRole = '', fallbackSellerId = null }
) {
  const dealerEmail = String(ord.dealerEmail || '').trim().toLowerCase();
  const matchedDealer = dealerEmail ? dealersByEmail.get(dealerEmail) : null;
  const dealerSellerId =
    matchedDealer?._id || (fallbackRole === USER_ROLES.DEALER ? fallbackSellerId : null);

  const assignedEmail = String(
    ord.assignedDistributorEmail || ord.previousAssignedDistributorEmail || ''
  )
    .trim()
    .toLowerCase();
  const matchedDistributor = assignedEmail ? distributorsByEmail.get(assignedEmail) : null;

  const isCancelled = mapExternalOrderStatus(ord.status) === 'CANCELLED';
  const isCompleted = ['DELIVERED', 'SETTLED'].includes(mapExternalOrderStatus(ord.status));

  const isCompanyPurchaseOrder = ord.sourceCollection === 'companyPurchaseOrders';
  const isCompanyFallback =
    !isCompanyPurchaseOrder &&
    (Boolean(ord.takenOverByAdmin) ||
      (ord.fulfilmentOwner === 'COMPANY' &&
        (Boolean(ord.previousAssignedDistributorEmail) ||
          ord.previousFulfilmentOwner === 'DISTRIBUTOR' ||
          ord.orderStatusCode === 'COMPANY_ACCEPTED')));

  if (isCompanyPurchaseOrder) {
    const distSellerId =
      matchedDistributor?._id ||
      (dealerEmail && distributorsByEmail.get(dealerEmail)?._id) ||
      (fallbackRole === USER_ROLES.DISTRIBUTOR ? fallbackSellerId : null);

    return {
      channel: 'COMPANY_TO_DISTRIBUTOR',
      dealerSellerId: null,
      distributorSellerId: distSellerId,
      distributorEmail: assignedEmail || dealerEmail,
      distributorName: matchedDistributor?.businessName || '',
      assignedDistributorEmail: assignedEmail || dealerEmail,
      fulfilmentOwner: 'COMPANY',
      billingResponsibility: 'COMPANY',
      routingStatus: isCancelled ? 'CANCELLED' : isCompleted ? 'COMPLETED' : 'COMPANY_PROCESSING',
      companyFallback: { isFallback: false }
    };
  }

  if (isCompanyFallback) {
    return {
      channel: 'COMPANY_TO_DEALER',
      dealerSellerId,
      distributorSellerId: matchedDistributor?._id || null,
      distributorEmail: assignedEmail,
      distributorName: matchedDistributor?.businessName || '',
      assignedDistributorEmail: assignedEmail,
      fulfilmentOwner: 'COMPANY',
      billingResponsibility: 'COMPANY',
      routingStatus: isCancelled
        ? 'CANCELLED'
        : isCompleted
          ? 'COMPLETED'
          : ord.orderStatusCode === 'COMPANY_ACCEPTED'
            ? 'COMPANY_PROCESSING'
            : 'COMPANY_FALLBACK',
      companyFallback: {
        isFallback: true,
        triggeredAt: ord.takeoverAt ? new Date(ord.takeoverAt) : new Date(),
        triggeredByEmail: ord.takeoverByEmail || '',
        reason: ord.takeoverReason || 'NTP Company Fallback',
        previousDistributorEmail: ord.previousAssignedDistributorEmail || assignedEmail
      }
    };
  }

  if (ord.fulfilmentOwner === 'DISTRIBUTOR' || Boolean(assignedEmail)) {
    const distAccepted = String(ord.orderStatusCode || '').includes('DISTRIBUTOR_ACCEPTED');
    return {
      channel: 'DISTRIBUTOR_TO_DEALER',
      dealerSellerId,
      distributorSellerId:
        matchedDistributor?._id || (fallbackRole === USER_ROLES.DISTRIBUTOR ? fallbackSellerId : null),
      distributorEmail: assignedEmail,
      distributorName: matchedDistributor?.businessName || '',
      assignedDistributorEmail: assignedEmail,
      fulfilmentOwner: 'DISTRIBUTOR',
      billingResponsibility: matchedDistributor || fallbackRole === USER_ROLES.DISTRIBUTOR ? 'DISTRIBUTOR' : 'UNASSIGNED',
      routingStatus: isCancelled
        ? 'CANCELLED'
        : isCompleted
          ? 'COMPLETED'
          : distAccepted
            ? 'DISTRIBUTOR_ACCEPTED'
            : 'WAITING_FOR_DISTRIBUTOR',
      companyFallback: { isFallback: false }
    };
  }

  return {
    channel: 'COMPANY_TO_DEALER',
    dealerSellerId,
    distributorSellerId: null,
    distributorEmail: '',
    distributorName: '',
    assignedDistributorEmail: '',
    fulfilmentOwner: 'COMPANY',
    billingResponsibility: 'COMPANY',
    routingStatus: isCancelled ? 'CANCELLED' : isCompleted ? 'COMPLETED' : 'COMPANY_PROCESSING',
    companyFallback: { isFallback: false }
  };
}

export async function syncNormalizedOrdersToExternalOrders({
  orders = [],
  companySellerId,
  fallbackRole = '',
  fallbackSellerId = null,
  user = null
}) {
  if (!Array.isArray(orders) || orders.length === 0 || !companySellerId) {
    return { syncedCount: 0, orders: [] };
  }

  const { distributorsByEmail, dealersByEmail } = await buildActivePartnerMaps();
  let syncedCount = 0;
  const touchedOrders = [];

  for (const ord of orders) {
    const extOrderId = String(ord.externalOrderId || '').trim();
    if (!extOrderId) continue;

    const routing = resolveOrderRouting(ord, {
      distributorsByEmail,
      dealersByEmail,
      fallbackRole,
      fallbackSellerId
    });

    const mappedStatus = mapExternalOrderStatus(ord.status);
    const grandTotal = Number(ord.totals?.grandTotal || 0);
    const paymentStatus = ['PENDING', 'CAPTURED', 'FAILED', 'REFUNDED'].includes(
      String(ord.paymentStatus || '').toUpperCase()
    )
      ? String(ord.paymentStatus).toUpperCase()
      : 'PENDING';

    const existing = await ExternalOrder.findOne({
      sourceSystem: 'MALL_APP',
      externalOrderId: extOrderId
    });

    if (existing) {
      const prevRoutingStatus = existing.routingStatus;
      existing.externalOrderNumber = String(ord.externalOrderNumber || existing.externalOrderNumber || extOrderId).trim();
      existing.sourceOrderId = extOrderId;
      existing.sourceOrderStatus = String(ord.status || existing.sourceOrderStatus || '').trim();
      existing.dealerName = ord.dealerName || existing.dealerName || '';
      existing.dealerEmail = ord.dealerEmail || existing.dealerEmail || '';
      existing.dealerMobile = ord.dealerMobile || existing.dealerMobile || '';
      existing.dealerExternalUid = ord.dealerUid || existing.dealerExternalUid || '';
      existing.district = ord.district || existing.district || '';
      existing.state = ord.state || existing.state || '';
      existing.districtKey = ord.districtKey || existing.districtKey || '';
      existing.pincode = ord.pincode || existing.pincode || '';
      existing.assignedDistributorEmail = routing.assignedDistributorEmail || existing.assignedDistributorEmail || '';
      existing.distributorEmail = routing.distributorEmail || existing.distributorEmail || '';
      existing.distributorName = routing.distributorName || existing.distributorName || '';
      if (!existing.dealerSellerId && routing.dealerSellerId) {
        existing.dealerSellerId = routing.dealerSellerId;
      }
      if (!existing.distributorSellerId && routing.distributorSellerId) {
        existing.distributorSellerId = routing.distributorSellerId;
      }

      // Preserve PaintERP-side invoice/GRN completion & local distributor rejection fallback
      const alreadyInvoicedOrCompleted = Boolean(existing.invoiceId) || existing.routingStatus === 'INVOICED' || existing.routingStatus === 'COMPLETED';
      const localFallbackAlreadyTriggered =
        existing.companyFallback?.isFallback &&
        ['DISTRIBUTOR_REJECTED', 'DISTRIBUTOR_UNABLE_TO_FULFIL', 'COMPANY_FALLBACK'].includes(existing.routingStatus);

      if (!alreadyInvoicedOrCompleted && !localFallbackAlreadyTriggered) {
        existing.channel = routing.channel;
        existing.fulfilmentOwner = routing.fulfilmentOwner;
        existing.billingResponsibility = routing.billingResponsibility;
        if (routing.companyFallback?.isFallback || existing.distributorDecision?.decision === 'PENDING') {
          existing.routingStatus = routing.routingStatus;
        }
        if (routing.companyFallback?.isFallback) {
          existing.companyFallback = routing.companyFallback;
        }
      }

      if (!existing.grn?.dealerPurchaseId && !['DELIVERED', 'SETTLED'].includes(existing.status)) {
        existing.status = mappedStatus;
        existing.totals = {
          ...(existing.totals || {}),
          currency: 'INR',
          taxableTotal: Number(ord.totals?.taxableTotal ?? existing.totals?.taxableTotal ?? 0),
          cgstTotal: Number(ord.totals?.cgstTotal ?? existing.totals?.cgstTotal ?? 0),
          sgstTotal: Number(ord.totals?.sgstTotal ?? existing.totals?.sgstTotal ?? 0),
          igstTotal: Number(ord.totals?.igstTotal ?? existing.totals?.igstTotal ?? 0),
          grandTotal: grandTotal || existing.totals?.grandTotal || 0
        };
        existing.payment = {
          ...(existing.payment || {}),
          paymentStatus,
          capturedAmount: paymentStatus === 'CAPTURED' ? grandTotal : existing.payment?.capturedAmount || 0
        };
      }

      existing.syncStatus = 'SYNCED';
      existing.syncedAt = new Date();
      existing.lastEventAt = new Date();
      await existing.save();

      if (prevRoutingStatus !== existing.routingStatus && existing.routingStatus === 'COMPANY_FALLBACK') {
        await recordOrderAuditEvent({
          order: existing,
          eventType: 'COMPANY_FALLBACK',
          previousStatus: prevRoutingStatus,
          newStatus: existing.routingStatus,
          user,
          reason: existing.companyFallback?.reason || 'NTP Company Fallback',
          source: 'NTP_SYNC'
        });
      }

      syncedCount += 1;
      touchedOrders.push(existing);
      continue;
    }

    const items = Array.isArray(ord.items)
      ? ord.items.map((it) => ({
          externalLineId: String(it.externalLineId || '').trim(),
          externalProductId: String(it.externalProductId || it.skuCode || 'UNKNOWN').trim(),
          skuCode: String(it.skuCode || '').trim().toUpperCase(),
          productName: String(it.productName || 'Mall Product').trim(),
          packSize: String(it.packSize || '1L').trim(),
          shadeCode: String(it.shadeCode || '').trim(),
          shadeName: String(it.shadeName || '').trim(),
          hsnCode: String(it.hsnCode || '3209').trim(),
          quantity: Math.max(1, Number(it.quantity) || 1),
          unitPrice: Math.max(0, Number(it.unitPrice) || 0),
          discountPercent: Number(it.discountPercent || 0),
          gstRate: Number(it.gstRate ?? 18),
          lineTotal: Number(it.lineTotal || (Number(it.quantity) || 1) * (Number(it.unitPrice) || 0))
        }))
      : [];

    const created = await ExternalOrder.create({
      sourceSystem: 'MALL_APP',
      channel: routing.channel,
      sourceOrderId: extOrderId,
      sourceOrderStatus: String(ord.status || '').trim(),
      externalOrderId: extOrderId,
      externalOrderNumber: String(ord.externalOrderNumber || extOrderId).trim(),
      orderDate: ord.orderDate ? new Date(ord.orderDate) : new Date(),
      companySellerId,
      dealerSellerId: routing.dealerSellerId,
      distributorSellerId: routing.distributorSellerId,
      dealerName: ord.dealerName || '',
      dealerEmail: ord.dealerEmail || '',
      dealerMobile: ord.dealerMobile || '',
      dealerExternalUid: ord.dealerUid || '',
      distributorName: routing.distributorName || '',
      distributorEmail: routing.distributorEmail || '',
      assignedDistributorEmail: routing.assignedDistributorEmail || '',
      district: ord.district || '',
      state: ord.state || '',
      districtKey: ord.districtKey || '',
      pincode: ord.pincode || '',
      fulfilmentOwner: routing.fulfilmentOwner,
      routingStatus: routing.routingStatus,
      billingResponsibility: routing.billingResponsibility,
      companyFallback: routing.companyFallback,
      items,
      totals: {
        currency: 'INR',
        taxableTotal: Number(ord.totals?.taxableTotal || 0),
        cgstTotal: Number(ord.totals?.cgstTotal || 0),
        sgstTotal: Number(ord.totals?.sgstTotal || 0),
        igstTotal: Number(ord.totals?.igstTotal || 0),
        grandTotal
      },
      payment: {
        paymentStatus,
        currency: 'INR',
        paymentMode: String(ord.paymentMode || '').trim(),
        gatewayProvider: String(ord.gatewayProvider || '').trim(),
        gatewayPaymentId: ord.gatewayPaymentId || undefined,
        capturedAmount: paymentStatus === 'CAPTURED' ? grandTotal : 0,
        capturedAt: paymentStatus === 'CAPTURED' ? new Date() : null
      },
      status: mappedStatus,
      syncStatus: 'SYNCED',
      syncedAt: new Date(),
      lastEventAt: new Date()
    });

    await recordOrderAuditEvent({
      order: created,
      eventType: 'ORDER_RECEIVED',
      newStatus: created.routingStatus,
      user,
      reason: 'Synced from Nature Tree Paints',
      source: 'NTP_SYNC'
    });
    if (created.district) {
      await recordOrderAuditEvent({
        order: created,
        eventType: 'DISTRICT_IDENTIFIED',
        newStatus: created.district,
        user,
        reason: `District: ${created.district}${created.state ? `, ${created.state}` : ''}`,
        source: 'NTP_SYNC'
      });
    }
    if (created.assignedDistributorEmail) {
      await recordOrderAuditEvent({
        order: created,
        eventType: 'DISTRIBUTOR_ASSIGNED',
        newStatus: created.assignedDistributorEmail,
        user,
        reason: `Assigned distributor: ${created.assignedDistributorEmail}`,
        source: 'NTP_SYNC'
      });
    }
    if (created.companyFallback?.isFallback) {
      await recordOrderAuditEvent({
        order: created,
        eventType: 'COMPANY_FALLBACK',
        previousStatus: 'WAITING_FOR_DISTRIBUTOR',
        newStatus: created.routingStatus,
        user,
        reason: created.companyFallback.reason || 'NTP Company Fallback',
        source: 'NTP_SYNC'
      });
    }

    syncedCount += 1;
    touchedOrders.push(created);
  }

  return { syncedCount, orders: touchedOrders };
}

export async function acceptDistributorDealerOrder({ orderId, distributorSellerId, user }) {
  const order = await ExternalOrder.findOne({
    _id: orderId,
    sourceSystem: 'MALL_APP',
    distributorSellerId
  });
  if (!order) {
    throw ApiError.notFound('Assigned dealer order not found for your distributor account.');
  }
  if (order.channel !== 'DISTRIBUTOR_TO_DEALER' || order.fulfilmentOwner !== 'DISTRIBUTOR') {
    throw ApiError.conflict(
      `Order is currently owned by ${order.fulfilmentOwner} (${order.routingStatus}) and cannot be accepted by distributor.`
    );
  }
  if (['INVOICED', 'COMPLETED', 'CANCELLED'].includes(order.routingStatus)) {
    throw ApiError.conflict(`Order is already ${order.routingStatus}.`);
  }

  const prev = order.routingStatus;
  order.routingStatus = 'DISTRIBUTOR_ACCEPTED';
  order.billingResponsibility = 'DISTRIBUTOR';
  order.distributorDecision = {
    decision: 'ACCEPTED',
    decidedAt: new Date(),
    decidedBy: user._id,
    reason: 'Accepted by district distributor'
  };
  await order.save();

  await recordOrderAuditEvent({
    order,
    eventType: 'DISTRIBUTOR_ACCEPTED',
    previousStatus: prev,
    newStatus: order.routingStatus,
    user,
    reason: 'Distributor accepted district dealer order',
    source: 'DISTRIBUTOR_ACTION'
  });

  return order;
}

export async function rejectDistributorDealerOrder({
  orderId,
  distributorSellerId,
  user,
  reason = '',
  unableToFulfil = false
}) {
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw ApiError.badRequest('Rejection or unable-to-fulfil reason is required.');
  }

  const order = await ExternalOrder.findOne({
    _id: orderId,
    sourceSystem: 'MALL_APP',
    distributorSellerId
  });
  if (!order) {
    throw ApiError.notFound('Assigned dealer order not found for your distributor account.');
  }
  if (order.invoiceId || ['INVOICED', 'COMPLETED', 'CANCELLED'].includes(order.routingStatus)) {
    throw ApiError.conflict(`Cannot reject order in status ${order.routingStatus}.`);
  }

  const prev = order.routingStatus;
  const decisionType = unableToFulfil ? 'UNABLE_TO_FULFIL' : 'REJECTED';
  const intermediateStatus = unableToFulfil ? 'DISTRIBUTOR_UNABLE_TO_FULFIL' : 'DISTRIBUTOR_REJECTED';

  order.distributorDecision = {
    decision: decisionType,
    decidedAt: new Date(),
    decidedBy: user._id,
    reason: cleanReason
  };
  order.channel = 'COMPANY_TO_DEALER';
  order.fulfilmentOwner = 'COMPANY';
  order.billingResponsibility = 'COMPANY';
  order.routingStatus = 'COMPANY_FALLBACK';
  order.companyFallback = {
    isFallback: true,
    triggeredAt: new Date(),
    triggeredByEmail: user.email || '',
    reason: cleanReason,
    previousDistributorEmail: order.assignedDistributorEmail || order.distributorEmail || ''
  };
  await order.save();

  await recordOrderAuditEvent({
    order,
    eventType: intermediateStatus,
    previousStatus: prev,
    newStatus: intermediateStatus,
    user,
    reason: cleanReason,
    source: 'DISTRIBUTOR_ACTION'
  });
  await recordOrderAuditEvent({
    order,
    eventType: 'COMPANY_FALLBACK',
    previousStatus: intermediateStatus,
    newStatus: 'COMPANY_FALLBACK',
    user,
    reason: `Fallback to Company: ${cleanReason}`,
    source: 'DISTRIBUTOR_ACTION'
  });
  await recordOrderAuditEvent({
    order,
    eventType: 'BILLING_OWNER_IDENTIFIED',
    previousStatus: 'DISTRIBUTOR',
    newStatus: 'COMPANY',
    user,
    reason: 'Billing responsibility transferred to Company after distributor fallback',
    source: 'SYSTEM'
  });

  return order;
}

export async function checkOrderStockAvailability({ orderId, sellerId }) {
  const order = await ExternalOrder.findOne({
    _id: orderId,
    sourceSystem: 'MALL_APP',
    $or: [{ companySellerId: sellerId }, { distributorSellerId: sellerId }]
  }).lean();

  if (!order) {
    throw ApiError.notFound('Order not found for your account.');
  }

  const itemChecks = [];
  let allSufficient = true;

  for (const item of order.items || []) {
    const product = await Product.findOne({
      sellerId,
      $or: [
        ...(item.skuCode ? [{ skuCode: item.skuCode }] : []),
        { name: new RegExp(`^${String(item.productName || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
      ]
    })
      .select('_id name skuCode')
      .lean();

    let availableQty = 0;
    let batches = [];
    if (product) {
      batches = await InventoryBatch.find({
        sellerId,
        productId: product._id,
        status: 'ACTIVE',
        availableQuantity: { $gt: 0 }
      })
        .select('_id batchNumber packSize availableQuantity')
        .sort({ expDate: 1, createdAt: 1 })
        .lean();
      availableQty = batches.reduce((s, b) => s + (Number(b.availableQuantity) || 0), 0);
    }

    const requiredQty = Number(item.quantity) || 1;
    const sufficient = availableQty >= requiredQty;
    if (!sufficient) allSufficient = false;

    itemChecks.push({
      productName: item.productName,
      packSize: item.packSize,
      skuCode: item.skuCode,
      requiredQty,
      availableQty,
      sufficient,
      matchedProductId: product?._id || null,
      suggestedBatchId: batches[0]?._id || null
    });
  }

  return {
    orderId: order._id,
    externalOrderId: order.externalOrderId,
    allSufficient,
    items: itemChecks
  };
}

/**
 * Generates GST Tax Invoice under the verified billing owner (Distributor OR Company).
 * Enforces strict tenant isolation, stock deduction, GST calculation, double-entry accounting,
 * and duplicate-invoice prevention.
 */
export async function generateGstInvoiceForRoutedOrder({
  orderId,
  actorSeller,
  user,
  ipAddress = ''
}) {
  const order = await ExternalOrder.findOne({
    _id: orderId,
    sourceSystem: 'MALL_APP'
  });

  if (!order) {
    throw ApiError.notFound('External order not found.');
  }
  if (order.invoiceId) {
    throw ApiError.conflict(
      `Invoice ${order.invoiceNumber || order.invoiceId} has already been generated for this order.`
    );
  }
  if (order.routingStatus === 'CANCELLED' || order.status === 'CANCELLED') {
    throw ApiError.conflict('Cannot generate invoice for a cancelled order.');
  }

  const actorIdStr = actorSeller._id.toString();

  // Strict billing responsibility verification
  if (order.billingResponsibility === 'DISTRIBUTOR') {
    if (
      actorSeller.sellerType !== SELLER_TYPES.DISTRIBUTOR ||
      !order.distributorSellerId ||
      order.distributorSellerId.toString() !== actorIdStr
    ) {
      throw ApiError.forbidden(
        'Only the assigned District Distributor can invoice this order.'
      );
    }
    if (!['WAITING_FOR_DISTRIBUTOR', 'DISTRIBUTOR_ACCEPTED'].includes(order.routingStatus)) {
      throw ApiError.conflict(`Order cannot be invoiced by distributor in status ${order.routingStatus}.`);
    }
  } else if (order.billingResponsibility === 'COMPANY') {
    if (
      actorSeller.sellerType !== SELLER_TYPES.MANUFACTURER ||
      order.companySellerId.toString() !== actorIdStr
    ) {
      throw ApiError.forbidden(
        'Only Company Admin / Manufacturer can invoice a Company-fulfilled or Fallback order.'
      );
    }
  } else {
    throw ApiError.conflict('Billing responsibility is UNASSIGNED for this order.');
  }

  // Resolve or create Dealer Party (CUSTOMER) under the billing owner's sellerId
  const dealerEmail = String(order.dealerEmail || '').trim().toLowerCase();
  const dealerSeller = order.dealerSellerId
    ? await Seller.findById(order.dealerSellerId).lean()
    : null;

  let customerParty = await Party.findOne({
    sellerId: actorSeller._id,
    $or: [
      ...(order.dealerSellerId ? [{ linkedSellerId: order.dealerSellerId }] : []),
      ...(dealerEmail ? [{ email: dealerEmail }] : [])
    ]
  });

  if (!customerParty) {
    customerParty = await Party.create({
      sellerId: actorSeller._id,
      name: order.dealerName || dealerSeller?.businessName || 'NTP Dealer',
      tradeName: dealerSeller?.tradeName || order.dealerName || '',
      partyType: 'DEALER',
      gstin: dealerSeller?.gstin || undefined,
      stateCode: dealerSeller?.stateCode || actorSeller.stateCode || '23',
      stateName: order.state || dealerSeller?.stateName || actorSeller.stateName || 'Madhya Pradesh',
      phone: order.dealerMobile || dealerSeller?.contact?.phone || '9999999999',
      email: dealerEmail || dealerSeller?.contact?.email || '',
      linkedSellerId: order.dealerSellerId || null,
      status: 'ACTIVE'
    });
  }

  // Resolve seller-owned Products & InventoryBatches for every line item
  const invoiceItems = [];
  for (const item of order.items || []) {
    let product = null;
    if (item.externalProductId) {
      const mapping = await ExternalProductMapping.findOne({
        sourceSystem: 'MALL_APP',
        sellerId: actorSeller._id,
        externalProductId: item.externalProductId
      }).lean();
      if (mapping?.productId) {
        product = await Product.findOne({ _id: mapping.productId, sellerId: actorSeller._id }).lean();
      }
    }

    if (!product) {
      product = await Product.findOne({
        sellerId: actorSeller._id,
        $or: [
          ...(item.skuCode ? [{ skuCode: item.skuCode }] : []),
          { name: new RegExp(`^${String(item.productName || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
        ]
      }).lean();
    }

    if (!product) {
      throw ApiError.badRequest(
        `Product '${item.productName}' is not found in ${actorSeller.businessName}'s catalog. Please add/map it with stock before invoicing.`
      );
    }

    const reqQty = Math.max(1, Number(item.quantity) || 1);
    const batch = await InventoryBatch.findOne({
      sellerId: actorSeller._id,
      productId: product._id,
      status: 'ACTIVE',
      availableQuantity: { $gte: reqQty }
    })
      .sort({ expDate: 1, createdAt: 1 })
      .lean();

    if (!batch) {
      throw ApiError.badRequest(
        `Insufficient stock for '${item.productName}' (required ${reqQty}) under ${actorSeller.businessName}.`
      );
    }

    // NTP prices are often GST-inclusive; compute pre-tax unitPrice if tax was inclusive
    const gstRate = Number(item.gstRate ?? 18);
    const lineTotal = Number(item.lineTotal || reqQty * Number(item.unitPrice || 0));
    const taxableLine = Number(
      (order.totals?.taxableTotal && (order.items?.length || 0) === 1
        ? order.totals.taxableTotal
        : lineTotal / (1 + gstRate / 100)
      ).toFixed(2)
    );
    const unitPriceExclusive = Number((taxableLine / reqQty).toFixed(2));

    invoiceItems.push({
      productId: product._id,
      batchId: batch._id,
      packSize: batch.packSize || item.packSize || 'Standard',
      shadeCode: batch.shadeCode || item.shadeCode || '',
      shadeName: batch.shadeName || item.shadeName || '',
      quantity: reqQty,
      unitPrice: unitPriceExclusive,
      discountPercent: Number(item.discountPercent || 0),
      gstRate
    });
  }

  const invResult = await createInvoiceForSeller({
    sellerId: actorSeller._id,
    seller: actorSeller,
    user,
    ipAddress,
    payload: {
      partyId: customerParty._id.toString(),
      invoiceDate: new Date(),
      items: invoiceItems,
      paidAmount: 0,
      paymentMode: 'CREDIT',
      clientRequestId: `MALL_ROUTED_INV_${order.externalOrderId}`,
      notes: `GST Invoice for NTP Order ${order.externalOrderNumber || order.externalOrderId} (${order.district || 'N/A'})`
    }
  });

  const prevStatus = order.routingStatus;
  order.invoiceId = invResult.invoice._id;
  order.invoiceNumber = invResult.invoice.invoiceNumber;
  order.routingStatus = 'INVOICED';
  order.dispatch = {
    ...(order.dispatch || {}),
    dispatchedAt: new Date(),
    dispatchedBy: user._id,
    companyInvoiceId: invResult.invoice._id,
    companyInvoiceNumber: invResult.invoice.invoiceNumber,
    invoiceGrandTotal: invResult.invoice.grandTotal
  };
  await order.save();

  await recordOrderAuditEvent({
    order,
    eventType: 'INVOICE_GENERATED',
    previousStatus: prevStatus,
    newStatus: 'INVOICED',
    user,
    reason: `GST Invoice ${invResult.invoice.invoiceNumber} generated by ${actorSeller.sellerType}`,
    source: 'BILLING',
    metadata: {
      invoiceId: invResult.invoice._id,
      invoiceNumber: invResult.invoice.invoiceNumber,
      grandTotal: invResult.invoice.grandTotal,
      billingOwner: actorSeller.sellerType
    }
  });

  return {
    externalOrder: order,
    invoice: invResult.invoice,
    voucher: invResult.voucher
  };
}
