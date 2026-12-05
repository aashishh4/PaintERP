import PDFDocument from 'pdfkit';

/**
 * Convert number to Indian currency words
 */
export function numberToWordsINR(num) {
  if (!num || isNaN(num)) return 'Zero Rupees Only';
  const a = [
    '', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ',
    'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen '
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const inWords = (n) => {
    let str = '';
    if (n > 99) {
      str += a[Math.floor(n / 100)] + 'Hundred ';
      n %= 100;
    }
    if (n > 19) {
      str += b[Math.floor(n / 10)] + (n % 10 > 0 ? ' ' + a[n % 10] : ' ');
    } else if (n > 0) {
      str += a[n];
    }
    return str;
  };

  const rounded = Math.round(num);
  let crore = Math.floor(rounded / 10000000);
  let remainder = rounded % 10000000;
  let lakh = Math.floor(remainder / 100000);
  remainder %= 100000;
  let thousand = Math.floor(remainder / 1000);
  let hundreds = remainder % 1000;

  let out = '';
  if (crore > 0) out += inWords(crore) + 'Crore ';
  if (lakh > 0) out += inWords(lakh) + 'Lakh ';
  if (thousand > 0) out += inWords(thousand) + 'Thousand ';
  if (hundreds > 0) out += inWords(hundreds);

  return (out.trim() ? out.trim() : 'Zero') + ' Rupees Only';
}

/**
 * Generate GST Tax Invoice PDF Stream
 * @param {Object} invoice - Populated invoice with partyId and sellerId
 * @param {Object} res - Express response stream
 */
export function streamInvoicePdf(invoice, res) {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 36, // 0.5 inch margins
    bufferPages: true
  });

  doc.pipe(res);

  const seller = invoice.sellerId || {};
  const party = invoice.buyerDetails || invoice.partyId || {};
  const invoiceType = invoice.invoiceType === 'BILL_OF_SUPPLY' ? 'BILL OF SUPPLY' : 'TAX INVOICE';

  // 1. Top Bar / Document Title
  doc.rect(36, 36, 523, 24).fill('#1e3a8a');
  doc.fillColor('#ffffff').fontSize(12).font('Helvetica-Bold')
    .text(invoiceType, 40, 42, { align: 'center', width: 515 });

  let curY = 68;

  // 2. Seller and Buyer Information Grid
  doc.rect(36, curY, 523, 115).strokeColor('#cbd5e1').stroke();
  doc.moveTo(36, curY + 22).lineTo(559, curY + 22).stroke();
  doc.moveTo(290, curY).lineTo(290, curY + 115).stroke();

  // Left Column: Seller Header
  doc.fillColor('#0f172a').fontSize(8).font('Helvetica-Bold')
    .text('SELLER / SUPPLIER DETAILS', 42, curY + 6);
  doc.fontSize(10).font('Helvetica-Bold')
    .text(seller.businessName || 'PaintERP Business', 42, curY + 28);
  doc.fontSize(8).font('Helvetica').fillColor('#334155');
  const sellerAddr = seller.address
    ? `${seller.address.street || ''}, ${seller.address.city || ''}, ${seller.address.state || ''} - ${seller.address.pincode || ''}`
    : '';
  doc.text(sellerAddr, 42, curY + 42, { width: 235 });
  doc.text(`GSTIN: ${seller.gstin || 'UNREGISTERED'}`, 42, curY + 66);
  doc.text(`State: ${seller.stateName || 'Madhya Pradesh'} (Code: ${seller.stateCode || '23'})`, 42, curY + 78);
  doc.text(`Phone: ${seller.contact?.phone || 'N/A'} | Email: ${seller.contact?.email || 'N/A'}`, 42, curY + 90, { width: 235 });

  // Right Column: Invoice Details & Buyer Box
  doc.fillColor('#0f172a').fontSize(8).font('Helvetica-Bold')
    .text('INVOICE & BUYER DETAILS', 296, curY + 6);

  doc.fontSize(8).font('Helvetica-Bold').fillColor('#0f172a')
    .text(`Invoice No:`, 296, curY + 28)
    .font('Helvetica').text(`${invoice.invoiceNumber}`, 360, curY + 28);

  const formattedDate = new Date(invoice.invoiceDate || invoice.createdAt).toLocaleDateString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric'
  });
  doc.font('Helvetica-Bold').text(`Date:`, 296, curY + 40)
    .font('Helvetica').text(`${formattedDate}`, 360, curY + 40);

  doc.font('Helvetica-Bold').text(`Place of Supply:`, 296, curY + 52)
    .font('Helvetica').text(`${party.stateName || 'Madhya Pradesh'} (${party.stateCode || '23'})`, 370, curY + 52);

  doc.font('Helvetica-Bold').text(`Billed To:`, 296, curY + 66)
    .font('Helvetica-Bold').fillColor('#1e40af').text(`${party.name || 'Walk-in Customer'}`, 345, curY + 66);

  doc.font('Helvetica').fillColor('#334155');
  const buyerAddr = party.address
    ? `${party.address.street || ''}, ${party.address.city || ''}, ${party.address.state || ''} - ${party.address.pincode || ''}`
    : '';
  doc.text(buyerAddr, 296, curY + 78, { width: 255 });
  doc.text(`GSTIN: ${party.gstin || 'URP (Unregistered)'} | Phone: ${party.phone || 'N/A'}`, 296, curY + 96, { width: 255 });

  curY += 123;

  // 3. Items Table Header
  doc.rect(36, curY, 523, 20).fill('#f1f5f9');
  doc.rect(36, curY, 523, 20).strokeColor('#94a3b8').stroke();

  doc.fillColor('#0f172a').fontSize(7.5).font('Helvetica-Bold');
  doc.text('#', 40, curY + 6, { width: 15 });
  doc.text('Item Description / Shade', 58, curY + 6, { width: 170 });
  doc.text('Pack', 230, curY + 6, { width: 35, align: 'center' });
  doc.text('HSN', 268, curY + 6, { width: 35, align: 'center' });
  doc.text('Qty', 305, curY + 6, { width: 28, align: 'right' });
  doc.text('Rate', 335, curY + 6, { width: 45, align: 'right' });
  doc.text('Disc%', 382, curY + 6, { width: 30, align: 'right' });
  doc.text('Taxable', 415, curY + 6, { width: 45, align: 'right' });
  doc.text('GST%', 462, curY + 6, { width: 30, align: 'right' });
  doc.text('Total', 495, curY + 6, { width: 58, align: 'right' });

  curY += 20;

  // 4. Line Items Rows
  const items = invoice.items || [];
  let itemIndex = 1;

  for (const item of items) {
    // If page overflow risk
    if (curY > 680) {
      doc.addPage();
      curY = 36;
    }

    doc.rect(36, curY, 523, 22).strokeColor('#e2e8f0').stroke();

    doc.fillColor('#334155').fontSize(7.5).font('Helvetica');
    doc.text(String(itemIndex++), 40, curY + 6, { width: 15 });

    let itemDesc = item.productName || 'Product';
    if (item.shadeName || item.shadeCode) {
      itemDesc += ` (${item.shadeName || ''} - ${item.shadeCode || ''})`;
    }
    doc.text(itemDesc, 58, curY + 6, { width: 170 });
    doc.text(item.packSize || '-', 230, curY + 6, { width: 35, align: 'center' });
    doc.text(item.hsnCode || '3209', 268, curY + 6, { width: 35, align: 'center' });
    doc.text(String(item.quantity || 0), 305, curY + 6, { width: 28, align: 'right' });
    doc.text(Number(item.unitPrice || 0).toFixed(2), 335, curY + 6, { width: 45, align: 'right' });
    doc.text(item.discountPercent ? `${item.discountPercent}%` : '0%', 382, curY + 6, { width: 30, align: 'right' });
    doc.text(Number(item.taxableAmount || 0).toFixed(2), 415, curY + 6, { width: 45, align: 'right' });
    doc.text(`${item.gstRate || 18}%`, 462, curY + 6, { width: 30, align: 'right' });
    doc.text(Number(item.totalAmount || 0).toFixed(2), 495, curY + 6, { width: 58, align: 'right' });

    curY += 22;
  }

  // 5. Calculations Summary Box
  curY += 6;
  doc.rect(36, curY, 300, 110).strokeColor('#cbd5e1').stroke();
  doc.rect(342, curY, 217, 110).strokeColor('#cbd5e1').stroke();

  // Left Box: Amount in words & Bank Details
  doc.fillColor('#0f172a').fontSize(7.5).font('Helvetica-Bold')
    .text('Invoice Amount in Words:', 42, curY + 6);
  doc.fontSize(8).font('Helvetica').fillColor('#1e40af')
    .text(numberToWordsINR(invoice.grandTotal), 42, curY + 18, { width: 288 });

  doc.fillColor('#0f172a').fontSize(7.5).font('Helvetica-Bold')
    .text('Bank & Settlement Details:', 42, curY + 45);
  doc.fontSize(7.5).font('Helvetica').fillColor('#475569');
  doc.text(`Bank: ${seller.bankDetails?.bankName || 'State Bank of India'}`, 42, curY + 58);
  doc.text(`A/C: ${seller.bankDetails?.accountNumber || '38294729103'} | IFSC: ${seller.bankDetails?.ifsc || 'SBIN0001234'}`, 42, curY + 70);
  doc.text(`UPI ID: ${seller.bankDetails?.upiId || 'painterp@upi'}`, 42, curY + 82);
  doc.text(`Payment Status: ${invoice.paymentStatus || 'UNPAID'} | Mode: ${invoice.paymentMode || 'CASH'}`, 42, curY + 94);

  // Right Box: Financial Totals
  const summaryRows = [
    { label: 'Total Taxable Value:', value: `₹ ${Number(invoice.totalTaxableAmount || 0).toFixed(2)}` },
    ...(invoice.totalIgst > 0
      ? [{ label: 'Total IGST:', value: `₹ ${Number(invoice.totalIgst || 0).toFixed(2)}` }]
      : [
          { label: 'Total CGST:', value: `₹ ${Number(invoice.totalCgst || 0).toFixed(2)}` },
          { label: 'Total SGST:', value: `₹ ${Number(invoice.totalSgst || 0).toFixed(2)}` }
        ]),
    { label: 'Round Off:', value: `₹ ${Number(invoice.roundOff || 0).toFixed(2)}` },
    { label: 'Grand Total:', value: `₹ ${Number(invoice.grandTotal || 0).toFixed(2)}`, bold: true, highlight: true },
    { label: 'Paid Amount:', value: `₹ ${Number(invoice.paidAmount || 0).toFixed(2)}` },
    { label: 'Balance Due:', value: `₹ ${Number(invoice.dueAmount || 0).toFixed(2)}`, alert: invoice.dueAmount > 0 }
  ];

  let sumY = curY + 4;
  for (const s of summaryRows) {
    if (s.highlight) {
      doc.rect(343, sumY - 1, 215, 14).fill('#e0e7ff');
    }
    doc.fillColor(s.alert ? '#b91c1c' : '#0f172a').fontSize(s.bold ? 8.5 : 7.5).font(s.bold ? 'Helvetica-Bold' : 'Helvetica');
    doc.text(s.label, 348, sumY, { width: 110 });
    doc.text(s.value, 460, sumY, { width: 94, align: 'right' });
    sumY += 14;
  }

  curY += 116;

  // 6. Terms and Authorized Signatory
  doc.rect(36, curY, 340, 65).strokeColor('#e2e8f0').stroke();
  doc.rect(382, curY, 177, 65).strokeColor('#e2e8f0').stroke();

  doc.fillColor('#0f172a').fontSize(7.5).font('Helvetica-Bold')
    .text('Terms & Conditions:', 42, curY + 6);
  doc.fontSize(7).font('Helvetica').fillColor('#64748b');
  doc.text(seller.invoiceSettings?.termsAndConditions || '1. Goods once sold will not be returned.\n2. Payment terms as agreed.\n3. All disputes subject to local jurisdiction.', 42, curY + 18, { width: 330 });

  doc.fillColor('#0f172a').fontSize(7.5).font('Helvetica-Bold')
    .text(`For ${seller.businessName || 'PaintERP Business'}:`, 388, curY + 6, { align: 'right', width: 165 });
  doc.fontSize(7).font('Helvetica').fillColor('#64748b')
    .text('(Authorized Signatory)', 388, curY + 50, { align: 'right', width: 165 });

  // Finalize PDF
  doc.end();
}
