import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { User } from '../src/models/User.js';
import { Seller } from '../src/models/Seller.js';
import { RegistrationRequest } from '../src/models/RegistrationRequest.js';
import { Product } from '../src/models/Product.js';
import { Party } from '../src/models/Party.js';
import { InventoryBatch } from '../src/models/InventoryBatch.js';
import { Invoice } from '../src/models/Invoice.js';
import { Payment } from '../src/models/Payment.js';
import { BankAccount } from '../src/models/BankAccount.js';
import { ALL_PERMISSIONS } from '../src/constants/roles.js';
import { seedDefaultChartOfAccounts } from '../src/services/chartOfAccountsService.js';
import { calculateGST } from '../src/services/gstEngine.js';
import { generateNextInvoiceNumber } from '../src/services/invoiceNumberService.js';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db';
const TEST_PASSWORD = process.env.TEST_ACCOUNT_PASSWORD || 'Test@123456';

async function seedTestAccounts() {
  console.log('------------------------------------------------------------');
  console.log('PaintERP - Seeding Standard Development Test Accounts');
  console.log('------------------------------------------------------------');
  console.log(`Connecting to: ${MONGODB_URI}`);

  await mongoose.connect(MONGODB_URI);
  console.log('Connected to MongoDB.\n');

  try {
    // 1. Ensure Company Admin exists
    let adminSeller = await Seller.findOne({ sellerType: 'MANUFACTURER' });
    if (!adminSeller) {
      adminSeller = await Seller.create({
        businessName: 'PaintERP Manufacturing Corp',
        tradeName: 'PaintERP Central',
        sellerType: 'MANUFACTURER',
        gstin: '23AABCP1234A1Z1',
        stateCode: '23',
        stateName: 'Madhya Pradesh',
        address: {
          street: 'Industrial Area Sector A',
          city: 'Bhopal',
          state: 'Madhya Pradesh',
          pincode: '462001',
        },
        contact: {
          email: 'admin@painterp.com',
          phone: '9876543210',
        },
        status: 'ACTIVE',
      });
      console.log('Created Admin Manufacturer Seller Organization.');
    }

    let adminUser = await User.findOne({ email: 'admin@painterp.com' });
    if (!adminUser) {
      adminUser = await User.create({
        name: 'Company Super Admin',
        email: 'admin@painterp.com',
        phone: '9876543210',
        passwordHash: 'admin123',
        role: 'SUPER_ADMIN',
        sellerId: adminSeller._id,
        permissions: ALL_PERMISSIONS,
        isActive: true,
        status: 'ACTIVE',
        mustChangePassword: false,
      });
      console.log('Created Company Super Admin User (admin@painterp.com / admin123).');
    }

    // 2. Seed Test Distributor
    const distEmail = 'distributor.test@painterp.local';
    let distSeller = await Seller.findOne({ 'contact.email': distEmail });
    if (!distSeller) {
      distSeller = await Seller.create({
        businessName: 'Vinod Hardware & Paints',
        tradeName: 'Vinod Hardware & Paints',
        sellerType: 'DISTRIBUTOR',
        gstin: '23AAAAA0000A1Z5',
        pan: 'AAAAA0000A',
        stateCode: '23',
        stateName: 'Madhya Pradesh',
        address: {
          street: 'Plot 45, Commercial Complex, MP Nagar Zone 2',
          city: 'Bhopal',
          state: 'Madhya Pradesh',
          pincode: '462011',
        },
        contact: {
          email: distEmail,
          phone: '9000000001',
        },
        invoiceSettings: {
          prefix: 'DIS',
          financialYear: '26-27',
        },
        status: 'ACTIVE',
      });
      console.log('Created Test Distributor Seller Organization.');
      try {
        await seedDefaultChartOfAccounts(distSeller._id);
        console.log('Seeded Chart of Accounts for Test Distributor.');
      } catch (coaErr) {
        console.log('CoA Note:', coaErr.message);
      }
    } else {
      distSeller.businessName = 'Vinod Hardware & Paints';
      distSeller.tradeName = 'Vinod Hardware & Paints';
      await distSeller.save();
    }

    let distUser = await User.findOne({ email: distEmail });
    if (!distUser) {
      distUser = await User.create({
        name: 'Vinod Kumar',
        email: distEmail,
        phone: '9000000001',
        passwordHash: TEST_PASSWORD,
        role: 'DISTRIBUTOR',
        sellerId: distSeller._id,
        permissions: ALL_PERMISSIONS,
        isActive: true,
        status: 'ACTIVE',
        mustChangePassword: false,
      });
      console.log(`Created Test Distributor User (${distEmail}).`);
    } else {
      distUser.name = 'Vinod Kumar';
      distUser.passwordHash = TEST_PASSWORD;
      distUser.status = 'ACTIVE';
      distUser.isActive = true;
      distUser.mustChangePassword = false;
      await distUser.save();
    }

    // Upsert Distributor Registration Request
    await RegistrationRequest.findOneAndUpdate(
      { reference: 'REG-TEST-DIST-01' },
      {
        reference: 'REG-TEST-DIST-01',
        sellerType: 'DISTRIBUTOR',
        ownerName: 'Vinod Kumar',
        mobile: '9000000001',
        email: distEmail,
        businessName: 'Vinod Hardware & Paints',
        address: 'Plot 45, MP Nagar Zone 2',
        city: 'Bhopal',
        state: 'Madhya Pradesh',
        pincode: '462011',
        gstRegistered: true,
        gstin: '23AAAAA0000A1Z5',
        verificationMethod: 'GST_CERTIFICATE',
        status: 'ACTIVE',
        declarationAccepted: true,
        createdUserId: distUser._id,
        createdSellerId: distSeller._id,
        passwordSetupStatus: 'COMPLETED',
        approvedAt: new Date(),
        approvedBy: adminUser._id,
      },
      { upsert: true, new: true }
    );

    // 3. Seed Test Dealer (Assigned to Test Distributor)
    const dealerEmail = 'dealer.test@painterp.local';
    let dealerSeller = await Seller.findOne({ 'contact.email': dealerEmail });
    if (!dealerSeller) {
      dealerSeller = await Seller.create({
        businessName: 'Sharma Paint Mart',
        tradeName: 'Sharma Paint Mart',
        sellerType: 'DEALER',
        gstin: '23BBBBB0000B1Z6',
        pan: 'BBBBB0000B',
        stateCode: '23',
        stateName: 'Madhya Pradesh',
        parentDistributorId: distSeller._id,
        address: {
          street: 'Shop 12, Main Market Road',
          city: 'Bhopal',
          state: 'Madhya Pradesh',
          pincode: '462003',
        },
        contact: {
          email: dealerEmail,
          phone: '9000000002',
        },
        invoiceSettings: {
          prefix: 'DLR',
          financialYear: '26-27',
        },
        status: 'ACTIVE',
      });
      console.log('Created Test Dealer Seller Organization (Assigned to Test Distributor).');
      try {
        await seedDefaultChartOfAccounts(dealerSeller._id);
        console.log('Seeded Chart of Accounts for Test Dealer.');
      } catch (coaErr) {
        console.log('CoA Note:', coaErr.message);
      }
    } else {
      dealerSeller.businessName = 'Sharma Paint Mart';
      dealerSeller.tradeName = 'Sharma Paint Mart';
      dealerSeller.parentDistributorId = distSeller._id;
      await dealerSeller.save();
    }

    let dealerUser = await User.findOne({ email: dealerEmail });
    if (!dealerUser) {
      dealerUser = await User.create({
        name: 'Ramesh Sharma',
        email: dealerEmail,
        phone: '9000000002',
        passwordHash: TEST_PASSWORD,
        role: 'DEALER',
        sellerId: dealerSeller._id,
        permissions: ALL_PERMISSIONS,
        isActive: true,
        status: 'ACTIVE',
        mustChangePassword: false,
      });
      console.log(`Created Test Dealer User (${dealerEmail}).`);
    } else {
      dealerUser.name = 'Ramesh Sharma';
      dealerUser.passwordHash = TEST_PASSWORD;
      dealerUser.status = 'ACTIVE';
      dealerUser.isActive = true;
      dealerUser.mustChangePassword = false;
      await dealerUser.save();
    }

    // Upsert Dealer Registration Request
    await RegistrationRequest.findOneAndUpdate(
      { reference: 'REG-TEST-DEAL-01' },
      {
        reference: 'REG-TEST-DEAL-01',
        sellerType: 'DEALER',
        ownerName: 'Ramesh Sharma',
        mobile: '9000000002',
        email: dealerEmail,
        businessName: 'Sharma Paint Mart',
        address: 'Shop 12, Main Market Road',
        city: 'Bhopal',
        state: 'Madhya Pradesh',
        pincode: '462003',
        gstRegistered: true,
        gstin: '23BBBBB0000B1Z6',
        verificationMethod: 'GST_CERTIFICATE',
        status: 'ACTIVE',
        declarationAccepted: true,
        createdUserId: dealerUser._id,
        createdSellerId: dealerSeller._id,
        assignedDistributorId: distSeller._id,
        passwordSetupStatus: 'COMPLETED',
        approvedAt: new Date(),
        approvedBy: adminUser._id,
      },
      { upsert: true, new: true }
    );

    // 4. Seed Business Billing & Accounting Data for Distributor & Dealer
    await seedSellerBusinessData(distSeller, distUser, [
      { name: 'Sharma Paint Mart', tradeName: 'Sharma Paint Mart', partyType: 'DEALER', phone: '9000000002', gstin: '23BBBBB0000B1Z6', creditLimit: 200000 },
      { name: 'Apex Hardware & Paints', tradeName: 'Apex Paints', partyType: 'RETAILER', phone: '9826011111', gstin: '23AAACH1234A1Z1', creditLimit: 100000 },
      { name: 'Shree Ram Paint Depot', tradeName: 'Shree Ram Depot', partyType: 'PAINT_SHOP', phone: '9826022222', gstin: '', creditLimit: 50000 },
      { name: 'National Pigments & Resins Ltd', tradeName: 'National Pigments', partyType: 'SUPPLIER', phone: '9826033333', gstin: '23AABCN9999M1ZQ', creditLimit: 0 }
    ]);

    await seedSellerBusinessData(dealerSeller, dealerUser, [
      { name: 'Rajesh Sharma', tradeName: 'Home Renovation', partyType: 'CUSTOMER', phone: '9893011111', gstin: '', creditLimit: 20000 },
      { name: 'Apex Builders & Contractors', tradeName: 'Apex Construction', partyType: 'CONTRACTOR', phone: '9893022222', gstin: '23AABCA8888K1Z5', creditLimit: 80000 },
      { name: 'Master Painter Ramesh', tradeName: 'Ramesh Decorators', partyType: 'PAINTER', phone: '9893033333', gstin: '', creditLimit: 30000 },
      { name: 'Vinod Hardware & Paints', tradeName: 'Vinod Hardware & Paints', partyType: 'SUPPLIER', phone: '9000000001', gstin: '23AAAAA0000A1Z5', creditLimit: 0 }
    ]);

    console.log('\n============================================================');
    console.log('SEED COMPLETE - STANDARD DEVELOPMENT TEST ACCOUNTS');
    console.log('============================================================');
    console.log(`1. TEST DISTRIBUTOR:`);
    console.log(`   Business Name: Vinod Hardware & Paints`);
    console.log(`   Owner Name:    Vinod Kumar`);
    console.log(`   Email:         ${distEmail}`);
    console.log(`   Mobile:        9000000001`);
    console.log(`   Password:      ${TEST_PASSWORD}`);
    console.log(`   Role:          DISTRIBUTOR`);
    console.log(`   Status:        ACTIVE (Setup COMPLETED)`);
    console.log(`------------------------------------------------------------`);
    console.log(`2. TEST DEALER:`);
    console.log(`   Business Name: Sharma Paint Mart`);
    console.log(`   Owner Name:    Ramesh Sharma`);
    console.log(`   Email:         ${dealerEmail}`);
    console.log(`   Mobile:        9000000002`);
    console.log(`   Password:      ${TEST_PASSWORD}`);
    console.log(`   Role:          DEALER`);
    console.log(`   Assigned To:   Vinod Hardware & Paints`);
    console.log(`   Status:        ACTIVE (Setup COMPLETED)`);
    console.log(`------------------------------------------------------------`);
    console.log(`3. COMPANY SUPER ADMIN (Web Admin Panel):`);
    console.log(`   Email:         admin@painterp.com`);
    console.log(`   Password:      admin123`);
    console.log(`   Role:          SUPER_ADMIN / MANUFACTURER`);
    console.log('============================================================\n');
  } catch (err) {
    console.error('Seeding error:', err);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
  }
}

