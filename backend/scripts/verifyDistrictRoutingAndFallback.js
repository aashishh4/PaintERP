import http from 'node:http';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';
import { Party } from '../src/models/Party.js';
import { Product } from '../src/models/Product.js';
import { InventoryBatch } from '../src/models/InventoryBatch.js';
import { Invoice } from '../src/models/Invoice.js';
import { Voucher } from '../src/models/Voucher.js';
import { StockMovement } from '../src/models/StockMovement.js';
import { ExternalOrder } from '../src/models/ExternalOrder.js';
import { ExternalOrderAuditLog } from '../src/models/ExternalOrderAuditLog.js';
import { seedDefaultChartOfAccounts } from '../src/services/chartOfAccountsService.js';
import { syncNormalizedOrdersToExternalOrders } from '../src/services/mallOrderRoutingService.js';
import { USER_ROLES } from '../src/constants/roles.js';

let passed = 0;
let failed = 0;

function assert(cond, label, details = '') {
  if (cond) {
    console.log(`  [PASS] ${label}`);
    passed += 1;
  } else {
    console.error(`  [FAIL] ${label}${details ? ` — ${details}` : ''}`);
    failed += 1;
  }
}

const signToken = (user) =>
  jwt.sign(
    {
      userId: user._id.toString(),
      role: user.role,
      sellerId: user.sellerId ? user.sellerId.toString() : null
    },
    ENV.JWT_SECRET,
    { expiresIn: '1h' }
  );

async function httpRequest(baseUrl, method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, data: json };
}

