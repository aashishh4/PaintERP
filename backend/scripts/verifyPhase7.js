import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';
import { Party } from '../src/models/Party.js';
import { Product } from '../src/models/Product.js';
import { InventoryBatch } from '../src/models/InventoryBatch.js';
import { Purchase } from '../src/models/Purchase.js';
import { PurchaseOrder } from '../src/models/PurchaseOrder.js';
import { PurchaseReturn } from '../src/models/PurchaseReturn.js';
import { Voucher } from '../src/models/Voucher.js';
import { USER_ROLES, ALL_PERMISSIONS } from '../src/constants/roles.js';

const TEST_EMAIL = `phase7-test-${Date.now()}@painterp.test`;

async function run() {
  await mongoose.connect(ENV.MONGODB_URI);
  const server = http.createServer(app);

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Setup Test Seller, User, Supplier Party & Product
    const testSeller = await Seller.create({
      businessName: 'Phase 7 Procurement Enterprise',
      tradeName: 'Phase 7 Paints',
      sellerType: 'MANUFACTURER',
      stateCode: '27',
      stateName: 'Maharashtra',
      gstin: '27AABCU9603R1ZO'
    });

    const testUser = await User.create({
      name: 'Procurement Officer',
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

    const supplier = await Party.create({
      sellerId: testSeller._id,
      name: 'Asian Pigments & Chemicals Ltd',
      partyType: 'SUPPLIER',
      phone: '9822001122',
      gstin: '27AABCA1122B1Z0',
      stateCode: '27',
      stateName: 'Maharashtra',
      currentBalance: 0
    });

    const rawMaterial = await Product.create({
      sellerId: testSeller._id,
      name: 'Titanium Dioxide Rutile Grade R-996',
      sku: `TIO2-${Date.now().toString().slice(-4)}`,
      category: 'RAW_MATERIAL',
      unit: 'KGS',
      hsnCode: '32061110',
      gstRate: 18,
      costPrice: 220,
      mrp: 260
    });

    console.log('--- TEST 1: CREATE Purchase Order ---');
    const createPoRes = await fetch(`${baseUrl}/api/v1/purchases/lifecycle/orders`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        supplierId: supplier._id,
        expectedDeliveryDate: new Date(Date.now() + 7 * 86400000).toISOString(),
        items: [
          {
            productId: rawMaterial._id,
            productName: rawMaterial.name,
            packSize: '25 Kg Bag',
            quantity: 100,
            unitPrice: 220,
            gstRate: 18
          }
        ],
        termsAndConditions: 'Standard 30-day payment term',
        remarks: 'Bulk Titanium Dioxide Order'
      })
    });
    const createPoBody = await createPoRes.json();
    assert.equal(createPoRes.status, 201);
    assert.equal(createPoBody.success, true);
    assert.equal(createPoBody.data.status, 'CONFIRMED');
    assert.equal(createPoBody.data.subtotal, 22000);
    assert.equal(createPoBody.data.totalTax, 3960);
    assert.equal(createPoBody.data.grandTotal, 25960);
    const poId = createPoBody.data._id;
    console.log('✓ Purchase Order generated:', createPoBody.data.poNumber, 'Grand Total:', createPoBody.data.grandTotal);

    console.log('--- TEST 2: Convert PO to Inward Purchase Bill & GRN ---');
    const convertRes = await fetch(`${baseUrl}/api/v1/purchases/lifecycle/orders/${poId}/convert`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        supplierInvoiceNumber: 'INV-SUP-9988'
      })
    });
    const convertBody = await convertRes.json();
    assert.equal(convertRes.status, 200);
    assert.equal(convertBody.success, true);
    assert.equal(convertBody.data.po.status, 'COMPLETED');
    const purchase = convertBody.data.purchase;
    assert.equal(purchase.grandTotal, 25960);
    console.log('✓ PO converted to Purchase Bill:', purchase.purchaseNumber);

    // Verify inventory batch was created with 100 units
    const batch = await InventoryBatch.findOne({ sellerId: testSeller._id, productId: rawMaterial._id });
    assert.ok(batch, 'Inventory batch must be created');
    assert.equal(batch.quantity, 100);
    console.log('✓ Inventory batch created with 100 units:', batch.batchNumber);

    // Verify supplier balance updated to 25960
    const updatedSupplier = await Party.findById(supplier._id);
    assert.equal(updatedSupplier.currentBalance, 25960);
    console.log('✓ Supplier payable updated to:', updatedSupplier.currentBalance);

    // Verify PURCHASE double-entry voucher posted
    const purchaseVoucher = await Voucher.findOne({
      sellerId: testSeller._id,
      voucherType: 'PURCHASE',
      'sourceEntity.entityId': purchase._id
    });
    assert.ok(purchaseVoucher, 'Purchase double-entry voucher must be posted');
    assert.equal(purchaseVoucher.totalDebit, purchaseVoucher.totalCredit);
    console.log('✓ Balanced Purchase voucher posted:', purchaseVoucher.voucherNumber, 'Dr == Cr:', purchaseVoucher.totalDebit);

    console.log('--- TEST 3: CREATE Purchase Return / Debit Note ---');
    const returnRes = await fetch(`${baseUrl}/api/v1/purchases/lifecycle/returns`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        purchaseId: purchase._id,
        reason: 'Packaging torn and moisture damage on 20 bags',
        items: [
          {
            productId: rawMaterial._id.toString(),
            batchNumber: batch.batchNumber,
            quantity: 20
          }
        ]
      })
    });
    const returnBody = await returnRes.json();
    assert.equal(returnRes.status, 201);
    assert.equal(returnBody.success, true);
    const purchaseReturn = returnBody.data;
    // 20 bags * 220 = 4400 taxable + 18% tax (792) = 5192
    assert.equal(purchaseReturn.taxableAmount, 4400);
    assert.equal(purchaseReturn.totalAmount, 5192);
    console.log('✓ Purchase Return generated:', purchaseReturn.returnNumber, 'Total:', purchaseReturn.totalAmount);

    // Verify inventory batch reduced from 100 to 80
    const reducedBatch = await InventoryBatch.findById(batch._id);
    assert.equal(reducedBatch.quantity, 80);
    console.log('✓ Inventory batch safely reduced to:', reducedBatch.quantity);

    // Verify supplier balance reduced from 25960 to 20768
    const supplierAfterReturn = await Party.findById(supplier._id);
    assert.equal(supplierAfterReturn.currentBalance, 20768);
    console.log('✓ Supplier payable reduced to:', supplierAfterReturn.currentBalance);

    // Verify balanced DEBIT_NOTE double-entry voucher posted
    const debitNoteVoucher = await Voucher.findOne({
      sellerId: testSeller._id,
      voucherType: 'DEBIT_NOTE',
      'sourceEntity.entityId': purchaseReturn._id
    });
    assert.ok(debitNoteVoucher, 'Debit note voucher must be posted');
    assert.equal(debitNoteVoucher.totalDebit, debitNoteVoucher.totalCredit);
    assert.equal(debitNoteVoucher.totalDebit, 5192);
    console.log('✓ Balanced Debit Note voucher posted:', debitNoteVoucher.voucherNumber, 'Dr == Cr:', debitNoteVoucher.totalDebit);

    // Cleanup
    await Promise.all([
      Seller.deleteOne({ _id: testSeller._id }),
      User.deleteOne({ _id: testUser._id }),
      Party.deleteOne({ _id: supplier._id }),
      Product.deleteOne({ _id: rawMaterial._id }),
      InventoryBatch.deleteMany({ sellerId: testSeller._id }),
      Purchase.deleteMany({ sellerId: testSeller._id }),
      PurchaseOrder.deleteMany({ sellerId: testSeller._id }),
      PurchaseReturn.deleteMany({ sellerId: testSeller._id }),
      Voucher.deleteMany({ sellerId: testSeller._id })
    ]);

    console.log('\n========================================');
    console.log('✅ ALL PHASE 7 PURCHASE LIFECYCLE TESTS PASSED!');
    console.log('========================================');
  } finally {
    server.close();
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('❌ Phase 7 Verification Failed:', err);
  process.exit(1);
});