async function seedSellerBusinessData(seller, user, defaultParties) {
  try {
    // 1. Seed Products if none exist
    const existingProducts = await Product.find({ sellerId: seller._id });
    let products = existingProducts;

    if (!existingProducts.length) {
      const productDefs = [
        {
          name: 'Royal Luxe Interior Emulsion',
          brand: 'PaintERP Signature',
          category: 'INTERIOR_EMULSION',
          baseType: 'READY_MIX',
          finish: 'MATT',
          hsnCode: '3209',
          gstRate: 18,
          packSizes: [
            { size: '20L', unit: 'L', mrp: 6200, distributorPrice: 4800, dealerPrice: 5200, retailPrice: 5800 },
            { size: '10L', unit: 'L', mrp: 3300, distributorPrice: 2500, dealerPrice: 2800, retailPrice: 3100 },
            { size: '4L', unit: 'L', mrp: 1450, distributorPrice: 1100, dealerPrice: 1220, retailPrice: 1350 },
            { size: '1L', unit: 'L', mrp: 420, distributorPrice: 310, dealerPrice: 345, retailPrice: 380 }
          ],
          shades: [
            { code: 'W-101', name: 'Brilliant White', hex: '#ffffff' },
            { code: 'I-202', name: 'Morning Silk', hex: '#f7f3e8' },
            { code: 'B-303', name: 'Sky Blue', hex: '#87ceeb' }
          ]
        },
        {
          name: 'WeatherShield Max Exterior',
          brand: 'PaintERP Armor',
          category: 'EXTERIOR_EMULSION',
          baseType: 'READY_MIX',
          finish: 'SEMI_GLOSS',
          hsnCode: '3209',
          gstRate: 18,
          packSizes: [
            { size: '20L', unit: 'L', mrp: 6800, distributorPrice: 5300, dealerPrice: 5750, retailPrice: 6400 },
            { size: '10L', unit: 'L', mrp: 3600, distributorPrice: 2800, dealerPrice: 3050, retailPrice: 3400 },
            { size: '4L', unit: 'L', mrp: 1600, distributorPrice: 1220, dealerPrice: 1350, retailPrice: 1500 }
          ],
          shades: [
            { code: 'T-501', name: 'Terracotta Red', hex: '#cc4e46' },
            { code: 'D-502', name: 'Desert Sand', hex: '#edc9af' }
          ]
        },
        {
          name: 'DecoPrime Wall Primer',
          brand: 'PaintERP Base',
          category: 'PRIMER',
          baseType: 'READY_MIX',
          finish: 'MATT',
          hsnCode: '3209',
          gstRate: 18,
          packSizes: [
            { size: '20L', unit: 'L', mrp: 2800, distributorPrice: 2100, dealerPrice: 2320, retailPrice: 2600 },
            { size: '10L', unit: 'L', mrp: 1500, distributorPrice: 1120, dealerPrice: 1250, retailPrice: 1400 },
            { size: '4L', unit: 'L', mrp: 650, distributorPrice: 480, dealerPrice: 535, retailPrice: 600 }
          ],
          shades: [{ code: 'P-001', name: 'Pure White', hex: '#ffffff' }]
        },
        {
          name: 'SuperFine Acrylic Wall Putty',
          brand: 'PaintERP Base',
          category: 'WALL_PUTTY',
          baseType: 'READY_MIX',
          finish: 'MATT',
          hsnCode: '3214',
          gstRate: 18,
          packSizes: [
            { size: '40kg', unit: 'kg', mrp: 1050, distributorPrice: 780, dealerPrice: 860, retailPrice: 950 },
            { size: '20kg', unit: 'kg', mrp: 580, distributorPrice: 420, dealerPrice: 470, retailPrice: 520 },
            { size: '5kg', unit: 'kg', mrp: 180, distributorPrice: 130, dealerPrice: 145, retailPrice: 160 }
          ],
          shades: [{ code: 'PUT-01', name: 'White', hex: '#ffffff' }]
        },
        {
          name: 'Gloss Enamel Synthetic',
          brand: 'PaintERP Luster',
          category: 'ENAMEL',
          baseType: 'READY_MIX',
          finish: 'GLOSS',
          hsnCode: '3208',
          gstRate: 18,
          packSizes: [
            { size: '4L', unit: 'L', mrp: 1300, distributorPrice: 980, dealerPrice: 1080, retailPrice: 1200 },
            { size: '1L', unit: 'L', mrp: 370, distributorPrice: 280, dealerPrice: 305, retailPrice: 340 }
          ],
          shades: [
            { code: 'E-101', name: 'Brilliant White', hex: '#ffffff' },
            { code: 'E-102', name: 'Jet Black', hex: '#000000' },
            { code: 'E-103', name: 'Golden Brown', hex: '#996515' }
          ]
        },
        {
          name: 'DampProof Ultra Waterproofing',
          brand: 'PaintERP Shield',
          category: 'WATERPROOFING',
          baseType: 'READY_MIX',
          finish: 'MATT',
          hsnCode: '3214',
          gstRate: 18,
          packSizes: [
            { size: '20L', unit: 'L', mrp: 4500, distributorPrice: 3400, dealerPrice: 3800, retailPrice: 4200 },
            { size: '10L', unit: 'L', mrp: 2400, distributorPrice: 1800, dealerPrice: 2020, retailPrice: 2250 }
          ],
          shades: [{ code: 'DP-01', name: 'Slate Grey', hex: '#708090' }]
        }
      ];

      products = [];
      for (const pDef of productDefs) {
        const prod = await Product.create({ ...pDef, sellerId: seller._id, status: 'ACTIVE' });
        products.push(prod);
      }
      console.log(`Seeded ${products.length} catalog products for ${seller.businessName}.`);
    }

    // 2. Seed Inventory Batches
    for (const prod of products) {
      for (const ps of prod.packSizes) {
        const existingBatch = await InventoryBatch.findOne({
          sellerId: seller._id,
          productId: prod._id,
          packSize: ps.size
        });
        if (!existingBatch) {
          await InventoryBatch.create({
            sellerId: seller._id,
            productId: prod._id,
            packSize: ps.size,
            batchNumber: `BAT-2026-${ps.size.replace(/[^a-zA-Z0-9]/g, '')}`,
            quantity: 50,
            availableQuantity: 50,
            unitCost: Math.round(ps.retailPrice * 0.7),
            location: 'Main Warehouse',
            status: 'ACTIVE'
          });
        }
      }
    }

    // 3. Seed Bank Account
    let bank = await BankAccount.findOne({ sellerId: seller._id });
    if (!bank) {
      bank = await BankAccount.create({
        sellerId: seller._id,
        accountName: seller.businessName,
        bankName: 'HDFC Bank',
        accountNumber: '502000' + Math.floor(100000 + Math.random() * 900000),
        ifscCode: 'HDFC0001234',
        branchName: 'MP Nagar Branch',
        accountType: 'CURRENT',
        openingBalance: 85000,
        currentBalance: 85000,
        status: 'ACTIVE'
      });
      console.log(`Created default Bank Account for ${seller.businessName}.`);
    }

    // 4. Seed Parties
    const seededParties = [];
    for (const p of defaultParties) {
      let party = await Party.findOne({ sellerId: seller._id, phone: p.phone });
      if (!party) {
        party = await Party.create({
          sellerId: seller._id,
          name: p.name,
          tradeName: p.tradeName,
          partyType: p.partyType,
          phone: p.phone,
          gstin: p.gstin || '',
          stateCode: seller.stateCode || '23',
          stateName: seller.stateName || 'Madhya Pradesh',
          address: {
            street: 'Main Commercial Market',
            city: seller.address?.city || 'Bhopal',
            state: seller.stateName || 'Madhya Pradesh',
            pincode: '462001'
          },
          creditLimit: p.creditLimit || 0,
          outstandingBalance: 0,
          status: 'ACTIVE'
        });
      }
      seededParties.push(party);
    }
    console.log(`Seeded ${seededParties.length} business parties for ${seller.businessName}.`);

    // 5. Seed Sample Sales Invoices if none exist
    const invoiceCount = await Invoice.countDocuments({ sellerId: seller._id });
    if (invoiceCount === 0 && seededParties.length > 0 && products.length > 0) {
      const customer = seededParties[0];
      const prod1 = products[0];
      const prod2 = products[2] || products[0];

      const lineItems = [
        {
          productId: prod1._id,
          productName: prod1.name,
          packSize: '20L',
          shadeCode: 'W-101',
          shadeName: 'Brilliant White',
          quantity: 2,
          unitPrice: 5800,
          discountPercent: 5,
          gstRate: 18
        },
        {
          productId: prod2._id,
          productName: prod2.name,
          packSize: '20L',
          shadeCode: 'P-001',
          shadeName: 'Pure White',
          quantity: 1,
          unitPrice: 2600,
          discountPercent: 0,
          gstRate: 18
        }
      ];

      const gst = calculateGST({
        sellerStateCode: seller.stateCode || '23',
        buyerStateCode: customer.stateCode || '23',
        items: lineItems
      });

      const invNum = await generateNextInvoiceNumber(seller._id);
      const paid = 10000;
      const due = Math.max(0, gst.grandTotal - paid);

      const invoice = await Invoice.create({
        sellerId: seller._id,
        invoiceNumber: invNum,
        invoiceType: seller.gstin ? 'TAX_INVOICE' : 'BILL_OF_SUPPLY',
        partyId: customer._id,
        buyerDetails: {
          name: customer.name,
          tradeName: customer.tradeName,
          gstin: customer.gstin || '',
          stateCode: customer.stateCode,
          stateName: customer.stateName,
          address: customer.address,
          phone: customer.phone
        },
        placeOfSupply: customer.stateCode,
        isInterState: gst.isInterState,
        invoiceDate: new Date(),
        items: gst.items,
        totalTaxableAmount: gst.totalTaxableAmount,
        totalCgst: gst.totalCgst,
        totalSgst: gst.totalSgst,
        totalIgst: gst.totalIgst,
        totalTax: gst.totalTax,
        roundOff: gst.roundOff,
        grandTotal: gst.grandTotal,
        paidAmount: paid,
        dueAmount: due,
        paymentStatus: due === 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID',
        paymentMode: 'UPI',
        status: 'ACTIVE',
        notes: 'Initial opening sales bill'
      });

      // Update customer balance
      customer.outstandingBalance += due;
      await customer.save();

      // Deduct batch stock
      for (const item of gst.items) {
        await InventoryBatch.findOneAndUpdate(
          { sellerId: seller._id, productId: item.productId, packSize: item.packSize },
          { $inc: { availableQuantity: -item.quantity } }
        );
      }

      // Record payment receipt
      await Payment.create({
        sellerId: seller._id,
        partyId: customer._id,
        partyName: customer.name,
        paymentType: 'RECEIPT',
        voucherNumber: `RCT-${Math.floor(1000 + Math.random() * 9000)}`,
        amount: paid,
        paymentMode: 'UPI',
        referenceNumber: 'UPI9384729102',
        invoiceId: invoice._id,
        notes: `Advance collection against #${invNum}`
      });

      console.log(`Created sample GST Invoice #${invNum} and Payment receipt for ${seller.businessName}.`);
    }
  } catch (err) {
    console.error(`Error seeding business data for ${seller.businessName}:`, err);
  }
}

seedTestAccounts();
