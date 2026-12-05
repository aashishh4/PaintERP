import PDFDocument from 'pdfkit';
import { numberToWordsINR } from './pdfInvoiceService.js';

/**
 * Streams a branded Official Payment Collection Receipt PDF.
 * @param {Object} payment - Populated Payment document
 * @param {Object} party - Distributor Party document
 * @param {Object} seller - Company Seller document
 * @param {Object} res - Express response stream
 */
export function streamPaymentReceiptPdf(payment, party, seller, res) {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 36,
    bufferPages: true
  });

  doc.pipe(res);

  const isCancelled = payment.status === 'CANCELLED' || payment.isCancelled;

  // 1. Top Bar / Document Title
  const headerColor = isCancelled ? '#991b1b' : '#1e3a8a';
  doc.rect(36, 36, 523, 26).fill(headerColor);
  doc.fillColor('#ffffff').fontSize(13).font('Helvetica-Bold')
    .text(isCancelled ? 'PAYMENT RECEIPT (CANCELLED & REVERSED)' : 'OFFICIAL PAYMENT RECEIPT', 40, 43, { align: 'center', width: 515 });

  let curY = 70;

  // 2. Cancellation Banner if cancelled
  if (isCancelled) {
    doc.rect(36, curY, 523, 22).fill('#fee2e2');
    doc.fillColor('#991b1b').fontSize(9).font('Helvetica-Bold')
      .text(`CANCELLED: ${payment.cancellationReason || 'Reversed by Company Administration'} (Reversal Ref: ${payment.cancellationVoucherNumber || 'N/A'})`, 42, curY + 6, { align: 'center', width: 511 });
    curY += 28;
  }

  // 3. Seller and Receipt Information Grid
  doc.rect(36, curY, 523, 110).strokeColor('#cbd5e1').stroke();
  doc.moveTo(36, curY + 22).lineTo(559, curY + 22).stroke();
  doc.moveTo(290, curY).lineTo(290, curY + 110).stroke();

  // Left Column: Seller Header (Company)
  doc.fillColor('#0f172a').fontSize(8).font('Helvetica-Bold')
    .text('ISSUING COMPANY', 42, curY + 6);
  doc.fontSize(10).font('Helvetica-Bold')
    .text(seller?.businessName || 'Nature Tree Paints Pvt. Ltd.', 42, curY + 28);
  doc.fontSize(8).font('Helvetica').fillColor('#334155');
  const sellerAddr = seller?.address
    ? `${seller.address.street || ''}, ${seller.address.city || ''}, ${seller.address.state || ''} - ${seller.address.pincode || ''}`
    : '';
  doc.text(sellerAddr, 42, curY + 42, { width: 235 });
  doc.text(`GSTIN: ${seller?.gstin || 'UNREGISTERED'}`, 42, curY + 64);
  doc.text(`State: ${seller?.stateName || 'Maharashtra'} (Code: ${seller?.stateCode || '27'})`, 42, curY + 76);
  doc.text(`Phone: ${seller?.contact?.phone || 'N/A'} | Email: ${seller?.contact?.email || 'N/A'}`, 42, curY + 88, { width: 235 });

  // Right Column: Receipt Details
  doc.fillColor('#0f172a').fontSize(8).font('Helvetica-Bold')
    .text('RECEIPT & TRANSACTION DETAILS', 296, curY + 6);

  doc.fontSize(8).font('Helvetica-Bold').fillColor('#0f172a')
    .text('Receipt Voucher No:', 296, curY + 28)
    .font('Helvetica').text(`${payment.voucherNumber}`, 400, curY + 28);

  const formattedDate = new Date(payment.paymentDate || payment.createdAt).toLocaleDateString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric'
  });
  doc.font('Helvetica-Bold').text('Receipt Date:', 296, curY + 42)
    .font('Helvetica').text(formattedDate, 400, curY + 42);

  doc.font('Helvetica-Bold').text('Payment Mode:', 296, curY + 56)
    .font('Helvetica').text(`${payment.paymentMode || 'UPI'}`, 400, curY + 56);

  if (payment.referenceNumber) {
    doc.font('Helvetica-Bold').text('Ref / UTR No:', 296, curY + 70)
      .font('Helvetica').text(`${payment.referenceNumber}`, 400, curY + 70);
  }

  doc.font('Helvetica-Bold').text('Receipt Status:', 296, curY + 84)
    .font('Helvetica-Bold').fillColor(isCancelled ? '#dc2626' : '#16a34a')
    .text(payment.status || 'ACTIVE', 400, curY + 84);

  curY += 118;

  // 4. Distributor / Payer Box
  doc.rect(36, curY, 523, 62).strokeColor('#cbd5e1').stroke();
  doc.moveTo(36, curY + 20).lineTo(559, curY + 20).stroke();

  doc.fillColor('#0f172a').fontSize(8).font('Helvetica-Bold')
    .text('RECEIVED FROM (DISTRIBUTOR / BUYER DETAILS)', 42, curY + 5);

  doc.fontSize(9).font('Helvetica-Bold').fillColor('#0f172a')
    .text(party?.name || payment.partyName || 'Distributor', 42, curY + 26);
  if (party?.tradeName && party.tradeName !== party.name) {
    doc.fontSize(8).font('Helvetica').fillColor('#475569')
      .text(`Trade Name: ${party.tradeName}`, 42, curY + 38);
  }
  doc.fontSize(8).font('Helvetica').fillColor('#334155');
  const partyAddr = party?.address
    ? `${party.address.street || ''}, ${party.address.city || ''}, ${party.address.state || ''} - ${party.address.pincode || ''}`
    : '';
  doc.text(partyAddr, 42, curY + (party?.tradeName && party.tradeName !== party.name ? 48 : 38), { width: 300 });

  doc.font('Helvetica-Bold').text(`GSTIN:`, 360, curY + 26)
    .font('Helvetica').text(`${party?.gstin || 'UNREGISTERED'}`, 410, curY + 26);
  doc.font('Helvetica-Bold').text(`Phone:`, 360, curY + 38)
    .font('Helvetica').text(`${party?.phone || 'N/A'}`, 410, curY + 38);

  curY += 70;

  // 5. Amount Received Box (Highlighted)
  doc.rect(36, curY, 523, 40).fill('#f8fafc').strokeColor('#cbd5e1').stroke();
  doc.fillColor('#0f172a').fontSize(9).font('Helvetica-Bold')
    .text('TOTAL AMOUNT RECEIVED:', 44, curY + 8);
  doc.fillColor('#1e3a8a').fontSize(14).font('Helvetica-Bold')
    .text(`INR ${Number(payment.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, 220, curY + 6);
  doc.fillColor('#475569').fontSize(8).font('Helvetica')
    .text(`Amount in Words: ${numberToWordsINR(payment.amount)}`, 44, curY + 24, { width: 505 });

  curY += 48;

  // 6. Invoice Allocation Table
  const allocations = Array.isArray(payment.allocations) && payment.allocations.length > 0
    ? payment.allocations
    : payment.invoiceId
      ? [{ invoiceNumber: payment.invoiceId?.invoiceNumber || 'Linked Invoice', allocatedAmount: payment.amount - (payment.unallocatedAmount || 0) }]
      : [];

  const tableTop = curY;
  doc.rect(36, tableTop, 523, 20).fill('#f1f5f9').strokeColor('#cbd5e1').stroke();
  doc.fillColor('#0f172a').fontSize(8).font('Helvetica-Bold');
  doc.text('S.No.', 42, tableTop + 5, { width: 30 });
  doc.text('Invoice Number / Particulars', 80, tableTop + 5, { width: 260 });
  doc.text('Allocated / Cleared Amount', 360, tableTop + 5, { width: 185, align: 'right' });

  curY = tableTop + 20;

  let totalAllocated = 0;
  if (allocations.length > 0) {
    allocations.forEach((alloc, idx) => {
      const rowY = curY;
      const amt = Number(alloc.allocatedAmount) || 0;
      totalAllocated += amt;

      doc.rect(36, rowY, 523, 18).strokeColor('#e2e8f0').stroke();
      doc.fillColor('#334155').fontSize(8).font('Helvetica');
      doc.text(String(idx + 1), 42, rowY + 5, { width: 30 });
      doc.text(alloc.invoiceNumber || 'Tax Invoice', 80, rowY + 5, { width: 260 });
      doc.font('Helvetica-Bold').fillColor('#0f172a')
        .text(`INR ${amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, 360, rowY + 5, { width: 185, align: 'right' });

      curY += 18;
    });
  } else {
    // On-account receipt with no specific invoice allocations
    doc.rect(36, curY, 523, 18).strokeColor('#e2e8f0').stroke();
    doc.fillColor('#64748b').fontSize(8).font('Helvetica-Oblique');
    doc.text('1', 42, curY + 5, { width: 30 });
    doc.text('On-Account Advance Payment (No specific invoices linked)', 80, curY + 5, { width: 260 });
    doc.font('Helvetica-Bold').fillColor('#0f172a')
      .text('INR 0.00', 360, curY + 5, { width: 185, align: 'right' });
    curY += 18;
  }

  // 7. Unallocated Advance Row
  const unallocated = Number(payment.unallocatedAmount) || 0;
  if (unallocated > 0) {
    doc.rect(36, curY, 523, 18).fill('#f0fdf4').strokeColor('#cbd5e1').stroke();
    doc.fillColor('#166534').fontSize(8).font('Helvetica-Bold');
    doc.text('On-Account Advance (Held for future invoice settlement):', 80, curY + 5, { width: 260 });
    doc.text(`INR ${unallocated.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, 360, curY + 5, { width: 185, align: 'right' });
    curY += 18;
  }

  // 8. Total Summary Row
  doc.rect(36, curY, 523, 20).fill('#e2e8f0').strokeColor('#cbd5e1').stroke();
  doc.fillColor('#0f172a').fontSize(8).font('Helvetica-Bold');
  doc.text('TOTAL RECEIVED SETTLEMENT:', 80, curY + 6, { width: 260 });
  doc.text(`INR ${Number(payment.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, 360, curY + 6, { width: 185, align: 'right' });
  curY += 28;

  // 9. Notes if any
  if (payment.notes) {
    doc.fillColor('#64748b').fontSize(8).font('Helvetica-Bold')
      .text('Notes / Remarks:', 36, curY);
    doc.font('Helvetica').fillColor('#334155')
      .text(payment.notes, 36, curY + 12, { width: 523 });
    curY += 28;
  }

  // 10. Signatory and Disclaimer Footer
  const footerY = Math.max(curY + 20, 680);

  doc.rect(36, footerY, 250, 65).strokeColor('#e2e8f0').stroke();
  doc.fillColor('#475569').fontSize(7).font('Helvetica-Bold')
    .text('IMPORTANT TERMS & CONDITIONS', 42, footerY + 6);
  doc.fontSize(6.5).font('Helvetica').fillColor('#64748b');
  doc.text('1. Receipts are subject to realization of Cheque / Electronic clearance.', 42, footerY + 18, { width: 238 });
  doc.text('2. Payments are credited against specified invoices or held on-account as recorded above.', 42, footerY + 28, { width: 238 });
  doc.text('3. This is a computer generated official payment voucher receipt.', 42, footerY + 38, { width: 238 });

  doc.rect(306, footerY, 253, 65).strokeColor('#e2e8f0').stroke();
  doc.fillColor('#0f172a').fontSize(8).font('Helvetica-Bold')
    .text(`For ${seller?.businessName || 'Nature Tree Paints Pvt. Ltd.'}`, 312, footerY + 6, { align: 'right', width: 241 });
  doc.fontSize(7).font('Helvetica').fillColor('#64748b')
    .text('Authorized Signatory / Accounts Department', 312, footerY + 48, { align: 'right', width: 241 });

  doc.end();
}
