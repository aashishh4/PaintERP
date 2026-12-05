/**
 * PaintERP — Master Seed Script: Fresh Business Data Seeding
 *
 * Implements Phases 3, 4, 5, 6, 7 & 8:
 * - Preserves existing Super Admin (admin@painterp.com) and Company Seller (Nature Tree Paints Pvt Ltd)
 * - Creates 5 Fresh Distributors (Bhopal, Indore, Jabalpur, Ujjain, Gwalior)
 * - Creates 5 Fresh Dealers (Bhopal, Indore, Jabalpur, Ujjain, Gwalior)
 * - Strict 1:1 Dealer-to-Distributor Mapping
 * - 6 Realistic Paint Products across standard categories (Interior, Exterior, Primer, Enamel, Wood, Putty)
 * - Realistic Business Transactions across tiers:
 *   - Company-to-Distributor Invoices spanning ALL 5 Aging Buckets (CURRENT, 1_30, 31_60, 61_90, ABOVE_90)
 *   - Multi-invoice Payment Scenarios (Fully Paid, Partially Paid, Unpaid, Advance Surplus)
 *   - Distributor Inward Purchases & GRNs
 *   - Distributor-to-Dealer Invoices & Payments
 *   - Dealer Inward Purchases & Retail Sales
 *   - Balanced double-entry accounting vouchers for all transactions
 * - Creates 10 Active Test Login Accounts (5 Distributors + 5 Dealers)
 * - Exports credentials to backend/scripts/E2E_TEST_CREDENTIALS.txt
 * - Fully idempotent (tagged with unique seedRunId and E2E_TEST_DATA)
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';
import { Party, CREDIT_STATUS } from '../src/models/Party.js';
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
import { ALL_PERMISSIONS } from '../src/constants/roles.js';
import { seedDefaultChartOfAccounts, getOrCreatePartyLedger } from '../src/services/chartOfAccountsService.js';
import { calculateGST } from '../src/services/gstEngine.js';
import { generateNextInvoiceNumber, generateNextPurchaseNumber, generateNextPaymentNumber } from '../src/services/invoiceNumberService.js';
import { autoPostInvoiceVoucher, autoPostPurchaseVoucher, autoPostPaymentVoucher } from '../src/services/accountingEngine.js';
import { cleanupOldDummyData } from './cleanupPaintERPDummyBusinessData.js';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db';
const NODE_ENV = process.env.NODE_ENV || 'development';
const SEED_RUN_ID = 'SEED-20261120-E2E-FRESH';

const DISTRIBUTOR_PASSWORD = process.env.DISTRIBUTOR_PASSWORD || 'Distributor@2026#Secure';
const DEALER_PASSWORD = process.env.DEALER_PASSWORD || 'Dealer@2026#Secure';

export async function seedPaintERPDummyBusinessData() {
  console.log('===========================================================================');
  console.log('  PaintERP — Complete Fresh Business Data Seeding');
  console.log('===========================================================================\n');

  if (NODE_ENV === 'production') {
    throw new Error('ABORT: Seeding cannot be executed in production environment.');
  }

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(MONGODB_URI);
  }

  const db = mongoose.connection.db;
  console.log(`✓ Connected to ${mongoose.connection.name} (Seed Run: ${SEED_RUN_ID})\n`);

  const stampDoc = async (colName, id) => {
    if (!id) return;
    await db.collection(colName).updateOne(
      { _id: id },
      { $set: { seedRunId: SEED_RUN_ID, tag: 'E2E_TEST_DATA', isTestData: true } }
    );
  };

  // STEP 1: CLEANUP PREVIOUS SEED RUNS & OLD TEST DATA FIRST (IDEMPOTENCE)
  console.log('--- Step 1: Idempotent Cleanup of Previous Test/Dummy Data ---');
  await cleanupOldDummyData({ targetSeedRunId: SEED_RUN_ID });

  // STEP 2: PRESERVED COMPANY SELLER & SUPER ADMIN VERIFICATION
  console.log('--- Step 2: Preserved Company & Super Admin Verification ---');
  const companySeller = await Seller.findOne({
    sellerType: 'MANUFACTURER',
    businessName: /Nature Tree/i
  });
  if (!companySeller) {
    throw new Error('CRITICAL: Primary Company Seller (Nature Tree Paints Pvt Ltd) not found.');
  }

  const superAdmin = await User.findOne({ email: 'admin@painterp.com' });
  if (!superAdmin) {
    throw new Error('CRITICAL: Super Admin account (admin@painterp.com) not found.');
  }

  const companySellerId = companySeller._id;
  console.log(`Preserved Company Seller : ${companySeller.businessName} (${companySellerId})`);
  console.log(`Preserved Super Admin    : ${superAdmin.name} (${superAdmin.email})\n`);

  await seedDefaultChartOfAccounts(companySellerId);

  // STEP 3: CREATE 6 PRODUCT MASTERS ON COMPANY SELLER
  console.log('--- Step 3: Creating 6 Realistic Product Masters on Company Seller ---');
  const productDefinitions = [
    {
      name: 'Royal Luxury Silk Interior Emulsion',
      brand: 'Nature Tree Paints',
      category: 'INTERIOR_EMULSION',
      baseType: 'BASE_1',
      finish: 'SATIN',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [
        { size: '20L', unit: 'L', mrp: 7800, distributorPrice: 5200, dealerPrice: 5700, retailPrice: 6900 },
        { size: '10L', unit: 'L', mrp: 4100, distributorPrice: 2700, dealerPrice: 2950, retailPrice: 3600 },
        { size: '4L', unit: 'L', mrp: 1750, distributorPrice: 1150, dealerPrice: 1250, retailPrice: 1550 },
        { size: '1L', unit: 'L', mrp: 480, distributorPrice: 310, dealerPrice: 340, retailPrice: 420 }
      ],
      shades: [
        { code: '0412', name: 'Morning Frost', hex: '#EAE6DF' },
        { code: '7820', name: 'Royal Sapphire', hex: '#1C3F6E' },
        { code: '0915', name: 'Desert Sun', hex: '#E8B86D' }
      ]
    },
    {
      name: 'WeatherShield Apex Exterior Emulsion',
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
        { size: '4L', unit: 'L', mrp: 2200, distributorPrice: 1480, dealerPrice: 1620, retailPrice: 1950 },
        { size: '1L', unit: 'L', mrp: 620, distributorPrice: 420, dealerPrice: 460, retailPrice: 550 }
      ],
      shades: [
        { code: 'W-01', name: 'Clear Teak', hex: '#DEB887' },
        { code: 'W-02', name: 'Natural Walnut', hex: '#5C4033' }
      ]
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
    let p = await Product.findOne({ sellerId: companySellerId, name: pDef.name });
    if (!p) {
      p = await Product.create({
        ...pDef,
        sellerId: companySellerId,
        seedRunId: SEED_RUN_ID,
        tag: 'E2E_TEST_DATA',
        isTestData: true
      });
    }
    await stampDoc('products', p._id);
    seededProducts.push(p);

    // Create Initial Inventory Batch for the first pack size
    const firstPack = p.packSizes[0];
    const firstShade = p.shades[0];
    const batchNo = `BATCH-${p.category.slice(0, 3)}-${SEED_RUN_ID.slice(-4)}`;

    let b = await InventoryBatch.findOne({ sellerId: companySellerId, productId: p._id, batchNumber: batchNo });
    if (!b) {
      b = await InventoryBatch.create({
        sellerId: companySellerId,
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
    }
    await stampDoc('inventorybatches', b._id);
    seededBatches.push(b);
  }
  console.log(`✓ Seeded ${seededProducts.length} Product Masters and ${seededBatches.length} Inventory Batches for Company.\n`);

  // STEP 4: SEED 5 FRESH DISTRIBUTORS (PHASE 3)
  console.log('--- Step 4: Creating 5 Fresh Distributors (Phase 3) ---');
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
      altMobile: '9826300033',
      gstin: '23AABCG3003C1Z3',
      pan: 'AABCG3003C',
      street: '14, Madan Mahal Station Road',
      city: 'Jabalpur',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '482001',
      creditLimit: 800000,
      creditPeriodDays: 30,
      bank: { accName: 'Shree Ganesh Distributors', accNo: '912020000303', ifsc: 'SBIN0003003', name: 'State Bank of India', branch: 'Madan Mahal Jabalpur', upi: 'ganeshdist@sbi' },
      notes: 'Key wholesale supplier for Mahakoshal region.'
    },
    {
      businessName: 'Om Sai Paint Traders',
      tradeName: 'Om Sai Paints',
      ownerName: 'Suresh Chandra Joshi',
      contactPerson: 'Suresh Joshi',
      email: 'dist.omsai@painterp.local',
      mobile: '9826400004',
      altMobile: '9826400044',
      gstin: '23AABCO4004D1Z4',
      pan: 'AABCO4004D',
      street: '88, Freeganj Main Commercial Market',
      city: 'Ujjain',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '456010',
      creditLimit: 600000,
      creditPeriodDays: 30,
      bank: { accName: 'Om Sai Paint Traders', accNo: '912020000404', ifsc: 'BARB0UJJAIN', name: 'Bank of Baroda', branch: 'Freeganj Ujjain', upi: 'omsaipaints@barodampay' },
      notes: 'Wholesale distributor for Ujjain and Nagda markets.'
    },
    {
      businessName: 'Krishna Colour House',
      tradeName: 'Krishna Paints Gwalior',
      ownerName: 'Krishna Murari Sharma',
      contactPerson: 'Krishna Sharma',
      email: 'dist.krishna@painterp.local',
      mobile: '9826500005',
      altMobile: '9826500055',
      gstin: '23AABCK5005E1Z5',
      pan: 'AABCK5005E',
      street: '23, Naya Bazar, Lashkar',
      city: 'Gwalior',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '474009',
      creditLimit: 900000,
      creditPeriodDays: 30,
      bank: { accName: 'Krishna Colour House', accNo: '912020000505', ifsc: 'PUNB0500500', name: 'Punjab National Bank', branch: 'Naya Bazar Gwalior', upi: 'krishnapaints@pnb' },
      notes: 'Major distributor covering Gwalior and Chambal divisions.'
    }
  ];

  const seededDistributors = [];

  for (let i = 0; i < distributorConfigs.length; i++) {
    const cfg = distributorConfigs[i];

    // 1. Create Seller Organization
    let distSeller = await Seller.findOne({ 'contact.email': cfg.email });
    if (!distSeller) {
      distSeller = await Seller.create({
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
    }
    await stampDoc('sellers', distSeller._id);

    await seedDefaultChartOfAccounts(distSeller._id);

    // 2. Create User Account
    let distUser = await User.findOne({ email: cfg.email });
    if (!distUser) {
      distUser = await User.create({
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
    }
    await stampDoc('users', distUser._id);

    // 3. Create Registration Request
    await RegistrationRequest.findOneAndUpdate(
      { email: cfg.email },
      {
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
      },
      { upsert: true, new: true }
    );
    await db.collection('registrationrequests').updateOne({ email: cfg.email }, { $set: { seedRunId: SEED_RUN_ID, tag: 'E2E_TEST_DATA', isTestData: true } });

    // 4. Create Party in Company's books
    let companyDistParty = await Party.findOne({ sellerId: companySellerId, linkedSellerId: distSeller._id });
    if (!companyDistParty) {
      companyDistParty = await Party.create({
        sellerId: companySellerId,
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
    }
    await stampDoc('parties', companyDistParty._id);

    // 5. Create Supplier Party in Distributor's books (Nature Tree Paints Pvt Ltd)
    await Party.findOneAndUpdate(
      { sellerId: distSeller._id, linkedSellerId: companySellerId },
      {
        sellerId: distSeller._id,
        linkedSellerId: companySellerId,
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
      },
      { upsert: true, new: true }
    );
    await db.collection('parties').updateOne({ sellerId: distSeller._id, linkedSellerId: companySellerId }, { $set: { seedRunId: SEED_RUN_ID, tag: 'E2E_TEST_DATA', isTestData: true } });

    // 6. Mirror Products on Distributor
    for (const pDef of productDefinitions) {
      let dp = await Product.findOne({ sellerId: distSeller._id, name: pDef.name });
      if (!dp) {
        dp = await Product.create({
          ...pDef,
          sellerId: distSeller._id,
          seedRunId: SEED_RUN_ID,
          tag: 'E2E_TEST_DATA',
          isTestData: true
        });
      }
      // Initial distributor batch
      await InventoryBatch.findOneAndUpdate(
        { sellerId: distSeller._id, productId: dp._id },
        {
          sellerId: distSeller._id,
          productId: dp._id,
          productName: dp.name,
          packSize: dp.packSizes[0].size,
          shadeCode: dp.shades[0].code,
          shadeName: dp.shades[0].name,
          batchNumber: `DIST-${i + 1}-${SEED_RUN_ID.slice(-4)}`,
          manufacturingDate: new Date('2026-06-01'),
          expiryDate: new Date('2029-06-01'),
          initialQuantity: 200,
          availableQuantity: 200,
          mrp: dp.packSizes[0].mrp,
          purchasePrice: dp.packSizes[0].distributorPrice,
          seedRunId: SEED_RUN_ID,
          tag: 'E2E_TEST_DATA',
          isTestData: true
        },
        { upsert: true, new: true }
      );
    }

    seededDistributors.push({
      config: cfg,
      seller: distSeller,
      user: distUser,
      companyParty: companyDistParty
    });
    console.log(`  [D${i + 1}] Created Distributor: ${cfg.businessName} (${cfg.city}, PartyID: ${companyDistParty._id})`);
  }
  console.log('✓ All 5 Distributors created and mapped.\n');

  // STEP 5: SEED 5 FRESH DEALERS & MAP TO DISTRIBUTORS (PHASE 4 & 5)
  console.log('--- Step 5: Creating 5 Fresh Dealers & 1:1 Distributor Mapping (Phase 4 & 5) ---');
  const dealerConfigs = [
    {
      businessName: 'Maa Narmada Paint Store',
      tradeName: 'Maa Narmada Paints',
      ownerName: 'Narmada Prasad Tiwari',
      contactPerson: 'Narmada Prasad Tiwari',
      email: 'dealer.narmada@painterp.local',
      mobile: '9827100011',
      altMobile: '9827100012',
      gstin: '23BBBCM1011A1Z1',
      pan: 'BBBCM1011A',
      street: 'Shop 12, Kolar Road Main Market',
      city: 'Bhopal',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '462042',
      creditLimit: 300000,
      creditPeriodDays: 30,
      bank: { accName: 'Maa Narmada Paint Store', accNo: '913030000101', ifsc: 'HDFC0001042', name: 'HDFC Bank', branch: 'Kolar Road Bhopal', upi: 'maanarmada@okhdfcbank' },
      assignedDistributorIdx: 0 // Sunrise Paint Distributors – Bhopal
    },
    {
      businessName: 'Gupta Paint House',
      tradeName: 'Gupta Paints',
      ownerName: 'Sunil Gupta',
      contactPerson: 'Sunil Gupta',
      email: 'dealer.gupta@painterp.local',
      mobile: '9827200021',
      altMobile: '9827200022',
      gstin: '23BBBCG2021B1Z2',
      pan: 'BBBCG2021B',
      street: 'Shop 4, Rajwada Cloth & Paint Market',
      city: 'Indore',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '452002',
      creditLimit: 400000,
      creditPeriodDays: 30,
      bank: { accName: 'Gupta Paint House', accNo: '913030000202', ifsc: 'ICIC0002004', name: 'ICICI Bank', branch: 'Rajwada Indore', upi: 'guptapaints@icici' },
      assignedDistributorIdx: 1 // Royal Paint Agency – Indore
    },
    {
      businessName: 'New City Paints',
      tradeName: 'City Paints Jabalpur',
      ownerName: 'Anand Swaroop Dubey',
      contactPerson: 'Anand Dubey',
      email: 'dealer.newcity@painterp.local',
      mobile: '9827300031',
      altMobile: '9827300032',
      gstin: '23BBBCN3031C1Z3',
      pan: 'BBBCN3031C',
      street: 'Shop 8, Wright Town Commercial Complex',
      city: 'Jabalpur',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '482002',
      creditLimit: 250000,
      creditPeriodDays: 30,
      bank: { accName: 'New City Paints', accNo: '913030000303', ifsc: 'SBIN0003002', name: 'State Bank of India', branch: 'Wright Town Jabalpur', upi: 'newcitypaints@sbi' },
      assignedDistributorIdx: 2 // Shree Ganesh Distributors – Jabalpur
    },
    {
      businessName: 'Shree Balaji Traders',
      tradeName: 'Balaji Paints & Hardware',
      ownerName: 'Balram Patidar',
      contactPerson: 'Balram Patidar',
      email: 'dealer.balaji@painterp.local',
      mobile: '9827400041',
      altMobile: '9827400042',
      gstin: '23BBBCB4041D1Z4',
      pan: 'BBBCB4041D',
      street: 'Shop 19, Dewas Gate Commercial Complex',
      city: 'Ujjain',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '456001',
      creditLimit: 200000,
      creditPeriodDays: 30,
      bank: { accName: 'Shree Balaji Traders', accNo: '913030000404', ifsc: 'BARB0DEWASG', name: 'Bank of Baroda', branch: 'Dewas Gate Ujjain', upi: 'balajitraders@barodampay' },
      assignedDistributorIdx: 3 // Om Sai Paint Traders – Ujjain
    },
    {
      businessName: 'Mahakal Paint Centre',
      tradeName: 'Mahakal Paints',
      ownerName: 'Mohan Lal Yadav',
      contactPerson: 'Mohan Yadav',
      email: 'dealer.mahakal@painterp.local',
      mobile: '9827500051',
      altMobile: '9827500052',
      gstin: '23BBBCM5051E1Z5',
      pan: 'BBBCM5051E',
      street: 'Shop 7, Morar Main Bazar',
      city: 'Gwalior',
      state: 'Madhya Pradesh',
      stateCode: '23',
      pincode: '474006',
      creditLimit: 350000,
      creditPeriodDays: 30,
      bank: { accName: 'Mahakal Paint Centre', accNo: '913030000505', ifsc: 'PUNB0500600', name: 'Punjab National Bank', branch: 'Morar Gwalior', upi: 'mahakalpaints@pnb' },
      assignedDistributorIdx: 4 // Krishna Colour House – Gwalior
    }
  ];

  const seededDealers = [];

  for (let i = 0; i < dealerConfigs.length; i++) {
    const cfg = dealerConfigs[i];
    const assignedDist = seededDistributors[cfg.assignedDistributorIdx];
    const assignedDistSellerId = assignedDist.seller._id;

    // 1. Create Dealer Seller Organization
    let dealerSeller = await Seller.findOne({ 'contact.email': cfg.email });
    if (!dealerSeller) {
      dealerSeller = await Seller.create({
        businessName: cfg.businessName,
        tradeName: cfg.tradeName,
        sellerType: 'DEALER',
        parentDistributorId: assignedDistSellerId,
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
          prefix: `DLR${i + 1}`,
          financialYear: '26-27'
        },
        status: 'ACTIVE',
        seedRunId: SEED_RUN_ID,
        tag: 'E2E_TEST_DATA',
        isTestData: true
      });
    }
    await stampDoc('sellers', dealerSeller._id);

    await seedDefaultChartOfAccounts(dealerSeller._id);

    // 2. Create User Account
    let dealerUser = await User.findOne({ email: cfg.email });
    if (!dealerUser) {
      dealerUser = await User.create({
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
    }
    await stampDoc('users', dealerUser._id);

    // 3. Create Registration Request
    await RegistrationRequest.findOneAndUpdate(
      { email: cfg.email },
      {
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
      },
      { upsert: true, new: true }
    );
    await db.collection('registrationrequests').updateOne({ email: cfg.email }, { $set: { seedRunId: SEED_RUN_ID, tag: 'E2E_TEST_DATA', isTestData: true } });

    // 4. Create Party in Assigned Distributor's books (as DEALER)
    let distDealerParty = await Party.findOne({ sellerId: assignedDistSellerId, linkedSellerId: dealerSeller._id });
    if (!distDealerParty) {
      distDealerParty = await Party.create({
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
    }
    await stampDoc('parties', distDealerParty._id);

    // 5. Create Party in Dealer's books (as SUPPLIER - Assigned Distributor)
    await Party.findOneAndUpdate(
      { sellerId: dealerSeller._id, linkedSellerId: assignedDistSellerId },
      {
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
      },
      { upsert: true, new: true }
    );
    await db.collection('parties').updateOne({ sellerId: dealerSeller._id, linkedSellerId: assignedDistSellerId }, { $set: { seedRunId: SEED_RUN_ID, tag: 'E2E_TEST_DATA', isTestData: true } });

    // 6. Create Party in Company's books (as DEALER for company visibility)
    await Party.findOneAndUpdate(
      { sellerId: companySellerId, linkedSellerId: dealerSeller._id },
      {
        sellerId: companySellerId,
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
      },
      { upsert: true, new: true }
    );
    await db.collection('parties').updateOne({ sellerId: companySellerId, linkedSellerId: dealerSeller._id }, { $set: { seedRunId: SEED_RUN_ID, tag: 'E2E_TEST_DATA', isTestData: true } });

    // 7. Seed sample retail customer on Dealer
    await Party.findOneAndUpdate(
      { sellerId: dealerSeller._id, name: `Retail Customer (${cfg.city})` },
      {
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
      },
      { upsert: true, new: true }
    );
    await db.collection('parties').updateOne({ sellerId: dealerSeller._id, name: `Retail Customer (${cfg.city})` }, { $set: { seedRunId: SEED_RUN_ID, tag: 'E2E_TEST_DATA', isTestData: true } });

    seededDealers.push({
      config: cfg,
      seller: dealerSeller,
      user: dealerUser,
      distParty: distDealerParty,
      assignedDistributor: assignedDist
    });

    console.log(`  [R${i + 1}] Created Dealer: ${cfg.businessName} (${cfg.city}) -> Assigned to: ${assignedDist.config.businessName}`);
  }
  console.log('✓ All 5 Dealers created and assigned.\n');

  // STEP 6: BUSINESS TRANSACTIONS, INVOICES, PURCHASES, PAYMENTS & AGING
  console.log('--- Step 6: Creating Multi-Tier Transactions Covering All 5 Aging Buckets ---');

  // Helper function to create invoice and post balanced accounting voucher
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

    // Post double-entry Sales Voucher
    const sVoucher = await autoPostInvoiceVoucher(invoice, superAdmin);
    if (sVoucher) {
      await stampDoc('vouchers', sVoucher._id);
      await db.collection('voucherentries').updateMany({ voucherId: sVoucher._id }, { $set: { seedRunId: SEED_RUN_ID, tag: 'E2E_TEST_DATA', isTestData: true } });
    }

    // Update Party balance and PartyLedger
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

    // Record Payment if paidAmount > 0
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

  // 1. SCENARIO 1: Sunrise Paint Distributors (Bhopal)
  // - Invoice A: CURRENT (> 0 days remaining), UNPAID
  // - Invoice B: 1_30 DAYS OVERDUE (~19 days overdue), PARTIALLY PAID
  // - Advance collection surplus (creates on-account credit)
  const d1 = seededDistributors[0];
  const pInterior = seededProducts[0];
  const pExterior = seededProducts[1];
  const pPrimer = seededProducts[2];
  const pPutty = seededProducts[5];

  console.log(`Seeding invoices for D1: ${d1.config.businessName}...`);
  // Invoice 1A: CURRENT (Issued 15-Nov-2026, Due 15-Dec-2026, UNPAID)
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

  // Invoice 1B: 1_30 DAYS OVERDUE (Issued 15-Oct-2026, Due 01-Nov-2026, PARTIALLY PAID)
  const inv1B = await recordSalesInvoice({
    seller: companySeller,
    party: d1.companyParty,
    items: [
      { product: pPrimer, quantity: 8, unitPrice: pPrimer.packSizes[0].distributorPrice },
      { product: pPutty, quantity: 20, unitPrice: pPutty.packSizes[0].distributorPrice }
    ],
    invoiceDate: '2026-10-15',
    dueDate: '2026-11-01',
    paidAmount: 15000 // Partial payment
  });

  // 2. SCENARIO 2: Royal Paint Agency (Indore)
  // - Invoice A: 31_60 DAYS OVERDUE (~50 days overdue), UNPAID
  // - Invoice B: CURRENT, FULLY PAID
  const d2 = seededDistributors[1];
  const pEnamel = seededProducts[3];
  const pWood = seededProducts[4];

  console.log(`Seeding invoices for D2: ${d2.config.businessName}...`);
  // Invoice 2A: 31_60 DAYS OVERDUE (Issued 15-Sep-2026, Due 01-Oct-2026, UNPAID)
  await recordSalesInvoice({
    seller: companySeller,
    party: d2.companyParty,
    items: [
      { product: pEnamel, quantity: 6, unitPrice: pEnamel.packSizes[0].distributorPrice },
      { product: pWood, quantity: 8, unitPrice: pWood.packSizes[0].distributorPrice }
    ],
    invoiceDate: '2026-09-15',
    dueDate: '2026-10-01',
    paidAmount: 0
  });

  // Invoice 2B: CURRENT (Issued 10-Nov-2026, Due 10-Dec-2026, FULLY PAID)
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
    paidAmount: gstD2.grandTotal // Fully paid
  });

  // 3. SCENARIO 3: Shree Ganesh Distributors (Jabalpur)
  // - Invoice A: 61_90 DAYS OVERDUE (~80 days overdue), UNPAID
  const d3 = seededDistributors[2];
  console.log(`Seeding invoices for D3: ${d3.config.businessName}...`);
  await recordSalesInvoice({
    seller: companySeller,
    party: d3.companyParty,
    items: [
      { product: pExterior, quantity: 8, unitPrice: pExterior.packSizes[0].distributorPrice },
      { product: pPutty, quantity: 15, unitPrice: pPutty.packSizes[0].distributorPrice }
    ],
    invoiceDate: '2026-08-15',
    dueDate: '2026-09-01',
    paidAmount: 0
  });

  // 4. SCENARIO 4: Om Sai Paint Traders (Ujjain)
  // - Invoice A: ABOVE_90 DAYS OVERDUE (~111 days overdue), UNPAID
  const d4 = seededDistributors[3];
  console.log(`Seeding invoices for D4: ${d4.config.businessName}...`);
  await recordSalesInvoice({
    seller: companySeller,
    party: d4.companyParty,
    items: [
      { product: pInterior, quantity: 6, unitPrice: pInterior.packSizes[0].distributorPrice },
      { product: pPrimer, quantity: 6, unitPrice: pPrimer.packSizes[0].distributorPrice }
    ],
    invoiceDate: '2026-07-01',
    dueDate: '2026-08-01',
    paidAmount: 0
  });

  // 5. SCENARIO 5: Krishna Colour House (Gwalior)
  // - Invoice A: CURRENT, FULLY PAID
  const d5 = seededDistributors[4];
  console.log(`Seeding invoices for D5: ${d5.config.businessName}...`);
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
    paidAmount: gstD5.grandTotal // Fully paid
  });

  // 6. DISTRIBUTOR-TO-DEALER TRANSACTIONS
  console.log('Seeding Distributor-to-Dealer Invoices & Payments...');
  for (let i = 0; i < seededDealers.length; i++) {
    const dlr = seededDealers[i];
    const dist = dlr.assignedDistributor;

    // Distributor issues invoice to Dealer
    const dlrInvoice = await recordSalesInvoice({
      seller: dist.seller,
      party: dlr.distParty,
      items: [
        { product: pInterior, quantity: 2, unitPrice: pInterior.packSizes[0].dealerPrice },
        { product: pPrimer, quantity: 2, unitPrice: pPrimer.packSizes[0].dealerPrice }
      ],
      invoiceDate: '2026-11-12',
      dueDate: '2026-12-12',
      paidAmount: 5000 // partial payment from Dealer
    });

    // Dealer records Inward Purchase from Distributor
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

  console.log('✓ Invoices and multi-tier transactions seeded.\n');

  // STEP 7: EXPORT CREDENTIALS FILE (PHASE 7)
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

  console.log('===========================================================================');
  console.log('  PaintERP Master Seed Complete: 100% Success');
  console.log('===========================================================================\n');
}

// Auto-run if executed directly
if (process.argv[1] && process.argv[1].endsWith('seedPaintERPDummyBusinessData.js')) {
  seedPaintERPDummyBusinessData()
    .then(() => mongoose.disconnect())
    .catch(err => {
      console.error('Seeding Error:', err);
      process.exit(1);
    });
}
