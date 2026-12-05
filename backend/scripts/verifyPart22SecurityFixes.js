import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { User } from '../src/models/User.js';
import { Seller } from '../src/models/Seller.js';
import { RegistrationRequest } from '../src/models/RegistrationRequest.js';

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
  if (body && typeof body === 'object' && !(body instanceof FormData)) {
    hdrs['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${endpoint}`, { method, headers: hdrs, body: payload });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data };
}

async function run() {
  console.log('====================================================================');
  console.log('PAINTERP PART 2.2 — CRITICAL SECURITY & GST API VERIFICATION');
  console.log('====================================================================\n');

  await mongoose.connect(MONGO_URI);

  const createdSellerIds = [];
  const createdUserIds = [];

  try {
    // 0. Authenticate seeded Company Admin, Distributor, and Dealer
    const adminLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: 'admin@painterp.com', password: 'admin123', clientType: 'web-admin' },
    });
    assert(adminLogin.status === 200, 'Company Admin logs in via web-admin');
    const adminToken = adminLogin.data.data.token;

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

    // ------------------------------------------------------------------
    // FIX 1: TEMPORARY PASSWORD SECURITY
    // ------------------------------------------------------------------
    console.log('\n1. FIX 1 — TEMPORARY PASSWORD SECURITY');
    const ts = Date.now();
    const tempSeller = await Seller.create({
      businessName: `Temp Sec Dist ${ts}`,
      tradeName: `Temp Sec Dist ${ts}`,
      sellerType: 'DISTRIBUTOR',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      status: 'ACTIVE',
    });
    createdSellerIds.push(tempSeller._id);

    const tempUser = await User.create({
      name: 'Temp Security Tester',
      email: `temp.sec.${ts}@painterp.test`,
      phone: `97${String(ts).slice(-8)}`,
      passwordHash: 'Temp@12345',
      role: 'DISTRIBUTOR',
      sellerId: tempSeller._id,
      isActive: true,
      status: 'ACTIVE',
      mustChangePassword: true,
      isTemporaryPassword: true,
      tempPasswordExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
    createdUserIds.push(tempUser._id);

    const tempLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: tempUser.email, password: 'Temp@12345', clientType: 'mobile' },
    });
    assert(tempLogin.status === 200, 'Temporary-password user logs in');
    const tempToken = tempLogin.data.data.token;

    const tempMe = await req('/auth/me', { token: tempToken });
    assert(tempMe.status === 200, 'GET /auth/me allowed for temporary-password user');
    assert(tempMe.data.data.user.mustChangePassword === true, 'GET /auth/me returns mustChangePassword: true');
    assert(tempMe.data.data.user.isTemporaryPassword === true, 'GET /auth/me returns isTemporaryPassword: true');

    const tempDash = await req('/reports/dashboard', { token: tempToken });
    assert(tempDash.status === 403, 'Temporary-password user BLOCKED from /reports/dashboard (HTTP 403)');

    const tempInv = await req('/invoices', { token: tempToken });
    assert(tempInv.status === 403, 'Temporary-password user BLOCKED from /invoices (HTTP 403)');

    const tempParties = await req('/parties', { token: tempToken });
    assert(tempParties.status === 403, 'Temporary-password user BLOCKED from /parties (HTTP 403)');

    const forceChange = await req('/auth/force-change-password', {
      method: 'POST',
      token: tempToken,
      body: { newPassword: 'Permanent@123' },
    });
    assert(forceChange.status === 200, 'POST /auth/force-change-password succeeds for temporary-password user');
    const newToken = forceChange.data.data.token;

    const afterMe = await req('/auth/me', { token: newToken });
    assert(afterMe.status === 200 && afterMe.data.data.user.mustChangePassword === false, 'After password change, GET /auth/me returns mustChangePassword: false');

    const afterDash = await req('/reports/dashboard', { token: newToken });
    assert(afterDash.status === 200, 'After password change, GET /reports/dashboard succeeds (HTTP 200)');

    // ------------------------------------------------------------------
    // FIX 2: BLOCKED / DEACTIVATED USER & INACTIVE SELLER SECURITY
    // ------------------------------------------------------------------
    console.log('\n2. FIX 2 — BLOCKED / DEACTIVATED USER & SELLER SECURITY');
    // Set status = BLOCKED even with isActive = true to verify status check independently
    await User.updateOne({ _id: tempUser._id }, { $set: { status: 'BLOCKED', isActive: true } });
    const blockedMe = await req('/auth/me', { token: newToken });
    assert(blockedMe.status === 403, 'BLOCKED user rejected on GET /auth/me (HTTP 403) even if isActive=true');
    const blockedDash = await req('/reports/dashboard', { token: newToken });
    assert(blockedDash.status === 403, 'BLOCKED user rejected on GET /reports/dashboard (HTTP 403)');

    // Deactivated user
    await User.updateOne({ _id: tempUser._id }, { $set: { status: 'DEACTIVATED', isActive: false } });
    const deactivatedMe = await req('/auth/me', { token: newToken });
    assert(deactivatedMe.status === 403, 'DEACTIVATED user rejected on GET /auth/me (HTTP 403)');

    // Reactivate user but suspend seller organization
    await User.updateOne({ _id: tempUser._id }, { $set: { status: 'ACTIVE', isActive: true } });
    await Seller.updateOne({ _id: tempSeller._id }, { $set: { status: 'SUSPENDED' } });
    const suspendedSellerMe = await req('/auth/me', { token: newToken });
    assert(suspendedSellerMe.status === 403, 'User under SUSPENDED seller organization rejected on GET /auth/me (HTTP 403)');

    // Restore seller status
    await Seller.updateOne({ _id: tempSeller._id }, { $set: { status: 'ACTIVE' } });

    // ------------------------------------------------------------------
    // FIX 3: MANUFACTURER / COMPANY-ONLY API SECURITY
    // ------------------------------------------------------------------
    console.log('\n3. FIX 3 — MANUFACTURER / COMPANY-ONLY API SECURITY');
    const adminBom = await req('/manufacturing/bom', { token: adminToken });
    assert(adminBom.status === 200, 'Company Admin accesses /manufacturing/bom (HTTP 200)');
    const adminPayroll = await req('/payroll/employees', { token: adminToken });
    assert(adminPayroll.status === 200, 'Company Admin accesses /payroll/employees (HTTP 200)');
    const adminCompany = await req('/company/details', { token: adminToken });
    assert(adminCompany.status === 200, 'Company Admin accesses /company/details (HTTP 200)');

    const distBom = await req('/manufacturing/bom', { token: distToken });
    assert(distBom.status === 403, 'DISTRIBUTOR blocked from /manufacturing/bom (HTTP 403)');
    const distPayroll = await req('/payroll/employees', { token: distToken });
    assert(distPayroll.status === 403, 'DISTRIBUTOR blocked from /payroll/employees (HTTP 403)');
    const distCompany = await req('/company/details', { token: distToken });
    assert(distCompany.status === 403, 'DISTRIBUTOR blocked from /company/details (HTTP 403)');

    const dealerBom = await req('/manufacturing/bom', { token: dealerToken });
    assert(dealerBom.status === 403, 'DEALER blocked from /manufacturing/bom (HTTP 403)');
    const dealerPayroll = await req('/payroll/employees', { token: dealerToken });
    assert(dealerPayroll.status === 403, 'DEALER blocked from /payroll/employees (HTTP 403)');
    const dealerCompany = await req('/company/details', { token: dealerToken });
    assert(dealerCompany.status === 403, 'DEALER blocked from /company/details (HTTP 403)');

    // ------------------------------------------------------------------
    // FIX 4: DISTRIBUTOR / DEALER BACKEND ROLE GUARDS & parentDistributorId
    // ------------------------------------------------------------------
    console.log('\n4. FIX 4 — DISTRIBUTOR DEALER-NETWORK ROLE GUARDS & TENANT ISOLATION');
    const assignedDealer = await Seller.create({
      businessName: `Assigned Dealer ${ts}`,
      tradeName: `Assigned Dealer ${ts}`,
      sellerType: 'DEALER',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      parentDistributorId: distSellerId,
      status: 'ACTIVE',
    });
    createdSellerIds.push(assignedDealer._id);

    const otherDealer = await Seller.create({
      businessName: `Other Dist Dealer ${ts}`,
      tradeName: `Other Dist Dealer ${ts}`,
      sellerType: 'DEALER',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      parentDistributorId: tempSeller._id, // assigned to a DIFFERENT distributor
      status: 'ACTIVE',
    });
    createdSellerIds.push(otherDealer._id);

    const distDealersRes = await req(`/distributor/dealers?sellerId=${tempSeller._id}`, {
      token: distToken,
      headers: { 'x-seller-id': String(tempSeller._id) },
    });
    assert(distDealersRes.status === 200, 'Distributor accesses GET /distributor/dealers (HTTP 200)');
    const returnedIds = (distDealersRes.data.data || []).map(d => String(d._id));
    assert(returnedIds.includes(String(assignedDealer._id)), 'Assigned dealer (matching parentDistributorId) is returned');
    assert(!returnedIds.includes(String(otherDealer._id)), 'Other distributor dealer is NOT returned (spoofed sellerId/x-seller-id ignored)');

    const assignedDetailRes = await req(`/distributor/dealers/${assignedDealer._id}`, { token: distToken });
    assert(assignedDetailRes.status === 200, 'Distributor accesses own assigned dealer detail (HTTP 200)');

    const unassignedDetailRes = await req(`/distributor/dealers/${otherDealer._id}`, { token: distToken });
    assert(unassignedDetailRes.status === 404, 'Distributor blocked from accessing dealer assigned to another distributor (HTTP 404)');

    const dealerNetworkRes = await req('/distributor/dealers', { token: dealerToken });
    assert(dealerNetworkRes.status === 403, 'DEALER blocked from GET /distributor/dealers (HTTP 403)');

    const adminNetworkRes = await req('/distributor/dealers', { token: adminToken });
    assert(adminNetworkRes.status === 403, 'Company Admin blocked from Distributor-only GET /distributor/dealers (HTTP 403)');

    // ------------------------------------------------------------------
    // FIX 5: GST REPORTS API
    // ------------------------------------------------------------------
    console.log('\n5. FIX 5 — GST REPORTS API (/reports/gst-summary)');
    const gstSummaryDist = await req('/reports/gst-summary', { token: distToken });
    assert(gstSummaryDist.status === 200 && gstSummaryDist.data.success, 'Distributor GET /reports/gst-summary returns HTTP 200');
    assert(typeof gstSummaryDist.data.data?.totalTaxableValue === 'number', 'GST summary contains numeric totalTaxableValue');
    assert(typeof gstSummaryDist.data.data?.totalTax === 'number', 'GST summary contains numeric totalTax');

    const gstSummaryDealer = await req('/reports/gst-summary', { token: dealerToken });
    assert(gstSummaryDealer.status === 200 && gstSummaryDealer.data.success, 'Dealer GET /reports/gst-summary returns HTTP 200');

    const oldGstRoute = await req('/reports/gst', { token: distToken });
    assert(oldGstRoute.status === 404, 'Legacy wrong path /reports/gst returns HTTP 404 (replaced in ReportsScreen.js)');

    console.log('\n====================================================================');
    console.log(`ALL PART 2.2 SECURITY & GST VERIFICATION CHECKS PASSED (${passed}/${passed})!`);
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