async function runTests() {
  await mongoose.connect(ENV.MONGODB_URI);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const ts = Date.now();
  const createdSellers = [];
  const createdUsers = [];
  const createdExtOrderIds = [];

  try {
    const companyAdmin = await User.findOne({ email: 'admin@painterp.com', status: 'ACTIVE' }) ||
      (await User.findOne({ role: USER_ROLES.SUPER_ADMIN, status: 'ACTIVE' }));
    const companySeller = companyAdmin?.sellerId
      ? await Seller.findById(companyAdmin.sellerId)
      : await Seller.findOne({ sellerType: 'MANUFACTURER', status: 'ACTIVE' });
    assert(Boolean(companySeller && companyAdmin), 'Active Company Manufacturer & Super Admin found');

    const distEmail = `dist.harda.${ts}@test.local`;
    const otherDistEmail = `dist.indore.${ts}@test.local`;
    const dealerEmail = `dlr.harda.${ts}@test.local`;
    const otherDealerEmail = `dlr.bhopal.${ts}@test.local`;

    const distSeller = await Seller.create({
      businessName: `Harda Dist ${ts}`,
      sellerType: 'DISTRIBUTOR',
      gstin: '23AABCD1111A1Z5',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      contact: { email: distEmail, phone: '9800000001' },
      status: 'ACTIVE'
    });
    const otherDistSeller = await Seller.create({
      businessName: `Indore Dist ${ts}`,
      sellerType: 'DISTRIBUTOR',
      gstin: '23AABCD2222B1Z5',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      contact: { email: otherDistEmail, phone: '9800000002' },
      status: 'ACTIVE'
    });
    const dealerSeller = await Seller.create({
      businessName: `RNR Harda Dealer ${ts}`,
      sellerType: 'DEALER',
      gstin: '23AABCR3333C1Z5',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      contact: { email: dealerEmail, phone: '9800000003' },
      status: 'ACTIVE'
    });
    const otherDealerSeller = await Seller.create({
      businessName: `Other Bhopal Dealer ${ts}`,
      sellerType: 'DEALER',
      gstin: '23AABCB4444D1Z5',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      contact: { email: otherDealerEmail, phone: '9800000004' },
      status: 'ACTIVE'
    });
    createdSellers.push(distSeller._id, otherDistSeller._id, dealerSeller._id, otherDealerSeller._id);

    await seedDefaultChartOfAccounts(distSeller._id);
    await seedDefaultChartOfAccounts(companySeller._id);

    const distUser = await User.create({
      name: 'Harda Dist User',
      email: distEmail,
      passwordHash: 'Hash123!',
      role: USER_ROLES.DISTRIBUTOR,
      sellerId: distSeller._id,
      status: 'ACTIVE'
    });
    const otherDistUser = await User.create({
      name: 'Indore Dist User',
      email: otherDistEmail,
      passwordHash: 'Hash123!',
      role: USER_ROLES.DISTRIBUTOR,
      sellerId: otherDistSeller._id,
      status: 'ACTIVE'
    });
    const dealerUser = await User.create({
      name: 'Harda Dealer User',
      email: dealerEmail,
      passwordHash: 'Hash123!',
      role: USER_ROLES.DEALER,
      sellerId: dealerSeller._id,
      status: 'ACTIVE'
    });
    const otherDealerUser = await User.create({
      name: 'Other Dealer User',
      email: otherDealerEmail,
      passwordHash: 'Hash123!',
      role: USER_ROLES.DEALER,
      sellerId: otherDealerSeller._id,
      status: 'ACTIVE'
    });
    createdUsers.push(distUser._id, otherDistUser._id, dealerUser._id, otherDealerUser._id);

    // Seed matching Product + Stock under Distributor AND Company
    const prodName = `Routing Acrylic Distemper ${ts}`;
    const distProd = await Product.create({
      sellerId: distSeller._id,
      name: prodName,
      skuCode: `SKU-DIST-${ts}`,
      brand: 'Nature Tree Paints',
      category: 'INTERIOR_EMULSION',
      finish: 'MATT',
      hsnCode: '3209',
      gstRate: 18
    });
    const distBatch = await InventoryBatch.create({
      sellerId: distSeller._id,
      productId: distProd._id,
      packSize: '1 KG - CARTOON (20 NOS)',
      batchNumber: `DBATCH-${ts}`,
      quantity: 10,
      availableQuantity: 10,
      unitCost: 450,
      status: 'ACTIVE'
    });

    const compProd = await Product.create({
      sellerId: companySeller._id,
      name: prodName,
      skuCode: `SKU-DIST-${ts}`,
      brand: 'Nature Tree Paints',
      category: 'INTERIOR_EMULSION',
      finish: 'MATT',
      hsnCode: '3209',
      gstRate: 18
    });
    const compBatch = await InventoryBatch.create({
      sellerId: companySeller._id,
      productId: compProd._id,
      packSize: '1 KG - CARTOON (20 NOS)',
      batchNumber: `CBATCH-${ts}`,
      quantity: 15,
      availableQuantity: 15,
      unitCost: 400,
      status: 'ACTIVE'
    });

    const ord1Id = `route-ord1-${ts}`;
    const ord2Id = `route-ord2-${ts}`;
    const ord3Id = `route-ord3-${ts}`;
    createdExtOrderIds.push(ord1Id, ord2Id, ord3Id);

    const makeNormOrder = (id, overrides = {}) => ({
      sourceCollection: 'orders',
      externalOrderId: id,
      externalOrderNumber: `#${id.slice(-8).toUpperCase()}`,
      orderDate: new Date().toISOString(),
      status: 'Submitted',
      orderStatusCode: '',
      dealerName: `RNR Harda Dealer ${ts}`,
      dealerEmail,
      dealerMobile: '9800000003',
      district: 'Harda',
      state: 'Madhya Pradesh',
      assignedDistributorEmail: distEmail,
      fulfilmentOwner: 'DISTRIBUTOR',
      takenOverByAdmin: false,
      paymentStatus: 'PENDING',
      items: [
        {
          externalProductId: `prod_${ts}`,
          skuCode: `SKU-DIST-${ts}`,
          productName: prodName,
          packSize: '1 KG - CARTOON (20 NOS)',
          quantity: 2,
          unitPrice: 635.6,
          gstRate: 18,
          lineTotal: 1271.2
        }
      ],
      totals: {
        currency: 'INR',
        taxableTotal: 1077.29,
        cgstTotal: 96.96,
        sgstTotal: 96.96,
        igstTotal: 0,
        grandTotal: 1271.2
      },
      ...overrides
    });

    console.log('\n--- 1. Sync & Idempotency ---');
    const sync1 = await syncNormalizedOrdersToExternalOrders({
      orders: [
        makeNormOrder(ord1Id),
        makeNormOrder(ord2Id),
        makeNormOrder(ord3Id, {
          takenOverByAdmin: true,
          fulfilmentOwner: 'COMPANY',
          previousAssignedDistributorEmail: distEmail,
          takeoverReason: 'Admin approved company direct fulfillment',
          orderStatusCode: 'COMPANY_ACCEPTED'
        })
      ],
      companySellerId: companySeller._id,
      user: companyAdmin
    });
    assert(sync1.syncedCount === 3, 'Synced 3 routed orders');

    const syncDup = await syncNormalizedOrdersToExternalOrders({
      orders: [makeNormOrder(ord1Id)],
      companySellerId: companySeller._id,
      user: companyAdmin
    });
    const ord1Count = await ExternalOrder.countDocuments({ externalOrderId: ord1Id });
    assert(syncDup.syncedCount === 1 && ord1Count === 1, 'Duplicate sync does not create duplicate ExternalOrder');

    const dbOrd1 = await ExternalOrder.findOne({ externalOrderId: ord1Id });
    const dbOrd2 = await ExternalOrder.findOne({ externalOrderId: ord2Id });
    const dbOrd3 = await ExternalOrder.findOne({ externalOrderId: ord3Id });
    assert(
      dbOrd1.channel === 'DISTRIBUTOR_TO_DEALER' &&
        dbOrd1.district === 'Harda' &&
        dbOrd1.distributorSellerId.toString() === distSeller._id.toString() &&
        dbOrd1.routingStatus === 'WAITING_FOR_DISTRIBUTOR',
      'Order 1 routed to Harda District Distributor (WAITING_FOR_DISTRIBUTOR)'
    );
    assert(
      dbOrd3.companyFallback?.isFallback === true &&
        dbOrd3.fulfilmentOwner === 'COMPANY' &&
        dbOrd3.billingResponsibility === 'COMPANY',
      'Order 3 detects NTP takenOverByAdmin Company Fallback accurately'
    );

    const tokDist = signToken(distUser);
    const tokOtherDist = signToken(otherDistUser);
    const tokDealer = signToken(dealerUser);
    const tokOtherDealer = signToken(otherDealerUser);
    const tokAdmin = signToken(companyAdmin);

    console.log('\n--- 2. Tenant Isolation & Distributor Accept/Stock/Invoice ---');
    const otherDistCheck = await httpRequest(baseUrl, 'GET', `/integrations/mall/distributor/orders/${dbOrd1._id}`, {
      token: tokOtherDist
    });
    assert(otherDistCheck.status === 404, 'Unauthorized distributor cannot access another distributor order (404)');

    const otherDealerCheck = await httpRequest(baseUrl, 'GET', `/integrations/mall/dealer/orders/${dbOrd1._id}`, {
      token: tokOtherDealer
    });
    assert(otherDealerCheck.status === 404, 'Unauthorized dealer cannot access another dealer order (404)');

    const stockRes = await httpRequest(baseUrl, 'GET', `/integrations/mall/orders/${dbOrd1._id}/stock-check`, {
      token: tokDist
    });
    assert(stockRes.status === 200 && stockRes.data?.data?.allSufficient === true, 'Distributor stock check passes');

    const accRes = await httpRequest(baseUrl, 'POST', `/integrations/mall/distributor/orders/${dbOrd1._id}/accept`, {
      token: tokDist
    });
    assert(
      accRes.status === 200 && accRes.data?.data?.routingStatus === 'DISTRIBUTOR_ACCEPTED',
      'Distributor accepts order (DISTRIBUTOR_ACCEPTED)'
    );

    const distInvRes = await httpRequest(baseUrl, 'POST', `/integrations/mall/orders/${dbOrd1._id}/generate-invoice`, {
      token: tokDist
    });
    assert(
      distInvRes.status === 201 &&
        distInvRes.data?.data?.invoice?.sellerId?.toString() === distSeller._id.toString() &&
        distInvRes.data?.data?.invoice?.totalCgst > 0,
      'Distributor generates GST Invoice under Distributor legal entity & GSTIN'
    );

    const dupInvRes = await httpRequest(baseUrl, 'POST', `/integrations/mall/orders/${dbOrd1._id}/generate-invoice`, {
      token: tokDist
    });
    assert(dupInvRes.status === 409, 'Duplicate invoice generation prevented (409)');

    const distBatchAfter = await InventoryBatch.findById(distBatch._id).lean();
    assert(distBatchAfter.availableQuantity === 8, 'Distributor stock deducted 10 -> 8');

    console.log('\n--- 3. Distributor Reject -> Company Fallback -> Company Billing ---');
    const rejRes = await httpRequest(baseUrl, 'POST', `/integrations/mall/distributor/orders/${dbOrd2._id}/reject`, {
      token: tokDist,
      body: { reason: 'Stock out in Harda depot', unableToFulfil: true }
    });
    assert(
      rejRes.status === 200 &&
        rejRes.data?.data?.routingStatus === 'COMPANY_FALLBACK' &&
        rejRes.data?.data?.billingResponsibility === 'COMPANY',
      'Distributor reject routes Order 2 to COMPANY_FALLBACK with COMPANY billingResponsibility'
    );

    const distBlockedOnFallback = await httpRequest(
      baseUrl,
      'POST',
      `/integrations/mall/orders/${dbOrd2._id}/generate-invoice`,
      { token: tokDist }
    );
    assert(distBlockedOnFallback.status === 403, 'Distributor blocked from invoicing Company Fallback order (403)');

    const compInvRes = await httpRequest(baseUrl, 'POST', `/integrations/mall/orders/${dbOrd2._id}/generate-invoice`, {
      token: tokAdmin
    });
    assert(
      compInvRes.status === 201 &&
        compInvRes.data?.data?.invoice?.sellerId?.toString() === companySeller._id.toString(),
      'Company Admin generates GST Invoice for Company Fallback order'
    );

    const compBatchAfter = await InventoryBatch.findById(compBatch._id).lean();
    assert(compBatchAfter.availableQuantity === 13, 'Company stock deducted 15 -> 13');

    console.log('\n--- 4. Timeline & Immutability ---');
    const tlRes = await httpRequest(baseUrl, 'GET', `/integrations/mall/orders/${dbOrd2._id}/timeline`, {
      token: tokAdmin
    });
    const events = (tlRes.data?.data || []).map((e) => e.eventType);
    assert(
      events.includes('ORDER_RECEIVED') &&
        events.includes('COMPANY_FALLBACK') &&
        events.includes('INVOICE_GENERATED'),
      'Order timeline records ORDER_RECEIVED -> COMPANY_FALLBACK -> INVOICE_GENERATED'
    );

    let auditBlocked = false;
    try {
      await ExternalOrderAuditLog.updateOne({ orderId: dbOrd2._id }, { $set: { reason: 'tampered' } });
    } catch {
      auditBlocked = true;
    }
    assert(auditBlocked, 'ExternalOrderAuditLog blocks mutation (immutable)');
  } finally {
    const extOrders = await ExternalOrder.find({ externalOrderId: { $in: createdExtOrderIds } }).lean();
    const extIds = extOrders.map((o) => o._id);
    const invIds = extOrders.map((o) => o.invoiceId).filter(Boolean);

    await ExternalOrderAuditLog.collection.deleteMany({ orderId: { $in: extIds } });
    await ExternalOrder.deleteMany({ _id: { $in: extIds } });
    await StockMovement.deleteMany({ referenceId: { $in: invIds } });
    await Voucher.deleteMany({ 'sourceEntity.entityId': { $in: invIds } });
    await Invoice.deleteMany({ _id: { $in: invIds } });
    await Party.deleteMany({ sellerId: { $in: createdSellers } });
    await Party.deleteMany({ linkedSellerId: { $in: createdSellers } });
    await InventoryBatch.deleteMany({ sellerId: { $in: createdSellers } });
    await InventoryBatch.deleteMany({ batchNumber: `CBATCH-${ts}` });
    await Product.deleteMany({ sellerId: { $in: createdSellers } });
    await Product.deleteMany({ skuCode: `SKU-DIST-${ts}` });
    await User.deleteMany({ _id: { $in: createdUsers } });
    await Seller.deleteMany({ _id: { $in: createdSellers } });

    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
}

try {
  await runTests();
  console.log(`\nDistrict Routing & Fallback Summary: ${passed} passed, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
} catch (err) {
  console.error('District routing test crashed:', err);
  process.exit(1);
}
