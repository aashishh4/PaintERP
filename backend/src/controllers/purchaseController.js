import { Purchase } from '../models/Purchase.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { createPurchaseForSeller } from '../services/purchaseService.js';

export const getPurchases = async (req, res, next) => {
  try {
    const purchases = await Purchase.find({ sellerId: req.sellerId })
      .populate('supplierId', 'name gstin phone stateName')
      .sort({ purchaseDate: -1, createdAt: -1 });

    return ApiResponse.success(res, purchases, 'Purchases retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const getPurchaseById = async (req, res, next) => {
  try {
    const purchase = await Purchase.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    }).populate('supplierId');

    if (!purchase) {
      throw ApiError.notFound('Purchase record not found');
    }

    return ApiResponse.success(res, purchase, 'Purchase details retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createPurchase = async (req, res, next) => {
  try {
    const { purchase } = await createPurchaseForSeller({
      sellerId: req.sellerId,
      seller: req.seller,
      user: req.user,
      ipAddress: req.ip,
      payload: req.body
    });

    return ApiResponse.created(
      res,
      purchase,
      `Purchase order ${purchase.purchaseNumber} recorded and stock batches updated`
    );
  } catch (error) {
    next(error);
  }
};
