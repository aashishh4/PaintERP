import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';
import { Branch } from '../src/models/Branch.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { USER_ROLES, ALL_PERMISSIONS } from '../src/constants/roles.js';

const TEST_EMAIL = `phase2-test-${Date.now()}@painterp.test`;

async function run() {
  await mongoose.connect(ENV.MONGODB_URI);
  const server = http.createServer(app);

  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Create a Test Seller & Admin User
    const testSeller = await Seller.create({
      businessName: 'Phase 2 Test Enterprise',
      tradeName: 'Phase 2 Paints',
      sellerType: 'DISTRIBUTOR',
      stateCode: '27',
      stateName: 'Maharashtra',
      address: { city: 'Mumbai', state: 'Maharashtra', pincode: '400001' }
    });

    const testUser = await User.create({
      name: 'Phase 2 Admin',
      email: TEST_EMAIL,
      passwordHash: 'password123',
      role: USER_ROLES.DISTRIBUTOR,
      sellerId: testSeller._id,
      permissions: ALL_PERMISSIONS,
      isActive: true
    });

    const token = testUser.generateAuthToken();
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    };

    console.log('[Test 1] Testing Branch auto-provisioning...');
    const branchesRes = await fetch(`${baseUrl}/api/v1/branches`, { headers });
    const branchesBody = await branchesRes.json();
    assert.equal(branchesRes.status, 200);
    assert.equal(branchesBody.success, true);
    assert.ok(branchesBody.data.length >= 1, 'Should auto-create Head Office branch');
    assert.equal(branchesBody.data[0].isHeadOffice, true);
    console.log('✓ Head Office branch verified:', branchesBody.data[0].name);

    console.log('[Test 2] Creating secondary branch...');
    const createBranchRes = await fetch(`${baseUrl}/api/v1/branches`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Pune Distribution Depot',
        code: 'PUN01',
        isHeadOffice: false,
        address: { city: 'Pune', state: 'Maharashtra', pincode: '411001' },
        contact: { phone: '9988776655', managerName: 'Ramesh Sharma' }
      })
    });
    const createBranchBody = await createBranchRes.json();
    assert.equal(createBranchRes.status, 201);
    assert.equal(createBranchBody.data.code, 'PUN01');
    assert.equal(createBranchBody.data.isHeadOffice, false);
    console.log('✓ Secondary branch created:', createBranchBody.data.name);

    console.log('[Test 3] Testing duplicate branch code rejection...');
    const dupBranchRes = await fetch(`${baseUrl}/api/v1/branches`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Another Pune Depot',
        code: 'PUN01'
      })
    });
    assert.equal(dupBranchRes.status, 409);
    console.log('✓ Duplicate branch code correctly rejected with 409 Conflict');

    console.log('[Test 4] Testing Company details and Financial Year retrieval...');
    const companyRes = await fetch(`${baseUrl}/api/v1/company/details`, { headers });
    const companyBody = await companyRes.json();
    assert.equal(companyRes.status, 200);
    assert.equal(companyBody.data.company.activeFinancialYear, '26-27');
    console.log('✓ Company details retrieved, active FY:', companyBody.data.company.activeFinancialYear);

    console.log('[Test 5] Adding new Financial Year 27-28...');
    const addFyRes = await fetch(`${baseUrl}/api/v1/company/financial-years`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        year: '27-28',
        startDate: '2027-04-01',
        endDate: '2028-03-31',
        setAsActive: true
      })
    });
    const addFyBody = await addFyRes.json();
    assert.equal(addFyRes.status, 201);
    console.log('✓ Financial Year 27-28 added and activated');

    console.log('[Test 6] Verifying Audit Trail logs...');
    const auditRes = await fetch(`${baseUrl}/api/v1/audit?module=BRANCH`, { headers });
    const auditBody = await auditRes.json();
    assert.equal(auditRes.status, 200);
    assert.ok(auditBody.data.logs.length >= 1, 'Should have logged branch creation');
    console.log('✓ Audit log verified: recorded', auditBody.data.logs[0].description);

    // Cleanup
    await Branch.deleteMany({ sellerId: testSeller._id });
    await AuditLog.deleteMany({ sellerId: testSeller._id });
    await User.deleteOne({ _id: testUser._id });
    await Seller.deleteOne({ _id: testSeller._id });

    console.log('\n=============================================');
    console.log(' ALL PHASE 2 AUTOMATED TESTS PASSED SUCCESSFULLY! ');
    console.log('=============================================\n');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
  }
}

run().catch(err => {
  console.error('Phase 2 verification failed:', err);
  process.exit(1);
});
