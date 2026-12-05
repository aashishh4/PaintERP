import { E_WAY_BILL_THRESHOLD } from '../constants/gstConstants.js';

export const calculateGST = ({
  sellerStateCode,
  buyerStateCode,
  items = []
}) => {
  const isInterState = String(sellerStateCode).padStart(2, '0') !== String(buyerStateCode).padStart(2, '0');

  let totalTaxableAmount = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;

  const processedItems = items.map((item) => {
    const quantity = Number(item.quantity) || 1;
    const unitPrice = Number(item.unitPrice) || 0;
    const discountPercent = Number(item.discountPercent) || 0;
    const gstRate = Number(item.gstRate) || 18;

    const grossAmount = quantity * unitPrice;
    const discountAmount = Number(((grossAmount * discountPercent) / 100).toFixed(2));
    const taxableAmount = Number((grossAmount - discountAmount).toFixed(2));

    let cgstRate = 0;
    let cgstAmount = 0;
    let sgstRate = 0;
    let sgstAmount = 0;
    let igstRate = 0;
    let igstAmount = 0;

    if (isInterState) {
      igstRate = gstRate;
      igstAmount = Number(((taxableAmount * igstRate) / 100).toFixed(2));
    } else {
      cgstRate = gstRate / 2;
      cgstAmount = Number(((taxableAmount * cgstRate) / 100).toFixed(2));
      sgstRate = gstRate / 2;
      sgstAmount = Number(((taxableAmount * sgstRate) / 100).toFixed(2));
    }

    const itemTaxTotal = cgstAmount + sgstAmount + igstAmount;
    const itemTotal = Number((taxableAmount + itemTaxTotal).toFixed(2));

    totalTaxableAmount += taxableAmount;
    totalCgst += cgstAmount;
    totalSgst += sgstAmount;
    totalIgst += igstAmount;

    return {
      ...item,
      quantity,
      unitPrice,
      discountPercent,
      discountAmount,
      taxableAmount,
      gstRate,
      cgstRate,
      cgstAmount,
      sgstRate,
      sgstAmount,
      igstRate,
      igstAmount,
      totalAmount: itemTotal
    };
  });

  const totalTax = Number((totalCgst + totalSgst + totalIgst).toFixed(2));
  const rawGrandTotal = Number((totalTaxableAmount + totalTax).toFixed(2));
  const grandTotal = Math.round(rawGrandTotal);
  const roundOff = Number((grandTotal - rawGrandTotal).toFixed(2));

  return {
    isInterState,
    items: processedItems,
    totalTaxableAmount: Number(totalTaxableAmount.toFixed(2)),
    totalCgst: Number(totalCgst.toFixed(2)),
    totalSgst: Number(totalSgst.toFixed(2)),
    totalIgst: Number(totalIgst.toFixed(2)),
    totalTax,
    roundOff,
    grandTotal,
    eWayBillRequired: grandTotal >= E_WAY_BILL_THRESHOLD
  };
};
