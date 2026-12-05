import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();

async function inspect() {
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;
  const companySellerId = new mongoose.Types.ObjectId('6af81e8f22b4c96bc676e0af');

  console.log('=== COMPANY BANK ACCOUNTS ===');
  const bankAccounts = await db.collection('bankaccounts').find({ sellerId: companySellerId }).toArray();
  console.log('Count:', bankAccounts.length);
  bankAccounts.forEach(b => console.log({
    _id: b._id.toString(),
    accountName: b.accountName,
    bankName: b.bankName,
    accountNumber: b.accountNumber,
    ledgerId: b.ledgerId ? b.ledgerId.toString() : null,
    currentBalance: b.currentBalance,
    isActive: b.isActive
  }));

  console.log('\n=== COMPANY MALL SETTLEMENT LEDGERS ===');
  const ledgers = await db.collection('accountledgers').find({
    sellerId: companySellerId,
    name: { $in: ['Payment Gateway Clearing A/c', 'Payment Gateway Charges', 'Advance from Customers', 'Bank Account'] }
  }).toArray();
  for (const l of ledgers) {
    const grp = await db.collection('accountgroups').findOne({ _id: l.groupId });
    console.log({
      _id: l._id.toString(),
      name: l.name,
      code: l.code,
      group: grp?.name,
      nature: grp?.nature,
      currentBalance: l.currentBalance
    });
  }

  console.log('\n=== COMPANY EXTERNAL SELLER MAPPINGS ===');
  const mappings = await db.collection('externalsellermappings').find({ sellerId: companySellerId }).toArray();
  mappings.forEach(m => console.log({
    _id: m._id.toString(),
    externalId: m.externalId,
    externalEntityType: m.externalEntityType,
    settlementBankAccountId: m.settlementBankAccountId ? m.settlementBankAccountId.toString() : null,
    paymentClearingLedgerId: m.paymentClearingLedgerId ? m.paymentClearingLedgerId.toString() : null,
    gatewayChargesLedgerId: m.gatewayChargesLedgerId ? m.gatewayChargesLedgerId.toString() : null,
    status: m.status
  }));

  console.log('\n=== EXTERNAL ORDERS SETTLEMENT STATE ===');
  const extOrders = await db.collection('externalorders').find({ companySellerId }).project({
    externalOrderId: 1,
    status: 1,
    'payment.paymentStatus': 1,
    'payment.capturedAmount': 1,
    'payment.gatewayPaymentId': 1,
    'settlement.settlementStatus': 1,
    'settlement.grossAmount': 1,
    'settlement.netSettledAmount': 1,
    'settlement.bankUtr': 1
  }).toArray();
  extOrders.forEach(o => console.log(o));

  await mongoose.disconnect();
}

inspect().catch(err => {
  console.error(err);
  process.exit(1);
});
