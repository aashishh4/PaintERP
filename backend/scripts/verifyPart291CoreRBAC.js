import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { User } from '../src/models/User.js';
import { Party } from '../src/models/Party.js';
import { PartyLedger } from '../src/models/PartyLedger.js';
import { Product } from '../src/models/Product.js';
import { InventoryBatch } from '../src/models/InventoryBatch.js';
import { Invoice } from '../src/models/Invoice.js';
import { Purchase } from '../src/models/Purchase.js';
import { Payment } from '../src/models/Payment.js';
import { Voucher } from '../src/models/Voucher.js';
import { VoucherEntry } from '../src/models/VoucherEntry.js';
import { AccountGroup } from '../src/models/AccountGroup.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { StockMovement } from '../src/models/StockMovement.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE_URL = process.env.VERIFY_BASE_URL || 'http://127.0.0.1:5000/api/v1';

let passed = 0;
let failed = 0;

function assert(condition, label, details = '') {
  if (condition) {
    passed += 1;
    console.log(`  [PASS] ${label}`);
  } else {
    failed += 1;
    console.error(`  [FAIL] ${label}${details ? ` — ${details}` : ''}`);
  }
}

async function api(method, endpoint, { token, body, headers = {} } = {}) {
  const reqHeaders = { ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;
  if (body !== undefined) reqHeaders['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    const data = await res.json().catch(() => null);
    return { status: res.status, data, contentType: ct };
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, data: null, bufferLength: buf.length, contentType: ct };
}

async function login(email, password) {
  const res = await api('POST', '/auth/login', { body: { email, password } });
  if (res.status !== 200 || !res.data?.data?.token) {
    throw new Error(`Login failed for ${email}: HTTP ${res.status}`);
  }
  return res.data.data;
}

async function recomputeLedgers(sellerIds) {
  for (const sellerId of sellerIds) {
    const ledgers = await AccountLedger.find({ sellerId }).populate('groupId');
    for (const ledger of ledgers) {
      const entries = await VoucherEntry.find({ sellerId, ledgerId: ledger._id }).lean();
      const nature = ledger.groupId?.nature || 'ASSET';
      const isDebitNormal = nature === 'ASSET' || nature === 'EXPENSE';

      let bal = Number(ledger.openingBalance) || 0;
      if (isDebitNormal && ledger.openingBalanceType === 'CR') bal = -bal;
      if (!isDebitNormal && ledger.openingBalanceType === 'DR') bal = -bal;

      for (const e of entries) {
        const amt = Number(e.amount) || 0;
        if (isDebitNormal) bal += e.entryType === 'DR' ? amt : -amt;
        else bal += e.entryType === 'CR' ? amt : -amt;
      }
      ledger.currentBalance = Math.round(bal * 100) / 100;
      await ledger.save();
    }
  }
}

async function main() {
  console.log('\n====================================================================');
  console.log('  PaintERP Part 2.9.1 — Core Backend STAFF RBAC Security Verification');
  console.log('====================================================================\n');

  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/painterp_db');

  const cleanup = {
    userIds: [],
    partyIds: [],
    productIds: [],
    batchIds: [],
    invoiceIds: [],
    purchaseIds: [],
    paymentIds: [],
    voucherIds: [],
    ledgerIds: [],
    groupIds: [],
    sellerIds: new Set()
  };

  try {
    // 1. Authenticate Owners + Super Admin
    const distAuth = await login('distributor.test@painterp.local', 'Test@123456');
    const dealerAuth = await login('dealer.test@painterp.local', 'Test@123456');
    const adminAuth = await login('admin@painterp.com', 'admin123');

    const distToken = distAuth.token;
    const dealerToken = dealerAuth.token;
    const adminToken = adminAuth.token;
    const distSellerId = distAuth.seller?._id || distAuth.seller?.id;
    const dealerSellerId = dealerAuth.seller?._id || dealerAuth.seller?.id;
    cleanup.sellerIds.add(String(distSellerId));
    cleanup.sellerIds.add(String(dealerSellerId));

    // Create temp isolated STAFF users with empty permissions for Distributor & Dealer
    const ts = Date.now();
    const staffPwd = 'StaffRbac@123';
    const distStaff = await User.create({
      sellerId: distSellerId,
      name: 'Part291 Dist Staff',
      email: `dist.rbac.${ts}@painterp.local`,
      phone: '9000291001',
      passwordHash: staffPwd,
      role: 'STAFF',
      permissions: [],
      status: 'ACTIVE',
      isActive: true,
      mustChangePassword: false,
      isTemporaryPassword: false
    });
    cleanup.userIds.push(distStaff._id);

    const dealerStaff = await User.create({
      sellerId: dealerSellerId,
      name: 'Part291 Dealer Staff',
      email: `dealer.rbac.${ts}@painterp.local`,
      phone: '9000291002',
      passwordHash: staffPwd,
      role: 'STAFF',
      permissions: [],
      status: 'ACTIVE',
      isActive: true,
      mustChangePassword: false,
      isTemporaryPassword: false
    });
    cleanup.userIds.push(dealerStaff._id);

    const distStaffAuth = await login(distStaff.email, staffPwd);
    const dealerStaffAuth = await login(dealerStaff.email, staffPwd);
    const distStaffToken = distStaffAuth.token;
    const dealerStaffToken = dealerStaffAuth.token;

    // Seed minimal isolated resources under Distributor for route checks
    const distProduct = await Product.create({
      sellerId: distSellerId,
      name: `Part291 Product ${ts}`,
      brand: 'Nature Tree Paints',
      category: 'INTERIOR_EMULSION',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '10L', unit: 'L', mrp: 1000, dealerPrice: 800, retailPrice: 900 }]
    });
    cleanup.productIds.push(distProduct._id);

    const distPartyRes = await api('POST', '/parties', {
      token: distToken,
      body: {
        name: `Part291 Dist Party ${ts}`,
        partyType: 'CUSTOMER',
        phone: '9820291001',
        stateCode: '27',
        stateName: 'Maharashtra'
      }
    });
    assert(distPartyRes.status === 201, 'Distributor Owner POST /parties returns HTTP 201');
    const distParty = distPartyRes.data?.data;
    cleanup.partyIds.push(distParty._id);

    const distSupRes = await api('POST', '/parties', {
      token: distToken,
      body: {
        name: `Part291 Dist Supplier ${ts}`,
        partyType: 'SUPPLIER',
        phone: '9820291002',
        stateCode: '27',
        stateName: 'Maharashtra'
      }
    });
    const distSup = distSupRes.data?.data;
    cleanup.partyIds.push(distSup._id);

    const distBatchRes = await api('POST', '/inventory', {
      token: distToken,
      body: {
        productId: String(distProduct._id),
        packSize: '10L',
        batchNumber: `P291-B-${String(ts).slice(-4)}`,
        quantity: 20,
        unitCost: 600
      }
    });
    assert(distBatchRes.status === 201, 'Distributor Owner POST /inventory returns HTTP 201');
    const distBatch = distBatchRes.data?.data;
    cleanup.batchIds.push(distBatch._id);

    const distInvRes = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(distParty._id),
        paidAmount: 0,
        paymentMode: 'CREDIT',
        items: [
          {
            productId: String(distProduct._id),
            packSize: '10L',
            batchId: String(distBatch._id),
            quantity: 1,
            unitPrice: 900,
            gstRate: 18
          }
        ]
      }
    });
    assert(distInvRes.status === 201, 'Distributor Owner POST /invoices returns HTTP 201');
    const distInv = distInvRes.data?.data;
    cleanup.invoiceIds.push(distInv._id);

    const distPurRes = await api('POST', '/purchases', {
      token: distToken,
      body: {
        supplierId: String(distSup._id),
        supplierInvoiceNumber: `P291-SI-${String(ts).slice(-4)}`,
        paidAmount: 0,
        items: [
          {
            productId: String(distProduct._id),
            packSize: '10L',
            batchNumber: `P291-PB-${String(ts).slice(-4)}`,
            quantity: 2,
            unitPrice: 500,
            gstRate: 18
          }
        ]
      }
    });
    assert(distPurRes.status === 201, 'Distributor Owner POST /purchases returns HTTP 201');
    const distPur = distPurRes.data?.data;
    cleanup.purchaseIds.push(distPur._id);
    const purBatch = await InventoryBatch.findOne({
      sellerId: distSellerId,
      productId: distProduct._id,
      batchNumber: distPur.items[0].batchNumber
    });
    if (purBatch) cleanup.batchIds.push(purBatch._id);

    const distPayRes = await api('POST', '/payments', {
      token: distToken,
      body: {
        partyId: String(distParty._id),
        paymentType: 'RECEIPT',
        amount: 100,
        paymentMode: 'CASH'
      }
    });
    assert(distPayRes.status === 201, 'Distributor Owner POST /payments returns HTTP 201');
    const distPay = distPayRes.data?.data;
    cleanup.paymentIds.push(distPay._id);

    // Ensure Cash & Sales ledgers exist for voucher checks
    const distLedgersRes = await api('GET', '/accounting/ledgers', { token: distToken });
    const distVouchersRes = await api('GET', '/accounting/vouchers', { token: distToken });
    const sampleVoucher = distVouchersRes.data?.data?.vouchers?.[0];
    const cashLedger = (distLedgersRes.data?.data || []).find((l) => l.name === 'Cash');
    const roundOffLedger = (distLedgersRes.data?.data || []).find((l) => l.name === 'Round Off Account');

    // =========================================================================
    // SECTION 1: OWNER COMPATIBILITY (DISTRIBUTOR + DEALER + SUPER_ADMIN)
    // =========================================================================
    console.log('1. Owner & Company Admin Access Compatibility');
    const ownerChecks = [
      ['GET', '/invoices', distToken, 200, 'Distributor GET /invoices'],
      ['GET', `/invoices/${distInv._id}`, distToken, 200, 'Distributor GET /invoices/:id'],
      ['GET', `/invoices/${distInv._id}/pdf`, distToken, 200, 'Distributor GET /invoices/:id/pdf'],
      ['GET', '/purchases', distToken, 200, 'Distributor GET /purchases'],
      ['GET', `/purchases/${distPur._id}`, distToken, 200, 'Distributor GET /purchases/:id'],
      ['GET', '/inventory', distToken, 200, 'Distributor GET /inventory'],
      ['GET', '/payments', distToken, 200, 'Distributor GET /payments'],
      ['GET', '/parties', distToken, 200, 'Distributor GET /parties'],
      ['GET', `/parties/${distParty._id}`, distToken, 200, 'Distributor GET /parties/:id'],
      ['GET', '/accounting/groups', distToken, 200, 'Distributor GET /accounting/groups'],
      ['GET', '/accounting/ledgers', distToken, 200, 'Distributor GET /accounting/ledgers'],
      ['GET', '/accounting/vouchers', distToken, 200, 'Distributor GET /accounting/vouchers'],
      ['GET', '/accounting/trial-balance', distToken, 200, 'Distributor GET /accounting/trial-balance'],
      ['GET', '/accounting/profit-loss', distToken, 200, 'Distributor GET /accounting/profit-loss'],
      ['GET', '/accounting/balance-sheet', distToken, 200, 'Distributor GET /accounting/balance-sheet'],
      ['GET', '/accounting/day-book', distToken, 200, 'Distributor GET /accounting/day-book'],
      // Dealer Owner
      ['GET', '/invoices', dealerToken, 200, 'Dealer Owner GET /invoices'],
      ['GET', '/purchases', dealerToken, 200, 'Dealer Owner GET /purchases'],
      ['GET', '/inventory', dealerToken, 200, 'Dealer Owner GET /inventory'],
      ['GET', '/payments', dealerToken, 200, 'Dealer Owner GET /payments'],
      ['GET', '/parties', dealerToken, 200, 'Dealer Owner GET /parties'],
      ['GET', '/accounting/trial-balance', dealerToken, 200, 'Dealer Owner GET /accounting/trial-balance'],
      // Super Admin (with seller header)
      ['GET', '/invoices', adminToken, 200, 'SUPER_ADMIN GET /invoices'],
      ['GET', '/accounting/trial-balance', adminToken, 200, 'SUPER_ADMIN GET /accounting/trial-balance']
    ];

    for (const [m, ep, tok, exp, lbl] of ownerChecks) {
      const hdrs = tok === adminToken ? { 'x-seller-id': String(distSellerId) } : {};
      const r = await api(m, ep, { token: tok, headers: hdrs });
      assert(r.status === exp, `${lbl} -> HTTP ${exp}`, `got ${r.status}`);
    }

    // =========================================================================
    // SECTION 2: EMPTY-PERMISSION STAFF BLOCKED (HTTP 403) ON ALL CORE ROUTES
    // =========================================================================
    console.log('\n2. Empty-Permission STAFF Strictly Blocked (HTTP 403) — Distributor & Dealer');
    const allProtectedRoutes = [
      // Invoices
      ['GET', '/invoices', undefined],
      ['POST', '/invoices', { partyId: String(distParty._id), items: [] }],
      ['GET', `/invoices/${distInv._id}`, undefined],
      ['GET', `/invoices/${distInv._id}/pdf`, undefined],
      ['POST', `/invoices/${distInv._id}/cancel`, {}],
      // Purchases
      ['GET', '/purchases', undefined],
      ['POST', '/purchases', { supplierId: String(distSup._id), items: [] }],
      ['GET', `/purchases/${distPur._id}`, undefined],
      // Inventory
      ['GET', '/inventory', undefined],
      ['POST', '/inventory', { productId: String(distProduct._id), packSize: '10L', quantity: 1 }],
      ['POST', '/inventory/adjust', { batchId: String(distBatch._id), adjustmentQuantity: 1 }],
      // Payments
      ['GET', '/payments', undefined],
      ['POST', '/payments', { partyId: String(distParty._id), amount: 10, paymentType: 'RECEIPT' }],
      // Parties
      ['GET', '/parties', undefined],
      ['POST', '/parties', { name: 'Blocked Party', partyType: 'CUSTOMER' }],
      ['GET', `/parties/${distParty._id}`, undefined],
      ['PUT', `/parties/${distParty._id}`, { name: 'Hacked Party' }],
      // Accounting
      ['GET', '/accounting/groups', undefined],
      ['GET', '/accounting/chart-of-accounts', undefined],
      ['POST', '/accounting/groups', { name: 'Blocked Group', nature: 'EXPENSE' }],
      ['GET', '/accounting/ledgers', undefined],
      ['POST', '/accounting/ledgers', { name: 'Blocked Ledger', groupId: String(distParty._id) }],
      ['GET', '/accounting/vouchers', undefined],
      ['POST', '/accounting/vouchers', { voucherType: 'JOURNAL', entries: [] }],
      ['GET', `/accounting/vouchers/${sampleVoucher?._id || distInv._id}`, undefined],
      ['GET', '/accounting/trial-balance', undefined],
      ['GET', '/accounting/reports/trial-balance', undefined],
      ['GET', '/accounting/profit-loss', undefined],
      ['GET', '/accounting/balance-sheet', undefined],
      ['GET', '/accounting/day-book', undefined]
    ];

    let distEmptyAll403 = true;
    let dealerEmptyAll403 = true;
    const failedEmptyRoutes = [];

    for (const [m, ep, body] of allProtectedRoutes) {
      const rDist = await api(m, ep, { token: distStaffToken, body });
      if (rDist.status !== 403) {
        distEmptyAll403 = false;
        failedEmptyRoutes.push(`DIST_STAFF ${m} ${ep} -> ${rDist.status}`);
      }
      const rDeal = await api(m, ep, { token: dealerStaffToken, body });
      if (rDeal.status !== 403) {
        dealerEmptyAll403 = false;
        failedEmptyRoutes.push(`DEALER_STAFF ${m} ${ep} -> ${rDeal.status}`);
      }
    }

    assert(
      distEmptyAll403,
      `Distributor STAFF (permissions=[]) receives HTTP 403 on ALL ${allProtectedRoutes.length} core endpoints`,
      failedEmptyRoutes.join('; ')
    );
    assert(
      dealerEmptyAll403,
      `Dealer STAFF (permissions=[]) receives HTTP 403 on ALL ${allProtectedRoutes.length} core endpoints`,
      failedEmptyRoutes.join('; ')
    );

    // Unauthenticated check
    const noAuthInv = await api('GET', '/invoices');
    const noAuthAcc = await api('GET', '/accounting/trial-balance');
    assert(noAuthInv.status === 401 && noAuthAcc.status === 401, 'Unauthenticated calls receive HTTP 401');

    // =========================================================================
    // SECTION 3: GRANULAR STAFF PERMISSIONS (EXACT MATCH ALLOWS, OTHERS DENY)
    // =========================================================================
    console.log('\n3. Granular STAFF Permission Enforcement (Allow Exact, Deny Unassigned)');

    // 3A. Invoices: billing:view vs billing:create vs billing:cancel
    distStaff.permissions = ['billing:view'];
    await distStaff.save();
    const sInvList = await api('GET', '/invoices', { token: distStaffToken });
    const sInvDet = await api('GET', `/invoices/${distInv._id}`, { token: distStaffToken });
    const sInvPdf = await api('GET', `/invoices/${distInv._id}/pdf`, { token: distStaffToken });
    const sInvCreateDeny = await api('POST', '/invoices', { token: distStaffToken, body: {} });
    const sInvCancelDeny = await api('POST', `/invoices/${distInv._id}/cancel`, { token: distStaffToken });
    assert(
      sInvList.status === 200 && sInvDet.status === 200 && sInvPdf.status === 200,
      'STAFF with billing:view accesses GET /invoices, /:id, /:id/pdf (HTTP 200)'
    );
    assert(
      sInvCreateDeny.status === 403 && sInvCancelDeny.status === 403,
      'STAFF with billing:view ONLY is blocked from POST /invoices & /:id/cancel (HTTP 403)'
    );

    distStaff.permissions = ['billing:create'];
    await distStaff.save();
    const sInvCreateOk = await api('POST', '/invoices', {
      token: distStaffToken,
      body: {
        partyId: String(distParty._id),
        paidAmount: 0,
        paymentMode: 'CREDIT',
        items: [
          {
            productId: String(distProduct._id),
            packSize: '10L',
            batchId: String(distBatch._id),
            quantity: 1,
            unitPrice: 900,
            gstRate: 18
          }
        ]
      }
    });
    assert(sInvCreateOk.status === 201, 'STAFF with billing:create succeeds on POST /invoices (HTTP 201)');
    const staffInv = sInvCreateOk.data?.data;
    if (staffInv?._id) cleanup.invoiceIds.push(staffInv._id);
    const sInvCancelStillDeny = await api('POST', `/invoices/${staffInv._id}/cancel`, { token: distStaffToken });
    assert(sInvCancelStillDeny.status === 403, 'STAFF with billing:create ONLY still blocked from POST /invoices/:id/cancel (HTTP 403)');

    distStaff.permissions = ['billing:cancel'];
    await distStaff.save();
    const sInvCancelOk = await api('POST', `/invoices/${staffInv._id}/cancel`, { token: distStaffToken });
    assert(sInvCancelOk.status === 200, 'STAFF with billing:cancel succeeds on POST /invoices/:id/cancel (HTTP 200)');

    // 3B. Purchases: purchase:view vs purchase:manage
    distStaff.permissions = ['purchase:view'];
    await distStaff.save();
    const sPurList = await api('GET', '/purchases', { token: distStaffToken });
    const sPurDet = await api('GET', `/purchases/${distPur._id}`, { token: distStaffToken });
    const sPurPostDeny = await api('POST', '/purchases', { token: distStaffToken, body: {} });
    assert(sPurList.status === 200 && sPurDet.status === 200, 'STAFF with purchase:view accesses GET /purchases & /:id (HTTP 200)');
    assert(sPurPostDeny.status === 403, 'STAFF with purchase:view ONLY blocked from POST /purchases (HTTP 403)');

    distStaff.permissions = ['purchase:manage'];
    await distStaff.save();
    const sPurPostOk = await api('POST', '/purchases', {
      token: distStaffToken,
      body: {
        supplierId: String(distSup._id),
        supplierInvoiceNumber: `P291-STF-${String(ts).slice(-4)}`,
        paidAmount: 0,
        items: [
          {
            productId: String(distProduct._id),
            packSize: '10L',
            batchNumber: `P291-SPB-${String(ts).slice(-4)}`,
            quantity: 1,
            unitPrice: 500,
            gstRate: 18
          }
        ]
      }
    });
    assert(sPurPostOk.status === 201, 'STAFF with purchase:manage succeeds on POST /purchases (HTTP 201)');
    if (sPurPostOk.data?.data?._id) {
      cleanup.purchaseIds.push(sPurPostOk.data.data._id);
      const sb = await InventoryBatch.findOne({
        sellerId: distSellerId,
        productId: distProduct._id,
        batchNumber: sPurPostOk.data.data.items[0].batchNumber
      });
      if (sb) cleanup.batchIds.push(sb._id);
    }

    // 3C. Inventory: inventory:view vs inventory:manage
    distStaff.permissions = ['inventory:view'];
    await distStaff.save();
    const sInvtGet = await api('GET', '/inventory', { token: distStaffToken });
    const sInvtPostDeny = await api('POST', '/inventory', { token: distStaffToken, body: {} });
    const sInvtAdjDeny = await api('POST', '/inventory/adjust', { token: distStaffToken, body: {} });
    assert(sInvtGet.status === 200, 'STAFF with inventory:view accesses GET /inventory (HTTP 200)');
    assert(sInvtPostDeny.status === 403 && sInvtAdjDeny.status === 403, 'STAFF with inventory:view ONLY blocked from POST /inventory & /adjust (HTTP 403)');

    distStaff.permissions = ['inventory:manage'];
    await distStaff.save();
    const sInvtAdjOk = await api('POST', '/inventory/adjust', {
      token: distStaffToken,
      body: { batchId: String(distBatch._id), adjustmentQuantity: 1, reason: 'RBAC check' }
    });
    assert(sInvtAdjOk.status === 200, 'STAFF with inventory:manage succeeds on POST /inventory/adjust (HTTP 200)');

    // 3D. Payments: payment:view vs payment:record
    distStaff.permissions = ['payment:view'];
    await distStaff.save();
    const sPayGetView = await api('GET', '/payments', { token: distStaffToken });
    const sPayPostDeny = await api('POST', '/payments', { token: distStaffToken, body: {} });
    assert(sPayGetView.status === 200, 'STAFF with payment:view accesses GET /payments (HTTP 200)');
    assert(sPayPostDeny.status === 403, 'STAFF with payment:view ONLY blocked from POST /payments (HTTP 403)');

    distStaff.permissions = ['payment:record'];
    await distStaff.save();
    const sPayGetRec = await api('GET', '/payments', { token: distStaffToken });
    const sPayPostOk = await api('POST', '/payments', {
      token: distStaffToken,
      body: {
        partyId: String(distParty._id),
        paymentType: 'RECEIPT',
        amount: 50,
        paymentMode: 'CASH'
      }
    });
    assert(sPayGetRec.status === 200 && sPayPostOk.status === 201, 'STAFF with payment:record accesses GET & POST /payments (HTTP 200/201)');
    if (sPayPostOk.data?.data?._id) cleanup.paymentIds.push(sPayPostOk.data.data._id);

    // 3E. Parties: party:view vs party:manage
    distStaff.permissions = ['party:view'];
    await distStaff.save();
    const sPtyList = await api('GET', '/parties', { token: distStaffToken });
    const sPtyDet = await api('GET', `/parties/${distParty._id}`, { token: distStaffToken });
    const sPtyPostDeny = await api('POST', '/parties', { token: distStaffToken, body: { name: 'X' } });
    const sPtyPutDeny = await api('PUT', `/parties/${distParty._id}`, { token: distStaffToken, body: { name: 'X' } });
    assert(sPtyList.status === 200 && sPtyDet.status === 200, 'STAFF with party:view accesses GET /parties & /:id (HTTP 200)');
    assert(sPtyPostDeny.status === 403 && sPtyPutDeny.status === 403, 'STAFF with party:view ONLY blocked from POST & PUT /parties (HTTP 403)');

    distStaff.permissions = ['party:manage'];
    await distStaff.save();
    const sPtyPostOk = await api('POST', '/parties', {
      token: distStaffToken,
      body: {
        name: `Part291 Staff Party ${ts}`,
        partyType: 'CUSTOMER',
        phone: '9820291009',
        stateCode: '27',
        stateName: 'Maharashtra'
      }
    });
    assert(sPtyPostOk.status === 201, 'STAFF with party:manage succeeds on POST /parties (HTTP 201)');
    const staffParty = sPtyPostOk.data?.data;
    if (staffParty?._id) cleanup.partyIds.push(staffParty._id);
    const sPtyPutOk = await api('PUT', `/parties/${staffParty._id}`, {
      token: distStaffToken,
      body: { phone: '9820291010' }
    });
    assert(sPtyPutOk.status === 200, 'STAFF with party:manage succeeds on PUT /parties/:id (HTTP 200)');

    // 3F. Accounting: accounting:view vs accounting:create / accounting:manage
    distStaff.permissions = ['accounting:view'];
    await distStaff.save();
    const sAccGrp = await api('GET', '/accounting/groups', { token: distStaffToken });
    const sAccLed = await api('GET', '/accounting/ledgers', { token: distStaffToken });
    const sAccVch = await api('GET', '/accounting/vouchers', { token: distStaffToken });
    const sAccTb = await api('GET', '/accounting/trial-balance', { token: distStaffToken });
    const sAccPnl = await api('GET', '/accounting/profit-loss', { token: distStaffToken });
    const sAccBs = await api('GET', '/accounting/balance-sheet', { token: distStaffToken });
    const sAccDb = await api('GET', '/accounting/day-book', { token: distStaffToken });
    const sAccPostDeny = await api('POST', '/accounting/vouchers', { token: distStaffToken, body: {} });
    assert(
      sAccGrp.status === 200 &&
        sAccLed.status === 200 &&
        sAccVch.status === 200 &&
        sAccTb.status === 200 &&
        sAccPnl.status === 200 &&
        sAccBs.status === 200 &&
        sAccDb.status === 200,
      'STAFF with accounting:view accesses all accounting GET endpoints (HTTP 200)'
    );
    assert(sAccPostDeny.status === 403, 'STAFF with accounting:view ONLY blocked from POST /accounting/vouchers (HTTP 403)');

    // Verify billing:create alone NO LONGER grants access to POST /accounting/vouchers!
    distStaff.permissions = ['billing:create'];
    await distStaff.save();
    const sAccBillingCreateDeny = await api('POST', '/accounting/vouchers', { token: distStaffToken, body: {} });
    assert(sAccBillingCreateDeny.status === 403, 'STAFF with billing:create ONLY is blocked from POST /accounting/vouchers (HTTP 403)');

    // accounting:create succeeds on POST /accounting/vouchers
    distStaff.permissions = ['accounting:create'];
    await distStaff.save();
    const sAccVchOk = await api('POST', '/accounting/vouchers', {
      token: distStaffToken,
      body: {
        voucherType: 'JOURNAL',
        narration: 'Part291 RBAC test journal',
        entries: [
          { ledgerId: String(roundOffLedger._id), entryType: 'DR', amount: 1 },
          { ledgerId: String(cashLedger._id), entryType: 'CR', amount: 1 }
        ]
      }
    });
    assert(sAccVchOk.status === 201, 'STAFF with accounting:create succeeds on POST /accounting/vouchers (HTTP 201)');
    if (sAccVchOk.data?.data?.voucher?._id) cleanup.voucherIds.push(sAccVchOk.data.data.voucher._id);

    // =========================================================================
    // SECTION 4: CROSS-TENANT ISOLATION + SPOOFED SELLER HEADER PROTECTION
    // =========================================================================
    console.log('\n4. Cross-Tenant Isolation & Anti-Spoofing (Dealer Targeting Distributor Resources)');
    const spoofHdr = { 'x-seller-id': String(distSellerId) };
    const xInv = await api('GET', `/invoices/${distInv._id}`, { token: dealerToken, headers: spoofHdr });
    const xInvPdf = await api('GET', `/invoices/${distInv._id}/pdf`, { token: dealerToken, headers: spoofHdr });
    const xInvCancel = await api('POST', `/invoices/${distInv._id}/cancel`, { token: dealerToken, headers: spoofHdr });
    const xPur = await api('GET', `/purchases/${distPur._id}`, { token: dealerToken, headers: spoofHdr });
    const xPty = await api('GET', `/parties/${distParty._id}`, { token: dealerToken, headers: spoofHdr });
    const xPtyPut = await api('PUT', `/parties/${distParty._id}`, {
      token: dealerToken,
      headers: spoofHdr,
      body: { name: 'Spoofed' }
    });
    const xInvtAdj = await api('POST', '/inventory/adjust', {
      token: dealerToken,
      headers: spoofHdr,
      body: { batchId: String(distBatch._id), adjustmentQuantity: -5 }
    });
    const xVch = sampleVoucher
      ? await api('GET', `/accounting/vouchers/${sampleVoucher._id}`, { token: dealerToken, headers: spoofHdr })
      : { status: 404 };

    assert(xInv.status === 404 && xInvPdf.status === 404 && xInvCancel.status === 404, 'Dealer (even with spoofed x-seller-id) blocked from Distributor Invoice GET/PDF/Cancel (HTTP 404)');
    assert(xPur.status === 404, 'Dealer blocked from Distributor Purchase detail (HTTP 404)');
    assert(xPty.status === 404 && xPtyPut.status === 404, 'Dealer blocked from Distributor Party GET/PUT (HTTP 404)');
    assert(xInvtAdj.status === 404, 'Dealer blocked from adjusting Distributor InventoryBatch (HTTP 404)');
    assert(xVch.status === 404, 'Dealer blocked from viewing Distributor Voucher (HTTP 404)');
  } finally {
    console.log('\nCleaning up temporary Part 2.9.1 RBAC verification data...');
    const voucherIds = [...cleanup.voucherIds];

    if (cleanup.invoiceIds.length) {
      const ivs = await Voucher.find({
        'sourceEntity.entityType': { $in: ['Invoice', 'InvoiceCancellation'] },
        'sourceEntity.entityId': { $in: cleanup.invoiceIds }
      }).lean();
      ivs.forEach((v) => voucherIds.push(v._id));
      await Invoice.deleteMany({ _id: { $in: cleanup.invoiceIds } });
    }
    if (cleanup.purchaseIds.length) {
      const pvs = await Voucher.find({
        'sourceEntity.entityType': 'Purchase',
        'sourceEntity.entityId': { $in: cleanup.purchaseIds }
      }).lean();
      pvs.forEach((v) => voucherIds.push(v._id));
      await Purchase.deleteMany({ _id: { $in: cleanup.purchaseIds } });
    }
    if (cleanup.paymentIds.length) {
      const payvs = await Voucher.find({
        'sourceEntity.entityType': 'Payment',
        'sourceEntity.entityId': { $in: cleanup.paymentIds }
      }).lean();
      payvs.forEach((v) => voucherIds.push(v._id));
      await Payment.deleteMany({ _id: { $in: cleanup.paymentIds } });
    }
    if (voucherIds.length) {
      await VoucherEntry.deleteMany({ voucherId: { $in: voucherIds } });
      await Voucher.deleteMany({ _id: { $in: voucherIds } });
    }
    if (cleanup.batchIds.length) {
      await StockMovement.deleteMany({ batchId: { $in: cleanup.batchIds } });
      await InventoryBatch.deleteMany({ _id: { $in: cleanup.batchIds } });
    }
    if (cleanup.productIds.length) await Product.deleteMany({ _id: { $in: cleanup.productIds } });
    if (cleanup.partyIds.length) {
      await PartyLedger.deleteMany({ partyId: { $in: cleanup.partyIds } });
      await AccountLedger.deleteMany({ partyId: { $in: cleanup.partyIds } });
      await Party.deleteMany({ _id: { $in: cleanup.partyIds } });
    }
    if (cleanup.userIds.length) await User.deleteMany({ _id: { $in: cleanup.userIds } });
    await AuditLog.deleteMany({
      entityId: {
        $in: [
          ...cleanup.invoiceIds.map(String),
          ...cleanup.purchaseIds.map(String),
          ...cleanup.paymentIds.map(String),
          ...cleanup.partyIds.map(String)
        ]
      }
    });
    await recomputeLedgers(Array.from(cleanup.sellerIds));
    await mongoose.disconnect();
  }

  console.log('\n====================================================================');
  console.log(`  RESULT: ${passed} passed, ${failed} failed`);
  console.log('====================================================================\n');
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Part 2.9.1 verification crashed:', err);
  process.exit(1);
});
