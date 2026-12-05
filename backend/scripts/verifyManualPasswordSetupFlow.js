import mongoose from 'mongoose';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { User } from '../src/models/User.js';
import { Seller } from '../src/models/Seller.js';
import { RegistrationRequest } from '../src/models/RegistrationRequest.js';
import { AuditLog } from '../src/models/AuditLog.js';

const API_BASE = 'http://127.0.0.1:5000/api/v1';
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db';

let passedAssertions = 0;

function assert(condition, message) {
  if (!condition) {
    console.error(`  [FAIL] ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`  [PASS] ${message}`);
  passedAssertions++;
}

async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const headers = { ...(options.headers || {}) };
  let body = options.body;

  if (body && typeof body === 'object' && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body,
  });

  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }

  return { status: res.status, data };
}

async function runVerification() {
  console.log('======================================================================');
  console.log('PAINTERP – MANUAL PASSWORD SETUP & ACTIVATION FLOW VERIFICATION');
  console.log('======================================================================');
  console.log(`API Base: ${API_BASE}`);
  console.log(`Connecting to DB: ${MONGODB_URI}`);

  await mongoose.connect(MONGODB_URI);
  console.log('Connected to MongoDB.\n');

  try {
    // -------------------------------------------------------------------------
    // 1. EXISTING TEST ACCOUNTS INTEGRITY
    // -------------------------------------------------------------------------
    console.log('1. EXISTING TEST ACCOUNTS INTEGRITY & MOBILE NUMBER LOGIN');
    // Distributor email login
    const distEmailLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: 'distributor.test@painterp.local', password: 'Test@123456' },
    });
    assert(distEmailLogin.status === 200, 'Distributor test account logs in via email');
    assert(distEmailLogin.data?.data?.user?.mustChangePassword === false, 'Distributor test user has mustChangePassword: false');

    // Distributor mobile number login
    const distMobileLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { identifier: '9000000001', password: 'Test@123456' },
    });
    assert(distMobileLogin.status === 200, 'Distributor test account logs in via 10-digit mobile number');
    assert(distMobileLogin.data?.data?.user?.email === 'distributor.test@painterp.local', 'Mobile login resolved correct user profile');

    // Dealer email & mobile login
    const dealerEmailLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: 'dealer.test@painterp.local', password: 'Test@123456' },
    });
    assert(dealerEmailLogin.status === 200, 'Dealer test account logs in via email');

    const dealerMobileLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { mobile: '9000000002', password: 'Test@123456' },
    });
    assert(dealerMobileLogin.status === 200, 'Dealer test account logs in via mobile number');

    // Admin login
    const adminLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: 'admin@painterp.com', password: 'admin123' },
    });
    assert(adminLogin.status === 200, 'Company Admin logs in');
    const adminToken = adminLogin.data?.data?.token;
    const adminHeaders = { Authorization: `Bearer ${adminToken}` };

    // -------------------------------------------------------------------------
    // 2. SUBMIT DISTRIBUTOR REGISTRATION
    // -------------------------------------------------------------------------
    console.log('\n2. SUBMITTING NEW DISTRIBUTOR REGISTRATION REQUEST');
    const timestamp = Date.now();
    const newDistEmail = `manual.dist.${timestamp}@painterp.test`;
    const newDistMobile = `98${Math.floor(10000000 + Math.random() * 90000000)}`;

    const distFormData = new FormData();
    distFormData.append('sellerType', 'DISTRIBUTOR');
    distFormData.append('ownerName', 'Kailash Joshi');
    distFormData.append('mobile', newDistMobile);
    distFormData.append('email', newDistEmail);
    distFormData.append('businessName', 'Joshi Paints & Chemical Trading');
    distFormData.append('address', 'Plot 88 Industrial Area');
    distFormData.append('city', 'Indore');
    distFormData.append('state', 'Madhya Pradesh');
    distFormData.append('pincode', '452001');
    distFormData.append('gstRegistered', 'true');
    distFormData.append('gstin', '23AABCP9999A1Z1');
    distFormData.append('declarationAccepted', 'true');

    // Valid JPEG header bytes for upload check
    const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xdb]);
    const gstBlob = new Blob([fakeJpeg], { type: 'image/jpeg' });
    const gumastaBlob = new Blob([fakeJpeg], { type: 'image/jpeg' });
    distFormData.append('gstCertificate', gstBlob, 'gst_cert.jpg');
    distFormData.append('gumastaCertificate', gumastaBlob, 'gumasta_cert.jpg');

    const submitRes = await apiRequest('/auth/registration-requests', {
      method: 'POST',
      body: distFormData,
    });
    assert(submitRes.status === 201 && submitRes.data?.success, 'Distributor registration submitted');
    const distRef = submitRes.data?.data?.reference;
    const distReqDoc = await RegistrationRequest.findOne({ reference: distRef });
    const distRequestId = distReqDoc._id.toString();

    // -------------------------------------------------------------------------
    // 3. ADMIN APPROVAL WITHOUT SMTP
    // -------------------------------------------------------------------------
    console.log('\n3. ADMIN APPROVES DISTRIBUTOR (WITHOUT SMTP DEPENDENCY)');
    const approveRes = await apiRequest(`/auth/registration-requests/${distRequestId}/approve`, {
      method: 'POST',
      headers: adminHeaders,
      body: { reason: 'KYC verified successfully.' },
    });
    if (approveRes.status !== 200) {
      console.log('Approve failed details:', approveRes.status, approveRes.data);
    }
    assert(approveRes.status === 200 && approveRes.data?.success, 'Distributor approved by Admin without SMTP error');

    const approvedDistReq = await RegistrationRequest.findById(distRequestId);
    assert(approvedDistReq.status === 'ACTIVE', 'Registration request status changed to ACTIVE');
    assert(approvedDistReq.passwordSetupStatus === 'PENDING', 'Password setup status remains PENDING');

    const createdDistUser = await User.findById(approvedDistReq.createdUserId);
    assert(createdDistUser && createdDistUser.status === 'ACTIVE', 'User document created in MongoDB with status ACTIVE');
    assert(createdDistUser.mustChangePassword === true, 'User mustChangePassword is true');
    assert(createdDistUser.isTemporaryPassword === false, 'User isTemporaryPassword is initially false before generation');

    // -------------------------------------------------------------------------
    // 4. UNINITIALIZED CREDENTIALS LOGIN REJECTION
    // -------------------------------------------------------------------------
    console.log('\n4. VERIFYING LOGIN BLOCKED BEFORE TEMPORARY CREDENTIALS INITIALIZATION');
    const blockedLoginAttempt = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: newDistEmail, password: 'AnyPassword@123' },
    });
    assert(
      blockedLoginAttempt.status === 401 || blockedLoginAttempt.status === 403,
      'Login attempt rejected before credentials initialization'
    );

    // -------------------------------------------------------------------------
    // 5. ADMIN GENERATES TEMPORARY PASSWORD
    // -------------------------------------------------------------------------
    console.log('\n5. ADMIN GENERATES 24-HOUR TEMPORARY PASSWORD');
    const genTempRes = await apiRequest(`/auth/registration-requests/${distRequestId}/generate-temp-password`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert(genTempRes.status === 200 && genTempRes.data?.success, 'Admin generated temporary password (HTTP 200)');
    const tempPassword = genTempRes.data?.data?.temporaryPassword;
    assert(!!tempPassword && tempPassword.length >= 8, `Temporary password returned to Admin: ${tempPassword}`);
    assert(genTempRes.data?.data?.passwordSetupStatus === 'PENDING', 'Response indicates passwordSetupStatus is PENDING');

    const expiryTime = new Date(genTempRes.data?.data?.expiresAt).getTime();
    const nowTime = Date.now();
    const hoursUntilExpiry = (expiryTime - nowTime) / (1000 * 60 * 60);
    assert(hoursUntilExpiry >= 23.5 && hoursUntilExpiry <= 24.5, 'Temporary password expires in 24 hours');

    // Security Check: Plaintext password must NEVER be in MongoDB
    const userInDb = await User.findById(approvedDistReq.createdUserId).select('+passwordHash');
    assert(userInDb.passwordHash.startsWith('$2a$') || userInDb.passwordHash.startsWith('$2b$'), 'Password in MongoDB is a secure bcrypt hash');
    assert(!userInDb.passwordHash.includes(tempPassword), 'Plaintext password is NEVER stored in database');

    const reqInDb = await RegistrationRequest.findById(distRequestId).select('+temporaryPassword');
    assert(!reqInDb.temporaryPassword, 'Plaintext password is NEVER stored in RegistrationRequest');

    // Audit log verification
    const auditEvents = await AuditLog.find({
      entityId: String(distRequestId),
      action: 'UPDATE',
    });
    assert(auditEvents.length > 0, 'Audit log recorded password generation event');
    const hasPasswordInAudit = auditEvents.some((ev) => JSON.stringify(ev).includes(tempPassword));
    assert(!hasPasswordInAudit, 'Audit log does NOT contain the plaintext password');

    // -------------------------------------------------------------------------
    // 6. DISTRIBUTOR LOGS IN WITH TEMPORARY PASSWORD
    // -------------------------------------------------------------------------
    console.log('\n6. DISTRIBUTOR LOGS IN WITH TEMPORARY PASSWORD');
    // Login with Email
    const tempEmailLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: newDistEmail, password: tempPassword },
    });
    assert(tempEmailLogin.status === 200 && tempEmailLogin.data?.success, 'Distributor logged in with temporary password via email');
    assert(tempEmailLogin.data?.data?.requiresPasswordChange === true, 'Session indicates requiresPasswordChange: true');
    assert(tempEmailLogin.data?.data?.user?.mustChangePassword === true, 'user.mustChangePassword is true');
    const tempToken = tempEmailLogin.data?.data?.token;

    // Login with Mobile Number
    const tempMobileLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { identifier: newDistMobile, password: tempPassword },
    });
    assert(tempMobileLogin.status === 200, 'Distributor logged in with temporary password via mobile number');

    // -------------------------------------------------------------------------
    // 7. EXPIRED TEMPORARY PASSWORD REJECTION
    // -------------------------------------------------------------------------
    console.log('\n7. EXPIRED TEMPORARY PASSWORD REJECTION');
    // Artificially expire the temporary password
    await User.findByIdAndUpdate(createdDistUser._id, {
      tempPasswordExpires: new Date(Date.now() - 60 * 1000), // 1 min ago
    });

    const expiredLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: newDistEmail, password: tempPassword },
    });
    assert(expiredLogin.status === 401, 'Expired temporary password correctly rejected with HTTP 401');
    assert(
      expiredLogin.data?.message?.toLowerCase().includes('expired'),
      'Error message clearly informs that temporary password has expired'
    );

    // -------------------------------------------------------------------------
    // 8. ADMIN REGENERATES TEMPORARY PASSWORD
    // -------------------------------------------------------------------------
    console.log('\n8. ADMIN REGENERATES TEMPORARY PASSWORD');
    const regenRes = await apiRequest(`/auth/registration-requests/${distRequestId}/generate-temp-password`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert(regenRes.status === 200, 'Admin regenerated temporary password');
    const freshTempPassword = regenRes.data?.data?.temporaryPassword;
    assert(freshTempPassword !== tempPassword, 'Regenerated password is a new distinct secure credential');

    // Old password fails
    const oldPassLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: newDistEmail, password: tempPassword },
    });
    assert(oldPassLogin.status === 401, 'Old temporary password was properly revoked and rejected');

    // Fresh password succeeds
    const freshPassLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: newDistEmail, password: freshTempPassword },
    });
    assert(freshPassLogin.status === 200, 'Fresh temporary password accepted');
    const activeTempToken = freshPassLogin.data?.data?.token;

    // -------------------------------------------------------------------------
    // 9. BLOCKED ACCOUNT REJECTION
    // -------------------------------------------------------------------------
    console.log('\n9. BLOCKED ACCOUNT REJECTION');
    const blockRes = await apiRequest(`/auth/registration-requests/${distRequestId}/status`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: { action: 'BLOCK', reason: 'Security investigation.' },
    });
    assert(blockRes.status === 200, 'Account blocked by Admin');

    const blockedLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: newDistEmail, password: freshTempPassword },
    });
    assert(blockedLogin.status === 403, 'Blocked account rejected from logging in with HTTP 403');

    // Unblock
    await apiRequest(`/auth/registration-requests/${distRequestId}/status`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: { action: 'UNBLOCK', reason: 'Investigation resolved.' },
    });

    // -------------------------------------------------------------------------
    // 10. MANDATORY FIRST-LOGIN PASSWORD CHANGE
    // -------------------------------------------------------------------------
    console.log('\n10. MANDATORY FIRST-LOGIN PASSWORD CHANGE');
    const newPermanentPassword = 'PermanentPass@2026';

    const forceChangeRes = await apiRequest('/auth/force-change-password', {
      method: 'POST',
      headers: { Authorization: `Bearer ${activeTempToken}` },
      body: { newPassword: newPermanentPassword },
    });
    assert(forceChangeRes.status === 200 && forceChangeRes.data?.success, 'First-login password setup succeeded');
    assert(forceChangeRes.data?.data?.user?.mustChangePassword === false, 'user.mustChangePassword is now false');

    // Verify DB state
    const finalizedReq = await RegistrationRequest.findById(distRequestId);
    assert(finalizedReq.passwordSetupStatus === 'COMPLETED', 'passwordSetupStatus in MongoDB is now COMPLETED');
    assert(finalizedReq.temporaryPasswordExpiry === null, 'temporaryPasswordExpiry cleared in MongoDB');

    const finalizedUser = await User.findById(createdDistUser._id);
    assert(finalizedUser.mustChangePassword === false, 'User mustChangePassword is false in MongoDB');
    assert(finalizedUser.isTemporaryPassword === false, 'User isTemporaryPassword is false in MongoDB');

    // Temporary password can no longer be used
    const postChangeTempLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: newDistEmail, password: freshTempPassword },
    });
    assert(postChangeTempLogin.status === 401, 'Temporary password is fully revoked after permanent password setup');

    // Permanent password login works directly
    const permanentLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: newDistEmail, password: newPermanentPassword },
    });
    assert(permanentLogin.status === 200, 'Distributor logs in with permanent password');
    assert(permanentLogin.data?.data?.requiresPasswordChange === false, 'Session requiresPasswordChange is false (opens normal Dashboard)');

    // -------------------------------------------------------------------------
    // 11. DEALER FLOW WITH ASSIGNED DISTRIBUTOR
    // -------------------------------------------------------------------------
    console.log('\n11. COMPLETE DEALER WORKFLOW WITH ASSIGNED DISTRIBUTOR');
    const newDealerEmail = `manual.dealer.${timestamp}@painterp.test`;
    const newDealerMobile = `97${Math.floor(10000000 + Math.random() * 90000000)}`;

    const dealerFormData = new FormData();
    dealerFormData.append('sellerType', 'DEALER');
    dealerFormData.append('ownerName', 'Suresh Patel');
    dealerFormData.append('mobile', newDealerMobile);
    dealerFormData.append('email', newDealerEmail);
    dealerFormData.append('businessName', 'Patel Paint & Hardware Mart');
    dealerFormData.append('address', 'Market Road');
    dealerFormData.append('city', 'Indore');
    dealerFormData.append('state', 'Madhya Pradesh');
    dealerFormData.append('pincode', '452002');
    dealerFormData.append('gstRegistered', 'true');
    dealerFormData.append('gstin', '23BBBBB1111A1Z9');
    dealerFormData.append('declarationAccepted', 'true');
    dealerFormData.append('gstCertificate', gstBlob, 'dealer_gst.jpg');
    dealerFormData.append('gumastaCertificate', gumastaBlob, 'dealer_gumasta.jpg');

    const dealerSubmitRes = await apiRequest('/auth/registration-requests', {
      method: 'POST',
      body: dealerFormData,
    });
    assert(dealerSubmitRes.status === 201, 'Dealer registration submitted');
    const dealerRef = dealerSubmitRes.data?.data?.reference;
    const dealerReqDoc = await RegistrationRequest.findOne({ reference: dealerRef });
    const dealerRequestId = dealerReqDoc._id.toString();

    // Approve Dealer with assigned Distributor
    const approveDealerRes = await apiRequest(`/auth/registration-requests/${dealerRequestId}/approve`, {
      method: 'POST',
      headers: adminHeaders,
      body: {
        reason: 'Dealer verified and assigned.',
        assignedDistributorId: approvedDistReq.createdSellerId.toString(),
      },
    });
    assert(approveDealerRes.status === 200, 'Dealer approved with assigned Distributor');

    // Generate Dealer temporary password
    const dealerGenPassRes = await apiRequest(`/auth/registration-requests/${dealerRequestId}/generate-temp-password`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert(dealerGenPassRes.status === 200, 'Admin generated Dealer temporary password');
    const dealerTempPass = dealerGenPassRes.data?.data?.temporaryPassword;

    // Dealer login via mobile number + temporary password
    const dealerTempLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { mobile: newDealerMobile, password: dealerTempPass },
    });
    assert(dealerTempLogin.status === 200, 'Dealer logged in via mobile number + temporary password');
    assert(dealerTempLogin.data?.data?.requiresPasswordChange === true, 'Dealer session requires password change');

    // Dealer completes mandatory password change
    const dealerPermanentPass = 'DealerPass@2026';
    const dealerChangeRes = await apiRequest('/auth/force-change-password', {
      method: 'POST',
      headers: { Authorization: `Bearer ${dealerTempLogin.data?.data?.token}` },
      body: { newPassword: dealerPermanentPass },
    });
    assert(dealerChangeRes.status === 200, 'Dealer completed mandatory password change');

    // Dealer permanent login directly opens dashboard
    const dealerFinalLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: newDealerEmail, password: dealerPermanentPass },
    });
    assert(dealerFinalLogin.status === 200, 'Dealer logged in with permanent credentials');
    assert(dealerFinalLogin.data?.data?.requiresPasswordChange === false, 'Dealer enters normal Dashboard directly');

    console.log('\n======================================================================');
    console.log(`VERIFICATION COMPLETE: ${passedAssertions} ASSERTIONS PASSED, 0 FAILED`);
    console.log('======================================================================\n');
  } catch (err) {
    console.error('\nVerification failed with error:', err);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
  }
}

runVerification();
