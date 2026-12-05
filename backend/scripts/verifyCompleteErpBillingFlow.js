import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const API_BASE = process.env.API_BASE_URL || 'http://127.0.0.1:5000/api/v1';

async function api(endpoint, options = {}, token = null) {
  const url = `${API_BASE}${endpoint}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/pdf')) {
    const arrayBuffer = await res.arrayBuffer();
    return { status: res.status, headers: res.headers, buffer: Buffer.from(arrayBuffer) };
  }
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

async function runBillingAccountingVerification() {
  console.log('======================================================================');
  console.log('PAINTERP – COMPLETE BILLING & ACCOUNTING ERP SYSTEM VERIFICATION');
  console.log('======================================================================');
  console.log(`API Base: ${API_BASE}\n`);

  try {
    // ------------------------------------------------------------------
    // STEP 1: DISTRIBUTOR LOGIN & SESSION
    // ------------------------------------------------------------------
    console.log('1. DISTRIBUTOR AUTHENTICATION');
    const distLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'distributor.test@painterp.local',
        password: process.env.TEST_ACCOUNT_PASSWORD || 'Test@123456'
      })
    });

    assert(distLogin.status === 200 && distLogin.data?.success, 'Distributor login succeeds (HTTP 200)');
    const distToken = distLogin.data?.data?.token;
    const distSeller = distLogin.data?.data?.seller;
    assert(!!distToken, 'Distributor received valid JWT token');
    assert(distSeller?.sellerType === 'DISTRIBUTOR', 'Distributor sellerType is DISTRIBUTOR');

    // ------------------------------------------------------------------
    // STEP 2: DISTRIBUTOR DASHBOARD METRICS API
    // ------------------------------------------------------------------
    console.log('\n2. DISTRIBUTOR DASHBOARD REAL-TIME METRICS');
    const dashRes = await api('/reports/dashboard', { method: 'GET' }, distToken);
    assert(dashRes.status === 200 && dashRes.data?.success, 'Dashboard API returned HTTP 200');
    const metrics = dashRes.data?.data?.metrics || {};
    assert(typeof metrics.todaySales === 'number', `Today sales metric present (₹${metrics.todaySales})`);
    assert(typeof metrics.monthlySales === 'number', `Monthly sales metric present (₹${metrics.monthlySales})`);
    assert(typeof metrics.totalReceivables === 'number', `Receivables metric present (₹${metrics.totalReceivables})`);
    assert(typeof metrics.totalPayables === 'number', `Payables metric present (₹${metrics.totalPayables})`);
    assert(typeof metrics.bankBalance === 'number', `Bank balance metric present (₹${metrics.bankBalance})`);
    assert(Array.isArray(dashRes.data?.data?.salesChart), 'Sales 7-day chart array present');

    // ------------------------------------------------------------------
    // STEP 3: DISTRIBUTOR CATALOG & SHADES
    // ------------------------------------------------------------------
    console.log('\n3. PRODUCT CATALOG & SHADES');
    const prodsRes = await api('/products', { method: 'GET' }, distToken);
    assert(prodsRes.status === 200 && Array.isArray(prodsRes.data?.data), 'Products retrieved successfully');
    const products = prodsRes.data?.data || [];
    assert(products.length >= 2, `Products catalog has ${products.length} items with packaging and shades`);
    const paintProd = products.find((p) => p.category === 'INTERIOR_EMULSION') || products[0];
    assert(paintProd.packSizes?.length > 0, `Product "${paintProd.name}" contains standard pack sizes`);

    // ------------------------------------------------------------------
    // STEP 4: INVENTORY BATCHES & STOCK
    // ------------------------------------------------------------------
    console.log('\n4. INVENTORY STOCK MANAGEMENT');
    const invRes = await api('/inventory', { method: 'GET' }, distToken);
    assert(invRes.status === 200 && Array.isArray(invRes.data?.data), 'Inventory batches retrieved successfully');
    const batches = invRes.data?.data || [];
    assert(batches.length > 0, `Found ${batches.length} active inventory batches with warehouse tracking`);
    const initialBatch = batches[0];
    const initialQty = initialBatch.availableQuantity;
    console.log(`  Initial stock for batch ${initialBatch.batchNumber}: ${initialQty} units`);

    // ------------------------------------------------------------------
    // STEP 5: CUSTOMER / PARTY MANAGEMENT
    // ------------------------------------------------------------------
    console.log('\n5. CUSTOMER & PARTY MANAGEMENT');
    const partyName = `Test Paint Retailer ${Date.now().toString().slice(-4)}`;
    const createPartyRes = await api('/parties', {
      method: 'POST',
      body: JSON.stringify({
        name: partyName,
        tradeName: `${partyName} Store`,
        partyType: 'RETAILER',
        phone: `9826${Math.floor(100000 + Math.random() * 900000)}`,
        gstin: '23AAAAA0000A1Z5',
        creditLimit: 150000,
        address: { city: 'Bhopal', state: 'Madhya Pradesh' }
      })
    }, distToken);

    assert(createPartyRes.status === 201 && createPartyRes.data?.success, 'Customer party created successfully');
    const testCustomer = createPartyRes.data?.data;
    assert(testCustomer?.partyType === 'RETAILER', 'Customer category set to RETAILER');

    // ------------------------------------------------------------------
    // STEP 6: GST SALES INVOICE GENERATION
    // ------------------------------------------------------------------
    console.log('\n6. GST SALES INVOICE CREATION');
    const targetPack = paintProd.packSizes[0]?.size || '20L';
    const invoicePayload = {
      partyId: testCustomer._id,
      items: [
        {
          productId: paintProd._id,
          productName: paintProd.name,
          packSize: targetPack,
          shadeCode: paintProd.shades?.[0]?.code || 'W-101',
          shadeName: paintProd.shades?.[0]?.name || 'Brilliant White',
          quantity: 2,
          unitPrice: 5000,
          discountPercent: 10,
          gstRate: 18
        }
      ],
      paidAmount: 6000,
      paymentMode: 'UPI',
      notes: 'Automated ERP billing verification invoice'
    };

    const invCreateRes = await api('/invoices', {
      method: 'POST',
      body: JSON.stringify(invoicePayload)
    }, distToken);

    assert(invCreateRes.status === 201 && invCreateRes.data?.success, 'GST Sales Invoice created (HTTP 201)');
    const createdInvoice = invCreateRes.data?.data;
    assert(!!createdInvoice?.invoiceNumber, `Generated Invoice Number: ${createdInvoice.invoiceNumber}`);
    assert(createdInvoice.totalTaxableAmount === 9000, `Taxable amount calculated correctly (₹9,000)`);
    assert(createdInvoice.totalTax === 1620, `GST tax calculated correctly (₹1,620)`);
    assert(createdInvoice.grandTotal === 10620, `Grand total calculated correctly (₹10,620)`);
    assert(createdInvoice.paidAmount === 6000, `Paid amount recorded (₹6,000)`);
    assert(createdInvoice.dueAmount === 4620, `Balance due recorded (₹4,620)`);
    assert(createdInvoice.paymentStatus === 'PARTIAL', 'Payment status marked as PARTIAL');

    // Verify Party Outstanding Balance Updated
    const updatedPartyRes = await api(`/parties/${testCustomer._id}`, { method: 'GET' }, distToken);
    assert(updatedPartyRes.data?.data?.outstandingBalance === 4620, 'Customer outstanding balance updated to ₹4,620');

    // ------------------------------------------------------------------
    // STEP 7: INVOICE PDF GENERATION (PDFKit)
    // ------------------------------------------------------------------
    console.log('\n7. TAX INVOICE PDF GENERATION');
    const pdfRes = await api(`/invoices/${createdInvoice._id}/pdf`, { method: 'GET' }, distToken);
    assert(pdfRes.status === 200, 'Invoice PDF endpoint returned HTTP 200');
    assert(pdfRes.headers.get('content-type')?.includes('application/pdf'), 'Content-Type is application/pdf');
    assert(pdfRes.buffer?.length > 2000, `PDF generated with binary length ${pdfRes.buffer?.length} bytes`);

    // ------------------------------------------------------------------
    // STEP 8: PAYMENT RECEIPT RECORDING
    // ------------------------------------------------------------------
    console.log('\n8. PAYMENT RECEIPT VOUCHER');
    const receiptRes = await api('/payments', {
      method: 'POST',
      body: JSON.stringify({
        partyId: testCustomer._id,
        invoiceId: createdInvoice._id,
        paymentType: 'RECEIPT',
        amount: 4620,
        paymentMode: 'UPI',
        referenceNumber: 'UPI9847291034',
        notes: 'Final settlement for invoice'
      })
    }, distToken);

    assert(receiptRes.status === 201 && receiptRes.data?.success, 'Payment receipt recorded successfully');
    assert(!!receiptRes.data?.data?.voucherNumber, `Receipt Voucher Number: ${receiptRes.data.data.voucherNumber}`);

    // Verify Customer balance is now settled (0)
    const settledPartyRes = await api(`/parties/${testCustomer._id}`, { method: 'GET' }, distToken);
    assert(settledPartyRes.data?.data?.outstandingBalance === 0, 'Customer balance settled to ₹0');

    // Verify Invoice payment status updated to PAID
    const settledInvRes = await api(`/invoices/${createdInvoice._id}`, { method: 'GET' }, distToken);
    assert(settledInvRes.data?.data?.paymentStatus === 'PAID', 'Invoice payment status updated to PAID');

    // ------------------------------------------------------------------
    // STEP 9: DEALER LOGIN & MULTI-TENANT ISOLATION
    // ------------------------------------------------------------------
    console.log('\n9. DEALER LOGIN & TENANT ISOLATION');
    const dealerLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'dealer.test@painterp.local',
        password: process.env.TEST_ACCOUNT_PASSWORD || 'Test@123456'
      })
    });

    assert(dealerLogin.status === 200 && dealerLogin.data?.success, 'Dealer login succeeds (HTTP 200)');
    const dealerToken = dealerLogin.data?.data?.token;

    // Tenant Isolation Check: Dealer CANNOT access Distributor's invoice
    const isolatedInvRes = await api(`/invoices/${createdInvoice._id}`, { method: 'GET' }, dealerToken);
    assert(isolatedInvRes.status === 404, 'Dealer is strictly blocked from accessing Distributor invoice (HTTP 404 Isolated)');

    // Dealer Customer Creation & Retail Bill
    const dealerCustomerRes = await api('/parties', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Ramesh Retail Customer',
        partyType: 'CUSTOMER',
        phone: '9893999999',
        address: { city: 'Bhopal' }
      })
    }, dealerToken);
    assert(dealerCustomerRes.status === 201, 'Dealer creates retail customer successfully');

    // Dealer Products Check
    const dealerProdsRes = await api('/products', { method: 'GET' }, dealerToken);
    assert(dealerProdsRes.data?.data?.length > 0, 'Dealer has independent catalog');
    const dealerProd = dealerProdsRes.data?.data[0];

    // Dealer Invoices
    const dealerInvRes = await api('/invoices', {
      method: 'POST',
      body: JSON.stringify({
        partyId: dealerCustomerRes.data?.data?._id,
        items: [
          {
            productId: dealerProd._id,
            productName: dealerProd.name,
            packSize: dealerProd.packSizes?.[0]?.size || '20L',
            quantity: 1,
            unitPrice: 5800,
            discountPercent: 0,
            gstRate: 18
          }
        ],
        paidAmount: 6844,
        paymentMode: 'CASH',
        notes: 'Retail cash sales'
      })
    }, dealerToken);
    assert(dealerInvRes.status === 201, 'Dealer creates retail cash invoice successfully');

    // ------------------------------------------------------------------
    // STEP 10: COMPANY WEB ADMIN ACCESS
    // ------------------------------------------------------------------
    console.log('\n10. COMPANY WEB ADMIN ACCESS');
    const adminLogin = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'admin@painterp.com',
        password: 'admin123'
      })
    });
    assert(adminLogin.status === 200 && adminLogin.data?.data?.user?.role === 'SUPER_ADMIN', 'Company Admin login succeeds');

    const adminRegs = await api('/auth/registration-requests', { method: 'GET' }, adminLogin.data?.data?.token);
    const requestsList = adminRegs.data?.data?.requests || adminRegs.data?.data;
    assert(adminRegs.status === 200 && Array.isArray(requestsList), `Company Admin can view all registration requests (${requestsList?.length || 0} found)`);

    console.log('\n======================================================================');
    console.log(`VERIFICATION SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log('======================================================================\n');

    if (failed > 0) {
      process.exitCode = 1;
    }
  } catch (err) {
    console.error('Fatal test error:', err);
    process.exitCode = 1;
  }
}

runBillingAccountingVerification();
