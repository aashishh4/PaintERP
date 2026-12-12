import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE_URL = process.env.VERIFY_BASE_URL || 'http://127.0.0.1:5000/api/v1';

let passed = 0;
let failed = 0;
const findings = [];
const reportData = {
  credentials: [],
  invoices: [],
  purchases: [],
  payments: [],
  returns: [],
  stockMovements: [],
  ledgers: {},
  financials: {},
  realCompanyBefore: {},
  realCompanyAfter: {}
};

function assert(condition, label, details = '') {
  if (condition) {
    passed += 1;
    console.log(`  [PASS] ${label}`);
  } else {
    failed += 1;
    const msg = `${label}${details ? ` — ${details}` : ''}`;
    findings.push(msg);
    console.error(`  [FAIL] ${msg}`);
  }
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

async function api(method, endpoint, { token, body } = {}) {
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/pdf')) {
    const buf = await res.arrayBuffer();
    return { status: res.status, isPdf: true, byteLength: buf.byteLength };
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

async function getRealCompanySnapshot(db) {
  const companyId = new mongoose.Types.ObjectId('6af81e8f22b4c96bc676e0af');
  const invoices = await db.collection('invoices').countDocuments({ sellerId: companyId });
  const payments = await db.collection('payments').countDocuments({ sellerId: companyId });
  const products = await db.collection('products').countDocuments({ sellerId: companyId });
  const vouchers = await db.collection('vouchers').countDocuments({ sellerId: companyId });

  const ledgers = await db.collection('accountledgers').find({ sellerId: companyId, currentBalance: { $ne: 0 } }).toArray();
  const groups = await db.collection('accountgroups').find({ sellerId: companyId }).toArray();
  const gMap = new Map(groups.map((g) => [String(g._id), g.nature]));
  let dr = 0;
  let cr = 0;
  for (const l of ledgers) {
    const nature = gMap.get(String(l.groupId)) || 'ASSET';
    const isDr = nature === 'ASSET' || nature === 'EXPENSE';
    const b = l.currentBalance || 0;
    if (isDr) {
      if (b >= 0) dr += b;
      else cr += Math.abs(b);
    } else {
      if (b >= 0) cr += b;
      else dr += Math.abs(b);
    }
  }
  return { invoices, payments, products, vouchers, tbDr: round2(dr), tbCr: round2(cr) };
}

async function main() {
  console.log('\n===========================================================================');
  console.log('  PaintERP — Isolated Complete Practical DEMO E2E Testing');
  console.log('===========================================================================\n');

  await mongoose.connect(
    process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db'
  );
  const db = mongoose.connection.db;

  reportData.realCompanyBefore = await getRealCompanySnapshot(db);
  console.log('Real Company Snapshot (Before):', reportData.realCompanyBefore);

  // -------------------------------------------------------------------------
  // 1. Register Isolated DEMO Manufacturer, Distributor & Dealer
  // -------------------------------------------------------------------------
  console.log('\n1. Creating Isolated DEMO Accounts (via real /auth/register-seller)');
  const demoSpecs = [
    {
      key: 'MANUFACTURER',
      businessName: 'Demo Apex Coatings Pvt Ltd',
      tradeName: 'Demo Apex Coatings',
      sellerType: 'MANUFACTURER',
      gstin: '27AAACD1111A1Z5',
      address: { street: 'Plot 12, MIDC', city: 'Pune', state: 'Maharashtra', pincode: '411018' },
      adminName: 'Demo Mfg Admin',
      adminEmail: 'demo.mfg@painterp.demo',
      adminPhone: '9890000001',
      password: 'Demo@123456'
    },
    {
      key: 'DISTRIBUTOR',
      businessName: 'Demo Metro Paint Distributors',
      tradeName: 'Demo Metro Distributors',
      sellerType: 'DISTRIBUTOR',
      gstin: '27AAACD2222B1Z5',
      address: { street: '45, Timber Market', city: 'Nagpur', state: 'Maharashtra', pincode: '440002' },
      adminName: 'Demo Dist Owner',
      adminEmail: 'demo.dist@painterp.demo',
      adminPhone: '9890000002',
      password: 'Demo@123456'
    },
    {
      key: 'DEALER',
      businessName: 'Demo Gujarat Paint Mart',
      tradeName: 'Demo Gujarat Paint Mart',
      sellerType: 'DEALER',
      gstin: '24AAACD3333C1Z5',
      address: { street: '8, SG Highway', city: 'Ahmedabad', state: 'Gujarat', pincode: '380015' },
      adminName: 'Demo Dealer Owner',
      adminEmail: 'demo.dlr@painterp.demo',
      adminPhone: '9890000003',
      password: 'Demo@123456'
    }
  ];

  const authMap = {};
  for (const spec of demoSpecs) {
    let res = await api('POST', '/auth/register-seller', { body: spec });
    if (res.status === 409) {
      // Already exists from an earlier run — login
      res = await api('POST', '/auth/login', {
        body: { email: spec.adminEmail, password: spec.password }
      });
    }
    const token = res.data?.data?.token;
    const user = res.data?.data?.user;
    const seller = res.data?.data?.seller;
    assert(
      (res.status === 201 || res.status === 200) && Boolean(token) && seller?.sellerType === spec.sellerType,
      `Created & authenticated DEMO ${spec.sellerType}: ${spec.businessName}`
    );

    const loginRes = await api('POST', '/auth/login', {
      body: { email: spec.adminEmail, password: spec.password }
    });
    const meRes = await api('GET', '/auth/me', { token: loginRes.data?.data?.token });
    assert(
      loginRes.status === 200 && meRes.status === 200 && meRes.data?.data?.user?.role === spec.sellerType,
      `Verified login & /auth/me role=${spec.sellerType} for ${spec.adminEmail}`
    );

    authMap[spec.key] = {
      token: loginRes.data.data.token,
      user,
      seller
    };
    reportData.credentials.push({
      role: spec.sellerType,
      businessName: spec.businessName,
      email: spec.adminEmail,
      password: spec.password,
      gstin: spec.gstin,
      stateCode: seller.stateCode,
      sellerId: seller._id
    });
  }

  const mfgToken = authMap.MANUFACTURER.token;
  const distToken = authMap.DISTRIBUTOR.token;
  const dlrToken = authMap.DEALER.token;

  // Verify Role & Cross-Tenant Isolation
  console.log('\n2. Role Permissions & Cross-Tenant Isolation Verification');
  const dlrBlockedCompMall = await api('GET', '/integrations/mall/company/orders', { token: dlrToken });
  const distBlockedCompMall = await api('GET', '/integrations/mall/company/orders', { token: distToken });
  assert(
    dlrBlockedCompMall.status === 403 && distBlockedCompMall.status === 403,
    'Dealer & Distributor blocked from Company-admin endpoints (HTTP 403)'
  );

  // -------------------------------------------------------------------------
  // 3. Configure Bank Accounts & Business Hierarchy Parties
  // -------------------------------------------------------------------------
  console.log('\n3. Configuring Bank Accounts & Hierarchy Parties');
  // Trigger Chart of Accounts seeding via real /accounting/groups endpoint before creating Bank Accounts
  await Promise.all([
    api('GET', '/accounting/groups', { token: mfgToken }),
    api('GET', '/accounting/groups', { token: distToken }),
    api('GET', '/accounting/groups', { token: dlrToken })
  ]);

  const [mfgBankRes, distBankRes, dlrBankRes] = await Promise.all([
    api('POST', '/banking/accounts', {
      token: mfgToken,
      body: {
        accountName: 'Demo Mfg HDFC Current',
        bankName: 'HDFC Bank',
        accountNumber: '111100009991',
        ifscCode: 'HDFC0001111',
        openingBalance: 100000,
        openingBalanceType: 'DR'
      }
    }),
    api('POST', '/banking/accounts', {
      token: distToken,
      body: {
        accountName: 'Demo Dist ICICI Current',
        bankName: 'ICICI Bank',
        accountNumber: '222200009992',
        ifscCode: 'ICIC0002222',
        openingBalance: 75000,
        openingBalanceType: 'DR'
      }
    }),
    api('POST', '/banking/accounts', {
      token: dlrToken,
      body: {
        accountName: 'Demo Dealer SBI Current',
        bankName: 'State Bank of India',
        accountNumber: '333300009993',
        ifscCode: 'SBIN0003333',
        openingBalance: 50000,
        openingBalanceType: 'DR'
      }
    })
  ]);
  assert(
    mfgBankRes.status === 201 && distBankRes.status === 201 && dlrBankRes.status === 201,
    'Configured Bank Accounts for Manufacturer (₹1,00,000), Distributor (₹75,000), Dealer (₹50,000)'
  );

  // Parties
  const mfgDistPartyRes = await api('POST', '/parties', {
    token: mfgToken,
    body: {
      name: 'Demo Metro Paint Distributors',
      partyType: 'DISTRIBUTOR',
      gstin: '27AAACD2222B1Z5',
      stateCode: '27',
      phone: '9890000002',
      email: 'demo.dist@painterp.demo',
      creditLimit: 500000
    }
  });
  const distMfgPartyRes = await api('POST', '/parties', {
    token: distToken,
    body: {
      name: 'Demo Apex Coatings Pvt Ltd',
      partyType: 'SUPPLIER',
      gstin: '27AAACD1111A1Z5',
      stateCode: '27',
      phone: '9890000001',
      email: 'demo.mfg@painterp.demo'
    }
  });
  const distDlrPartyRes = await api('POST', '/parties', {
    token: distToken,
    body: {
      name: 'Demo Gujarat Paint Mart',
      partyType: 'DEALER',
      gstin: '24AAACD3333C1Z5',
      stateCode: '24',
      phone: '9890000003',
      email: 'demo.dlr@painterp.demo',
      creditLimit: 200000
    }
  });
  const dlrDistPartyRes = await api('POST', '/parties', {
    token: dlrToken,
    body: {
      name: 'Demo Metro Paint Distributors',
      partyType: 'SUPPLIER',
      gstin: '27AAACD2222B1Z5',
      stateCode: '27',
      phone: '9890000002',
      email: 'demo.dist@painterp.demo'
    }
  });
  const dlrCustPartyRes = await api('POST', '/parties', {
    token: dlrToken,
    body: {
      name: 'Demo Retail Contractor',
      partyType: 'CUSTOMER',
      stateCode: '24',
      phone: '9890000099',
      email: 'demo.customer@painterp.demo',
      creditLimit: 50000
    }
  });

  const mfgDistParty = mfgDistPartyRes.data?.data;
  const distMfgParty = distMfgPartyRes.data?.data;
  const distDlrParty = distDlrPartyRes.data?.data;
  const dlrDistParty = dlrDistPartyRes.data?.data;
  const dlrCustParty = dlrCustPartyRes.data?.data;

  assert(
    Boolean(mfgDistParty?._id && distMfgParty?._id && distDlrParty?._id && dlrDistParty?._id && dlrCustParty?._id),
    'Configured complete hierarchy Parties (Mfg->Dist, Dist->Mfg/Dealer, Dealer->Dist/Customer)'
  );

  // Cross-tenant party isolation check
  const crossPartyRes = await api('GET', `/parties/${dlrCustParty._id}`, { token: mfgToken });
  assert(crossPartyRes.status === 404 || crossPartyRes.status === 403, 'Cross-tenant Party access strictly blocked');

  // -------------------------------------------------------------------------
  // 4. Products & Opening Stock (Manufacturer)
  // -------------------------------------------------------------------------
  console.log('\n4. Creating Paint Products & Opening Batch Stock');
  const prodBody = {
    name: 'Demo Apex Weatherproof Exterior',
    brand: 'Demo Apex',
    category: 'EXTERIOR_EMULSION',
    finish: 'SATIN',
    hsnCode: '3209',
    gstRate: 18,
    packSizes: [{ size: '20L', mrp: 3000, retailPrice: 2600, dealerPrice: 2000 }]
  };

  const [mfgProdRes, distProdRes, dlrProdRes] = await Promise.all([
    api('POST', '/products', { token: mfgToken, body: prodBody }),
    api('POST', '/products', { token: distToken, body: prodBody }),
    api('POST', '/products', { token: dlrToken, body: prodBody })
  ]);
  const mfgProd = mfgProdRes.data?.data;
  const distProd = distProdRes.data?.data;
  const dlrProd = dlrProdRes.data?.data;
  assert(Boolean(mfgProd?._id && distProd?._id && dlrProd?._id), 'Created paint product across Mfg, Dist & Dealer catalogs');

  const mfgBatchRes = await api('POST', '/inventory', {
    token: mfgToken,
    body: {
      productId: mfgProd._id,
      packSize: '20L',
      batchNumber: 'DEMO-BATCH-01',
      shadeCode: 'BASE-W',
      shadeName: 'Base White',
      quantity: 100,
      purchasePrice: 1400,
      mrp: 3000
    }
  });
  assert(mfgBatchRes.status === 201 && mfgBatchRes.data?.data?.availableQuantity === 100, 'Added Manufacturer opening batch stock (100 units)');

  // -------------------------------------------------------------------------
  // 5. Tier 1: Manufacturer -> Distributor (Intra-State 18% CGST+SGST, Partial Paid + Credit)
  // -------------------------------------------------------------------------
  console.log('\n5. Tier 1 Flow: Manufacturer -> Distributor (GST Invoice + Distributor Purchase + Payment)');
  const inv1Res = await api('POST', '/invoices', {
    token: mfgToken,
    body: {
      partyId: mfgDistParty._id,
      items: [{ productId: mfgProd._id, packSize: '20L', quantity: 20, unitPrice: 2000, gstRate: 18 }],
      paidAmount: 20000,
      paymentMode: 'UPI',
      bankAccountId: mfgBankRes.data.data._id,
      notes: 'DEMO Tier 1 Sale: Mfg to Dist'
    }
  });
  const inv1 = inv1Res.data?.data?.invoice || inv1Res.data?.data;
  assert(
    inv1Res.status === 201 && inv1?.grandTotal === 47200 && inv1?.totalCgst === 3600 && inv1?.totalSgst === 3600 && inv1?.dueAmount === 27200,
    `Mfg Invoice ${inv1?.invoiceNumber}: ₹47,200 (CGST ₹3,600 + SGST ₹3,600), Paid ₹20,000, Due ₹27,200`
  );
  reportData.invoices.push({
    tier: 'Mfg -> Dist',
    invoiceNumber: inv1?.invoiceNumber,
    taxable: inv1?.totalTaxableAmount,
    cgst: inv1?.totalCgst,
    sgst: inv1?.totalSgst,
    igst: inv1?.totalIgst,
    grandTotal: inv1?.grandTotal,
    paid: inv1?.paidAmount,
    due: inv1?.dueAmount
  });

  // Verify Invoice PDF download
  const inv1PdfRes = await api('GET', `/invoices/${inv1._id}/pdf`, { token: mfgToken });
  assert(inv1PdfRes.status === 200 && inv1PdfRes.isPdf && inv1PdfRes.byteLength > 1000, `Mfg Invoice PDF downloaded (${inv1PdfRes.byteLength} bytes)`);

  // Check Mfg stock after sale (100 -> 80)
  const mfgInvAfter1 = await api('GET', '/inventory', { token: mfgToken });
  const mfgAvail1 = mfgInvAfter1.data?.data?.[0]?.availableQuantity;
  assert(mfgAvail1 === 80, `Manufacturer stock deducted 100 -> ${mfgAvail1}`);

  // Distributor records GST Purchase Entry (20 units)
  const pur1Res = await api('POST', '/purchases', {
    token: distToken,
    body: {
      supplierId: distMfgParty._id,
      supplierInvoiceNumber: inv1.invoiceNumber,
      items: [{
        productId: distProd._id,
        packSize: '20L',
        batchNumber: 'DEMO-BATCH-01',
        quantity: 20,
        unitPrice: 2000,
        gstRate: 18
      }],
      paidAmount: 20000,
      paymentMode: 'UPI',
      bankAccountId: distBankRes.data.data._id,
      notes: 'DEMO Tier 1 Purchase from Mfg'
    }
  });
  const pur1 = pur1Res.data?.data?.purchase || pur1Res.data?.data;
  assert(pur1Res.status === 201 && pur1?.grandTotal === 47200, `Distributor Purchase ${pur1?.purchaseNumber}: ₹47,200 (Paid ₹20,000, Payable ₹27,200)`);
  reportData.purchases.push({ tier: 'Dist Purchase', purchaseNumber: pur1?.purchaseNumber, grandTotal: pur1?.grandTotal, paid: pur1?.paidAmount, due: pur1?.dueAmount });

  // -------------------------------------------------------------------------
  // 6. Tier 2: Distributor -> Dealer (Inter-State 18% IGST, Credit Sale)
  // -------------------------------------------------------------------------
  console.log('\n6. Tier 2 Flow: Distributor -> Dealer (Inter-State IGST + Dealer Purchase)');
  const inv2Res = await api('POST', '/invoices', {
    token: distToken,
    body: {
      partyId: distDlrParty._id,
      items: [{ productId: distProd._id, packSize: '20L', quantity: 10, unitPrice: 2200, gstRate: 18 }],
      paidAmount: 0,
      paymentMode: 'CREDIT',
      notes: 'DEMO Tier 2 Sale: Dist to Dealer (Inter-state IGST)'
    }
  });
  const inv2 = inv2Res.data?.data?.invoice || inv2Res.data?.data;
  assert(
    inv2Res.status === 201 && inv2?.grandTotal === 25960 && inv2?.totalIgst === 3960 && inv2?.dueAmount === 25960,
    `Dist Invoice ${inv2?.invoiceNumber}: ₹25,960 (IGST ₹3,960), Credit Due ₹25,960`
  );
  reportData.invoices.push({
    tier: 'Dist -> Dealer (IGST)',
    invoiceNumber: inv2?.invoiceNumber,
    taxable: inv2?.totalTaxableAmount,
    cgst: inv2?.totalCgst,
    sgst: inv2?.totalSgst,
    igst: inv2?.totalIgst,
    grandTotal: inv2?.grandTotal,
    paid: inv2?.paidAmount,
    due: inv2?.dueAmount
  });

  // Dealer records GST Purchase Entry (10 units)
  const pur2Res = await api('POST', '/purchases', {
    token: dlrToken,
    body: {
      supplierId: dlrDistParty._id,
      supplierInvoiceNumber: inv2.invoiceNumber,
      supplierStateCodeOverride: '27',
      items: [{
        productId: dlrProd._id,
        packSize: '20L',
        batchNumber: 'DEMO-BATCH-01',
        quantity: 10,
        unitPrice: 2200,
        gstRate: 18
      }],
      paidAmount: 0,
      paymentMode: 'CREDIT',
      notes: 'DEMO Tier 2 Purchase from Dist'
    }
  });
  const pur2 = pur2Res.data?.data?.purchase || pur2Res.data?.data;
  const pur2Igst = pur2?.totalIgst ?? pur2?.totalGst ?? pur2?.items?.[0]?.igstAmount ?? 0;
  assert(pur2Res.status === 201 && pur2?.grandTotal === 25960 && pur2Igst === 3960, `Dealer Purchase ${pur2?.purchaseNumber}: ₹25,960 (Input IGST ₹${pur2Igst})`);
  reportData.purchases.push({ tier: 'Dealer Purchase', purchaseNumber: pur2?.purchaseNumber, grandTotal: pur2?.grandTotal, paid: pur2?.paidAmount, due: pur2?.dueAmount });

  // -------------------------------------------------------------------------
  // 7. Tier 3: Dealer -> Customer (Intra-State 18% GST, Cash + Credit)
  // -------------------------------------------------------------------------
  console.log('\n7. Tier 3 Flow: Dealer -> Customer (Retail Billing + Payment Receipt)');
  const inv3Res = await api('POST', '/invoices', {
    token: dlrToken,
    body: {
      partyId: dlrCustParty._id,
      items: [{ productId: dlrProd._id, packSize: '20L', quantity: 4, unitPrice: 2600, gstRate: 18 }],
      paidAmount: 5000,
      paymentMode: 'CASH',
      notes: 'DEMO Tier 3 Retail Sale: Dealer to Customer'
    }
  });
  const inv3 = inv3Res.data?.data?.invoice || inv3Res.data?.data;
  assert(
    inv3Res.status === 201 && inv3?.grandTotal === 12272 && inv3?.totalCgst === 936 && inv3?.totalSgst === 936 && inv3?.dueAmount === 7272,
    `Dealer Invoice ${inv3?.invoiceNumber}: ₹12,272 (CGST ₹936 + SGST ₹936), Cash Paid ₹5,000, Due ₹7,272`
  );
  reportData.invoices.push({
    tier: 'Dealer -> Customer',
    invoiceNumber: inv3?.invoiceNumber,
    taxable: inv3?.totalTaxableAmount,
    cgst: inv3?.totalCgst,
    sgst: inv3?.totalSgst,
    igst: inv3?.totalIgst,
    grandTotal: inv3?.grandTotal,
    paid: inv3?.paidAmount,
    due: inv3?.dueAmount
  });

  // Payment Receipt from Customer (₹4,000 UPI)
  const recCustRes = await api('POST', '/payments', {
    token: dlrToken,
    body: {
      partyId: dlrCustParty._id,
      paymentType: 'RECEIPT',
      amount: 4000,
      paymentMode: 'UPI',
      bankAccountId: dlrBankRes.data.data._id,
      referenceNumber: 'UPI-DEMO-CUST-01',
      notes: 'Partial collection from Demo Customer'
    }
  });
  const recCustVch = recCustRes.data?.data?.voucherNumber || recCustRes.data?.data?.payment?.voucherNumber;
  assert(recCustRes.status === 201, `Dealer collected ₹4,000 UPI receipt (${recCustVch})`);
  reportData.payments.push({ actor: 'Dealer (Receipt)', voucher: recCustVch, amount: 4000, mode: 'UPI' });

  // Payment Voucher: Distributor pays ₹10,000 NEFT to Mfg + Mfg receives ₹10,000
  const payMfgRes = await api('POST', '/payments', {
    token: distToken,
    body: {
      partyId: distMfgParty._id,
      paymentType: 'PAYMENT',
      amount: 10000,
      paymentMode: 'NEFT',
      bankAccountId: distBankRes.data.data._id,
      referenceNumber: 'NEFT-DEMO-DIST-01',
      notes: 'Installment paid to Demo Manufacturer'
    }
  });
  const recDistRes = await api('POST', '/payments', {
    token: mfgToken,
    body: {
      partyId: mfgDistParty._id,
      paymentType: 'RECEIPT',
      amount: 10000,
      paymentMode: 'NEFT',
      bankAccountId: mfgBankRes.data.data._id,
      referenceNumber: 'NEFT-DEMO-DIST-01',
      notes: 'Installment received from Demo Distributor'
    }
  });
  const payMfgVch = payMfgRes.data?.data?.voucherNumber || payMfgRes.data?.data?.payment?.voucherNumber;
  const recDistVch = recDistRes.data?.data?.voucherNumber || recDistRes.data?.data?.payment?.voucherNumber;
  assert(payMfgRes.status === 201 && recDistRes.status === 201, `Distributor Payment Voucher (${payMfgVch}) & Manufacturer Receipt (${recDistVch}) ₹10,000 NEFT recorded`);
  reportData.payments.push({ actor: 'Distributor (Payment)', voucher: payMfgVch, amount: 10000, mode: 'NEFT' });
  reportData.payments.push({ actor: 'Manufacturer (Receipt)', voucher: recDistVch, amount: 10000, mode: 'NEFT' });

  // -------------------------------------------------------------------------
  // 8. Sales Return, Purchase Return & Manual Journal Entry
  // -------------------------------------------------------------------------
  console.log('\n8. Testing Sales Return, Purchase Return & Manual Journal Entry');
  // Sales Return: Customer returns 1 unit to Dealer (₹3,068)
  const srRes = await api('POST', '/sales/returns', {
    token: dlrToken,
    body: {
      invoiceId: inv3._id,
      partyId: dlrCustParty._id,
      items: [{ productId: dlrProd._id, packSize: '20L', quantity: 1 }],
      reason: 'Customer returned excess 1 bucket'
    }
  });
  const sr = srRes.data?.data?.salesReturn || srRes.data?.data;
  if (sr?._id && sr.goodsStatus !== 'ACCEPTED') {
    await api('POST', `/sales/returns/${sr._id}/accept-goods`, { token: dlrToken });
  }
  assert(srRes.status === 201, `Dealer Sales Return ${sr?.returnNumber || sr?._id} (1 unit, ₹${sr?.grandTotal || 3068}) processed`, JSON.stringify(srRes.data));
  reportData.returns.push({ type: 'Sales Return (Credit Note)', number: sr?.returnNumber, amount: sr?.grandTotal });

  // Purchase Return: Dealer returns 2 units to Distributor (₹5,192)
  const prRes = await api('POST', '/purchases/lifecycle/returns', {
    token: dlrToken,
    body: {
      purchaseId: pur2._id,
      supplierId: dlrDistParty._id,
      items: [{ productId: dlrProd._id, packSize: '20L', quantity: 2, batchNumber: 'DEMO-BATCH-01' }],
      reason: 'Dealer returned 2 damaged-seal buckets'
    }
  });
  const pr = prRes.data?.data?.purchaseReturn || prRes.data?.data;
  assert(prRes.status === 201, `Dealer Purchase Return ${pr?.returnNumber || pr?._id} (2 units, ₹${pr?.grandTotal || 5192}) processed`, JSON.stringify(prRes.data));
  reportData.returns.push({ type: 'Purchase Return (Debit Note)', number: pr?.returnNumber, amount: pr?.grandTotal });

  // Manual Journal Voucher on Manufacturer (₹1,500 Bank Charges -> Office/Bank)
  const mfgLedgersRes = await api('GET', '/accounting/ledgers', { token: mfgToken });
  const mfgLedgers = mfgLedgersRes.data?.data || [];
  const mfgBankLed = mfgLedgers.find((l) => l.groupId?.name === 'Bank Accounts');
  const mfgExpLed = mfgLedgers.find((l) => l.groupId?.name === 'Indirect Expenses');
  const jrnRes = await api('POST', '/accounting/vouchers', {
    token: mfgToken,
    body: {
      voucherType: 'JOURNAL',
      referenceNumber: 'JRN-DEMO-01',
      narration: 'Demo Bank Service Charges Adjustment',
      entries: [
        { ledgerId: mfgExpLed._id, entryType: 'DR', amount: 1500, narration: 'Bank charges' },
        { ledgerId: mfgBankLed._id, entryType: 'CR', amount: 1500, narration: 'Deducted from bank' }
      ]
    }
  });
  assert(jrnRes.status === 201, `Manufacturer Manual Journal Voucher ${jrnRes.data?.data?.voucher?.voucherNumber || ''} (₹1,500) posted`);

  // -------------------------------------------------------------------------
  // 9. Verify Stock, Ledgers & Financial Statements (All 3 Tenants)
  // -------------------------------------------------------------------------
  console.log('\n9. Verifying Stock, Ledgers, Day Book, Trial Balance, P&L & Balance Sheet');
  const [dlrInvAfter, distInvAfter] = await Promise.all([
    api('GET', '/inventory', { token: dlrToken }),
    api('GET', '/inventory', { token: distToken })
  ]);
  const distAvail = distInvAfter.data?.data?.[0]?.availableQuantity;
  const dlrAvail = dlrInvAfter.data?.data?.[0]?.availableQuantity;
  assert(distAvail === 10, `Distributor final stock = ${distAvail} (20 purchased - 10 sold)`);
  assert(dlrAvail === 5, `Dealer final stock = ${dlrAvail} (10 purchased - 4 sold + 1 sales return - 2 purchase return)`);

  for (const [role, token] of [['MANUFACTURER', mfgToken], ['DISTRIBUTOR', distToken], ['DEALER', dlrToken]]) {
    const [tbRes, plRes, bsRes, dbRes, ledRes] = await Promise.all([
      api('GET', '/accounting/trial-balance', { token }),
      api('GET', '/accounting/profit-loss', { token }),
      api('GET', '/accounting/balance-sheet', { token }),
      api('GET', '/accounting/day-book', { token }),
      api('GET', '/ledger', { token })
    ]);

    const tb = tbRes.data?.data || {};
    const dr = round2(tb.grandTotalDebit ?? tb.totalDebit ?? 0);
    const cr = round2(tb.grandTotalCredit ?? tb.totalCredit ?? 0);
    const diff = round2(dr - cr);

    assert(tbRes.status === 200 && dr > 0 && diff === 0, `${role} Trial Balance balanced: DR=₹${dr}, CR=₹${cr}, Diff=₹${diff}`);
    assert(plRes.status === 200 && bsRes.status === 200 && dbRes.status === 200, `${role} P&L, Balance Sheet & Day Book generated cleanly`);

    reportData.financials[role] = {
      trialBalance: { dr, cr, diff },
      profitLoss: plRes.data?.data,
      balanceSheet: bsRes.data?.data,
      dayBookCount: (dbRes.data?.data?.vouchers || dbRes.data?.data || []).length
    };
    const ledPayload = ledRes.data?.data;
    const ledList = Array.isArray(ledPayload)
      ? ledPayload
      : ledPayload?.ledger || ledPayload?.ledgerList || ledPayload?.parties || [];
    reportData.ledgers[role] = ledList.map((p) => ({
      name: p.name || p.partyName,
      partyType: p.partyType,
      balance: p.outstandingBalance ?? p.currentBalance ?? p.closingBalance ?? 0,
      balanceType: p.balanceType
    }));
  }

  // -------------------------------------------------------------------------
  // 10. Real Company Isolation Verification
  // -------------------------------------------------------------------------
  console.log('\n10. Real Company (Nature Tree Paints) Zero-Mutation Verification');
  reportData.realCompanyAfter = await getRealCompanySnapshot(db);
  const b = reportData.realCompanyBefore;
  const a = reportData.realCompanyAfter;
  assert(
    b.invoices === a.invoices &&
      b.payments === a.payments &&
      b.products === a.products &&
      b.vouchers === a.vouchers &&
      b.tbDr === a.tbDr &&
      b.tbCr === a.tbCr,
    'Nature Tree Paints real production data 100% untouched (0 mutations)'
  );

  console.log('\n=== SUMMARY DATA ===');
  console.log(JSON.stringify(reportData, null, 2));

  await mongoose.disconnect();
  console.log('\n===========================================================================');
  console.log(`  RESULT: ${passed} passed, ${failed} failed`);
  console.log('===========================================================================\n');
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('DEMO E2E Test crashed:', err);
  process.exit(1);
});
