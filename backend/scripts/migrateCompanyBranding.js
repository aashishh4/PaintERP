import mongoose from 'mongoose';
import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { Product } from '../src/models/Product.js';

async function migrateCompanyBranding() {
  console.log('======================================================================');
  console.log('PAINTERP – COMPANY BRANDING MIGRATION (NATURE TREE PAINTS PVT. LTD.)');
  console.log('======================================================================\n');

  await mongoose.connect(ENV.MONGODB_URI);
  console.log('Connected to MongoDB.\n');

  try {
    // 1. Update Manufacturer Seller entities in MongoDB
    const sellersUpdated = await Seller.updateMany(
      {
        $or: [
          { businessName: /Alpha Paints/i },
          { tradeName: /Alpha Paints/i },
          { sellerType: 'MANUFACTURER' }
        ]
      },
      {
        $set: {
          businessName: 'NATURE TREE PAINTS PVT. LTD.',
          tradeName: 'Nature Tree Paints',
          'bankDetails.accountName': 'NATURE TREE PAINTS PVT. LTD.',
          'bankDetails.upiId': 'naturetreepaints@hdfcbank'
        }
      }
    );
    console.log(`Updated ${sellersUpdated.modifiedCount} Manufacturer Seller document(s) to "NATURE TREE PAINTS PVT. LTD."`);

    // 2. Update any products branded as Alpha Paints
    const productsUpdated = await Product.updateMany(
      { brand: /Alpha Paints/i },
      { $set: { brand: 'Nature Tree Paints' } }
    );
    console.log(`Updated ${productsUpdated.modifiedCount} Product document(s) to brand "Nature Tree Paints"`);

    // 3. Verify Manufacturer in DB
    const mfrSeller = await Seller.findOne({ sellerType: 'MANUFACTURER' });
    console.log('\nActive Manufacturer Seller in Database:');
    console.log(' - ID:', mfrSeller?._id);
    console.log(' - Business Name:', mfrSeller?.businessName);
    console.log(' - Trade Name:', mfrSeller?.tradeName);
    console.log(' - Seller Type:', mfrSeller?.sellerType);
    console.log(' - GSTIN:', mfrSeller?.gstin);
    console.log(' - State:', mfrSeller?.stateName);

    console.log('\nBranding migration in database completed successfully.');
  } finally {
    await mongoose.disconnect();
  }
}

migrateCompanyBranding().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
