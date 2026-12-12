export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const STATE_CODE_REGEX = /^(0[1-9]|[12][0-9]|3[0-8]|97)$/;
export const HSN_REGEX = /^[0-9]{4,8}$/;
export const B2CL_THRESHOLD = 250000;

export const round2 = (num) => Math.round((Number(num) || 0) * 100) / 100;

export const isValidGstin = (gstin) => {
  if (typeof gstin !== 'string') return false;
  return GSTIN_REGEX.test(gstin.trim().toUpperCase());
};

export const isValidStateCode = (stateCode) => {
  if (stateCode === null || stateCode === undefined) return false;
  return STATE_CODE_REGEX.test(String(stateCode).trim().padStart(2, '0'));
};

export const normalizeStateCode = (stateCode) => {
  if (stateCode === null || stateCode === undefined) return '';
  const trimmed = String(stateCode).trim();
  if (!trimmed) return '';
  return trimmed.padStart(2, '0');
};

/**
 * Validate Seller's GST registration profile. Fails closed if GSTIN or stateCode is missing/invalid.
 */
export const validateSellerGstProfile = (seller) => {
  const errors = [];
  const warnings = [];

  if (!seller) {
    errors.push({
      code: 'SELLER_NOT_FOUND',
      field: 'seller',
      message: 'Seller business profile not found for this tenant.',
      severity: 'ERROR'
    });
    return { isValid: false, gstin: '', stateCode: '', errors, warnings };
  }

  const gstin = typeof seller.gstin === 'string' ? seller.gstin.trim().toUpperCase() : '';
  const stateCode = normalizeStateCode(seller.stateCode);

  if (!gstin) {
    errors.push({
      code: 'MISSING_SELLER_GSTIN',
      field: 'seller.gstin',
      message: 'Seller GSTIN is required for GST compliance and filing.',
      severity: 'ERROR'
    });
  } else if (!isValidGstin(gstin)) {
    errors.push({
      code: 'INVALID_SELLER_GSTIN',
      field: 'seller.gstin',
      message: `Seller GSTIN '${gstin}' is not a valid 15-character GSTIN.`,
      severity: 'ERROR'
    });
  }

  if (!stateCode || !isValidStateCode(stateCode)) {
    errors.push({
      code: 'INVALID_SELLER_STATE_CODE',
      field: 'seller.stateCode',
      message: 'Valid 2-digit Seller GST state code is required.',
      severity: 'ERROR'
    });
  } else if (gstin && isValidGstin(gstin) && gstin.slice(0, 2) !== stateCode) {
    errors.push({
      code: 'GSTIN_STATE_MISMATCH',
      field: 'seller.stateCode',
      message: `Seller state code (${stateCode}) does not match GSTIN state prefix (${gstin.slice(0, 2)}).`,
      severity: 'ERROR'
    });
  }

  return {
    isValid: errors.length === 0,
    gstin,
    stateCode,
    errors,
    warnings
  };
};

/**
 * Compute Purchase ITC totals strictly from the Purchase model schema:
 * - Item-level cgstAmount, sgstAmount, igstAmount, taxableAmount
 * - Top-level subTotal, taxTotal, grandTotal (no top-level totalCgst/totalSgst/totalIgst exist)
 */
export const computePurchaseItcTotals = (purchases = []) => {
  let taxable = 0;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  const warnings = [];

  for (const p of purchases) {
    const items = Array.isArray(p.items) ? p.items : [];
    const itemsTaxable = items.reduce((sum, it) => sum + (Number(it.taxableAmount) || 0), 0);
    const itemsCgst = items.reduce((sum, it) => sum + (Number(it.cgstAmount) || 0), 0);
    const itemsSgst = items.reduce((sum, it) => sum + (Number(it.sgstAmount) || 0), 0);
    const itemsIgst = items.reduce((sum, it) => sum + (Number(it.igstAmount) || 0), 0);

    const docSubTotal = p.subTotal !== undefined && p.subTotal !== null ? Number(p.subTotal) : itemsTaxable;
    const itemTaxSum = round2(itemsCgst + itemsSgst + itemsIgst);
    const docTaxTotal = round2(Number(p.taxTotal) || 0);

    if (items.length > 0 && Math.abs(itemTaxSum - docTaxTotal) > 1) {
      warnings.push({
        code: 'PURCHASE_TAX_MISMATCH',
        field: `purchase.${p.purchaseNumber || p._id}`,
        message: `Purchase ${p.purchaseNumber || p._id} item GST sum (${itemTaxSum}) differs from taxTotal (${docTaxTotal}).`,
        severity: 'WARNING'
      });
    }

    taxable += docSubTotal;
    cgst += itemsCgst;
    sgst += itemsSgst;
    igst += itemsIgst;
  }

  return {
    taxable: round2(taxable),
    cgst: round2(cgst),
    sgst: round2(sgst),
    igst: round2(igst),
    warnings
  };
};

