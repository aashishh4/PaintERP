import http from 'http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';

const TEST_PORT = 5099;

const makeRequest = (options, postData = null) => {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ status: res.statusCode, headers: res.headers, body: parsed });
        } catch {
          resolve({ status: res.statusCode, headers: res.headers, raw: data });
        }
      });
    });

    req.on('error', (err) => reject(err));

    if (postData) {
      req.write(JSON.stringify(postData));
    }
    req.end();
  });
};

const runTests = async () => {
  console.log('--- STARTING PHASE 1 AUTOMATED VERIFICATION ---');

  // 1. Connect DB
  await mongoose.connect(ENV.MONGODB_URI);
  console.log('✓ Connected to MongoDB');

  // Start test server
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(TEST_PORT, resolve));
  console.log(`✓ Test HTTP server listening on port ${TEST_PORT}`);

  try {
    // Clean up test data if left from previous runs
    await User.deleteMany({ email: { $in: ['admin@alphapaints.com', 'admin@metropaints.com', 'billing@alphapaints.com'] } });
    await Seller.deleteMany({ businessName: { $in: ['Alpha Paints Manufacturing Ltd', 'NATURE TREE PAINTS PVT. LTD.', 'Metro Paints & Hardware Wholesalers'] } });

    // Test 1: Health check
    const healthRes = await makeRequest({
      hostname: 'localhost',
      port: TEST_PORT,
      path: '/api/v1/health',
      method: 'GET'
    });
    if (healthRes.status !== 200 || healthRes.body.data.database !== 'connected') {
      throw new Error(`Health check failed: ${JSON.stringify(healthRes.body)}`);
    }
    console.log('✓ Test 1 Passed: System Health & Database connectivity OK');

    // Test 2: Register Manufacturer Seller
    const mfgPayload = {
      businessName: 'NATURE TREE PAINTS PVT. LTD.',
      tradeName: 'Nature Tree Paints',
      sellerType: 'MANUFACTURER',
      gstin: '27AABCA1234F1Z5',
      address: {
        street: 'Plot 45, MIDC Industrial Area',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411018'
      },
      adminName: 'Rajesh Sharma',
      adminEmail: 'admin@alphapaints.com',
      adminPhone: '9876543210',
      password: 'SecurePassword123'
    };

    const mfgRes = await makeRequest(
      {
        hostname: 'localhost',
        port: TEST_PORT,
        path: '/api/v1/auth/register-seller',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      },
      mfgPayload
    );

    if (mfgRes.status !== 201 || !mfgRes.body.data.token) {
      throw new Error(`Manufacturer registration failed: ${JSON.stringify(mfgRes.body)}`);
    }
    const mfgToken = mfgRes.body.data.token;
    const mfgSellerId = mfgRes.body.data.seller.id;
    console.log(`✓ Test 2 Passed: Manufacturer Registered (Seller ID: ${mfgSellerId}, State: Maharashtra (27))`);

    // Test 3: Register Distributor Seller
    const distPayload = {
      businessName: 'Metro Paints & Hardware Wholesalers',
      tradeName: 'Metro Paints Gujarat',
      sellerType: 'DISTRIBUTOR',
      gstin: '24AACCM5678K1Z2',
      address: {
        street: 'Shop 12-14, Commercial Market',
        city: 'Ahmedabad',
        state: 'Gujarat',
        pincode: '380001'
      },
      adminName: 'Kirit Patel',
      adminEmail: 'admin@metropaints.com',
      adminPhone: '9822334455',
      password: 'SecurePassword123'
    };

    const distRes = await makeRequest(
      {
        hostname: 'localhost',
        port: TEST_PORT,
        path: '/api/v1/auth/register-seller',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      },
      distPayload
    );

    if (distRes.status !== 201 || !distRes.body.data.token) {
      throw new Error(`Distributor registration failed: ${JSON.stringify(distRes.body)}`);
    }
    const distSellerId = distRes.body.data.seller.id;
    console.log(`✓ Test 3 Passed: Distributor Registered (Seller ID: ${distSellerId}, State: Gujarat (24))`);

    // Test 4: Login with credentials
    const loginRes = await makeRequest(
      {
        hostname: 'localhost',
        port: TEST_PORT,
        path: '/api/v1/auth/login',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      },
      {
        email: 'admin@alphapaints.com',
        password: 'SecurePassword123'
      }
    );

    if (loginRes.status !== 200 || !loginRes.body.data.token) {
      throw new Error(`Login failed: ${JSON.stringify(loginRes.body)}`);
    }
    console.log('✓ Test 4 Passed: Login & JWT Token Generation OK');

    // Test 5: Verify /api/v1/auth/me and Tenant Context Isolation
    const meRes = await makeRequest({
      hostname: 'localhost',
      port: TEST_PORT,
      path: '/api/v1/auth/me',
      method: 'GET',
      headers: {
        Authorization: `Bearer ${mfgToken}`
      }
    });

    if (meRes.status !== 200 || meRes.body.data.seller._id !== mfgSellerId) {
      throw new Error(`Auth me context resolution failed: ${JSON.stringify(meRes.body)}`);
    }
    console.log('✓ Test 5 Passed: Multi-tenant Context correctly resolved from JWT');

    // Test 6: Create Staff under Manufacturer
    const staffPayload = {
      name: 'Sunil Verma',
      email: 'billing@alphapaints.com',
      phone: '9811223344',
      password: 'StaffPassword123',
      permissions: ['billing:create', 'billing:view', 'inventory:view']
    };

    const staffRes = await makeRequest(
      {
        hostname: 'localhost',
        port: TEST_PORT,
        path: '/api/v1/auth/staff',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mfgToken}`
        }
      },
      staffPayload
    );

    if (staffRes.status !== 201 || staffRes.body.data.role !== 'STAFF') {
      throw new Error(`Staff creation failed: ${JSON.stringify(staffRes.body)}`);
    }
    console.log('✓ Test 6 Passed: Staff Member successfully created under tenant');

    // Test 7: Verify Staff Login & RBAC restriction on Admin Routes
    const staffLoginRes = await makeRequest(
      {
        hostname: 'localhost',
        port: TEST_PORT,
        path: '/api/v1/auth/login',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      },
      {
        email: 'billing@alphapaints.com',
        password: 'StaffPassword123'
      }
    );

    const staffToken = staffLoginRes.body.data.token;

    // Staff tries to call admin-only route (/api/v1/auth/seller-profile)
    const staffDeniedRes = await makeRequest(
      {
        hostname: 'localhost',
        port: TEST_PORT,
        path: '/api/v1/auth/seller-profile',
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`
        }
      },
      { tradeName: 'Hacked Name' }
    );

    if (staffDeniedRes.status !== 403) {
      throw new Error(`RBAC restriction failed, expected 403 but got ${staffDeniedRes.status}`);
    }
    console.log('✓ Test 7 Passed: RBAC properly denied unauthorized staff from seller settings');

    // Test 8: Authorized Seller Admin Updates Profile & Bank Details
    const updateRes = await makeRequest(
      {
        hostname: 'localhost',
        port: TEST_PORT,
        path: '/api/v1/auth/seller-profile',
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mfgToken}`
        }
      },
      {
        bankDetails: {
          accountName: 'NATURE TREE PAINTS PVT. LTD.',
          accountNumber: '123456789012',
          ifsc: 'HDFC0001234',
          bankName: 'HDFC Bank',
          branch: 'Pune MIDC',
          upiId: 'naturetreepaints@hdfcbank'
        },
        invoiceSettings: {
          prefix: 'APL-PUNE',
          termsAndConditions: 'Paint warranty valid up to 5 years under standard surface preparation.'
        }
      }
    );

    if (updateRes.status !== 200 || updateRes.body.data.invoiceSettings.prefix !== 'APL-PUNE') {
      throw new Error(`Seller profile update failed: ${JSON.stringify(updateRes.body)}`);
    }
    console.log('✓ Test 8 Passed: Seller Profile, Invoice Prefix & Bank Details updated successfully');

    console.log('\n========================================================');
    console.log('🎉 ALL PHASE 1 VERIFICATION TESTS PASSED SUCCESSFULLY! 🎉');
    console.log('========================================================');
  } finally {
    server.close();
    await mongoose.connection.close();
  }
};

runTests().catch((err) => {
  console.error('❌ Verification failed with error:', err);
  process.exit(1);
});
