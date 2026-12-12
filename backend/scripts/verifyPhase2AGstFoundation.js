import http from 'node:http';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Seller } from '../src/models/Seller.js';
import { Party } from '../src/models/Party.js';
import { Invoice } from '../src/models/Invoice.js';
import { Purchase } from '../src/models/Purchase.js';
import { GSTRegistration } from '../src/models/GSTRegistration.js';
import { GSTReturn } from '../src/models/GSTReturn.js';
import { GSTFiling } from '../src/models/GSTFiling.js';
import { GSTChallan } from '../src/models/GSTChallan.js';
import { GSTPayment } from '../src/models/GSTPayment.js';
import { GSTTransaction } from '../src/models/GSTTransaction.js';
import { GSPProviderConfig } from '../src/models/GSPProviderConfig.js';
import { GSTAuditLog } from '../src/models/GSTAuditLog.js';
import {
  computePurchaseItcTotals,
  validateGstr1Data,
  validateSellerGstProfile
} from '../src/services/gstValidationService.js';
import { PERMISSIONS, USER_ROLES } from '../src/constants/roles.js';

let passed = 0;
let failed = 0;

function assert(cond, label, details = '') {
  if (cond) {
    console.log(`  [PASS] ${label}`);
    passed += 1;
  } else {
    console.error(`  [FAIL] ${label}${details ? ` — ${details}` : ''}`);
    failed += 1;
  }
}

const signToken = (user) =>
  jwt.sign(
    {
      userId: user._id.toString(),
      role: user.role,
      sellerId: user.sellerId ? user.sellerId.toString() : null
    },
    ENV.JWT_SECRET,
    { expiresIn: '1h' }
  );

async function httpRequest(baseUrl, method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, data: json };
}

async function runUnitTests() {
  console.log('\n--- 1. GST Validation Unit Tests ---');

  const missingGstin = validateSellerGstProfile({ stateCode: '27' });
  assert(!missingGstin.isValid, 'Fails closed when Seller GSTIN is missing');
  assert(
    missingGstin.gstin === '' && missingGstin.errors.some((e) => e.code === 'MISSING_SELLER_GSTIN'),
    'Does not fall back to dummy GSTIN 27AAAAA0000A1Z5'
  );

  const mismatchState = validateSellerGstProfile({ gstin: '27AABCN1234A1Z5', stateCode: '23' });
  assert(
    !mismatchState.isValid && mismatchState.errors.some((e) => e.code === 'GSTIN_STATE_MISMATCH'),
    'Rejects Seller stateCode mismatch with GSTIN prefix'
  );

  const validSeller = { gstin: '27AABCN1234A1Z5', stateCode: '27' };
  const invoices = [
    {
      invoiceNumber: 'INV-002',
      invoiceDate: new Date('2026-12-05'),
      grandTotal: 300000,
      totalTaxableAmount: 254237.29,
      totalCgst: 0,
      totalSgst: 0,
      totalIgst: 45762.71,
      partyId: { stateCode: '23', name: 'MP Unregistered' },
      items: [
        {
          productName: 'Exterior Emulsion',
          hsnCode: '3209',
          quantity: 100,
          taxableAmount: 254237.29,
          igstAmount: 45762.71,
          totalAmount: 300000
        }
      ]
    },
    {
      invoiceNumber: 'INV-001',
      invoiceDate: new Date('2026-12-01'),
      grandTotal: 11800,
      totalTaxableAmount: 10000,
      totalCgst: 900,
      totalSgst: 900,
      totalIgst: 0,
      partyId: { gstin: '27AABCP9999K1Z2', stateCode: '27', name: 'MH Dealer' },
      items: [
        {
          productName: 'Primer',
          hsnCode: '3208',
          quantity: 20,
          taxableAmount: 10000,
          cgstAmount: 900,
          sgstAmount: 900,
          totalAmount: 11800
        }
      ]
    }
  ];

  const gstr1 = validateGstr1Data({ seller: validSeller, invoices, salesReturns: [] });
  assert(gstr1.isValid, 'Valid B2B + B2CL invoices pass GSTR-1 validation');
  assert(gstr1.b2b.length === 1 && gstr1.b2cl.length === 1 && gstr1.b2cs.length === 0, 'Classifies B2B and B2CL (>2.5L inter-state) accurately');
  assert(
    gstr1.docSummary.invoices.from === 'INV-001' && gstr1.docSummary.invoices.to === 'INV-002',
    'Sorts docSummary invoice range chronologically (INV-001 -> INV-002)'
  );

  const badHsnAndTax = validateGstr1Data({
    seller: validSeller,
    invoices: [
      {
        invoiceNumber: 'INV-BAD',
        invoiceDate: new Date('2026-12-02'),
        grandTotal: 1180,
        totalTaxableAmount: 1000,
        totalCgst: 90,
        totalSgst: 90,
        totalIgst: 0,
        partyId: { stateCode: '23', name: 'Interstate Error' },
        items: [{ productName: 'Paint', hsnCode: '', quantity: 1, taxableAmount: 1000, totalAmount: 1180 }]
      }
    ]
  });
  assert(
    !badHsnAndTax.isValid &&
      badHsnAndTax.errors.some((e) => e.code === 'INTERSTATE_CGST_SGST_INVALID') &&
      badHsnAndTax.errors.some((e) => e.code === 'INVALID_OR_MISSING_HSN'),
    'Rejects inter-state CGST/SGST mismatch and missing HSN instead of defaulting'
  );

  const itc = computePurchaseItcTotals([
    {
      purchaseNumber: 'PUR-1',
      subTotal: 10000,
      taxTotal: 1800,
      items: [
        { taxableAmount: 6000, cgstAmount: 540, sgstAmount: 540, igstAmount: 0 },
        { taxableAmount: 4000, cgstAmount: 360, sgstAmount: 360, igstAmount: 0 }
      ]
    }
  ]);
  assert(
    itc.taxable === 10000 && itc.cgst === 900 && itc.sgst === 900 && itc.igst === 0,
    'Computes Purchase ITC accurately from Purchase.items[] schema'
  );
}

