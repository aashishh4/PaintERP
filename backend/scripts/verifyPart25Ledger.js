import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { User } from '../src/models/User.js';
import { Party } from '../src/models/Party.js';
import { PartyLedger } from '../src/models/PartyLedger.js';
import { Payment } from '../src/models/Payment.js';
import { Voucher } from '../src/models/Voucher.js';
import { VoucherEntry } from '../src/models/VoucherEntry.js';

const BASE = process.env.API_BASE_URL || 'http://127.0.0.1:5000/api/v1';
const MONGO_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db';

let passed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error(`  [FAIL] ${msg}`);
    throw new Error(`Assertion failed: ${msg}`);
  }
  passed++;
  console.log(`  [PASS] ${msg}`);
}

async function req(endpoint, { method = 'GET', token = null, body = null, headers = {} } = {}) {
  const hdrs = { ...headers };
  if (token) hdrs.Authorization = `Bearer ${token}`;
  let payload = body;
  if (body && typeof body === 'object') {
    hdrs['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${endpoint}`, { method, headers: hdrs, body: payload });
  const data = await res.json();
  return { status: res.status, data };
}

async function run() {
  console.log('====================================================================');
  console.log('PAINTERP PART 2.5 — COMPLETE PARTY LEDGER MODULE VERIFICATION');
  console.log('====================================================================\n');

  await mongoose.connect(MONGO_URI);

  const createdPartyIds = [];
  const createdUserIds = [];
  const createdPaymentIds = [];

  try {
    // 1. Login Distributor & Dealer
    const distLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: 'distributor.test@painterp.local', password: 'Test@123456', clientType: 'mobile' },
    });
    assert(distLogin.status === 200, 'Distributor logs in via mobile');
    const distToken = distLogin.data.data.token;
    const distSellerId = distLogin.data.data.seller.id;

    const dealerLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: 'dealer.test@painterp.local', password: 'Test@123456', clientType: 'mobile' },
    });
    assert(dealerLogin.status === 200, 'Dealer logs in via mobile');
    const dealerToken = dealerLogin.data.data.token;
    const dealerSellerId = dealerLogin.data.data.seller.id;

    // 2. Distributor Ledger List & Party Type Filtering
    console.log('\n1. DISTRIBUTOR LEDGER LIST & FILTERING');
    const distLedgersRes = await req('/ledger', { token: distToken });
    assert(distLedgersRes.status === 200 && distLedgersRes.data.success, 'Distributor GET /ledger returns HTTP 200');
    const distLedgers = distLedgersRes.data.data.ledgers;
    assert(Array.isArray(distLedgers) && distLedgers.length > 0, `Distributor has ${distLedgers.length} real party ledger(s)`);
    const sampleDistParty = distLedgers[0];
    assert(
      Math.abs((sampleDistParty.openingBalance + sampleDistParty.totalDebit - sampleDistParty.totalCredit) - sampleDistParty.closingBalance) < 0.02,
      `Distributor ledger reconciles: opening(${sampleDistParty.openingBalance}) + Dr(${sampleDistParty.totalDebit}) - Cr(${sampleDistParty.totalCredit}) = closing(${sampleDistParty.closingBalance})`,
    );

    const distSuppliers = await req('/ledger?partyType=SUPPLIER', { token: distToken });
    assert(
      distSuppliers.status === 200 && distSuppliers.data.data.ledgers.every(l => l.partyType === 'SUPPLIER'),
      'Distributor partyType=SUPPLIER filter returns only SUPPLIER parties',
    );

    // 3. Dealer Ledger List & Cross-Tenant Isolation
    console.log('\n2. DEALER LEDGER & CROSS-TENANT ISOLATION');
    const dealerLedgersRes = await req('/ledger', {
      token: dealerToken,
      headers: { 'x-seller-id': String(distSellerId) },
    });
    assert(dealerLedgersRes.status === 200, 'Dealer GET /ledger returns HTTP 200');
    const dealerPartyIds = dealerLedgersRes.data.data.ledgers.map(l => String(l.partyId));
    assert(
      !dealerPartyIds.includes(String(sampleDistParty.partyId)),
      'Dealer spoofing x-seller-id does NOT see Distributor parties',
    );

    const crossTenantDetail = await req(`/ledger/${sampleDistParty.partyId}`, { token: dealerToken });
    assert(crossTenantDetail.status === 404, 'Dealer blocked from Distributor party ledger detail (HTTP 404)');

    // 4. Live Accounting Accuracy, Date Filters & Payment Update
    console.log('\n3. ACCOUNTING ACCURACY, RUNNING BALANCES, DATE FILTERS & PAYMENT UPDATE');
    const ts = Date.now();
    const testParty = await Party.create({
      sellerId: dealerSellerId,
      name: `Ledger Accuracy Test Party ${ts}`,
      tradeName: `Ledger Test ${ts}`,
      partyType: 'CUSTOMER',
      phone: '9826099999',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      outstandingBalance: 10000,
      status: 'ACTIVE',
    });
    createdPartyIds.push(testParty._id);

    // Seed one historical invoice entry in Previous Month (2026-10-15)
    await PartyLedger.create({
      sellerId: dealerSellerId,
      partyId: testParty._id,
      date: new Date('2026-10-15T06:00:00.000Z'),
      entryType: 'INVOICE',
      referenceNumber: `TEST-INV-${ts}`,
      description: 'Historical Paint Sales Invoice',
      debit: 10000,
      credit: 0,
      runningBalance: 10000,
    });

    // Record live payment today via POST /payments (₹4,000 RECEIPT)
    const payRes = await req('/payments', {
      method: 'POST',
      token: dealerToken,
      body: {
        partyId: String(testParty._id),
        paymentType: 'RECEIPT',
        amount: 4000,
        paymentMode: 'UPI',
        referenceNumber: `UPI-${ts}`,
      },
    });
    assert(payRes.status === 201 && payRes.data.success, 'Live payment receipt recorded (₹4,000)');
    if (payRes.data?.data?._id) createdPaymentIds.push(payRes.data.data._id);

    // Verify full Party Ledger Statement (no date filter)
    const fullStmt = await req(`/ledger/${testParty._id}`, { token: dealerToken });
    assert(fullStmt.status === 200, 'GET /ledger/:partyId returns HTTP 200');
    const fsSum = fullStmt.data.data.summary;
    const fsEntries = fullStmt.data.data.entries;
    assert(fsEntries.length === 2, 'Full statement has exactly 2 entries (no double counting)');
    assert(fsSum.openingBalance === 0, `Full statement openingBalance is 0 (got ${fsSum.openingBalance})`);
    assert(fsSum.totalDebit === 10000 && fsSum.totalCredit === 4000, `Totals match: Dr=10000, Cr=4000`);
    assert(fsSum.closingBalance === 6000 && fsSum.closingBalanceType === 'RECEIVABLE', 'Closing balance reconciles to ₹6,000 RECEIVABLE');
    assert(fsEntries[0].runningBalance === 10000 && fsEntries[1].runningBalance === 6000, 'Chronological running balances reconcile: 10000 -> 6000');

    // Verify Today date filter (carries ₹10,000 as Opening Balance B/F!)
    const todayIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const todayStmt = await req(`/ledger/${testParty._id}?fromDate=${todayIst}&toDate=${todayIst}`, { token: dealerToken });
    assert(todayStmt.status === 200, `Today date filter (${todayIst}) returns HTTP 200`);
    assert(todayStmt.data.data.summary.openingBalance === 10000, `Today filter Opening Balance B/F = 10000 (got ${todayStmt.data.data.summary.openingBalance})`);
    assert(todayStmt.data.data.summary.totalDebit === 0 && todayStmt.data.data.summary.totalCredit === 4000, 'Today filter period Dr=0, Cr=4000');
    assert(todayStmt.data.data.summary.closingBalance === 6000 && todayStmt.data.data.entries.length === 1, 'Today filter Closing=6000 with 1 entry');

    // Verify Previous Month date filter (2026-10-01 to 2026-10-31)
    const prevStmt = await req(`/ledger/${testParty._id}?fromDate=2026-10-01&toDate=2026-10-31`, { token: dealerToken });
    assert(prevStmt.status === 200, 'Previous Month filter returns HTTP 200');
    assert(
      prevStmt.data.data.summary.openingBalance === 0 &&
        prevStmt.data.data.summary.totalDebit === 10000 &&
        prevStmt.data.data.summary.totalCredit === 0 &&
        prevStmt.data.data.summary.closingBalance === 10000,
      'Previous Month filter returns Opening=0, Dr=10000, Cr=0, Closing=10000',
    );

    // Invalid date range rejected with HTTP 400
    const badRange = await req(`/ledger/${testParty._id}?fromDate=2026-12-01&toDate=2026-11-01`, { token: dealerToken });
    assert(badRange.status === 400, 'Invalid date range (fromDate > toDate) rejected with HTTP 400');

    // 5. STAFF PERMISSIONS ON LEDGER API
    console.log('\n4. STAFF PERMISSIONS ON LEDGER API');
    const staffNoAcc = await User.create({
      name: 'Staff Without Accounting',
      email: `staff.noacc.${ts}@painterp.test`,
      phone: `93${String(ts).slice(-8)}`,
      passwordHash: 'Staff@12345',
      role: 'STAFF',
      sellerId: dealerSellerId,
      permissions: ['billing:view', 'inventory:view'],
      isActive: true,
      status: 'ACTIVE',
      mustChangePassword: false,
    });
    createdUserIds.push(staffNoAcc._id);

    const staffWithAcc = await User.create({
      name: 'Staff With Accounting',
      email: `staff.acc.${ts}@painterp.test`,
      phone: `92${String(ts).slice(-8)}`,
      passwordHash: 'Staff@12345',
      role: 'STAFF',
      sellerId: dealerSellerId,
      permissions: ['accounting:view'],
      isActive: true,
      status: 'ACTIVE',
      mustChangePassword: false,
    });
    createdUserIds.push(staffWithAcc._id);

    const noAccLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: staffNoAcc.email, password: 'Staff@12345', clientType: 'mobile' },
    });
    const noAccRes = await req('/ledger', { token: noAccLogin.data.data.token });
    assert(noAccRes.status === 403, 'STAFF without accounting:view REJECTED from GET /ledger (HTTP 403)');

    const withAccLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: staffWithAcc.email, password: 'Staff@12345', clientType: 'mobile' },
    });
    const withAccRes = await req('/ledger', { token: withAccLogin.data.data.token });
    assert(withAccRes.status === 200, 'STAFF with accounting:view AUTHORIZED on GET /ledger (HTTP 200)');

    console.log('\n====================================================================');
    console.log(`ALL PART 2.5 LEDGER VERIFICATION CHECKS PASSED (${passed}/${passed})!`);
    console.log('====================================================================');
  } finally {
    if (createdPaymentIds.length > 0) {
      const vouchers = await Voucher.find({ 'sourceEntity.entityId': { $in: createdPaymentIds } }).select('_id');
      const voucherIds = vouchers.map(v => v._id);
      if (voucherIds.length > 0) {
        await VoucherEntry.deleteMany({ voucherId: { $in: voucherIds } });
        await Voucher.deleteMany({ _id: { $in: voucherIds } });
      }
      await Payment.deleteMany({ _id: { $in: createdPaymentIds } });
    }
    if (createdPartyIds.length > 0) {
      await PartyLedger.deleteMany({ partyId: { $in: createdPartyIds } });
      await Party.deleteMany({ _id: { $in: createdPartyIds } });
    }
    if (createdUserIds.length > 0) {
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    await mongoose.disconnect();
  }
}

run().catch(err => {
  console.error('\nVerification failed:', err.message);
  process.exit(1);
});
