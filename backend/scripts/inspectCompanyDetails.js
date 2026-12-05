import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db';

async function inspectVouchers() {
  await mongoose.connect(MONGODB_URI);
  console.log('Connected to DB:', mongoose.connection.name);

  const companySellerId = new mongoose.Types.ObjectId('6af81e8f22b4c96bc676e0af');
  const distSellerId = new mongoose.Types.ObjectId('6afacf7024b2b98ffdaeac0f');

  // Company Vouchers
  const compVouchers = await mongoose.connection.db.collection('vouchers').find({
    sellerId: companySellerId
  }).toArray();
  console.log(`\n--- Company Vouchers (${compVouchers.length}) ---`);
  for (const v of compVouchers) {
    console.log(v._id.toString(), v.voucherNumber, v.voucherType, 'date:', v.voucherDate?.toISOString()?.slice(0, 10), 'amt:', v.totalAmount, 'narr:', v.narration?.slice(0, 40));
  }

  // Distributor Vouchers
  const distVouchers = await mongoose.connection.db.collection('vouchers').find({
    sellerId: distSellerId
  }).toArray();
  console.log(`\n--- Distributor Vouchers (${distVouchers.length}) ---`);
  for (const v of distVouchers) {
    console.log(v._id.toString(), v.voucherNumber, v.voucherType, 'date:', v.voucherDate?.toISOString()?.slice(0, 10), 'amt:', v.totalAmount, 'narr:', v.narration?.slice(0, 40));
  }

  // Invoices for Company
  const compInvoices = await mongoose.connection.db.collection('invoices').find({
    sellerId: companySellerId
  }).toArray();
  console.log(`\n--- Company Invoices (${compInvoices.length}) ---`);
  for (const inv of compInvoices) {
    console.log(inv._id.toString(), inv.invoiceNumber, 'partyId:', inv.partyId?.toString(), 'grandTotal:', inv.grandTotal, 'due:', inv.dueAmount, 'status:', inv.paymentStatus);
  }

  // Payments for Company
  const compPayments = await mongoose.connection.db.collection('payments').find({
    sellerId: companySellerId
  }).toArray();
  console.log(`\n--- Company Payments (${compPayments.length}) ---`);
  for (const p of compPayments) {
    console.log(p._id.toString(), p.voucherNumber || p.paymentNumber, 'partyId:', p.partyId?.toString(), 'amt:', p.amount, 'cancelled:', p.isCancelled);
  }

  // Products for Company
  const compProducts = await mongoose.connection.db.collection('products').find({
    sellerId: companySellerId
  }).toArray();
  console.log(`\n--- Company Products (${compProducts.length}) ---`);
  for (const pr of compProducts) {
    console.log(pr._id.toString(), pr.name, pr.brand, pr.category);
  }

  // Inventory Batches for Company
  const compBatches = await mongoose.connection.db.collection('inventorybatches').find({
    sellerId: companySellerId
  }).toArray();
  console.log(`\n--- Company Inventory Batches (${compBatches.length}) ---`);
  for (const b of compBatches) {
    console.log(b._id.toString(), b.batchNumber, b.productName, 'pack:', b.packSize, 'qty:', b.availableQuantity);
  }

  await mongoose.disconnect();
}

inspectVouchers().catch(console.error);
