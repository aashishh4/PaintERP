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
import { BillOfMaterial } from '../src/models/BillOfMaterial.js';
import { ProductionOrder } from '../src/models/ProductionOrder.js';
import { Voucher } from '../src/models/Voucher.js';
import { USER_ROLES, ALL_PERMISSIONS } from '../src/constants/roles.js';
import { seedDefaultChartOfAccounts } from '../src/services/chartOfAccountsService.js';

const TEST_EMAIL = `phase10-test-${Date.now()}@painterp.test`;

async function run() {
  await mongoose.connect(ENV.MONGODB_URI);
  const server = http.createServer(app);

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Setup Test Seller & User
    const testSeller = await Seller.create({
      businessName: 'Phase 10 Paint Manufacturing Works',
      tradeName: 'Phase 10 Coatings',
      sellerType: 'MANUFACTURER',
      stateCode: '27',
      stateName: 'Maharashtra',
      gstin: '27AABCU9603R1ZR'
    });

    await seedDefaultChartOfAccounts(testSeller._id);

    const testUser = await User.create({
      name: 'Plant Production Manager',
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

    // 2. Setup Godown
    const godown = await Godown.create({
      sellerId: testSeller._id,
      name: 'Manufacturing Plant Godown',
      code: `PLANT-${Date.now().toString().slice(-4)}`,
      capacity: 50000,
      isDefault: true
    });

    // 3. Setup Raw Material Products & Initial Stock Batches
    const rm1 = await Product.create({
      sellerId: testSeller._id,
      name: 'Titanium Dioxide Rutile Pigment',
      sku: `TIO2-MFG-${Date.now().toString().slice(-4)}`,
      category: 'RAW_MATERIAL',
      unit: 'KGS',
      costPrice: 200,
      mrp: 240
    });

    const rm2 = await Product.create({
      sellerId: testSeller._id,
      name: 'Pure Acrylic Emulsion Polymer',
      sku: `ACRYL-MFG-${Date.now().toString().slice(-4)}`,
      category: 'RAW_MATERIAL',
      unit: 'KGS',
      costPrice: 120,
      mrp: 150
    });

    // Seed 1,000 Kgs of each raw material in inventory
    const batchRm1 = await InventoryBatch.create({
      sellerId: testSeller._id,
      productId: rm1._id,
      packSize: '1 Ltr',
      batchNumber: 'BAT-RM-01',
      unitCost: 200,
      costPrice: 200,
      quantity: 1000,
      availableQuantity: 1000,
      godownId: godown._id
    });

    const batchRm2 = await InventoryBatch.create({
      sellerId: testSeller._id,
      productId: rm2._id,
      packSize: '1 Ltr',
      batchNumber: 'BAT-RM-02',
      unitCost: 120,
      costPrice: 120,
      quantity: 1000,
      availableQuantity: 1000,
      godownId: godown._id
    });

    // 4. Setup Output Finished Product
    const finishedPaint = await Product.create({
      sellerId: testSeller._id,
      name: 'Apex WeatherShield Ultra White 20L',
      sku: `APEX-ULTRA-${Date.now().toString().slice(-4)}`,
      category: 'EXTERIOR_EMULSION',
      unit: 'LTR',
      costPrice: 160,
      mrp: 280
    });

    console.log('--- TEST 1: POST Create BOM Formulation ---');
    const bomRes = await fetch(`${baseUrl}/api/v1/manufacturing/bom`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Apex Ultra White 1000L Formulation',
        bomCode: `BOM-APEX-${Date.now().toString().slice(-4)}`,
        finishedProductId: finishedPaint._id,
        outputQuantity: 1000,
        outputUnit: 'LTR',
        rawMaterials: [
          {
            productId: rm1._id,
            productName: rm1.name,
            quantity: 200, // 200 Kgs * 200 = 40,000
            unit: 'KGS',
            unitCost: 200,
            wastagePercentage: 0
          },
          {
            productId: rm2._id,
            productName: rm2.name,
            quantity: 400, // 400 Kgs * 120 = 48,000
            unit: 'KGS',
            unitCost: 120,
            wastagePercentage: 0
          }
        ],
        additionalExpenses: [
          { name: 'Electricity & Machine Power', cost: 4000 },
          { name: 'Labor & Packaging', cost: 8000 }
        ],
        remarks: 'Standard 1000L high durability formulation'
      })
    });
    const bomBody = await bomRes.json();
    assert.equal(bomRes.status, 201);
    assert.equal(bomBody.success, true);
    // Materials: 40000 + 48000 = 88000. Expenses: 4000 + 8000 = 12000. Total = 100,000. Unit cost = 100 / LTR.
    assert.equal(bomBody.data.totalRawMaterialCost, 88000);
    assert.equal(bomBody.data.totalAdditionalCost, 12000);
    assert.equal(bomBody.data.totalBomCost, 100000);
    assert.equal(bomBody.data.costPerUnit, 100);
    const bom = bomBody.data;
    console.log('✓ BOM Formulation created:', bom.bomCode, 'Cost/Ltr: ₹', bom.costPerUnit);

    console.log('--- TEST 2: POST Schedule Production Order ---');
    const scheduleRes = await fetch(`${baseUrl}/api/v1/manufacturing/orders`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        bomId: bom._id,
        plannedQuantity: 1000,
        sourceGodownId: godown._id,
        targetGodownId: godown._id,
        scheduledDate: new Date().toISOString()
      })
    });
    const scheduleBody = await scheduleRes.json();
    assert.equal(scheduleRes.status, 201);
    assert.equal(scheduleBody.success, true);
    assert.equal(scheduleBody.data.status, 'PLANNED');
    const order = scheduleBody.data;
    console.log('✓ Production Order scheduled:', order.orderNumber, 'Planned Qty:', order.plannedQuantity);

    console.log('--- TEST 3: POST Complete Production Order ---');
    const completeRes = await fetch(`${baseUrl}/api/v1/manufacturing/orders/${order._id}/complete`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        producedQuantity: 1000
      })
    });
    const completeBody = await completeRes.json();
    assert.equal(completeRes.status, 200);
    assert.equal(completeBody.success, true);
    assert.equal(completeBody.data.status, 'COMPLETED');
    assert.ok(completeBody.data.producedBatchNumber.startsWith('BAT-MFG-'));
    assert.equal(completeBody.data.totalCost, 100000);
    console.log('✓ Production order completed in batch:', completeBody.data.producedBatchNumber);

    // Verify raw material 1 reduced from 1000 to 800
    const updatedRm1 = await InventoryBatch.findById(batchRm1._id);
    assert.equal(updatedRm1.quantity, 800);
    // Verify raw material 2 reduced from 1000 to 600
    const updatedRm2 = await InventoryBatch.findById(batchRm2._id);
    assert.equal(updatedRm2.quantity, 600);
    console.log('✓ Raw materials safely deducted from inventory');

    // Verify finished goods batch created with 1,000 units
    const fgBatch = await InventoryBatch.findOne({
      sellerId: testSeller._id,
      batchNumber: completeBody.data.producedBatchNumber
    });
    assert.ok(fgBatch, 'Finished goods batch must exist in database');
    assert.equal(fgBatch.quantity, 1000);
    assert.equal(fgBatch.costPrice, 100);
    console.log('✓ Finished paint batch created with 1,000 Ltrs at ₹100/Ltr cost');

    // Verify double-entry STOCK_JOURNAL voucher posted
    const stockJournal = await Voucher.findOne({
      sellerId: testSeller._id,
      voucherType: 'STOCK_JOURNAL',
      'sourceEntity.entityId': order._id
    });
    assert.ok(stockJournal, 'STOCK_JOURNAL voucher must be posted');
    assert.equal(stockJournal.totalDebit, stockJournal.totalCredit);
    assert.equal(stockJournal.totalDebit, 100000);
    console.log('✓ Balanced Stock Journal voucher posted:', stockJournal.voucherNumber, 'Dr == Cr: ₹100,000');

    console.log('--- TEST 4: POST Tinting Calculator Recipe Simulation ---');
    const tintRes = await fetch(`${baseUrl}/api/v1/manufacturing/tinting/calculate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        baseProductId: finishedPaint._id,
        containerSizeLtr: 4,
        colorantDispenserShots: [
          { colorantCode: 'YELLOW_OXIDE', shots: 20 },
          { colorantCode: 'PHTHALO_BLUE', shots: 10 }
        ]
      })
    });
    const tintBody = await tintRes.json();
    assert.equal(tintRes.status, 200);
    assert.equal(tintBody.success, true);
    assert.ok(tintBody.data.totalColorantVolumeMl > 0);
    assert.ok(tintBody.data.suggestedRetailPrice > 0);
    console.log('✓ Tinting calculator generated recipe. Suggested retail price: ₹', tintBody.data.suggestedRetailPrice);

    // Cleanup
    await Promise.all([
      Seller.deleteOne({ _id: testSeller._id }),
      User.deleteOne({ _id: testUser._id }),
      Godown.deleteMany({ sellerId: testSeller._id }),
      Product.deleteMany({ sellerId: testSeller._id }),
      InventoryBatch.deleteMany({ sellerId: testSeller._id }),
      BillOfMaterial.deleteMany({ sellerId: testSeller._id }),
      ProductionOrder.deleteMany({ sellerId: testSeller._id }),
      Voucher.deleteMany({ sellerId: testSeller._id })
    ]);

    console.log('\n========================================');
    console.log('✅ ALL PHASE 10 PAINT MANUFACTURING & TINTING TESTS PASSED!');
    console.log('========================================');
  } finally {
    server.close();
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('❌ Phase 10 Verification Failed:', err);
  process.exit(1);
});
