import { Branch } from '../models/Branch.js';
import { Seller } from '../models/Seller.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { logAuditEvent } from '../utils/auditLogger.js';

export const getBranches = async (req, res, next) => {
  try {
    let branches = await Branch.find({ sellerId: req.sellerId }).sort({ isHeadOffice: -1, createdAt: 1 });

    // Auto-seed primary Head Office branch if none exist for this seller
    if (branches.length === 0 && req.seller) {
      const defaultBranch = await Branch.create({
        sellerId: req.sellerId,
        name: `${req.seller.businessName} (Head Office)`,
        code: 'HO01',
        isHeadOffice: true,
        gstin: req.seller.gstin || '',
        stateCode: req.seller.stateCode || '27',
        stateName: req.seller.stateName || 'Maharashtra',
        address: req.seller.address || {},
        contact: {
          phone: req.seller.contact?.phone || '',
          email: req.seller.contact?.email || '',
          managerName: 'Owner / Admin'
        },
        status: 'ACTIVE'
      });
      branches = [defaultBranch];
    }

    return ApiResponse.success(res, branches, 'Branches retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createBranch = async (req, res, next) => {
  try {
    const { name, code, isHeadOffice, gstin, stateCode, stateName, address, contact } = req.body;

    if (!name || !code) {
      throw ApiError.badRequest('Branch name and branch code are required');
    }

    const cleanCode = code.trim().toUpperCase();

    // Check duplicate code for this seller
    const existing = await Branch.findOne({ sellerId: req.sellerId, code: cleanCode });
    if (existing) {
      throw ApiError.conflict(`A branch with code "${cleanCode}" already exists`);
    }

    // If marked as Head Office, ensure other branches are set to false
    if (isHeadOffice) {
      await Branch.updateMany({ sellerId: req.sellerId }, { $set: { isHeadOffice: false } });
    }

    const branch = await Branch.create({
      sellerId: req.sellerId,
      name: name.trim(),
      code: cleanCode,
      isHeadOffice: Boolean(isHeadOffice),
      gstin: gstin ? gstin.trim().toUpperCase() : req.seller?.gstin || '',
      stateCode: stateCode || req.seller?.stateCode || '',
      stateName: stateName || req.seller?.stateName || '',
      address: address || {},
      contact: contact || {},
      status: 'ACTIVE'
    });

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CREATE',
      module: 'BRANCH',
      entityType: 'Branch',
      entityId: branch._id.toString(),
      description: `Created branch "${branch.name}" (${branch.code})`,
      ipAddress: req.ip
    });

    return ApiResponse.created(res, branch, 'Branch created successfully');
  } catch (error) {
    next(error);
  }
};

export const getBranchById = async (req, res, next) => {
  try {
    const branch = await Branch.findOne({ _id: req.params.id, sellerId: req.sellerId });
    if (!branch) {
      throw ApiError.notFound('Branch not found');
    }
    return ApiResponse.success(res, branch);
  } catch (error) {
    next(error);
  }
};

export const updateBranch = async (req, res, next) => {
  try {
    const { name, isHeadOffice, gstin, stateCode, stateName, address, contact, status } = req.body;

    const branch = await Branch.findOne({ _id: req.params.id, sellerId: req.sellerId });
    if (!branch) {
      throw ApiError.notFound('Branch not found');
    }

    if (isHeadOffice && !branch.isHeadOffice) {
      await Branch.updateMany({ sellerId: req.sellerId }, { $set: { isHeadOffice: false } });
    }

    if (name) branch.name = name.trim();
    if (isHeadOffice !== undefined) branch.isHeadOffice = Boolean(isHeadOffice);
    if (gstin !== undefined) branch.gstin = gstin ? gstin.trim().toUpperCase() : '';
    if (stateCode !== undefined) branch.stateCode = stateCode;
    if (stateName !== undefined) branch.stateName = stateName;
    if (address) branch.address = { ...branch.address.toObject(), ...address };
    if (contact) branch.contact = { ...branch.contact.toObject(), ...contact };
    if (status && ['ACTIVE', 'INACTIVE'].includes(status)) branch.status = status;

    await branch.save();

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'UPDATE',
      module: 'BRANCH',
      entityType: 'Branch',
      entityId: branch._id.toString(),
      description: `Updated branch "${branch.name}" (${branch.code})`,
      ipAddress: req.ip
    });

    return ApiResponse.success(res, branch, 'Branch updated successfully');
  } catch (error) {
    next(error);
  }
};

export const toggleBranchStatus = async (req, res, next) => {
  try {
    const branch = await Branch.findOne({ _id: req.params.id, sellerId: req.sellerId });
    if (!branch) {
      throw ApiError.notFound('Branch not found');
    }

    branch.status = branch.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    await branch.save();

    return ApiResponse.success(res, branch, `Branch ${branch.status.toLowerCase()} successfully`);
  } catch (error) {
    next(error);
  }
};
