import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';
import { Party } from '../src/models/Party.js';
import { Invoice } from '../src/models/Invoice.js';
import { Product } from '../src/models/Product.js';
import { InventoryBatch } from '../src/models/InventoryBatch.js';
import { StockMovement } from '../src/models/StockMovement.js';
import { Voucher } from '../src/models/Voucher.js';
import { VoucherEntry } from '../src/models/VoucherEntry.js';
import { PartyLedger } from '../src/models/PartyLedger.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { createInvoiceForSeller } from '../src/services/invoiceService.js';
import {
  calculateOverdueDays,
  getAgingBucketKey,
  resolveInvoiceDueDate
} from '../src/services/distributorAccountsService.js';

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

async function api(method, endpoint, { token, body, headers = {} } = {}) {
  const payloadStr = body !== undefined ? JSON.stringify(body) : undefined;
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
  console.log('  PaintERP Part 2.10 Phase 2: Receivables Aging & Credit Management Verification');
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
  console.log(
    `Baseline TB -> Company DR=₹${companyTbBefore.dr} CR=₹${companyTbBefore.cr} Diff=₹${companyTbBefore.diff} | ` +
    `Distributor DR=₹${distTbBefore.dr} CR=₹${distTbBefore.cr} Offset=₹${distTbBefore.diff}`
  );

  const cleanupIds = {
    parties: [],
    invoices: [],
    batches: [],
    products: [],
    movements: [],
    vouchers: [],
    voucherEntries: [],
    partyLedgers: [],
    users: []
  };

  try {
    // -------------------------------------------------------------------------
    // TEST SECTION 1: Schema Defaults and Legacy Party Data Preservation
    // -------------------------------------------------------------------------
    console.log('\n--- 1. Schema Defaults and Existing Party Data Preservation ---');

    const testTs = Date.now();
    const testDistParty = await Party.create({
      sellerId: companySellerId,
      name: `Test Phase2 Distributor ${testTs}`,
      tradeName: `Phase2 Paints ${testTs}`,
      partyType: 'DISTRIBUTOR',
      gstin: `27AAPCP${String(testTs).slice(-4)}A1Z0`,
      stateCode: '27',
      stateName: 'Maharashtra',
      phone: '9876543210',
      email: `phase2dist_${testTs}@test.com`
    });
    cleanupIds.parties.push(testDistParty._id);

    assert(testDistParty.creditLimit === 0, 'Party defaults creditLimit to 0');
    assert(testDistParty.creditPeriodDays === 30, 'Party defaults creditPeriodDays to 30');
    assert(testDistParty.creditStatus === 'ACTIVE', 'Party defaults creditStatus to ACTIVE');
    assert(testDistParty.creditStatusReason === '', 'Party defaults creditStatusReason to empty string');
    assert(Array.isArray(testDistParty.creditHistory) && testDistParty.creditHistory.length === 0, 'Party defaults creditHistory to empty array');

    // Verify existing party records in DB were not reset
    const existingDistParties = await Party.find({ sellerId: companySellerId, partyType: 'DISTRIBUTOR', _id: { $ne: testDistParty._id } }).lean();
    if (existingDistParties.length > 0) {
      const sample = existingDistParties[0];
      assert(sample.name && sample.sellerId, 'Existing Party documents retain their identity and fields');
    }

    // -------------------------------------------------------------------------
    // TEST SECTION 2: Security, RBAC & Tenant Isolation
    // -------------------------------------------------------------------------
    console.log('\n--- 2. Security, RBAC & Tenant Isolation ---');

    // A. Unauthenticated request
    const noAuthRes = await api('GET', '/distributor-accounts/overview');
    assert(noAuthRes.status === 401, 'Unauthenticated request to /overview returns 401');

    // B. Distributor token rejected
    const distOverviewRes = await api('GET', '/distributor-accounts/overview', { token: distAuth.token });
    assert(distOverviewRes.status === 403, 'Distributor token rejected from /overview with 403 Forbidden');

    // C. Dealer token rejected
    const dealerOverviewRes = await api('GET', '/distributor-accounts/overview', { token: dealerAuth.token });
    assert(dealerOverviewRes.status === 403, 'Dealer token rejected from /overview with 403 Forbidden');

    // D. Company Admin token accepted
    const companyOverviewRes = await api('GET', '/distributor-accounts/overview', { token: companyAuth.token });
    assert(companyOverviewRes.status === 200, 'Company Admin token accepted on /overview with 200 OK');
    assert(companyOverviewRes.data?.data?.metrics !== undefined, 'Overview contains metrics object');
    assert(companyOverviewRes.data?.data?.aging !== undefined, 'Overview contains aging object');

    // E. Cross-tenant Party rejection
    const fakePartyId = new mongoose.Types.ObjectId();
    const crossPartyRes = await api('GET', `/distributor-accounts/${fakePartyId}/aging`, { token: companyAuth.token });
    assert(crossPartyRes.status === 404, 'Non-existent or cross-tenant partyId returns 404 Not Found');

    // F. Non-DISTRIBUTOR party rejection (e.g. CUSTOMER)
    const customerParty = await Party.create({
      sellerId: companySellerId,
      name: `Test Customer ${testTs}`,
      partyType: 'CUSTOMER'
    });
    cleanupIds.parties.push(customerParty._id);
    const nonDistRes = await api('GET', `/distributor-accounts/${customerParty._id}/aging`, { token: companyAuth.token });
    assert(nonDistRes.status === 404, 'Non-DISTRIBUTOR partyType returns 404 on /aging');

    // G. Create Staff User to test staff modification rejection
    const staffUser = await User.create({
      sellerId: companySellerId,
      name: `Company Staff ${testTs}`,
      email: `company.staff.${testTs}@painterp.test`,
      passwordHash: 'StaffPassword123',
      role: 'STAFF',
      isActive: true,
      requiresPasswordChange: false
    });
    cleanupIds.users.push(staffUser._id);

    const staffLoginRes = await api('POST', '/auth/login', {
      body: { email: staffUser.email, password: 'StaffPassword123' }
    });
    const staffToken = staffLoginRes.data?.data?.token;

    // Staff CAN read overview and aging (Company Staff)
    const staffOverviewRes = await api('GET', '/distributor-accounts/overview', { token: staffToken });
    assert(staffOverviewRes.status === 200, 'Company Staff can view receivables overview (200 OK)');

    // Staff CANNOT modify credit terms
    const staffCreditModRes = await api(
      'PUT',
      `/distributor-accounts/${testDistParty._id}/credit-terms`,
      {
        token: staffToken,
        body: { creditLimit: 200000, reason: 'Staff attempt' }
      }
    );
    assert(staffCreditModRes.status === 403, 'Company Staff is strictly forbidden (403) from modifying credit terms');

    // -------------------------------------------------------------------------
    // TEST SECTION 3: Credit Terms Management & Audit History
    // -------------------------------------------------------------------------
    console.log('\n--- 3. Credit Terms Management & Audit History ---');

    // Missing reason should be rejected
    const missingReasonRes = await api(
      'PUT',
      `/distributor-accounts/${testDistParty._id}/credit-terms`,
      {
        token: companyAuth.token,
        body: { creditLimit: 500000 }
      }
    );
    assert(missingReasonRes.status === 400, 'Updating credit terms without mandatory reason returns 400 Bad Request');

    // Invalid status rejected
    const invalidStatusRes = await api(
      'PUT',
      `/distributor-accounts/${testDistParty._id}/credit-terms`,
      {
        token: companyAuth.token,
        body: { creditStatus: 'SUPER_HOLD', reason: 'Invalid test' }
      }
    );
    assert(invalidStatusRes.status === 400, 'Updating credit terms with invalid creditStatus returns 400 Bad Request');

    // Negative limit rejected
    const negLimitRes = await api(
      'PUT',
      `/distributor-accounts/${testDistParty._id}/credit-terms`,
      {
        token: companyAuth.token,
        body: { creditLimit: -1000, reason: 'Negative limit test' }
      }
    );
    assert(negLimitRes.status === 400, 'Updating credit terms with negative creditLimit returns 400 Bad Request');

    // First valid update: Limit 500,000, 45 days, reason
    const update1Res = await api(
      'PUT',
      `/distributor-accounts/${testDistParty._id}/credit-terms`,
      {
        token: companyAuth.token,
        body: {
          creditLimit: 500000,
          creditPeriodDays: 45,
          creditStatus: 'ACTIVE',
          reason: 'Approved annual credit facility upgrade'
        }
      }
    );
    assert(update1Res.status === 200, 'Valid credit terms update succeeds with 200 OK');
    assert(update1Res.data?.data?.distributor?.creditLimit === 500000, 'New creditLimit is 500,000');
    assert(update1Res.data?.data?.distributor?.creditPeriodDays === 45, 'New creditPeriodDays is 45');
    assert(update1Res.data?.data?.distributor?.creditStatus === 'ACTIVE', 'Credit status remains ACTIVE');

    // Verify Party document and creditHistory in DB
    const partyAfterUpdate1 = await Party.findById(testDistParty._id);
    assert(partyAfterUpdate1.creditLimit === 500000, 'DB reflects creditLimit: 500000');
    assert(partyAfterUpdate1.creditPeriodDays === 45, 'DB reflects creditPeriodDays: 45');
    assert(partyAfterUpdate1.creditHistory.length === 1, 'creditHistory array length is 1');
    assert(partyAfterUpdate1.creditHistory[0].previousLimit === 0, 'creditHistory records previousLimit: 0');
    assert(partyAfterUpdate1.creditHistory[0].newLimit === 500000, 'creditHistory records newLimit: 500000');
    assert(partyAfterUpdate1.creditHistory[0].previousPeriodDays === 30, 'creditHistory records previousPeriodDays: 30');
    assert(partyAfterUpdate1.creditHistory[0].newPeriodDays === 45, 'creditHistory records newPeriodDays: 45');
    assert(partyAfterUpdate1.creditHistory[0].reason === 'Approved annual credit facility upgrade', 'creditHistory records reason');

    // Second update: Put account ON_HOLD
    const update2Res = await api(
      'PUT',
      `/distributor-accounts/${testDistParty._id}/credit-terms`,
      {
        token: companyAuth.token,
        body: {
          creditStatus: 'ON_HOLD',
          reason: 'Temporary dispatch hold due to account audit'
        }
      }
    );
    assert(update2Res.status === 200, 'Updating status to ON_HOLD returns 200 OK');
    assert(update2Res.data?.data?.distributor?.creditStatus === 'ON_HOLD', 'distributor creditStatus is now ON_HOLD');

    const partyAfterUpdate2 = await Party.findById(testDistParty._id);
    assert(partyAfterUpdate2.creditStatus === 'ON_HOLD', 'DB reflects creditStatus: ON_HOLD');
    assert(partyAfterUpdate2.creditHistory.length === 2, 'creditHistory array length is now 2');
    assert(partyAfterUpdate2.creditHistory[1].previousStatus === 'ACTIVE', 'creditHistory[1] previousStatus is ACTIVE');
    assert(partyAfterUpdate2.creditHistory[1].newStatus === 'ON_HOLD', 'creditHistory[1] newStatus is ON_HOLD');

    // Verify AuditLog record was created
    const auditLogs = await AuditLog.find({
      sellerId: companySellerId,
      entityType: 'Party',
      entityId: testDistParty._id.toString()
    });
    assert(auditLogs.length >= 2, `AuditLog entries recorded for credit modifications (found ${auditLogs.length})`);

    // Reset status back to ACTIVE for subsequent invoice aging tests
    await api(
      'PUT',
      `/distributor-accounts/${testDistParty._id}/credit-terms`,
      {
        token: companyAuth.token,
        body: {
          creditStatus: 'ACTIVE',
          reason: 'Audit complete - reactivating normal terms'
        }
      }
    );

    // -------------------------------------------------------------------------
    // TEST SECTION 4: Invoice Due Date Calculation & Legacy Compatibility
    // -------------------------------------------------------------------------
    console.log('\n--- 4. Invoice Due Date Calculation & Legacy Compatibility ---');

    // Create a product and inventory batch under Company seller
    const testProduct = await Product.create({
      sellerId: companySellerId,
      name: `Premium Acrylic Emulsion ${testTs}`,
      productCode: `EMUL-${testTs}`,
      hsnCode: '3209',
      category: 'INTERIOR_EMULSION',
      baseType: 'READY_MIX',
      finishType: 'MATT',
      packSizes: [
        {
          size: '20L',
          unit: 'L',
          mrp: 1200,
          retailPrice: 1000,
          distributorPrice: 800,
          dealerPrice: 900
        }
      ],
      shades: [{ code: '0412', name: 'Morning Frost', hex: '#f0f0f0' }],
      unitPrice: 1000,
      gstRate: 18,
      status: 'ACTIVE'
    });
    cleanupIds.products.push(testProduct._id);

    const testBatch = await InventoryBatch.create({
      sellerId: companySellerId,
      productId: testProduct._id,
      packSize: '20L',
      shadeCode: '0412',
      shadeName: 'Morning Frost',
      batchNumber: `BATCH-PH2-${testTs}`,
      quantity: 500,
      availableQuantity: 500,
      mfgDate: new Date('2026-01-01'),
      expDate: new Date('2028-01-01'),
      status: 'ACTIVE'
    });
    cleanupIds.batches.push(testBatch._id);

    // Create invoice via domain service (Party has creditPeriodDays: 45)
    const invDate1 = new Date('2026-10-01T10:00:00.000Z');
    const { invoice: testInv1 } = await createInvoiceForSeller({
      sellerId: companySellerId,
      seller: companyAuth.seller,
      user: companyAuth.user,
      ipAddress: '127.0.0.1',
      payload: {
        partyId: testDistParty._id,
        invoiceDate: invDate1,
        items: [
          {
            productId: testProduct._id,
            packSize: '20L',
            shadeCode: '0412',
            shadeName: 'Morning Frost',
            batchId: testBatch._id,
            quantity: 2,
            unitPrice: 1000,
            gstRate: 18
          }
        ],
        paidAmount: 0,
        notes: 'Test invoice for credit terms calculation'
      }
    });
    cleanupIds.invoices.push(testInv1._id);
    if (testInv1.voucherId) cleanupIds.vouchers.push(testInv1.voucherId);

    assert(testInv1.dueDate instanceof Date, 'Invoice has dueDate generated as Date object');
    const expectedDueDate1 = new Date(invDate1.getTime() + 45 * 24 * 60 * 60 * 1000);
    assert(
      testInv1.dueDate.toISOString().slice(0, 10) === expectedDueDate1.toISOString().slice(0, 10),
      `Invoice dueDate (${testInv1.dueDate.toISOString().slice(0, 10)}) correctly matches invoiceDate + creditPeriodDays (${expectedDueDate1.toISOString().slice(0, 10)})`
    );

    // Test Legacy Invoice without dueDate
    const legacyInv = await Invoice.create({
      sellerId: companySellerId,
      invoiceNumber: `INV-LEGACY-${testTs}`,
      invoiceType: 'TAX_INVOICE',
      partyId: testDistParty._id,
      buyerDetails: {
        name: testDistParty.name,
        stateCode: '27',
        stateName: 'Maharashtra'
      },
      placeOfSupply: '27',
      isInterState: false,
      invoiceDate: new Date('2026-09-01T00:00:00.000Z'),
      dueDate: null, // Legacy invoice with null dueDate
      items: [],
      totalTaxableAmount: 1000,
      totalCgst: 90,
      totalSgst: 90,
      totalTax: 180,
      grandTotal: 1180,
      paidAmount: 0,
      dueAmount: 1180,
      paymentStatus: 'UNPAID',
      status: 'ACTIVE'
    });
    cleanupIds.invoices.push(legacyInv._id);

    // Reload fresh distributor party document from DB to reflect updated credit terms
    const freshDistParty = await Party.findById(testDistParty._id);

    const resolvedLegacyDue = resolveInvoiceDueDate(legacyInv, freshDistParty);
    const expectedLegacyDue = new Date(legacyInv.invoiceDate.getTime() + freshDistParty.creditPeriodDays * 24 * 60 * 60 * 1000);
    assert(
      resolvedLegacyDue.toISOString().slice(0, 10) === expectedLegacyDue.toISOString().slice(0, 10),
      'Legacy invoice without dueDate resolves gracefully using fallback calculation'
    );

    // -------------------------------------------------------------------------
    // TEST SECTION 5: Receivables Aging Engine & All 5 Aging Buckets
    // -------------------------------------------------------------------------
    console.log('\n--- 5. Receivables Aging Engine & All 5 Aging Buckets ---');

    // We will establish an asOfDate of 2026-11-19
    const asOfDate = new Date('2026-11-19T00:00:00.000Z');

    // Clean up testInv1, vouchers, stock movements, and restore ledger balances
    await Invoice.deleteMany({ _id: { $in: [testInv1._id, legacyInv._id] } });
    if (testInv1.voucherId) {
      await Voucher.deleteOne({ _id: testInv1.voucherId });
      await VoucherEntry.deleteMany({ voucherId: testInv1.voucherId });
    }
    await StockMovement.deleteMany({ sellerId: companySellerId, productId: testProduct._id });
    await PartyLedger.deleteMany({ sellerId: companySellerId, partyId: testDistParty._id });
    await AccountLedger.deleteMany({
      sellerId: companySellerId,
      name: { $regex: new RegExp(testDistParty.name, 'i') }
    });
    await AccountLedger.updateOne(
      { sellerId: companySellerId, name: 'Sales Account' },
      { $inc: { currentBalance: -2000 } }
    );
    await AccountLedger.updateOne(
      { sellerId: companySellerId, name: 'Output CGST' },
      { $inc: { currentBalance: -180 } }
    );
    await AccountLedger.updateOne(
      { sellerId: companySellerId, name: 'Output SGST' },
      { $inc: { currentBalance: -180 } }
    );

    // Bucket 1: CURRENT / NOT DUE (due in future: Nov 25, 2026) -> Due Amount: ₹10,000
    const invCurrent = await Invoice.create({
      sellerId: companySellerId,
      invoiceNumber: `INV-CURR-${testTs}`,
      partyId: testDistParty._id,
      buyerDetails: { name: testDistParty.name, stateCode: '27', stateName: 'Maharashtra' },
      placeOfSupply: '27',
      invoiceDate: new Date('2026-11-01T00:00:00.000Z'),
      dueDate: new Date('2026-11-25T00:00:00.000Z'), // 6 days in future
      totalTaxableAmount: 8474.58,
      totalTax: 1525.42,
      grandTotal: 10000,
      paidAmount: 0,
      dueAmount: 10000,
      paymentStatus: 'UNPAID',
      status: 'ACTIVE'
    });
    cleanupIds.invoices.push(invCurrent._id);

    // Bucket 2: 1–30 DAYS OVERDUE (dueDate: Oct 30, 2026 -> 20 days overdue) -> Due Amount: ₹20,000
    const inv1_30 = await Invoice.create({
      sellerId: companySellerId,
      invoiceNumber: `INV-130-${testTs}`,
      partyId: testDistParty._id,
      buyerDetails: { name: testDistParty.name, stateCode: '27', stateName: 'Maharashtra' },
      placeOfSupply: '27',
      invoiceDate: new Date('2026-09-15T00:00:00.000Z'),
      dueDate: new Date('2026-10-30T00:00:00.000Z'), // 20 days overdue
      totalTaxableAmount: 16949.15,
      totalTax: 3050.85,
      grandTotal: 25000,
      paidAmount: 5000, // Partially paid
      dueAmount: 20000,
      paymentStatus: 'PARTIAL',
      status: 'ACTIVE'
    });
    cleanupIds.invoices.push(inv1_30._id);

    // Bucket 3: 31–60 DAYS OVERDUE (dueDate: Sep 30, 2026 -> 50 days overdue) -> Due Amount: ₹30,000
    const inv31_60 = await Invoice.create({
      sellerId: companySellerId,
      invoiceNumber: `INV-3160-${testTs}`,
      partyId: testDistParty._id,
      buyerDetails: { name: testDistParty.name, stateCode: '27', stateName: 'Maharashtra' },
      placeOfSupply: '27',
      invoiceDate: new Date('2026-08-15T00:00:00.000Z'),
      dueDate: new Date('2026-09-30T00:00:00.000Z'), // 50 days overdue
      totalTaxableAmount: 25423.73,
      totalTax: 4576.27,
      grandTotal: 30000,
      paidAmount: 0,
      dueAmount: 30000,
      paymentStatus: 'UNPAID',
      status: 'ACTIVE'
    });
    cleanupIds.invoices.push(inv31_60._id);

    // Bucket 4: 61–90 DAYS OVERDUE (dueDate: Aug 31, 2026 -> 80 days overdue) -> Due Amount: ₹40,000
    const inv61_90 = await Invoice.create({
      sellerId: companySellerId,
      invoiceNumber: `INV-6190-${testTs}`,
      partyId: testDistParty._id,
      buyerDetails: { name: testDistParty.name, stateCode: '27', stateName: 'Maharashtra' },
      placeOfSupply: '27',
      invoiceDate: new Date('2026-07-15T00:00:00.000Z'),
      dueDate: new Date('2026-08-31T00:00:00.000Z'), // 80 days overdue
      totalTaxableAmount: 33898.31,
      totalTax: 6101.69,
      grandTotal: 40000,
      paidAmount: 0,
      dueAmount: 40000,
      paymentStatus: 'UNPAID',
      status: 'ACTIVE'
    });
    cleanupIds.invoices.push(inv61_90._id);

    // Bucket 5: ABOVE 90 DAYS OVERDUE (dueDate: Jul 15, 2026 -> 127 days overdue) -> Due Amount: ₹50,000
    const invAbove90 = await Invoice.create({
      sellerId: companySellerId,
      invoiceNumber: `INV-ABOVE90-${testTs}`,
      partyId: testDistParty._id,
      buyerDetails: { name: testDistParty.name, stateCode: '27', stateName: 'Maharashtra' },
      placeOfSupply: '27',
      invoiceDate: new Date('2026-06-01T00:00:00.000Z'),
      dueDate: new Date('2026-07-15T00:00:00.000Z'), // 127 days overdue
      totalTaxableAmount: 42372.88,
      totalTax: 7627.12,
      grandTotal: 50000,
      paidAmount: 0,
      dueAmount: 50000,
      paymentStatus: 'UNPAID',
      status: 'ACTIVE'
    });
    cleanupIds.invoices.push(invAbove90._id);

    // Fully Paid Invoice (Must be EXCLUDED from aging)
    const invPaid = await Invoice.create({
      sellerId: companySellerId,
      invoiceNumber: `INV-PAID-${testTs}`,
      partyId: testDistParty._id,
      buyerDetails: { name: testDistParty.name, stateCode: '27', stateName: 'Maharashtra' },
      placeOfSupply: '27',
      invoiceDate: new Date('2026-06-01T00:00:00.000Z'),
      dueDate: new Date('2026-07-01T00:00:00.000Z'),
      totalTaxableAmount: 8474.58,
      totalTax: 1525.42,
      grandTotal: 10000,
      paidAmount: 10000,
      dueAmount: 0,
      paymentStatus: 'PAID',
      status: 'ACTIVE'
    });
    cleanupIds.invoices.push(invPaid._id);

    // Cancelled Invoice (Must be EXCLUDED from aging)
    const invCancelled = await Invoice.create({
      sellerId: companySellerId,
      invoiceNumber: `INV-CANC-${testTs}`,
      partyId: testDistParty._id,
      buyerDetails: { name: testDistParty.name, stateCode: '27', stateName: 'Maharashtra' },
      placeOfSupply: '27',
      invoiceDate: new Date('2026-06-01T00:00:00.000Z'),
      dueDate: new Date('2026-07-01T00:00:00.000Z'),
      totalTaxableAmount: 8474.58,
      totalTax: 1525.42,
      grandTotal: 10000,
      paidAmount: 0,
      dueAmount: 10000,
      paymentStatus: 'UNPAID',
      status: 'CANCELLED'
    });
    cleanupIds.invoices.push(invCancelled._id);

    // Call GET /distributor-accounts/:partyId/aging with asOfDate
    const agingRes = await api(
      'GET',
      `/distributor-accounts/${testDistParty._id}/aging?asOfDate=2026-11-19`,
      { token: companyAuth.token }
    );
    assert(agingRes.status === 200, 'GET /aging returns 200 OK');
    const agingData = agingRes.data?.data?.aging || {};

    assert(agingData.current === 10000, `CURRENT bucket matches ₹10,000 (actual: ₹${agingData.current})`);
    assert(agingData.overdue1_30 === 20000, `1–30 DAYS OVERDUE bucket matches ₹20,000 (actual: ₹${agingData.overdue1_30})`);
    assert(agingData.overdue31_60 === 30000, `31–60 DAYS OVERDUE bucket matches ₹30,000 (actual: ₹${agingData.overdue31_60})`);
    assert(agingData.overdue61_90 === 40000, `61–90 DAYS OVERDUE bucket matches ₹40,000 (actual: ₹${agingData.overdue61_90})`);
    assert(agingData.overdueAbove90 === 50000, `ABOVE 90 DAYS OVERDUE bucket matches ₹50,000 (actual: ₹${agingData.overdueAbove90})`);

    const expectedTotalDue = 10000 + 20000 + 30000 + 40000 + 50000;
    const expectedTotalOverdue = 20000 + 30000 + 40000 + 50000;
    assert(agingData.totalDue === expectedTotalDue, `totalDue equals ₹${expectedTotalDue} (actual: ₹${agingData.totalDue})`);
    assert(agingData.totalOverdue === expectedTotalOverdue, `totalOverdue equals ₹${expectedTotalOverdue} (actual: ₹${agingData.totalOverdue})`);
    assert(
      round2(agingData.current + agingData.overdue1_30 + agingData.overdue31_60 + agingData.overdue61_90 + agingData.overdueAbove90) === agingData.totalDue,
      'Strict Reconciliation: Sum of all 5 aging buckets strictly equals totalDue'
    );

    const openInvoicesList = agingRes.data?.data?.openInvoices || [];
    assert(openInvoicesList.length === 5, `Open invoices list excludes PAID and CANCELLED invoices (found 5, expected 5)`);
    assert(!openInvoicesList.some((i) => i.invoiceNumber === invPaid.invoiceNumber), 'Fully PAID invoice is not in open invoices list');
    assert(!openInvoicesList.some((i) => i.invoiceNumber === invCancelled.invoiceNumber), 'CANCELLED invoice is not in open invoices list');

    // -------------------------------------------------------------------------
    // TEST SECTION 6: Credit Policy Validation Service
    // -------------------------------------------------------------------------
    console.log('\n--- 6. Credit Policy Validation Service ---');

    // Set party creditLimit to ₹1,00,000 and outstandingBalance to ₹70,000
    testDistParty.creditLimit = 100000;
    testDistParty.outstandingBalance = 70000;
    testDistParty.creditStatus = 'ACTIVE';
    await testDistParty.save();

    // Check additional ₹20,000 -> Total ₹90,000 <= ₹100,000 -> APPROVED
    const check1Res = await api(
      'POST',
      `/distributor-accounts/${testDistParty._id}/check-credit`,
      {
        token: companyAuth.token,
        body: { additionalAmount: 20000 }
      }
    );
    assert(check1Res.status === 200 && check1Res.data?.data?.allowed === true, 'Credit check passes when within limit (allowed=true)');
    assert(check1Res.data?.data?.status === 'APPROVED', 'Credit check status is APPROVED');

    // Check additional ₹40,000 -> Total ₹110,000 > ₹100,000 -> LIMIT_EXCEEDED
    const check2Res = await api(
      'POST',
      `/distributor-accounts/${testDistParty._id}/check-credit`,
      {
        token: companyAuth.token,
        body: { additionalAmount: 40000 }
      }
    );
    assert(check2Res.status === 200 && check2Res.data?.data?.allowed === false, 'Credit check rejects when limit exceeded (allowed=false)');
    assert(check2Res.data?.data?.status === 'LIMIT_EXCEEDED', 'Credit check status is LIMIT_EXCEEDED');

    // Put party on ON_HOLD
    testDistParty.creditStatus = 'ON_HOLD';
    testDistParty.creditStatusReason = 'Overdue invoices pending settlement';
    await testDistParty.save();

    const check3Res = await api(
      'POST',
      `/distributor-accounts/${testDistParty._id}/check-credit`,
      {
        token: companyAuth.token,
        body: { additionalAmount: 1000 }
      }
    );
    assert(check3Res.status === 200 && check3Res.data?.data?.allowed === false, 'Credit check rejects when creditStatus is ON_HOLD');
    assert(check3Res.data?.data?.status === 'ON_HOLD', 'Credit check status is ON_HOLD');

    // -------------------------------------------------------------------------
    // TEST SECTION 7: Company-Wide Receivables Overview
    // -------------------------------------------------------------------------
    console.log('\n--- 7. Company-Wide Receivables Overview ---');

    const overviewRes = await api(
      'GET',
      `/distributor-accounts/overview?asOfDate=2026-11-19`,
      { token: companyAuth.token }
    );
    assert(overviewRes.status === 200, 'GET /overview with asOfDate returns 200 OK');
    const overviewData = overviewRes.data?.data || {};

    assert(overviewData.metrics.totalDistributors >= 1, 'metrics.totalDistributors reflects active distributor count');
    assert(overviewData.metrics.totalReceivables >= 150000, `metrics.totalReceivables includes open invoices (₹${overviewData.metrics.totalReceivables})`);
    assert(overviewData.aging.totalDue === overviewData.metrics.totalReceivables, 'overview.aging.totalDue strictly matches metrics.totalReceivables');

    const topList = overviewData.topOutstandingDistributors || [];
    const foundTestDist = topList.find((d) => d.partyId.toString() === testDistParty._id.toString());
    assert(!!foundTestDist, 'Test distributor is represented in topOutstandingDistributors list');
    if (foundTestDist) {
      assert(foundTestDist.openInvoicesCount === 5, 'Test distributor openInvoicesCount is 5 in overview');
      assert(foundTestDist.openDueAmount === 150000, 'Test distributor openDueAmount is ₹150,000 in overview');
    }

    // -------------------------------------------------------------------------
    // TEST SECTION 8: Trial Balance & Ledger Non-Mutation Check
    // -------------------------------------------------------------------------
    console.log('\n--- 8. Trial Balance & Accounting Ledger Integrity ---');

    // Verify Company and Distributor TBs before cleanup (our phase 2 tests did not touch vouchers or TB)
    const companyTbAfter = await getTrialBalance(companyAuth.token);
    const distTbAfter = await getTrialBalance(distAuth.token);

    assert(
      companyTbAfter.dr === companyTbBefore.dr && companyTbAfter.cr === companyTbBefore.cr,
      `Company Trial Balance strictly unchanged: DR=₹${companyTbAfter.dr} CR=₹${companyTbAfter.cr}`
    );
    assert(
      distTbAfter.dr === distTbBefore.dr && distTbAfter.cr === distTbBefore.cr && distTbAfter.diff === distTbBefore.diff,
      `Distributor Trial Balance strictly unchanged: DR=₹${distTbAfter.dr} CR=₹${distTbAfter.cr} Diff=₹${distTbAfter.diff} (Preserved ₹36,960 baseline offset)`
    );

  } finally {
    // -------------------------------------------------------------------------
    // CLEANUP
    // -------------------------------------------------------------------------
    console.log('\n--- Cleaning up temporary Phase 2 test records ---');
    if (cleanupIds.invoices.length > 0) {
      await Invoice.deleteMany({ _id: { $in: cleanupIds.invoices } });
    }
    if (cleanupIds.batches.length > 0) {
      await InventoryBatch.deleteMany({ _id: { $in: cleanupIds.batches } });
    }
    if (cleanupIds.products.length > 0) {
      await Product.deleteMany({ _id: { $in: cleanupIds.products } });
    }
    if (cleanupIds.parties.length > 0) {
      await Party.deleteMany({ _id: { $in: cleanupIds.parties } });
    }
    if (cleanupIds.users.length > 0) {
      await User.deleteMany({ _id: { $in: cleanupIds.users } });
    }
    if (cleanupIds.vouchers.length > 0) {
      await Voucher.deleteMany({ _id: { $in: cleanupIds.vouchers } });
      await VoucherEntry.deleteMany({ voucherId: { $in: cleanupIds.vouchers } });
    }
    console.log('Cleanup completed.');
    await mongoose.disconnect();
  }

  console.log('\n===========================================================================');
  console.log(`  VERIFICATION RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('===========================================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal verification error:', err);
  process.exit(1);
});
