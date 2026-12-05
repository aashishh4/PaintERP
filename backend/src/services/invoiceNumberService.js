import { Seller } from '../models/Seller.js';

export const generateNextInvoiceNumber = async (sellerId) => {
  const seller = await Seller.findById(sellerId);
  if (!seller) throw new Error('Seller not found');

  const prefix = seller.invoiceSettings?.prefix || 'INV';
  const fy = seller.invoiceSettings?.financialYear || '26-27';

  // Atomically increment currentSequence in Seller document
  const updatedSeller = await Seller.findByIdAndUpdate(
    sellerId,
    { $inc: { 'invoiceSettings.currentSequence': 1 } },
    { new: true }
  );

  const seq = updatedSeller.invoiceSettings.currentSequence;
  const paddedSeq = String(seq).padStart(4, '0');

  return `${prefix}-${fy}-${paddedSeq}`;
};

export const generateNextPurchaseNumber = async (sellerId) => {
  const count = await import('../models/Purchase.js').then((m) =>
    m.Purchase.countDocuments({ sellerId })
  );
  const next = count + 1;
  return `PUR/26-27/${String(next).padStart(4, '0')}`;
};

export const generateNextPaymentNumber = async (sellerId, paymentType = 'RECEIPT') => {
  const count = await import('../models/Payment.js').then((m) =>
    m.Payment.countDocuments({ sellerId, paymentType })
  );
  const prefix = paymentType === 'RECEIPT' ? 'RCT' : 'PAY';
  const next = count + 1;
  return `${prefix}/26-27/${String(next).padStart(4, '0')}`;
};
