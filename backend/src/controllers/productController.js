import { Product } from '../models/Product.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';

export const getProducts = async (req, res, next) => {
  try {
    const { category, search, status } = req.query;

    const query = { sellerId: req.sellerId };

    if (category) {
      query.category = category;
    }

    if (status) {
      query.status = status;
    }

    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { brand: { $regex: search, $options: 'i' } },
        { 'shades.name': { $regex: search, $options: 'i' } },
        { 'shades.code': { $regex: search, $options: 'i' } }
      ];
    }

    const products = await Product.find(query).sort({ createdAt: -1 });

    return ApiResponse.success(res, products, 'Products retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const getProductById = async (req, res, next) => {
  try {
    const product = await Product.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    });

    if (!product) {
      throw ApiError.notFound('Product not found in your catalog');
    }

    return ApiResponse.success(res, product, 'Product details retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createProduct = async (req, res, next) => {
  try {
    const {
      name,
      brand,
      category,
      baseType,
      finish,
      hsnCode,
      gstRate,
      packSizes,
      shades,
      description
    } = req.body;

    if (!name) {
      throw ApiError.badRequest('Product name is required');
    }

    if (!packSizes || !packSizes.length) {
      throw ApiError.badRequest('At least one packaging size (e.g. 20L, 10L, 4L) is required');
    }

    const product = await Product.create({
      sellerId: req.sellerId,
      name,
      brand: brand || 'PaintERP Brand',
      category,
      baseType,
      finish,
      hsnCode: hsnCode || '3209',
      gstRate: Number(gstRate) || 18,
      packSizes,
      shades: shades || [],
      description,
      status: 'ACTIVE'
    });

    return ApiResponse.created(res, product, 'Product added to catalog successfully');
  } catch (error) {
    next(error);
  }
};

export const updateProduct = async (req, res, next) => {
  try {
    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, sellerId: req.sellerId },
      { $set: req.body },
      { new: true, runValidators: true }
    );

    if (!product) {
      throw ApiError.notFound('Product not found in your catalog');
    }

    return ApiResponse.success(res, product, 'Product updated successfully');
  } catch (error) {
    next(error);
  }
};

export const toggleProductStatus = async (req, res, next) => {
  try {
    const product = await Product.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    });

    if (!product) {
      throw ApiError.notFound('Product not found');
    }

    product.status = product.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    await product.save();

    return ApiResponse.success(
      res,
      product,
      `Product status toggled to ${product.status}`
    );
  } catch (error) {
    next(error);
  }
};
