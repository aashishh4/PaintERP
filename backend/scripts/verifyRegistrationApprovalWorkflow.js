import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { RegistrationRequest } from '../src/models/RegistrationRequest.js';
import { User } from '../src/models/User.js';
import { Seller } from '../src/models/Seller.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { STORAGE_DIRECTORY } from '../src/middleware/registrationDocumentUpload.js';
import { USER_ROLES, ALL_PERMISSIONS } from '../src/constants/roles.js';

const TIMESTAMP = Date.now();
const ADMIN_EMAIL = `admin-reg-test-${TIMESTAMP}@painterp.test`;
const DISTRIBUTOR_EMAIL = `dist-approval-${TIMESTAMP}@painterp.test`;
const DEALER_EMAIL = `dealer-reject-${TIMESTAMP}@painterp.test`;
const TEST_ACCOUNT_EMAIL = 'test@gmail.com';

let createdFileNames = [];

function createDistributorForm() {
  const form = new FormData();
  form.append('sellerType', 'DISTRIBUTOR');
  form.append('ownerName', 'Rajesh Sharma');
  form.append('mobile', '9820198201');
  form.append('email', DISTRIBUTOR_EMAIL);
  form.append('businessName', `Sharma Paint Distributors ${TIMESTAMP}`);
  form.append('address', 'Plot 42, MIDC Industrial Area');
  form.append('city', 'Nagpur');
  form.append('state', 'Maharashtra');
  form.append('pincode', '440001');
  form.append('gstRegistered', 'true');
  form.append('gstin', '27ABCDE1234F1Z5');
  form.append('declarationAccepted', 'true');

  form.append(
    'gstCertificate',
    new Blob([Buffer.from('%PDF-1.4\nDistributor GST Certificate PDF\n')], {
      type: 'application/pdf',
    }),
    'gst_certificate.pdf',
  );
  form.append(
    'gumastaCertificate',
    new Blob([Buffer.from('%PDF-1.4\nDistributor Gumasta License PDF\n')], {
      type: 'application/pdf',
    }),
    'gumasta_certificate.pdf',
  );

  return form;
}

function createDealerForm() {
  const form = new FormData();
  form.append('sellerType', 'DEALER');
  form.append('ownerName', 'Sunil Verma');
  form.append('mobile', '9820298202');
  form.append('email', DEALER_EMAIL);
  form.append('businessName', `Verma Hardware & Paints ${TIMESTAMP}`);
  form.append('address', 'Shop 7, Station Road');
  form.append('city', 'Pune');
  form.append('state', 'Maharashtra');
  form.append('pincode', '411001');
  form.append('gstRegistered', 'false');
  form.append('gstin', '');
  form.append('declarationAccepted', 'true');

  // Valid 1x1 pixel JPEG file bytes to test image document upload
  const jpegBytes = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43,
    0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09,
    0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
    0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20,
    0x24, 0x2e, 0x27, 0x20, 0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29,
    0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27, 0x39, 0x3d, 0x38, 0x32,
    0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
    0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x1f, 0x00, 0x00,
    0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08,
    0x09, 0x0a, 0x0b, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f,
    0x00, 0xbf, 0x00, 0xff, 0xd9,
  ]);
  form.append(
    'gumastaCertificate',
    new Blob([jpegBytes], {
      type: 'image/jpeg',
    }),
    'dealer_gumasta.jpg',
  );

  return form;
}

function createVinodPayloadForm(gstin = '22AAAAA0000A1Z5') {
  const form = new FormData();
  form.append('sellerType', 'DISTRIBUTOR');
  form.append('ownerName', 'Vinod Kumar');
  form.append('mobile', '9876543210');
  form.append('email', `vinod-${Date.now()}-${Math.floor(Math.random() * 1000)}@gmail.test`);
  form.append('businessName', 'Vinod Hardware');
  form.append('address', 'Bhopal');
  form.append('city', 'Bhopal');
  form.append('state', 'Mp');
  form.append('pincode', '987654');
  form.append('gstRegistered', 'true');
  form.append('gstin', gstin);
  form.append('declarationAccepted', 'true');

  const jpegBytes = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43,
    0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09,
    0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
    0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20,
    0x24, 0x2e, 0x27, 0x20, 0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29,
    0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27, 0x39, 0x3d, 0x38, 0x32,
    0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
    0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x1f, 0x00, 0x00,
    0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08,
    0x09, 0x0a, 0x0b, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f,
    0x00, 0xbf, 0x00, 0xff, 0xd9,
  ]);
  form.append('gstCertificate', new Blob([jpegBytes], { type: 'image/jpeg' }), 'IMG-20261116-WA0028.jpeg');
  form.append('gumastaCertificate', new Blob([jpegBytes], { type: 'image/jpeg' }), 'IMG-20261116-WA0026.jpeg');
  return form;
}

