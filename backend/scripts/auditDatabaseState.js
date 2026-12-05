import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db';

async function audit() {
  await mongoose.connect(MONGODB_URI);
  console.log('Database connected:', mongoose.connection.name);
  console.log('Host:', mongoose.connection.host, 'Port:', mongoose.connection.port);

  // Check Admin Users
  const adminUsers = await mongoose.connection.db.collection('users').find({
    role: { $in: ['SUPER_ADMIN', 'COMPANY_ADMIN', 'MANUFACTURER'] }
  }).toArray();
  console.log('\n--- Admin Users (' + adminUsers.length + ') ---');
  for (const u of adminUsers) {
    console.log(u._id.toString(), u.role, u.email, u.name, 'sellerId:', u.sellerId?.toString());
  }

  // Check Manufacturer Sellers
  const mSellers = await mongoose.connection.db.collection('sellers').find({ sellerType: 'MANUFACTURER' }).toArray();
  console.log('\n--- Manufacturer Sellers (' + mSellers.length + ') ---');
  for (const s of mSellers) {
    console.log(s._id.toString(), s.businessName, s.tradeName, s.gstin, s.contact?.email || s.email);
  }

  // All Sellers breakdown
  const sellersByType = await mongoose.connection.db.collection('sellers').aggregate([
    { $group: { _id: '$sellerType', count: { $sum: 1 } } }
  ]).toArray();
  console.log('\n--- Sellers by Type ---', sellersByType);

  // All Users breakdown
  const usersByRole = await mongoose.connection.db.collection('users').aggregate([
    { $group: { _id: '$role', count: { $sum: 1 } } }
  ]).toArray();
  console.log('\n--- Users by Role ---', usersByRole);

  // Parties breakdown by seller
  const partiesBySeller = await mongoose.connection.db.collection('parties').aggregate([
    { $group: { _id: { sellerId: '$sellerId', partyType: '$partyType' }, count: { $sum: 1 } } }
  ]).toArray();
  console.log('\n--- Parties by Seller & Type ---', partiesBySeller);

  // Invoices by seller
  const invoicesBySeller = await mongoose.connection.db.collection('invoices').aggregate([
    { $group: { _id: '$sellerId', count: { $sum: 1 } } }
  ]).toArray();
  console.log('\n--- Invoices by Seller ---', invoicesBySeller);

  // Payments by seller
  const paymentsBySeller = await mongoose.connection.db.collection('payments').aggregate([
    { $group: { _id: '$sellerId', count: { $sum: 1 } } }
  ]).toArray();
  console.log('\n--- Payments by Seller ---', paymentsBySeller);

  // Vouchers by seller
  const vouchersBySeller = await mongoose.connection.db.collection('vouchers').aggregate([
    { $group: { _id: '$sellerId', count: { $sum: 1 } } }
  ]).toArray();
  console.log('\n--- Vouchers by Seller ---', vouchersBySeller);

  await mongoose.disconnect();
}

audit().catch(console.error);
