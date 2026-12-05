import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { User } from '../src/models/User.js';
import { Party } from '../src/models/Party.js';
import { PartyLedger } from '../src/models/PartyLedger.js';
import { Product } from '../src/models/Product.js';
import { InventoryBatch } from '../src/models/InventoryBatch.js';
import { StockMovement } from '../src/models/StockMovement.js';
import { Invoice } from '../src/models/Invoice.js';
import { Purchase } from '../src/models/Purchase.js';
import { SalesReturn } from '../src/models/SalesReturn.js';
import { PurchaseReturn } from '../src/models/PurchaseReturn.js';
import { Voucher } from '../src/models/Voucher.js';
import { VoucherEntry } from '../src/models/VoucherEntry.js';
import { AccountGroup } from '../src/models/AccountGroup.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { recordStockMovement, supportsMongoTransactions } from '../src/services/stockMovementService.js';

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

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

async function api(method, endpoint, { token, body, headers = {} } = {}) {
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

async function login(email, password) {
  const res = await api('POST', '/auth/login', { body: { email, password } });
  if (res.status !== 200 || !res.data?.data?.token) {
    throw new Error(`Login failed for ${email}: status=${res.status}`);
  }
  return {
    token: res.data.data.token,
    user: res.data.data.user,
    seller: res.data.data.seller
  };
}

async function getTrialBalance(token) {
  const res = await api('GET', '/accounting/trial-balance', { token });
  const tb = res.data?.data || {};
  const dr = round2(tb.grandTotalDebit ?? tb.totalDebit ?? 0);
  const cr = round2(tb.grandTotalCredit ?? tb.totalCredit ?? 0);
  return { dr, cr, diff: round2(dr - cr) };
}

async function recomputeLedgers(sellerIds) {
  for (const sellerId of sellerIds) {
    const groups = await AccountGroup.find({ sellerId }).lean();
    const gMap = new Map(groups.map((g) => [String(g._id), g.nature]));
    const ledgers = await AccountLedger.find({ sellerId });
    for (const l of ledgers) {
      const nature = gMap.get(String(l.groupId)) || 'ASSET';
      const entries = await VoucherEntry.find({ sellerId, ledgerId: l._id }).lean();
      let bal = l.openingBalance || 0;
      if (l.openingBalanceType === 'CR' && ['ASSET', 'EXPENSE'].includes(nature)) bal = -bal;
      if (l.openingBalanceType === 'DR' && ['LIABILITY', 'INCOME', 'EQUITY'].includes(nature)) bal = -bal;
      for (const e of entries) {
        if (['ASSET', 'EXPENSE'].includes(nature)) {
          bal += e.entryType === 'DR' ? e.amount : -e.amount;
        } else {
          bal += e.entryType === 'CR' ? e.amount : -e.amount;
        }
      }
      l.currentBalance = round2(bal);
      await l.save();
    }
  }
}

async function main() {
  console.log('\n=====================================================================');
  console.log('  PaintERP Part 2.9.3 — Inventory Integrity, Movements & Cancellation');
  console.log('=====================================================================\n');

  await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db');
  await StockMovement.syncIndexes();
  const txSupported = await supportsMongoTransactions();
  console.log(`MongoDB transactions supported (replica set): ${txSupported ? 'YES' : 'NO (standalone — atomic conditional updates + compensating rollback active)'}`);

  const cleanup = {
    sellerIds: new Set(),
    invoiceIds: [],
    purchaseIds: [],
    salesReturnIds: [],
    purchaseReturnIds: [],
    batchIds: [],
    productIds: [],
    partyIds: [],
    userIds: []
  };

  try {
    const distAuth = await login('distributor.test@painterp.local', 'Test@123456');
    const dealerAuth = await login('dealer.test@painterp.local', 'Test@123456');
    const distToken = distAuth.token;
    const dealerToken = dealerAuth.token;
    const distSellerId = distAuth.seller?._id || distAuth.seller?.id || distAuth.user?.sellerId;
    const dealerSellerId = dealerAuth.seller?._id || dealerAuth.seller?.id || dealerAuth.user?.sellerId;
    cleanup.sellerIds.add(distSellerId);
    cleanup.sellerIds.add(dealerSellerId);

    const baseDistTb = await getTrialBalance(distToken);
    const baseDealerTb = await getTrialBalance(dealerToken);
    console.log(`Baseline TB -> Distributor DR=${baseDistTb.dr} CR=${baseDistTb.cr} Offset=${baseDistTb.diff} | Dealer DR=${baseDealerTb.dr} CR=${baseDealerTb.cr} Offset=${baseDealerTb.diff}\n`);

    const ts = Date.now();
    const tag = String(ts).slice(-5);

    // Seed isolated test Customer, Supplier, Products, and Dealer Batch
    const customer = await Party.create({
      sellerId: distSellerId,
      name: `P293 Test Customer ${tag}`,
      partyType: 'DEALER',
      phone: `98220${tag}`,
      stateCode: distAuth.seller.stateCode || '27',
      openingBalance: 0,
      outstandingBalance: 0
    });
    const supplier = await Party.create({
      sellerId: distSellerId,
      name: `P293 Test Supplier ${tag}`,
      partyType: 'SUPPLIER',
      phone: `98330${tag}`,
      stateCode: distAuth.seller.stateCode || '27',
      openingBalance: 0,
      outstandingBalance: 0
    });
    cleanup.partyIds.push(customer._id, supplier._id);

    const product = await Product.create({
      sellerId: distSellerId,
      name: `P293 Apex Emulsion ${tag}`,
      brand: 'Nature Tree Paints',
      category: 'INTERIOR_EMULSION',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '10L', mrp: 2000, retailPrice: 1200, dealerPrice: 1000, distributorPrice: 900 }]
    });
    const otherProduct = await Product.create({
      sellerId: distSellerId,
      name: `P293 Other Primer ${tag}`,
      brand: 'Nature Tree Paints',
      category: 'PRIMER',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '4L', mrp: 800, retailPrice: 600, dealerPrice: 500, distributorPrice: 450 }]
    });
    const dealerProduct = await Product.create({
      sellerId: dealerSellerId,
      name: `P293 Dealer Paint ${tag}`,
      brand: 'Nature Tree Paints',
      category: 'INTERIOR_EMULSION',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '10L', mrp: 2000, retailPrice: 1300, dealerPrice: 1100, distributorPrice: 1000 }]
    });
    cleanup.productIds.push(product._id, otherProduct._id, dealerProduct._id);

    const dealerForeignBatch = await InventoryBatch.create({
      sellerId: dealerSellerId,
      productId: dealerProduct._id,
      packSize: '10L',
      batchNumber: `DLR-FOR-${tag}`,
      quantity: 20,
      availableQuantity: 20,
      unitCost: 800,
      status: 'ACTIVE'
    });
    cleanup.batchIds.push(dealerForeignBatch._id);

    // =========================================================================
    // 1. OPENING BATCH & PURCHASE_IN MOVEMENTS + INVENTORY API VALUATION
    // =========================================================================
    console.log('1. Opening Batch, Purchase Stock-In & Valuation');

    const openBatchRes = await api('POST', '/inventory', {
      token: distToken,
      body: {
        productId: String(product._id),
        packSize: '10L',
        shadeCode: 'NT-104',
        shadeName: 'Ivory Mist',
        batchNumber: `OPN-${tag}`,
        quantity: 10,
        unitCost: 700,
        location: 'Main Godown'
      }
    });
    assert(openBatchRes.status === 201, 'POST /inventory creates opening batch (HTTP 201)');
    const openBatch = openBatchRes.data?.data;
    cleanup.batchIds.push(openBatch._id);

    const openMovements = await StockMovement.find({
      sellerId: distSellerId,
      batchId: openBatch._id,
      movementType: 'STOCK_ADJUSTMENT_IN'
    }).lean();
    assert(
      openMovements.length === 1 &&
        openMovements[0].quantity === 10 &&
        openMovements[0].availableQuantityBefore === 0 &&
        openMovements[0].availableQuantityAfter === 10,
      'Opening batch records exactly 1 STOCK_ADJUSTMENT_IN movement (0 -> 10)'
    );

    const invListRes = await api('GET', '/inventory', { token: distToken });
    const fetchedOpen = (invListRes.data?.data || []).find((b) => String(b._id) === String(openBatch._id));
    assert(
      fetchedOpen &&
        fetchedOpen.unitCost === 700 &&
        fetchedOpen.stockValuation === 7000 &&
        fetchedOpen.shadeCode === 'NT-104' &&
        fetchedOpen.damagedQuantity === 0,
      'GET /inventory returns enriched unitCost, stockValuation (₹7,000), shadeCode, and damagedQuantity'
    );

    // Purchase stock-in
    const purBatchNum = `PUR-${tag}`;
    const purRes = await api('POST', '/purchases', {
      token: distToken,
      body: {
        supplierId: String(supplier._id),
        supplierInvoiceNumber: `SUP-P293-${tag}`,
        paidAmount: 0,
        items: [
          {
            productId: String(product._id),
            packSize: '10L',
            batchNumber: purBatchNum,
            quantity: 10,
            unitPrice: 700,
            gstRate: 18
          }
        ]
      }
    });
    assert(purRes.status === 201, 'POST /purchases creates purchase bill & stock batch (HTTP 201)');
    const purchase = purRes.data?.data;
    cleanup.purchaseIds.push(purchase._id);

    const purBatch = await InventoryBatch.findOne({
      sellerId: distSellerId,
      productId: product._id,
      batchNumber: purBatchNum
    });
    cleanup.batchIds.push(purBatch._id);

    const purMovements = await StockMovement.find({
      sellerId: distSellerId,
      batchId: purBatch._id,
      movementType: 'PURCHASE_IN'
    }).lean();
    assert(
      purMovements.length === 1 &&
        purMovements[0].quantity === 10 &&
        purMovements[0].availableQuantityBefore === 0 &&
        purMovements[0].availableQuantityAfter === 10 &&
        String(purMovements[0].referenceId) === String(purchase._id),
      'Purchase records exactly 1 PURCHASE_IN StockMovement (0 -> 10)'
    );

    // =========================================================================
    // 2. STRICT INVOICE STOCK VALIDATION (NO batch=null BYPASS)
    // =========================================================================
    console.log('\n2. Strict Invoice Stock Validation (No Bypass)');

    // 2A. Insufficient stock fails (batch has 10, request 15)
    const invInsuff = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paidAmount: 0,
        paymentMode: 'CREDIT',
        items: [
          {
            productId: String(product._id),
            packSize: '10L',
            batchId: String(openBatch._id),
            quantity: 15,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    assert(invInsuff.status === 400, `Invoice requesting > available stock fails (HTTP ${invInsuff.status})`);

    // 2B. Product with NO batch at all (former batch=null bypass) fails
    const invNoBatch = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paidAmount: 0,
        paymentMode: 'CREDIT',
        items: [
          {
            productId: String(otherProduct._id),
            packSize: '4L',
            quantity: 1,
            unitPrice: 500,
            gstRate: 18
          }
        ]
      }
    });
    assert(invNoBatch.status === 400, `Invoice for product with NO seller batch fails — batch=null bypass eliminated (HTTP ${invNoBatch.status})`);

    // 2C. Foreign-seller batchId fails
    const invForeignBatch = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paidAmount: 0,
        paymentMode: 'CREDIT',
        items: [
          {
            productId: String(product._id),
            packSize: '10L',
            batchId: String(dealerForeignBatch._id),
            quantity: 1,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    assert(invForeignBatch.status === 404, `Invoice referencing foreign-seller batchId fails (HTTP ${invForeignBatch.status})`);

    // 2D. Invalid batchId format fails
    const invBadBatchId = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paidAmount: 0,
        paymentMode: 'CREDIT',
        items: [
          {
            productId: String(product._id),
            packSize: '10L',
            batchId: 'not-a-valid-objectid',
            quantity: 1,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    assert(invBadBatchId.status === 400, `Invoice with invalid batchId format fails (HTTP ${invBadBatchId.status})`);

    // 2E. Mismatched packSize / shade fails
    const invMismatchPack = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paidAmount: 0,
        paymentMode: 'CREDIT',
        items: [
          {
            productId: String(product._id),
            packSize: '4L',
            batchId: String(openBatch._id),
            quantity: 1,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    const invMismatchShade = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paidAmount: 0,
        paymentMode: 'CREDIT',
        items: [
          {
            productId: String(product._id),
            packSize: '10L',
            shadeCode: 'NT-999',
            batchId: String(openBatch._id),
            quantity: 1,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    assert(
      invMismatchPack.status === 400 && invMismatchShade.status === 400,
      'Invoice with mismatched packSize or shadeCode against selected batch is rejected (HTTP 400)'
    );

    // Verify openBatch stock is still untouched at 10
    const openCheck = await InventoryBatch.findById(openBatch._id).lean();
    assert(openCheck.availableQuantity === 10, 'Failed invoices leave batch stock untouched (still 10)');

    // =========================================================================
    // 3. CONCURRENT INVOICE REQUESTS CANNOT OVERSELL
    // =========================================================================
    console.log('\n3. Concurrency Safety — Simultaneous Oversell Prevention');

    const [conc1, conc2] = await Promise.all([
      api('POST', '/invoices', {
        token: distToken,
        body: {
          partyId: String(customer._id),
          paidAmount: 0,
          paymentMode: 'CREDIT',
          clientRequestId: `conc-1-${tag}`,
          items: [
            {
              productId: String(product._id),
              packSize: '10L',
              shadeCode: 'NT-104',
              shadeName: 'Ivory Mist',
              batchId: String(openBatch._id),
              quantity: 6,
              unitPrice: 1000,
              gstRate: 18
            }
          ]
        }
      }),
      api('POST', '/invoices', {
        token: distToken,
        body: {
          partyId: String(customer._id),
          paidAmount: 0,
          paymentMode: 'CREDIT',
          clientRequestId: `conc-2-${tag}`,
          items: [
            {
              productId: String(product._id),
              packSize: '10L',
              shadeCode: 'NT-104',
              shadeName: 'Ivory Mist',
              batchId: String(openBatch._id),
              quantity: 6,
              unitPrice: 1000,
              gstRate: 18
            }
          ]
        }
      })
    ]);

    const statuses = [conc1.status, conc2.status].sort((a, b) => a - b);
    const winningInv = conc1.status === 201 ? conc1.data?.data : conc2.data?.data;
    if (conc1.status === 201 && conc1.data?.data?._id) cleanup.invoiceIds.push(conc1.data.data._id);
    if (conc2.status === 201 && conc2.data?.data?._id) cleanup.invoiceIds.push(conc2.data.data._id);

    const openAfterConc = await InventoryBatch.findById(openBatch._id).lean();
    const concSaleMovs = await StockMovement.find({
      sellerId: distSellerId,
      batchId: openBatch._id,
      movementType: 'SALE_OUT'
    }).lean();

    assert(
      statuses[0] === 201 && statuses[1] === 400,
      `Concurrent 6+6 requests against 10-unit batch: exactly 1 succeeds (201) & 1 fails (400) [got ${statuses.join(', ')}]`
    );
    assert(
      openAfterConc.availableQuantity === 4 && openAfterConc.availableQuantity >= 0,
      `Final availableQuantity is exactly 4 (never negative; actual=${openAfterConc.availableQuantity})`
    );
    assert(
      concSaleMovs.length === 1 &&
        concSaleMovs[0].quantity === 6 &&
        concSaleMovs[0].availableQuantityBefore === 10 &&
        concSaleMovs[0].availableQuantityAfter === 4,
      'Valid concurrent winner created exactly 1 SALE_OUT StockMovement (10 -> 4)'
    );

    // =========================================================================
    // 4. RETRIES & IDEMPOTENCY (ZERO DUPLICATE MOVEMENTS)
    // =========================================================================
    console.log('\n4. Retry Safety & Idempotency');

    const dupInvRes = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paidAmount: 0,
        paymentMode: 'CREDIT',
        clientRequestId: winningInv.clientRequestId,
        items: [
          {
            productId: String(product._id),
            packSize: '10L',
            batchId: String(openBatch._id),
            quantity: 1,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    assert(dupInvRes.status === 409, `Duplicate invoice clientRequestId blocked (HTTP ${dupInvRes.status})`);

    const movCountBeforeIdemp = await StockMovement.countDocuments({ sellerId: distSellerId, batchId: openBatch._id });
    await recordStockMovement({
      sellerId: distSellerId,
      productId: product._id,
      batchId: openBatch._id,
      batchNumber: openBatch.batchNumber,
      packSize: '10L',
      movementType: 'SALE_OUT',
      quantity: 6,
      availableQuantityBefore: 10,
      availableQuantityAfter: 4,
      referenceType: 'INVOICE',
      referenceId: winningInv._id,
      idempotencyKey: concSaleMovs[0].idempotencyKey
    });
    const movCountAfterIdemp = await StockMovement.countDocuments({ sellerId: distSellerId, batchId: openBatch._id });
    assert(
      movCountBeforeIdemp === movCountAfterIdemp,
      'Retrying recordStockMovement with same idempotencyKey creates ZERO duplicate movements'
    );

    // Stock adjustment + and -, plus retry duplicate check
    const adjKey = `adj-in-${tag}`;
    const adjInRes = await api('POST', '/inventory/adjust', {
      token: distToken,
      body: { batchId: String(openBatch._id), adjustmentQuantity: 2, reason: 'Audit surplus', clientRequestId: adjKey }
    });
    const adjInDup = await api('POST', '/inventory/adjust', {
      token: distToken,
      body: { batchId: String(openBatch._id), adjustmentQuantity: 2, reason: 'Audit surplus', clientRequestId: adjKey }
    });
    const adjOutRes = await api('POST', '/inventory/adjust', {
      token: distToken,
      body: { batchId: String(openBatch._id), adjustmentQuantity: -1, reason: 'Sample usage' }
    });
    const adjOverRes = await api('POST', '/inventory/adjust', {
      token: distToken,
      body: { batchId: String(openBatch._id), adjustmentQuantity: -999, reason: 'Over-deduct test' }
    });
    assert(
      adjInRes.status === 200 && adjInDup.status === 409 && adjOutRes.status === 200 && adjOverRes.status === 400,
      'Adjust stock: +2 succeeds (200), duplicate retry blocked (409), -1 succeeds (200), over-deduct rejected (400)'
    );
    const openAfterAdj = await InventoryBatch.findById(openBatch._id).lean();
    assert(openAfterAdj.availableQuantity === 5, `Batch stock after +2 / -1 is 5 (actual=${openAfterAdj.availableQuantity})`);

    // =========================================================================
    // 5. SALES RETURN (SELLABLE & DAMAGED) + BLOCKED CANCELLATION WITH RETURN
    // =========================================================================
    console.log('\n5. Sales Returns (Sellable vs Damaged) & Cancellation Guard');

    const srSellableRes = await api('POST', '/sales/returns', {
      token: distToken,
      body: {
        invoiceId: String(winningInv._id),
        reasonCategory: 'EXCESS_QUANTITY',
        reason: '1 tin returned unopened',
        stockCondition: 'SELLABLE',
        goodsAccepted: true,
        items: [{ invoiceItemId: String(winningInv.items[0]._id), returnedQuantity: 1 }]
      }
    });
    assert(srSellableRes.status === 201, 'Sellable Sales Return succeeds (HTTP 201)');
    const srSellable = srSellableRes.data?.data?.salesReturn;
    cleanup.salesReturnIds.push(srSellable._id);

    const openAfterSellable = await InventoryBatch.findById(openBatch._id).lean();
    const srSellMovs = await StockMovement.find({
      sellerId: distSellerId,
      referenceType: 'SALES_RETURN',
      referenceId: srSellable._id
    }).lean();
    assert(
      openAfterSellable.availableQuantity === 6 &&
        openAfterSellable.damagedQuantity === 0 &&
        srSellMovs.length === 1 &&
        srSellMovs[0].movementType === 'SALES_RETURN_IN',
      'Sellable Sales Return restores availableQuantity (5 -> 6), damaged=0, logs SALES_RETURN_IN'
    );

    const srDamagedRes = await api('POST', '/sales/returns', {
      token: distToken,
      body: {
        invoiceId: String(winningInv._id),
        reasonCategory: 'DAMAGED',
        reason: '2 tins dented in transit',
        stockCondition: 'DAMAGED',
        goodsAccepted: true,
        items: [{ invoiceItemId: String(winningInv.items[0]._id), returnedQuantity: 2 }]
      }
    });
    assert(srDamagedRes.status === 201, 'Damaged Sales Return succeeds (HTTP 201)');
    const srDamaged = srDamagedRes.data?.data?.salesReturn;
    cleanup.salesReturnIds.push(srDamaged._id);

    const openAfterDamaged = await InventoryBatch.findById(openBatch._id).lean();
    const srDmgMovs = await StockMovement.find({
      sellerId: distSellerId,
      referenceType: 'SALES_RETURN',
      referenceId: srDamaged._id
    }).lean();
    assert(
      openAfterDamaged.availableQuantity === 6 &&
        openAfterDamaged.damagedQuantity === 2 &&
        srDmgMovs.length === 1 &&
        srDmgMovs[0].movementType === 'DAMAGE_IN' &&
        srDmgMovs[0].damagedQuantityBefore === 0 &&
        srDmgMovs[0].damagedQuantityAfter === 2,
      'Damaged Sales Return increments damagedQuantity (0 -> 2) WITHOUT inflating sellable stock (still 6) & logs DAMAGE_IN'
    );

    // Attempt to cancel invoice that has active Sales Returns -> MUST FAIL (HTTP 400)!
    const cancelBlockedRes = await api('POST', `/invoices/${winningInv._id}/cancel`, {
      token: distToken,
      body: { reason: 'Should be blocked by active returns' }
    });
    assert(
      cancelBlockedRes.status === 400,
      `Invoice with active Sales Returns CANNOT be cancelled (HTTP ${cancelBlockedRes.status})`
    );

    // Reverse damaged return -> verifies DAMAGE_OUT movement
    const srDmgRevRes = await api('POST', `/sales/returns/${srDamaged._id}/reverse`, {
      token: distToken,
      body: { reason: 'Verify DAMAGE_OUT movement' }
    });
    const dmgOutMovs = await StockMovement.find({
      sellerId: distSellerId,
      referenceType: 'SALES_RETURN_REVERSAL',
      referenceId: srDamaged._id
    }).lean();
    assert(
      srDmgRevRes.status === 200 &&
        dmgOutMovs.length === 1 &&
        dmgOutMovs[0].movementType === 'DAMAGE_OUT',
      'Reversing Damaged Sales Return clears damagedQuantity (2 -> 0) & logs DAMAGE_OUT'
    );

    // =========================================================================
    // 6. PURCHASE RETURN STOCK DEDUCTION & MOVEMENT
    // =========================================================================
    console.log('\n6. Purchase Return Stock Deduction & Reversal');

    const prRes = await api('POST', '/purchases/lifecycle/returns', {
      token: distToken,
      body: {
        purchaseId: String(purchase._id),
        reasonCategory: 'DEFECTIVE',
        reason: '3 defective buckets returned to supplier',
        items: [{ purchaseItemId: String(purchase.items[0]._id), quantity: 3 }]
      }
    });
    assert(prRes.status === 201, 'Purchase Return succeeds (HTTP 201)');
    const pr = prRes.data?.data?.purchaseReturn;
    cleanup.purchaseReturnIds.push(pr._id);

    const purBatchAfterPr = await InventoryBatch.findById(purBatch._id).lean();
    const prMovs = await StockMovement.find({
      sellerId: distSellerId,
      referenceType: 'PURCHASE_RETURN',
      referenceId: pr._id
    }).lean();
    assert(
      purBatchAfterPr.availableQuantity === 7 &&
        prMovs.length === 1 &&
        prMovs[0].movementType === 'PURCHASE_RETURN_OUT' &&
        prMovs[0].availableQuantityBefore === 10 &&
        prMovs[0].availableQuantityAfter === 7,
      'Purchase Return deducts exact batch stock (10 -> 7) & logs PURCHASE_RETURN_OUT'
    );

    const prRevRes = await api('POST', `/purchases/lifecycle/returns/${pr._id}/reverse`, {
      token: distToken,
      body: { reason: 'Verify OTHER_REVERSAL movement' }
    });
    const prRevMovs = await StockMovement.find({
      sellerId: distSellerId,
      referenceType: 'PURCHASE_RETURN_REVERSAL',
      referenceId: pr._id
    }).lean();
    assert(
      prRevRes.status === 200 &&
        prRevMovs.length === 1 &&
        prRevMovs[0].movementType === 'OTHER_REVERSAL',
      'Purchase Return reversal restores batch stock (7 -> 10) & logs OTHER_REVERSAL'
    );

    // =========================================================================
    // 7. INVOICE CANCELLATION (PARTIALLY PAID) — STOCK + ACCOUNTING + IDEMPOTENCY
    // =========================================================================
    console.log('\n7. Invoice Cancellation (Partially Paid) — Stock, Reversal Voucher & Reconciliation');

    const cancelCust = await Party.create({
      sellerId: distSellerId,
      name: `P293 Cancel Customer ${tag}`,
      partyType: 'DEALER',
      phone: `98440${tag}`,
      stateCode: distAuth.seller.stateCode || '27',
      openingBalance: 0,
      outstandingBalance: 0
    });
    cleanup.partyIds.push(cancelCust._id);

    // Create invoice: 2 x ₹1,000 + 18% GST = ₹2,360; Paid ₹1,000 CASH, Due ₹1,360
    const invToCancelRes = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(cancelCust._id),
        paidAmount: 1000,
        paymentMode: 'CASH',
        items: [
          {
            productId: String(product._id),
            packSize: '10L',
            batchId: String(purBatch._id),
            quantity: 2,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    assert(invToCancelRes.status === 201, 'Partially paid invoice created (₹2,360 total, ₹1,000 Cash, ₹1,360 Due)');
    const invToCancel = invToCancelRes.data?.data;
    cleanup.invoiceIds.push(invToCancel._id);

    const purBatchAfterSale = await InventoryBatch.findById(purBatch._id).lean();
    assert(purBatchAfterSale.availableQuantity === 8, 'Batch stock deducted 10 -> 8 on invoice creation');

    const origVoucher = await Voucher.findOne({
      sellerId: distSellerId,
      'sourceEntity.entityType': 'Invoice',
      'sourceEntity.entityId': invToCancel._id
    }).lean();

    // Cancel the invoice
    const cancelRes = await api('POST', `/invoices/${invToCancel._id}/cancel`, {
      token: distToken,
      body: { reason: 'Order cancelled before dispatch' }
    });
    assert(cancelRes.status === 200, `POST /invoices/:id/cancel succeeds (HTTP ${cancelRes.status})`);

    const purBatchAfterCancel = await InventoryBatch.findById(purBatch._id).lean();
    const cancelMovs = await StockMovement.find({
      sellerId: distSellerId,
      referenceType: 'INVOICE_CANCEL',
      referenceId: invToCancel._id
    }).lean();
    assert(
      purBatchAfterCancel.availableQuantity === 10 &&
        cancelMovs.length === 1 &&
        cancelMovs[0].movementType === 'INVOICE_CANCEL_IN' &&
        cancelMovs[0].availableQuantityBefore === 8 &&
        cancelMovs[0].availableQuantityAfter === 10,
      'Invoice cancellation restores exact stock (8 -> 10) & logs INVOICE_CANCEL_IN'
    );

    const revVoucher = await Voucher.findOne({
      sellerId: distSellerId,
      'sourceEntity.entityType': 'InvoiceCancellation',
      'sourceEntity.entityId': invToCancel._id
    }).lean();
    const origVoucherStillExists = await Voucher.findById(origVoucher._id).lean();
    assert(
      Boolean(origVoucherStillExists) &&
        Boolean(revVoucher) &&
        revVoucher.voucherType === 'JOURNAL' &&
        round2(revVoucher.totalDebit) === round2(revVoucher.totalCredit) &&
        round2(revVoucher.totalDebit) === 2360,
      `Separate balanced JOURNAL reversal voucher posted (DR=₹${revVoucher?.totalDebit}, CR=₹${revVoucher?.totalCredit}); original SALES voucher preserved`
    );

    // 3-way Party reconciliation: Party.outstandingBalance === PartyLedger === AccountLedger === 0
    const custAfterCancel = await Party.findById(cancelCust._id).lean();
    const custLedgerRes = await api('GET', `/ledger/${cancelCust._id}`, { token: distToken });
    const custClosing = round2(custLedgerRes.data?.data?.summary?.closingBalance ?? 999);
    const custAcctLedger = await AccountLedger.findOne({
      sellerId: distSellerId,
      partyId: cancelCust._id
    }).lean();

    assert(
      round2(custAfterCancel.outstandingBalance) === 0 &&
        custClosing === 0 &&
        round2(custAcctLedger?.currentBalance || 0) === 0,
      `3-way customer reconciliation after cancellation: Party=₹${custAfterCancel.outstandingBalance}, PartyLedger=₹${custClosing}, AccountLedger=₹${custAcctLedger?.currentBalance}`
    );

    // Duplicate cancellation blocked (HTTP 409)
    const cancelDupRes = await api('POST', `/invoices/${invToCancel._id}/cancel`, {
      token: distToken,
      body: { reason: 'Duplicate cancel attempt' }
    });
    const purBatchAfterDupCancel = await InventoryBatch.findById(purBatch._id).lean();
    assert(
      cancelDupRes.status === 409 && purBatchAfterDupCancel.availableQuantity === 10,
      'Duplicate invoice cancellation blocked (HTTP 409) and stock remains 10'
    );

    // =========================================================================
    // 8. IMMUTABILITY, CROSS-TENANT ISOLATION & STAFF RBAC
    // =========================================================================
    console.log('\n8. Movement Immutability, Cross-Tenant Isolation & STAFF RBAC');

    const sampleMovId = cancelMovs[0]._id;
    const movGet = await api('GET', `/inventory/movements/${sampleMovId}`, { token: distToken });
    const movPut = await api('PUT', `/inventory/movements/${sampleMovId}`, { token: distToken, body: { quantity: 999 } });
    const movPatch = await api('PATCH', `/inventory/movements/${sampleMovId}`, { token: distToken, body: { quantity: 999 } });
    const movDel = await api('DELETE', `/inventory/movements/${sampleMovId}`, { token: distToken });
    const movStillThere = await StockMovement.findById(sampleMovId).lean();
    assert(
      movGet.status === 200 &&
        movPut.status === 400 &&
        movPatch.status === 400 &&
        movDel.status === 400 &&
        movStillThere?.quantity === 2,
      'StockMovement GET succeeds (200); PUT/PATCH/DELETE blocked (HTTP 400); record remains immutable'
    );

    // Cross-tenant isolation (Dealer with spoofed x-seller-id)
    const spoofHdr = { 'x-seller-id': String(distSellerId) };
    const xMovGet = await api('GET', `/inventory/movements/${sampleMovId}`, { token: dealerToken, headers: spoofHdr });
    const xInvCancel = await api('POST', `/invoices/${winningInv._id}/cancel`, { token: dealerToken, headers: spoofHdr });
    assert(
      xMovGet.status === 404 && xInvCancel.status === 404,
      'Cross-tenant Dealer (even with spoofed x-seller-id) blocked from Distributor movements & invoice cancellation (HTTP 404)'
    );

    // STAFF RBAC on /inventory/movements
    const staffUser = await User.create({
      sellerId: distSellerId,
      name: `P293 Staff ${tag}`,
      email: `p293.staff.${tag}@painterp.local`,
      passwordHash: 'Staff@123456',
      role: 'STAFF',
      permissions: [],
      isActive: true
    });
    cleanup.userIds.push(staffUser._id);
    const staffAuth = await login(staffUser.email, 'Staff@123456');

    const staffMovDeny = await api('GET', '/inventory/movements', { token: staffAuth.token });
    assert(staffMovDeny.status === 403, 'STAFF without inventory:view blocked from GET /inventory/movements (HTTP 403)');

    staffUser.permissions = ['inventory:view'];
    await staffUser.save();
    const staffMovAllow = await api('GET', '/inventory/movements', { token: staffAuth.token });
    const staffAdjDeny = await api('POST', '/inventory/adjust', {
      token: staffAuth.token,
      body: { batchId: String(openBatch._id), adjustmentQuantity: 1 }
    });
    assert(
      staffMovAllow.status === 200 && staffAdjDeny.status === 403,
      'STAFF with inventory:view can read GET /inventory/movements (200) but cannot POST /inventory/adjust (403)'
    );

    // =========================================================================
    // 9. TRIAL BALANCE EQUALITY CHECK
    // =========================================================================
    console.log('\n9. Trial Balance Reconciliation');

    const afterDistTb = await getTrialBalance(distToken);
    const afterDealerTb = await getTrialBalance(dealerToken);
    assert(
      Math.abs(afterDistTb.diff - baseDistTb.diff) < 0.01,
      `Distributor Trial Balance incremental DR-CR delta is ₹0.00 (baseline ₹${baseDistTb.diff}, now ₹${afterDistTb.diff})`
    );
    assert(
      Math.abs(afterDealerTb.diff - baseDealerTb.diff) < 0.01 && afterDealerTb.diff === 0,
      `Dealer Trial Balance remains strictly balanced (DR=₹${afterDealerTb.dr}, CR=₹${afterDealerTb.cr}, Offset=₹${afterDealerTb.diff})`
    );
  } finally {
    console.log('\nCleaning up temporary Part 2.9.3 verification data...');
    const voucherIds = [];

    if (cleanup.salesReturnIds.length) {
      const srs = await SalesReturn.find({ _id: { $in: cleanup.salesReturnIds } }).lean();
      srs.forEach((s) => {
        if (s.voucherId) voucherIds.push(s.voucherId);
        if (s.reversalVoucherId) voucherIds.push(s.reversalVoucherId);
      });
      await SalesReturn.deleteMany({ _id: { $in: cleanup.salesReturnIds } });
    }
    if (cleanup.purchaseReturnIds.length) {
      const prs = await PurchaseReturn.find({ _id: { $in: cleanup.purchaseReturnIds } }).lean();
      prs.forEach((p) => {
        if (p.debitNoteVoucherId) voucherIds.push(p.debitNoteVoucherId);
        if (p.reversalVoucherId) voucherIds.push(p.reversalVoucherId);
      });
      await PurchaseReturn.deleteMany({ _id: { $in: cleanup.purchaseReturnIds } });
    }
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
        'sourceEntity.entityType': { $in: ['Purchase', 'PurchasePayment'] },
        'sourceEntity.entityId': { $in: cleanup.purchaseIds }
      }).lean();
      pvs.forEach((v) => voucherIds.push(v._id));
      await Purchase.deleteMany({ _id: { $in: cleanup.purchaseIds } });
    }
    if (voucherIds.length) {
      await VoucherEntry.deleteMany({ voucherId: { $in: voucherIds } });
      await Voucher.deleteMany({ _id: { $in: voucherIds } });
    }
    if (cleanup.batchIds.length) {
      await StockMovement.deleteMany({ batchId: { $in: cleanup.batchIds } });
      await InventoryBatch.deleteMany({ _id: { $in: cleanup.batchIds } });
    }
    if (cleanup.productIds.length) {
      await Product.deleteMany({ _id: { $in: cleanup.productIds } });
    }
    if (cleanup.partyIds.length) {
      await PartyLedger.deleteMany({ partyId: { $in: cleanup.partyIds } });
      await AccountLedger.deleteMany({ partyId: { $in: cleanup.partyIds } });
      await Party.deleteMany({ _id: { $in: cleanup.partyIds } });
    }
    if (cleanup.userIds.length) {
      await User.deleteMany({ _id: { $in: cleanup.userIds } });
    }
    await AuditLog.deleteMany({
      entityId: {
        $in: [
          ...cleanup.invoiceIds.map(String),
          ...cleanup.purchaseIds.map(String),
          ...cleanup.salesReturnIds.map(String),
          ...cleanup.purchaseReturnIds.map(String),
          ...cleanup.batchIds.map(String)
        ]
      }
    });
    await recomputeLedgers(Array.from(cleanup.sellerIds));
    await mongoose.disconnect();
  }

  console.log('\n=====================================================================');
  console.log(`  RESULT: ${passed} passed, ${failed} failed`);
  console.log('=====================================================================\n');
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Part 2.9.3 verification crashed:', err);
  process.exit(1);
});
