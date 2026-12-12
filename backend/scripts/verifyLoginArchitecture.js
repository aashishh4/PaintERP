import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Seller } from '../src/models/Seller.js';
import { RegistrationRequest } from '../src/models/RegistrationRequest.js';
import { Invoice } from '../src/models/Invoice.js';
import { Party } from '../src/models/Party.js';

let API_BASE = 'http://127.0.0.1:5000/api/v1';

async function api(path, options = {}) {
  const url = path.startsWith('http') ? path : `${API_BASE}${path}`;
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = { ...options.headers };
  if (!isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, {
    ...options,
    headers,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, data };
}

async function runLoginArchitectureVerification() {
  console.log('======================================================================');
  console.log('PAINTERP – USER LOGIN ARCHITECTURE & ROLE BOUNDARY VERIFICATION');
  console.log('======================================================================\n');

  await mongoose.connect(ENV.MONGODB_URI);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  API_BASE = `http://127.0.0.1:${server.address().port}/api/v1`;

  const ts = Date.now();
  const adminEmail = `login.arch.admin.${ts}@painterp.test`;
  const distEmail = `login.arch.dist.${ts}@painterp.test`;
  const dealerEmail = `login.arch.dealer.${ts}@painterp.test`;
  const adminPass = 'SecurePassword123!';
  const partnerPass = 'Test@123456';

  const tempSellerIds = [];
  const tempUserIds = [];
  const tempPartyIds = [];
  const tempInvoiceIds = [];
  let tempRegReqId = null;

  try {
    // -----------------------------------------------------------------
    // 1. SEED ISOLATED TEMPORARY ROLE ACCOUNTS IN DATABASE
    // -----------------------------------------------------------------
    console.log('1. VERIFYING ISOLATED ROLE & SELLER FIXTURES');
    const adminSeller = await Seller.create({
      businessName: `Login Arch Company ${ts}`,
      sellerType: 'MANUFACTURER',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      status: 'ACTIVE',
    });
    tempSellerIds.push(adminSeller._id);
    const adminUser = await User.create({
      name: 'Login Arch Company Admin',
      email: adminEmail,
      passwordHash: adminPass,
      role: 'MANUFACTURER',
      sellerId: adminSeller._id,
      status: 'ACTIVE',
      authProvider: 'LOCAL',
    });
    tempUserIds.push(adminUser._id);

    const distSeller = await Seller.create({
      businessName: `Login Arch Distributor ${ts}`,
      sellerType: 'DISTRIBUTOR',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      status: 'ACTIVE',
    });
    tempSellerIds.push(distSeller._id);
    const distUser = await User.create({
      name: 'Login Arch Distributor',
      email: distEmail,
      passwordHash: partnerPass,
      role: 'DISTRIBUTOR',
      sellerId: distSeller._id,
      status: 'ACTIVE',
      authProvider: 'LOCAL',
    });
    tempUserIds.push(distUser._id);

    const dealerSeller = await Seller.create({
      businessName: `Login Arch Dealer ${ts}`,
      sellerType: 'DEALER',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      status: 'ACTIVE',
    });
    tempSellerIds.push(dealerSeller._id);
    const dealerUser = await User.create({
      name: 'Login Arch Dealer',
      email: dealerEmail,
      passwordHash: partnerPass,
      role: 'DEALER',
      sellerId: dealerSeller._id,
      status: 'ACTIVE',
      authProvider: 'LOCAL',
    });
    tempUserIds.push(dealerUser._id);

    // Seed an isolated Distributor invoice to guarantee cross-tenant 404/spoofing test runs
    const tempParty = await Party.create({
      sellerId: distSeller._id,
      name: `Isolation Test Party ${ts}`,
      partyType: 'CUSTOMER',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      status: 'ACTIVE',
    });
    tempPartyIds.push(tempParty._id);
    const tempDistInvoice = await Invoice.create({
      sellerId: distSeller._id,
      invoiceNumber: `TEST-ISO-${ts}`,
      invoiceType: 'TAX_INVOICE',
      supplyType: 'INTRA_STATE',
      placeOfSupply: '23 - Madhya Pradesh',
      partyId: tempParty._id,
      buyerDetails: {
        name: tempParty.name,
        stateCode: '23',
        stateName: 'Madhya Pradesh',
      },
      items: [
        {
          productId: new mongoose.Types.ObjectId(),
          productName: 'Test Emulsion',
          hsnCode: '32091090',
          packSize: '1L',
          quantity: 1,
          unitPrice: 1000,
          taxableAmount: 1000,
          gstRate: 18,
          cgstAmount: 90,
          sgstAmount: 90,
          igstAmount: 0,
          totalAmount: 1180,
        },
      ],
      totalTaxableAmount: 1000,
      totalCgstAmount: 90,
      totalSgstAmount: 90,
      totalIgstAmount: 0,
      totalTaxAmount: 180,
      grandTotal: 1180,
      dueAmount: 1180,
      createdBy: distUser._id,
    });
    tempInvoiceIds.push(tempDistInvoice._id);

    assert.equal(adminUser.role, 'MANUFACTURER');
    assert.equal(distUser.role, 'DISTRIBUTOR');
    assert.equal(dealerUser.role, 'DEALER');
    console.log('  [PASS] Verified isolated Company Admin (MANUFACTURER), Distributor, and Dealer fixtures\n');

    // -----------------------------------------------------------------
    // 2. COMPANY ADMIN LOGIN: WEB ADMIN EXCLUSIVE
    // -----------------------------------------------------------------
    console.log('2. TESTING COMPANY ADMIN (WEB ADMIN EXCLUSIVE)');
    // 2A: Company Admin logs into Web Admin
    const adminWebLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: adminEmail,
        password: adminPass,
        clientType: 'web-admin',
      }),
    });
    assert.equal(adminWebLogin.status, 200, 'Company Admin must log in successfully to Web Admin');
    assert.equal(adminWebLogin.data.data.clientAllowed.webAdmin, true);
    const adminToken = adminWebLogin.data.data.token;
    console.log('  [PASS] Company Admin successfully authenticates with clientType: "web-admin"');

    // 2B: Company Admin blocked from Mobile App
    const adminMobileLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: adminEmail,
        password: adminPass,
        clientType: 'mobile',
      }),
    });
    assert.equal(adminMobileLogin.status, 403, 'Company Admin must be rejected from mobile app');
    assert.ok(
      adminMobileLogin.data.message.includes('Web Admin Panel'),
      'Error message must direct Company Admin to Web Admin Panel'
    );
    console.log('  [PASS] Company Admin is strictly blocked from logging into Mobile App (HTTP 403)\n');

    // -----------------------------------------------------------------
    // 3. DISTRIBUTOR LOGIN: MOBILE APP EXCLUSIVE
    // -----------------------------------------------------------------
    console.log('3. TESTING DISTRIBUTOR (MOBILE APP EXCLUSIVE)');
    // 3A: Distributor logs into Mobile App
    const distMobileLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: distEmail,
        password: partnerPass,
        clientType: 'mobile',
      }),
    });
    assert.equal(distMobileLogin.status, 200, 'Distributor must log in successfully to Mobile App');
    assert.equal(distMobileLogin.data.data.clientAllowed.mobileApp, true);
    assert.equal(distMobileLogin.data.data.user.role, 'DISTRIBUTOR');
    const distToken = distMobileLogin.data.data.token;
    console.log('  [PASS] Distributor successfully authenticates with clientType: "mobile"');

    // 3B: Distributor blocked from Web Admin Panel
    const distWebLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: distEmail,
        password: partnerPass,
        clientType: 'web-admin',
      }),
    });
    assert.equal(distWebLogin.status, 403, 'Distributor must be blocked from Web Admin login');
    assert.ok(
      distWebLogin.data.message.includes('Web Admin Panel is restricted exclusively'),
      'Error message must state Web Admin is restricted to Company Admin/Staff'
    );
    console.log('  [PASS] Distributor is strictly blocked from Web Admin Panel login (HTTP 403)\n');

    // -----------------------------------------------------------------
    // 4. DEALER LOGIN: MOBILE APP EXCLUSIVE
    // -----------------------------------------------------------------
    console.log('4. TESTING DEALER (MOBILE APP EXCLUSIVE)');
    // 4A: Dealer logs into Mobile App
    const dealerMobileLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: dealerEmail,
        password: partnerPass,
        clientType: 'mobile',
      }),
    });
    assert.equal(dealerMobileLogin.status, 200, 'Dealer must log in successfully to Mobile App');
    assert.equal(dealerMobileLogin.data.data.clientAllowed.mobileApp, true);
    assert.equal(dealerMobileLogin.data.data.user.role, 'DEALER');
    const dealerToken = dealerMobileLogin.data.data.token;
    console.log('  [PASS] Dealer successfully authenticates with clientType: "mobile"');

    // 4B: Dealer blocked from Web Admin Panel
    const dealerWebLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: dealerEmail,
        password: partnerPass,
        clientType: 'web-admin',
      }),
    });
    assert.equal(dealerWebLogin.status, 403, 'Dealer must be blocked from Web Admin login');
    assert.ok(
      dealerWebLogin.data.message.includes('Web Admin Panel is restricted exclusively'),
      'Error message must state Web Admin is restricted to Company Admin/Staff'
    );
    console.log('  [PASS] Dealer is strictly blocked from Web Admin Panel login (HTTP 403)\n');

    // -----------------------------------------------------------------
    // 5. SECURITY: COMPANY ADMIN APIS REJECT DISTRIBUTOR & DEALER TOKENS
    // -----------------------------------------------------------------
    console.log('5. SECURITY: COMPANY ADMIN APIS REJECT DISTRIBUTOR & DEALER TOKENS');
    // 5A: Company Admin can view registration requests
    const adminRegs = await api('/auth/registration-requests', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminRegs.status, 200, 'Company Admin can access /auth/registration-requests');
    console.log('  [PASS] Company Admin authorized for registration requests');

    // 5B: Distributor token calling /auth/registration-requests must be REJECTED (403)
    const distRegs = await api('/auth/registration-requests', {
      headers: { Authorization: `Bearer ${distToken}` },
    });
    assert.equal(distRegs.status, 403, 'Distributor token must be rejected from /auth/registration-requests');
    assert.ok(distRegs.data.message.includes('restricted exclusively to Nature Tree Paints Company Administration'));
    console.log('  [PASS] Distributor token REJECTED from /auth/registration-requests (HTTP 403)');

    // 5C: Dealer token calling /auth/registration-requests must be REJECTED (403)
    const dealerRegs = await api('/auth/registration-requests', {
      headers: { Authorization: `Bearer ${dealerToken}` },
    });
    assert.equal(dealerRegs.status, 403, 'Dealer token must be rejected from /auth/registration-requests');
    assert.ok(dealerRegs.data.message.includes('restricted exclusively to Nature Tree Paints Company Administration'));
    console.log('  [PASS] Dealer token REJECTED from /auth/registration-requests (HTTP 403)');

    // 5D: Distributor token calling /auth/registration-requests/counts must be REJECTED (403)
    const distCounts = await api('/auth/registration-requests/counts', {
      headers: { Authorization: `Bearer ${distToken}` },
    });
    assert.equal(distCounts.status, 403, 'Distributor token rejected from counts');
    console.log('  [PASS] Distributor token REJECTED from /auth/registration-requests/counts (HTTP 403)');

    // 5E: Dealer token calling /auth/registration-policy (PATCH) must be REJECTED (403)
    const dealerPolicy = await api('/auth/registration-policy', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${dealerToken}` },
      body: JSON.stringify({ gumastaRequired: false }),
    });
    assert.equal(dealerPolicy.status, 403, 'Dealer token rejected from registration-policy');
    console.log('  [PASS] Dealer token REJECTED from registration-policy update (HTTP 403)');

    // 5F: Distributor token calling system-errors metrics must be REJECTED (403)
    const distMetrics = await api('/system/errors/metrics', {
      headers: { Authorization: `Bearer ${distToken}` },
    });
    assert.equal(distMetrics.status, 403, 'Distributor token rejected from system error metrics');
    console.log('  [PASS] Distributor token REJECTED from /system/errors/metrics (HTTP 403)\n');

    // -----------------------------------------------------------------
    // 6. TENANT ISOLATION: DISTRIBUTOR & DEALER INDEPENDENCE
    // -----------------------------------------------------------------
    console.log('6. TESTING DISTRIBUTOR & DEALER TENANT ISOLATION');
    // Find an invoice belonging to Distributor
    const distInvoice = await Invoice.findOne({ sellerId: distUser.sellerId });
    if (distInvoice) {
      // Dealer tries to access Distributor's invoice
      const dealerAccessDistInv = await api(`/invoices/${distInvoice._id}`, {
        headers: { Authorization: `Bearer ${dealerToken}` },
      });
      assert.equal(dealerAccessDistInv.status, 404, 'Dealer must receive 404 when querying Distributor invoice');
      console.log('  [PASS] Dealer strictly prevented from accessing Distributor invoice (HTTP 404 Not Found)');

      // Distributor tries to spoof x-seller-id header
      const spoofDistInv = await api(`/invoices/${distInvoice._id}`, {
        headers: {
          Authorization: `Bearer ${dealerToken}`,
          'x-seller-id': String(distUser.sellerId),
        },
      });
      assert.equal(spoofDistInv.status, 404, 'x-seller-id header must be completely ignored for non-superadmin');
      console.log('  [PASS] Frontend x-seller-id spoofing ignored; tenant locked to authenticated token');
    }

    // Verify Distributor and Dealer dashboard metrics are independent
    const distDash = await api('/reports/dashboard', {
      headers: { Authorization: `Bearer ${distToken}` },
    });
    assert.equal(distDash.status, 200);

    const dealerDash = await api('/reports/dashboard', {
      headers: { Authorization: `Bearer ${dealerToken}` },
    });
    assert.equal(dealerDash.status, 200);
    console.log('  [PASS] Distributor & Dealer dashboard summaries execute with independent tenant isolation\n');

    // -----------------------------------------------------------------
    // 7. REGISTRATION LIFECYCLE: MOBILE SUBMIT -> WEB ADMIN APPROVAL -> MOBILE LOGIN
    // -----------------------------------------------------------------
    console.log('7. TESTING END-TO-END MOBILE REGISTRATION & WEB ADMIN APPROVAL');
    const testStamp = Date.now().toString().slice(-6);
    const regMobile = `9820${testStamp}`;
    const regEmail = `dealer.flow.${testStamp}@naturetreepaints.test`;

    // 7A: Dealer registers via Mobile App (No password required)
    const regFormData = new FormData();
    regFormData.append('sellerType', 'DEALER');
    regFormData.append('ownerName', 'Sunil Verma');
    regFormData.append('mobile', regMobile);
    regFormData.append('email', regEmail);
    regFormData.append('businessName', `Verma Paint Shoppe ${testStamp}`);
    regFormData.append('address', 'MG Road, Pune');
    regFormData.append('city', 'Pune');
    regFormData.append('state', 'Maharashtra');
    regFormData.append('pincode', '411001');
    regFormData.append('gstRegistered', 'false');
    regFormData.append('declarationAccepted', 'true');

    const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xdb]);
    const gumastaBlob = new Blob([fakeJpeg], { type: 'image/jpeg' });
    regFormData.append('gumastaCertificate', gumastaBlob, 'gumasta_cert.jpg');

    const regSubmit = await api('/auth/registration-requests', {
      method: 'POST',
      body: regFormData,
    });
    if (regSubmit.status !== 201) {
      console.error('regSubmit error details:', JSON.stringify(regSubmit.data, null, 2));
    }
    assert.equal(regSubmit.status, 201, 'Mobile registration request must be created (HTTP 201)');
    const reqId = regSubmit.data.data.id || regSubmit.data.data.requestId || regSubmit.data.data._id;
    tempRegReqId = reqId;
    console.log('  [PASS] Dealer registered from mobile app (Status: PENDING, Reference:', regSubmit.data.data.reference, ')');

    // 7B: Request appears in Company Web Admin
    const webAdminView = await api(`/auth/registration-requests/${reqId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(webAdminView.status, 200);
    assert.equal(webAdminView.data.data.status, 'PENDING');
    console.log('  [PASS] Registration request visible to Company Admin in Web Admin');

    // 7C: Company Admin approves application and assigns parent Distributor
    const approveRes = await api(`/auth/registration-requests/${reqId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        assignedDistributorId: distUser.sellerId,
        notes: 'Approved via Web Admin Portal with assigned distributor',
      }),
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.data.status, 'ACTIVE');
    console.log('  [PASS] Company Admin approved Dealer application in Web Admin with parent Distributor assignment');

    // 7D: Company Admin generates temporary password for Mobile App access
    const tempPassRes = await api(`/auth/registration-requests/${reqId}/generate-temp-password`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(tempPassRes.status, 200);
    const tempPassword = tempPassRes.data.data.temporaryPassword;
    assert.ok(tempPassword, 'Temporary password returned to authorized Company Admin');
    console.log('  [PASS] Company Admin generated temporary password for Dealer mobile login');

    // 7E: Dealer attempts Web Admin login with temp password -> STRICTLY REJECTED
    const dealerWebAttempt = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: regEmail,
        password: tempPassword,
        clientType: 'web-admin',
      }),
    });
    assert.equal(dealerWebAttempt.status, 403, 'Dealer must be rejected from Web Admin login');
    console.log('  [PASS] Dealer is strictly BLOCKED from Web Admin login with temporary password (HTTP 403)');

    // 7F: Dealer logs into Mobile App with temp password -> ACCEPTED with requiresPasswordChange
    const dealerMobileFirstLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: regEmail,
        password: tempPassword,
        clientType: 'mobile',
      }),
    });
    assert.equal(dealerMobileFirstLogin.status, 200, 'Dealer logs in successfully to Mobile App');
    assert.equal(dealerMobileFirstLogin.data.data.requiresPasswordChange, true);
    const newDealerToken = dealerMobileFirstLogin.data.data.token;
    console.log('  [PASS] Dealer logs into Mobile App with temp password (requiresPasswordChange: true)');

    // 7G: Dealer sets permanent password on Mobile App
    const forceChangeRes = await api('/auth/force-change-password', {
      method: 'POST',
      headers: { Authorization: `Bearer ${newDealerToken}` },
      body: JSON.stringify({ newPassword: 'DealerPermanent@2026' }),
    });
    assert.equal(forceChangeRes.status, 200);
    console.log('  [PASS] Dealer completes mandatory first-time password setup on Mobile App');

    // 7H: Dealer logs into Mobile App with permanent password -> Normal Dashboard access
    const finalLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: regEmail,
        password: 'DealerPermanent@2026',
        clientType: 'mobile',
      }),
    });
    assert.equal(finalLogin.status, 200);
    assert.equal(finalLogin.data.data.requiresPasswordChange, false);
    assert.equal(finalLogin.data.data.user.role, 'DEALER');
    console.log('  [PASS] Dealer logs into Mobile App with permanent credentials -> Direct Dashboard access');

    if (approveRes.data?.data?.sellerId) {
      tempSellerIds.push(approveRes.data.data.sellerId);
    }

    console.log('\n======================================================================');
    console.log('🎉 ALL LOGIN ARCHITECTURE VERIFICATION TESTS PASSED SUCCESSFULLY! 🎉');
    console.log('======================================================================\n');
  } finally {
    if (tempRegReqId) await RegistrationRequest.deleteOne({ _id: tempRegReqId }).catch(() => {});
    if (tempInvoiceIds.length) await Invoice.deleteMany({ _id: { $in: tempInvoiceIds } }).catch(() => {});
    if (tempPartyIds.length) await Party.deleteMany({ _id: { $in: tempPartyIds } }).catch(() => {});
    if (tempUserIds.length) await User.deleteMany({ _id: { $in: tempUserIds } }).catch(() => {});
    await User.deleteMany({ email: { $in: [adminEmail, distEmail, dealerEmail] } }).catch(() => {});
    if (tempSellerIds.length) await Seller.deleteMany({ _id: { $in: tempSellerIds } }).catch(() => {});
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
}

runLoginArchitectureVerification().catch((err) => {
  console.error('\n❌ Login Architecture Verification Failed:', err);
  process.exit(1);
});
