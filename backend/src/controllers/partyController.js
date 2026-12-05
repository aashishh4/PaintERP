import { Party } from '../models/Party.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { validateGSTIN, getStateNameFromCode } from '../utils/gstinValidator.js';

export const getParties = async (req, res, next) => {
  try {
    const { partyType, search } = req.query;

    const query = { sellerId: req.sellerId, status: 'ACTIVE' };

    if (partyType) {
      query.partyType = partyType;
    }

    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { tradeName: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
        { gstin: { $regex: search, $options: 'i' } }
      ];
    }

    const parties = await Party.find(query).sort({ name: 1 });

    return ApiResponse.success(res, parties, 'Parties retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const getPartyById = async (req, res, next) => {
  try {
    const party = await Party.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    });

    if (!party) {
      throw ApiError.notFound('Party account not found');
    }

    return ApiResponse.success(res, party, 'Party details retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createParty = async (req, res, next) => {
  try {
    const {
      name,
      tradeName,
      partyType,
      gstin,
      stateCode: providedStateCode,
      phone,
      email,
      address,
      creditLimit
    } = req.body;

    if (!name) {
      throw ApiError.badRequest('Party legal name is required');
    }

    let resolvedStateCode = providedStateCode || req.seller.stateCode;
    let resolvedStateName = '';

    if (gstin) {
      const gstinResult = validateGSTIN(gstin);
      if (!gstinResult.isValid) {
        throw ApiError.badRequest(gstinResult.message);
      }
      resolvedStateCode = gstinResult.stateCode;
      resolvedStateName = gstinResult.stateName;
    } else {
      resolvedStateName = getStateNameFromCode(resolvedStateCode);
    }

    const party = await Party.create({
      sellerId: req.sellerId,
      name,
      tradeName: tradeName || name,
      partyType: partyType || 'CUSTOMER',
      gstin: gstin ? gstin.trim().toUpperCase() : '',
      stateCode: resolvedStateCode,
      stateName: resolvedStateName,
      phone,
      email,
      address: address || {},
      creditLimit: Number(creditLimit) || 0,
      outstandingBalance: 0,
      status: 'ACTIVE'
    });

    return ApiResponse.created(res, party, 'Party account created successfully');
  } catch (error) {
    next(error);
  }
};

export const updateParty = async (req, res, next) => {
  try {
    const party = await Party.findOneAndUpdate(
      { _id: req.params.id, sellerId: req.sellerId },
      { $set: req.body },
      { new: true, runValidators: true }
    );

    if (!party) {
      throw ApiError.notFound('Party not found');
    }

    return ApiResponse.success(res, party, 'Party updated successfully');
  } catch (error) {
    next(error);
  }
};
