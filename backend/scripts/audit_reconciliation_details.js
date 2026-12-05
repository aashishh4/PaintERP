import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db';

async function runAudit() {
  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;

  console.log('===============================================================');
  console.log('  PaintERP — Full Count Reconciliation Analysis');
  console.log('===============================================================\n');

  // 0. BACKUP INSPECTION (The state right before cleanup in executeCompleteResetAndFreshSeed.js)
  console.log('=== 0. SAFETY BACKUP AUDIT (True State Before Seed Run) ===');
  const backupPath = path.resolve(__dirname, '../backups/live_backup_2026-11-20T12-30-57-228Z');
  const backupCounts = {};
  if (fs.existsSync(backupPath)) {
    const backupFiles = fs.readdirSync(backupPath);
    for (const f of ['sellers.json', 'users.json', 'parties.json', 'payments.json', 'vouchers.json', 'voucherentries.json', 'invoices.json', 'inventorybatches.json', 'partyledgers.json', 'accountledgers.json', 'accountgroups.json']) {
      if (backupFiles.includes(f)) {
        const data = JSON.parse(fs.readFileSync(path.join(backupPath, f), 'utf8'));
        const colName = f.replace('.json', '');
        backupCounts[colName] = data.length;
        console.log(`  Backup ${colName}: ${data.length}`);
      }
    }
  }

  // 1. SELLERS (Reported Before: 98, Deleted: 95, Created: 10, After: 14)
  console.log('\n=== 1. SELLERS RECONCILIATION ===');
  const sellers = await db.collection('sellers').find({}).toArray();
  console.log(`Total Sellers in DB: ${sellers.length}`);
  const seedSellers = sellers.filter(s => s.seedRunId === 'SEED-20261120-E2E-FRESH');
  const otherSellers = sellers.filter(s => s.seedRunId !== 'SEED-20261120-E2E-FRESH');
  console.log(`- Fresh Seed Sellers (SEED-20261120-E2E-FRESH): ${seedSellers.length}`);
  const distSellers = seedSellers.filter(s => s.sellerType === 'DISTRIBUTOR');
  const dealerSellers = seedSellers.filter(s => s.sellerType === 'DEALER');
  console.log(`  * Fresh Distributors: ${distSellers.length}`);
  distSellers.forEach(s => console.log(`      ID: ${s._id} | Name: ${s.businessName || s.name} | City: ${s.address?.city || s.city}`));
  console.log(`  * Fresh Dealers: ${dealerSellers.length}`);
  dealerSellers.forEach(s => console.log(`      ID: ${s._id} | Name: ${s.businessName || s.name} | City: ${s.address?.city || s.city} | parentDist: ${s.parentDistributorId}`));
  console.log(`- Other / Preserved Sellers: ${otherSellers.length}`);
  otherSellers.forEach(s => console.log(`      ID: ${s._id} | Type: ${s.sellerType} | Name: ${s.businessName || s.name} | CreatedAt: ${s.createdAt}`));

  // 2. USERS (Reported Before: 100, Deleted: 97, Created: 10, After: 15)
  console.log('\n=== 2. USERS RECONCILIATION ===');
  const users = await db.collection('users').find({}).toArray();
  console.log(`Total Users in DB: ${users.length}`);
  const seedUsers = users.filter(u => u.seedRunId === 'SEED-20261120-E2E-FRESH');
  const otherUsers = users.filter(u => u.seedRunId !== 'SEED-20261120-E2E-FRESH');
  console.log(`- Seed Users (SEED-20261120-E2E-FRESH): ${seedUsers.length}`);
  seedUsers.forEach(u => console.log(`      ID: ${u._id} | Role: ${u.role} | Email: ${u.email} | Name: ${u.name}`));
  console.log(`- Other / Preserved Users: ${otherUsers.length}`);
  otherUsers.forEach(u => console.log(`      ID: ${u._id} | Role: ${u.role} | Email: ${u.email} | Name: ${u.name} | CreatedAt: ${u.createdAt}`));

  // 3. INVOICES (Reported Before: 53, Deleted: 52, Created: 12, After: 13)
  console.log('\n=== 3. INVOICES RECONCILIATION ===');
  const invoices = await db.collection('invoices').find({}).toArray();
  console.log(`Total Invoices in DB: ${invoices.length}`);
  const seedInvoices = invoices.filter(i => i.seedRunId === 'SEED-20261120-E2E-FRESH');
  const otherInvoices = invoices.filter(i => i.seedRunId !== 'SEED-20261120-E2E-FRESH');
  console.log(`- Seed Invoices (SEED-20261120-E2E-FRESH): ${seedInvoices.length}`);
  seedInvoices.forEach(i => console.log(`      ID: ${i._id} | No: ${i.invoiceNumber} | Total: ₹${i.grandTotal || i.totalAmount} | Due: ${i.dueDate?.toISOString().slice(0, 10)} | Party: ${i.partyId}`));
  console.log(`- Other / Preserved Invoices: ${otherInvoices.length}`);
  otherInvoices.forEach(i => console.log(`      ID: ${i._id} | No: ${i.invoiceNumber} | Total: ₹${i.grandTotal || i.totalAmount} | Due: ${i.dueDate?.toISOString().slice(0, 10)} | Party: ${i.partyId} | CreatedAt: ${i.createdAt}`));

  // 4. PAYMENTS (Reported Before: 35, Deleted: 28, Created: 8, After: 18)
  console.log('\n=== 4. PAYMENTS RECONCILIATION ===');
  const payments = await db.collection('payments').find({}).toArray();
  console.log(`Total Payments in DB: ${payments.length}`);
  const seedPayments = payments.filter(p => p.seedRunId === 'SEED-20261120-E2E-FRESH');
  const otherPayments = payments.filter(p => p.seedRunId !== 'SEED-20261120-E2E-FRESH');
  console.log(`- Seed Payments (SEED-20261120-E2E-FRESH): ${seedPayments.length}`);
  seedPayments.forEach(p => console.log(`      ID: ${p._id} | Voucher: ${p.voucherNumber} | Amount: ₹${p.amount} | Mode: ${p.paymentMode} | Party: ${p.partyId} | Seller: ${p.sellerId}`));
  console.log(`- Other Payments in DB: ${otherPayments.length}`);
  otherPayments.forEach(p => console.log(`      ID: ${p._id} | Voucher: ${p.voucherNumber} | Amount: ₹${p.amount} | Mode: ${p.paymentMode} | Party: ${p.partyId} | Seller: ${p.sellerId} | CreatedAt: ${p.createdAt}`));

  // 5. ACCOUNTING VOUCHERS (Reported Before: 192, Deleted: 177, Created: 35, After: 51)
  console.log('\n=== 5. ACCOUNTING VOUCHERS RECONCILIATION ===');
  const vouchers = await db.collection('vouchers').find({}).toArray();
  console.log(`Total Vouchers in DB: ${vouchers.length}`);
  const seedVouchers = vouchers.filter(v => v.seedRunId === 'SEED-20261120-E2E-FRESH');
  const otherVouchers = vouchers.filter(v => v.seedRunId !== 'SEED-20261120-E2E-FRESH');
  console.log(`- Seed Vouchers (SEED-20261120-E2E-FRESH): ${seedVouchers.length}`);
  seedVouchers.forEach(v => console.log(`      ID: ${v._id} | No: ${v.voucherNumber} | Type: ${v.voucherType} | Seller: ${v.sellerId}`));
  console.log(`- Other Vouchers in DB: ${otherVouchers.length}`);
  otherVouchers.forEach(v => console.log(`      ID: ${v._id} | No: ${v.voucherNumber} | Type: ${v.voucherType} | Seller: ${v.sellerId} | CreatedAt: ${v.createdAt}`));

  // 6. VOUCHER ENTRIES (Reported Before: 545, Deleted: 452, Created: 110, After: 193)
  console.log('\n=== 6. VOUCHER ENTRIES RECONCILIATION ===');
  const voucherEntries = await db.collection('voucherentries').find({}).toArray();
  console.log(`Total Voucher Entries in DB: ${voucherEntries.length}`);
  const seedVE = voucherEntries.filter(ve => ve.seedRunId === 'SEED-20261120-E2E-FRESH');
  const otherVE = voucherEntries.filter(ve => ve.seedRunId !== 'SEED-20261120-E2E-FRESH');
  console.log(`- Voucher Entries with seedRunId 'SEED-20261120-E2E-FRESH': ${seedVE.length}`);
  console.log(`- Voucher Entries without seedRunId: ${otherVE.length}`);

  // Group voucher entries by their parent voucher's seedRunId
  const voucherMap = new Map(vouchers.map(v => [v._id.toString(), v]));
  let entriesForSeedVouchers = 0;
  let entriesForOtherVouchers = 0;
  for (const ve of voucherEntries) {
    const parentVoucher = voucherMap.get(ve.voucherId?.toString());
    if (parentVoucher && parentVoucher.seedRunId === 'SEED-20261120-E2E-FRESH') {
      entriesForSeedVouchers++;
    } else {
      entriesForOtherVouchers++;
    }
  }
  console.log(`- Entries linked to the ${seedVouchers.length} Seed Vouchers: ${entriesForSeedVouchers}`);
  console.log(`- Entries linked to the ${otherVouchers.length} Other Vouchers: ${entriesForOtherVouchers}`);

  // 7. PARTIES (Reported Before: 110, Deleted: 78, Created: 30, After: 63)
  console.log('\n=== 7. PARTIES RECONCILIATION ===');
  const parties = await db.collection('parties').find({}).toArray();
  console.log(`Total Parties in DB: ${parties.length}`);
  const seedParties = parties.filter(p => p.seedRunId === 'SEED-20261120-E2E-FRESH');
  const otherParties = parties.filter(p => p.seedRunId !== 'SEED-20261120-E2E-FRESH');
  console.log(`- Seed Parties (SEED-20261120-E2E-FRESH): ${seedParties.length}`);
  console.log(`- Other Parties in DB: ${otherParties.length}`);
  const partyBySellerMap = {};
  for (const p of otherParties) {
    const sid = p.sellerId ? p.sellerId.toString() : 'NONE';
    partyBySellerMap[sid] = partyBySellerMap[sid] || [];
    partyBySellerMap[sid].push(p);
  }
  for (const [sid, list] of Object.entries(partyBySellerMap)) {
    const sDoc = sellers.find(s => s._id.toString() === sid);
    console.log(`  Seller ${sDoc ? (sDoc.businessName || sDoc.name) : sid} (${sid}): ${list.length} parties`);
    list.slice(0, 5).forEach(p => console.log(`      * [${p.partyType}] ${p.name} (${p._id})`));
    if (list.length > 5) console.log(`      ... and ${list.length - 5} more`);
  }

  // 8. INVENTORY BATCHES (Reported Before: 187, Deleted: 186, Created: 6, After: 7)
  console.log('\n=== 8. INVENTORY BATCHES RECONCILIATION ===');
  const batches = await db.collection('inventorybatches').find({}).toArray();
  console.log(`Total Inventory Batches in DB: ${batches.length}`);
  const seedBatches = batches.filter(b => b.seedRunId === 'SEED-20261120-E2E-FRESH');
  const otherBatches = batches.filter(b => b.seedRunId !== 'SEED-20261120-E2E-FRESH');
  console.log(`- Seed Batches (SEED-20261120-E2E-FRESH): ${seedBatches.length}`);
  seedBatches.forEach(b => console.log(`      ID: ${b._id} | Batch: ${b.batchNumber} | Product: ${b.productId} | Qty: ${b.quantity}`));
  console.log(`- Other Batches: ${otherBatches.length}`);
  otherBatches.forEach(b => console.log(`      ID: ${b._id} | Batch: ${b.batchNumber} | Product: ${b.productId} | Qty: ${b.quantity} | CreatedAt: ${b.createdAt}`));

  // 9. PARTY LEDGERS
  console.log('\n=== 9. PARTY LEDGERS RECONCILIATION ===');
  const pLedgers = await db.collection('partyledgers').find({}).toArray();
  console.log(`Total Party Ledgers in DB: ${pLedgers.length}`);
  const seedPL = pLedgers.filter(pl => pl.seedRunId === 'SEED-20261120-E2E-FRESH');
  const otherPL = pLedgers.filter(pl => pl.seedRunId !== 'SEED-20261120-E2E-FRESH');
  console.log(`- Seed Party Ledgers (SEED-20261120-E2E-FRESH): ${seedPL.length}`);
  console.log(`- Other Party Ledgers: ${otherPL.length}`);
  otherPL.forEach(pl => console.log(`      ID: ${pl._id} | Ref: ${pl.referenceNumber} | Party: ${pl.partyId} | Type: ${pl.entryType} | CreatedAt: ${pl.createdAt}`));

  // 10. TRIAL BALANCE
  console.log('\n=== 10. TRIAL BALANCE AUDIT ===');
  const companySellerId = new mongoose.Types.ObjectId('6af81e8f22b4c96bc676e0af');
  const ledgers = await db.collection('accountledgers').find({
    sellerId: companySellerId,
    currentBalance: { $ne: 0 }
  }).toArray();
  const groups = await db.collection('accountgroups').find({ sellerId: companySellerId }).toArray();
  const groupMap = new Map(groups.map(g => [g._id.toString(), g]));

  let totalDebit = 0, totalCredit = 0;
  for (const led of ledgers) {
    const grp = groupMap.get(led.groupId?.toString());
    const nature = grp?.nature || 'ASSET';
    const isDebitNormal = nature === 'ASSET' || nature === 'EXPENSE';
    const bal = led.currentBalance || 0;
    if (isDebitNormal) {
      if (bal >= 0) totalDebit += bal; else totalCredit += Math.abs(bal);
    } else {
      if (bal >= 0) totalCredit += bal; else totalDebit += Math.abs(bal);
    }
  }
  const diff = Math.abs(totalDebit - totalCredit);
  console.log(`Company Trial Balance:`);
  console.log(`  Total Debit : ₹${totalDebit.toFixed(2)}`);
  console.log(`  Total Credit: ₹${totalCredit.toFixed(2)}`);
  console.log(`  Difference  : ₹${diff.toFixed(2)} (${diff === 0 ? 'BALANCED' : 'IMBALANCE'})`);

  await mongoose.disconnect();
}

runAudit().catch(err => {
  console.error('Audit Error:', err);
  process.exit(1);
});
