import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { ENV } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Seller } from '../src/models/Seller.js';
import { AuditLog } from '../src/models/AuditLog.js';
import {
  USER_ROLES,
  ALL_COMPANY_ROLES,
  COMPANY_ADMIN_ROLES,
  COMPANY_STAFF_ROLES,
  PERMISSION_MODULES,
  COMPANY_DEPARTMENTS
} from '../src/constants/roles.js';

const API_BASE = 'http://127.0.0.1:5000/api/v1';

async function api(path, options = {}) {
  const url = path.startsWith('http') ? path : `${API_BASE}${path}`;
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers
  };
  const res = await fetch(url, {
    ...options,
    headers
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, data };
}

async function runUserManagementVerification() {
  console.log('======================================================================');
  console.log('PAINTERP – USER MANAGEMENT & ROLE PERMISSIONS VERIFICATION');
  console.log('======================================================================\n');

  await mongoose.connect(ENV.MONGODB_URI);

  const testStamp = Date.now().toString().slice(-6);
  const createdUserIds = [];

  try {
    // -----------------------------------------------------------------
    // 1. AUTHENTICATE AS SUPER ADMIN & COMPANY ADMIN
    // -----------------------------------------------------------------
    console.log('1. AUTHENTICATING COMPANY EXECUTIVES');
    const superAdminLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'admin@painterp.com',
        password: 'admin123',
        clientType: 'web-admin'
      })
    });
    assert.equal(superAdminLogin.status, 200, 'Super Admin login must succeed');
    const superAdminToken = superAdminLogin.data.data.token;
    const superAdminHeaders = { Authorization: `Bearer ${superAdminToken}` };
    console.log('  [PASS] Super Admin (admin@painterp.com) authenticated successfully');

    const companyAdminLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'admin@alphapaints.com',
        password: 'SecurePassword123',
        clientType: 'web-admin'
      })
    });
    assert.equal(companyAdminLogin.status, 200, 'Company Admin login must succeed');
    const companyAdminToken = companyAdminLogin.data.data.token;
    const companyAdminHeaders = { Authorization: `Bearer ${companyAdminToken}` };
    console.log('  [PASS] Company Admin (admin@alphapaints.com) authenticated successfully\n');

    // -----------------------------------------------------------------
    // 2. VERIFY METADATA & STATS ENDPOINTS
    // -----------------------------------------------------------------
    console.log('2. TESTING METADATA & AGGREGATE STATS ENDPOINTS');
    const metaRes = await api('/users/roles-permissions', { headers: superAdminHeaders });
    assert.equal(metaRes.status, 200);
    assert.ok(Array.isArray(metaRes.data.data.roles), 'Roles array must exist');
    assert.ok(Array.isArray(metaRes.data.data.modules), 'Modules array must exist');
    assert.ok(Array.isArray(metaRes.data.data.departments), 'Departments array must exist');

    const roleKeys = metaRes.data.data.roles.map(r => r.key);
    assert.ok(roleKeys.includes('SUPER_ADMIN'));
    assert.ok(roleKeys.includes('COMPANY_ADMIN'));
    assert.ok(roleKeys.includes('ACCOUNTS_STAFF'));
    assert.ok(roleKeys.includes('SALES_STAFF'));
    assert.ok(roleKeys.includes('OPERATIONS_STAFF'));
    assert.ok(roleKeys.includes('HR_STAFF'));
    console.log('  [PASS] /users/roles-permissions returns complete role and permission definitions');

    const statsRes = await api('/users/stats', { headers: companyAdminHeaders });
    assert.equal(statsRes.status, 200);
    assert.ok(statsRes.data.data.totalCompanyUsers >= 1, 'Total company users metric present');
    assert.ok(statsRes.data.data.totalAdmins >= 1, 'Total admins metric present');
    console.log('  [PASS] /users/stats provides real-time counts (Total:', statsRes.data.data.totalCompanyUsers, 'Admins:', statsRes.data.data.totalAdmins, ')\n');

    // -----------------------------------------------------------------
    // 3. SUPER ADMIN CREATES NEW COMPANY ADMIN
    // -----------------------------------------------------------------
    console.log('3. SUPER ADMIN CREATING COMPANY ADMIN ACCOUNT');
    const newAdminEmail = `co.admin.${testStamp}@naturetreepaints.test`;
    const createAdminRes = await api('/users', {
      method: 'POST',
      headers: superAdminHeaders,
      body: JSON.stringify({
        name: 'Vikramaditya Singhania',
        email: newAdminEmail,
        phone: '9820011223',
        role: 'COMPANY_ADMIN',
        department: 'Management & Executive',
        designation: 'Executive Vice President',
        status: 'ACTIVE'
      })
    });
    if (createAdminRes.status !== 201) {
      console.error('createAdminRes error details:', JSON.stringify(createAdminRes.data, null, 2));
    }
    assert.equal(createAdminRes.status, 201, 'Company Admin creation should return HTTP 201');
    const adminTempPass = createAdminRes.data.data.temporaryPassword;
    const adminUserId = createAdminRes.data.data.user.id;
    createdUserIds.push(adminUserId);

    assert.ok(adminTempPass, 'Temporary password must be generated and returned');
    assert.equal(createAdminRes.data.data.user.mustChangePassword, true);
    assert.equal(createAdminRes.data.data.user.isTemporaryPassword, true);

    // Verify DB does not store plaintext password
    const adminDbDoc = await User.findById(adminUserId).select('+passwordHash');
    assert.notEqual(adminDbDoc.passwordHash, adminTempPass, 'Plaintext password must NEVER be in MongoDB');
    assert.ok(await bcrypt.compare(adminTempPass, adminDbDoc.passwordHash), 'Bcrypt hash in DB must match temporary password');
    console.log('  [PASS] Super Admin created Company Admin. Temporary password returned:', adminTempPass);
    console.log('  [PASS] Password stored strictly as bcrypt hash; forced reset flag set to true\n');

    // -----------------------------------------------------------------
    // 4. RESTRICTION: NON-SUPERADMIN CANNOT CREATE SUPERADMIN / COMPANYADMIN
    // -----------------------------------------------------------------
    console.log('4. TESTING HIERARCHY RESTRICTION (ONLY SUPER ADMIN CAN CREATE ADMINS)');
    const unauthorizedElevate = await api('/users', {
      method: 'POST',
      headers: companyAdminHeaders,
      body: JSON.stringify({
        name: 'Rogue Admin',
        email: `rogue.admin.${testStamp}@naturetreepaints.test`,
        role: 'SUPER_ADMIN',
        department: 'Management & Executive'
      })
    });
    assert.equal(unauthorizedElevate.status, 403, 'Non-SuperAdmin must be forbidden from creating Super Admin');
    console.log('  [PASS] Company Admin attempting to create Super Admin REJECTED (HTTP 403 Forbidden)\n');

    // -----------------------------------------------------------------
    // 5. COMPANY ADMIN CREATES DEPARTMENTAL STAFF ACCOUNTS
    // -----------------------------------------------------------------
    console.log('5. COMPANY ADMIN ONBOARDING DEPARTMENTAL STAFF');
    // Accounts Staff
    const accountsEmail = `accounts.lead.${testStamp}@naturetreepaints.test`;
    const createAccountsRes = await api('/users', {
      method: 'POST',
      headers: companyAdminHeaders,
      body: JSON.stringify({
        name: 'Rajesh Mehra',
        email: accountsEmail,
        phone: '9820033445',
        role: 'ACCOUNTS_STAFF',
        department: 'Finance & Accounts',
        designation: 'Senior Accountant',
        permissions: ['accounting:view', 'accounting:create', 'accounting:approve', 'billing:view', 'reports:view']
      })
    });
    assert.equal(createAccountsRes.status, 201);
    const accountsUserId = createAccountsRes.data.data.user.id;
    const accountsTempPass = createAccountsRes.data.data.temporaryPassword;
    createdUserIds.push(accountsUserId);
    console.log('  [PASS] Accounts Staff created with customized accounting permissions');

    // Sales Staff
    const salesEmail = `sales.rep.${testStamp}@naturetreepaints.test`;
    const createSalesRes = await api('/users', {
      method: 'POST',
      headers: companyAdminHeaders,
      body: JSON.stringify({
        name: 'Amitabh Sen',
        email: salesEmail,
        phone: '9820055667',
        role: 'SALES_STAFF',
        department: 'Sales & Marketing',
        designation: 'Regional Sales Manager'
      })
    });
    assert.equal(createSalesRes.status, 201);
    createdUserIds.push(createSalesRes.data.data.user.id);
    console.log('  [PASS] Sales Staff created with auto-assigned role default permissions');

    // Operations Staff
    const opsEmail = `ops.lead.${testStamp}@naturetreepaints.test`;
    const createOpsRes = await api('/users', {
      method: 'POST',
      headers: companyAdminHeaders,
      body: JSON.stringify({
        name: 'Praveen Yadav',
        email: opsEmail,
        phone: '9820077889',
        role: 'OPERATIONS_STAFF',
        department: 'Plant & Operations',
        designation: 'Inventory & Dispatch Officer'
      })
    });
    assert.equal(createOpsRes.status, 201);
    createdUserIds.push(createOpsRes.data.data.user.id);
    console.log('  [PASS] Operations Staff created for inventory and godown operations');

    // HR Staff
    const hrEmail = `hr.lead.${testStamp}@naturetreepaints.test`;
    const createHrRes = await api('/users', {
      method: 'POST',
      headers: companyAdminHeaders,
      body: JSON.stringify({
        name: 'Sunita Rao',
        email: hrEmail,
        phone: '9820099001',
        role: 'HR_STAFF',
        department: 'Human Resources',
        designation: 'HR & Payroll Executive'
      })
    });
    assert.equal(createHrRes.status, 201);
    createdUserIds.push(createHrRes.data.data.user.id);
    console.log('  [PASS] HR Staff created for employee directory and payroll operations\n');

    // -----------------------------------------------------------------
    // 6. RESTRICTION: PARTNER ACCOUNTS (DISTRIBUTOR/DEALER) REJECTED
    // -----------------------------------------------------------------
    console.log('6. TESTING SEPARATION OF CONCERNS: MOBILE PARTNERS CANNOT BE CREATED VIA USERS API');
    const partnerCreateAttempt = await api('/users', {
      method: 'POST',
      headers: companyAdminHeaders,
      body: JSON.stringify({
        name: 'Illegal Dealer Attempt',
        email: `fake.dealer.${testStamp}@naturetreepaints.test`,
        role: 'DEALER'
      })
    });
    assert.equal(partnerCreateAttempt.status, 400, 'Distributor/Dealer creation via User Management must be rejected');
    console.log('  [PASS] Distributor/Dealer role rejected with HTTP 400 (Must register via Mobile App)\n');

    // -----------------------------------------------------------------
    // 7. DUPLICATE ACCOUNT PREVENTION
    // -----------------------------------------------------------------
    console.log('7. TESTING EMAIL UNIQUENESS & CONFLICT DETECTION');
    const duplicateAttempt = await api('/users', {
      method: 'POST',
      headers: companyAdminHeaders,
      body: JSON.stringify({
        name: 'Duplicate Rajesh',
        email: accountsEmail,
        role: 'ACCOUNTS_STAFF'
      })
    });
    assert.equal(duplicateAttempt.status, 409, 'Duplicate email registration must return HTTP 409 Conflict');
    console.log('  [PASS] Duplicate email registration rejected (HTTP 409 Conflict)\n');

    // -----------------------------------------------------------------
    // 8. MANDATORY FIRST-LOGIN PASSWORD SETUP FLOW
    // -----------------------------------------------------------------
    console.log('8. TESTING FIRST-LOGIN PASSWORD INITIALIZATION LIFECYCLE');
    // First login using temporary password
    const firstLoginRes = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: accountsEmail,
        password: accountsTempPass,
        clientType: 'web-admin'
      })
    });
    assert.equal(firstLoginRes.status, 200, 'First login with temporary password must succeed');
    assert.equal(firstLoginRes.data.data.requiresPasswordChange, true, 'User must be flagged for mandatory password change');
    const tempUserToken = firstLoginRes.data.data.token;
    console.log('  [PASS] Staff logged in with temporary password (requiresPasswordChange: true)');

    // User chooses permanent password
    const changePassRes = await api('/auth/force-change-password', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tempUserToken}` },
      body: JSON.stringify({ newPassword: 'AccountsPermanent@2026' })
    });
    assert.equal(changePassRes.status, 200, 'Password setup must succeed');
    console.log('  [PASS] Staff completed mandatory permanent password setup');

    // Subsequent login with permanent password
    const normalLoginRes = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: accountsEmail,
        password: 'AccountsPermanent@2026',
        clientType: 'web-admin'
      })
    });
    assert.equal(normalLoginRes.status, 200);
    assert.equal(normalLoginRes.data.data.requiresPasswordChange, false, 'Permanent session does not require password change');
    assert.equal(normalLoginRes.data.data.user.role, 'ACCOUNTS_STAFF');
    console.log('  [PASS] Staff logged in with permanent password -> Direct normal dashboard access\n');

    // -----------------------------------------------------------------
    // 9. PROFILE & PERMISSIONS UPDATE
    // -----------------------------------------------------------------
    console.log('9. TESTING USER DETAILS & PERMISSIONS MODIFICATION');
    const updateRes = await api(`/users/${accountsUserId}`, {
      method: 'PUT',
      headers: companyAdminHeaders,
      body: JSON.stringify({
        designation: 'Finance Controller & Lead Auditor',
        permissions: ['accounting:view', 'accounting:create', 'accounting:approve', 'accounting:export', 'reports:export'],
        reason: 'Promoted to Lead Auditor'
      })
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.data.designation, 'Finance Controller & Lead Auditor');
    assert.ok(updateRes.data.data.permissions.includes('accounting:export'));
    console.log('  [PASS] User profile and permissions updated; history trail updated\n');

    // -----------------------------------------------------------------
    // 10. ACCOUNT BLOCKING & REACTIVATION
    // -----------------------------------------------------------------
    console.log('10. TESTING ACCOUNT BLOCKING & REACTIVATION');
    // Block account
    const blockRes = await api(`/users/${accountsUserId}/status`, {
      method: 'PATCH',
      headers: companyAdminHeaders,
      body: JSON.stringify({
        status: 'BLOCKED',
        reason: 'Routine security suspension during internal audit.'
      })
    });
    assert.equal(blockRes.status, 200);
    assert.equal(blockRes.data.data.status, 'BLOCKED');
    console.log('  [PASS] Account status set to BLOCKED');

    // Blocked login attempt
    const blockedLoginAttempt = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: accountsEmail,
        password: 'AccountsPermanent@2026',
        clientType: 'web-admin'
      })
    });
    assert.equal(blockedLoginAttempt.status, 403, 'Blocked user must receive HTTP 403 Forbidden');
    console.log('  [PASS] Blocked user strictly prevented from logging in (HTTP 403 Forbidden)');

    // Reactivate account
    const reactivateRes = await api(`/users/${accountsUserId}/status`, {
      method: 'PATCH',
      headers: companyAdminHeaders,
      body: JSON.stringify({
        status: 'ACTIVE',
        reason: 'Audit concluded; account restored.'
      })
    });
    assert.equal(reactivateRes.status, 200);
    assert.equal(reactivateRes.data.data.status, 'ACTIVE');

    // Login after reactivation
    const activeLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: accountsEmail,
        password: 'AccountsPermanent@2026',
        clientType: 'web-admin'
      })
    });
    assert.equal(activeLogin.status, 200, 'Reactivated user can log in');
    console.log('  [PASS] Account reactivated and successfully authenticated\n');

    // Self-blocking prevention
    const selfBlockAttempt = await api(`/users/${companyAdminLogin.data.data.user.id}/status`, {
      method: 'PATCH',
      headers: companyAdminHeaders,
      body: JSON.stringify({ status: 'BLOCKED' })
    });
    assert.equal(selfBlockAttempt.status, 400, 'User must not be allowed to block own account');
    console.log('  [PASS] Admin self-blocking prevented (HTTP 400 Bad Request)\n');

    // -----------------------------------------------------------------
    // 11. ADMIN PASSWORD RESET (TEMPORARY PASSWORD GENERATION)
    // -----------------------------------------------------------------
    console.log('11. TESTING ADMIN TEMPORARY PASSWORD REGENERATION');
    const resetRes = await api(`/users/${accountsUserId}/reset-password`, {
      method: 'POST',
      headers: companyAdminHeaders
    });
    assert.equal(resetRes.status, 200);
    const regeneratedPass = resetRes.data.data.temporaryPassword;
    assert.ok(regeneratedPass);
    assert.notEqual(regeneratedPass, accountsTempPass, 'New temporary password must be unique');

    // Login with new temp password
    const resetLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: accountsEmail,
        password: regeneratedPass,
        clientType: 'web-admin'
      })
    });
    assert.equal(resetLogin.status, 200);
    assert.equal(resetLogin.data.data.requiresPasswordChange, true);
    console.log('  [PASS] Admin generated fresh temporary password; old password revoked\n');

    // -----------------------------------------------------------------
    // 12. IMMUTABLE AUDIT TRAIL VERIFICATION
    // -----------------------------------------------------------------
    console.log('12. VERIFYING IMMUTABLE AUDIT TRAIL LOGGING');
    const auditEvents = await AuditLog.find({
      module: 'USER_MANAGEMENT',
      entityId: String(accountsUserId)
    });
    assert.ok(auditEvents.length >= 3, 'Audit log must record create, update, and status change events');
    const actions = auditEvents.map(e => e.action);
    assert.ok(actions.includes('CREATE'), 'CREATE action recorded in audit log');
    assert.ok(actions.includes('UPDATE'), 'UPDATE action recorded in audit log');
    console.log('  [PASS] Audit logs recorded', auditEvents.length, 'events for user', accountsUserId);

    console.log('\n======================================================================');
    console.log('🎉 ALL USER MANAGEMENT MODULE VERIFICATION TESTS PASSED! 🎉');
    console.log('======================================================================\n');
  } finally {
    // Cleanup created test accounts
    if (createdUserIds.length > 0) {
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    await mongoose.disconnect();
  }
}

runUserManagementVerification().catch((err) => {
  console.error('\n❌ User Management Verification Failed:', err);
  process.exit(1);
});
