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
import { Invoice } from '../src/models/Invoice.js';
import { Quotation } from '../src/models/Quotation.js';
import { SalesOrder } from '../src/models/SalesOrder.js';
import { SalesReturn } from '../src/models/SalesReturn.js';
import { Voucher } from '../src/models/Voucher.js';
import { VoucherEntry } from '../src/models/VoucherEntry.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { AccountGroup } from '../src/models/AccountGroup.js';
import { PartyLedger } from '../src/models/PartyLedger.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { USER_ROLES, ALL_PERMISSIONS } from '../src/constants/roles.js';

const TEST_EMAIL = `phase5-test-${Date.now()}@painterp.test`;

async function run() {
  await mongoose.connect(ENV.MONGODB_URI);
  const server = http.createServer(app);

  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Setup Test Seller, User, Party, Product & Batch
    const testSeller = await Seller.create({
      businessName: 'Phase 5 Sales Pipeline Enterprise',
      tradeName: 'Phase 5 Paints',
      sellerType: 'DISTRIBUTOR',
      stateCode: '27',
      stateName: 'Maharashtra',
      gstin: '27AABCU9603R1ZM'
    });

    const testUser = await User.create({
      name: 'Phase 5 Sales Manager',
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

    const testParty = await Party.create({
      sellerId: testSeller._id,
      name: 'Sharma Decorators & Paints',
      partyType: 'CUSTOMER',
      stateCode: '27',
      stateName: 'Maharashtra',
      phone: '9820098200',
      outstandingBalance: 0
    });

    const testProduct = await Product.create({
      sellerId: testSeller._id,
      name: 'WeatherShield Exterior Emulsion',
      category: 'EXTERIOR_EMULSION',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '20L', unit: 'L', mrp: 5000, retailPrice: 4500, dealerPrice: 3800 }]
    });

    const testBatch = await InventoryBatch.create({
      sellerId: testSeller._id,
      productId: testProduct._id,
      packSize: '20L',
      batchNumber: 'P5-BATCH-01',
      quantity: 50,
      availableQuantity: 40, // 10 sold on invoice
      unitCost: 3200
    });

    console.log('[Test 1] Creating a formal Sales Quotation...');
    const quoteRes = await fetch(`${baseUrl}/api/v1/sales/quotations`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        partyId: testParty._id,
        items: [
          {
            productId: testProduct._id,
            productName: testProduct.name,
            packSize: '20L',
            quantity: 5,
            unitPrice: 3800,
            discountPercent: 5,
            gstRate: 18
          }
        ],
        notes: 'Valid for 15 days from issue'
      })
    });
    const quoteBody = await quoteRes.json();
    assert.equal(quoteRes.status, 201);
    assert.equal(quoteBody.data.items.length, 1);
    assert.equal(quoteBody.data.status, 'SENT');
    const quoteId = quoteBody.data._id;
    console.log('✓ Quotation created:', quoteBody.data.quotationNumber, 'Grand Total: ₹', quoteBody.data.grandTotal);

    console.log('[Test 2] Converting Quotation into Sales Order...');
    const convertRes = await fetch(`${baseUrl}/api/v1/sales/quotations/${quoteId}/convert-to-order`, {
      method: 'POST',
      headers
    });
    const convertBody = await convertRes.json();
    assert.equal(convertRes.status, 201);
    assert.equal(convertBody.data.status, 'CONFIRMED');
    assert.equal(convertBody.data.quotationId, quoteId);
    console.log('✓ Converted to Sales Order:', convertBody.data.orderNumber);

    console.log('[Test 3] Creating a test invoice for sales return verification...');
    const testInvoice = await Invoice.create({
      sellerId: testSeller._id,
      invoiceNumber: 'INV/26-27/9901',
      partyId: testParty._id,
      placeOfSupply: '27',
      buyerDetails: { name: testParty.name, stateCode: '27', stateName: 'Maharashtra' },
      items: [
        {
          productId: testProduct._id,
          productName: testProduct.name,
          packSize: '20L',
          batchId: testBatch._id,
          batchNumber: testBatch.batchNumber,
          quantity: 2,
          unitPrice: 3800,
          taxableAmount: 7600,
          gstRate: 18,
          cgstAmount: 684,
          sgstAmount: 684,
          totalAmount: 8968
        }
      ],
      totalTaxableAmount: 7600,
      totalCgst: 684,
      totalSgst: 684,
      totalTax: 1368,
      grandTotal: 8968,
      paidAmount: 0,
      dueAmount: 8968,
      status: 'ACTIVE'
    });
    testParty.outstandingBalance = 8968;
    await testParty.save();

    console.log('[Test 4] Processing Sales Return (Return of 1 can of 20L)...');
    const initialAvailable = testBatch.availableQuantity;
    const returnRes = await fetch(`${baseUrl}/api/v1/sales/returns`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        invoiceId: testInvoice._id,
        items: [
          {
            productId: testProduct._id,
            productName: testProduct.name,
            packSize: '20L',
            batchId: testBatch._id,
            batchNumber: testBatch.batchNumber,
            returnedQuantity: 1,
            unitPrice: 3800,
            gstRate: 18
          }
        ],
        reason: 'Customer ordered 1 can excess'
      })
    });
    const returnBody = await returnRes.json();
    assert.equal(returnRes.status, 201);
    console.log('✓ Sales return registered:', returnBody.data.returnNumber, 'Total:', returnBody.data.grandTotal);

    // Verify batch stock was restored by +1
    const updatedBatch = await InventoryBatch.findById(testBatch._id);
    assert.equal(updatedBatch.availableQuantity, initialAvailable + 1);
    console.log(`✓ Inventory batch stock automatically restored: ${initialAvailable} -> ${updatedBatch.availableQuantity}`);

    // Verify customer outstanding decreased
    const updatedParty = await Party.findById(testParty._id);
    assert.ok(updatedParty.outstandingBalance < 8968);
    console.log(`✓ Customer receivable balance decreased to: ₹${updatedParty.outstandingBalance}`);

    // Verify Credit Note voucher was posted
    const voucher = await Voucher.findById(returnBody.data.voucherId);
    assert.ok(voucher, 'Credit Note voucher must exist');
    assert.equal(voucher.voucherType, 'CREDIT_NOTE');
    assert.equal(voucher.totalDebit, voucher.totalCredit);
    console.log(`✓ Balanced Credit Note double-entry voucher verified: ${voucher.voucherNumber} (Dr == Cr == ₹${voucher.totalDebit})`);

    // Cleanup
    await VoucherEntry.deleteMany({ sellerId: testSeller._id });
    await Voucher.deleteMany({ sellerId: testSeller._id });
    await AccountLedger.deleteMany({ sellerId: testSeller._id });
    await AccountGroup.deleteMany({ sellerId: testSeller._id });
    await SalesReturn.deleteMany({ sellerId: testSeller._id });
    await SalesOrder.deleteMany({ sellerId: testSeller._id });
    await Quotation.deleteMany({ sellerId: testSeller._id });
    await Invoice.deleteMany({ sellerId: testSeller._id });
    await InventoryBatch.deleteMany({ sellerId: testSeller._id });
    await Product.deleteMany({ sellerId: testSeller._id });
    await PartyLedger.deleteMany({ sellerId: testSeller._id });
    await Party.deleteMany({ sellerId: testSeller._id });
    await AuditLog.deleteMany({ sellerId: testSeller._id });
    await User.deleteOne({ _id: testUser._id });
    await Seller.deleteOne({ _id: testSeller._id });

    console.log('\n=============================================');
    console.log(' ALL PHASE 5 AUTOMATED TESTS PASSED SUCCESSFULLY! ');
    console.log('=============================================\n');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
  }
}

run().catch(err => {
  console.error('Phase 5 verification failed:', err);
  process.exit(1);
});
