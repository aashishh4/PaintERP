import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';
import { Product } from '../src/models/Product.js';
import { InventoryBatch } from '../src/models/InventoryBatch.js';
import { Godown } from '../src/models/Godown.js';
import { StockTransfer } from '../src/models/StockTransfer.js';
import { USER_ROLES, ALL_PERMISSIONS } from '../src/constants/roles.js';

const TEST_EMAIL = `phase6-test-${Date.now()}@painterp.test`;

async function run() {
  await mongoose.connect(ENV.MONGODB_URI);
  const server = http.createServer(app);

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Setup Test Seller, User, Product & Inventory Batch
    const testSeller = await Seller.create({
      businessName: 'Phase 6 Warehousing Enterprise',
      tradeName: 'Phase 6 Depot Ltd',
      sellerType: 'MANUFACTURER',
      stateCode: '27',
      stateName: 'Maharashtra',
      gstin: '27AABCU9603R1ZN'
    });

    const testUser = await User.create({
      name: 'Godown Warehouse Manager',
      email: TEST_EMAIL,
      passwordHash: 'password123',
      role: USER_ROLES.MANUFACTURER,
      sellerId: testSeller._id,
      permissions: ALL_PERMISSIONS,
      isActive: true
    });

    const token = testUser.generateAuthToken();
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    };

    console.log('--- TEST 1: GET Godowns (Auto-seed Default Central Depot) ---');
    const getGodownsRes = await fetch(`${baseUrl}/api/v1/godowns`, { headers });
    const getGodownsBody = await getGodownsRes.json();
    assert.equal(getGodownsRes.status, 200);
    assert.equal(getGodownsBody.success, true);
    assert.ok(getGodownsBody.data.length >= 1, 'Should have at least 1 godown seeded');
    const defaultGodown = getGodownsBody.data.find((g) => g.isDefault);
    assert.ok(defaultGodown, 'Should have a default godown');
    console.log('✓ Default godown seeded:', defaultGodown.name, defaultGodown.code);

    console.log('--- TEST 2: CREATE Regional Godown ---');
    const createGodownRes = await fetch(`${baseUrl}/api/v1/godowns`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Pune Regional Depot',
        code: `PUN-${Date.now().toString().slice(-4)}`,
        capacity: 15000,
        address: {
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001'
        }
      })
    });
    const createGodownBody = await createGodownRes.json();
    assert.equal(createGodownRes.status, 201);
    assert.equal(createGodownBody.success, true);
    const regionalGodown = createGodownBody.data;
    console.log('✓ Regional godown created:', regionalGodown.name, regionalGodown.code);

    console.log('--- TEST 3: Create Product and Initial Batch in Central Depot ---');
    const product = await Product.create({
      sellerId: testSeller._id,
      name: 'Apex WeatherShield White 20L',
      sku: `APEX-20L-${Date.now().toString().slice(-4)}`,
      category: 'EXTERIOR_EMULSION',
      unit: 'LTR',
      hsnCode: '32091010',
      gstRate: 18,
      mrp: 4500,
      costPrice: 2800,
      minStockLevel: 5
    });

    const batch = await InventoryBatch.create({
      sellerId: testSeller._id,
      productId: product._id,
      packSize: '20L',
      batchNumber: `BAT-WH-${Date.now().toString().slice(-4)}`,
      unitCost: 2800,
      costPrice: 2800,
      mrp: 4500,
      quantity: 50,
      availableQuantity: 50,
      godownId: defaultGodown._id
    });
    console.log('✓ Created batch in Central Depot with 50 units');

    console.log('--- TEST 4: GET Stock Valuation & Godown Stock ---');
    const valRes = await fetch(`${baseUrl}/api/v1/godowns/valuation`, { headers });
    const valBody = await valRes.json();
    assert.equal(valRes.status, 200);
    assert.ok(valBody.data.totalUnits >= 50);
    assert.ok(valBody.data.totalValuation >= 140000);
    console.log('✓ Valuation calculated:', valBody.data.totalValuation, 'INR across', valBody.data.totalUnits, 'units');

    const stockRes = await fetch(`${baseUrl}/api/v1/godowns/${defaultGodown._id}/stock`, { headers });
    const stockBody = await stockRes.json();
    assert.equal(stockRes.status, 200);
    assert.ok(stockBody.data.batches.some((b) => b._id.toString() === batch._id.toString()));
    console.log('✓ Godown stock correctly lists the new batch');

    console.log('--- TEST 5: POST Inter-Godown Stock Transfer (Dispatch) ---');
    const transferRes = await fetch(`${baseUrl}/api/v1/godowns/transfers`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        sourceGodownId: defaultGodown._id,
        destinationGodownId: regionalGodown._id,
        items: [
          {
            batchId: batch._id,
            quantity: 20
          }
        ],
        transportDetails: {
          vehicleNumber: 'MH-12-PQ-9999',
          driverName: 'Ramesh Transport',
          ewayBillNumber: '271234567890'
        },
        remarks: 'Stock allocation to Pune Depot'
      })
    });
    const transferBody = await transferRes.json();
    assert.equal(transferRes.status, 201);
    assert.equal(transferBody.success, true);
    assert.ok(transferBody.data.status === 'IN_TRANSIT' || transferBody.data.status === 'DISPATCHED');
    const transferId = transferBody.data._id;
    console.log('✓ Stock transfer dispatched:', transferBody.data.transferNumber);

    // Verify source batch quantity reduced from 50 to 30
    const updatedSourceBatch = await InventoryBatch.findById(batch._id);
    assert.equal(updatedSourceBatch.quantity, 30);
    console.log('✓ Source batch safely deducted to:', updatedSourceBatch.quantity);

    console.log('--- TEST 6: POST Receive Stock Transfer ---');
    const receiveRes = await fetch(`${baseUrl}/api/v1/godowns/transfers/${transferId}/receive`, {
      method: 'POST',
      headers
    });
    const receiveBody = await receiveRes.json();
    assert.equal(receiveRes.status, 200);
    assert.equal(receiveBody.success, true);
    assert.equal(receiveBody.data.status, 'RECEIVED');
    console.log('✓ Transfer marked as RECEIVED');

    // Verify destination godown has received batch with quantity 20
    const destBatch = await InventoryBatch.findOne({
      sellerId: testSeller._id,
      godownId: regionalGodown._id,
      productId: product._id
    });
    assert.ok(destBatch, 'Destination godown must have received batch');
    assert.equal(destBatch.quantity, 20);
    console.log('✓ Destination godown received 20 units in batch:', destBatch.batchNumber);

    // Cleanup
    await Promise.all([
      Seller.deleteOne({ _id: testSeller._id }),
      User.deleteOne({ _id: testUser._id }),
      Product.deleteOne({ _id: product._id }),
      InventoryBatch.deleteMany({ sellerId: testSeller._id }),
      Godown.deleteMany({ sellerId: testSeller._id }),
      StockTransfer.deleteMany({ sellerId: testSeller._id })
    ]);

    console.log('\n========================================');
    console.log('✅ ALL PHASE 6 WAREHOUSING & GODOWN TESTS PASSED!');
    console.log('========================================');
  } finally {
    server.close();
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('❌ Phase 6 Verification Failed:', err);
  process.exit(1);
});
