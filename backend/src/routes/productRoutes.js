import { Router } from 'express';
import {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  toggleProductStatus
} from '../controllers/productController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

router.get('/', getProducts);
router.post('/', createProduct);
router.get('/:id', getProductById);
router.put('/:id', updateProduct);
router.patch('/:id/toggle-status', toggleProductStatus);

export default router;
