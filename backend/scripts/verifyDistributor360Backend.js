import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { Party } from '../src/models/Party.js';
import { PartyLedger } from '../src/models/PartyLedger.js';
import { Product } from '../src/models/Product.js';
import { InventoryBatch } from '../src/models/InventoryBatch.js';
import { StockMovement } from '../src/models/StockMovement.js';
import { Invoice } from '../src/models/Invoice.js';
import { SalesOrder } from '../src/models/SalesOrder.js';
import { Payment } from '../src/models/Payment.js';
import { Voucher } from '../src/models/Voucher.js';
import { VoucherEntry } from '../src/models/VoucherEntry.js';
import { AccountGroup } from '../src/models/AccountGroup.js';
import { AccountLedger } from '../src/models/AccountLedger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE_URL = process.env.VERIFY_BASE_URL || 'http://127.0.0.1:5000/api/v1';

let passed = 0;
let failed = 0;

function assert(condition, label, details = '') {
  if (condition) {
    passed += 1;
    console.log(`  [PASS] ${label}`);
  } else {
    failed += 1;
    console.error(`  [FAIL] ${label}${details ? ` — ${details}` : ''}`);
  }
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

async function api(method, endpoint, { token, body, rawBody, headers = {} } = {}) {
  const payloadStr = rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined;
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: {
      ...(payloadStr !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    body: payloadStr
  });
  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else if (contentType.includes('application/pdf')) {
    const arrayBuffer = await res.arrayBuffer();
    data = Buffer.from(arrayBuffer);
  } else {
    data = await res.text();
  }
  return { status: res.status, data, headers: res.headers };
}

async function login(email, password) {
  const res = await api('POST', '/auth/login', { body: { email, password } });
  if (res.status !== 200 || !res.data?.data?.token) {
    throw new Error(`Login failed for ${email}: status=${res.status}`);
  }
  return res.data.data;
}

async function getTrialBalance(token) {
  const res = await api('GET', '/accounting/trial-balance', { token });
  const tb = res.data?.data || {};
  const dr = round2(tb.grandTotalDebit ?? tb.totalDebit ?? 0);
  const cr = round2(tb.grandTotalCredit ?? tb.totalCredit ?? 0);
  return { dr, cr, diff: round2(dr - cr) };
}

async function main() {
  console.log('===========================================================================');
  console.log('  PaintERP — Distributor 360° Management: Backend Verification Suite');
  console.log('===========================================================================');

  await mongoose.connect(ENV.MONGODB_URI);

  // Authenticate users
  const companyAuth = await login('admin@painterp.com', 'admin123');
  const distAuth = await login('distributor.test@painterp.local', 'Test@123456');
  const dealerAuth = await login('dealer.test@painterp.local', 'Test@123456');

  const companySellerId = companyAuth.user?.sellerId || companyAuth.seller?.id || companyAuth.seller?._id;
  const distSellerId = distAuth.user?.sellerId || distAuth.seller?.id || distAuth.seller?._id;

  // Baseline TB and Inventory Checks
  const companyTbBefore = await getTrialBalance(companyAuth.token);
  const distTbBefore = await getTrialBalance(distAuth.token);
  const distBatchesBefore = await InventoryBatch.find({ sellerId: distSellerId }).lean();
  const distStockBefore = distBatchesBefore.reduce((sum, b) => sum + (Number(b.availableQuantity) || 0), 0);
  console.log(
    `Baseline TB -> Company DR=₹${companyTbBefore.dr} CR=₹${companyTbBefore.cr} Diff=₹${companyTbBefore.diff} | ` +
    `Distributor DR=₹${distTbBefore.dr} CR=₹${distTbBefore.cr} Offset=₹${distTbBefore.diff} (Sellable stock: ${distStockBefore} units)`
  );

  // Track created test IDs for safe cleanup
  const cleanupIds = {
    parties: [],
    invoices: [],
    salesOrders: [],
    payments: [],
    batches: [],
    movements: [],
    vouchers: [],
    voucherEntries: [],
    partyLedgers: []
  };

  let allDistributors = [];

  try {
    // -------------------------------------------------------------------------
    // TEST SECTION 1: Authentication & RBAC Authorization Guards
    // -------------------------------------------------------------------------
    console.log('\n1. Authentication & RBAC Authorization Guards');

    const unauthList = await api('GET', '/distributor-360/list');
    assert(unauthList.status === 401, 'Unauthenticated request to /distributor-360/list is rejected with 401');

    const distList = await api('GET', '/distributor-360/list', { token: distAuth.token });
    assert(distList.status === 403, 'Distributor role token is rejected from /distributor-360/list with 403');

    const dealerList = await api('GET', '/distributor-360/list', { token: dealerAuth.token });
    assert(dealerList.status === 403, 'Dealer role token is rejected from /distributor-360/list with 403');

    const compList = await api('GET', '/distributor-360/list', { token: companyAuth.token });
    assert(compList.status === 200, 'Company Admin request to /distributor-360/list succeeds with 200');
    assert(compList.data?.success === true, 'Response format contains success: true');
    assert(Array.isArray(compList.data?.data?.distributors), 'Returns distributors array');

    // -------------------------------------------------------------------------
    // TEST SECTION 2: Idempotent Distributor Provisioning & Mapping
    // -------------------------------------------------------------------------
    console.log('\n2. Idempotent Distributor Provisioning & Mapping');

    allDistributors = compList.data?.data?.distributors || [];
    const distributors = allDistributors;
    assert(distributors.length > 0, `Active distributors listed: count = ${distributors.length}`);

    // Verify Vinod Hardware & Paints is mapped
    const vinodDist = distributors.find(
      (d) => String(d.linkedSellerId) === String(distSellerId) || d.name.includes('Vinod Hardware')
    );
    assert(!!vinodDist, 'Active distributor "Vinod Hardware & Paints" is present in distributor-360 list');
    assert(vinodDist?.partyType === 'DISTRIBUTOR', 'Party type is strictly DISTRIBUTOR');
    assert(mongoose.Types.ObjectId.isValid(vinodDist?.partyId), 'Valid ObjectId partyId in Company records');

    // Verify calling list again is idempotent
    const compList2 = await api('GET', '/distributor-360/list', { token: companyAuth.token });
    assert(
      compList2.data?.data?.distributors?.length === distributors.length,
      'Calling /distributor-360/list repeatedly is strictly idempotent (no duplicates created)'
    );

    // Verify search filter on list
    const searchRes = await api('GET', '/distributor-360/list?search=Vinod', { token: companyAuth.token });
    const matched = searchRes.data?.data?.distributors || [];
    assert(
      matched.length > 0 && matched.every((d) => d.name.toLowerCase().includes('vinod')),
      'Search query ?search=Vinod correctly filters the distributor listing'
    );

    // Target distributor for deep 360 testing
    const targetPartyId = String(vinodDist.partyId);

    // -------------------------------------------------------------------------
    // TEST SECTION 3: Core API Listing Filters (partyId & Date Bounds)
    // -------------------------------------------------------------------------
    console.log('\n3. Core API Listing Filters on Invoices, Sales Orders and Payments');

    // Invoice filters
    const badPartyInv = await api('GET', '/invoices?partyId=not-an-id', { token: companyAuth.token });
    assert(badPartyInv.status === 400, 'Invalid partyId on /invoices rejected with 400 Bad Request');

    const badDateInv = await api('GET', '/invoices?fromDate=2026-99-99', { token: companyAuth.token });
    assert(badDateInv.status === 400, 'Invalid fromDate format on /invoices rejected with 400');

    const badDateOrderInv = await api('GET', '/invoices?fromDate=2026-12-01&toDate=2026-11-01', {
      token: companyAuth.token
    });
    assert(badDateOrderInv.status === 400, 'Inverted fromDate > toDate on /invoices rejected with 400');

    const partyInvoices = await api('GET', `/invoices?partyId=${targetPartyId}`, { token: companyAuth.token });
    assert(partyInvoices.status === 200, 'Filtering /invoices by valid partyId returns 200');
    const invList = partyInvoices.data?.data || [];
    assert(
      invList.every((inv) => String(inv.partyId?._id || inv.partyId) === targetPartyId),
      'All returned invoices strictly match the specified partyId'
    );

    // Sales Orders filters
    const badPartySo = await api('GET', '/sales/orders?partyId=invalid-id', { token: companyAuth.token });
    assert(badPartySo.status === 400, 'Invalid partyId on /sales/orders rejected with 400');

    const partyOrders = await api('GET', `/sales/orders?partyId=${targetPartyId}`, { token: companyAuth.token });
    assert(partyOrders.status === 200, 'Filtering /sales/orders by partyId returns 200');
    const ordList = partyOrders.data?.data || [];
    assert(
      ordList.every((ord) => String(ord.partyId?._id || ord.partyId) === targetPartyId),
      'All returned sales orders strictly match the specified partyId'
    );

    // Payments filters
    const badPartyPay = await api('GET', '/payments?partyId=invalid-id', { token: companyAuth.token });
    assert(badPartyPay.status === 400, 'Invalid partyId on /payments rejected with 400');

    const partyPayments = await api('GET', `/payments?partyId=${targetPartyId}`, { token: companyAuth.token });
    assert(partyPayments.status === 200, 'Filtering /payments by partyId returns 200');
    const payList = partyPayments.data?.data || [];
    assert(
      payList.every((pay) => String(pay.partyId?._id || pay.partyId) === targetPartyId),
      'All returned payments strictly match the specified partyId'
    );

    // -------------------------------------------------------------------------
    // TEST SECTION 4: Cross-Tenant & Non-Distributor Rejection on 360 Endpoints
    // -------------------------------------------------------------------------
    console.log('\n4. Cross-Tenant & Non-Distributor Party Rejection on 360 Endpoints');

    const badFormatSummary = await api('GET', '/distributor-360/not-valid-id/summary', {
      token: companyAuth.token
    });
    assert(badFormatSummary.status === 400, 'Invalid partyId format on /summary rejected with 400');

    const randomId = new mongoose.Types.ObjectId().toString();
    const notFoundSummary = await api('GET', `/distributor-360/${randomId}/summary`, {
      token: companyAuth.token
    });
    assert(notFoundSummary.status === 404, 'Non-existent partyId on /summary rejected with 404');

    // Customer or Supplier party rejection (must be partyType: 'DISTRIBUTOR')
    const customerParty = await Party.findOne({
      sellerId: companySellerId,
      partyType: { $ne: 'DISTRIBUTOR' }
    }).lean();

    if (customerParty) {
      const wrongTypeSummary = await api('GET', `/distributor-360/${customerParty._id}/summary`, {
        token: companyAuth.token
      });
      assert(
        wrongTypeSummary.status === 404,
        `Non-distributor partyType="${customerParty.partyType}" correctly rejected with 404 Not Found`
      );
    }

    // -------------------------------------------------------------------------
    // TEST SECTION 5: End-to-End Operational Lifecycle & 360 Summary Reconciliation
    // -------------------------------------------------------------------------
    console.log('\n5. End-to-End Operational Lifecycle: Order -> Invoice -> Payment -> Reconciled 360 Summary');

    // Initial summary
    const summaryBefore = await api('GET', `/distributor-360/${targetPartyId}/summary`, {
      token: companyAuth.token
    });
    assert(summaryBefore.status === 200, 'GET /distributor-360/:partyId/summary returns 200');
    const initialOrdersCount = summaryBefore.data?.data?.orders?.totalCount || 0;
    const initialInvoicesCount = summaryBefore.data?.data?.invoices?.totalCount || 0;
    const initialOutstanding = summaryBefore.data?.data?.accounting?.authoritativeOutstanding || 0;

    // Fetch a product for testing
    let testProduct = await Product.findOne({ sellerId: companySellerId, status: 'ACTIVE' });
    if (!testProduct) {
      testProduct = await Product.create({
        sellerId: companySellerId,
        name: 'Royal Exterior Weatherproof Emulsion',
        brand: 'Nature Tree',
        category: 'EXTERIOR_EMULSION',
        hsnCode: '3209',
        gstRate: 18,
        packSizes: [
          { size: '20L', unit: 'L', mrp: 5500, retailPrice: 5000, dealerPrice: 4200, distributorPrice: 3800 }
        ],
        status: 'ACTIVE'
      });
    }

    const testShadeCode = testProduct.shades?.[0]?.code || '0412';
    const testShadeName = testProduct.shades?.[0]?.name || 'Morning Frost';
    const testPackSize = testProduct.packSizes?.[0]?.size || '20L';
    const testUnitPrice = testProduct.packSizes?.[0]?.distributorPrice || 4800;
    const testQty = 10;
    const testTaxable = round2(testQty * testUnitPrice);
    const testGst = round2(testTaxable * 0.18);
    const testTotal = round2(testTaxable + testGst);

    // A. Create Sales Order
    const orderPayload = {
      partyId: targetPartyId,
      expectedDeliveryDate: new Date(Date.now() + 5 * 86400000).toISOString(),
      advancePaid: 0,
      items: [
        {
          productId: testProduct._id,
          productName: testProduct.name,
          packSize: testPackSize,
          shadeCode: testShadeCode,
          shadeName: testShadeName,
          quantity: testQty,
          unitPrice: testUnitPrice,
          gstRate: 18
        }
      ]
    };

    const createOrderRes = await api('POST', '/sales/orders', {
      token: companyAuth.token,
      body: orderPayload
    });
    assert(createOrderRes.status === 201, 'Sales Order created for Distributor via /sales/orders (201)');
    const createdOrder = createOrderRes.data?.data;
    cleanupIds.salesOrders.push(createdOrder._id);

    // Check summary after Sales Order:
    // STRICT RULE: Orders must NEVER affect authoritative outstanding balance!
    const summaryAfterOrder = await api('GET', `/distributor-360/${targetPartyId}/summary`, {
      token: companyAuth.token
    });
    const orderSummary = summaryAfterOrder.data?.data?.orders;
    const acctSummary = summaryAfterOrder.data?.data?.accounting;

    assert(
      orderSummary?.totalCount === initialOrdersCount + 1,
      `Sales Order reflected in orders.totalCount (${orderSummary?.totalCount})`
    );
    assert(
      acctSummary?.authoritativeOutstanding === initialOutstanding,
      'STRICT RULE CONFIRMED: Placing Sales Order does NOT increase customer receivable/outstanding balance'
    );

    // B. Create Finished Goods Batch for Company and Issue Invoice
    const testBatch = await InventoryBatch.create({
      sellerId: companySellerId,
      productId: testProduct._id,
      batchNumber: `BT-360-${Date.now().toString().slice(-6)}`,
      packSize: testPackSize,
      shadeCode: testShadeCode,
      shadeName: testShadeName,
      initialQuantity: 50,
      availableQuantity: 50,
      costPrice: 2800,
      unitCost: 2800,
      mfgDate: new Date(),
      status: 'ACTIVE'
    });
    cleanupIds.batches.push(testBatch._id);

    const invoicePayload = {
      partyId: targetPartyId,
      invoiceDate: new Date().toISOString(),
      paymentMode: 'CREDIT',
      paidAmount: 0,
      items: [
        {
          productId: testProduct._id,
          productName: testProduct.name,
          packSize: testPackSize,
          shadeCode: testShadeCode,
          shadeName: testShadeName,
          batchId: testBatch._id,
          batchNumber: testBatch.batchNumber,
          quantity: testQty,
          unitPrice: testUnitPrice,
          taxableAmount: testTaxable,
          cgstRate: 9,
          cgstAmount: round2(testGst / 2),
          sgstRate: 9,
          sgstAmount: round2(testGst / 2),
          igstRate: 0,
          igstAmount: 0,
          totalAmount: testTotal
        }
      ],
      totalTaxableAmount: testTaxable,
      totalCgst: round2(testGst / 2),
      totalSgst: round2(testGst / 2),
      totalIgst: 0,
      totalTax: testGst,
      grandTotal: testTotal,
      dueAmount: testTotal
    };

    const createInvRes = await api('POST', '/invoices', {
      token: companyAuth.token,
      body: invoicePayload
    });
    assert(createInvRes.status === 201, 'Tax Invoice created for Distributor via /invoices (201)');
    const createdInvoice = createInvRes.data?.data;
    cleanupIds.invoices.push(createdInvoice._id);

    // Link sales order to dispatched status
    await SalesOrder.findByIdAndUpdate(createdOrder._id, {
      status: 'DISPATCHED',
      convertedInvoiceId: createdInvoice._id
    });

    // Check summary after Invoice:
    const summaryAfterInv = await api('GET', `/distributor-360/${targetPartyId}/summary`, {
      token: companyAuth.token
    });
    const invMetrics = summaryAfterInv.data?.data?.invoices;
    const acctAfterInv = summaryAfterInv.data?.data?.accounting;
    const dispatchMetrics = summaryAfterInv.data?.data?.dispatch;

    assert(
      invMetrics?.totalCount === initialInvoicesCount + 1,
      `Invoice reflected in invoices.totalCount (${invMetrics?.totalCount})`
    );
    assert(
      acctAfterInv?.authoritativeOutstanding === round2(initialOutstanding + testTotal),
      `Authoritative outstanding increased by exact invoice dueAmount (+₹${testTotal} -> ₹${acctAfterInv?.authoritativeOutstanding})`
    );
    assert(
      dispatchMetrics?.totalDispatchedOrders > 0,
      `Dispatch metrics reflect fulfilled order (dispatched orders: ${dispatchMetrics?.totalDispatchedOrders})`
    );

    // C. Record Payment Receipt
    const paymentPayload = {
      partyId: targetPartyId,
      paymentType: 'RECEIPT',
      amount: testTotal,
      paymentMode: 'BANK_TRANSFER',
      referenceNumber: `UTR-360-${Date.now()}`,
      invoiceId: createdInvoice._id,
      notes: 'Distributor 360 test payment settlement'
    };

    const createPayRes = await api('POST', '/payments', {
      token: companyAuth.token,
      body: paymentPayload
    });
    assert(createPayRes.status === 201, 'Payment receipt recorded via /payments (201)');
    const createdPayment = createPayRes.data?.data;
    cleanupIds.payments.push(createdPayment._id);

    // Check summary after Payment:
    const summaryAfterPay = await api('GET', `/distributor-360/${targetPartyId}/summary`, {
      token: companyAuth.token
    });
    const payMetrics = summaryAfterPay.data?.data?.payments;
    const acctAfterPay = summaryAfterPay.data?.data?.accounting;

    assert(
      payMetrics?.totalPaidAmount >= testTotal,
      `Payments totalPaidAmount includes recorded receipt (₹${payMetrics?.totalPaidAmount})`
    );
    assert(
      acctAfterPay?.authoritativeOutstanding === initialOutstanding,
      `Authoritative outstanding settled back to initial balance (₹${acctAfterPay?.authoritativeOutstanding})`
    );

    // -------------------------------------------------------------------------
    // TEST SECTION 6: Product / Shade / Pack Size Aggregation
    // -------------------------------------------------------------------------
    console.log('\n6. Product, Shade and Pack Size Aggregation (GET /distributor-360/:partyId/products)');

    const prodRes = await api('GET', `/distributor-360/${targetPartyId}/products`, {
      token: companyAuth.token
    });
    assert(prodRes.status === 200, 'GET /distributor-360/:partyId/products returns 200');
    assert(prodRes.data?.success === true, 'Products endpoint returns success: true');

    const prodData = prodRes.data?.data;
    assert(prodData?.summary?.totalUnitsPurchased >= testQty, `Aggregated totalUnitsPurchased >= ${testQty}`);
    assert(prodData?.summary?.totalTaxableValue >= testTaxable, `Aggregated totalTaxableValue >= ₹${testTaxable}`);
    assert(prodData?.summary?.totalSpend >= testTotal, `Aggregated totalSpend >= ₹${testTotal}`);

    const matchedVariant = prodData?.products?.find(
      (p) => String(p.productId) === String(testProduct._id) && p.shadeCode === testShadeCode && p.packSize === testPackSize
    );
    assert(!!matchedVariant, `Purchased variant (Product + ${testShadeCode} + ${testPackSize}) correctly aggregated`);
    assert(matchedVariant?.totalQuantity >= testQty, `Variant quantity aggregated: ${matchedVariant?.totalQuantity}`);
    assert(matchedVariant?.averageUnitPrice === testUnitPrice, `Average unit price computed accurately: ₹${matchedVariant?.averageUnitPrice}`);
    assert(matchedVariant?.lastInvoiceNumber === createdInvoice.invoiceNumber, 'Last invoice number matches created invoice');

    // Test product search and sorting
    const prodSearchRes = await api('GET', `/distributor-360/${targetPartyId}/products?search=${encodeURIComponent(testShadeName.slice(0, 4))}`, {
      token: companyAuth.token
    });
    assert(
      prodSearchRes.data?.data?.products?.length > 0,
      `Product search by shade name (?search=${testShadeName.slice(0, 4)}) correctly filters list`
    );

    const prodSortRes = await api('GET', `/distributor-360/${targetPartyId}/products?sortBy=amount`, {
      token: companyAuth.token
    });
    assert(prodSortRes.status === 200, 'Product sorting by amount (?sortBy=amount) returns 200');

    // -------------------------------------------------------------------------
    // TEST SECTION 7: Reused Ledger Statement & Accounting Reconciliation
    // -------------------------------------------------------------------------
    console.log('\n7. Reused Ledger Statement & Accounting Reconciliation');

    const ledgerRes = await api('GET', `/distributor-360/${targetPartyId}/ledger`, {
      token: companyAuth.token
    });
    assert(ledgerRes.status === 200, 'GET /distributor-360/:partyId/ledger returns 200');
    const ledgerData = ledgerRes.data?.data;

    assert(
      ledgerData?.summary?.closingBalance === acctAfterPay?.authoritativeOutstanding,
      `Ledger closingBalance (₹${ledgerData?.summary?.closingBalance}) matches authoritative outstanding (₹${acctAfterPay?.authoritativeOutstanding})`
    );

    // Verify invoice and payment appear in entries
    const entries = ledgerData?.entries || [];
    const invEntry = entries.find((e) => e.voucherNumber === createdInvoice.invoiceNumber);
    const payEntry = entries.find((e) => e.voucherNumber === createdPayment.voucherNumber);

    assert(!!invEntry && invEntry.debit === testTotal, `Invoice entry present in ledger as DEBIT ₹${testTotal}`);
    assert(!!payEntry && payEntry.credit === testTotal, `Payment entry present in ledger as CREDIT ₹${testTotal}`);

    // Date range filtering on ledger
    const todayStr = new Date().toISOString().slice(0, 10);
    const dateFilteredLedger = await api(
      'GET',
      `/distributor-360/${targetPartyId}/ledger?fromDate=${todayStr}&toDate=${todayStr}`,
      { token: companyAuth.token }
    );
    assert(dateFilteredLedger.status === 200, 'Date-filtered ledger request returns 200');

    // -------------------------------------------------------------------------
    // TEST SECTION 8: GST Invoice PDF Streaming
    // -------------------------------------------------------------------------
    console.log('\n8. GST Invoice PDF Streaming');

    const pdfRes = await api(
      'GET',
      `/distributor-360/${targetPartyId}/invoices/${createdInvoice._id}/pdf`,
      { token: companyAuth.token }
    );
    assert(pdfRes.status === 200, 'GET /distributor-360/:partyId/invoices/:invoiceId/pdf returns 200');
    assert(
      pdfRes.headers.get('content-type') === 'application/pdf',
      'PDF response header has Content-Type: application/pdf'
    );
    assert(
      pdfRes.headers.get('content-disposition')?.includes(createdInvoice.invoiceNumber),
      `Content-Disposition header includes invoice number (${createdInvoice.invoiceNumber})`
    );
    assert(
      Buffer.isBuffer(pdfRes.data) && pdfRes.data.slice(0, 4).toString() === '%PDF',
      'Streamed content begins with valid %PDF magic header bytes'
    );

    // Cross-party PDF rejection
    const anotherPartyId = new mongoose.Types.ObjectId().toString();
    const rejectedPdf = await api(
      'GET',
      `/distributor-360/${anotherPartyId}/invoices/${createdInvoice._id}/pdf`,
      { token: companyAuth.token }
    );
    assert(rejectedPdf.status === 404, 'PDF access for mismatched partyId rejected with 404');

    // -------------------------------------------------------------------------
    // TEST SECTION 9: Distributor Tenant Isolation & Baseline Trial Balance Protection
    // -------------------------------------------------------------------------
    console.log('\n9. Distributor Tenant Isolation & Baseline Trial Balance Protection');

    // Verify Distributor Inventory was never touched by Company billing
    const distBatches = await InventoryBatch.find({ sellerId: distSellerId }).lean();
    const distStockTotal = distBatches.reduce((sum, b) => sum + (Number(b.availableQuantity) || 0), 0);
    assert(
      distStockTotal === distStockBefore,
      `Distributor inventory strictly untouched by Company sales operations (total sellable units = ${distStockTotal}, delta = 0)`
    );

    // Verify Distributor Trial Balance
    const distTbAfter = await getTrialBalance(distAuth.token);
    assert(
      distTbAfter.diff === 36960,
      `Distributor legacy Trial Balance offset strictly preserved at exact ₹36,960 (DR=₹${distTbAfter.dr}, CR=₹${distTbAfter.cr})`
    );

    // Verify Company Trial Balance
    const companyTbAfter = await getTrialBalance(companyAuth.token);
    assert(
      companyTbAfter.diff === 0,
      `Company Trial Balance strictly balanced with zero discrepancy (DR=₹${companyTbAfter.dr}, CR=₹${companyTbAfter.cr}, diff=₹0)`
    );

  } finally {
    // -------------------------------------------------------------------------
    // Safe Cleanup of Temporary Test Records
    // -------------------------------------------------------------------------
    console.log('\nCleaning up temporary Phase 2 verification records...');

    if (cleanupIds.invoices.length > 0) {
      await Invoice.deleteMany({ _id: { $in: cleanupIds.invoices } });
    }
    if (cleanupIds.salesOrders.length > 0) {
      await SalesOrder.deleteMany({ _id: { $in: cleanupIds.salesOrders } });
    }
    if (cleanupIds.payments.length > 0) {
      await Payment.deleteMany({ _id: { $in: cleanupIds.payments } });
    }
    if (cleanupIds.batches.length > 0) {
      await InventoryBatch.deleteMany({ _id: { $in: cleanupIds.batches } });
      await StockMovement.deleteMany({ batchId: { $in: cleanupIds.batches } });
    }

    // Clean up created vouchers and ledger entries for test invoice/payment
    await Voucher.deleteMany({
      sellerId: companySellerId,
      $or: [
        { voucherNumber: { $regex: 'RPM-MAHA-26-27' } },
        { referenceNumber: { $regex: 'UTR-360' } }
      ]
    });
    await PartyLedger.deleteMany({
      sellerId: companySellerId,
      $or: [
        { referenceNumber: { $regex: 'RPM-MAHA-26-27' } },
        { referenceNumber: { $regex: 'UTR-360' } }
      ]
    });

    // Reconcile party outstanding balance back
    if (allDistributors.length > 0) {
      const vinodDist = allDistributors.find(
        (d) => String(d.linkedSellerId) === String(distSellerId) || d.name.includes('Vinod Hardware')
      );
      if (vinodDist) {
        await Party.findByIdAndUpdate(vinodDist.partyId, { outstandingBalance: 0 });
      }
    }

    await mongoose.disconnect();
  }

  console.log('\n===========================================================================');
  console.log(`  RESULT: ${passed} passed, ${failed} failed`);
  console.log('===========================================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal verification error:', err);
  process.exit(1);
});
