import http from 'http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';

const TEST_PORT = 5098;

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

const runE2ETests = async () => {
  console.log('=== STARTING COMPLETE PAINTERP E2E INTEGRATION TEST ===');

  await mongoose.connect(ENV.MONGODB_URI);
  console.log('✓ Connected to MongoDB');

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(TEST_PORT, resolve));
  console.log(`✓ Test HTTP server listening on port ${TEST_PORT}`);

  try {
    await import('../src/models/User.js').then((m) =>
      m.User.deleteMany({ email: { $in: ['arun@royalpaints.com', 'sanjay@suratpaint.com'] } })
    );
    await import('../src/models/Seller.js').then((m) =>
      m.Seller.deleteMany({ businessName: { $in: ['Royal Paints Manufacturing Corp', 'Surat Paint Wholesalers'] } })
    );

    // 1. Onboard Manufacturer (Maharashtra: 27)
    const mfgRes = await makeRequest(
      {
        hostname: 'localhost',
        port: TEST_PORT,
        path: '/api/v1/auth/register-seller',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      },
      {
        businessName: 'Royal Paints Manufacturing Corp',
        sellerType: 'MANUFACTURER',
        gstin: '27AAACR1234F1Z5',
        adminName: 'Arun Deshmukh',
        adminEmail: 'arun@royalpaints.com',
        password: 'Password123',
        invoiceSettings: { prefix: 'RPM-MAHA' }
      }
    );

    if (mfgRes.status !== 201) {
      throw new Error(`Mfg registration failed: ${JSON.stringify(mfgRes.body)}`);
    }
    const mfgToken = mfgRes.body.data.token;
    const mfgSellerId = mfgRes.body.data.seller.id;
    console.log(`✓ 1. Registered Manufacturer: ${mfgSellerId} (Prefix: RPM-MAHA)`);

    // 2. Onboard Distributor (Gujarat: 24)
    const distRes = await makeRequest(
      {
        hostname: 'localhost',
        port: TEST_PORT,
        path: '/api/v1/auth/register-seller',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      },
      {
        businessName: 'Surat Paint Wholesalers',
        sellerType: 'DISTRIBUTOR',
        gstin: '24AACCS5678K1Z2',
        adminName: 'Sanjay Shah',
        adminEmail: 'sanjay@suratpaint.com',
        password: 'Password123',
        invoiceSettings: { prefix: 'SPW-SURAT' }
      }
    );

    if (distRes.status !== 201) {
      throw new Error(`Distributor registration failed: ${JSON.stringify(distRes.body)}`);
    }
    const distToken = distRes.body.data.token;
    const distSellerId = distRes.body.data.seller.id;
    console.log(`✓ 2. Registered Distributor: ${distSellerId} (Prefix: SPW-SURAT)`);

    // 3. Manufacturer creates a Paint Product
    const productRes = await makeRequest(
      {
        hostname: 'localhost',
        port: TEST_PORT,
        path: '/api/v1/products',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mfgToken}`
        }
      },
      {
        name: 'Royal Apex Weatherproof Exterior Emulsion',
        brand: 'Royal Paints',
        category: 'EXTERIOR_EMULSION',
        baseType: 'BASE_1',
        finish: 'SHEEN',
        hsnCode: '3209',
        gstRate: 18,
        packSizes: [
          { size: '20L', unit: 'L', mrp: 6800, distributorPrice: 4800, dealerPrice: 5200, retailPrice: 6200 },
          { size: '4L', unit: 'L', mrp: 1550, distributorPrice: 1100, dealerPrice: 1200, retailPrice: 1400 }
        ],
        shades: [
          { code: '0412', name: 'Morning Frost', hex: '#E6E9ED' },
          { code: '7820', name: 'Terracotta Classic', hex: '#B8533D' }
        ]
      }
    );

    if (productRes.status !== 201) {
      throw new Error(`Product creation failed: ${JSON.stringify(productRes.body)}`);
    }
    const productId = productRes.body.data._id;
    console.log(`✓ 3. Manufacturer created product: ${productRes.body.data.name} (ID: ${productId})`);

    // 4. Manufacturer creates Supplier and Inward Purchases
    const supplierRes = await makeRequest(
      {
        hostname: 'localhost',
        port: TEST_PORT,
        path: '/api/v1/parties',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mfgToken}`
        }
      },
      {
        name: 'National Chemical Resins Ltd',
        partyType: 'SUPPLIER',
        stateCode: '27',
        phone: '9822001122'
      }
    );
    const supplierId = supplierRes.body.data._id;

    // Record Inward Purchase (Increases stock)
    const purchaseRes = await makeRequest(
      {
        hostname: 'localhost',
        port: TEST_PORT,
        path: '/api/v1/purchases',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mfgToken}`
        }
      },
      {
        supplierId,
        supplierInvoiceNumber: 'NCR/26/9021',
        items: [
          {
            productId,
            packSize: '20L',
            batchNumber: 'BATCH-2026-A1',
            quantity: 50, // 50 drums of 20L
            unitPrice: 4000,
            gstRate: 18
          }
        ],
        paidAmount: 50000
      }
    );

    if (purchaseRes.status !== 201) {
      throw new Error(`Purchase record failed: ${JSON.stringify(purchaseRes.body)}`);
    }
    console.log(`✓ 4. Inward Purchase recorded: ${purchaseRes.body.data.purchaseNumber} (50 drums @ ₹4000)`);

    // Check inventory batch was created with 50 drums
    const stockRes = await makeRequest({
      hostname: 'localhost',
      port: TEST_PORT,
      path: `/api/v1/inventory?productId=${productId}`,
      method: 'GET',
      headers: { Authorization: `Bearer ${mfgToken}` }
    });

    if (stockRes.status !== 200 || stockRes.body.data[0].availableQuantity !== 50) {
      throw new Error(`Stock verification failed: expected 50, got ${stockRes.body.data[0]?.availableQuantity}`);
    }
    const batchId = stockRes.body.data[0]._id;
    console.log(`✓ 5. Stock Batch verified: Batch ${stockRes.body.data[0].batchNumber} has 50 units available`);

    // 6. Manufacturer creates Buyer Party: Dealer in Gujarat (Inter-state supply: 27 -> 24)
    const buyerRes = await makeRequest(
      {
        hostname: 'localhost',
        port: TEST_PORT,
        path: '/api/v1/parties',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mfgToken}`
        }
      },
      {
        name: 'Ambica Hardware & Paint Store',
        tradeName: 'Ambica Paints',
        partyType: 'DEALER',
        gstin: '24AABCA9999K1Z4', // Gujarat State 24
        phone: '9898001122'
      }
    );
    const buyerPartyId = buyerRes.body.data._id;

    // 7. Generate Sales Invoice (Inter-State IGST Calculation test)
    const invoiceRes = await makeRequest(
      {
        hostname: 'localhost',
        port: TEST_PORT,
        path: '/api/v1/invoices',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mfgToken}`
        }
      },
      {
        partyId: buyerPartyId,
        items: [
          {
            productId,
            packSize: '20L',
            batchId,
            quantity: 10, // 10 drums sold
            unitPrice: 5200,
            discountPercent: 5,
            gstRate: 18,
            shadeCode: '0412',
            shadeName: 'Morning Frost'
          }
        ],
        paidAmount: 20000
      }
    );

    if (invoiceRes.status !== 201) {
      throw new Error(`Invoice generation failed: ${JSON.stringify(invoiceRes.body)}`);
    }

    const invoiceData = invoiceRes.body.data;
    console.log(`✓ 6. Tax Invoice generated: ${invoiceData.invoiceNumber}`);
    console.log(`   - Inter-State Detected: ${invoiceData.isInterState}`);
    console.log(`   - IGST Amount: ₹${invoiceData.totalIgst} (CGST: ₹${invoiceData.totalCgst}, SGST: ₹${invoiceData.totalSgst})`);
    console.log(`   - Grand Total: ₹${invoiceData.grandTotal}, Paid: ₹${invoiceData.paidAmount}, Due: ₹${invoiceData.dueAmount}`);

    if (!invoiceData.isInterState || invoiceData.totalIgst <= 0 || invoiceData.totalCgst !== 0) {
      throw new Error('Inter-State IGST engine calculation mismatch!');
    }

    // 8. Verify stock batch decremented from 50 to 40
    const stockAfterSale = await makeRequest({
      hostname: 'localhost',
      port: TEST_PORT,
      path: `/api/v1/inventory?productId=${productId}`,
      method: 'GET',
      headers: { Authorization: `Bearer ${mfgToken}` }
    });

    if (stockAfterSale.body.data[0].availableQuantity !== 40) {
      throw new Error(`Stock deduction mismatch: expected 40, got ${stockAfterSale.body.data[0].availableQuantity}`);
    }
    console.log(`✓ 7. Stock accurately decremented from 50 to 40 units after invoice`);

    // 9. Record Payment Receipt for Due Amount
    const payRes = await makeRequest(
      {
        hostname: 'localhost',
        port: TEST_PORT,
        path: '/api/v1/payments',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mfgToken}`
        }
      },
      {
        partyId: buyerPartyId,
        paymentType: 'RECEIPT',
        amount: invoiceData.dueAmount,
        paymentMode: 'UPI',
        referenceNumber: 'UPI/2026/894129',
        invoiceId: invoiceData._id
      }
    );

    if (payRes.status !== 201) {
      throw new Error(`Payment recording failed: ${JSON.stringify(payRes.body)}`);
    }
    console.log(`✓ 8. Payment Receipt logged: Voucher ${payRes.body.data.voucherNumber} for ₹${invoiceData.dueAmount}`);

    // Check party ledger has entries
    const ledgerRes = await makeRequest({
      hostname: 'localhost',
      port: TEST_PORT,
      path: `/api/v1/ledger/${buyerPartyId}`,
      method: 'GET',
      headers: { Authorization: `Bearer ${mfgToken}` }
    });

    if (ledgerRes.status !== 200 || ledgerRes.body.data.entries.length < 2) {
      throw new Error(`Ledger verification failed: ${JSON.stringify(ledgerRes.body)}`);
    }
    console.log(`✓ 9. Party Ledger verified: ${ledgerRes.body.data.entries.length} entries (Outstanding: ₹${ledgerRes.body.data.party.outstandingBalance})`);

    // 10. Verify Multi-Tenant Strict Data Isolation:
    // Distributor (Surat Paint) should see ZERO products and ZERO invoices of Manufacturer
    const distProductCheck = await makeRequest({
      hostname: 'localhost',
      port: TEST_PORT,
      path: '/api/v1/products',
      method: 'GET',
      headers: { Authorization: `Bearer ${distToken}` }
    });

    if (distProductCheck.body.data.length !== 0) {
      throw new Error(`Tenant Isolation breach! Distributor saw ${distProductCheck.body.data.length} Manufacturer products`);
    }

    const distInvoiceCheck = await makeRequest({
      hostname: 'localhost',
      port: TEST_PORT,
      path: '/api/v1/invoices',
      method: 'GET',
      headers: { Authorization: `Bearer ${distToken}` }
    });

    if (distInvoiceCheck.body.data.length !== 0) {
      throw new Error(`Tenant Isolation breach! Distributor saw ${distInvoiceCheck.body.data.length} Manufacturer invoices`);
    }
    console.log('✓ 10. Multi-Tenant Strict Data Isolation verified (Distributor sees 0 cross-seller data)');

    // 11. Test Dashboard Report API
    const dashRes = await makeRequest({
      hostname: 'localhost',
      port: TEST_PORT,
      path: '/api/v1/reports/dashboard',
      method: 'GET',
      headers: { Authorization: `Bearer ${mfgToken}` }
    });

    if (dashRes.status !== 200 || dashRes.body.data.sales.totalAmount <= 0) {
      throw new Error(`Dashboard aggregation failed: ${JSON.stringify(dashRes.body)}`);
    }
    console.log(`✓ 11. Real Dashboard Aggregation verified: Sales ₹${dashRes.body.data.sales.totalAmount}, Purchases ₹${dashRes.body.data.purchases.totalAmount}`);

    console.log('\n========================================================');
    console.log('🎉 ALL BACKEND E2E ERP TESTS PASSED WITH 100% SUCCESS! 🎉');
    console.log('========================================================');
  } finally {
    server.close();
    await mongoose.connection.close();
  }
};

runE2ETests().catch((err) => {
  console.error('❌ E2E test failed:', err);
  process.exit(1);
});
