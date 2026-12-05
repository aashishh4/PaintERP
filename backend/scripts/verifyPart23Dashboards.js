import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { User } from '../src/models/User.js';
import { Seller } from '../src/models/Seller.js';
import { Invoice } from '../src/models/Invoice.js';
import { InventoryBatch } from '../src/models/InventoryBatch.js';
import { Party } from '../src/models/Party.js';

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
  console.log('PAINTERP PART 2.3 — SEPARATE DISTRIBUTOR & DEALER DASHBOARDS TEST');
  console.log('====================================================================\n');

  await mongoose.connect(MONGO_URI);

  const createdUserIds = [];
  const createdSellerIds = [];

  try {
    // 1. DISTRIBUTOR TEST ACCOUNT
    console.log('1. DISTRIBUTOR ACCOUNT DASHBOARD VERIFICATION');
    const distLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: 'distributor.test@painterp.local', password: 'Test@123456', clientType: 'mobile' },
    });
    assert(distLogin.status === 200, 'Distributor logs in via mobile');
    const distToken = distLogin.data.data.token;
    const distSellerId = distLogin.data.data.seller.id;

    const distDash = await req('/reports/dashboard', { token: distToken });
    assert(distDash.status === 200 && distDash.data.success, 'Distributor GET /reports/dashboard returns HTTP 200');
    const dData = distDash.data.data;

    assert(dData.sellerType === 'DISTRIBUTOR', 'Response identifies sellerType: DISTRIBUTOR');
    assert(dData.timezone === 'Asia/Kolkata', 'Response timezone is Asia/Kolkata');
    assert(typeof dData.metrics.availableStockUnits === 'number', `availableStockUnits is numeric (${dData.metrics.availableStockUnits})`);
    assert(typeof dData.metrics.availableStockValue === 'number', `availableStockValue is numeric (${dData.metrics.availableStockValue})`);
    assert(typeof dData.metrics.totalDealers === 'number', `totalDealers present for Distributor (${dData.metrics.totalDealers})`);
    assert(typeof dData.metrics.totalCustomers === 'number', `totalCustomers is numeric (${dData.metrics.totalCustomers})`);
    assert(typeof dData.metrics.totalSuppliers === 'number', `totalSuppliers is numeric (${dData.metrics.totalSuppliers})`);
    assert(Array.isArray(dData.lowStockItems) && dData.lowStockItems.length <= 5, `lowStockItems is top-5 array (count: ${dData.lowStockItems.length})`);
    assert(Array.isArray(dData.salesChart) && dData.salesChart.length === 7, 'salesChart has 7 IST calendar days');
    assert(Array.isArray(dData.recentTransactions), 'recentTransactions array returned');
    assert(Array.isArray(dData.recentInvoices), 'recentInvoices array returned');

    // Cross-check DB ground truth for Distributor
    const [dbDistDealers, dbDistBatches, dbDistCancelled] = await Promise.all([
      Seller.countDocuments({ sellerType: 'DEALER', parentDistributorId: distSellerId, status: 'ACTIVE' }),
      InventoryBatch.find({ sellerId: distSellerId, status: { $ne: 'EXPIRED' } }).lean(),
      Invoice.countDocuments({ sellerId: distSellerId, status: 'CANCELLED' }),
    ]);
    const expectedDistUnits = dbDistBatches.reduce((s, b) => s + Math.max(0, Number(b.availableQuantity) || 0), 0);
    assert(dData.metrics.totalDealers === dbDistDealers, `totalDealers (${dData.metrics.totalDealers}) matches MongoDB assigned active dealers (${dbDistDealers})`);
    assert(dData.metrics.availableStockUnits === expectedDistUnits, `availableStockUnits (${dData.metrics.availableStockUnits}) matches MongoDB batches sum (${expectedDistUnits})`);
    assert(dData.recentInvoices.every(inv => inv.status !== 'CANCELLED'), `Cancelled invoices excluded from recentInvoices (DB cancelled: ${dbDistCancelled})`);

    // 2. DEALER TEST ACCOUNT
    console.log('\n2. DEALER ACCOUNT DASHBOARD VERIFICATION');
    const dealerLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: 'dealer.test@painterp.local', password: 'Test@123456', clientType: 'mobile' },
    });
    assert(dealerLogin.status === 200, 'Dealer logs in via mobile');
    const dealerToken = dealerLogin.data.data.token;
    const dealerSellerId = dealerLogin.data.data.seller.id;

    const dealerDash = await req('/reports/dashboard', { token: dealerToken });
    assert(dealerDash.status === 200 && dealerDash.data.success, 'Dealer GET /reports/dashboard returns HTTP 200');
    const lData = dealerDash.data.data;

    assert(lData.sellerType === 'DEALER', 'Response identifies sellerType: DEALER');
    assert(lData.metrics.totalDealers === undefined && lData.totalDealers === undefined, 'totalDealers is NOT returned for Dealer');
    assert(typeof lData.metrics.totalCustomers === 'number', `Dealer totalCustomers is numeric (${lData.metrics.totalCustomers})`);
    assert(typeof lData.metrics.availableStockUnits === 'number', `Dealer availableStockUnits is numeric (${lData.metrics.availableStockUnits})`);
    assert(typeof lData.metrics.availableStockValue === 'number', `Dealer availableStockValue is numeric (${lData.metrics.availableStockValue})`);
    assert(Array.isArray(lData.lowStockItems) && lData.lowStockItems.length <= 5, `Dealer lowStockItems array (count: ${lData.lowStockItems.length})`);

    // Cross-check DB ground truth for Dealer
    const dbDealerCustomers = await Party.countDocuments({
      sellerId: dealerSellerId,
      status: 'ACTIVE',
      partyType: { $in: ['CUSTOMER', 'RETAILER', 'PAINT_SHOP', 'CONTRACTOR', 'PAINTER', 'OTHER'] },
    });
    assert(lData.metrics.totalCustomers === dbDealerCustomers, `Dealer totalCustomers (${lData.metrics.totalCustomers}) matches MongoDB (${dbDealerCustomers})`);

    // 3. DISTRIBUTOR STAFF & DEALER STAFF ROLE INHERITANCE
    console.log('\n3. DISTRIBUTOR STAFF & DEALER STAFF ROLE INHERITANCE');
    const ts = Date.now();
    const distStaff = await User.create({
      name: 'Distributor Staff Tester',
      email: `dist.staff.${ts}@painterp.test`,
      phone: `96${String(ts).slice(-8)}`,
      passwordHash: 'Staff@12345',
      role: 'STAFF',
      sellerId: distSellerId,
      permissions: ['billing:view', 'inventory:view', 'report:view'],
      isActive: true,
      status: 'ACTIVE',
      mustChangePassword: false,
    });
    createdUserIds.push(distStaff._id);

    const dealerStaff = await User.create({
      name: 'Dealer Staff Tester',
      email: `dealer.staff.${ts}@painterp.test`,
      phone: `95${String(ts).slice(-8)}`,
      passwordHash: 'Staff@12345',
      role: 'STAFF',
      sellerId: dealerSellerId,
      permissions: ['billing:create', 'inventory:view', 'report:view'],
      isActive: true,
      status: 'ACTIVE',
      mustChangePassword: false,
    });
    createdUserIds.push(dealerStaff._id);

    const distStaffLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: distStaff.email, password: 'Staff@12345', clientType: 'mobile' },
    });
    assert(distStaffLogin.status === 200, 'Distributor STAFF logs in via mobile');
    assert(distStaffLogin.data.data.seller.sellerType === 'DISTRIBUTOR', 'Distributor STAFF inherits sellerType: DISTRIBUTOR');
    const distStaffDash = await req('/reports/dashboard', { token: distStaffLogin.data.data.token });
    assert(distStaffDash.status === 200 && distStaffDash.data.data.sellerType === 'DISTRIBUTOR', 'Distributor STAFF receives DISTRIBUTOR dashboard metrics');
    assert(distStaffDash.data.data.metrics.totalSales === dData.metrics.totalSales, 'Distributor STAFF sees exact parent Distributor tenant data');

    const dealerStaffLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: dealerStaff.email, password: 'Staff@12345', clientType: 'mobile' },
    });
    assert(dealerStaffLogin.status === 200, 'Dealer STAFF logs in via mobile');
    assert(dealerStaffLogin.data.data.seller.sellerType === 'DEALER', 'Dealer STAFF inherits sellerType: DEALER');
    const dealerStaffDash = await req('/reports/dashboard', { token: dealerStaffLogin.data.data.token });
    assert(dealerStaffDash.status === 200 && dealerStaffDash.data.data.sellerType === 'DEALER', 'Dealer STAFF receives DEALER dashboard metrics (never DISTRIBUTOR)');
    assert(dealerStaffDash.data.data.metrics.totalDealers === undefined, 'Dealer STAFF does NOT receive Distributor totalDealers');

    // 4. TENANT ISOLATION & EMPTY DATASET VERIFICATION
    console.log('\n4. TENANT ISOLATION & EMPTY DATASET VERIFICATION');
    const spoofedDealerDash = await req('/reports/dashboard', {
      token: dealerToken,
      headers: { 'x-seller-id': String(distSellerId) },
    });
    assert(
      spoofedDealerDash.status === 200 && spoofedDealerDash.data.data.sellerType === 'DEALER' && spoofedDealerDash.data.data.metrics.totalSales === lData.metrics.totalSales,
      'Dealer spoofing x-seller-id to Distributor still receives ONLY Dealer metrics',
    );

    // Brand new empty Dealer tenant
    const emptySeller = await Seller.create({
      businessName: `Empty Test Dealer ${ts}`,
      tradeName: `Empty Test Dealer ${ts}`,
      sellerType: 'DEALER',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      status: 'ACTIVE',
    });
    createdSellerIds.push(emptySeller._id);
    const emptyUser = await User.create({
      name: 'Empty Dealer Owner',
      email: `empty.dealer.${ts}@painterp.test`,
      phone: `94${String(ts).slice(-8)}`,
      passwordHash: 'Empty@12345',
      role: 'DEALER',
      sellerId: emptySeller._id,
      isActive: true,
      status: 'ACTIVE',
      mustChangePassword: false,
    });
    createdUserIds.push(emptyUser._id);

    const emptyLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: emptyUser.email, password: 'Empty@12345', clientType: 'mobile' },
    });
    const emptyDash = await req('/reports/dashboard', { token: emptyLogin.data.data.token });
    const eData = emptyDash.data.data;
    assert(
      emptyDash.status === 200 &&
        eData.metrics.todaySales === 0 &&
        eData.metrics.availableStockUnits === 0 &&
        eData.metrics.availableStockValue === 0 &&
        eData.metrics.totalCustomers === 0 &&
        eData.lowStockItems.length === 0 &&
        eData.recentInvoices.length === 0 &&
        eData.recentTransactions.length === 0 &&
        eData.salesChart.length === 7 &&
        eData.salesChart.every(b => b.amount === 0),
      'Empty tenant returns valid zero metrics, empty arrays, and 7 zero IST chart buckets',
    );

    console.log('\n--- LIVE DISTRIBUTOR API SAMPLE ---');
    console.log(JSON.stringify({
      sellerType: dData.sellerType,
      timezone: dData.timezone,
      metrics: dData.metrics,
      lowStockItemsCount: dData.lowStockItems.length,
      recentTransactionsCount: dData.recentTransactions.length,
      recentInvoicesCount: dData.recentInvoices.length,
      salesChartDays: dData.salesChart.map(c => `${c.date}(${c.day}):₹${c.amount}`),
    }, null, 2));

    console.log('\n--- LIVE DEALER API SAMPLE ---');
    console.log(JSON.stringify({
      sellerType: lData.sellerType,
      timezone: lData.timezone,
      metrics: lData.metrics,
      lowStockItemsCount: lData.lowStockItems.length,
      recentInvoicesCount: lData.recentInvoices.length,
      salesChartDays: lData.salesChart.map(c => `${c.date}(${c.day}):₹${c.amount}`),
    }, null, 2));

    console.log('\n====================================================================');
    console.log(`ALL PART 2.3 DASHBOARD VERIFICATION CHECKS PASSED (${passed}/${passed})!`);
    console.log('====================================================================');
  } finally {
    if (createdUserIds.length > 0) {
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    if (createdSellerIds.length > 0) {
      await Seller.deleteMany({ _id: { $in: createdSellerIds } });
    }
    await mongoose.disconnect();
  }
}

run().catch(err => {
  console.error('\nVerification failed:', err.message);
  process.exit(1);
});