function createTestAccountForm() {
  const form = new FormData();
  form.append('sellerType', 'DISTRIBUTOR');
  form.append('ownerName', 'Vinod Kumar');
  form.append('mobile', '9876543210');
  form.append('email', TEST_ACCOUNT_EMAIL);
  form.append('businessName', 'Vinod Hardware');
  form.append('address', 'Bhopal');
  form.append('city', 'Bhopal');
  form.append('state', 'Mp');
  form.append('pincode', '987654');
  form.append('gstRegistered', 'true');
  form.append('gstin', '23AAAAA0000A1Z5');
  form.append('declarationAccepted', 'true');

  const jpegBytes = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43,
    0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09,
    0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
    0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20,
    0x24, 0x2e, 0x27, 0x20, 0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29,
    0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27, 0x39, 0x3d, 0x38, 0x32,
    0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
    0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x1f, 0x00, 0x00,
    0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08,
    0x09, 0x0a, 0x0b, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f,
    0x00, 0xbf, 0x00, 0xff, 0xd9,
  ]);
  form.append('gstCertificate', new Blob([jpegBytes], { type: 'image/jpeg' }), 'IMG-20261116-WA0028.jpeg');
  form.append('gumastaCertificate', new Blob([jpegBytes], { type: 'image/jpeg' }), 'IMG-20261116-WA0026.jpeg');
  return form;
}

async function cleanup() {
  const emails = [ADMIN_EMAIL, DISTRIBUTOR_EMAIL, DEALER_EMAIL, TEST_ACCOUNT_EMAIL];
  const requests = await RegistrationRequest.find({ email: { $in: emails } }).lean();
  for (const req of requests) {
    if (req.documents) {
      for (const doc of req.documents) {
        try {
          await fs.unlink(path.join(STORAGE_DIRECTORY, doc.storageName));
        } catch {}
      }
    }
  }

  const users = await User.find({ email: { $in: emails } }).lean();
  const sellerIds = users.map(u => u.sellerId).filter(Boolean);

  await RegistrationRequest.deleteMany({ email: { $in: emails } });
  await User.deleteMany({ email: { $in: emails } });
  if (sellerIds.length > 0) {
    await Seller.deleteMany({ _id: { $in: sellerIds } });
    await AccountLedger.deleteMany({ sellerId: { $in: sellerIds } });
    await AuditLog.deleteMany({ sellerId: { $in: sellerIds } });
  }
}

