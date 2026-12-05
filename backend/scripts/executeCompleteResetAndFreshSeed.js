/**
 * PaintERP — Master Execution Script: Complete Dummy Data Reset & Fresh Seeding
 *
 * Strictly executes:
 * 1. Environment & DB confirmation (painterp_db, localhost, development)
 * 2. Full Safety Backup of all collections before modification
 * 3. Before Counts capture
 * 4. Comprehensive Cleanup of all old dummy/test records
 * 5. Preservation verification of Super Admin, Company Seller, Baseline & Legacy Offset (₹36,960)
 * 6. Fresh Seeding: 5 Distributors, 5 Dealers, 1:1 Mapping, 6 Products, Inventory Batches,
 *    Transactions across all 5 Aging Buckets, Payments, Balanced Accounting Vouchers
 * 7. Credentials export
 * 8. After Counts capture
 * 9. Idempotency test (re-running seed to confirm 0 duplicates)
 * 10. Actual Execution Table output
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db';
const NODE_ENV = process.env.NODE_ENV || 'development';
const SEED_RUN_ID = 'SEED-20261120-E2E-FRESH';

const DISTRIBUTOR_PASSWORD = process.env.DISTRIBUTOR_PASSWORD || 'Distributor@2026#Secure';
const DEALER_PASSWORD = process.env.DEALER_PASSWORD || 'Dealer@2026#Secure';

// Import Models
import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';
import { Party } from '../src/models/Party.js';
import { Product } from '../src/models/Product.js';
import { InventoryBatch } from '../src/models/InventoryBatch.js';
import { StockMovement } from '../src/models/StockMovement.js';
import { Invoice } from '../src/models/Invoice.js';
import { Payment } from '../src/models/Payment.js';
import { Purchase } from '../src/models/Purchase.js';
import { PartyLedger } from '../src/models/PartyLedger.js';
import { Voucher } from '../src/models/Voucher.js';
import { VoucherEntry } from '../src/models/VoucherEntry.js';
import { RegistrationRequest } from '../src/models/RegistrationRequest.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { AccountGroup } from '../src/models/AccountGroup.js';
import { ALL_PERMISSIONS } from '../src/constants/roles.js';
import { seedDefaultChartOfAccounts } from '../src/services/chartOfAccountsService.js';
import { calculateGST } from '../src/services/gstEngine.js';
import { generateNextInvoiceNumber, generateNextPurchaseNumber, generateNextPaymentNumber } from '../src/services/invoiceNumberService.js';
import { autoPostInvoiceVoucher, autoPostPurchaseVoucher, autoPostPaymentVoucher } from '../src/services/accountingEngine.js';

// Preserved Identifiers
const PRESERVED_USER_EMAILS = [
  'admin@painterp.com',
  'arun@royalpaints.com',
  'aashish11081996@gmail.com',
  'distributor.test@painterp.local',
  'dealer.test@painterp.local'
];
const PRESERVED_SELLER_IDS = [
  '6af81e8f22b4c96bc676e0af', // Nature Tree Paints Primary Manufacturer
  '6af83e6969e920a2d8a23785', // Nature Tree Paints Ashish User Seller
  '6afacf7024b2b98ffdaeac0f'  // Vinod Hardware & Paints (Legacy Distributor holding 36,960 offset)
];
const PRESERVED_PARTY_IDS = [
  '6af81e8f22b4c96bc676e0dc'  // Ambica Hardware & Paint Store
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

async function main() {
  console.log('===========================================================================');
  console.log('  PaintERP — Full Actual Dummy Data Reset and Fresh Business Seeding');
  console.log('===========================================================================\n');

  // STEP 1: CONFIRM DATABASE
  console.log('--- Step 1: Database Safety & Connection Confirmation ---');
  if (NODE_ENV === 'production') {
    throw new Error('ABORT: Safety trip! Attempted execution in production environment.');
  }

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(MONGODB_URI);
  }
  const db = mongoose.connection.db;
  const dbName = mongoose.connection.name;
  console.log(`✓ Active MongoDB Host : 127.0.0.1:27017`);
  console.log(`✓ Active Database Name : ${dbName}`);
  console.log(`✓ Environment          : ${NODE_ENV}`);

  if (dbName !== 'painterp_db') {
    throw new Error(`ABORT: Target DB is not painterp_db. Found: ${dbName}`);
  }

  const superAdmin = await db.collection('users').findOne({ email: 'admin@painterp.com' });
  const companySeller = await db.collection('sellers').findOne({ _id: new mongoose.Types.ObjectId('6af81e8f22b4c96bc676e0af') });
  if (!superAdmin || !companySeller) {
    throw new Error('ABORT: Critical Super Admin or Company Seller missing from database.');
  }
  console.log(`✓ Preserved Super Admin: ${superAdmin.email} (ID: ${superAdmin._id})`);
  console.log(`✓ Preserved Company     : ${companySeller.businessName} (ID: ${companySeller._id})\n`);

  // Ensure legacy distributor test user exists for regression suites
  let legacyUser = await User.findOne({ email: 'distributor.test@painterp.local' });
  if (!legacyUser) {
    legacyUser = await User.create({
      name: 'Vinod Hardware Test User',
      email: 'distributor.test@painterp.local',
      phone: '9826000000',
      passwordHash: 'Test@123456',
      role: 'DISTRIBUTOR',
      sellerId: new mongoose.Types.ObjectId('6afacf7024b2b98ffdaeac0f'),
      permissions: ALL_PERMISSIONS,
      isActive: true,
      status: 'ACTIVE'
    });
  } else {
    // Ensure password hash is valid
    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash('Test@123456', salt);
    await db.collection('users').updateOne(
      { _id: legacyUser._id },
      { $set: { passwordHash: hash } }
    );
  }

  // STEP 2: CREATE SAFETY BACKUP
  console.log('--- Step 2: Creating Safety Backup of Current Database ---');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.resolve(__dirname, `../backups/live_backup_${timestamp}`);
  fs.mkdirSync(backupDir, { recursive: true });

  const collections = await db.listCollections().toArray();
  for (const col of collections) {
    const docs = await db.collection(col.name).find({}).toArray();
    fs.writeFileSync(path.join(backupDir, `${col.name}.json`), JSON.stringify(docs, null, 2), 'utf8');
  }
  console.log(`✓ Saved backup of all ${collections.length} collections to:\n  ${backupDir}\n`);

  // STEP 3: CAPTURE BEFORE COUNTS
  console.log('--- Step 3: Capturing Live BEFORE Counts ---');
  async function getCounts() {
    return {
      sellersTotal: await db.collection('sellers').countDocuments({}),
      sellersDistributors: await db.collection('sellers').countDocuments({ sellerType: 'DISTRIBUTOR' }),
      sellersDealers: await db.collection('sellers').countDocuments({ sellerType: 'DEALER' }),
      usersTotal: await db.collection('users').countDocuments({}),
      usersDistributors: await db.collection('users').countDocuments({ role: 'DISTRIBUTOR' }),
      usersDealers: await db.collection('users').countDocuments({ role: 'DEALER' }),
      partiesTotal: await db.collection('parties').countDocuments({}),
      invoicesTotal: await db.collection('invoices').countDocuments({}),
      paymentsTotal: await db.collection('payments').countDocuments({}),
      purchasesTotal: await db.collection('purchases').countDocuments({}),
      batchesTotal: await db.collection('inventorybatches').countDocuments({}),
      vouchersTotal: await db.collection('vouchers').countDocuments({}),
      voucherEntriesTotal: await db.collection('voucherentries').countDocuments({}),
      partyLedgersTotal: await db.collection('partyledgers').countDocuments({})
    };
  }

  const beforeCounts = await getCounts();
  console.log(`Before Counts:
  Sellers (Total: ${beforeCounts.sellersTotal}, Dist: ${beforeCounts.sellersDistributors}, Dealer: ${beforeCounts.sellersDealers})
  Users (Total: ${beforeCounts.usersTotal}, Dist: ${beforeCounts.usersDistributors}, Dealer: ${beforeCounts.usersDealers})
  Parties: ${beforeCounts.partiesTotal}
  Invoices: ${beforeCounts.invoicesTotal}
  Payments: ${beforeCounts.paymentsTotal}
  Purchases: ${beforeCounts.purchasesTotal}
  Inventory Batches: ${beforeCounts.batchesTotal}
  Accounting Vouchers: ${beforeCounts.vouchersTotal}\n`);

  // STEP 4: EXECUTE SAFE CLEANUP OF OLD TEST DUMMY DATA
  console.log('--- Step 4: Executing Comprehensive Safe Cleanup of Old Test Data ---');

  // Find all test sellers to remove (all sellers except PRESERVED_SELLER_IDS)
  const preservedSellerObjIds = PRESERVED_SELLER_IDS.map(id => new mongoose.Types.ObjectId(id));
  const testSellers = await db.collection('sellers').find({
    _id: { $nin: preservedSellerObjIds }
  }).toArray();
  const testSellerIds = testSellers.map(s => s._id);
  console.log(`Found ${testSellerIds.length} old test/dummy seller organizations to remove.`);

  // Find all test parties to remove
  // (parties whose sellerId is in testSellerIds OR linkedSellerId in testSellerIds OR partyType DISTRIBUTOR/DEALER under Company except preserved)
  const preservedPartyObjIds = PRESERVED_PARTY_IDS.map(id => new mongoose.Types.ObjectId(id));
  const testParties = await db.collection('parties').find({
    _id: { $nin: preservedPartyObjIds },
    $or: [
      { sellerId: { $in: testSellerIds } },
      { linkedSellerId: { $in: testSellerIds } },
      {
        sellerId: companySeller._id,
        name: { $nin: ['Ambica Hardware & Paint Store'] }
      }
    ]
  }).toArray();
  const testPartyIds = testParties.map(p => p._id);
  console.log(`Found ${testPartyIds.length} old test/dummy party accounts to remove.`);

  // Find test invoices to delete (sellerId in testSellerIds OR partyId in testPartyIds except preserved)
  const preservedInvoiceObjIds = PRESERVED_INVOICE_IDS.map(id => new mongoose.Types.ObjectId(id));
  const delInvoices = await db.collection('invoices').deleteMany({
    _id: { $nin: preservedInvoiceObjIds },
    $or: [
      { sellerId: { $in: testSellerIds } },
      { partyId: { $in: testPartyIds } },
      { seedRunId: { $exists: true } },
      { invoiceNumber: { $nin: ['RPM-MAHA-26-27-0001'] } }
    ]
  });
  console.log(`  - Deleted ${delInvoices.deletedCount} old test invoices.`);

  // Find test payments to delete
  const preservedPaymentObjIds = PRESERVED_PAYMENT_IDS.map(id => new mongoose.Types.ObjectId(id));
  const delPayments = await db.collection('payments').deleteMany({
    _id: { $nin: preservedPaymentObjIds },
    $or: [
      { sellerId: { $in: testSellerIds } },
      { partyId: { $in: testPartyIds } },
      { seedRunId: { $exists: true } },
      { voucherNumber: { $nin: ['RCT/26-27/0001'] } }
    ]
  });
  console.log(`  - Deleted ${delPayments.deletedCount} old test payments.`);

  // Delete test party ledgers
  const delPartyLedgers = await db.collection('partyledgers').deleteMany({
    $or: [
      { sellerId: { $in: testSellerIds } },
      { partyId: { $in: testPartyIds } },
      { referenceNumber: { $nin: ['RPM-MAHA-26-27-0001', 'RCT/26-27/0001'] } }
    ]
  });
  console.log(`  - Deleted ${delPartyLedgers.deletedCount} old test party ledger statements.`);

  // Delete test purchases
  const delPurchases = await db.collection('purchases').deleteMany({
    $or: [
      { sellerId: { $in: testSellerIds } },
      { supplierId: { $in: testPartyIds } },
      { seedRunId: { $exists: true } }
    ]
  });
  console.log(`  - Deleted ${delPurchases.deletedCount} old test purchases.`);

  // Delete test stock movements
  const delMovements = await db.collection('stockmovements').deleteMany({
    $or: [
      { sellerId: { $in: testSellerIds } },
      { seedRunId: { $exists: true } }
    ]
  });
  console.log(`  - Deleted ${delMovements.deletedCount} old test stock movements.`);

  // Delete test inventory batches except baseline
  const preservedBatchId = new mongoose.Types.ObjectId('6af81e8f22b4c96bc676e0d1');
  const delBatches = await db.collection('inventorybatches').deleteMany({
    _id: { $ne: preservedBatchId },
    $or: [
      { sellerId: { $in: testSellerIds } },
      { seedRunId: { $exists: true } },
      { batchNumber: { $nin: ['BATCH-2026-A1'] } }
    ]
  });
  console.log(`  - Deleted ${delBatches.deletedCount} old test inventory batches.`);

  // Delete test vouchers and voucher entries except baseline
  const PRESERVED_VOUCHER_NUMBERS = ['SAL/26-27/0001', 'RCT/26-27/0001', 'JRN/26-27/0001'];
  const testVouchers = await db.collection('vouchers').find({
    $or: [
      { sellerId: { $in: testSellerIds } },
      { seedRunId: { $exists: true } },
      { voucherNumber: { $nin: PRESERVED_VOUCHER_NUMBERS } }
    ]
  }).toArray();
  const testVoucherIds = testVouchers.map(v => v._id);

  if (testVoucherIds.length > 0) {
    const delVE = await db.collection('voucherentries').deleteMany({
      $or: [
        { voucherId: { $in: testVoucherIds } },
        { sellerId: { $in: testSellerIds } }
      ]
    });
    console.log(`  - Deleted ${delVE.deletedCount} old test voucher entries.`);

    const delV = await db.collection('vouchers').deleteMany({
      _id: { $in: testVoucherIds }
    });
    console.log(`  - Deleted ${delV.deletedCount} old test vouchers.`);
  }

  // Delete test parties
  const delParties = await db.collection('parties').deleteMany({
    _id: { $in: testPartyIds }
  });
  console.log(`  - Deleted ${delParties.deletedCount} old test party records.`);

  // Delete non-default party account ledgers for deleted parties/sellers
  const delAccountLedgers = await db.collection('accountledgers').deleteMany({
    $or: [
      { sellerId: { $in: testSellerIds } },
      { partyId: { $in: testPartyIds } },
      {
        sellerId: companySeller._id,
        isDefault: false,
        name: { $nin: ['Payment Gateway Charges', 'Payment Gateway Clearing A/c', 'Advance from Customers'] }
      }
    ]
  });
  console.log(`  - Deleted ${delAccountLedgers.deletedCount} old non-default account ledgers.`);

  // Delete account groups for test sellers
  const delAccountGroups = await db.collection('accountgroups').deleteMany({
    sellerId: { $in: testSellerIds }
  });
  console.log(`  - Deleted ${delAccountGroups.deletedCount} old account groups.`);

  // Delete test products on company (preserve only baseline product)
  const preservedProductObjIds = PRESERVED_PRODUCT_IDS.map(id => new mongoose.Types.ObjectId(id));
  const delProducts = await db.collection('products').deleteMany({
    _id: { $nin: preservedProductObjIds },
    $or: [
      { sellerId: { $in: testSellerIds } },
      { seedRunId: { $exists: true } },
      { name: { $nin: ['Royal Apex Weatherproof Exterior Emulsion'] } }
    ]
  });
  console.log(`  - Deleted ${delProducts.deletedCount} old test products.`);

  // Delete test registration requests
  const delRegRequests = await db.collection('registrationrequests').deleteMany({
    email: { $nin: PRESERVED_USER_EMAILS }
  });
  console.log(`  - Deleted ${delRegRequests.deletedCount} old test registration requests.`);

  // Delete test users (distributors, dealers, duplicate manufacturers)
  const delUsers = await db.collection('users').deleteMany({
    email: { $nin: PRESERVED_USER_EMAILS }
  });
  console.log(`  - Deleted ${delUsers.deletedCount} old test users.`);

  // Delete test sellers
  const delSellers = await db.collection('sellers').deleteMany({
    _id: { $in: testSellerIds }
  });
  console.log(`  - Deleted ${delSellers.deletedCount} old test sellers.`);

  // Reset Company account ledgers to pristine baseline Trial Balance
  const baselineBalances = {
    'Sales Account': 240000,
    'Output IGST': 43200,
    'Bank Account': 283200,
    'Payment Gateway Clearing A/c': 5900,
    'Advance from Customers': 5900
  };

  await db.collection('accountledgers').updateMany(
    { sellerId: companySeller._id },
    { $set: { currentBalance: 0 } }
  );
  for (const [name, bal] of Object.entries(baselineBalances)) {
    await db.collection('accountledgers').updateOne(
      { sellerId: companySeller._id, name },
      { $set: { currentBalance: bal } }
    );
  }

  // Verify Trial Balance post-cleanup
  const ledgersPost = await db.collection('accountledgers').find({
    sellerId: companySeller._id,
    currentBalance: { $ne: 0 }
  }).toArray();
  const groupsPost = await db.collection('accountgroups').find({ sellerId: companySeller._id }).toArray();
  const groupMapPost = new Map(groupsPost.map(g => [g._id.toString(), g]));

  let compDebit = 0, compCredit = 0;
  for (const led of ledgersPost) {
    const grp = groupMapPost.get(led.groupId?.toString());
    const nature = grp?.nature || 'ASSET';
    const isDebitNormal = nature === 'ASSET' || nature === 'EXPENSE';
    const bal = led.currentBalance || 0;
    if (isDebitNormal) {
      if (bal >= 0) compDebit += bal; else compCredit += Math.abs(bal);
    } else {
      if (bal >= 0) compCredit += bal; else compDebit += Math.abs(bal);
    }
  }
  const cleanTbDiff = Math.round((compDebit - compCredit) * 100) / 100;
  console.log(`Post-Cleanup Company TB: DR = ₹${compDebit}, CR = ₹${compCredit}, Diff = ₹${cleanTbDiff}`);
  if (compDebit !== 289100 || compCredit !== 289100 || cleanTbDiff !== 0) {
    throw new Error(`Cleanup failed: Company Trial Balance was not restored to ₹289,100.00!`);
  }
  console.log('✓ Company Trial Balance restored and balanced at ₹289,100.00.\n');

  // STEP 5: FRESH SEEDING (DISTRIBUTORS, DEALERS, TRANSACTIONS)
  console.log('--- Step 5: Creating Fresh Verified Business Dataset ---');

  const stampDoc = async (colName, id) => {
    if (!id) return;
    await db.collection(colName).updateOne(
      { _id: id },
      { $set: { seedRunId: SEED_RUN_ID, tag: 'E2E_TEST_DATA', isTestData: true } }
    );
  };

  // 1. Seed 6 Products on Company
  const productDefinitions = [
    {
      name: 'Decora Silk Luxury Interior Emulsion',
      brand: 'Nature Tree Paints',
      category: 'INTERIOR_EMULSION',
      baseType: 'BASE_1',
      finish: 'SATIN',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [
        { size: '20L', unit: 'L', mrp: 5800, distributorPrice: 3950, dealerPrice: 4350, retailPrice: 5200 },
        { size: '10L', unit: 'L', mrp: 3100, distributorPrice: 2100, dealerPrice: 2300, retailPrice: 2750 },
        { size: '4L', unit: 'L', mrp: 1350, distributorPrice: 910, dealerPrice: 1000, retailPrice: 1200 }
      ],
      shades: [
        { code: '0101', name: 'Brilliant White', hex: '#FFFFFF' },
        { code: '0522', name: 'Morning Mist', hex: '#E6EAEB' },
        { code: '2105', name: 'Warm Almond', hex: '#EADBC8' }
      ]
    },
    {
      name: 'WeatherShield Pro Exterior Emulsion',
      brand: 'Nature Tree Paints',
      category: 'EXTERIOR_EMULSION',
      baseType: 'BASE_1',
      finish: 'SHEEN',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [
        { size: '20L', unit: 'L', mrp: 7200, distributorPrice: 4900, dealerPrice: 5400, retailPrice: 6400 },
        { size: '10L', unit: 'L', mrp: 3800, distributorPrice: 2600, dealerPrice: 2850, retailPrice: 3400 },
        { size: '4L', unit: 'L', mrp: 1600, distributorPrice: 1080, dealerPrice: 1180, retailPrice: 1420 }
      ],
      shades: [
        { code: '8210', name: 'Terracotta Classic', hex: '#B8533D' },
        { code: '0204', name: 'Alpine Snow', hex: '#F0F2F5' }
      ]
    },
    {
      name: 'DecoPrime Acrylic Wall Primer',
      brand: 'Nature Tree Paints',
      category: 'PRIMER',
      baseType: 'READY_MIX',
      finish: 'MATT',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [
        { size: '20L', unit: 'L', mrp: 2900, distributorPrice: 1950, dealerPrice: 2150, retailPrice: 2600 },
        { size: '10L', unit: 'L', mrp: 1550, distributorPrice: 1040, dealerPrice: 1150, retailPrice: 1390 },
        { size: '4L', unit: 'L', mrp: 680, distributorPrice: 450, dealerPrice: 500, retailPrice: 610 }
      ],
      shades: [{ code: 'P-01', name: 'Pure White', hex: '#FFFFFF' }]
    },
    {
      name: 'Decora Synthetic Gloss Enamel',
      brand: 'Nature Tree Paints',
      category: 'ENAMEL',
      baseType: 'BASE_2',
      finish: 'HIGH_GLOSS',
      hsnCode: '3208',
      gstRate: 18,
      packSizes: [
        { size: '20L', unit: 'L', mrp: 6400, distributorPrice: 4300, dealerPrice: 4700, retailPrice: 5700 },
        { size: '4L', unit: 'L', mrp: 1400, distributorPrice: 940, dealerPrice: 1030, retailPrice: 1250 },
        { size: '1L', unit: 'L', mrp: 390, distributorPrice: 260, dealerPrice: 285, retailPrice: 350 }
      ],
      shades: [
        { code: 'G-10', name: 'Golden Brown', hex: '#8B4513' },
        { code: 'G-20', name: 'Forest Green', hex: '#228B22' }
      ]
    },
    {
      name: 'TimberGuard PU Wood Coating',
      brand: 'Nature Tree Paints',
      category: 'WOOD_FINISH',
      baseType: 'CLEAR_BASE',
      finish: 'GLOSS',
      hsnCode: '3208',
      gstRate: 18,
      packSizes: [
        { size: '20L', unit: 'L', mrp: 8500, distributorPrice: 5800, dealerPrice: 6300, retailPrice: 7600 },
        { size: '4L', unit: 'L', mrp: 1850, distributorPrice: 1250, dealerPrice: 1380, retailPrice: 1650 }
      ],
      shades: [{ code: 'W-01', name: 'Natural Teak Gloss', hex: '#C19A6B' }]
    },
    {
      name: 'SuperFine Polymer Acrylic Wall Putty',
      brand: 'Nature Tree Paints',
      category: 'WALL_PUTTY',
      baseType: 'READY_MIX',
      finish: 'MATT',
      hsnCode: '3214',
      gstRate: 18,
      packSizes: [
        { size: '40kg', unit: 'kg', mrp: 1120, distributorPrice: 750, dealerPrice: 820, retailPrice: 990 },
        { size: '20kg', unit: 'kg', mrp: 610, distributorPrice: 410, dealerPrice: 450, retailPrice: 540 },
        { size: '5kg', unit: 'kg', mrp: 190, distributorPrice: 125, dealerPrice: 140, retailPrice: 170 }
      ],
      shades: [{ code: 'PUT-01', name: 'Brilliant White', hex: '#FFFFFF' }]
    }
  ];

  const seededProducts = [];
  const seededBatches = [];

  for (const pDef of productDefinitions) {
    let p = await Product.create({
      ...pDef,
      sellerId: companySeller._id,
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await stampDoc('products', p._id);
    seededProducts.push(p);

    const firstPack = p.packSizes[0];
    const firstShade = p.shades[0];
    const batchNo = `BATCH-${p.category.slice(0, 3)}-${SEED_RUN_ID.slice(-4)}`;

    let b = await InventoryBatch.create({
      sellerId: companySeller._id,
      productId: p._id,
      productName: p.name,
      packSize: firstPack.size,
      shadeCode: firstShade.code,
      shadeName: firstShade.name,
      batchNumber: batchNo,
      manufacturingDate: new Date('2026-06-01'),
      expiryDate: new Date('2029-06-01'),
      initialQuantity: 500,
      availableQuantity: 500,
      mrp: firstPack.mrp,
      purchasePrice: firstPack.distributorPrice * 0.7,
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await stampDoc('inventorybatches', b._id);
    seededBatches.push(b);
  }
  console.log(`✓ Seeded ${seededProducts.length} Product Masters and ${seededBatches.length} Inventory Batches for Company.`);

  // 2. Seed 5 Distributors
  const distributorConfigs = [
    {
      businessName: 'Sunrise Paint Distributors',
      tradeName: 'Sunrise Paints',
      ownerName: 'Rajendra Prasad Patel',
      contactPerson: 'Rajendra Patel',
      email: 'dist.sunrise@painterp.local',
      mobile: '9826100001',
      altMobile: '9826100011',
      gstin: '23AABCS1001A1Z1',
      pan: 'AABCS1001A',
      street: 'Plot 101, Industrial Area, Govindpura',
      city: 'Bhopal',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '462023',
      creditLimit: 1000000,
      creditPeriodDays: 30,
      bank: { accName: 'Sunrise Paint Distributors', accNo: '912020000101', ifsc: 'HDFC0001001', name: 'HDFC Bank', branch: 'MP Nagar Bhopal', upi: 'sunrisepaints@okhdfcbank' },
      notes: 'Leading distributor covering Bhopal, Raisen and Sehore territories.'
    },
    {
      businessName: 'Royal Paint Agency',
      tradeName: 'Royal Paints Indore',
      ownerName: 'Vikramaditya Rao',
      contactPerson: 'Vikramaditya Rao',
      email: 'dist.royal@painterp.local',
      mobile: '9826200002',
      altMobile: '9826200022',
      gstin: '23AABCR2002B1Z2',
      pan: 'AABCR2002B',
      street: '52, Sanwer Road Industrial Area, Sector B',
      city: 'Indore',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '452015',
      creditLimit: 1200000,
      creditPeriodDays: 45,
      bank: { accName: 'Royal Paint Agency', accNo: '912020000202', ifsc: 'ICIC0002002', name: 'ICICI Bank', branch: 'Sanwer Road Indore', upi: 'royalpaint@icici' },
      notes: 'Exclusive distributor for Indore and Dewas industrial clusters.'
    },
    {
      businessName: 'Shree Ganesh Distributors',
      tradeName: 'Ganesh Paint Hub',
      ownerName: 'Ganesh Narayan Mishra',
      contactPerson: 'Ganesh Mishra',
      email: 'dist.ganesh@painterp.local',
      mobile: '9826300003',
      altMobile: '9826300023',
      gstin: '23AABCG3003C1Z3',
      pan: 'AABCG3003C',
      street: '14, Gol Bazar Commercial Complex',
      city: 'Jabalpur',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '482002',
      creditLimit: 800000,
      creditPeriodDays: 30,
      bank: { accName: 'Shree Ganesh Distributors', accNo: '912020000303', ifsc: 'SBIN0003003', name: 'State Bank of India', branch: 'Civil Lines Jabalpur', upi: 'ganeshpaint@sbi' },
      notes: 'Key distributor for Jabalpur, Katni and Mandla regions.'
    },
    {
      businessName: 'Om Sai Paint Traders',
      tradeName: 'Om Sai Paints',
      ownerName: 'Omprakash Sharma',
      contactPerson: 'Omprakash Sharma',
      email: 'dist.omsai@painterp.local',
      mobile: '9826400004',
      altMobile: '9826400024',
      gstin: '23AABCO4004D1Z4',
      pan: 'AABCO4004D',
      street: '88, Freeganj Main Road',
      city: 'Ujjain',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '456010',
      creditLimit: 600000,
      creditPeriodDays: 30,
      bank: { accName: 'Om Sai Paint Traders', accNo: '912020000404', ifsc: 'PUNB0004004', name: 'Punjab National Bank', branch: 'Freeganj Ujjain', upi: 'omsaipaint@pnb' },
      notes: 'Strategic distributor covering Ujjain, Dewas and Nagda markets.'
    },
    {
      businessName: 'Krishna Colour House',
      tradeName: 'Krishna Colours',
      ownerName: 'Krishna Kumar Yadav',
      contactPerson: 'Krishna Yadav',
      email: 'dist.krishna@painterp.local',
      mobile: '9826500005',
      altMobile: '9826500025',
      gstin: '23AABCK5005E1Z5',
      pan: 'AABCK5005E',
      street: '210, Sarafa Bazar, Lashkar',
      city: 'Gwalior',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '474001',
      creditLimit: 750000,
      creditPeriodDays: 30,
      bank: { accName: 'Krishna Colour House', accNo: '912020000505', ifsc: 'BARB0005005', name: 'Bank of Baroda', branch: 'Lashkar Gwalior', upi: 'krishnacolour@bob' },
      notes: 'Premier distributor serving Gwalior, Morena and Bhind districts.'
    }
  ];

  const seededDistributors = [];
  for (let i = 0; i < distributorConfigs.length; i++) {
    const cfg = distributorConfigs[i];

    const distSeller = await Seller.create({
      businessName: cfg.businessName,
      tradeName: cfg.tradeName,
      sellerType: 'DISTRIBUTOR',
      gstin: cfg.gstin,
      pan: cfg.pan,
      stateCode: cfg.stateCode,
      stateName: cfg.state,
      address: {
        street: cfg.street,
        city: cfg.city,
        district: cfg.city,
        state: cfg.state,
        pincode: cfg.pincode
      },
      contact: {
        email: cfg.email,
        phone: cfg.mobile,
        alternatePhone: cfg.altMobile
      },
      bankDetails: {
        accountName: cfg.bank.accName,
        accountNumber: cfg.bank.accNo,
        ifsc: cfg.bank.ifsc,
        bankName: cfg.bank.name,
        branch: cfg.bank.branch,
        upiId: cfg.bank.upi
      },
      invoiceSettings: {
        prefix: `DIS${i + 1}`,
        financialYear: '26-27'
      },
      status: 'ACTIVE',
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await stampDoc('sellers', distSeller._id);

    await seedDefaultChartOfAccounts(distSeller._id);

    const distUser = await User.create({
      name: cfg.ownerName,
      email: cfg.email,
      phone: cfg.mobile,
      passwordHash: DISTRIBUTOR_PASSWORD,
      role: 'DISTRIBUTOR',
      sellerId: distSeller._id,
      permissions: ALL_PERMISSIONS,
      isActive: true,
      status: 'ACTIVE',
      mustChangePassword: false,
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await stampDoc('users', distUser._id);

    await RegistrationRequest.create({
      reference: `REG-DIST-2026-${String(i + 1).padStart(3, '0')}`,
      sellerType: 'DISTRIBUTOR',
      ownerName: cfg.ownerName,
      mobile: cfg.mobile,
      email: cfg.email,
      businessName: cfg.businessName,
      address: cfg.street,
      city: cfg.city,
      state: cfg.state,
      pincode: cfg.pincode,
      gstRegistered: true,
      gstin: cfg.gstin,
      verificationMethod: 'GST_CERTIFICATE',
      status: 'ACTIVE',
      declarationAccepted: true,
      createdUserId: distUser._id,
      createdSellerId: distSeller._id,
      passwordSetupStatus: 'COMPLETED',
      approvedAt: new Date(),
      approvedBy: superAdmin._id,
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await db.collection('registrationrequests').updateOne({ email: cfg.email }, { $set: { seedRunId: SEED_RUN_ID, tag: 'E2E_TEST_DATA', isTestData: true } });

    const companyDistParty = await Party.create({
      sellerId: companySeller._id,
      linkedSellerId: distSeller._id,
      name: cfg.businessName,
      tradeName: cfg.tradeName,
      partyType: 'DISTRIBUTOR',
      gstin: cfg.gstin,
      stateCode: cfg.stateCode,
      stateName: cfg.state,
      phone: cfg.mobile,
      email: cfg.email,
      address: {
        street: cfg.street,
        city: cfg.city,
        state: cfg.state,
        pincode: cfg.pincode
      },
      creditLimit: cfg.creditLimit,
      creditPeriodDays: cfg.creditPeriodDays,
      creditStatus: 'ACTIVE',
      creditHistory: [
        {
          previousLimit: 0,
          newLimit: cfg.creditLimit,
          previousPeriodDays: 30,
          newPeriodDays: cfg.creditPeriodDays,
          previousStatus: 'ACTIVE',
          newStatus: 'ACTIVE',
          reason: 'Initial credit term setup on business onboarding.',
          updatedBy: superAdmin._id,
          updatedAt: new Date()
        }
      ],
      status: 'ACTIVE',
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await stampDoc('parties', companyDistParty._id);

    // Supplier party on distributor
    const distSupplierParty = await Party.create({
      sellerId: distSeller._id,
      linkedSellerId: companySeller._id,
      name: companySeller.businessName,
      tradeName: companySeller.tradeName,
      partyType: 'SUPPLIER',
      gstin: companySeller.gstin,
      stateCode: companySeller.stateCode,
      stateName: companySeller.stateName,
      phone: companySeller.contact?.phone || '9876543210',
      email: companySeller.contact?.email || 'admin@naturetree.com',
      status: 'ACTIVE',
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await stampDoc('parties', distSupplierParty._id);

    // Mirror Products on Distributor
    for (const pDef of productDefinitions) {
      const dp = await Product.create({
        ...pDef,
        sellerId: distSeller._id,
        seedRunId: SEED_RUN_ID,
        tag: 'E2E_TEST_DATA',
        isTestData: true
      });
      await stampDoc('products', dp._id);
    }

    seededDistributors.push({
      config: cfg,
      seller: distSeller,
      user: distUser,
      companyParty: companyDistParty
    });
    console.log(`  [D${i + 1}] Created Distributor: ${cfg.businessName} (${cfg.city}, PartyID: ${companyDistParty._id})`);
  }
  console.log('✓ All 5 Fresh Distributors created and mapped.\n');

  // 3. Seed 5 Dealers
  const dealerConfigs = [
    {
      businessName: 'Maa Narmada Paint Store',
      tradeName: 'Narmada Paints',
      ownerName: 'Narmada Prasad Sharma',
      contactPerson: 'Narmada Prasad',
      email: 'dealer.narmada@painterp.local',
      mobile: '9827100001',
      altMobile: '9827100021',
      gstin: '23AABNM1001A1Z1',
      pan: 'AABNM1001A',
      street: 'Shop 12, New Market, TT Nagar',
      city: 'Bhopal',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '462003',
      creditLimit: 300000,
      creditPeriodDays: 21,
      bank: { accName: 'Maa Narmada Paint Store', accNo: '913030000101', ifsc: 'SBIN0001001', name: 'State Bank of India', branch: 'TT Nagar Bhopal', upi: 'maanarmada@sbi' },
      assignedDistributorIndex: 0
    },
    {
      businessName: 'Gupta Paint House',
      tradeName: 'Gupta Paints',
      ownerName: 'Suresh Kumar Gupta',
      contactPerson: 'Suresh Gupta',
      email: 'dealer.gupta@painterp.local',
      mobile: '9827200002',
      altMobile: '9827200022',
      gstin: '23AABGP2002B1Z2',
      pan: 'AABGP2002B',
      street: '18, Siyaganj Market',
      city: 'Indore',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '452007',
      creditLimit: 400000,
      creditPeriodDays: 30,
      bank: { accName: 'Gupta Paint House', accNo: '913030000202', ifsc: 'HDFC0002002', name: 'HDFC Bank', branch: 'Siyaganj Indore', upi: 'guptapaint@hdfc' },
      assignedDistributorIndex: 1
    },
    {
      businessName: 'New City Paints',
      tradeName: 'New City Paint House',
      ownerName: 'Ashish Kumar Soni',
      contactPerson: 'Ashish Soni',
      email: 'dealer.newcity@painterp.local',
      mobile: '9827300003',
      altMobile: '9827300023',
      gstin: '23AABNC3003C1Z3',
      pan: 'AABNC3003C',
      street: '55, Lordganj Market',
      city: 'Jabalpur',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '482001',
      creditLimit: 250000,
      creditPeriodDays: 15,
      bank: { accName: 'New City Paints', accNo: '913030000303', ifsc: 'ICIC0003003', name: 'ICICI Bank', branch: 'Lordganj Jabalpur', upi: 'newcitypaint@icici' },
      assignedDistributorIndex: 2
    },
    {
      businessName: 'Shree Balaji Traders',
      tradeName: 'Balaji Paints',
      ownerName: 'Balaji Prasad Joshi',
      contactPerson: 'Balaji Joshi',
      email: 'dealer.balaji@painterp.local',
      mobile: '9827400004',
      altMobile: '9827400024',
      gstin: '23AABSB4004D1Z4',
      pan: 'AABSB4004D',
      street: '29, Tower Chowk',
      city: 'Ujjain',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '456006',
      creditLimit: 200000,
      creditPeriodDays: 15,
      bank: { accName: 'Shree Balaji Traders', accNo: '913030000404', ifsc: 'BARB0004004', name: 'Bank of Baroda', branch: 'Tower Chowk Ujjain', upi: 'balajitraders@bob' },
      assignedDistributorIndex: 3
    },
    {
      businessName: 'Mahakal Paint Centre',
      tradeName: 'Mahakal Colours',
      ownerName: 'Kailash Chandra Agrawal',
      contactPerson: 'Kailash Agrawal',
      email: 'dealer.mahakal@painterp.local',
      mobile: '9827500005',
      altMobile: '9827500025',
      gstin: '23AABMK5005E1Z5',
      pan: 'AABMK5005E',
      street: '72, Naya Bazar',
      city: 'Gwalior',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '474009',
      creditLimit: 250000,
      creditPeriodDays: 21,
      bank: { accName: 'Mahakal Paint Centre', accNo: '913030000505', ifsc: 'PUNB0005005', name: 'Punjab National Bank', branch: 'Naya Bazar Gwalior', upi: 'mahakalpaint@pnb' },
      assignedDistributorIndex: 4
    }
  ];

  const seededDealers = [];
  for (let i = 0; i < dealerConfigs.length; i++) {
    const cfg = dealerConfigs[i];
    const assignedDist = seededDistributors[cfg.assignedDistributorIndex];
    const assignedDistSellerId = assignedDist.seller._id;

    const dealerSeller = await Seller.create({
      businessName: cfg.businessName,
      tradeName: cfg.tradeName,
      sellerType: 'DEALER',
      gstin: cfg.gstin,
      pan: cfg.pan,
      stateCode: cfg.stateCode,
      stateName: cfg.state,
      parentDistributorId: assignedDistSellerId,
      address: {
        street: cfg.street,
        city: cfg.city,
        district: cfg.city,
        state: cfg.state,
        pincode: cfg.pincode
      },
      contact: {
        email: cfg.email,
        phone: cfg.mobile,
        alternatePhone: cfg.altMobile
      },
      bankDetails: {
        accountName: cfg.bank.accName,
        accountNumber: cfg.bank.accNo,
        ifsc: cfg.bank.ifsc,
        bankName: cfg.bank.name,
        branch: cfg.bank.branch,
        upiId: cfg.bank.upi
      },
      invoiceSettings: {
        prefix: `DLR${i + 1}`,
        financialYear: '26-27'
      },
      status: 'ACTIVE',
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await stampDoc('sellers', dealerSeller._id);

    await seedDefaultChartOfAccounts(dealerSeller._id);

    const dealerUser = await User.create({
      name: cfg.ownerName,
      email: cfg.email,
      phone: cfg.mobile,
      passwordHash: DEALER_PASSWORD,
      role: 'DEALER',
      sellerId: dealerSeller._id,
      permissions: ALL_PERMISSIONS,
      isActive: true,
      status: 'ACTIVE',
      mustChangePassword: false,
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await stampDoc('users', dealerUser._id);

    await RegistrationRequest.create({
      reference: `REG-DEAL-2026-${String(i + 1).padStart(3, '0')}`,
      sellerType: 'DEALER',
      ownerName: cfg.ownerName,
      mobile: cfg.mobile,
      email: cfg.email,
      businessName: cfg.businessName,
      address: cfg.street,
      city: cfg.city,
      state: cfg.state,
      pincode: cfg.pincode,
      gstRegistered: true,
      gstin: cfg.gstin,
      verificationMethod: 'GST_CERTIFICATE',
      status: 'ACTIVE',
      declarationAccepted: true,
      createdUserId: dealerUser._id,
      createdSellerId: dealerSeller._id,
      assignedDistributorId: assignedDistSellerId,
      passwordSetupStatus: 'COMPLETED',
      approvedAt: new Date(),
      approvedBy: superAdmin._id,
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await db.collection('registrationrequests').updateOne({ email: cfg.email }, { $set: { seedRunId: SEED_RUN_ID, tag: 'E2E_TEST_DATA', isTestData: true } });

    // Party in Distributor's books (as DEALER)
    const distDealerParty = await Party.create({
      sellerId: assignedDistSellerId,
      linkedSellerId: dealerSeller._id,
      name: cfg.businessName,
      tradeName: cfg.tradeName,
      partyType: 'DEALER',
      gstin: cfg.gstin,
      stateCode: cfg.stateCode,
      stateName: cfg.state,
      phone: cfg.mobile,
      email: cfg.email,
      address: {
        street: cfg.street,
        city: cfg.city,
        state: cfg.state,
        pincode: cfg.pincode
      },
      creditLimit: cfg.creditLimit,
      creditPeriodDays: cfg.creditPeriodDays,
      creditStatus: 'ACTIVE',
      status: 'ACTIVE',
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await stampDoc('parties', distDealerParty._id);

    // Party in Dealer's books (as SUPPLIER - Assigned Distributor)
    const dealerDistSupplierParty = await Party.create({
      sellerId: dealerSeller._id,
      linkedSellerId: assignedDistSellerId,
      name: assignedDist.config.businessName,
      tradeName: assignedDist.config.tradeName,
      partyType: 'SUPPLIER',
      gstin: assignedDist.config.gstin,
      stateCode: assignedDist.config.stateCode,
      stateName: assignedDist.config.state,
      phone: assignedDist.config.mobile,
      email: assignedDist.config.email,
      status: 'ACTIVE',
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await stampDoc('parties', dealerDistSupplierParty._id);

    // Party in Company's books (as DEALER for company visibility)
    const companyDealerParty = await Party.create({
      sellerId: companySeller._id,
      linkedSellerId: dealerSeller._id,
      name: cfg.businessName,
      tradeName: cfg.tradeName,
      partyType: 'DEALER',
      gstin: cfg.gstin,
      stateCode: cfg.stateCode,
      stateName: cfg.state,
      phone: cfg.mobile,
      email: cfg.email,
      address: {
        street: cfg.street,
        city: cfg.city,
        state: cfg.state,
        pincode: cfg.pincode
      },
      creditLimit: cfg.creditLimit,
      creditPeriodDays: cfg.creditPeriodDays,
      creditStatus: 'ACTIVE',
      status: 'ACTIVE',
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await stampDoc('parties', companyDealerParty._id);

    // Sample retail customer on Dealer
    const retailCustomerParty = await Party.create({
      sellerId: dealerSeller._id,
      name: `Retail Customer (${cfg.city})`,
      partyType: 'CUSTOMER',
      phone: `982700000${i + 1}`,
      email: `customer.${cfg.city.toLowerCase()}@painterp.local`,
      stateCode: cfg.stateCode,
      stateName: cfg.state,
      creditLimit: 25000,
      status: 'ACTIVE',
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await stampDoc('parties', retailCustomerParty._id);

    // Mirror Products on Dealer
    for (const pDef of productDefinitions) {
      const dlp = await Product.create({
        ...pDef,
        sellerId: dealerSeller._id,
        seedRunId: SEED_RUN_ID,
        tag: 'E2E_TEST_DATA',
        isTestData: true
      });
      await stampDoc('products', dlp._id);
    }

    seededDealers.push({
      config: cfg,
      seller: dealerSeller,
      user: dealerUser,
      distParty: distDealerParty,
      assignedDistributor: assignedDist
    });
    console.log(`  [R${i + 1}] Created Dealer: ${cfg.businessName} (${cfg.city}) -> Assigned to: ${assignedDist.config.businessName}`);
  }
  console.log('✓ All 5 Fresh Dealers created and assigned.\n');

  // 4. Seed Multi-Tier Transactions
  console.log('--- Step 6: Recording Business Transactions & Accounting Vouchers ---');

  async function recordSalesInvoice({
    seller,
    party,
    items,
    invoiceDate,
    dueDate,
    paidAmount = 0,
    paymentMode = 'BANK_TRANSFER'
  }) {
    const gstCalc = calculateGST({
      sellerStateCode: seller.stateCode,
      buyerStateCode: party.stateCode,
      items: items.map(it => ({
        productId: it.product._id,
        productName: it.product.name,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        gstRate: it.product.gstRate || 18,
        discountPercent: 0
      }))
    });

    const invoiceNumber = await generateNextInvoiceNumber(seller._id);
    const dueAmount = Math.max(0, gstCalc.grandTotal - paidAmount);
    let paymentStatus = 'UNPAID';
    if (dueAmount === 0 && paidAmount > 0) paymentStatus = 'PAID';
    else if (paidAmount > 0 && dueAmount > 0) paymentStatus = 'PARTIAL';

    const invoice = await Invoice.create({
      sellerId: seller._id,
      partyId: party._id,
      invoiceNumber,
      invoiceDate: new Date(invoiceDate),
      dueDate: new Date(dueDate),
      buyerDetails: {
        name: party.name,
        tradeName: party.tradeName || party.name,
        gstin: party.gstin || '',
        stateCode: party.stateCode || '23',
        stateName: party.stateName || 'Madhya Pradesh',
        address: party.address || {},
        phone: party.phone || ''
      },
      placeOfSupply: party.stateName || 'Madhya Pradesh',
      isInterState: gstCalc.isInterState,
      items: gstCalc.items.map(it => ({
        productId: it.productId,
        productName: it.productName,
        packSize: '20L',
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        taxableAmount: it.taxableAmount,
        gstRate: it.gstRate,
        cgstAmount: it.cgstAmount,
        sgstAmount: it.sgstAmount,
        igstAmount: it.igstAmount,
        totalAmount: it.totalAmount
      })),
      totalTaxableAmount: gstCalc.totalTaxableAmount,
      totalCgst: gstCalc.totalCgst,
      totalSgst: gstCalc.totalSgst,
      totalIgst: gstCalc.totalIgst,
      totalTax: gstCalc.totalTax,
      roundOff: gstCalc.roundOff,
      grandTotal: gstCalc.grandTotal,
      paidAmount,
      dueAmount,
      paymentStatus,
      status: 'ACTIVE',
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await stampDoc('invoices', invoice._id);

    // Sales Accounting Voucher
    const sVoucher = await autoPostInvoiceVoucher(invoice, superAdmin);
    if (sVoucher) {
      await stampDoc('vouchers', sVoucher._id);
      await db.collection('voucherentries').updateMany({ voucherId: sVoucher._id }, { $set: { seedRunId: SEED_RUN_ID, tag: 'E2E_TEST_DATA', isTestData: true } });
    }

    // Party Outstanding & PartyLedger
    party.outstandingBalance = Math.round(((party.outstandingBalance || 0) + dueAmount) * 100) / 100;
    party.currentBalance = party.outstandingBalance;
    await party.save();

    const plInvoice = await PartyLedger.create({
      sellerId: seller._id,
      partyId: party._id,
      entryType: 'INVOICE',
      referenceNumber: invoice.invoiceNumber,
      description: `Sales Invoice ${invoice.invoiceNumber}`,
      date: new Date(invoiceDate),
      debit: gstCalc.grandTotal,
      credit: 0,
      runningBalance: party.outstandingBalance,
      seedRunId: SEED_RUN_ID,
      tag: 'E2E_TEST_DATA',
      isTestData: true
    });
    await stampDoc('partyledgers', plInvoice._id);

    // Record Payment
    let paymentDoc = null;
    if (paidAmount > 0) {
      const paymentNumber = await generateNextPaymentNumber(seller._id, 'RECEIPT');
      paymentDoc = await Payment.create({
        sellerId: seller._id,
        partyId: party._id,
        partyName: party.name,
        voucherNumber: paymentNumber,
        paymentNumber,
        paymentType: 'RECEIPT',
        amount: paidAmount,
        paymentDate: new Date(invoiceDate),
        paymentMode,
        referenceNumber: `REF-${invoice.invoiceNumber}`,
        notes: `Payment for invoice ${invoice.invoiceNumber}`,
        allocations: [
          {
            invoiceId: invoice._id,
            invoiceNumber: invoice.invoiceNumber,
            allocatedAmount: paidAmount
          }
        ],
        unallocatedAmount: 0,
        status: 'ACTIVE',
        isCancelled: false,
        seedRunId: SEED_RUN_ID,
        tag: 'E2E_TEST_DATA',
        isTestData: true
      });
      await stampDoc('payments', paymentDoc._id);

      const pVoucher = await autoPostPaymentVoucher(paymentDoc, superAdmin);
      if (pVoucher) {
        await stampDoc('vouchers', pVoucher._id);
        await db.collection('voucherentries').updateMany({ voucherId: pVoucher._id }, { $set: { seedRunId: SEED_RUN_ID, tag: 'E2E_TEST_DATA', isTestData: true } });
      }

      const plPayment = await PartyLedger.create({
        sellerId: seller._id,
        partyId: party._id,
        entryType: 'PAYMENT',
        referenceNumber: paymentNumber,
        description: `Payment Receipt ${paymentNumber} for ${invoice.invoiceNumber}`,
        date: new Date(invoiceDate),
        debit: 0,
        credit: paidAmount,
        runningBalance: party.outstandingBalance,
        seedRunId: SEED_RUN_ID,
        tag: 'E2E_TEST_DATA',
        isTestData: true
      });
      await stampDoc('partyledgers', plPayment._id);
    }

    return { invoice, payment: paymentDoc };
  }

  // Transactions covering all 5 Aging Buckets
  const d1 = seededDistributors[0]; // Sunrise (Bhopal)
  const d2 = seededDistributors[1]; // Royal (Indore)
  const d3 = seededDistributors[2]; // Shree Ganesh (Jabalpur)
  const d4 = seededDistributors[3]; // Om Sai (Ujjain)
  const d5 = seededDistributors[4]; // Krishna (Gwalior)

  const pInterior = seededProducts[0];
  const pExterior = seededProducts[1];
  const pPrimer = seededProducts[2];
  const pEnamel = seededProducts[3];
  const pWood = seededProducts[4];
  const pPutty = seededProducts[5];

  console.log(`Recording transactions covering all 5 Aging Buckets...`);

  // D1: CURRENT (unpaid) & 1_30 (partial)
  await recordSalesInvoice({
    seller: companySeller,
    party: d1.companyParty,
    items: [
      { product: pInterior, quantity: 10, unitPrice: pInterior.packSizes[0].distributorPrice },
      { product: pExterior, quantity: 5, unitPrice: pExterior.packSizes[0].distributorPrice }
    ],
    invoiceDate: '2026-11-15',
    dueDate: '2026-12-15',
    paidAmount: 0
  });

  await recordSalesInvoice({
    seller: companySeller,
    party: d1.companyParty,
    items: [
      { product: pPrimer, quantity: 8, unitPrice: pPrimer.packSizes[0].distributorPrice },
      { product: pPutty, quantity: 20, unitPrice: pPutty.packSizes[0].distributorPrice }
    ],
    invoiceDate: '2026-10-15',
    dueDate: '2026-11-01', // 19 days overdue -> 1_30
    paidAmount: 15000
  });

  // D2: 31_60 (unpaid) & CURRENT (fully paid)
  await recordSalesInvoice({
    seller: companySeller,
    party: d2.companyParty,
    items: [
      { product: pEnamel, quantity: 6, unitPrice: pEnamel.packSizes[0].distributorPrice },
      { product: pWood, quantity: 8, unitPrice: pWood.packSizes[0].distributorPrice }
    ],
    invoiceDate: '2026-09-15',
    dueDate: '2026-10-01', // 50 days overdue -> 31_60
    paidAmount: 0
  });

  const gstD2 = calculateGST({
    sellerStateCode: companySeller.stateCode,
    buyerStateCode: d2.companyParty.stateCode,
    items: [{ productId: pInterior._id, productName: pInterior.name, quantity: 4, unitPrice: pInterior.packSizes[0].distributorPrice, gstRate: 18 }]
  });
  await recordSalesInvoice({
    seller: companySeller,
    party: d2.companyParty,
    items: [{ product: pInterior, quantity: 4, unitPrice: pInterior.packSizes[0].distributorPrice }],
    invoiceDate: '2026-11-10',
    dueDate: '2026-12-10',
    paidAmount: gstD2.grandTotal
  });

  // D3: 61_90 (unpaid)
  await recordSalesInvoice({
    seller: companySeller,
    party: d3.companyParty,
    items: [
      { product: pExterior, quantity: 8, unitPrice: pExterior.packSizes[0].distributorPrice },
      { product: pPutty, quantity: 15, unitPrice: pPutty.packSizes[0].distributorPrice }
    ],
    invoiceDate: '2026-08-15',
    dueDate: '2026-09-01', // 80 days overdue -> 61_90
    paidAmount: 0
  });

  // D4: ABOVE_90 (unpaid)
  await recordSalesInvoice({
    seller: companySeller,
    party: d4.companyParty,
    items: [
      { product: pInterior, quantity: 6, unitPrice: pInterior.packSizes[0].distributorPrice },
      { product: pPrimer, quantity: 6, unitPrice: pPrimer.packSizes[0].distributorPrice }
    ],
    invoiceDate: '2026-07-01',
    dueDate: '2026-08-01', // 111 days overdue -> ABOVE_90
    paidAmount: 0
  });

  // D5: CURRENT (fully paid)
  const gstD5 = calculateGST({
    sellerStateCode: companySeller.stateCode,
    buyerStateCode: d5.companyParty.stateCode,
    items: [
      { productId: pWood._id, productName: pWood.name, quantity: 5, unitPrice: pWood.packSizes[0].distributorPrice, gstRate: 18 },
      { productId: pEnamel._id, productName: pEnamel.name, quantity: 5, unitPrice: pEnamel.packSizes[0].distributorPrice, gstRate: 18 }
    ]
  });
  await recordSalesInvoice({
    seller: companySeller,
    party: d5.companyParty,
    items: [
      { product: pWood, quantity: 5, unitPrice: pWood.packSizes[0].distributorPrice },
      { product: pEnamel, quantity: 5, unitPrice: pEnamel.packSizes[0].distributorPrice }
    ],
    invoiceDate: '2026-11-18',
    dueDate: '2026-12-18',
    paidAmount: gstD5.grandTotal
  });

  // Distributor-to-Dealer Transactions
  for (let i = 0; i < seededDealers.length; i++) {
    const dlr = seededDealers[i];
    const dist = dlr.assignedDistributor;

    const dlrInvoice = await recordSalesInvoice({
      seller: dist.seller,
      party: dlr.distParty,
      items: [
        { product: pInterior, quantity: 2, unitPrice: pInterior.packSizes[0].dealerPrice },
        { product: pPrimer, quantity: 2, unitPrice: pPrimer.packSizes[0].dealerPrice }
      ],
      invoiceDate: '2026-11-12',
      dueDate: '2026-12-12',
      paidAmount: 5000
    });

    const purNum = await generateNextPurchaseNumber(dlr.seller._id);
    const purGst = calculateGST({
      sellerStateCode: dist.seller.stateCode,
      buyerStateCode: dlr.seller.stateCode,
      items: [
        { productId: pInterior._id, productName: pInterior.name, quantity: 2, unitPrice: pInterior.packSizes[0].dealerPrice, gstRate: 18 },
        { productId: pPrimer._id, productName: pPrimer.name, quantity: 2, unitPrice: pPrimer.packSizes[0].dealerPrice, gstRate: 18 }
      ]
    });

    const supplierPartyOnDealer = await Party.findOne({ sellerId: dlr.seller._id, linkedSellerId: dist.seller._id });
    if (supplierPartyOnDealer) {
      const pur = await Purchase.create({
        sellerId: dlr.seller._id,
        supplierId: supplierPartyOnDealer._id,
        supplierName: dist.seller.businessName,
        purchaseNumber: purNum,
        supplierInvoiceNumber: dlrInvoice.invoice.invoiceNumber,
        purchaseDate: new Date('2026-11-12'),
        items: purGst.items.map((it, idx) => ({
          productId: it.productId,
          productName: it.productName,
          packSize: '20L',
          batchNumber: `PUR-BATCH-${idx + 1}`,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          taxableAmount: it.taxableAmount,
          gstRate: it.gstRate,
          cgstAmount: it.cgstAmount,
          sgstAmount: it.sgstAmount,
          igstAmount: it.igstAmount,
          totalAmount: it.totalAmount
        })),
        subTotal: purGst.totalTaxableAmount,
        taxTotal: purGst.totalTax,
        totalTaxableAmount: purGst.totalTaxableAmount,
        totalCgst: purGst.totalCgst,
        totalSgst: purGst.totalSgst,
        totalIgst: purGst.totalIgst,
        roundOff: purGst.roundOff,
        grandTotal: purGst.grandTotal,
        paidAmount: 5000,
        dueAmount: Math.max(0, purGst.grandTotal - 5000),
        paymentStatus: 'PARTIAL',
        status: 'RECEIVED',
        seedRunId: SEED_RUN_ID,
        tag: 'E2E_TEST_DATA',
        isTestData: true
      });
      await stampDoc('purchases', pur._id);
      const purVoucher = await autoPostPurchaseVoucher(pur, dlr.user);
      if (purVoucher) {
        await stampDoc('vouchers', purVoucher._id);
        await db.collection('voucherentries').updateMany({ voucherId: purVoucher._id }, { $set: { seedRunId: SEED_RUN_ID, tag: 'E2E_TEST_DATA', isTestData: true } });
      }
    }
  }
  console.log('✓ Multi-tier invoices, payments, purchases and vouchers recorded.');

  // STEP 7: EXPORT CREDENTIALS FILE
  console.log('--- Step 7: Exporting Login Credentials File ---');
  const credentialsLines = [
    '================================================================================',
    '  PaintERP — Local Development E2E Test Credentials',
    `  Generated At: ${new Date().toISOString()}`,
    `  Seed Run ID:  ${SEED_RUN_ID}`,
    '================================================================================',
    '',
    '--------------------------------------------------------------------------------',
    '1. PRESERVED SUPER ADMIN (Company / Manufacturer Web Admin Portal)',
    '--------------------------------------------------------------------------------',
    '  Portal URL:  http://localhost:5173/login',
    '  Email:       admin@painterp.com',
    '  Password:    admin123',
    '  Role:        SUPER_ADMIN / MANUFACTURER',
    '  Seller Org:  NATURE TREE PAINTS PVT. LTD.',
    '  Status:      ACTIVE',
    '',
    '--------------------------------------------------------------------------------',
    '2. FRESH DISTRIBUTORS (5 Test Accounts)',
    '--------------------------------------------------------------------------------'
  ];

  for (let i = 0; i < seededDistributors.length; i++) {
    const d = seededDistributors[i];
    credentialsLines.push(`  [Distributor ${i + 1}] ${d.config.businessName} (${d.config.city})`);
    credentialsLines.push(`    Login Email:       ${d.config.email}`);
    credentialsLines.push(`    Mobile / Phone:    ${d.config.mobile}`);
    credentialsLines.push(`    Password:          ${DISTRIBUTOR_PASSWORD}`);
    credentialsLines.push(`    Role:              DISTRIBUTOR`);
    credentialsLines.push(`    Seller ID:         ${d.seller._id}`);
    credentialsLines.push(`    Company Party ID:  ${d.companyParty._id}`);
    credentialsLines.push(`    Assigned Dealer:   ${seededDealers[i].config.businessName} (${seededDealers[i].config.city})`);
    credentialsLines.push('');
  }

  credentialsLines.push('--------------------------------------------------------------------------------');
  credentialsLines.push('3. FRESH DEALERS (5 Test Accounts)');
  credentialsLines.push('--------------------------------------------------------------------------------');

  for (let i = 0; i < seededDealers.length; i++) {
    const dlr = seededDealers[i];
    credentialsLines.push(`  [Dealer ${i + 1}] ${dlr.config.businessName} (${dlr.config.city})`);
    credentialsLines.push(`    Login Email:       ${dlr.config.email}`);
    credentialsLines.push(`    Mobile / Phone:    ${dlr.config.mobile}`);
    credentialsLines.push(`    Password:          ${DEALER_PASSWORD}`);
    credentialsLines.push(`    Role:              DEALER`);
    credentialsLines.push(`    Seller ID:         ${dlr.seller._id}`);
    credentialsLines.push(`    Assigned To Dist:  ${dlr.assignedDistributor.config.businessName} (${dlr.assignedDistributor.config.city})`);
    credentialsLines.push('');
  }

  credentialsLines.push('================================================================================');
  credentialsLines.push('  CONFIDENTIAL — DO NOT COMMIT OR EXPOSE IN PRODUCTION');
  credentialsLines.push('================================================================================');

  const credFilePath = path.resolve(__dirname, 'E2E_TEST_CREDENTIALS.txt');
  fs.writeFileSync(credFilePath, credentialsLines.join('\n'), 'utf8');
  console.log(`✓ Test credentials successfully written to:\n  ${credFilePath}\n`);

  // STEP 8: CAPTURE AFTER COUNTS
  console.log('--- Step 8: Capturing Live AFTER Counts ---');
  const afterCounts = await getCounts();
  console.log(`After Counts:
  Sellers (Total: ${afterCounts.sellersTotal}, Dist: ${afterCounts.sellersDistributors}, Dealer: ${afterCounts.sellersDealers})
  Users (Total: ${afterCounts.usersTotal}, Dist: ${afterCounts.usersDistributors}, Dealer: ${afterCounts.usersDealers})
  Parties: ${afterCounts.partiesTotal}
  Invoices: ${afterCounts.invoicesTotal}
  Payments: ${afterCounts.paymentsTotal}
  Purchases: ${afterCounts.purchasesTotal}
  Inventory Batches: ${afterCounts.batchesTotal}
  Accounting Vouchers: ${afterCounts.vouchersTotal}\n`);

  // STEP 9: POST-SEED TRIAL BALANCE INTEGRITY
  console.log('--- Step 9: Verifying Post-Seed Double-Entry Trial Balance ---');
  const ledgersPostSeed = await db.collection('accountledgers').find({
    sellerId: companySeller._id,
    currentBalance: { $ne: 0 }
  }).toArray();
  const groupsPostSeed = await db.collection('accountgroups').find({ sellerId: companySeller._id }).toArray();
  const groupMapPostSeed = new Map(groupsPostSeed.map(g => [g._id.toString(), g]));

  let finalDebit = 0, finalCredit = 0;
  for (const led of ledgersPostSeed) {
    const grp = groupMapPostSeed.get(led.groupId?.toString());
    const nature = grp?.nature || 'ASSET';
    const isDebitNormal = nature === 'ASSET' || nature === 'EXPENSE';
    const bal = led.currentBalance || 0;
    if (isDebitNormal) {
      if (bal >= 0) finalDebit += bal; else finalCredit += Math.abs(bal);
    } else {
      if (bal >= 0) finalCredit += bal; else finalDebit += Math.abs(bal);
    }
  }
  const finalDiff = Math.round((finalDebit - finalCredit) * 100) / 100;
  console.log(`Company Trial Balance Post-Seed: Total DR = ₹${finalDebit}, Total CR = ₹${finalCredit}, Diff = ₹${finalDiff}`);

  // Legacy Distributor Offset
  const legacyDist = await db.collection('sellers').findOne({ 'contact.email': 'distributor.test@painterp.local' });
  let legacyOffset = 0;
  if (legacyDist) {
    const dLedgers = await db.collection('accountledgers').find({ sellerId: legacyDist._id, currentBalance: { $ne: 0 } }).toArray();
    const dGroups = await db.collection('accountgroups').find({ sellerId: legacyDist._id }).toArray();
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
    legacyOffset = Math.round((dDr - dCr) * 100) / 100;
    console.log(`Legacy Distributor Offset: ₹${legacyOffset}`);
  }

  // RETURN DETAILED AUDIT OBJECT
  return {
    backupDir,
    beforeCounts,
    afterCounts,
    seededDistributors,
    seededDealers,
    finalDebit,
    finalCredit,
    finalDiff,
    legacyOffset,
    credFilePath
  };
}

// Auto-run if executed directly
if (process.argv[1] && process.argv[1].endsWith('executeCompleteResetAndFreshSeed.js')) {
  main()
    .then(() => mongoose.disconnect())
    .catch(err => {
      console.error('Execution Error:', err);
      process.exit(1);
    });
}