/**
 * Sort invoices chronologically by invoiceDate (or createdAt) and invoiceNumber for Table 13 docSummary.
 */
export const sortInvoicesChronologically = (invoices = []) => {
  return [...invoices].sort((a, b) => {
    const dateA = new Date(a.invoiceDate || a.createdAt || 0).getTime();
    const dateB = new Date(b.invoiceDate || b.createdAt || 0).getTime();
    if (dateA !== dateB) return dateA - dateB;
    return String(a.invoiceNumber || '').localeCompare(String(b.invoiceNumber || ''));
  });
};

/**
 * Validate compiled GSTR-1 data and classify B2B / B2CL / B2CS strictly.
 */
export const validateGstr1Data = ({ seller, invoices = [], salesReturns = [] }) => {
  const profile = validateSellerGstProfile(seller);
  const errors = [...profile.errors];
  const warnings = [...profile.warnings];

  const sortedInvoices = sortInvoicesChronologically(invoices);
  const sellerState = profile.stateCode;

  const b2b = [];
  const b2cl = [];
  const b2cs = [];
  const hsnMap = new Map();

  for (const inv of sortedInvoices) {
    const rawBuyerGstin = inv.partyId?.gstin || inv.buyerDetails?.gstin || '';
    const buyerGstin = typeof rawBuyerGstin === 'string' ? rawBuyerGstin.trim().toUpperCase() : '';
    const pos = normalizeStateCode(
      inv.partyId?.stateCode ||
        (buyerGstin.length >= 2 ? buyerGstin.slice(0, 2) : '') ||
        sellerState
    );

    const cgst = round2(inv.totalCgst || 0);
    const sgst = round2(inv.totalSgst || 0);
    const igst = round2(inv.totalIgst || 0);
    const taxableValue = round2(inv.totalTaxableAmount || 0);
    const invoiceValue = round2(inv.grandTotal || 0);

    if (!pos || !isValidStateCode(pos)) {
      errors.push({
        code: 'MISSING_PLACE_OF_SUPPLY',
        field: `invoice.${inv.invoiceNumber}.pos`,
        message: `Invoice ${inv.invoiceNumber} is missing a valid 2-digit Place of Supply state code.`,
        severity: 'ERROR'
      });
    }

    if (taxableValue < 0 || invoiceValue < 0) {
      errors.push({
        code: 'NEGATIVE_INVOICE_VALUE',
        field: `invoice.${inv.invoiceNumber}`,
        message: `Invoice ${inv.invoiceNumber} contains negative taxable or grand total value.`,
        severity: 'ERROR'
      });
    }

    // Intra-state vs Inter-state tax split check
    if (sellerState && pos) {
      const isInterState = pos !== sellerState;
      if (isInterState && (cgst > 0 || sgst > 0)) {
        errors.push({
          code: 'INTERSTATE_CGST_SGST_INVALID',
          field: `invoice.${inv.invoiceNumber}`,
          message: `Inter-state invoice ${inv.invoiceNumber} (POS ${pos} != ${sellerState}) must use IGST, not CGST/SGST.`,
          severity: 'ERROR'
        });
      }
      if (!isInterState && igst > 0) {
        errors.push({
          code: 'INTRASTATE_IGST_INVALID',
          field: `invoice.${inv.invoiceNumber}`,
          message: `Intra-state invoice ${inv.invoiceNumber} (POS ${pos}) must use CGST+SGST, not IGST.`,
          severity: 'ERROR'
        });
      }
    }

    if (buyerGstin) {
      if (!isValidGstin(buyerGstin)) {
        errors.push({
          code: 'INVALID_BUYER_GSTIN',
          field: `invoice.${inv.invoiceNumber}.gstin`,
          message: `Invoice ${inv.invoiceNumber} has invalid buyer GSTIN '${buyerGstin}'.`,
          severity: 'ERROR'
        });
      } else {
        b2b.push({
          gstin: buyerGstin,
          partyName: inv.partyId?.name || inv.buyerDetails?.name || 'Party',
          invoiceNumber: inv.invoiceNumber,
          invoiceDate: inv.invoiceDate || inv.createdAt,
          invoiceValue,
          pos,
          taxableValue,
          cgst,
          sgst,
          igst
        });
      }
    } else {
      const isInterStateLarge = Boolean(sellerState && pos && pos !== sellerState && invoiceValue > B2CL_THRESHOLD);
      const entry = {
        partyName: inv.buyerDetails?.name || inv.partyId?.name || 'Walk-in Consumer',
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate || inv.createdAt,
        invoiceValue,
        pos,
        taxableValue,
        cgst,
        sgst,
        igst
      };
      if (isInterStateLarge) {
        b2cl.push(entry);
      } else {
        b2cs.push(entry);
      }
    }

    if (Array.isArray(inv.items)) {
      for (const item of inv.items) {
        const rawHsn = typeof item.hsnCode === 'string' ? item.hsnCode.trim() : '';
        if (!rawHsn || !HSN_REGEX.test(rawHsn)) {
          errors.push({
            code: 'INVALID_OR_MISSING_HSN',
            field: `invoice.${inv.invoiceNumber}.items`,
            message: `Invoice ${inv.invoiceNumber} item '${item.productName || 'Item'}' is missing a valid 4-8 digit HSN code.`,
            severity: 'ERROR'
          });
          continue;
        }
        const existing = hsnMap.get(rawHsn) || {
          hsnCode: rawHsn,
          description: item.productName || 'Paint & Coatings',
          uqc: item.uqc || 'LTR',
          totalQuantity: 0,
          totalValue: 0,
          taxableValue: 0,
          cgst: 0,
          sgst: 0,
          igst: 0
        };
        existing.totalQuantity += Number(item.quantity) || 0;
        existing.totalValue += Number(item.totalAmount) || 0;
        existing.taxableValue += Number(item.taxableAmount) || 0;
        existing.cgst += Number(item.cgstAmount) || 0;
        existing.sgst += Number(item.sgstAmount) || 0;
        existing.igst += Number(item.igstAmount) || 0;
        hsnMap.set(rawHsn, existing);
      }
    }
  }

  for (const sr of salesReturns) {
    if ((Number(sr.taxableAmount) || 0) < 0 || (Number(sr.totalAmount) || 0) < 0) {
      errors.push({
        code: 'NEGATIVE_CREDIT_NOTE',
        field: `creditNote.${sr.returnNumber || sr._id}`,
        message: `Credit note ${sr.returnNumber || sr._id} contains negative values.`,
        severity: 'ERROR'
      });
    }
  }

  const hsnSummary = Array.from(hsnMap.values()).map((h) => ({
    ...h,
    totalQuantity: round2(h.totalQuantity),
    totalValue: round2(h.totalValue),
    taxableValue: round2(h.taxableValue),
    cgst: round2(h.cgst),
    sgst: round2(h.sgst),
    igst: round2(h.igst)
  }));

  const docSummary = {
    invoices: {
      total: sortedInvoices.length,
      from: sortedInvoices[0]?.invoiceNumber || 'N/A',
      to: sortedInvoices[sortedInvoices.length - 1]?.invoiceNumber || 'N/A'
    },
    creditNotes: {
      total: salesReturns.length
    }
  };

  return {
    isValid: errors.length === 0,
    sellerGstin: profile.gstin,
    sellerStateCode: profile.stateCode,
    errors,
    warnings,
    b2b,
    b2cl,
    b2c: [...b2cl, ...b2cs],
    b2cs,
    hsnSummary,
    docSummary
  };
};

/**
 * Validate compiled GSTR-3B data.
 */
export const validateGstr3bData = ({ seller, table31_outwardSupplies, table4_eligibleItc, table61_taxPayable }) => {
  const profile = validateSellerGstProfile(seller);
  const errors = [...profile.errors];
  const warnings = [...profile.warnings];

  const checkNonNegative = (obj, prefix) => {
    for (const [k, v] of Object.entries(obj || {})) {
      if (Number(v) < 0) {
        errors.push({
          code: 'NEGATIVE_GSTR3B_VALUE',
          field: `${prefix}.${k}`,
          message: `GSTR-3B field ${prefix}.${k} cannot be negative.`,
          severity: 'ERROR'
        });
      }
    }
  };

  checkNonNegative(table31_outwardSupplies, 'table31_outwardSupplies');
  checkNonNegative(table4_eligibleItc, 'table4_eligibleItc');
  checkNonNegative(table61_taxPayable, 'table61_taxPayable');

  return {
    isValid: errors.length === 0,
    sellerGstin: profile.gstin,
    sellerStateCode: profile.stateCode,
    errors,
    warnings
  };
};
