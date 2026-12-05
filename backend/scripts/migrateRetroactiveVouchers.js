import mongoose from 'mongoose';
import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { Invoice } from '../src/models/Invoice.js';
import { Purchase } from '../src/models/Purchase.js';
import { Payment } from '../src/models/Payment.js';
import { Voucher } from '../src/models/Voucher.js';
import { seedDefaultChartOfAccounts } from '../src/services/chartOfAccountsService.js';
import {
  autoPostInvoiceVoucher,
  autoPostPurchaseVoucher,
  autoPostPaymentVoucher
} from '../src/services/accountingEngine.js';

export async function migrateRetroactiveVouchers() {
  await mongoose.connect(ENV.MONGODB_URI);
  console.log('Connected to MongoDB for retroactive double-entry voucher migration...');

  const sellers = await Seller.find({ status: 'ACTIVE' });
  console.log(`Found ${sellers.length} active seller organization(s).`);

  let totalInvoicesMigrated = 0;
  let totalPurchasesMigrated = 0;
  let totalPaymentsMigrated = 0;

  for (const seller of sellers) {
    console.log(`\nProcessing seller: ${seller.businessName} (${seller._id})...`);
    await seedDefaultChartOfAccounts(seller._id);

    // 1. Invoices
    const invoices = await Invoice.find({ sellerId: seller._id, status: 'ACTIVE' });
    for (const inv of invoices) {
      const existingVoucher = await Voucher.findOne({
        sellerId: seller._id,
        'sourceEntity.entityType': 'Invoice',
        'sourceEntity.entityId': inv._id
      });
      if (!existingVoucher) {
        await autoPostInvoiceVoucher(inv);
        totalInvoicesMigrated++;
      }
    }

    // 2. Purchases
    const purchases = await Purchase.find({ sellerId: seller._id });
    for (const pur of purchases) {
      const existingVoucher = await Voucher.findOne({
        sellerId: seller._id,
        'sourceEntity.entityType': 'Purchase',
        'sourceEntity.entityId': pur._id
      });
      if (!existingVoucher) {
        await autoPostPurchaseVoucher(pur);
        totalPurchasesMigrated++;
      }
    }

    // 3. Payments
    const payments = await Payment.find({ sellerId: seller._id });
    for (const pay of payments) {
      const existingVoucher = await Voucher.findOne({
        sellerId: seller._id,
        'sourceEntity.entityType': 'Payment',
        'sourceEntity.entityId': pay._id
      });
      if (!existingVoucher) {
        await autoPostPaymentVoucher(pay);
        totalPaymentsMigrated++;
      }
    }
  }

  console.log('\n=============================================');
  console.log(' RETROACTIVE DOUBLE-ENTRY MIGRATION COMPLETE! ');
  console.log(` Invoices Posted : ${totalInvoicesMigrated}`);
  console.log(` Purchases Posted: ${totalPurchasesMigrated}`);
  console.log(` Payments Posted : ${totalPaymentsMigrated}`);
  console.log('=============================================\n');
}

if (process.argv[1]?.endsWith('migrateRetroactiveVouchers.js')) {
  migrateRetroactiveVouchers()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
