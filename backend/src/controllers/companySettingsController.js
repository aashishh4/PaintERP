import { Seller } from '../models/Seller.js';
import { Branch } from '../models/Branch.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { logAuditEvent } from '../utils/auditLogger.js';

export const getCompanyDetails = async (req, res, next) => {
  try {
    const seller = await Seller.findById(req.sellerId);
    if (!seller) {
      throw ApiError.notFound('Company / Seller organization not found');
    }

    const branchCount = await Branch.countDocuments({ sellerId: req.sellerId });

    // Ensure default financial year exists if empty
    if (!seller.financialYears || seller.financialYears.length === 0) {
      seller.financialYears = [
        {
          year: '26-27',
          startDate: new Date('2026-04-01'),
          endDate: new Date('2027-03-31'),
          isClosed: false,
          isLocked: false
        }
      ];
      seller.activeFinancialYear = '26-27';
      await seller.save();
    }

    return ApiResponse.success(res, {
      company: {
        id: seller._id,
        businessName: seller.businessName,
        tradeName: seller.tradeName,
        sellerType: seller.sellerType,
        gstin: seller.gstin,
        pan: seller.pan,
        stateCode: seller.stateCode,
        stateName: seller.stateName,
        address: seller.address,
        contact: seller.contact,
        bankDetails: seller.bankDetails,
        invoiceSettings: seller.invoiceSettings,
        activeFinancialYear: seller.activeFinancialYear || '26-27',
        financialYears: seller.financialYears,
        settings: seller.settings || {
          currency: 'INR',
          timeZone: 'Asia/Kolkata',
          allowNegativeStock: false,
          autoVoucherNumbering: true
        },
        status: seller.status
      },
      branchCount
    });
  } catch (error) {
    next(error);
  }
};

export const updateCompanySettings = async (req, res, next) => {
  try {
    const { settings, invoiceSettings } = req.body;
    const seller = await Seller.findById(req.sellerId);
    if (!seller) {
      throw ApiError.notFound('Company not found');
    }

    if (settings) {
      seller.settings = {
        ...seller.settings?.toObject(),
        ...settings
      };
    }

    if (invoiceSettings) {
      seller.invoiceSettings = {
        ...seller.invoiceSettings?.toObject(),
        ...invoiceSettings
      };
    }

    await seller.save();

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'UPDATE',
      module: 'SETTINGS',
      entityType: 'CompanySettings',
      entityId: seller._id.toString(),
      description: 'Updated general company settings',
      ipAddress: req.ip
    });

    return ApiResponse.success(res, seller, 'Company settings updated successfully');
  } catch (error) {
    next(error);
  }
};

export const addFinancialYear = async (req, res, next) => {
  try {
    const { year, startDate, endDate, setAsActive } = req.body;

    if (!year || !startDate || !endDate) {
      throw ApiError.badRequest('Year (e.g. 27-28), startDate, and endDate are required');
    }

    const seller = await Seller.findById(req.sellerId);
    if (!seller) {
      throw ApiError.notFound('Company not found');
    }

    const exists = seller.financialYears.some(fy => fy.year === year.trim());
    if (exists) {
      throw ApiError.conflict(`Financial year "${year}" already exists`);
    }

    seller.financialYears.push({
      year: year.trim(),
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      isClosed: false,
      isLocked: false
    });

    if (setAsActive) {
      seller.activeFinancialYear = year.trim();
      if (seller.invoiceSettings) {
        seller.invoiceSettings.financialYear = year.trim();
        seller.invoiceSettings.currentSequence = 0; // reset sequence for new year
      }
    }

    await seller.save();

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CREATE',
      module: 'SETTINGS',
      entityType: 'FinancialYear',
      entityId: year.trim(),
      description: `Added financial year ${year.trim()}${setAsActive ? ' (Set as Active)' : ''}`,
      ipAddress: req.ip
    });

    return ApiResponse.created(res, seller.financialYears, 'Financial year added successfully');
  } catch (error) {
    next(error);
  }
};

export const setActiveFinancialYear = async (req, res, next) => {
  try {
    const { year } = req.body;
    if (!year) {
      throw ApiError.badRequest('Year is required');
    }

    const seller = await Seller.findById(req.sellerId);
    if (!seller) {
      throw ApiError.notFound('Company not found');
    }

    const fy = seller.financialYears.find(f => f.year === year.trim());
    if (!fy) {
      throw ApiError.notFound(`Financial year "${year}" does not exist`);
    }

    seller.activeFinancialYear = year.trim();
    if (seller.invoiceSettings) {
      seller.invoiceSettings.financialYear = year.trim();
    }
    await seller.save();

    return ApiResponse.success(res, { activeFinancialYear: seller.activeFinancialYear }, 'Active financial year updated');
  } catch (error) {
    next(error);
  }
};
