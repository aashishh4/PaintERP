import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';
import { Party } from '../src/models/Party.js';
import { Product } from '../src/models/Product.js';
import { Invoice } from '../src/models/Invoice.js';
import { Purchase } from '../src/models/Purchase.js';
import { USER_ROLES, ALL_PERMISSIONS } from '../src/constants/roles.js';

const TEST_EMAIL = `phase8-test-${Date.now()}@painterp.test`;

async function run() {
  await mongoose.connect(ENV.MONGODB_URI);
  const server = http.createServer(app);

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Setup Test Seller & User
    const testSeller = await Seller.create({
      businessName: 'Phase 8 GST Compliance Enterprise',
      tradeName: 'Phase 8 Paints',
      sellerType: 'MANUFACTURER',
      stateCode: '27',
      stateName: 'Maharashtra',
      gstin: '27AABCU9603R1ZP'
    });

    const testUser = await User.create({
      name: 'GST Tax Accountant',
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

    // 2. Setup Parties (B2B registered with GSTIN & B2C unregistered)
    const b2bParty = await Party.create({
      sellerId: testSeller._id,
      name: 'SuperTech Paint Contractors Ltd',
      partyType: 'CUSTOMER',
      phone: '9811223344',
      gstin: '27AAACS1234D1Z8',
      stateCode: '27',
      stateName: 'Maharashtra'
    });

    const b2cParty = await Party.create({
      sellerId: testSeller._id,
      name: 'Ramesh Painter (Retail)',
      partyType: 'CUSTOMER',
      phone: '9876543210',
      gstin: '',
      stateCode: '27',
      stateName: 'Maharashtra'
    });

    const product = await Product.create({
      sellerId: testSeller._id,
      name: 'Royal Luxury Enamel Paint 10L',
      sku: `ROYAL-10L-${Date.now().toString().slice(-4)}`,
      category: 'ENAMEL',
      unit: 'LTR',
      hsnCode: '32089090',
      gstRate: 18,
      costPrice: 1500,
      mrp: 2400
    });

    // 3. Create B2B Invoice (Taxable: 10,000, CGST: 900, SGST: 900, Total: 11,800)
    const b2bInvoice = await Invoice.create({
      sellerId: testSeller._id,
      invoiceNumber: `INV-B2B-${Date.now().toString().slice(-4)}`,
      invoiceDate: new Date(),
      partyId: b2bParty._id,
      placeOfSupply: '27',
      buyerDetails: {
        name: b2bParty.name,
        phone: b2bParty.phone,
        gstin: b2bParty.gstin,
        stateCode: '27',
        stateName: 'Maharashtra',
        billingAddress: 'Andheri East, Mumbai'
      },
      items: [
        {
          productId: product._id,
          productName: product.name,
          packSize: '10 Ltr',
          hsnCode: '32089090',
          quantity: 5,
          unitPrice: 2000,
          taxableAmount: 10000,
          gstRate: 18,
          cgstAmount: 900,
          sgstAmount: 900,
          igstAmount: 0,
          totalAmount: 11800
        }
      ],
      totalTaxableAmount: 10000,
      totalCgst: 900,
      totalSgst: 900,
      totalIgst: 0,
      totalTax: 1800,
      grandTotal: 11800,
      dueAmount: 11800,
      status: 'ACTIVE'
    });

    // 4. Create B2C Invoice (Taxable: 2,000, CGST: 180, SGST: 180, Total: 2,360)
    const b2cInvoice = await Invoice.create({
      sellerId: testSeller._id,
      invoiceNumber: `INV-B2C-${Date.now().toString().slice(-4)}`,
      invoiceDate: new Date(),
      partyId: b2cParty._id,
      placeOfSupply: '27',
      buyerDetails: {
        name: b2cParty.name,
        phone: b2cParty.phone,
        gstin: '',
        stateCode: '27',
        stateName: 'Maharashtra',
        billingAddress: 'Dadar, Mumbai'
      },
      items: [
        {
          productId: product._id,
          productName: product.name,
          packSize: '10 Ltr',
          hsnCode: '32089090',
          quantity: 1,
          unitPrice: 2000,
          taxableAmount: 2000,
          gstRate: 18,
          cgstAmount: 180,
          sgstAmount: 180,
          igstAmount: 0,
          totalAmount: 2360
        }
      ],
      totalTaxableAmount: 2000,
      totalCgst: 180,
      totalSgst: 180,
      totalIgst: 0,
      totalTax: 360,
      grandTotal: 2360,
      dueAmount: 2360,
      status: 'ACTIVE'
    });

    // 5. Create Inward Purchase (Taxable: 8,000, Input CGST: 720, SGST: 720, Total: 9,440)
    const purchase = await Purchase.create({
      sellerId: testSeller._id,
      purchaseNumber: `PUR-GST-${Date.now().toString().slice(-4)}`,
      supplierId: b2bParty._id,
      supplierName: b2bParty.name,
      supplierInvoiceNumber: 'SUP-INV-001',
      purchaseDate: new Date(),
      items: [
        {
          productId: product._id,
          productName: product.name,
          packSize: '10 Ltr',
          batchNumber: 'BAT-001',
          quantity: 5,
          unitPrice: 1600,
          taxableAmount: 8000,
          gstRate: 18,
          cgstAmount: 720,
          sgstAmount: 720,
          igstAmount: 0,
          totalAmount: 9440
        }
      ],
      subTotal: 8000,
      taxTotal: 1440,
      grandTotal: 9440
    });

    console.log('--- TEST 1: GET GSTR-1 Data ---');
    const gstr1Res = await fetch(`${baseUrl}/api/v1/gst/gstr-1`, { headers });
    const gstr1Body = await gstr1Res.json();
    assert.equal(gstr1Res.status, 200);
    assert.equal(gstr1Body.success, true);
    assert.equal(gstr1Body.data.b2b.length, 1);
    assert.equal(gstr1Body.data.b2b[0].gstin, '27AAACS1234D1Z8');
    assert.equal(gstr1Body.data.b2b[0].taxableValue, 10000);
    assert.equal(gstr1Body.data.b2c.length, 1);
    assert.equal(gstr1Body.data.b2c[0].taxableValue, 2000);
    const hsnRow = gstr1Body.data.hsnSummary.find((h) => h.hsnCode === '32089090');
    assert.ok(hsnRow, 'HSN 32089090 must exist');
    assert.equal(hsnRow.totalQuantity, 6);
    assert.equal(hsnRow.taxableValue, 12000);
    console.log('✓ GSTR-1 B2B, B2C and HSN summary compiled accurately');

    console.log('--- TEST 2: GET GSTR-1 JSON Export ---');
    const exportRes = await fetch(`${baseUrl}/api/v1/gst/gstr-1/export-json`, { headers });
    assert.equal(exportRes.status, 200);
    const exportJson = await exportRes.json();
    assert.equal(exportJson.gstin, testSeller.gstin);
    assert.ok(Array.isArray(exportJson.b2b));
    assert.equal(exportJson.b2b[0].ctin, '27AAACS1234D1Z8');
    console.log('✓ GSTR-1 portal compatible JSON verified');

    console.log('--- TEST 3: GET GSTR-3B Computation & Net Tax Liability ---');
    const gstr3bRes = await fetch(`${baseUrl}/api/v1/gst/gstr-3b`, { headers });
    const gstr3bBody = await gstr3bRes.json();
    assert.equal(gstr3bRes.status, 200);
    assert.equal(gstr3bBody.success, true);
    // Outward: 12000 Taxable, 1080 CGST, 1080 SGST
    assert.equal(gstr3bBody.data.table31_outwardSupplies.taxableValue, 12000);
    assert.equal(gstr3bBody.data.table31_outwardSupplies.cgst, 1080);
    assert.equal(gstr3bBody.data.table31_outwardSupplies.sgst, 1080);
    // ITC: 8000 Taxable, 720 CGST, 720 SGST
    assert.equal(gstr3bBody.data.table4_eligibleItc.taxableValue, 8000);
    assert.equal(gstr3bBody.data.table4_eligibleItc.cgst, 720);
    assert.equal(gstr3bBody.data.table4_eligibleItc.sgst, 720);
    // Net Payable: CGST 1080 - 720 = 360, SGST 1080 - 720 = 360, Total = 720
    assert.equal(gstr3bBody.data.table61_taxPayable.cgst, 360);
    assert.equal(gstr3bBody.data.table61_taxPayable.sgst, 360);
    assert.equal(gstr3bBody.data.table61_taxPayable.totalNetPayable, 720);
    console.log('✓ GSTR-3B Outward Tax, Eligible ITC and Net Tax Payable match calculation');

    console.log('--- TEST 4: POST NIC E-Way Bill JSON Generation ---');
    const ewayRes = await fetch(`${baseUrl}/api/v1/gst/eway-bill/json`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        invoiceId: b2bInvoice._id,
        vehicleNumber: 'MH-12-PQ-1234',
        approxDistanceKm: 120
      })
    });
    const ewayBody = await ewayRes.json();
    assert.equal(ewayRes.status, 200);
    assert.equal(ewayBody.success, true);
    assert.equal(ewayBody.data.docNo, b2bInvoice.invoiceNumber);
    assert.equal(ewayBody.data.fromGstin, testSeller.gstin);
    assert.equal(ewayBody.data.toGstin, '27AAACS1234D1Z8');
    assert.equal(ewayBody.data.totInvValue, 11800);
    assert.equal(ewayBody.data.vehicleNo, 'MH-12-PQ-1234');
    console.log('✓ NIC compliant E-Way bill schema generated for invoice:', ewayBody.data.docNo);

    // Cleanup
    await Promise.all([
      Seller.deleteOne({ _id: testSeller._id }),
      User.deleteOne({ _id: testUser._id }),
      Party.deleteMany({ sellerId: testSeller._id }),
      Product.deleteOne({ _id: product._id }),
      Invoice.deleteMany({ sellerId: testSeller._id }),
      Purchase.deleteMany({ sellerId: testSeller._id })
    ]);

    console.log('\n========================================');
    console.log('✅ ALL PHASE 8 GST STATUTORY COMPLIANCE TESTS PASSED!');
    console.log('========================================');
  } finally {
    server.close();
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('❌ Phase 8 Verification Failed:', err);
  process.exit(1);
});
