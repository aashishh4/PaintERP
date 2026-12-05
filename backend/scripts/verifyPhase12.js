import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';
import { Employee } from '../src/models/Employee.js';
import { Attendance } from '../src/models/Attendance.js';
import { PayrollEntry } from '../src/models/PayrollEntry.js';
import { Voucher } from '../src/models/Voucher.js';
import { USER_ROLES, ALL_PERMISSIONS } from '../src/constants/roles.js';
import { seedDefaultChartOfAccounts } from '../src/services/chartOfAccountsService.js';

const TEST_EMAIL = `phase12-test-${Date.now()}@painterp.test`;

async function run() {
  await mongoose.connect(ENV.MONGODB_URI);
  const server = http.createServer(app);

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Setup Test Seller & User
    const testSeller = await Seller.create({
      businessName: 'Phase 12 HR Enterprise',
      tradeName: 'Phase 12 Paints',
      sellerType: 'MANUFACTURER',
      stateCode: '27',
      stateName: 'Maharashtra',
      gstin: '27AABCU9603R1ZT'
    });

    await seedDefaultChartOfAccounts(testSeller._id);

    const testUser = await User.create({
      name: 'Human Resources Director',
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

    console.log('--- TEST 1: POST Register Employee ---');
    const empCode = `EMP-${Date.now().toString().slice(-4)}`;
    const createEmpRes = await fetch(`${baseUrl}/api/v1/payroll/employees`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        employeeCode: empCode,
        name: 'Ganesh Deshmukh',
        phone: '9822334455',
        email: 'ganesh@painterp.com',
        department: 'MANUFACTURING',
        designation: 'Lead Batch Formulation Chemist',
        baseSalary: 45000,
        dailyRate: 1730.77,
        bankDetails: {
          accountNumber: '912345678901',
          ifsc: 'HDFC0000123',
          bankName: 'HDFC Bank'
        }
      })
    });
    const createEmpBody = await createEmpRes.json();
    assert.equal(createEmpRes.status, 201);
    assert.equal(createEmpBody.success, true);
    assert.equal(createEmpBody.data.baseSalary, 45000);
    const employee = createEmpBody.data;
    console.log('✓ Employee registered:', employee.name, 'Code:', employee.employeeCode, 'Salary: ₹45,000');

    console.log('--- TEST 2: POST Record Attendance ---');
    const today = new Date().toISOString().slice(0, 10);
    const attRes = await fetch(`${baseUrl}/api/v1/payroll/attendance`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        date: today,
        records: [
          {
            employeeId: employee._id,
            status: 'PRESENT',
            overtimeHours: 2,
            remarks: 'Supervised weekend tinting shift'
          }
        ]
      })
    });
    const attBody = await attRes.json();
    assert.equal(attRes.status, 200);
    assert.equal(attBody.success, true);
    console.log('✓ Daily attendance recorded with 2 hrs overtime');

    console.log('--- TEST 3: POST Compute Monthly Payroll ---');
    const testMonth = '2026-11';
    const genRes = await fetch(`${baseUrl}/api/v1/payroll/generate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        month: testMonth
      })
    });
    const genBody = await genRes.json();
    assert.equal(genRes.status, 200);
    assert.equal(genBody.success, true);
    const payrollEntry = genBody.data.find((p) => p.employeeCode === employee.employeeCode);
    assert.ok(payrollEntry, 'Payroll entry for employee must exist');
    assert.equal(payrollEntry.month, testMonth);
    assert.ok(payrollEntry.grossSalary > 0);
    assert.ok(payrollEntry.netSalary > 0);
    console.log('✓ Monthly payroll computed. Net Salary: ₹', payrollEntry.netSalary);

    console.log('--- TEST 4: POST Disburse Salary & Verify Double-Entry Voucher ---');
    const disburseRes = await fetch(`${baseUrl}/api/v1/payroll/entries/${payrollEntry._id}/disburse`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        paymentMode: 'BANK_TRANSFER'
      })
    });
    const disburseBody = await disburseRes.json();
    assert.equal(disburseRes.status, 200);
    assert.equal(disburseBody.success, true);
    assert.equal(disburseBody.data.paymentStatus, 'PAID');
    console.log('✓ Salary marked as PAID');

    // Verify double-entry PAYROLL voucher posted
    const payrollVoucher = await Voucher.findOne({
      sellerId: testSeller._id,
      voucherType: 'PAYROLL',
      'sourceEntity.entityId': payrollEntry._id
    });
    assert.ok(payrollVoucher, 'PAYROLL double-entry voucher must be posted');
    assert.equal(payrollVoucher.totalDebit, payrollVoucher.totalCredit);
    assert.equal(payrollVoucher.totalDebit, payrollEntry.grossSalary);
    console.log('✓ Balanced Payroll voucher posted:', payrollVoucher.voucherNumber, 'Dr == Cr: ₹', payrollVoucher.totalDebit);

    // Cleanup
    await Promise.all([
      Seller.deleteOne({ _id: testSeller._id }),
      User.deleteOne({ _id: testUser._id }),
      Employee.deleteMany({ sellerId: testSeller._id }),
      Attendance.deleteMany({ sellerId: testSeller._id }),
      PayrollEntry.deleteMany({ sellerId: testSeller._id }),
      Voucher.deleteMany({ sellerId: testSeller._id })
    ]);

    console.log('\n========================================');
    console.log('✅ ALL PHASE 12 HR & PAYROLL TESTS PASSED!');
    console.log('========================================');
  } finally {
    server.close();
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('❌ Phase 12 Verification Failed:', err);
  process.exit(1);
});
