import { Invoice } from '../models/Invoice.js';
import { Purchase } from '../models/Purchase.js';
import { SalesReturn } from '../models/SalesReturn.js';
import { PurchaseReturn } from '../models/PurchaseReturn.js';
import { Seller } from '../models/Seller.js';
import { Party } from '../models/Party.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';

/**
 * Filter date range helper
 */
const getDateFilter = (from, to) => {
  const filter = {};
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) {
      const toDate = new Date(to);
      toDate.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = toDate;
    }
  }
  return filter;
};

/**
 * 1. GSTR-1 Return Data & Table Compilation
 */
export const getGstr1Data = async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const dateFilter = getDateFilter(from, to);

    // Fetch invoices
    const invoices = await Invoice.find({
      sellerId: req.sellerId,
      status: 'ACTIVE',
      ...dateFilter
    }).populate('partyId', 'name gstin stateCode stateName');

    // Fetch Credit Notes (Sales Returns)
    const salesReturns = await SalesReturn.find({
      sellerId: req.sellerId,
      ...dateFilter
    });

    // 1. Table 4: B2B Invoices (parties with GSTIN)
    const b2bInvoices = [];
    // 2. Table 7: B2C (unregistered parties)
    const b2cInvoices = [];
    // 3. Table 12: HSN Summary
    const hsnMap = new Map();

    invoices.forEach((inv) => {
      const gstin = inv.partyId?.gstin || inv.buyerDetails?.gstin || '';
      const hasGstin = Boolean(gstin && gstin.trim().length === 15);

      if (hasGstin) {
        b2bInvoices.push({
          gstin: gstin.trim().toUpperCase(),
          partyName: inv.partyId?.name || inv.buyerDetails?.name || 'Party',
          invoiceNumber: inv.invoiceNumber,
          invoiceDate: inv.invoiceDate || inv.createdAt,
          invoiceValue: inv.grandTotal,
          pos: inv.partyId?.stateCode || req.seller?.stateCode || '27',
          taxableValue: inv.totalTaxableAmount,
          cgst: inv.totalCgst || 0,
          sgst: inv.totalSgst || 0,
          igst: inv.totalIgst || 0
        });
      } else {
        b2cInvoices.push({
          partyName: inv.buyerDetails?.name || inv.partyId?.name || 'Walk-in Consumer',
          invoiceNumber: inv.invoiceNumber,
          invoiceDate: inv.invoiceDate || inv.createdAt,
          invoiceValue: inv.grandTotal,
          pos: req.seller?.stateCode || '27',
          taxableValue: inv.totalTaxableAmount,
          cgst: inv.totalCgst || 0,
          sgst: inv.totalSgst || 0,
          igst: inv.totalIgst || 0
        });
      }

      // Populate HSN Map
      if (Array.isArray(inv.items)) {
        inv.items.forEach((item) => {
          const hsn = item.hsnCode || '3208';
          const existing = hsnMap.get(hsn) || {
            hsnCode: hsn,
            description: item.productName || 'Paint & Coatings',
            uqc: 'LTR',
            totalQuantity: 0,
            totalValue: 0,
            taxableValue: 0,
            cgst: 0,
            sgst: 0,
            igst: 0
          };

          existing.totalQuantity += (item.quantity || 1);
          existing.taxableValue += (item.taxableAmount || 0);
          existing.totalValue += (item.totalAmount || 0);
          existing.cgst += (item.cgstAmount || 0);
          existing.sgst += (item.sgstAmount || 0);
          existing.igst += (item.igstAmount || 0);

          hsnMap.set(hsn, existing);
        });
      }
    });

    // 4. Table 9B: Credit Notes
    const creditNotes = salesReturns.map((sr) => ({
      noteNumber: sr.returnNumber,
      noteDate: sr.returnDate,
      partyName: sr.partyName,
      taxableValue: sr.taxableAmount,
      cgst: sr.cgstAmount || 0,
      sgst: sr.sgstAmount || 0,
      igst: sr.igstAmount || 0,
      totalAmount: sr.totalAmount,
      reason: sr.reason
    }));

    // 5. Table 13: Document summary
    const docSummary = {
      invoices: {
        total: invoices.length,
        from: invoices[0]?.invoiceNumber || 'N/A',
        to: invoices[invoices.length - 1]?.invoiceNumber || 'N/A'
      },
      creditNotes: {
        total: salesReturns.length
      }
    };

    const hsnSummary = Array.from(hsnMap.values()).map((h) => ({
      ...h,
      totalQuantity: Math.round(h.totalQuantity * 100) / 100,
      totalValue: Math.round(h.totalValue * 100) / 100,
      taxableValue: Math.round(h.taxableValue * 100) / 100,
      cgst: Math.round(h.cgst * 100) / 100,
      sgst: Math.round(h.sgst * 100) / 100,
      igst: Math.round(h.igst * 100) / 100
    }));

    return ApiResponse.success(
      res,
      {
        b2b: b2bInvoices,
        b2c: b2cInvoices,
        creditNotes,
        hsnSummary,
        docSummary
      },
      'GSTR-1 data prepared successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * 2. GSTR-1 Government Portal Compatible JSON Export
 */
export const exportGstr1Json = async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const dateFilter = getDateFilter(from, to);

    const seller = await Seller.findById(req.sellerId);
    const invoices = await Invoice.find({
      sellerId: req.sellerId,
      status: 'ACTIVE',
      ...dateFilter
    }).populate('partyId');

    const gstin = seller?.gstin || '27AAAAA0000A1Z5';
    const fp = new Date().toISOString().slice(5, 7) + new Date().getFullYear();

    const b2bGrouped = {};
    const b2csList = [];

    invoices.forEach((inv) => {
      const buyerGstin = inv.partyId?.gstin || inv.buyerDetails?.gstin || '';
      const hasGstin = Boolean(buyerGstin && buyerGstin.trim().length === 15);

      if (hasGstin) {
        const cleanGstin = buyerGstin.trim().toUpperCase();
        if (!b2bGrouped[cleanGstin]) {
          b2bGrouped[cleanGstin] = {
            ctin: cleanGstin,
            inv: []
          };
        }
        b2bGrouped[cleanGstin].inv.push({
          inum: inv.invoiceNumber,
          idt: new Date(inv.invoiceDate || inv.createdAt).toISOString().slice(0, 10),
          val: inv.grandTotal,
          pos: inv.partyId?.stateCode || seller?.stateCode || '27',
          rchrg: 'N',
          itms: [
            {
              num: 1,
              itm_det: {
                txval: inv.totalTaxableAmount,
                rt: 18,
                camt: inv.totalCgst || 0,
                samt: inv.totalSgst || 0,
                iamt: inv.totalIgst || 0
              }
            }
          ]
        });
      } else {
        b2csList.push({
          sply_ty: 'INTRA',
          pos: seller?.stateCode || '27',
          typ: 'OE',
          txval: inv.totalTaxableAmount,
          rt: 18,
          camt: inv.totalCgst || 0,
          samt: inv.totalSgst || 0,
          iamt: inv.totalIgst || 0
        });
      }
    });

    const gstr1Payload = {
      gstin,
      fp,
      version: 'GSTR1_3.0',
      b2b: Object.values(b2bGrouped),
      b2cs: b2csList
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=GSTR1_${gstin}_${fp}.json`);
    return res.status(200).send(JSON.stringify(gstr1Payload, null, 2));
  } catch (error) {
    next(error);
  }
};

/**
 * 3. GSTR-3B Computation & Tax Liability Table
 */
export const getGstr3bData = async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const dateFilter = getDateFilter(from, to);

    // 1. Outward Supplies (from Sales Invoices)
    const salesInvoices = await Invoice.find({
      sellerId: req.sellerId,
      status: 'ACTIVE',
      ...dateFilter
    });

    // 2. Sales Returns (reversing output tax)
    const salesReturns = await SalesReturn.find({
      sellerId: req.sellerId,
      ...dateFilter
    });

    // 3. Inward Supplies (from Purchases - Eligible ITC)
    const purchases = await Purchase.find({
      sellerId: req.sellerId,
      ...dateFilter
    });

    // 4. Purchase Returns (reversing input tax)
    const purchaseReturns = await PurchaseReturn.find({
      sellerId: req.sellerId,
      ...dateFilter
    });

    // Compute Table 3.1: Outward Supplies Liability
    let outTaxable = 0;
    let outCgst = 0;
    let outSgst = 0;
    let outIgst = 0;

    salesInvoices.forEach((inv) => {
      outTaxable += (inv.totalTaxableAmount || 0);
      outCgst += (inv.totalCgst || 0);
      outSgst += (inv.totalSgst || 0);
      outIgst += (inv.totalIgst || 0);
    });

    // Subtract Sales Returns
    salesReturns.forEach((sr) => {
      outTaxable -= (sr.taxableAmount || 0);
      outCgst -= (sr.cgstAmount || 0);
      outSgst -= (sr.sgstAmount || 0);
      outIgst -= (sr.igstAmount || 0);
    });

    // Compute Table 4: Eligible ITC
    let itcTaxable = 0;
    let itcCgst = 0;
    let itcSgst = 0;
    let itcIgst = 0;

    purchases.forEach((p) => {
      const itemsTaxable = p.items?.reduce((s, it) => s + (it.taxableAmount || 0), 0) || 0;
      const itemsCgst = p.items?.reduce((s, it) => s + (it.cgstAmount || 0), 0) || 0;
      const itemsSgst = p.items?.reduce((s, it) => s + (it.sgstAmount || 0), 0) || 0;
      const itemsIgst = p.items?.reduce((s, it) => s + (it.igstAmount || 0), 0) || 0;

      itcTaxable += (p.subTotal ?? p.subtotal ?? itemsTaxable);
      itcCgst += (p.totalCgst ?? itemsCgst);
      itcSgst += (p.totalSgst ?? itemsSgst);
      itcIgst += (p.totalIgst ?? itemsIgst);
    });

    // Subtract Purchase Returns (Debit Notes)
    purchaseReturns.forEach((pr) => {
      itcTaxable -= (pr.taxableAmount || 0);
      itcCgst -= (pr.cgstAmount || 0);
      itcSgst -= (pr.sgstAmount || 0);
      itcIgst -= (pr.igstAmount || 0);
    });

    // Rounding
    outTaxable = Math.max(0, Math.round(outTaxable * 100) / 100);
    outCgst = Math.max(0, Math.round(outCgst * 100) / 100);
    outSgst = Math.max(0, Math.round(outSgst * 100) / 100);
    outIgst = Math.max(0, Math.round(outIgst * 100) / 100);

    itcTaxable = Math.max(0, Math.round(itcTaxable * 100) / 100);
    itcCgst = Math.max(0, Math.round(itcCgst * 100) / 100);
    itcSgst = Math.max(0, Math.round(itcSgst * 100) / 100);
    itcIgst = Math.max(0, Math.round(itcIgst * 100) / 100);

    // Compute Net Tax Payable (Table 6.1)
    const netCgstPayable = Math.max(0, Math.round((outCgst - itcCgst) * 100) / 100);
    const netSgstPayable = Math.max(0, Math.round((outSgst - itcSgst) * 100) / 100);
    const netIgstPayable = Math.max(0, Math.round((outIgst - itcIgst) * 100) / 100);
    const totalNetPayable = Math.round((netCgstPayable + netSgstPayable + netIgstPayable) * 100) / 100;

    return ApiResponse.success(
      res,
      {
        table31_outwardSupplies: {
          taxableValue: outTaxable,
          cgst: outCgst,
          sgst: outSgst,
          igst: outIgst,
          totalOutputTax: Math.round((outCgst + outSgst + outIgst) * 100) / 100
        },
        table4_eligibleItc: {
          taxableValue: itcTaxable,
          cgst: itcCgst,
          sgst: itcSgst,
          igst: itcIgst,
          totalItc: Math.round((itcCgst + itcSgst + itcIgst) * 100) / 100
        },
        table61_taxPayable: {
          cgst: netCgstPayable,
          sgst: netSgstPayable,
          igst: netIgstPayable,
          totalNetPayable
        }
      },
      'GSTR-3B summary calculated successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * 4. E-Way Bill JSON Generation
 */
export const generateEwayBillJson = async (req, res, next) => {
  try {
    const { invoiceId, transporterId, transporterName, vehicleNumber, approxDistanceKm = 100 } = req.body;

    const invoice = await Invoice.findOne({ _id: invoiceId, sellerId: req.sellerId })
      .populate('partyId')
      .populate('items.productId');

    if (!invoice) {
      throw ApiError.notFound('Invoice record not found');
    }

    const seller = await Seller.findById(req.sellerId);

    const fromGstin = seller?.gstin || '27AAAAA0000A1Z5';
    const toGstin = invoice.partyId?.gstin || invoice.buyerDetails?.gstin || 'URP';

    const ewayPayload = {
      supplyType: 'O',
      subSupplyType: '1',
      docType: 'INV',
      docNo: invoice.invoiceNumber,
      docDate: new Date(invoice.invoiceDate || invoice.createdAt)
        .toISOString()
        .slice(0, 10)
        .split('-')
        .reverse()
        .join('/'),
      fromGstin,
      fromTrdName: seller?.businessName || 'Paint Manufacturer',
      fromAddr1: seller?.address?.street || 'Central Depot',
      fromPlace: seller?.address?.city || 'Mumbai',
      fromPincode: Number(seller?.address?.pincode) || 400001,
      fromStateCode: Number(seller?.stateCode) || 27,
      toGstin,
      toTrdName: invoice.partyId?.name || invoice.buyerDetails?.name || 'Customer',
      toAddr1: invoice.partyId?.address?.street || invoice.buyerDetails?.billingAddress || 'City Address',
      toPlace: invoice.partyId?.address?.city || 'Local Market',
      toPincode: Number(invoice.partyId?.address?.pincode) || 400001,
      toStateCode: Number(invoice.partyId?.stateCode) || Number(seller?.stateCode) || 27,
      totalValue: invoice.totalTaxableAmount,
      cgstValue: invoice.totalCgst || 0,
      sgstValue: invoice.totalSgst || 0,
      igstValue: invoice.totalIgst || 0,
      totInvValue: invoice.grandTotal,
      transDistance: Number(approxDistanceKm),
      transporterId: transporterId || '',
      transporterName: transporterName || 'Direct Logistics',
      transDocNo: invoice.invoiceNumber,
      transMode: '1', // Road
      vehicleNo: vehicleNumber || 'MH-12-AB-1234',
      vehicleType: 'R', // Regular
      itemList: invoice.items.map((it, idx) => ({
        itemNo: idx + 1,
        productName: it.productName,
        productDesc: it.packSize || 'Paint Container',
        hsnCode: Number(it.hsnCode) || 3208,
        quantity: it.quantity,
        qtyUnit: 'LTR',
        taxableAmount: it.taxableAmount,
        cgstRate: it.gstRate ? it.gstRate / 2 : 9,
        sgstRate: it.gstRate ? it.gstRate / 2 : 9,
        igstRate: it.igstAmount > 0 ? it.gstRate : 0
      }))
    };

    return ApiResponse.success(res, ewayPayload, 'E-Way bill JSON prepared successfully');
  } catch (error) {
    next(error);
  }
};
