import mongoose from 'mongoose';
import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';
import { Product } from '../src/models/Product.js';
import { InventoryBatch } from '../src/models/InventoryBatch.js';
import { Party } from '../src/models/Party.js';
import { Purchase } from '../src/models/Purchase.js';
import { Invoice } from '../src/models/Invoice.js';
import { Payment } from '../src/models/Payment.js';
import { PartyLedger } from '../src/models/PartyLedger.js';
import { calculateGST } from '../src/services/gstEngine.js';

const seed = async () => {
  await mongoose.connect(ENV.MONGODB_URI);
  console.log('Connected to MongoDB for seeding production dataset...');

  // Find Manufacturer Seller
  const seller = await Seller.findOne({ sellerType: 'MANUFACTURER' });
  if (!seller) {
    console.log('No Manufacturer seller found, skipping seed.');
    await mongoose.disconnect();
    return;
  }

  const sellerId = seller._id;

  // Clean existing non-user data for this seller so we don't duplicate on re-runs
  await Product.deleteMany({ sellerId });
  await InventoryBatch.deleteMany({ sellerId });
  await Party.deleteMany({ sellerId });
  await Purchase.deleteMany({ sellerId });
  await Invoice.deleteMany({ sellerId });
  await Payment.deleteMany({ sellerId });
  await PartyLedger.deleteMany({ sellerId });

  console.log(`Seeding data for seller: ${seller.businessName}`);

  // 1. Create Products
  const p1 = await Product.create({
    sellerId,
    name: 'Royale Luxury Silk Emulsion',
    brand: 'Nature Tree Paints',
    category: 'INTERIOR_EMULSION',
    baseType: 'BASE_1',
    finish: 'SATIN',
    hsnCode: '3209',
    gstRate: 18,
    packSizes: [
      { size: '20L', unit: 'L', mrp: 8200, distributorPrice: 5800, dealerPrice: 6200, retailPrice: 7600 },
      { size: '10L', unit: 'L', mrp: 4300, distributorPrice: 3050, dealerPrice: 3250, retailPrice: 3950 },
      { size: '4L', unit: 'L', mrp: 1850, distributorPrice: 1300, dealerPrice: 1400, retailPrice: 1700 },
      { size: '1L', unit: 'L', mrp: 520, distributorPrice: 360, dealerPrice: 390, retailPrice: 480 }
    ],
    shades: [
      { code: '0412', name: 'Morning Frost', hex: '#EAE6DF' },
      { code: '7820', name: 'Royal Sapphire', hex: '#1C3F6E' },
      { code: '0915', name: 'Desert Sun', hex: '#E8B86D' }
    ],
    description: 'Ultra-luxury interior emulsion with Teflon surface protector'
  });

  const p2 = await Product.create({
    sellerId,
    name: 'Apex Ultima Exterior Emulsion',
    brand: 'Nature Tree Paints',
    category: 'EXTERIOR_EMULSION',
    baseType: 'BASE_1',
    finish: 'SHEEN',
    hsnCode: '3209',
    gstRate: 18,
    packSizes: [
      { size: '20L', unit: 'L', mrp: 7400, distributorPrice: 5200, dealerPrice: 5600, retailPrice: 6800 },
      { size: '10L', unit: 'L', mrp: 3900, distributorPrice: 2750, dealerPrice: 2950, retailPrice: 3550 },
      { size: '4L', unit: 'L', mrp: 1650, distributorPrice: 1180, dealerPrice: 1260, retailPrice: 1500 }
    ],
    shades: [
      { code: '8210', name: 'Terracotta Classic', hex: '#B8533D' },
      { code: '0204', name: 'Alpine Snow', hex: '#F0F2F5' }
    ],
    description: 'Weatherproof exterior paint with 7-year anti-algal warranty'
  });

  const p3 = await Product.create({
    sellerId,
    name: 'TruCare Acrylic Wall Putty',
    brand: 'Nature Tree Paints',
    category: 'WALL_PUTTY',
    baseType: 'READY_MIX',
    finish: 'MATT',
    hsnCode: '3214',
    gstRate: 18,
    packSizes: [
      { size: '40kg', unit: 'kg', mrp: 1100, distributorPrice: 780, dealerPrice: 830, retailPrice: 990 },
      { size: '20kg', unit: 'kg', mrp: 590, distributorPrice: 420, dealerPrice: 450, retailPrice: 530 }
    ],
    description: 'Water-resistant white cement-based polymer putty for smooth finish'
  });

  const p4 = await Product.create({
    sellerId,
    name: 'Decora Synthetic Gloss Enamel',
    brand: 'Nature Tree Paints',
    category: 'ENAMEL',
    baseType: 'BASE_2',
    finish: 'HIGH_GLOSS',
    hsnCode: '3208',
    gstRate: 18,
    packSizes: [
      { size: '20L', unit: 'L', mrp: 6200, distributorPrice: 4400, dealerPrice: 4700, retailPrice: 5600 },
      { size: '4L', unit: 'L', mrp: 1350, distributorPrice: 960, dealerPrice: 1040, retailPrice: 1240 },
      { size: '1L', unit: 'L', mrp: 380, distributorPrice: 270, dealerPrice: 290, retailPrice: 345 }
    ],
    description: 'High gloss enamel for wood and metal surfaces'
  });

  console.log('✓ 4 Paint Products Created');

  // 2. Create Parties (Supplier, Dealer, Contractor)
  const supplier = await Party.create({
    sellerId,
    name: 'National Chemical Resins Ltd',
    partyType: 'SUPPLIER',
    gstin: '27AAACN5555P1Z1',
    stateCode: '27',
    stateName: 'Maharashtra',
    phone: '9822114477',
    address: { street: 'MIDC Phase II', city: 'Pune', state: 'Maharashtra', pincode: '411026' }
  });

  const dealer = await Party.create({
    sellerId,
    name: 'Shree Ram Paint & Hardware',
    tradeName: 'Shree Ram Paints',
    partyType: 'DEALER',
    gstin: '27AABCS4444M1Z2',
    stateCode: '27',
    stateName: 'Maharashtra',
    phone: '9822338811',
    creditLimit: 200000,
    address: { street: 'Station Road', city: 'Nashik', state: 'Maharashtra', pincode: '422001' }
  });

  const interstateDealer = await Party.create({
    sellerId,
    name: 'Gujarat Paint Depot',
    tradeName: 'Gujarat Paint House',
    partyType: 'DEALER',
    gstin: '24AACCG2222K1Z9',
    stateCode: '24',
    stateName: 'Gujarat',
    phone: '9898112233',
    creditLimit: 300000,
    address: { street: 'Ring Road', city: 'Surat', state: 'Gujarat', pincode: '395002' }
  });

  console.log('✓ 3 Parties Created (Supplier, Intra Dealer, Inter Dealer)');

  // 3. Create Inward Purchase Bills & Stock Batches
  const purchase1 = await Purchase.create({
    sellerId,
    supplierId: supplier._id,
    supplierName: supplier.name,
    purchaseNumber: 'PUR/26-27/0001',
    supplierInvoiceNumber: 'NCR/8892',
    purchaseDate: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000), // 10 days ago
    items: [
      {
        productId: p1._id,
        productName: p1.name,
        packSize: '20L',
        batchNumber: 'BATCH-26-R01',
        quantity: 60,
        unitPrice: 5000,
        taxableAmount: 300000,
        gstRate: 18,
        cgstAmount: 27000,
        sgstAmount: 27000,
        igstAmount: 0,
        totalAmount: 354000
      },
      {
        productId: p2._id,
        productName: p2.name,
        packSize: '20L',
        batchNumber: 'BATCH-26-A01',
        quantity: 40,
        unitPrice: 4500,
        taxableAmount: 180000,
        gstRate: 18,
        cgstAmount: 16200,
        sgstAmount: 16200,
        igstAmount: 0,
        totalAmount: 212400
      },
      {
        productId: p3._id,
        productName: p3.name,
        packSize: '40kg',
        batchNumber: 'BATCH-26-P01',
        quantity: 100,
        unitPrice: 700,
        taxableAmount: 70000,
        gstRate: 18,
        cgstAmount: 6300,
        sgstAmount: 6300,
        igstAmount: 0,
        totalAmount: 82600
      }
    ],
    subTotal: 550000,
    taxTotal: 99000,
    grandTotal: 649000,
    paidAmount: 400000,
    paymentStatus: 'PARTIAL',
    notes: 'Initial production batch stock inward'
  });

  // Create Batches for inventory
  const b1 = await InventoryBatch.create({
    sellerId,
    productId: p1._id,
    packSize: '20L',
    batchNumber: 'BATCH-26-R01',
    quantity: 60,
    availableQuantity: 45, // 15 sold below
    unitCost: 5000,
    location: 'Warehouse A / Bay 1',
    status: 'ACTIVE'
  });

  const b2 = await InventoryBatch.create({
    sellerId,
    productId: p2._id,
    packSize: '20L',
    batchNumber: 'BATCH-26-A01',
    quantity: 40,
    availableQuantity: 30, // 10 sold below
    unitCost: 4500,
    location: 'Warehouse A / Bay 2',
    status: 'ACTIVE'
  });

  const b3 = await InventoryBatch.create({
    sellerId,
    productId: p3._id,
    packSize: '40kg',
    batchNumber: 'BATCH-26-P01',
    quantity: 100,
    availableQuantity: 80,
    unitCost: 700,
    location: 'Warehouse B / Bay Putty',
    status: 'ACTIVE'
  });

  // Also create a low stock batch for testing alerts
  await InventoryBatch.create({
    sellerId,
    productId: p4._id,
    packSize: '20L',
    batchNumber: 'BATCH-26-E01',
    quantity: 20,
    availableQuantity: 3, // LOW STOCK ALERT!
    unitCost: 4000,
    location: 'Warehouse A / Bay 3',
    status: 'ACTIVE'
  });

  console.log('✓ 4 Inventory Batches Created (Including Low Stock alert)');

  // 4. Create Intra-State GST Tax Invoice to Shree Ram Paints (27 to 27)
  const intraGST = calculateGST({
    sellerStateCode: '27',
    buyerStateCode: '27',
    items: [
      {
        productId: p1._id,
        quantity: 15,
        unitPrice: 6200,
        discountPercent: 5,
        gstRate: 18
      },
      {
        productId: p2._id,
        quantity: 10,
        unitPrice: 5600,
        discountPercent: 5,
        gstRate: 18
      }
    ]
  });

  const invoice1 = await Invoice.create({
    sellerId,
    invoiceNumber: `${seller.invoiceSettings?.prefix || 'INV'}-26-27-0001`,
    invoiceType: 'TAX_INVOICE',
    partyId: dealer._id,
    buyerDetails: {
      name: dealer.name,
      tradeName: dealer.tradeName,
      gstin: dealer.gstin,
      stateCode: dealer.stateCode,
      stateName: dealer.stateName,
      phone: dealer.phone
    },
    placeOfSupply: '27',
    isInterState: false,
    invoiceDate: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
    items: [
      {
        productId: p1._id,
        productName: p1.name,
        packSize: '20L',
        shadeCode: '7820',
        shadeName: 'Royal Sapphire',
        batchId: b1._id,
        batchNumber: b1.batchNumber,
        quantity: 15,
        unitPrice: 6200,
        discountPercent: 5,
        discountAmount: 4650,
        taxableAmount: 88350,
        hsnCode: '3209',
        gstRate: 18,
        cgstRate: 9,
        cgstAmount: 7951.5,
        sgstRate: 9,
        sgstAmount: 7951.5,
        igstRate: 0,
        igstAmount: 0,
        totalAmount: 104253
      },
      {
        productId: p2._id,
        productName: p2.name,
        packSize: '20L',
        shadeCode: '8210',
        shadeName: 'Terracotta Classic',
        batchId: b2._id,
        batchNumber: b2.batchNumber,
        quantity: 10,
        unitPrice: 5600,
        discountPercent: 5,
        discountAmount: 2800,
        taxableAmount: 53200,
        hsnCode: '3209',
        gstRate: 18,
        cgstRate: 9,
        cgstAmount: 4788,
        sgstRate: 9,
        sgstAmount: 4788,
        igstRate: 0,
        igstAmount: 0,
        totalAmount: 62776
      }
    ],
    totalTaxableAmount: 141550,
    totalCgst: 12739.5,
    totalSgst: 12739.5,
    totalIgst: 0,
    totalTax: 25479,
    roundOff: 0,
    grandTotal: 167029,
    paidAmount: 100000,
    dueAmount: 67029,
    paymentStatus: 'PARTIAL',
    status: 'ACTIVE',
    eWayBillRequired: true,
    notes: 'Dispatched via Express Logistics'
  });

  dealer.outstandingBalance = 67029;
  await dealer.save();

  // Ledger entry
  await PartyLedger.create({
    sellerId,
    partyId: dealer._id,
    date: invoice1.invoiceDate,
    entryType: 'INVOICE',
    referenceNumber: invoice1.invoiceNumber,
    description: `Tax Invoice #${invoice1.invoiceNumber}`,
    debit: 167029,
    credit: 100000,
    runningBalance: 67029
  });

  // 5. Create Payment Receipt
  await Payment.create({
    sellerId,
    partyId: dealer._id,
    partyName: dealer.name,
    paymentType: 'RECEIPT',
    voucherNumber: 'RCT/26-27/0001',
    paymentDate: new Date(),
    amount: 30000,
    paymentMode: 'NEFT',
    referenceNumber: 'HDFC9982310',
    invoiceId: invoice1._id,
    notes: 'Part settlement for INV-26-27-0001'
  });

  dealer.outstandingBalance -= 30000;
  await dealer.save();

  await PartyLedger.create({
    sellerId,
    partyId: dealer._id,
    date: new Date(),
    entryType: 'PAYMENT',
    referenceNumber: 'RCT/26-27/0001',
    description: `Received via NEFT (Ref: HDFC9982310)`,
    debit: 0,
    credit: 30000,
    runningBalance: dealer.outstandingBalance
  });

  invoice1.paidAmount += 30000;
  invoice1.dueAmount -= 30000;
  await invoice1.save();

  console.log('✓ Intra-State Invoice, Ledger & Payment Receipt created');
  console.log(`✓ Dealer Outstanding: ₹${dealer.outstandingBalance}`);

  await mongoose.disconnect();
  console.log('Production seed completed successfully!');
};

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