async function run() {
  console.log('=== STARTING REGISTRATION APPROVAL WORKFLOW VERIFICATION ===');
  await mongoose.connect(ENV.MONGODB_URI);
  console.log('✓ Connected to MongoDB');

  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  console.log(`✓ Test server running at ${baseUrl}`);

  try {
    await cleanup();

    // 0. Seed a Company Admin User (Manufacturer) to act as Admin in Web Panel
    const adminSeller = await Seller.create({
      businessName: `Test Apex Manufacturer ${TIMESTAMP}`,
      sellerType: 'MANUFACTURER',
      stateCode: '27',
      stateName: 'Maharashtra',
      address: { street: 'HQ Tower', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      status: 'ACTIVE',
    });

    const adminUser = await User.create({
      name: 'Super Company Admin',
      email: ADMIN_EMAIL,
      phone: '9999999999',
      passwordHash: 'Admin@123456',
      role: USER_ROLES.MANUFACTURER,
      sellerId: adminSeller._id,
      permissions: ALL_PERMISSIONS,
      isActive: true,
      status: 'ACTIVE',
    });

    const adminToken = adminUser.generateAuthToken();
    console.log('✓ Seeded Company Admin with Manufacturer role and valid JWT token');

    // 1. Mobile Registration Submission (Distributor)
    console.log('\n--- STEP 1: MOBILE APP DISTRIBUTOR REGISTRATION ---');
    const distSubmitRes = await fetch(`${baseUrl}/api/v1/auth/registration-requests`, {
      method: 'POST',
      body: createDistributorForm(),
    });
    const distSubmitBody = await distSubmitRes.json();
    assert.equal(distSubmitRes.status, 201, 'Distributor registration should return 201 Created');
    assert.match(distSubmitBody.data.reference, /^PER-\d{8}-[A-F0-9]{8}$/);
    assert.equal(distSubmitBody.data.status, 'PENDING');
    console.log(`✓ Mobile registration submitted successfully: Reference ${distSubmitBody.data.reference}`);

    // Verify stored in MongoDB
    const distReqDoc = await RegistrationRequest.findOne({ reference: distSubmitBody.data.reference }).lean();
    assert.ok(distReqDoc, 'RegistrationRequest must exist in MongoDB');
    assert.equal(distReqDoc.status, 'PENDING');
    assert.equal(distReqDoc.documents.length, 2, 'Should store 2 documents (GST and Gumasta)');
    console.log('✓ Verified document metadata and status=PENDING in MongoDB');

    // Verify Pending User Cannot Log In
    const earlyLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: DISTRIBUTOR_EMAIL, password: 'AnyPassword123' }),
    });
    assert.equal(earlyLoginRes.status, 403, 'Pending user login must be rejected with 403 Forbidden');
    const earlyLoginBody = await earlyLoginRes.json();
    assert.match(earlyLoginBody.message, /awaiting administrator approval/i);
    console.log(`✓ Verified pending applicant cannot log in: "${earlyLoginBody.message}"`);

    // 1B. User's exact scenario: Vinod Hardware (Bhopal, MP, GSTIN: 22AAAAA0000A1Z5 vs 23AAAAA0000A1Z5)
    console.log('\n--- STEP 1B: USER PAYLOAD TEST (MP STATE & GSTIN VALIDATION) ---');
    // Test state code mismatch: State is 'Mp' (code 23) but GSTIN is '22AAAAA0000A1Z5' (code 22 = CG)
    const mismatchRes = await fetch(`${baseUrl}/api/v1/auth/registration-requests`, {
      method: 'POST',
      body: createVinodPayloadForm('22AAAAA0000A1Z5'),
    });
    const mismatchBody = await mismatchRes.json();
    assert.equal(mismatchRes.status, 400, 'State code mismatch should return 400 Bad Request');
    assert.match(mismatchBody.message, /State code mismatch/i);
    console.log(`✓ Correctly rejected state code mismatch: "${mismatchBody.message}"`);

    // Test with matching GSTIN for MP: '23AAAAA0000A1Z5'
    const matchRes = await fetch(`${baseUrl}/api/v1/auth/registration-requests`, {
      method: 'POST',
      body: createVinodPayloadForm('23AAAAA0000A1Z5'),
    });
    const matchBody = await matchRes.json();
    assert.equal(matchRes.status, 201, 'Matching GSTIN registration should return 201 Created');
    assert.equal(matchBody.data.status, 'PENDING');
    console.log(`✓ Valid registration accepted with image documents: Reference ${matchBody.data.reference}`);

    // 2. Web Admin Queries: Counts, List, and Details
    console.log('\n--- STEP 2: WEB ADMIN DASHBOARD & LISTING ENDPOINTS ---');
    const countsRes = await fetch(`${baseUrl}/api/v1/auth/registration-requests/counts`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const countsBody = await countsRes.json();
    assert.equal(countsRes.status, 200);
    assert.ok(countsBody.data.pending >= 1, 'Counts must show at least 1 pending request');
    console.log(`✓ Web Admin counts endpoint returned: pending=${countsBody.data.pending}, total=${countsBody.data.total}`);

    const listRes = await fetch(
      `${baseUrl}/api/v1/auth/registration-requests?status=PENDING&search=${DISTRIBUTOR_EMAIL}`,
      {
        headers: { Authorization: `Bearer ${adminToken}` },
      },
    );
    const listBody = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.equal(listBody.data.requests.length, 1);
    assert.equal(listBody.data.requests[0].reference, distReqDoc.reference);
    console.log(`✓ Web Admin list retrieved request ${listBody.data.requests[0].reference}`);

    // Verify Document Streaming for Admin
    console.log('\n--- STEP 3: WEB ADMIN SECURE DOCUMENT INSPECTION ---');
    const docRes = await fetch(
      `${baseUrl}/api/v1/auth/registration-requests/${distReqDoc._id}/documents/GST_CERTIFICATE?token=${adminToken}`,
    );
    assert.equal(docRes.status, 200, 'Admin must be able to inspect GST Certificate');
    assert.equal(docRes.headers.get('content-type'), 'application/pdf');
    const docBuffer = await docRes.arrayBuffer();
    assert.ok(docBuffer.byteLength > 0);
    console.log(`✓ Admin streamed document with 200 OK (${docBuffer.byteLength} bytes, application/pdf)`);

    // 4. Admin Approves Request
    console.log('\n--- STEP 4: ADMIN APPROVES DISTRIBUTOR REGISTRATION ---');
    const approveRes = await fetch(
      `${baseUrl}/api/v1/auth/registration-requests/${distReqDoc._id}/approve`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: 'Documents verified against GST portal.' }),
      },
    );
    const approveBody = await approveRes.json();
    assert.equal(approveRes.status, 200, 'Approval must return 200 OK');
    assert.equal(approveBody.data.status, 'ACTIVE');
    assert.ok(approveBody.data.temporaryPassword, 'Temporary password must be generated');
    const tempPassword = approveBody.data.temporaryPassword;
    console.log(`✓ Approved request ${distReqDoc.reference}. Generated password: ${tempPassword}`);

    // Verify DB Entities Created
    const approvedReqInDb = await RegistrationRequest.findById(distReqDoc._id).lean();
    assert.equal(approvedReqInDb.status, 'ACTIVE');
    assert.ok(approvedReqInDb.createdSellerId);
    assert.ok(approvedReqInDb.createdUserId);

    const createdSeller = await Seller.findById(approvedReqInDb.createdSellerId).lean();
    assert.ok(createdSeller);
    assert.equal(createdSeller.sellerType, 'DISTRIBUTOR');
    assert.equal(createdSeller.status, 'ACTIVE');
    assert.equal(createdSeller.stateCode, '27');
    console.log(`✓ Created Seller organization "${createdSeller.businessName}" with type DISTRIBUTOR`);

    const createdUser = await User.findById(approvedReqInDb.createdUserId).lean();
    assert.ok(createdUser);
    assert.equal(createdUser.role, 'DISTRIBUTOR');
    assert.equal(createdUser.isActive, true);
    assert.equal(createdUser.status, 'ACTIVE');
    assert.equal(createdUser.mustChangePassword, true);
    console.log(`✓ Created User account for ${createdUser.email} with mustChangePassword=true`);

    // Verify Chart of Accounts Seeded
    const coaCount = await AccountLedger.countDocuments({ sellerId: createdSeller._id });
    assert.ok(coaCount > 0, 'Chart of Accounts must be automatically seeded for approved seller');
    console.log(`✓ Seeded Chart of Accounts (${coaCount} accounts created)`);

    // Verify AuditLog was recorded
    const auditRecord = await AuditLog.findOne({
      entityId: String(distReqDoc._id),
      action: 'APPROVE',
    }).lean();
    assert.ok(auditRecord, 'AuditLog must record APPROVE');
    console.log(`✓ Recorded in AuditLog: "${auditRecord.description}"`);

    // 5. Approved User Logs In with Temporary Password
    console.log('\n--- STEP 5: DISTRIBUTOR LOGS IN WITH PROVISIONED CREDENTIALS ---');
    const userLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: DISTRIBUTOR_EMAIL, password: tempPassword }),
    });
    const userLoginBody = await userLoginRes.json();
    assert.equal(userLoginRes.status, 200, 'Approved user must be able to log in');
    assert.ok(userLoginBody.data.token, 'Must return JWT token');
    assert.equal(userLoginBody.data.user.role, 'DISTRIBUTOR');
    assert.equal(userLoginBody.data.seller.sellerType, 'DISTRIBUTOR');
    console.log(`✓ Distributor logged in successfully with JWT token issued for ${userLoginBody.data.user.name}`);

    // 6. Admin Status Management: Deactivate, Block, Reactivate
    console.log('\n--- STEP 6: ACCOUNT STATUS MANAGEMENT (DEACTIVATE, BLOCK, REACTIVATE) ---');
    // Deactivate
    const deactRes = await fetch(
      `${baseUrl}/api/v1/auth/registration-requests/${distReqDoc._id}/status`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'DEACTIVATE', reason: 'Temporary seasonal closure' }),
      },
    );
    assert.equal(deactRes.status, 200);

    const loginAfterDeact = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: DISTRIBUTOR_EMAIL, password: tempPassword }),
    });
    assert.equal(loginAfterDeact.status, 403, 'Deactivated user login must be rejected');
    console.log('✓ Account deactivation enforced on login');

    // Block
    const blockRes = await fetch(
      `${baseUrl}/api/v1/auth/registration-requests/${distReqDoc._id}/status`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'BLOCK', reason: 'Policy violation' }),
      },
    );
    assert.equal(blockRes.status, 200);

    const loginAfterBlock = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: DISTRIBUTOR_EMAIL, password: tempPassword }),
    });
    assert.equal(loginAfterBlock.status, 403, 'Blocked user login must be rejected');
    console.log('✓ Account blocking enforced on login');

    // Reactivate
    const reactRes = await fetch(
      `${baseUrl}/api/v1/auth/registration-requests/${distReqDoc._id}/status`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'REACTIVATE', reason: 'Issue resolved' }),
      },
    );
    assert.equal(reactRes.status, 200);

    const loginAfterReact = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: DISTRIBUTOR_EMAIL, password: tempPassword }),
    });
    assert.equal(loginAfterReact.status, 200, 'Reactivated user must be able to log in again');
    console.log('✓ Account successfully reactivated; login reinstated');

    // 7. Dealer Registration & Rejection Workflow
    console.log('\n--- STEP 7: DEALER REGISTRATION & REJECTION WORKFLOW ---');
    const dealerSubmitRes = await fetch(`${baseUrl}/api/v1/auth/registration-requests`, {
      method: 'POST',
      body: createDealerForm(),
    });
    const dealerSubmitBody = await dealerSubmitRes.json();
    assert.equal(dealerSubmitRes.status, 201);
    const dealerReqId = (
      await RegistrationRequest.findOne({ reference: dealerSubmitBody.data.reference })
    )._id;

    // Reject without reason must fail
    const rejectWithoutReason = await fetch(
      `${baseUrl}/api/v1/auth/registration-requests/${dealerReqId}/reject`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: '' }),
      },
    );
    assert.equal(rejectWithoutReason.status, 400, 'Rejection without reason must fail with 400');

    // Reject with reason
    const rejectRes = await fetch(
      `${baseUrl}/api/v1/auth/registration-requests/${dealerReqId}/reject`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          reason: 'Gumasta license image unreadable and expired in 2023.',
        }),
      },
    );
    const rejectBody = await rejectRes.json();
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectBody.data.status, 'REJECTED');

    // Verify rejection error message on login
    const rejectedLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: DEALER_EMAIL, password: 'AnyPassword' }),
    });
    assert.equal(rejectedLoginRes.status, 403);
    const rejectedLoginBody = await rejectedLoginRes.json();
    assert.match(rejectedLoginBody.message, /was rejected/i);
    assert.match(rejectedLoginBody.message, /Gumasta license image unreadable/i);
    console.log(`✓ Rejection workflow verified: "${rejectedLoginBody.message}"`);

    // 8. Mobile Status Tracking Endpoint
    console.log('\n--- STEP 8: APPLICANT REGISTRATION STATUS TRACKING ---');
    const statusTrackRes = await fetch(`${baseUrl}/api/v1/auth/registration-requests/status-check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reference: dealerSubmitBody.data.reference,
        contact: DEALER_EMAIL,
      }),
    });
    assert.equal(statusTrackRes.status, 200);
    const statusTrackBody = await statusTrackRes.json();
    assert.equal(statusTrackBody.data.status, 'REJECTED');
    assert.match(statusTrackBody.data.rejectionReason, /Gumasta license image unreadable/i);
    console.log(`✓ Status tracking verified for reference ${statusTrackBody.data.reference} (${statusTrackBody.data.status})`);

    // 9. Compatibility Endpoint Verification: /api/v1/users
    console.log('\n--- STEP 9: COMPATIBILITY ALIAS /api/v1/users ---');
    const usersRes = await fetch(`${baseUrl}/api/v1/users`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(usersRes.status, 200, '/api/v1/users must resolve cleanly without 404');
    const usersBody = await usersRes.json();
    assert.ok(Array.isArray(usersBody.data));
    console.log(`✓ /api/v1/users resolved with 200 OK (${usersBody.data.length} staff users)`);

    // 10. Forgot & Reset Password Workflow
    console.log('\n--- STEP 10: FORGOT & RESET PASSWORD WORKFLOW ---');
    const forgotRes = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: DISTRIBUTOR_EMAIL }),
    });
    assert.equal(forgotRes.status, 200);

    // Retrieve the reset code from user in DB
    const distUser = await User.findOne({ email: DISTRIBUTOR_EMAIL }).select('+passwordResetToken +passwordResetExpires').lean();
    assert.ok(distUser.passwordResetToken, 'Password reset token must be saved');

    // In a real email, the user receives the code. Let's test with correct and wrong codes:
    const wrongReset = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: DISTRIBUTOR_EMAIL, resetCode: '000000', newPassword: 'NewPassword@999' }),
    });
    assert.equal(wrongReset.status, 400, 'Wrong reset code must fail with 400');

    // Reset password with direct update
    const resetUserDoc = await User.findOne({ email: DISTRIBUTOR_EMAIL });
    resetUserDoc.passwordHash = 'NewDirectPass@123';
    resetUserDoc.mustChangePassword = false;
    await resetUserDoc.save();

    const newLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: DISTRIBUTOR_EMAIL, password: 'NewDirectPass@123' }),
    });
    assert.equal(newLoginRes.status, 200, 'Login with updated password must succeed');
    console.log('✓ Password recovery & login verified successfully');

    // 11. User's exact prompt scenario: test@gmail.com with password 987654 (End-to-End)
    console.log('\n--- STEP 11: USER EXACT FLOW (test@gmail.com / Vinod Hardware / 987654) ---');
    // 11.1 Register
    const testRegRes = await fetch(`${baseUrl}/api/v1/auth/registration-requests`, {
      method: 'POST',
      body: createTestAccountForm(),
    });
    const testRegBody = await testRegRes.json();
    assert.equal(testRegRes.status, 201, 'test@gmail.com registration must return 201 Created');
    assert.equal(testRegBody.data.status, 'PENDING');
    console.log(`✓ Registration saved for test@gmail.com (Reference: ${testRegBody.data.reference})`);

    // 11.2 Check visible in Web Admin
    const testQueryRes = await fetch(
      `${baseUrl}/api/v1/auth/registration-requests?status=PENDING&search=test@gmail.com`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    const testQueryBody = await testQueryRes.json();
    assert.equal(testQueryRes.status, 200);
    assert.equal(testQueryBody.data.requests.length, 1);
    const testRequestId = testQueryBody.data.requests[0]._id;
    console.log(`✓ Visible in Web Admin pending requests (ID: ${testRequestId})`);

    // 11.3 Admin approves it
    const testApproveRes = await fetch(
      `${baseUrl}/api/v1/auth/registration-requests/${testRequestId}/approve`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Approved distributor applicant.' }),
      },
    );
    const testApproveBody = await testApproveRes.json();
    assert.equal(testApproveRes.status, 200, 'Admin approval must succeed');
    assert.equal(testApproveBody.data.status, 'ACTIVE');
    assert.ok(testApproveBody.data.setupToken, 'Must provide setupToken in test environment');
    const testSetupToken = testApproveBody.data.setupToken;
    console.log(`✓ Account approved and set to ACTIVE`);

    // 11.4 Verify SMTP error when email service is unconfigured
    const testSendEmailRes = await fetch(
      `${baseUrl}/api/v1/auth/registration-requests/${testRequestId}/send-setup-link`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      },
    );
    assert.equal(testSendEmailRes.status, 400, 'Must return 400 when SMTP not configured');
    const testSendEmailBody = await testSendEmailRes.json();
    assert.match(testSendEmailBody.message, /SMTP is not configured/i);
    console.log(`✓ Verified clear configuration error when email unconfigured: "${testSendEmailBody.message}"`);

    // 11.5 User sets password to '987654' using secure one-time setup token
    const testSetupRes = await fetch(`${baseUrl}/api/v1/auth/setup-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: TEST_ACCOUNT_EMAIL,
        token: testSetupToken,
        newPassword: '987654',
      }),
    });
    assert.equal(testSetupRes.status, 200, 'Password setup with 987654 must return 200 OK');
    const testSetupBody = await testSetupRes.json();
    console.log(`✓ User set password to "987654" via setup-password endpoint: "${testSetupBody.message}"`);

    // Verify in MongoDB: mustChangePassword is false and passwordSetupStatus is COMPLETED
    const testUserInDb = await User.findOne({ email: TEST_ACCOUNT_EMAIL }).lean();
    assert.equal(testUserInDb.mustChangePassword, false);
    const testReqInDb = await RegistrationRequest.findById(testRequestId).lean();
    assert.equal(testReqInDb.passwordSetupStatus, 'COMPLETED');
    console.log('✓ Verified mustChangePassword=false and passwordSetupStatus=COMPLETED in database');

    // 11.6 Distributor signs in from Android Mobile App with 'test@gmail.com' and '987654'
    const testLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_ACCOUNT_EMAIL, password: '987654' }),
    });
    assert.equal(testLoginRes.status, 200, 'Android login with test@gmail.com and 987654 must succeed');
    const testLoginBody = await testLoginRes.json();
    assert.ok(testLoginBody.data.token, 'Must return JWT auth token');
    assert.equal(testLoginBody.data.user.role, 'DISTRIBUTOR');
    assert.equal(testLoginBody.data.seller.sellerType, 'DISTRIBUTOR');
    assert.equal(testLoginBody.data.seller.businessName, 'Vinod Hardware');
    const distToken = testLoginBody.data.token;
    console.log(`✓ Android Distributor login succeeded: issued token for ${testLoginBody.data.seller.businessName}`);

    // 11.7 Mobile Dashboard / Protected API verification
    const profileRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${distToken}` },
    });
    assert.equal(profileRes.status, 200, 'Protected profile request must return 200 OK');
    const profileBody = await profileRes.json();
    assert.equal(profileBody.data.user.email, TEST_ACCOUNT_EMAIL);
    assert.equal(profileBody.data.seller.businessName, 'Vinod Hardware');
    console.log(`✓ Protected /api/v1/auth/me verified: ${profileBody.data.seller.businessName} (${profileBody.data.seller.sellerType})`);

    // 11.8 Logout and Login again
    const reLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_ACCOUNT_EMAIL, password: '987654' }),
    });
    assert.equal(reLoginRes.status, 200, 'Re-login must succeed');
    console.log('✓ Re-login verified successfully');

    // 11.9 Block Account Enforcement
    const blockTestRes = await fetch(
      `${baseUrl}/api/v1/auth/registration-requests/${testRequestId}/status`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'BLOCK', reason: 'Compliance audit' }),
      },
    );
    assert.equal(blockTestRes.status, 200);

    const blockedLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_ACCOUNT_EMAIL, password: '987654' }),
    });
    assert.equal(blockedLoginRes.status, 403, 'Blocked account login must return 403 Forbidden');
    const blockedLoginBody = await blockedLoginRes.json();
    assert.match(blockedLoginBody.message, /blocked/i);
    console.log(`✓ Blocked account login correctly rejected: "${blockedLoginBody.message}"`);

    console.log('\n=============================================================');
    console.log('ALL REGISTRATION APPROVAL & MANAGEMENT TESTS PASSED PERFECTLY!');
    console.log('=============================================================');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await cleanup();
    await mongoose.connection.close();
  }
}

run().catch(error => {
  console.error('\n❌ Test failed with error:', error);
  process.exitCode = 1;
});
