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
import { Purchase } from '../src/models/Purchase.js';
import { Payment } from '../src/models/Payment.js';
import { AccountGroup } from '../src/models/AccountGroup.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { Voucher } from '../src/models/Voucher.js';
import { VoucherEntry } from '../src/models/VoucherEntry.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { USER_ROLES, ALL_PERMISSIONS } from '../src/constants/roles.js';

const TEST_EMAIL = `phase3-test-${Date.now()}@painterp.test`;

async function run() {
  await mongoose.connect(ENV.MONGODB_URI);
  const server = http.createServer(app);

  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Create Test Seller & Admin User
    const testSeller = await Seller.create({
      businessName: 'Phase 3 Accounting Test Enterprise',
      tradeName: 'Phase 3 Paints',
      sellerType: 'DISTRIBUTOR',
      stateCode: '27',
      stateName: 'Maharashtra',
      gstin: '27AABCU9603R1ZM',
      address: { city: 'Mumbai', state: 'Maharashtra', pincode: '400001' }
    });

    const testUser = await User.create({
      name: 'Phase 3 CA Admin',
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

    console.log('[Test 1] Testing Chart of Accounts initialization...');
    const groupsRes = await fetch(`${baseUrl}/api/v1/accounting/groups`, { headers });
    const groupsBody = await groupsRes.json();
    assert.equal(groupsRes.status, 200);
    assert.ok(groupsBody.data.length >= 25, 'Should seed standard Tally Prime groups');
    console.log(`✓ Seeded ${groupsBody.data.length} standard Account Groups`);

    console.log('[Test 2] Testing standard Account Ledgers retrieval...');
    const ledgersRes = await fetch(`${baseUrl}/api/v1/accounting/ledgers`, { headers });
    const ledgersBody = await ledgersRes.json();
    assert.equal(ledgersRes.status, 200);
    assert.ok(ledgersBody.data.length >= 10, 'Should seed standard default ledgers');
    const cashLedger = ledgersBody.data.find(l => l.name === 'Cash');
    const salesLedger = ledgersBody.data.find(l => l.name === 'Sales Account');
    assert.ok(cashLedger, 'Cash ledger should exist');
    assert.ok(salesLedger, 'Sales Account ledger should exist');
    console.log('✓ Standard ledgers verified:', cashLedger.name, ',', salesLedger.name);

    console.log('[Test 3] Testing manual Journal voucher posting with debit/credit balancing...');
    const bankGroup = groupsBody.data.find(g => g.name === 'Bank Accounts');
    // Create an HDFC Bank ledger
    const createLedgerRes = await fetch(`${baseUrl}/api/v1/accounting/ledgers`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'HDFC Bank Current A/c',
        groupId: bankGroup._id,
        openingBalance: 50000,
        openingBalanceType: 'DR'
      })
    });
    const createLedgerBody = await createLedgerRes.json();
    assert.equal(createLedgerRes.status, 201);
    const bankLedger = createLedgerBody.data;
    console.log('✓ Created Bank ledger:', bankLedger.name);

    // Post a Contra Voucher (Cash Deposit: Dr Bank, Cr Cash)
    const contraRes = await fetch(`${baseUrl}/api/v1/accounting/vouchers`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        voucherType: 'CONTRA',
        voucherDate: new Date().toISOString(),
        referenceNumber: 'DEP-1001',
        narration: 'Cash deposited into HDFC Bank',
        entries: [
          { ledgerId: bankLedger._id, entryType: 'DR', amount: 10000 },
          { ledgerId: cashLedger._id, entryType: 'CR', amount: 10000 }
        ]
      })
    });
    const contraBody = await contraRes.json();
    assert.equal(contraRes.status, 201);
    assert.equal(contraBody.data.voucher.voucherType, 'CONTRA');
    assert.equal(contraBody.data.voucher.totalDebit, 10000);
    assert.equal(contraBody.data.voucher.totalCredit, 10000);
    console.log('✓ Balanced Contra voucher posted:', contraBody.data.voucher.voucherNumber);

    console.log('[Test 4] Testing unbalanced voucher rejection (Dr != Cr)...');
    const unbalRes = await fetch(`${baseUrl}/api/v1/accounting/vouchers`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        voucherType: 'JOURNAL',
        entries: [
          { ledgerId: bankLedger._id, entryType: 'DR', amount: 5000 },
          { ledgerId: cashLedger._id, entryType: 'CR', amount: 4000 }
        ]
      })
    });
    assert.equal(unbalRes.status, 400);
    console.log('✓ Unbalanced voucher correctly rejected with 400 Bad Request');

    console.log('[Test 5] Testing Trial Balance generation...');
    const tbRes = await fetch(`${baseUrl}/api/v1/accounting/reports/trial-balance`, { headers });
    const tbBody = await tbRes.json();
    console.log('Phase 3 Trial Balance data:', JSON.stringify(tbBody.data, null, 2));
    assert.equal(tbRes.status, 200);
    assert.equal(tbBody.data.isBalanced, true);
    assert.equal(tbBody.data.grandTotalDebit, tbBody.data.grandTotalCredit);
    console.log(`✓ Trial Balance is balanced: Total Dr (₹${tbBody.data.grandTotalDebit}) === Total Cr (₹${tbBody.data.grandTotalCredit})`);

    console.log('[Test 6] Testing Profit & Loss and Balance Sheet endpoints...');
    const pnlRes = await fetch(`${baseUrl}/api/v1/accounting/reports/profit-loss`, { headers });
    assert.equal(pnlRes.status, 200);
    const bsRes = await fetch(`${baseUrl}/api/v1/accounting/reports/balance-sheet`, { headers });
    assert.equal(bsRes.status, 200);
    console.log('✓ Profit & Loss and Balance Sheet generated successfully');

    // Cleanup
    await VoucherEntry.deleteMany({ sellerId: testSeller._id });
    await Voucher.deleteMany({ sellerId: testSeller._id });
    await AccountLedger.deleteMany({ sellerId: testSeller._id });
    await AccountGroup.deleteMany({ sellerId: testSeller._id });
    await AuditLog.deleteMany({ sellerId: testSeller._id });
    await User.deleteOne({ _id: testUser._id });
    await Seller.deleteOne({ _id: testSeller._id });

    console.log('\n=============================================');
    console.log(' ALL PHASE 3 AUTOMATED TESTS PASSED SUCCESSFULLY! ');
    console.log('=============================================\n');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
  }
}

run().catch(err => {
  console.error('Phase 3 verification failed:', err);
  process.exit(1);
});