async function runIntegrationTests() {
  console.log('\n--- 2. MongoDB Models, Tenant Isolation, RBAC & HTTP Tests ---');

  await mongoose.connect(ENV.MONGODB_URI);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const createdIds = {
    sellers: [],
    users: [],
    parties: [],
    invoices: [],
    purchases: []
  };

  try {
    // Create Tenant A (Valid GSTIN), Tenant B (Other tenant), Tenant C (Missing GSTIN)
    const sellerA = await Seller.create({
      businessName: 'Phase2A Valid Dealer',
      sellerType: 'DEALER',
      gstin: '27AABCP1111A1Z5',
      stateCode: '27',
      stateName: 'Maharashtra',
      address: { street: 'MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      status: 'ACTIVE'
    });
    const sellerB = await Seller.create({
      businessName: 'Phase2A Other Tenant',
      sellerType: 'DEALER',
      gstin: '23AABCP2222B1Z5',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      address: { street: 'MP Nagar', city: 'Bhopal', state: 'Madhya Pradesh', pincode: '462001' },
      status: 'ACTIVE'
    });
    const sellerNoGstin = await Seller.create({
      businessName: 'Phase2A No GSTIN Dealer',
      sellerType: 'DEALER',
      gstin: '',
      stateCode: '27',
      stateName: 'Maharashtra',
      status: 'ACTIVE'
    });
    createdIds.sellers.push(sellerA._id, sellerB._id, sellerNoGstin._id);

    const ts = Date.now();
    const ownerA = await User.create({
      name: 'Owner A',
      email: `p2a.ownerA.${ts}@test.local`,
      passwordHash: 'TestHash123!',
      role: USER_ROLES.DEALER,
      sellerId: sellerA._id,
      status: 'ACTIVE'
    });
    const staffNoPerm = await User.create({
      name: 'Staff No Perm',
      email: `p2a.staff0.${ts}@test.local`,
      passwordHash: 'TestHash123!',
      role: USER_ROLES.STAFF,
      sellerId: sellerA._id,
      permissions: [PERMISSIONS.BILLING_VIEW],
      status: 'ACTIVE'
    });
    const staffGstViewOnly = await User.create({
      name: 'Staff GST View',
      email: `p2a.staff1.${ts}@test.local`,
      passwordHash: 'TestHash123!',
      role: USER_ROLES.ACCOUNTS_STAFF,
      sellerId: sellerA._id,
      permissions: [PERMISSIONS.GST_VIEW],
      status: 'ACTIVE'
    });
    const ownerNoGstin = await User.create({
      name: 'Owner No GSTIN',
      email: `p2a.nogstin.${ts}@test.local`,
      passwordHash: 'TestHash123!',
      role: USER_ROLES.DEALER,
      sellerId: sellerNoGstin._id,
      status: 'ACTIVE'
    });
    createdIds.users.push(ownerA._id, staffNoPerm._id, staffGstViewOnly._id, ownerNoGstin._id);

    // Verify 8 GST Models + Tenant Isolation + Audit Immutability
    await GSTRegistration.syncIndexes();
    await GSTFiling.syncIndexes();
    const regA = await GSTRegistration.create({
      sellerId: sellerA._id,
      gstin: sellerA.gstin,
      legalName: sellerA.businessName,
      stateCode: '27',
      stateName: 'Maharashtra',
      verifiedBy: ownerA._id
    });
    assert(Boolean(regA._id), 'GSTRegistration model creates record for Tenant A');

    let dupRegBlocked = false;
    try {
      await GSTRegistration.create({
        sellerId: sellerA._id,
        gstin: sellerA.gstin,
        legalName: sellerA.businessName,
        stateCode: '27'
      });
    } catch {
      dupRegBlocked = true;
    }
    assert(dupRegBlocked, 'GSTRegistration enforces unique { sellerId, gstin }');

    const retA = await GSTReturn.create({
      sellerId: sellerA._id,
      gstin: sellerA.gstin,
      returnType: 'GSTR1',
      returnPeriod: '122026',
      financialYear: '2026-27',
      periodFrom: new Date('2026-12-01'),
      periodTo: new Date('2026-12-31')
    });
    const filingA = await GSTFiling.create({
      sellerId: sellerA._id,
      gstin: sellerA.gstin,
      gstReturnId: retA._id,
      returnType: 'GSTR1',
      returnPeriod: '122026',
      idempotencyKey: `idem-filing-${ts}`,
      gspProvider: 'MOCK',
      authorizedBy: ownerA._id,
      authorizedAt: new Date()
    });
    const challanA = await GSTChallan.create({
      sellerId: sellerA._id,
      gstin: sellerA.gstin,
      gstReturnId: retA._id,
      returnPeriod: '122026',
      totalAmount: 1800,
      idempotencyKey: `idem-challan-${ts}`,
      createdBy: ownerA._id
    });
    const paymentA = await GSTPayment.create({
      sellerId: sellerA._id,
      gstin: sellerA.gstin,
      challanId: challanA._id,
      cpin: `CPIN${ts}`.slice(0, 14),
      paymentMode: 'UPI',
      amount: 1800,
      idempotencyKey: `idem-pay-${ts}`,
      initiatedBy: ownerA._id
    });
    const txA = await GSTTransaction.create({
      sellerId: sellerA._id,
      gstin: sellerA.gstin,
      transactionType: 'OUTWARD_B2B',
      sourceModel: 'Invoice',
      sourceId: new mongoose.Types.ObjectId(),
      documentNumber: 'INV-T1',
      documentDate: new Date(),
      placeOfSupply: '27',
      returnPeriod: '122026',
      taxableValue: 1000,
      cgst: 90,
      sgst: 90,
      totalValue: 1180
    });
    const gspCfg = await GSPProviderConfig.create({
      providerCode: 'MOCK',
      displayName: 'Mock GSP Adapter',
      environment: 'MOCK',
      isActive: true
    }).catch(async () => GSPProviderConfig.findOne({ providerCode: 'MOCK' }));
    const auditA = await GSTAuditLog.create({
      sellerId: sellerA._id,
      gstin: sellerA.gstin,
      userId: ownerA._id,
      userRole: ownerA.role,
      action: 'RETURN_PREPARED',
      entityType: 'GSTReturn',
      entityId: retA._id.toString()
    });
    assert(
      Boolean(filingA._id && challanA._id && paymentA._id && txA._id && gspCfg?._id && auditA._id),
      'All 8 GST models instantiate and persist cleanly'
    );

    const immutabilityChecks = [
      () => GSTAuditLog.updateOne({ _id: auditA._id }, { $set: { status: 'FAILURE' } }),
      () => GSTAuditLog.replaceOne({ _id: auditA._id }, { ...auditA.toObject(), status: 'FAILURE' }),
      () => GSTAuditLog.findOneAndReplace({ _id: auditA._id }, { ...auditA.toObject(), status: 'FAILURE' }),
      () => GSTAuditLog.bulkWrite([{ updateOne: { filter: { _id: auditA._id }, update: { $set: { status: 'FAILURE' } } } }]),
      () => GSTAuditLog.deleteOne({ _id: auditA._id }),
      async () => {
        auditA.status = 'FAILURE';
        return auditA.save();
      }
    ];
    let blockedMutations = 0;
    for (const runMutation of immutabilityChecks) {
      try {
        await runMutation();
      } catch {
        blockedMutations += 1;
      }
    }
    assert(
      blockedMutations === immutabilityChecks.length,
      `GSTAuditLog blocks all mutation paths (updateOne, replaceOne, findOneAndReplace, bulkWrite, deleteOne, save)`
    );

    // Create Parties, Invoices & Purchases for Tenant A and Tenant B
    const partyA = await Party.create({
      sellerId: sellerA._id,
      name: 'Customer A',
      partyType: 'CUSTOMER',
      gstin: '27AABCC1111C1Z5',
      stateCode: '27',
      stateName: 'Maharashtra',
      address: { street: 'FC Road', city: 'Pune', state: 'Maharashtra', pincode: '411004' }
    });
    const partyB = await Party.create({
      sellerId: sellerB._id,
      name: 'Customer B',
      partyType: 'CUSTOMER',
      gstin: '23AABCC2222D1Z5',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      address: { street: 'Arera', city: 'Bhopal', state: 'Madhya Pradesh', pincode: '462016' }
    });
    createdIds.parties.push(partyA._id, partyB._id);

    const invA = await Invoice.create({
      sellerId: sellerA._id,
      partyId: partyA._id,
      buyerDetails: {
        name: 'Customer A',
        gstin: partyA.gstin,
        stateCode: '27',
        stateName: 'Maharashtra'
      },
      placeOfSupply: '27-Maharashtra',
      invoiceNumber: `P2A-A-${ts}`,
      invoiceDate: new Date('2026-12-05'),
      items: [
        {
          productId: new mongoose.Types.ObjectId(),
          productName: 'Apex Paint',
          packSize: '20L',
          hsnCode: '3209',
          quantity: 1,
          unitPrice: 1000,
          taxableAmount: 1000,
          gstRate: 18,
          cgstAmount: 90,
          sgstAmount: 90,
          igstAmount: 0,
          totalAmount: 1180
        }
      ],
      totalTaxableAmount: 1000,
      totalCgst: 90,
      totalSgst: 90,
      totalIgst: 0,
      grandTotal: 1180,
      dueAmount: 1180,
      status: 'ACTIVE'
    });
    const invB = await Invoice.create({
      sellerId: sellerB._id,
      partyId: partyB._id,
      buyerDetails: {
        name: 'Customer B',
        gstin: partyB.gstin,
        stateCode: '23',
        stateName: 'Madhya Pradesh'
      },
      placeOfSupply: '23-Madhya Pradesh',
      invoiceNumber: `P2A-B-${ts}`,
      invoiceDate: new Date('2026-12-05'),
      items: [
        {
          productId: new mongoose.Types.ObjectId(),
          productName: 'Secret Tenant B Paint',
          packSize: '10L',
          hsnCode: '3208',
          quantity: 1,
          unitPrice: 5000,
          taxableAmount: 5000,
          gstRate: 18,
          cgstAmount: 450,
          sgstAmount: 450,
          igstAmount: 0,
          totalAmount: 5900
        }
      ],
      totalTaxableAmount: 5000,
      totalCgst: 450,
      totalSgst: 450,
      totalIgst: 0,
      grandTotal: 5900,
      dueAmount: 5900,
      status: 'ACTIVE'
    });
    createdIds.invoices.push(invA._id, invB._id);

    const purA = await Purchase.create({
      sellerId: sellerA._id,
      supplierId: partyA._id,
      supplierName: 'Supplier A',
      purchaseNumber: `PUR-A-${ts}`,
      subTotal: 500,
      taxTotal: 90,
      grandTotal: 590,
      items: [
        {
          productId: new mongoose.Types.ObjectId(),
          productName: 'Resin',
          packSize: '10L',
          batchNumber: 'B1',
          quantity: 1,
          unitPrice: 500,
          taxableAmount: 500,
          gstRate: 18,
          cgstAmount: 45,
          sgstAmount: 45,
          igstAmount: 0,
          totalAmount: 590
        }
      ]
    });
    createdIds.purchases.push(purA._id);

    // HTTP RBAC Tests
    const unauth = await httpRequest(baseUrl, 'GET', '/gst/gstr-1');
    assert(unauth.status === 401, 'Unauthenticated GET /gst/gstr-1 returns 401');

    const tokNoPerm = signToken(staffNoPerm);
    const forbidden1 = await httpRequest(baseUrl, 'GET', '/gst/gstr-1', { token: tokNoPerm });
    assert(forbidden1.status === 403, 'STAFF without GST/accounting permission gets 403 on /gst/gstr-1');

    const tokGstView = signToken(staffGstViewOnly);
    const allowedView = await httpRequest(baseUrl, 'GET', '/gst/gstr-1', { token: tokGstView });
    const deniedExport = await httpRequest(baseUrl, 'GET', '/gst/gstr-1/export-json', { token: tokGstView });
    assert(
      allowedView.status === 200 && deniedExport.status === 403,
      'STAFF with gst:view can view GSTR-1 (200) but cannot export JSON without gst:export (403)'
    );

    // Owner A: Tenant Isolation + Purchase ITC + Export + E-Way
    const tokOwnerA = signToken(ownerA);
    const gstr1A = await httpRequest(baseUrl, 'GET', '/gst/gstr-1', { token: tokOwnerA });
    const hasOnlyA =
      gstr1A.status === 200 &&
      gstr1A.data?.data?.b2b?.some((i) => i.invoiceNumber === invA.invoiceNumber) &&
      !gstr1A.data?.data?.b2b?.some((i) => i.invoiceNumber === invB.invoiceNumber);
    assert(hasOnlyA, 'Tenant A GSTR-1 includes Tenant A invoice and excludes Tenant B invoice');

    const gstr3bA = await httpRequest(baseUrl, 'GET', '/gst/gstr-3b', { token: tokOwnerA });
    assert(
      gstr3bA.status === 200 &&
        gstr3bA.data?.data?.table4_eligibleItc?.cgst === 45 &&
        gstr3bA.data?.data?.table61_taxPayable?.cgst === 45,
      'GSTR-3B computes Purchase ITC (45 CGST) and Net Payable (90 - 45 = 45) from Purchase.items[]'
    );

    const exportA = await httpRequest(baseUrl, 'GET', '/gst/gstr-1/export-json', { token: tokOwnerA });
    assert(
      exportA.status === 200 && exportA.data?.gstin === sellerA.gstin,
      'Authenticated GSTR-1 JSON export returns 200 with real Seller GSTIN'
    );

    const ewayA = await httpRequest(baseUrl, 'POST', '/gst/eway-bill/json', {
      token: tokOwnerA,
      body: { invoiceId: invA._id.toString(), vehicleNumber: 'MH12AB1234' }
    });
    assert(
      ewayA.status === 200 && ewayA.data?.data?.fromGstin === sellerA.gstin,
      'E-Way Bill JSON succeeds with real Seller GSTIN (200)'
    );

    // Cross-tenant E-Way attempt (Owner A tries Tenant B's invoice)
    const crossEway = await httpRequest(baseUrl, 'POST', '/gst/eway-bill/json', {
      token: tokOwnerA,
      body: { invoiceId: invB._id.toString() }
    });
    assert(crossEway.status === 404, 'Cross-tenant E-Way Bill access to Tenant B invoice is rejected (404)');

    // Owner without GSTIN fails safely
    const tokNoGstin = signToken(ownerNoGstin);
    const noGstinExport = await httpRequest(baseUrl, 'GET', '/gst/gstr-1/export-json', { token: tokNoGstin });
    assert(
      noGstinExport.status === 400,
      'GSTR-1 JSON export fails safely (400) when Seller GSTIN is missing (no dummy fallback)'
    );
  } finally {
    await GSTAuditLog.collection.deleteMany({ sellerId: { $in: createdIds.sellers } });
    await GSTPayment.deleteMany({ sellerId: { $in: createdIds.sellers } });
    await GSTChallan.deleteMany({ sellerId: { $in: createdIds.sellers } });
    await GSTFiling.deleteMany({ sellerId: { $in: createdIds.sellers } });
    await GSTReturn.deleteMany({ sellerId: { $in: createdIds.sellers } });
    await GSTTransaction.deleteMany({ sellerId: { $in: createdIds.sellers } });
    await GSTRegistration.deleteMany({ sellerId: { $in: createdIds.sellers } });
    await Invoice.deleteMany({ _id: { $in: createdIds.invoices } });
    await Purchase.deleteMany({ _id: { $in: createdIds.purchases } });
    await Party.deleteMany({ _id: { $in: createdIds.parties } });
    await User.deleteMany({ _id: { $in: createdIds.users } });
    await Seller.deleteMany({ _id: { $in: createdIds.sellers } });

    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
}

try {
  await runUnitTests();
  await runIntegrationTests();
  console.log(`\nPhase 2A GST Foundation Summary: ${passed} passed, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
} catch (err) {
  console.error('Test runner crashed:', err);
  process.exit(1);
}
