import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';
import { Party } from '../src/models/Party.js';
import { BankAccount } from '../src/models/BankAccount.js';
import { Cheque } from '../src/models/Cheque.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { AccountGroup } from '../src/models/AccountGroup.js';
import { USER_ROLES, ALL_PERMISSIONS } from '../src/constants/roles.js';
import { seedDefaultChartOfAccounts } from '../src/services/chartOfAccountsService.js';

const TEST_EMAIL = `phase9-test-${Date.now()}@painterp.test`;

async function run() {
  await mongoose.connect(ENV.MONGODB_URI);
  const server = http.createServer(app);

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Setup Test Seller & User
    const testSeller = await Seller.create({
      businessName: 'Phase 9 Banking Enterprise',
      tradeName: 'Phase 9 Paints Ltd',
      sellerType: 'DISTRIBUTOR',
      stateCode: '27',
      stateName: 'Maharashtra',
      gstin: '27AABCU9603R1ZQ'
    });

    await seedDefaultChartOfAccounts(testSeller._id);

    const testUser = await User.create({
      name: 'Treasury & Bank Manager',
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

    console.log('--- TEST 1: POST Create Bank Account ---');
    const accNumber = `998877${Date.now().toString().slice(-4)}`;
    const createAccRes = await fetch(`${baseUrl}/api/v1/banking/accounts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        accountName: 'HDFC Current Operating Account',
        bankName: 'HDFC Bank',
        accountNumber: accNumber,
        ifscCode: 'HDFC0000240',
        branchName: 'Fort, Mumbai',
        accountType: 'CURRENT',
        openingBalance: 150000,
        openingBalanceType: 'DR',
        upiId: 'painterp@hdfcbank'
      })
    });
    const createAccBody = await createAccRes.json();
    assert.equal(createAccRes.status, 201);
    assert.equal(createAccBody.success, true);
    assert.equal(createAccBody.data.currentBalance, 150000);
    const bankAccount = createAccBody.data;
    console.log('✓ Bank Account linked:', bankAccount.accountName, 'Balance: ₹150,000');

    // Verify linked AccountLedger was created in "Bank Accounts" group
    const ledger = await AccountLedger.findById(bankAccount.ledgerId);
    assert.ok(ledger, 'Linked AccountLedger must exist');
    assert.equal(ledger.currentBalance, 150000);
    console.log('✓ Linked General Ledger created:', ledger.name, 'Ledger ID:', ledger._id);

    console.log('--- TEST 2: POST Cheques (Issued & Received) ---');
    // Cheque 1: Issued to Supplier (Outward) = ₹30,000
    const issueChequeRes = await fetch(`${baseUrl}/api/v1/banking/cheques`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        chequeNumber: '100201',
        bankAccountId: bankAccount._id,
        partyName: 'Asian Paints Supplier',
        chequeDate: new Date().toISOString(),
        amount: 30000,
        direction: 'ISSUED',
        remarks: 'Advance payment for emulsion'
      })
    });
    const issueBody = await issueChequeRes.json();
    assert.equal(issueChequeRes.status, 201);
    assert.equal(issueBody.data.direction, 'ISSUED');
    const issuedCheque = issueBody.data;
    console.log('✓ Cheque issued:', issuedCheque.chequeNumber, 'Amount: ₹30,000');

    // Cheque 2: Received from Customer (Inward) = ₹10,000
    const receiveChequeRes = await fetch(`${baseUrl}/api/v1/banking/cheques`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        chequeNumber: '654321',
        bankAccountId: bankAccount._id,
        partyName: 'Apex Dealers Pune',
        chequeDate: new Date().toISOString(),
        amount: 10000,
        direction: 'RECEIVED',
        remarks: 'Invoice payment on delivery'
      })
    });
    const receiveBody = await receiveChequeRes.json();
    assert.equal(receiveChequeRes.status, 201);
    assert.equal(receiveBody.data.direction, 'RECEIVED');
    const receivedCheque = receiveBody.data;
    console.log('✓ Cheque received:', receivedCheque.chequeNumber, 'Amount: ₹10,000');

    console.log('--- TEST 3: GET Bank Reconciliation Statement (BRS) ---');
    const brsRes = await fetch(`${baseUrl}/api/v1/banking/reconciliation/${bankAccount._id}`, { headers });
    const brsBody = await brsRes.json();
    assert.equal(brsRes.status, 200);
    assert.equal(brsBody.success, true);
    assert.equal(brsBody.data.bookBalance, 150000);
    assert.equal(brsBody.data.additions.total, 30000);
    assert.equal(brsBody.data.deductions.total, 10000);
    // Estimated Passbook = 150000 + 30000 - 10000 = 170000
    assert.equal(brsBody.data.estimatedPassbookBalance, 170000);
    console.log('✓ BRS Statement calculated accurately: Book=₹150,000, +₹30,000, -₹10,000 => Passbook=₹170,000');

    console.log('--- TEST 4: PATCH Cheque Clearance Lifecycle ---');
    const clearRes = await fetch(`${baseUrl}/api/v1/banking/cheques/${issuedCheque._id}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        status: 'CLEARED',
        clearingDate: new Date().toISOString()
      })
    });
    const clearBody = await clearRes.json();
    assert.equal(clearRes.status, 200);
    assert.equal(clearBody.data.status, 'CLEARED');

    // Verify bank account balance reduced by ₹30,000 (150,000 - 30,000 = 120,000)
    const updatedBank = await BankAccount.findById(bankAccount._id);
    assert.equal(updatedBank.currentBalance, 120000);
    console.log('✓ Cheque cleared and Bank Account balance updated to:', updatedBank.currentBalance);

    // Cleanup
    await Promise.all([
      Seller.deleteOne({ _id: testSeller._id }),
      User.deleteOne({ _id: testUser._id }),
      BankAccount.deleteMany({ sellerId: testSeller._id }),
      Cheque.deleteMany({ sellerId: testSeller._id }),
      AccountLedger.deleteMany({ sellerId: testSeller._id }),
      AccountGroup.deleteMany({ sellerId: testSeller._id })
    ]);

    console.log('\n========================================');
    console.log('✅ ALL PHASE 9 BANKING & BRS TESTS PASSED!');
    console.log('========================================');
  } finally {
    server.close();
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('❌ Phase 9 Verification Failed:', err);
  process.exit(1);
});
