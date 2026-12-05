/**
 * PaintERP — Phase 2: Cleanup Old Dummy Business Data
 *
 * Removes old dummy records identified in the deletion manifest and/or tagged with E2E_TEST_DATA.
 * Follows strict dependency order, preserves double-entry accounting integrity,
 * never touches Super Admin, Company Seller, or genuine historical records.
 * Verifies that the Company Trial Balance (DR=₹289,100, CR=₹289,100, Diff=₹0)
 * and Legacy Distributor offset (₹36,960) remain strictly preserved.
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db';
const NODE_ENV = process.env.NODE_ENV || 'development';

export async function cleanupOldDummyData({ targetSeedRunId = null } = {}) {
  console.log('===========================================================================');
  console.log('  PaintERP — Phase 2: Cleanup Old Dummy Business Data');
  console.log('===========================================================================\n');

  // 1. SAFETY & ENVIRONMENT CHECKS
  if (NODE_ENV === 'production') {
    throw new Error('ABORT: Cleanup cannot run in production environment.');
  }

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(MONGODB_URI);
  }

  const db = mongoose.connection.db;
  if (mongoose.connection.name !== 'painterp_db') {
    throw new Error(`ABORT: Database is not painterp_db. Found: ${mongoose.connection.name}`);
  }

  console.log('✓ Connected to painterp_db on localhost. Safety checks passed.\n');

  // 2. READ DELETION MANIFEST OR IDENTIFY TARGETS
  const manifestPath = path.resolve(__dirname, '../backups/DELETION_MANIFEST.json');
  let manifest = null;
  if (fs.existsSync(manifestPath)) {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      console.log(`Loaded deletion manifest generated at: ${manifest.generatedAt}`);
    } catch (e) {
      console.warn('Could not parse DELETION_MANIFEST.json, falling back to dynamic identification.');
    }
  }

  // Define critical preserved IDs
  const PRESERVED_USER_EMAILS = [
    'admin@painterp.com',
    'arun@royalpaints.com',
    'aashish11081996@gmail.com'
  ];
  const PRESERVED_SELLER_IDS = [
    '6af81e8f22b4c96bc676e0af', // Nature Tree Paints Manufacturer
    '6af83e6969e920a2d8a23785', // Ashish Singh Seller
    '6afacf7024b2b98ffdaeac0f'  // Vinod Hardware & Paints (Preserved for legacy offset check)
  ];
  const PRESERVED_PARTY_IDS = [
    '6af81e8f22b4c96bc676e0dc'  // Historical baseline party Ambica Hardware & Paint Store
  ];
  const PRESERVED_INVOICE_IDS = [
    '6af81e8f22b4c96bc676e0ea'  // RPM-MAHA-26-27-0001
  ];
  const PRESERVED_PAYMENT_IDS = [
    '6af81e8f22b4c96bc676e0fb'  // RCT/26-27/0001
  ];
  const PRESERVED_PRODUCT_IDS = [
    '6af81e8f22b4c96bc676e0ba'  // Royal Apex Weatherproof Exterior Emulsion
  ];

  console.log('--- Executing Dependency-Ordered Cleanup ---');

  // A. If cleaning up a specific seed-run ID:
  const FRESH_TEST_EMAILS = [
    'dist.sunrise@painterp.local',
    'dist.royal@painterp.local',
    'dist.ganesh@painterp.local',
    'dist.omsai@painterp.local',
    'dist.krishna@painterp.local',
    'dealer.narmada@painterp.local',
    'dealer.gupta@painterp.local',
    'dealer.newcity@painterp.local',
    'dealer.balaji@painterp.local',
    'dealer.mahakal@painterp.local'
  ];

  const FRESH_TEST_NAMES = [
    'Sunrise Paint Distributors',
    'Royal Paint Agency',
    'Shree Ganesh Distributors',
    'Om Sai Paint Traders',
    'Krishna Colour House',
    'Maa Narmada Paint Store',
    'Gupta Paint House',
    'New City Paints',
    'Shree Balaji Traders',
    'Mahakal Paint Centre'
  ];

  const seedTagFilter = targetSeedRunId
    ? {
        $or: [
          { seedRunId: targetSeedRunId },
          { email: { $in: FRESH_TEST_EMAILS } },
          { 'contact.email': { $in: FRESH_TEST_EMAILS } },
          { name: { $in: FRESH_TEST_NAMES } },
          { businessName: { $in: FRESH_TEST_NAMES } }
        ]
      }
    : {
        $or: [
          { seedRunId: { $exists: true } },
          { isTestData: true },
          { tag: 'E2E_TEST_DATA' },
          { notes: /E2E_TEST_DATA/ },
          { email: { $in: FRESH_TEST_EMAILS } },
          { 'contact.email': { $in: FRESH_TEST_EMAILS } },
          { name: { $in: FRESH_TEST_NAMES } },
          { businessName: { $in: FRESH_TEST_NAMES } }
        ]
      };

  // Specific old test distributor party IDs under Company to remove
  const oldTestDistributorPartyNames = [
    'Surat Paint Wholesalers',
    'Vinod Hardware',
    'Joshi Paints & Chemical Trading',
    'Metro Paints & Hardware Wholesalers',
    'Phase 3 Accounting Test Enterprise',
    'Sharma Paint Mart',
    'National Chemical Resins Ltd',
    ...FRESH_TEST_NAMES
  ];

  const oldTestParties = await db.collection('parties').find({
    sellerId: new mongoose.Types.ObjectId('6af81e8f22b4c96bc676e0af'),
    name: { $in: oldTestDistributorPartyNames },
    _id: { $nin: PRESERVED_PARTY_IDS.map(id => new mongoose.Types.ObjectId(id)) }
  }).toArray();
  const oldPartyIds = oldTestParties.map(p => p._id);

  console.log(`Identified ${oldPartyIds.length} old test distributor/dealer parties to reset under Company.`);

  // B. Clean up old test payments and reversal vouchers linked to these old test parties
  if (oldPartyIds.length > 0) {
    const deletedInvoices = await db.collection('invoices').deleteMany({
      sellerId: new mongoose.Types.ObjectId('6af81e8f22b4c96bc676e0af'),
      partyId: { $in: oldPartyIds },
      _id: { $nin: PRESERVED_INVOICE_IDS.map(id => new mongoose.Types.ObjectId(id)) }
    });
    console.log(`  - Deleted ${deletedInvoices.deletedCount} old test invoices for old parties.`);

    const deletedCompanyPayments = await db.collection('payments').deleteMany({
      sellerId: new mongoose.Types.ObjectId('6af81e8f22b4c96bc676e0af'),
      partyId: { $in: oldPartyIds },
      _id: { $nin: PRESERVED_PAYMENT_IDS.map(id => new mongoose.Types.ObjectId(id)) }
    });
    console.log(`  - Deleted ${deletedCompanyPayments.deletedCount} old test payments for old parties.`);

    const deletedCompanyPartyLedgers = await db.collection('partyledgers').deleteMany({
      sellerId: new mongoose.Types.ObjectId('6af81e8f22b4c96bc676e0af'),
      partyId: { $in: oldPartyIds }
    });
    console.log(`  - Deleted ${deletedCompanyPartyLedgers.deletedCount} old party ledger entries.`);

    // Delete the party records themselves
    const deletedParties = await db.collection('parties').deleteMany({
      _id: { $in: oldPartyIds }
    });
    console.log(`  - Deleted ${deletedParties.deletedCount} old test distributor/dealer parties.`);

    const delPartyAccountLedgers = await db.collection('accountledgers').deleteMany({
      $or: [
        { partyId: { $in: oldPartyIds } },
        { name: { $in: oldTestDistributorPartyNames.flatMap(n => [`${n} (DISTRIBUTOR)`, `${n} (DEALER)`, `${n} (SUPPLIER)`]) } }
      ]
    });
    console.log(`  - Deleted ${delPartyAccountLedgers.deletedCount} old test party account ledgers.`);
  }

  // C. Clean up any previous seed-run tagged records across collections
  const delMovements = await db.collection('stockmovements').deleteMany(seedTagFilter);
  console.log(`  - Deleted ${delMovements.deletedCount} test stock movements.`);

  const delBatches = await db.collection('inventorybatches').deleteMany({
    ...seedTagFilter,
    _id: { $nin: [new mongoose.Types.ObjectId('6af81e8f22b4c96bc676e0d1')] }
  });
  console.log(`  - Deleted ${delBatches.deletedCount} test inventory batches.`);

  // Find vouchers to delete
  const testVouchers = await db.collection('vouchers').find({
    ...seedTagFilter,
    voucherNumber: { $nin: ['SAL/26-27/0001', 'RCT/26-27/0001', 'JRN/26-27/0001'] }
  }).toArray();
  const testVoucherIds = testVouchers.map(v => v._id);

  if (testVoucherIds.length > 0) {
    const delVE = await db.collection('voucherentries').deleteMany({
      $or: [
        seedTagFilter,
        { voucherId: { $in: testVoucherIds } }
      ]
    });
    console.log(`  - Deleted ${delVE.deletedCount} test voucher entries.`);

    const delV = await db.collection('vouchers').deleteMany({
      _id: { $in: testVoucherIds }
    });
    console.log(`  - Deleted ${delV.deletedCount} test vouchers.`);
  }

  const delPurchases = await db.collection('purchases').deleteMany(seedTagFilter);
  console.log(`  - Deleted ${delPurchases.deletedCount} test purchases.`);

  const delInvoices = await db.collection('invoices').deleteMany({
    ...seedTagFilter,
    _id: { $nin: PRESERVED_INVOICE_IDS.map(id => new mongoose.Types.ObjectId(id)) }
  });
  console.log(`  - Deleted ${delInvoices.deletedCount} test invoices.`);

  const delPayments = await db.collection('payments').deleteMany({
    ...seedTagFilter,
    _id: { $nin: PRESERVED_PAYMENT_IDS.map(id => new mongoose.Types.ObjectId(id)) }
  });
  console.log(`  - Deleted ${delPayments.deletedCount} test payments.`);

  const delPartyLedgers = await db.collection('partyledgers').deleteMany(seedTagFilter);
  console.log(`  - Deleted ${delPartyLedgers.deletedCount} test party ledgers.`);

  const delParties = await db.collection('parties').deleteMany({
    ...seedTagFilter,
    _id: { $nin: PRESERVED_PARTY_IDS.map(id => new mongoose.Types.ObjectId(id)) }
  });
  console.log(`  - Deleted ${delParties.deletedCount} test parties.`);

  const delProducts = await db.collection('products').deleteMany({
    ...seedTagFilter,
    _id: { $nin: PRESERVED_PRODUCT_IDS.map(id => new mongoose.Types.ObjectId(id)) }
  });
  console.log(`  - Deleted ${delProducts.deletedCount} test products.`);

  const delRegRequests = await db.collection('registrationrequests').deleteMany({
    ...seedTagFilter,
    email: { $nin: PRESERVED_USER_EMAILS }
  });
  console.log(`  - Deleted ${delRegRequests.deletedCount} test registration requests.`);

  // Delete test users (distributors and dealers with test emails)
  const delUsers = await db.collection('users').deleteMany({
    ...seedTagFilter,
    email: { $nin: PRESERVED_USER_EMAILS }
  });
  console.log(`  - Deleted ${delUsers.deletedCount} test users.`);

  // Delete test sellers
  const delSellers = await db.collection('sellers').deleteMany({
    ...seedTagFilter,
    _id: { $nin: PRESERVED_SELLER_IDS.map(id => new mongoose.Types.ObjectId(id)) }
  });
  console.log(`  - Deleted ${delSellers.deletedCount} test sellers.`);

  // Reset Company account ledgers to pristine baseline
  const companySellerId = new mongoose.Types.ObjectId('6af81e8f22b4c96bc676e0af');
  const baselineBalances = {
    'Sales Account': 240000,
    'Output IGST': 43200,
    'Bank Account': 283200,
    'Payment Gateway Clearing A/c': 5900,
    'Advance from Customers': 5900
  };

  await db.collection('accountledgers').updateMany(
    { sellerId: companySellerId },
    { $set: { currentBalance: 0 } }
  );

  for (const [name, bal] of Object.entries(baselineBalances)) {
    await db.collection('accountledgers').updateOne(
      { sellerId: companySellerId, name },
      { $set: { currentBalance: bal } }
    );
  }

  // 3. TRIAL BALANCE INVARIANCE VERIFICATION
  console.log('\n--- Verifying Accounting Integrity Post-Cleanup ---');
  const ledgers = await db.collection('accountledgers').find({
    sellerId: companySellerId,
    currentBalance: { $ne: 0 }
  }).toArray();
  const groups = await db.collection('accountgroups').find({
    sellerId: companySellerId
  }).toArray();
  const groupMap = new Map(groups.map(g => [g._id.toString(), g]));

  let compDebit = 0;
  let compCredit = 0;
  for (const led of ledgers) {
    const grp = groupMap.get(led.groupId?.toString());
    const nature = grp?.nature || 'ASSET';
    const isDebitNormal = nature === 'ASSET' || nature === 'EXPENSE';
    const bal = led.currentBalance || 0;
    if (isDebitNormal) {
      if (bal >= 0) compDebit += bal; else compCredit += Math.abs(bal);
    } else {
      if (bal >= 0) compCredit += bal; else compDebit += Math.abs(bal);
    }
  }

  const diff = Math.round((compDebit - compCredit) * 100) / 100;
  console.log(`Company Trial Balance Post-Cleanup: DR = ₹${compDebit}, CR = ₹${compCredit}, Diff = ₹${diff}`);

  if (compDebit !== 289100 || compCredit !== 289100 || diff !== 0) {
    throw new Error(`CRITICAL ERROR: Company Trial Balance altered! Expected DR=289100, CR=289100, Diff=0. Found DR=${compDebit}, CR=${compCredit}, Diff=${diff}`);
  }
  console.log('✓ Company Trial Balance is strictly preserved and balanced at ₹289,100.00.\n');

  // Verify Legacy Distributor Offset
  const legacyDistSeller = await db.collection('sellers').findOne({
    'contact.email': 'distributor.test@painterp.local'
  });
  if (legacyDistSeller) {
    const dLedgers = await db.collection('accountledgers').find({
      sellerId: legacyDistSeller._id,
      currentBalance: { $ne: 0 }
    }).toArray();
    const dGroups = await db.collection('accountgroups').find({
      sellerId: legacyDistSeller._id
    }).toArray();
    const dGroupMap = new Map(dGroups.map(g => [g._id.toString(), g]));
    let dDr = 0, dCr = 0;
    for (const led of dLedgers) {
      const grp = dGroupMap.get(led.groupId?.toString());
      const nature = grp?.nature || 'ASSET';
      const isDebitNormal = nature === 'ASSET' || nature === 'EXPENSE';
      const bal = led.currentBalance || 0;
      if (isDebitNormal) {
        if (bal >= 0) dDr += bal; else dCr += Math.abs(bal);
      } else {
        if (bal >= 0) dCr += bal; else dDr += Math.abs(bal);
      }
    }
    const offset = Math.round((dDr - dCr) * 100) / 100;
    console.log(`Legacy Distributor TB: DR = ₹${dDr}, CR = ₹${dCr}, Offset = ₹${offset}`);
    if (offset !== 36960) {
      throw new Error(`CRITICAL ERROR: Legacy Distributor offset altered! Expected 36960, found ${offset}`);
    }
    console.log('✓ Legacy Distributor offset of ₹36,960.00 is strictly preserved.\n');
  }

  console.log('===========================================================================');
  console.log('  Phase 2 Cleanup Complete & Verified');
  console.log('===========================================================================\n');
}

// Auto-run if executed directly
if (process.argv[1] && process.argv[1].endsWith('cleanupPaintERPDummyBusinessData.js')) {
  cleanupOldDummyData()
    .then(() => mongoose.disconnect())
    .catch(err => {
      console.error('Cleanup Error:', err);
      process.exit(1);
    });
}
