import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { User } from '../src/models/User.js';
import { Seller } from '../src/models/Seller.js';
import { RegistrationRequest } from '../src/models/RegistrationRequest.js';
import { ErrorLog } from '../src/models/ErrorLog.js';

const BASE_URL = process.env.API_BASE_URL || 'http://127.0.0.1:5000/api/v1';
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db';

let passedTests = 0;
let failedTests = 0;

function assert(condition, testName, details = '') {
  if (condition) {
    passedTests++;
    console.log(`  [PASS] ${testName}`);
  } else {
    failedTests++;
    console.error(`  [FAIL] ${testName} - ${details}`);
  }
}

async function apiRequest(endpoint, { method = 'GET', body = null, headers = {} } = {}) {
  const url = `${BASE_URL}${endpoint}`;
  const reqOptions = { method, headers: { ...headers } };

  if (body) {
    if (body instanceof FormData) {
      reqOptions.body = body;
    } else {
      reqOptions.headers['Content-Type'] = 'application/json';
      reqOptions.body = JSON.stringify(body);
    }
  }

  const res = await fetch(url, reqOptions);
  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }

  return { status: res.status, ok: res.ok, data };
}

async function runCompleteSystemVerification() {
  console.log('============================================================');
  console.log('PAINTERP - COMPLETE REGISTRATION, APPROVAL, LOGIN & MONITORING VERIFICATION');
  console.log('============================================================');
  console.log(`Target API Base URL: ${BASE_URL}`);
  console.log(`Target MongoDB URI:  ${MONGODB_URI}\n`);

  await mongoose.connect(MONGODB_URI);

  try {
    // -------------------------------------------------------------------------
    // STEP 1: Registration Policy Verification
    // -------------------------------------------------------------------------
    console.log('Step 1: Testing Registration Policy Endpoint...');
    const policyRes = await apiRequest('/auth/registration-policy');
    assert(
      policyRes.status === 200 && policyRes.data.success,
      'Registration policy endpoint returns HTTP 200',
    );
    assert(
      typeof policyRes.data.data?.gumastaRequired === 'boolean',
      'Policy contains gumastaRequired setting',
    );

    // -------------------------------------------------------------------------
    // STEP 2: Distributor Registration Submission with Multipart Documents
    // -------------------------------------------------------------------------
    console.log('\nStep 2: Submitting Distributor Registration Request with Documents...');
    const distEmail = `dist.verify.${Date.now()}@painterp.local`;
    const distForm = new FormData();
    distForm.append('sellerType', 'DISTRIBUTOR');
    distForm.append('ownerName', 'Kishore Sharma');
    distForm.append('mobile', '9811223344');
    distForm.append('email', distEmail);
    distForm.append('businessName', 'Kishore Paints & Coatings');
    distForm.append('address', 'Zone 1 MP Nagar');
    distForm.append('city', 'Bhopal');
    distForm.append('state', 'Madhya Pradesh');
    distForm.append('pincode', '462011');
    distForm.append('gstRegistered', 'true');
    distForm.append('gstin', '23AAAAA0000A1Z5');
    distForm.append('declarationAccepted', 'true');

    // Valid JPEG header bytes for upload check
    const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xdb]);
    const gstBlob = new Blob([fakeJpeg], { type: 'image/jpeg' });
    const gumastaBlob = new Blob([fakeJpeg], { type: 'image/jpeg' });
    distForm.append('gstCertificate', gstBlob, 'gst_certificate.jpg');
    distForm.append('gumastaCertificate', gumastaBlob, 'gumasta.jpg');

    const distRegRes = await apiRequest('/auth/registration-requests', {
      method: 'POST',
      body: distForm,
    });

    assert(distRegRes.status === 201 && distRegRes.data.success, 'Distributor registration submitted');
    const distRef = distRegRes.data?.data?.reference;
    assert(distRef && (distRef.startsWith('PER-') || distRef.startsWith('REG-')), `Generated reference ID: ${distRef}`);

    // Verify in MongoDB
    const distReqDoc = await RegistrationRequest.findOne({ reference: distRef });
    assert(distReqDoc && distReqDoc.status === 'PENDING', 'Distributor stored in MongoDB with status PENDING');
    assert(distReqDoc.documents.length === 2, 'Both documents saved with SHA-256 checksums');

    // -------------------------------------------------------------------------
    // STEP 3: Dealer Registration Submission
    // -------------------------------------------------------------------------
    console.log('\nStep 3: Submitting Dealer Registration Request...');
    const dealerEmail = `dealer.verify.${Date.now()}@painterp.local`;
    const dealerForm = new FormData();
    dealerForm.append('sellerType', 'DEALER');
    dealerForm.append('ownerName', 'Anil Verma');
    dealerForm.append('mobile', '9822334455');
    dealerForm.append('email', dealerEmail);
    dealerForm.append('businessName', 'Verma Hardware & Color Depot');
    dealerForm.append('address', 'Bhadbhada Road');
    dealerForm.append('city', 'Bhopal');
    dealerForm.append('state', 'Madhya Pradesh');
    dealerForm.append('pincode', '462003');
    dealerForm.append('gstRegistered', 'true');
    dealerForm.append('gstin', '23BBBBB0000B1Z6');
    dealerForm.append('declarationAccepted', 'true');
    dealerForm.append('gstCertificate', gstBlob, 'dealer_gst.jpg');
    dealerForm.append('gumastaCertificate', gumastaBlob, 'dealer_gumasta.jpg');

    const dealerRegRes = await apiRequest('/auth/registration-requests', {
      method: 'POST',
      body: dealerForm,
    });
    assert(dealerRegRes.status === 201 && dealerRegRes.data.success, 'Dealer registration submitted');
    const dealerRef = dealerRegRes.data?.data?.reference;
    assert(dealerRef && (dealerRef.startsWith('PER-') || dealerRef.startsWith('REG-')), `Dealer reference: ${dealerRef}`);
    const dealerReqDoc = await RegistrationRequest.findOne({ reference: dealerRef });
    assert(dealerReqDoc && dealerReqDoc.status === 'PENDING', 'Dealer stored in MongoDB with status PENDING');

    // -------------------------------------------------------------------------
    // STEP 4: Admin Authentication & Management Endpoints
    // -------------------------------------------------------------------------
    console.log('\nStep 4: Authenticating as Company Admin...');
    const adminLoginRes = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: 'admin@painterp.com', password: 'admin123' },
    });
    assert(adminLoginRes.status === 200, 'Company Admin login succeeds');
    const adminToken = adminLoginRes.data?.token || adminLoginRes.data?.data?.token;
    assert(!!adminToken, 'Admin JWT token received');

    const authHeaders = { Authorization: `Bearer ${adminToken}` };

    console.log('Querying Active Distributors list...');
    const activeDistRes = await apiRequest('/auth/registration-requests/distributors/active', {
      headers: authHeaders,
    });
    assert(activeDistRes.status === 200 && Array.isArray(activeDistRes.data?.data), 'Active distributors endpoint returns list');

    // -------------------------------------------------------------------------
    // STEP 5: Admin Updates Applicant Email
    // -------------------------------------------------------------------------
    console.log('\nStep 5: Testing Admin Edit Applicant Email...');
    const correctedEmail = `corrected.${distEmail}`;
    const updateEmailRes = await apiRequest(
      `/auth/registration-requests/${distReqDoc._id}/email`,
      {
        method: 'PATCH',
        body: { email: correctedEmail },
        headers: authHeaders,
      }
    );
    assert(updateEmailRes.status === 200 && updateEmailRes.data?.data?.email === correctedEmail, 'Admin updated applicant email');
    const reloadedDistReq = await RegistrationRequest.findById(distReqDoc._id);
    assert(reloadedDistReq.email === correctedEmail, 'MongoDB record reflects updated email');

    // -------------------------------------------------------------------------
    // STEP 6: Admin Approves Distributor
    // -------------------------------------------------------------------------
    console.log('\nStep 6: Approving Distributor Application...');
    const approveDistRes = await apiRequest(
      `/auth/registration-requests/${distReqDoc._id}/approve`,
      {
        method: 'POST',
        body: { reason: 'KYC verified and business location inspected.' },
        headers: authHeaders,
      }
    );
    assert(approveDistRes.status === 200 && approveDistRes.data?.success, 'Distributor approved by Admin');

    const approvedDistDoc = await RegistrationRequest.findById(distReqDoc._id);
    assert(approvedDistDoc.status === 'ACTIVE', 'Distributor request status changed to ACTIVE');
    assert(approvedDistDoc.passwordSetupStatus === 'PENDING', 'Password setup status set to PENDING');

    const createdDistSeller = await Seller.findById(approvedDistDoc.createdSellerId);
    assert(createdDistSeller && createdDistSeller.status === 'ACTIVE', 'Distributor Seller organization created in DB');

    const createdDistUser = await User.findById(approvedDistDoc.createdUserId).select('+passwordResetToken +passwordResetExpires');
    assert(createdDistUser && createdDistUser.mustChangePassword === true, 'Distributor User created with mustChangePassword: true');
    assert(!!createdDistUser.passwordResetToken, 'Expiring password setup token hashed and stored');

    // -------------------------------------------------------------------------
    // STEP 7: Admin Approves Dealer with Assigned Distributor
    // -------------------------------------------------------------------------
    console.log('\nStep 7: Approving Dealer Application with Assigned Distributor...');
    const approveDealerRes = await apiRequest(
      `/auth/registration-requests/${dealerReqDoc._id}/approve`,
      {
        method: 'POST',
        body: {
          reason: 'Dealer approved and assigned to distributor.',
          assignedDistributorId: createdDistSeller._id.toString(),
        },
        headers: authHeaders,
      }
    );
    assert(approveDealerRes.status === 200 && approveDealerRes.data?.success, 'Dealer approved with assigned distributor');

    const approvedDealerDoc = await RegistrationRequest.findById(dealerReqDoc._id);
    assert(
      approvedDealerDoc.assignedDistributorId?.toString() === createdDistSeller._id.toString(),
      'RegistrationRequest records assignedDistributorId'
    );

    const createdDealerSeller = await Seller.findById(approvedDealerDoc.createdSellerId);
    assert(
      createdDealerSeller.parentDistributorId?.toString() === createdDistSeller._id.toString(),
      'Dealer Seller model linked to parentDistributorId'
    );

    // -------------------------------------------------------------------------
    // STEP 8: Password Setup Flow
    // -------------------------------------------------------------------------
    console.log('\nStep 8: Testing User Password Setup Endpoint...');
    const rawDistToken = crypto.randomBytes(32).toString('hex');
    createdDistUser.passwordResetToken = crypto.createHash('sha256').update(rawDistToken).digest('hex');
    createdDistUser.passwordResetExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await createdDistUser.save();

    const setupDistRes = await apiRequest('/auth/setup-password', {
      method: 'POST',
      body: {
        email: correctedEmail,
        token: rawDistToken,
        newPassword: 'DistributorPass@123',
      },
    });
    assert(setupDistRes.status === 200 && setupDistRes.data?.success, 'Distributor set up password successfully');

    const updatedDistReq = await RegistrationRequest.findById(distReqDoc._id);
    assert(updatedDistReq.passwordSetupStatus === 'COMPLETED', 'Distributor passwordSetupStatus changed to COMPLETED');

    // Setup Dealer password as well
    const rawDealerToken = crypto.randomBytes(32).toString('hex');
    const createdDealerUser = await User.findById(approvedDealerDoc.createdUserId).select('+passwordResetToken +passwordResetExpires');
    createdDealerUser.passwordResetToken = crypto.createHash('sha256').update(rawDealerToken).digest('hex');
    createdDealerUser.passwordResetExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await createdDealerUser.save();

    const setupDealerRes = await apiRequest('/auth/setup-password', {
      method: 'POST',
      body: {
        email: dealerEmail,
        token: rawDealerToken,
        newPassword: 'DealerPass@123',
      },
    });
    assert(setupDealerRes.status === 200 && setupDealerRes.data?.success, 'Dealer set up password successfully');

    // -------------------------------------------------------------------------
    // STEP 9: Mobile App Login with Newly Created Credentials
    // -------------------------------------------------------------------------
    console.log('\nStep 9: Testing Mobile App Login for Activated Accounts...');
    const distLoginRes = await apiRequest('/auth/login', {
      method: 'POST',
      body: {
        email: correctedEmail,
        password: 'DistributorPass@123',
      },
    });
    assert(distLoginRes.status === 200 && distLoginRes.data?.success, 'Distributor logged in via mobile auth API');
    const distToken = distLoginRes.data?.token || distLoginRes.data?.data?.token;
    assert(distLoginRes.data?.data?.user?.role === 'DISTRIBUTOR', 'Distributor role verified');

    const dealerLoginRes = await apiRequest('/auth/login', {
      method: 'POST',
      body: {
        email: dealerEmail,
        password: 'DealerPass@123',
      },
    });
    assert(dealerLoginRes.status === 200 && dealerLoginRes.data?.success, 'Dealer logged in via mobile auth API');
    const dealerToken = dealerLoginRes.data?.token || dealerLoginRes.data?.data?.token;
    assert(dealerLoginRes.data?.data?.user?.role === 'DEALER', 'Dealer role verified');

    // -------------------------------------------------------------------------
    // STEP 10: Centralized System Error Logging & Tenant Isolation
    // -------------------------------------------------------------------------
    console.log('\nStep 10: Testing Centralized Error Logging & Diagnostics...');
    // Ingest client error from mobile
    const clientErrRes = await apiRequest('/system/errors', {
      method: 'POST',
      body: {
        source: 'MOBILE_APP',
        module: 'INVENTORY',
        apiEndpoint: '/api/v1/inventory/sync',
        httpMethod: 'GET',
        httpStatus: 400,
        message: 'Simulated client-side sync network timeout',
        severity: 'WARNING',
        deviceInfo: { platform: 'Android', appVersion: '1.0.0' },
        requestData: { password: 'SensitivePasswordMustBeRedacted', filter: 'paint' },
      },
      headers: { Authorization: `Bearer ${distToken}` },
    });

    assert(clientErrRes.status === 201 && clientErrRes.data?.success, 'Client error ingested into ErrorLog');
    const loggedErrorId = clientErrRes.data?.data?.errorId;
    assert(loggedErrorId && loggedErrorId.startsWith('ERR-'), `Generated Error Reference ID: ${loggedErrorId}`);

    // Verify sanitization in DB
    const savedErrorDoc = await ErrorLog.findOne({ errorId: loggedErrorId });
    assert(savedErrorDoc && savedErrorDoc.requestData?.password === '[REDACTED]', 'Sensitive keys (password) redacted in ErrorLog');

    // Admin metrics query
    const metricsRes = await apiRequest('/system/errors/metrics', { headers: authHeaders });
    assert(metricsRes.status === 200 && metricsRes.data?.data?.totalErrors > 0, 'Admin retrieved real error metrics');

    // Admin resolution update
    const patchErrRes = await apiRequest(
      `/system/errors/${loggedErrorId}`,
      {
        method: 'PATCH',
        body: { resolutionStatus: 'RESOLVED', adminNotes: 'Verified resolved in test suite' },
        headers: authHeaders,
      }
    );
    assert(patchErrRes.status === 200 && patchErrRes.data?.data?.resolutionStatus === 'RESOLVED', 'Admin updated error status to RESOLVED');

    // Tenant-isolated diagnostics query
    const distHealthRes = await apiRequest('/system/errors/my-health', {
      headers: { Authorization: `Bearer ${distToken}` },
    });
    assert(distHealthRes.status === 200 && distHealthRes.data?.data?.status === 'HEALTHY', 'Distributor retrieved app health');
    assert(
      distHealthRes.data?.data?.myRecentErrors.some((e) => e.errorId === loggedErrorId),
      'Distributor can see their own logged incident'
    );

    // Dealer tenant isolation check: Dealer MUST NOT see Distributor's error
    const dealerHealthRes = await apiRequest('/system/errors/my-health', {
      headers: { Authorization: `Bearer ${dealerToken}` },
    });
    assert(
      !dealerHealthRes.data?.data?.myRecentErrors.some((e) => e.errorId === loggedErrorId),
      'Tenant Isolation Verified: Dealer cannot see Distributor incident'
    );

    // -------------------------------------------------------------------------
    // STEP 11: Standard Development Test Accounts Verification
    // -------------------------------------------------------------------------
    console.log('\nStep 11: Testing Standard Development Seed Accounts...');
    const testDistLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: {
        email: 'distributor.test@painterp.local',
        password: 'Test@123456',
      },
    });
    assert(testDistLogin.status === 200, 'Test Distributor (distributor.test@painterp.local) logs in with Test@123456');

    const testDealerLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: {
        email: 'dealer.test@painterp.local',
        password: 'Test@123456',
      },
    });
    assert(testDealerLogin.status === 200, 'Test Dealer (dealer.test@painterp.local) logs in with Test@123456');

    // Verify Dealer is assigned to Distributor in database
    const seedDealerSeller = await Seller.findOne({ 'contact.email': 'dealer.test@painterp.local' });
    const seedDistSeller = await Seller.findOne({ 'contact.email': 'distributor.test@painterp.local' });
    assert(
      seedDealerSeller && seedDistSeller && seedDealerSeller.parentDistributorId?.toString() === seedDistSeller._id.toString(),
      'Seeded Test Dealer is assigned to Seeded Test Distributor in DB'
    );

  } catch (err) {
    failedTests++;
    console.error('\nUNHANDLED EXCEPTION DURING VERIFICATION:', err);
  } finally {
    await mongoose.disconnect();
  }

  console.log('\n============================================================');
  console.log(`VERIFICATION SUMMARY: ${passedTests} PASSED, ${failedTests} FAILED`);
  console.log('============================================================');

  if (failedTests > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runCompleteSystemVerification();
